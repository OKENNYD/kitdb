import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KitBackupError } from '../errors.js';
import type { KeyRing, EncryptionConfig } from '../security/crypto.js';
import type { CloudObjectClientLike } from '../storage/object-backup.js';
import {
  CloudObjectBackupDestination,
  type ObjectBackupConfig,
} from '../storage/object-backup.js';
import type { MongoClientLike } from '../sync/adapters/mongo-adapter.js';
import type { PgPoolLike } from '../sync/adapters/postgres-adapter.js';
import type { BackupManager, BackupManifest, CompressionType } from './backup-manager.js';

export type DatabaseBackupProvider =
  | 'filesystem'
  | 'gcs'
  | 's3'
  | 'mongodb'
  | 'postgresql';

export interface DatabaseBackupDestinationConfig {
  provider: DatabaseBackupProvider;
  /** Target directory for filesystem backups (auto-defaults to `<dbPath>_backup`). */
  path?: string;
  /** Cloud bucket for gcs/s3 backups. */
  bucket?: string;
  prefix?: string;
  region?: string;
  endpoint?: string;
  projectId?: string;
  /** Connection URI for mongodb/postgresql backup destinations. */
  uri?: string;
  /** Logical database name for MongoDB backup (default: 'kitdb_backups'). */
  database?: string;
  /** Logical schema name for PostgreSQL backup (default: 'kitdb_backups'). */
  schema?: string;
  compress?: boolean | CompressionType;
  encryption?: EncryptionConfig | KeyRing;
  /** Minimum free bytes required on filesystem destination before backing up (default: 10 MB). */
  minFreeDiskBytes?: number;
  /** Optional injected clients for testing or custom pools. */
  cloudClient?: CloudObjectClientLike;
  mongoClient?: MongoClientLike;
  pgPool?: PgPoolLike;
}

export interface RootBackupIndex {
  databaseName: string;
  provider: DatabaseBackupProvider;
  latestSnapshotId: string | null;
  latestPath: string | null;
  updatedAt: string;
  snapshots: Array<{
    snapshotId: string;
    backupId: string;
    type: BackupManifest['type'];
    createdAt: string;
    sha256: string;
    entryCount: number;
    verified: boolean;
  }>;
}

/**
 * Derive automatic backup directory path per Section 6.1:
 * e.g., `./Vensale data` -> `./Vensale data_backup`
 */
export function deriveAutoBackupPath(dbPath: string): string {
  const resolved = path.resolve(dbPath);
  const base = path.basename(resolved);
  return path.join(path.dirname(resolved), `${base}_backup`);
}

