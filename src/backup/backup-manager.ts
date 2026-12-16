import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  createStorageEngine,
  type EngineKind,
  type KVEntry,
  type StorageEngine,
} from '../engine/index.js';
import { KitBackupError } from '../errors.js';
import {
  decryptBuffer,
  encryptBuffer,
  KeyRing,
  type EncryptionConfig,
} from '../security/crypto.js';
import type { AuditLogger, KitPermission } from '../security/access-control.js';
import {
  CHANGELOG_PREFIX,
  CHANGELOG_SEQ_KEY,
  padChangeSeq,
  type ChangeEvent,
  type ChangeLog,
} from '../sync/change-log.js';

export type BackupType = 'full' | 'incremental';
export type CompressionType = 'none' | 'gzip' | 'brotli';

export interface BackupManifest {
  formatVersion: 1;
  backupId: string;
  type: BackupType;
  status: 'completed';
  createdAt: string;
  parentId: string | null;
  baseSeq: number;
  endSeq: number;
  entryCount: number;
  compression: CompressionType;
  encrypted: boolean;
  encryptionMeta?: {
    algorithm: 'aes-256-gcm';
    keyId: string;
    iv: string;
    authTag: string;
  };
  payloadFile: string;
  payloadBytes: number;
  rawBytes: number;
  sha256: string;
  rawSha256: string;
  durationMs: number;
  sourceEngine: string;
}

export interface BackupOptions {
  /** Target directory where backup folder will be created (supports local, external drive, UNC/network paths). */
  destination: string;
  /** 'full' (default) or 'incremental' (only changes since last backup in destination). */
  type?: BackupType;
  /** Compression algorithm: true -> 'gzip', 'gzip', 'brotli', or false/'none'. */
  compress?: boolean | CompressionType;
  /** Optional AES-256-GCM encryption configuration or KeyRing. */
  encryption?: EncryptionConfig | KeyRing;
  /** Explicit parent backup ID for incremental backups (defaults to latest completed backup in destination). */
  parentId?: string;
}

export interface BackupVerificationResult {
  valid: boolean;
  backupId?: string;
  type?: BackupType;
  entryCount?: number;
  error?: string;
}

export interface RetentionPolicy {
  maxBackups?: number;
  maxAgeMs?: number;
  keepFullBackups?: number;
}

export interface ScheduleBackupOptions extends BackupOptions {
  intervalMs: number;
  /** Force a full backup every N scheduled runs when type is 'incremental' (default: 7). */
  fullEveryN?: number;
  retention?: RetentionPolicy;
  onBackup?: (manifest: BackupManifest) => void;
  onError?: (err: Error) => void;
}

export interface RestoreOptions {
  /** Decryption key/KeyRing if backup is encrypted. */
  encryption?: EncryptionConfig | KeyRing;
  /** Target storage engine for the restored database (default: 'auto'). */
  engine?: EngineKind;
  /** Overwrite destination DB if it already exists (default: false). */
  overwrite?: boolean;
  /** Optional callback to rebuild model indexes after incremental replay. */
  onRestoreComplete?: (targetPath: string) => Promise<void> | void;
}

export interface RestoreResult {
  restoredTo: string;
  appliedBackups: string[];
  entriesRestored: number;
  eventsReplayed: number;
  durationMs: number;
}

export interface BackupHost {
  getEngine(): StorageEngine;
  getChangeLog(): ChangeLog;
  assertPermission?(action: KitPermission, resource?: string): void;
  getAuditLogger?(): AuditLogger;
  recordBackupMetric?(kind: 'backup' | 'restore', bytes: number, durationMs: number): void;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function normalizeCompression(opt?: boolean | CompressionType): CompressionType {
  if (opt === true) return 'gzip';
  if (!opt || opt === 'none') return 'none';
  return opt;
}

function compressBuf(buf: Buffer, mode: CompressionType): Buffer {
  if (mode === 'gzip') return zlib.gzipSync(buf, { level: 6 });
  if (mode === 'brotli') return zlib.brotliCompressSync(buf);
  return buf;
}

function decompressBuf(buf: Buffer, mode: CompressionType): Buffer {
  if (mode === 'gzip') return zlib.gunzipSync(buf);
  if (mode === 'brotli') return zlib.brotliDecompressSync(buf);
  return buf;
}

function resolveKeyRing(enc?: EncryptionConfig | KeyRing): KeyRing | null {
  if (!enc) return null;
  return enc instanceof KeyRing ? enc : new KeyRing(enc);
}

/**
 * Production Backup & Restoration Manager for KitDB.
 * Supports consistent snapshots, full & incremental backups, compression,
 * AES-256-GCM encryption, manifests & SHA-256 verification, retention,
 * scheduling, and crash-safe staging restoration.
 */
export class BackupManager {
  private readonly host: BackupHost;

  constructor(host: BackupHost) {
    this.host = host;
  }

  /**
   * Create a consistent full or incremental backup at any valid filesystem/network path.
   */
  async createBackup(options: BackupOptions): Promise<BackupManifest> {
    this.host.assertPermission?.('backup', options.destination);
    const start = performance.now();

    const destRoot = path.resolve(options.destination);
    fs.mkdirSync(destRoot, { recursive: true });

    const requestedType: BackupType = options.type ?? 'full';
    const compression = normalizeCompression(options.compress);
    const keyRing = resolveKeyRing(options.encryption);

    let parentManifest: BackupManifest | null = null;
    let effectiveType: BackupType = requestedType;

    if (requestedType === 'incremental') {
      const existing = this.listBackups(destRoot);
      if (options.parentId) {
        parentManifest =
          existing.find((b) => b.backupId === options.parentId) ?? null;
        if (!parentManifest) {
          throw new KitBackupError(
            `Parent backup "${options.parentId}" not found in ${destRoot}`,
            'KITDB_BACKUP_PARENT_MISSING'
          );
        }
      } else if (existing.length > 0) {
        parentManifest = existing[existing.length - 1];
      } else {
        // First backup in destination automatically promotes to full backup
        effectiveType = 'full';
      }
    }

    const backupId = `bkp_${new Date().toISOString().replace(/[:.]/g, '-')}_${crypto.randomBytes(4).toString('hex')}`;
    const finalDir = path.join(destRoot, backupId);
    const stagingDir = path.join(destRoot, `${backupId}.tmp`);

    const engine = this.host.getEngine();
    const snapshot = engine.createSnapshot();

    try {
      let baseSeq = 0;
      let endSeq = 0;
      let lines: string[] = [];

      const seqStr = snapshot.get(CHANGELOG_SEQ_KEY);
      endSeq = seqStr ? Number(seqStr) || 0 : 0;

      if (effectiveType === 'full') {
        const allEntries = snapshot.scan();
        lines = allEntries.map((e) => JSON.stringify(e));
      } else {
        baseSeq = parentManifest!.endSeq;
        const gtKey =
          baseSeq > 0 ? `${CHANGELOG_PREFIX}${padChangeSeq(baseSeq)}` : undefined;
        const logEntries = snapshot.scan({
          prefix: CHANGELOG_PREFIX,
          gt: gtKey,
        });
        lines = logEntries.map((e) => e.value);
      }

      const rawBuf = Buffer.from(
        lines.length > 0 ? lines.join('\n') + '\n' : '',
        'utf8'
      );
      const rawSha256 = sha256Hex(rawBuf);

      let payloadBuf = compressBuf(rawBuf, compression);
      let encryptionMeta: BackupManifest['encryptionMeta'];

      if (keyRing) {
        const enc = encryptBuffer(payloadBuf, keyRing);
        payloadBuf = enc.ciphertext;
        encryptionMeta = {
          algorithm: 'aes-256-gcm',
          keyId: enc.keyId,
          iv: enc.iv,
          authTag: enc.authTag,
        };
      }

      const payloadSha256 = sha256Hex(payloadBuf);
      const ext =
        compression === 'gzip'
          ? '.jsonl.gz'
          : compression === 'brotli'
            ? '.jsonl.br'
            : '.jsonl';
      const payloadFile = `data${ext}${keyRing ? '.enc' : ''}`;

      // Atomic staging write -> fsync -> rename to protect against power loss / interrupted backup
      fs.mkdirSync(stagingDir, { recursive: true });
      const payloadPath = path.join(stagingDir, payloadFile);
      const fd = fs.openSync(payloadPath, 'w');
      try {
        fs.writeSync(fd, payloadBuf);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }

      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const manifest: BackupManifest = {
        formatVersion: 1,
        backupId,
        type: effectiveType,
        status: 'completed',
        createdAt: new Date().toISOString(),
        parentId: parentManifest ? parentManifest.backupId : null,
        baseSeq,
        endSeq,
        entryCount: lines.length,
        compression,
        encrypted: Boolean(keyRing),
        encryptionMeta,
        payloadFile,
        payloadBytes: payloadBuf.length,
        rawBytes: rawBuf.length,
        sha256: payloadSha256,
        rawSha256,
        durationMs,
        sourceEngine: engine.engineName,
      };

      const manifestPath = path.join(stagingDir, 'manifest.json');
      const mfd = fs.openSync(manifestPath, 'w');
      try {
        fs.writeSync(mfd, JSON.stringify(manifest, null, 2), 0, 'utf8');
        fs.fsyncSync(mfd);
      } finally {
        fs.closeSync(mfd);
      }

      fs.renameSync(stagingDir, finalDir);

      this.host.recordBackupMetric?.('backup', payloadBuf.length, durationMs);
      this.host.getAuditLogger?.().record(
        'backup.create',
        'success',
        {
          backupId,
          type: effectiveType,
          entryCount: lines.length,
          payloadBytes: payloadBuf.length,
          encrypted: Boolean(keyRing),
        },
        finalDir
      );

      return manifest;
    } catch (err) {
      try {
        if (fs.existsSync(stagingDir)) {
          fs.rmSync(stagingDir, { recursive: true, force: true });
        }
      } catch {
        // ignore cleanup errors
      }
      this.host.getAuditLogger?.().record(
        'backup.create',
        'failure',
        { error: err instanceof Error ? err.message : String(err) },
        destRoot
      );
      throw err;
    } finally {
      snapshot.release();
    }
  }