function formatSnapshotDirName(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}_${suffix}`;
}

export function checkDiskCapacity(dirPath: string, minFreeBytes: number): {
  ok: boolean;
  freeBytes?: number;
} {
  try {
    const statfs = (fs as unknown as {
      statfsSync?: (p: string) => { bavail: number; bsize: number };
    }).statfsSync;
    if (typeof statfs !== 'function') return { ok: true };
    fs.mkdirSync(dirPath, { recursive: true });
    const info = statfs(dirPath);
    const freeBytes = Number(info.bavail) * Number(info.bsize);
    return { ok: freeBytes >= minFreeBytes, freeBytes };
  } catch {
    return { ok: true };
  }
}

/**
 * Coordinates managed KitDB database backups across all 5 supported destinations:
 * - filesystem (`<name>_backup/{manifest.json, latest/, snapshots/YYYY-MM-DD_HHMMSS/}`)
 * - gcs / s3
 * - mongodb (`kitdb_backups`)
 * - postgresql (`kitdb_backups`)
 */
export class ManagedDatabaseBackupService {
  private readonly manager: BackupManager;
  private readonly dbName: string;
  private readonly config: DatabaseBackupDestinationConfig;
  private readonly localStagingRoot: string;

  constructor(
    manager: BackupManager,
    dbLocation: string,
    config: DatabaseBackupDestinationConfig
  ) {
    this.manager = manager;
    this.dbName = path.basename(path.resolve(dbLocation)) || 'kitdb';
    this.config = config;
    this.localStagingRoot =
      config.provider === 'filesystem'
        ? path.resolve(config.path ?? deriveAutoBackupPath(dbLocation))
        : path.join(path.resolve(dbLocation), '.kitdb_backup_staging');
  }

  getDestinationSummary(): { provider: DatabaseBackupProvider; target: string } {
    switch (this.config.provider) {
      case 'filesystem':
        return { provider: 'filesystem', target: this.localStagingRoot };
      case 'gcs':
      case 's3':
        return {
          provider: this.config.provider,
          target: `${this.config.provider}://${this.config.bucket}/${this.config.prefix ?? this.dbName}`,
        };
      case 'mongodb':
        return {
          provider: 'mongodb',
          target: `${this.config.database ?? 'kitdb_backups'}/${this.dbName}`,
        };
      case 'postgresql':
        return {
          provider: 'postgresql',
          target: `${this.config.schema ?? 'kitdb_backups'}.${this.dbName}`,
        };
    }
  }

  /**
   * Execute one managed, verified backup snapshot to the configured destination.
   * Never overwrites `latest/` until the newly created snapshot passes SHA-256 verification.
   */
  async runManagedBackup(options?: {
    type?: 'full' | 'incremental';
    encryption?: EncryptionConfig | KeyRing;
  }): Promise<{ manifest: BackupManifest; snapshotDir?: string; remoteKey?: string }> {
    const encryption = options?.encryption ?? this.config.encryption;
    const minFree = this.config.minFreeDiskBytes ?? 10 * 1024 * 1024;
    const cap = checkDiskCapacity(this.localStagingRoot, minFree);
    if (!cap.ok) {
      throw new KitBackupError(
        `Insufficient disk space at backup destination (${cap.freeBytes ?? 0} bytes available, requires ${minFree})`,
        'KITDB_BACKUP_DISK_FULL'
      );
    }

    const snapshotsDir = path.join(this.localStagingRoot, 'snapshots');
    fs.mkdirSync(snapshotsDir, { recursive: true });

    const manifest = await this.manager.createBackup({
      destination: snapshotsDir,
      type: options?.type ?? 'full',
      compress: this.config.compress ?? 'gzip',
      encryption,
    });

    const createdDir = path.join(snapshotsDir, manifest.backupId);
    const verified = this.manager.verifyBackup(createdDir, { encryption });
    if (!verified.valid) {
      fs.rmSync(createdDir, { recursive: true, force: true });
      throw new KitBackupError(
        `Snapshot failed verification before promotion: ${verified.error}`,
        'KITDB_BACKUP_INVALID'
      );
    }

    const snapshotName = formatSnapshotDirName(new Date(manifest.createdAt));

    if (this.config.provider === 'filesystem') {
      const namedDir = path.join(snapshotsDir, snapshotName);
      fs.renameSync(createdDir, namedDir);

      // Atomically update `latest/` only after verification succeeded
      const latestTmp = path.join(this.localStagingRoot, `latest.${crypto.randomBytes(3).toString('hex')}.tmp`);
      const latestDir = path.join(this.localStagingRoot, 'latest');
      const latestOld = path.join(this.localStagingRoot, `latest.old.${crypto.randomBytes(3).toString('hex')}.tmp`);
      fs.cpSync(namedDir, latestTmp, { recursive: true });
      if (fs.existsSync(latestDir)) fs.renameSync(latestDir, latestOld);
      fs.renameSync(latestTmp, latestDir);
      if (fs.existsSync(latestOld)) fs.rmSync(latestOld, { recursive: true, force: true });

      this.updateRootIndex(snapshotName, manifest, namedDir);
      return { manifest, snapshotDir: namedDir };
    }

    // Remote destination upload (GCS, S3, MongoDB, PostgreSQL)
    const payloadBuf = fs.readFileSync(path.join(createdDir, manifest.payloadFile));
    let remoteKey = '';

    try {
      if (this.config.provider === 'gcs' || this.config.provider === 's3') {
        const dest = new CloudObjectBackupDestination({
          provider: this.config.provider,
          bucket: this.config.bucket,
          prefix: this.config.prefix ?? `kitdb-backups/${this.dbName}`,
          region: this.config.region,
          endpoint: this.config.endpoint,
          projectId: this.config.projectId,
          client: this.config.cloudClient,
        } as ObjectBackupConfig);
        remoteKey = `snapshots/${snapshotName}/${manifest.payloadFile}`;
        await dest.put(remoteKey, payloadBuf, manifest.sha256);
        const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
        await dest.put(
          `snapshots/${snapshotName}/manifest.json`,
          manifestBuf,
          crypto.createHash('sha256').update(manifestBuf).digest('hex')
        );
      } else if (this.config.provider === 'mongodb') {
        remoteKey = await this.uploadToMongo(snapshotName, manifest, payloadBuf);
      } else if (this.config.provider === 'postgresql') {
        remoteKey = await this.uploadToPostgres(snapshotName, manifest, payloadBuf);
      }
    } finally {
      // Keep local staging tidy for remote backup providers
      fs.rmSync(createdDir, { recursive: true, force: true });
    }

    return { manifest, remoteKey };
  }

  private updateRootIndex(
    snapshotId: string,
    manifest: BackupManifest,
    snapshotDir: string
  ): void {
    const rootManifestPath = path.join(this.localStagingRoot, 'manifest.json');
    let index: RootBackupIndex = {
      databaseName: this.dbName,
      provider: this.config.provider,
      latestSnapshotId: null,
      latestPath: null,
      updatedAt: new Date().toISOString(),
      snapshots: [],
    };
    if (fs.existsSync(rootManifestPath)) {
      try {
        index = JSON.parse(
          fs.readFileSync(rootManifestPath, 'utf8')
        ) as RootBackupIndex;
      } catch {
        // rewrite cleanly
      }
    }
    index.latestSnapshotId = snapshotId;
    index.latestPath = path.relative(this.localStagingRoot, snapshotDir);
    index.updatedAt = new Date().toISOString();
    index.snapshots.push({
      snapshotId,
      backupId: manifest.backupId,
      type: manifest.type,
      createdAt: manifest.createdAt,
      sha256: manifest.sha256,
      entryCount: manifest.entryCount,
      verified: true,
    });
    const tmp = `${rootManifestPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(index, null, 2), 'utf8');
    fs.renameSync(tmp, rootManifestPath);
  }

  getLatestLocalSnapshotPath(): string | null {
    if (this.config.provider !== 'filesystem') return null;
    const latestDir = path.join(this.localStagingRoot, 'latest');
    if (fs.existsSync(path.join(latestDir, 'manifest.json'))) {
      return latestDir;
    }
    return null;
  }

  private async uploadToMongo(
    snapshotId: string,
    manifest: BackupManifest,
    payload: Buffer
  ): Promise<string> {
    let client = this.config.mongoClient;
    let owns = false;
    if (!client) {
      const modName = 'mongodb';
      const mongoMod = (await import(modName)) as {
        MongoClient: new (uri: string) => MongoClientLike;
      };
      client = new mongoMod.MongoClient(this.config.uri!);
      owns = true;
    }
    await client.connect();
    try {
      const db = client.db(this.config.database ?? 'kitdb_backups');
      const col = db.collection(`snapshots_${this.dbName.replace(/\W+/g, '_')}`);
      await col.replaceOne(
        { _id: snapshotId },
        {
          _id: snapshotId,
          databaseName: this.dbName,
          manifest,
          payloadBase64: payload.toString('base64'),
          createdAt: manifest.createdAt,
        },
        { upsert: true }
      );
      return `${this.config.database ?? 'kitdb_backups'}/${snapshotId}`;
    } finally {
      if (owns) await client.close();
    }
  }

  private async uploadToPostgres(
    snapshotId: string,
    manifest: BackupManifest,
    payload: Buffer
  ): Promise<string> {
    let pool = this.config.pgPool;
    let owns = false;
    if (!pool) {
      const modName = 'pg';
      const pgMod = (await import(modName)) as {
        Pool: new (opts: Record<string, unknown>) => PgPoolLike;
      };
      pool = new pgMod.Pool({ connectionString: this.config.uri });
      owns = true;
    }
    const client = await pool.connect();
    const schema = (this.config.schema ?? 'kitdb_backups').replace(/\W+/g, '_');
    try {
      await client.query('BEGIN');
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
      await client.query(
        `CREATE TABLE IF NOT EXISTS "${schema}"."kitdb_snapshots" (
          "snapshot_id" TEXT PRIMARY KEY,
          "database_name" TEXT NOT NULL,
          "manifest" JSONB NOT NULL,
          "payload_base64" TEXT NOT NULL,
          "created_at" TIMESTAMPTZ NOT NULL
        )`
      );
      await client.query(
        `INSERT INTO "${schema}"."kitdb_snapshots" ("snapshot_id", "database_name", "manifest", "payload_base64", "created_at")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("snapshot_id") DO UPDATE SET "manifest" = EXCLUDED."manifest", "payload_base64" = EXCLUDED."payload_base64"`,
        [
          snapshotId,
          this.dbName,
          JSON.stringify(manifest),
          payload.toString('base64'),
          manifest.createdAt,
        ]
      );
      await client.query('COMMIT');
      return `${schema}.kitdb_snapshots/${snapshotId}`;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    } finally {
      client.release?.();
      if (owns) await pool.end();
    }
  }
}