  /**
   * Remove leftover `.tmp` directories from interrupted backup or restore runs.
   */
  cleanupInterrupted(destinationDir: string): string[] {
    const destRoot = path.resolve(destinationDir);
    if (!fs.existsSync(destRoot)) return [];
    const removed: string[] = [];
    for (const name of fs.readdirSync(destRoot)) {
      if (name.endsWith('.tmp')) {
        const full = path.join(destRoot, name);
        fs.rmSync(full, { recursive: true, force: true });
        removed.push(name);
      }
    }
    return removed;
  }

  /**
   * List all completed backups in a destination directory, sorted oldest -> newest.
   */
  listBackups(destinationDir: string): BackupManifest[] {
    const destRoot = path.resolve(destinationDir);
    if (!fs.existsSync(destRoot)) return [];
    const manifests: BackupManifest[] = [];

    for (const entry of fs.readdirSync(destRoot)) {
      if (entry.endsWith('.tmp')) continue;
      const manifestPath = path.join(destRoot, entry, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(
          fs.readFileSync(manifestPath, 'utf8')
        ) as BackupManifest;
        if (parsed.status === 'completed' && parsed.backupId) {
          manifests.push(parsed);
        }
      } catch {
        // skip corrupted/incomplete folder
      }
    }

    manifests.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return manifests;
  }

  /**
   * Verify a backup's manifest, payload checksum, decryption, decompression, and record parsing.
   */
  verifyBackup(
    backupDirPath: string,
    options: { encryption?: EncryptionConfig | KeyRing } = {}
  ): BackupVerificationResult {
    const dir = path.resolve(backupDirPath);
    const manifestPath = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      return { valid: false, error: 'manifest.json not found' };
    }

    let manifest: BackupManifest;
    try {
      manifest = JSON.parse(
        fs.readFileSync(manifestPath, 'utf8')
      ) as BackupManifest;
    } catch (err) {
      return {
        valid: false,
        error: `Invalid manifest.json: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const payloadPath = path.join(dir, manifest.payloadFile);
    if (!fs.existsSync(payloadPath)) {
      return {
        valid: false,
        backupId: manifest.backupId,
        error: `Payload file ${manifest.payloadFile} not found`,
      };
    }

    try {
      const payloadBuf = fs.readFileSync(payloadPath);
      if (sha256Hex(payloadBuf) !== manifest.sha256) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: 'Payload SHA-256 checksum mismatch (backup may be corrupted)',
        };
      }

      let rawBuf: Buffer = payloadBuf;
      if (manifest.encrypted) {
        const keyRing = resolveKeyRing(options.encryption);
        if (!keyRing || !manifest.encryptionMeta) {
          return {
            valid: false,
            backupId: manifest.backupId,
            error: 'Backup is encrypted; provide encryption key to verify',
          };
        }
        rawBuf = decryptBuffer(rawBuf, keyRing, manifest.encryptionMeta);
      }

      rawBuf = decompressBuf(rawBuf, manifest.compression);
      if (sha256Hex(rawBuf) !== manifest.rawSha256) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: 'Decompressed raw SHA-256 checksum mismatch',
        };
      }

      const text = rawBuf.toString('utf8');
      const lines = text.split('\n').filter((l) => l.trim().length > 0);
      if (lines.length !== manifest.entryCount) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: `Expected ${manifest.entryCount} entries, found ${lines.length}`,
        };
      }
      for (const line of lines) {
        JSON.parse(line);
      }

      return {
        valid: true,
        backupId: manifest.backupId,
        type: manifest.type,
        entryCount: lines.length,
      };
    } catch (err) {
      return {
        valid: false,
        backupId: manifest.backupId,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Apply retention policy while never deleting a full backup still referenced by a retained incremental.
   */
  applyRetention(
    destinationDir: string,
    policy: RetentionPolicy
  ): { deleted: string[]; kept: string[] } {
    this.host.assertPermission?.('backup', destinationDir);
    const destRoot = path.resolve(destinationDir);
    const all = this.listBackups(destRoot);
    const now = Date.now();
    const keepIds = new Set<string>();

    // Determine initial set to keep
    let candidates = [...all];
    if (policy.maxAgeMs !== undefined) {
      candidates = candidates.filter(
        (b) => now - new Date(b.createdAt).getTime() <= policy.maxAgeMs!
      );
    }
    if (policy.maxBackups !== undefined && candidates.length > policy.maxBackups) {
      candidates = candidates.slice(candidates.length - policy.maxBackups);
    }
    for (const c of candidates) keepIds.add(c.backupId);

    // Ensure minimum full backups kept
    if (policy.keepFullBackups !== undefined) {
      const fulls = all.filter((b) => b.type === 'full');
      for (const f of fulls.slice(-policy.keepFullBackups)) {
        keepIds.add(f.backupId);
      }
    }

    // Protect entire parent chain of any kept incremental backup!
    const byId = new Map(all.map((b) => [b.backupId, b]));
    for (const id of Array.from(keepIds)) {
      let curr = byId.get(id);
      while (curr?.parentId) {
        keepIds.add(curr.parentId);
        curr = byId.get(curr.parentId);
      }
    }

    const deleted: string[] = [];
    const kept: string[] = [];
    for (const b of all) {
      if (keepIds.has(b.backupId)) {
        kept.push(b.backupId);
      } else {
        fs.rmSync(path.join(destRoot, b.backupId), { recursive: true, force: true });
        deleted.push(b.backupId);
      }
    }

    return { deleted, kept };
  }

  /**
   * Schedule recurring automatic backups with optional incremental rotation & retention.
   */
  scheduleBackup(options: ScheduleBackupOptions): {
    stop(): void;
    runNow(): Promise<BackupManifest>;
  } {
    let runCount = 0;
    const fullEveryN = options.fullEveryN ?? 7;

    const runNow = async (): Promise<BackupManifest> => {
      runCount++;
      const useFull =
        options.type === 'full' ||
        runCount === 1 ||
        (options.type === 'incremental' && runCount % fullEveryN === 1);

      const manifest = await this.createBackup({
        ...options,
        type: useFull ? 'full' : (options.type ?? 'full'),
      });
      if (options.retention) {
        this.applyRetention(options.destination, options.retention);
      }
      options.onBackup?.(manifest);
      return manifest;
    };

    const timer = setInterval(() => {
      runNow().catch((err) => {
        options.onError?.(err instanceof Error ? err : new Error(String(err)));
      });
    }, options.intervalMs);
    timer.unref();

    return {
      stop(): void {
        clearInterval(timer);
      },
      runNow,
    };
  }

  /**
   * Restore a full backup (or an incremental backup + its parent chain) into a target DB path.
   * Uses crash-safe staging and atomic swap.
   */
  async restoreBackup(
    backupDirPath: string,
    targetDbPath: string,
    options: RestoreOptions = {}
  ): Promise<RestoreResult> {
    this.host.assertPermission?.('restore', targetDbPath);
    const start = performance.now();

    const leafDir = path.resolve(backupDirPath);
    const parentRoot = path.dirname(leafDir);
    const targetAbs = path.resolve(targetDbPath);

    if (fs.existsSync(targetAbs) && !options.overwrite) {
      throw new KitBackupError(
        `Restore target "${targetAbs}" already exists. Pass { overwrite: true } to replace it.`,
        'KITDB_RESTORE_EXISTS'
      );
    }

    // Resolve full -> incremental chain
    const chain: Array<{ dir: string; manifest: BackupManifest }> = [];
    let currentDir = leafDir;
    const visited = new Set<string>();

    while (true) {
      const check = this.verifyBackup(currentDir, {
        encryption: options.encryption,
      });
      if (!check.valid) {
        throw new KitBackupError(
          `Backup verification failed for ${currentDir}: ${check.error}`,
          'KITDB_BACKUP_INVALID'
        );
      }

      const manifest = JSON.parse(
        fs.readFileSync(path.join(currentDir, 'manifest.json'), 'utf8')
      ) as BackupManifest;

      if (visited.has(manifest.backupId)) {
        throw new KitBackupError('Cyclic backup parent chain detected');
      }
      visited.add(manifest.backupId);
      chain.unshift({ dir: currentDir, manifest });

      if (manifest.type === 'full' || !manifest.parentId) {
        break;
      }
      currentDir = path.join(parentRoot, manifest.parentId);
    }

    if (chain[0].manifest.type !== 'full') {
      throw new KitBackupError(
        'Cannot restore incremental backup without a base full backup'
      );
    }

    const keyRing = resolveKeyRing(options.encryption);
    const stagingPath = `${targetAbs}.restore-${crypto.randomBytes(4).toString('hex')}.tmp`;
    const rollbackPath = `${targetAbs}.pre-restore-${crypto.randomBytes(4).toString('hex')}.tmp`;

    let entriesRestored = 0;
    let eventsReplayed = 0;
    let totalBytes = 0;

    const readLines = (dir: string, m: BackupManifest): string[] => {
      let buf: Buffer = fs.readFileSync(path.join(dir, m.payloadFile));
      totalBytes += buf.length;
      if (m.encrypted && m.encryptionMeta && keyRing) {
        buf = decryptBuffer(buf, keyRing, m.encryptionMeta);
      }
      buf = decompressBuf(buf, m.compression);
      return buf
        .toString('utf8')
        .split('\n')
        .filter((l) => l.trim().length > 0);
    };

    const stagingEngine = createStorageEngine(
      stagingPath,
      options.engine ?? 'auto',
      { durability: 'durable' }
    );

    try {
      stagingEngine.open();

      // 1. Load full base backup
      const base = chain[0];
      const baseLines = readLines(base.dir, base.manifest);
      const baseOps = baseLines.map((line) => {
        const entry = JSON.parse(line) as KVEntry;
        return { type: 'put' as const, key: entry.key, value: entry.value };
      });
      const chunkSize = 500;
      for (let i = 0; i < baseOps.length; i += chunkSize) {
        stagingEngine.batch(baseOps.slice(i, i + chunkSize), true);
      }
      entriesRestored = baseOps.length;

      // 2. Replay incremental ChangeLog backups in order
      for (let i = 1; i < chain.length; i++) {
        const inc = chain[i];
        const incLines = readLines(inc.dir, inc.manifest);
        for (const line of incLines) {
          const ev = JSON.parse(line) as ChangeEvent;
          const docKey = `doc:${ev.collection}:${ev.docId}`;
          const ops: Array<{ type: 'put' | 'del'; key: string; value?: string }> = [
            {
              type: 'put',
              key: `${CHANGELOG_PREFIX}${padChangeSeq(ev.seq)}`,
              value: line,
            },
            {
              type: 'put',
              key: CHANGELOG_SEQ_KEY,
              value: String(ev.seq),
            },
          ];

          if (ev.op === 'delete') {
            ops.push({ type: 'del', key: docKey });
          } else if (ev.docJson !== undefined) {
            ops.push({ type: 'put', key: docKey, value: ev.docJson });
          }
          stagingEngine.batch(ops, true);
          eventsReplayed++;
        }
      }

      const integrity = stagingEngine.verifyIntegrity();
      if (!integrity.ok) {
        throw new KitBackupError(
          `Restored database failed integrity verification: ${integrity.error}`
        );
      }

      stagingEngine.close();

      // Atomic swap into targetDbPath with rollback protection
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      const hadExisting = fs.existsSync(targetAbs);
      if (hadExisting) {
        fs.renameSync(targetAbs, rollbackPath);
      }
      try {
        fs.renameSync(stagingPath, targetAbs);
        if (hadExisting && fs.existsSync(rollbackPath)) {
          fs.rmSync(rollbackPath, { recursive: true, force: true });
        }
      } catch (swapErr) {
        if (hadExisting && fs.existsSync(rollbackPath) && !fs.existsSync(targetAbs)) {
          fs.renameSync(rollbackPath, targetAbs);
        }
        throw swapErr;
      }

      if (options.onRestoreComplete) {
        await options.onRestoreComplete(targetAbs);
      }

      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordBackupMetric?.('restore', totalBytes, durationMs);
      this.host.getAuditLogger?.().record(
        'backup.restore',
        'success',
        {
          appliedBackups: chain.map((c) => c.manifest.backupId),
          entriesRestored,
          eventsReplayed,
        },
        targetAbs
      );

      return {
        restoredTo: targetAbs,
        appliedBackups: chain.map((c) => c.manifest.backupId),
        entriesRestored,
        eventsReplayed,
        durationMs,
      };
    } catch (err) {
      try {
        if (stagingEngine.isOpen()) stagingEngine.close();
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(stagingPath)) {
          fs.rmSync(stagingPath, { recursive: true, force: true });
        }
      } catch {
        // ignore
      }
      this.host.getAuditLogger?.().record(
        'backup.restore',
        'failure',
        { error: err instanceof Error ? err.message : String(err) },
        targetAbs
      );
      throw err;
    }
  }
}
