import type {
  BatchOp,
  DurabilityPolicy,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageSnapshot,
  StorageStats,
} from '../engine/types.js';
import { KitDBError } from '../errors.js';
import type { MongoClientLike } from '../sync/adapters/mongo-adapter.js';
import type { PgPoolLike } from '../sync/adapters/postgres-adapter.js';

/**
 * Direct Remote Provider Bridge:
 * Allows `KitDB.connect({ database: { provider: 'mongodb' | 'postgresql', uri } })`
 * to expose the exact same Zod-validated Mongoose-style ODM (`db.model(...)`)
 * while reading/writing directly to remote MongoDB collections or PostgreSQL JSONB tables.
 */
export class RemoteProviderEngine implements StorageEngine {
  public readonly engineName = 'memory' as const;
  public readonly location: string;
  public readonly durability: DurabilityPolicy = 'durable';
  public readonly remoteProvider: 'mongodb' | 'postgresql';

  private opened = false;
  private cache = new Map<string, string>();
  private mongoClient?: MongoClientLike;
  private mongoDbName?: string;
  private pgPool?: PgPoolLike;
  private pgSchema: string;
  private ownsDriver = false;
  private ensuredPgTables = new Set<string>();

  constructor(options: {
    provider: 'mongodb' | 'postgresql';
    uri: string;
    database?: string;
    schema?: string;
    mongoClient?: MongoClientLike;
    pgPool?: PgPoolLike;
  }) {
    this.remoteProvider = options.provider;
    this.location = options.uri;
    this.mongoDbName = options.database;
    this.pgSchema = (options.schema ?? 'public').replace(/\W+/g, '_');
    this.mongoClient = options.mongoClient;
    this.pgPool = options.pgPool;
  }

  async connectRemote(): Promise<void> {
    if (this.opened) return;

    if (this.remoteProvider === 'mongodb') {
      if (!this.mongoClient) {
        try {
          const modName = 'mongodb';
          const mod = (await import(modName)) as {
            MongoClient: new (uri: string) => MongoClientLike;
          };
          this.mongoClient = new mod.MongoClient(this.location);
          this.ownsDriver = true;
        } catch (err) {
          throw new KitDBError(
            `Failed to load MongoDB driver ("mongodb"): ${err instanceof Error ? err.message : String(err)}`,
            'KITDB_REMOTE_DRIVER_MISSING'
          );
        }
      }
      await this.mongoClient.connect();
      this.opened = true;
      return;
    }

    // PostgreSQL
    if (!this.pgPool) {
      try {
        const modName = 'pg';
        const mod = (await import(modName)) as {
          Pool: new (opts: Record<string, unknown>) => PgPoolLike;
        };
        this.pgPool = new mod.Pool({ connectionString: this.location });
        this.ownsDriver = true;
      } catch (err) {
        throw new KitDBError(
          `Failed to load PostgreSQL driver ("pg"): ${err instanceof Error ? err.message : String(err)}`,
          'KITDB_REMOTE_DRIVER_MISSING'
        );
      }
    }
    this.opened = true;
  }

  async disconnectRemote(): Promise<void> {
    if (!this.opened) return;
    if (this.ownsDriver) {
      if (this.mongoClient) await this.mongoClient.close();
      if (this.pgPool) await this.pgPool.end();
    }
    this.opened = false;
  }

  private parseDocKey(key: string): { collection: string; id: string } | null {
    if (!key.startsWith('doc:')) return null;
    const rest = key.slice(4);
    const idx = rest.indexOf(':');
    if (idx <= 0) return null;
    return { collection: rest.slice(0, idx), id: rest.slice(idx + 1) };
  }

  private mirrorOpAsync(op: BatchOp): void {
    const parsed = this.parseDocKey(op.key);
    if (!parsed) return;

    if (this.remoteProvider === 'mongodb' && this.mongoClient) {
      const col = this.mongoClient
        .db(this.mongoDbName)
        .collection(parsed.collection);
      if (op.type === 'del') {
        void col.deleteOne({ _id: parsed.id });
      } else if (op.value) {
        const doc = JSON.parse(op.value) as Record<string, unknown>;
        void col.replaceOne({ _id: parsed.id }, { ...doc, _id: parsed.id }, { upsert: true });
      }
      return;
    }

    if (this.remoteProvider === 'postgresql' && this.pgPool) {
      const safeTable = parsed.collection.replace(/\W+/g, '_');
      const qualified = `"${this.pgSchema}"."${safeTable}"`;
      void (async () => {
        if (!this.ensuredPgTables.has(qualified)) {
          await this.pgPool!.query(
            `CREATE TABLE IF NOT EXISTS ${qualified} ("id" TEXT PRIMARY KEY, "data" JSONB NOT NULL, "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW())`
          );
          this.ensuredPgTables.add(qualified);
        }
        if (op.type === 'del') {
          await this.pgPool!.query(`DELETE FROM ${qualified} WHERE "id" = $1`, [
            parsed.id,
          ]);
        } else if (op.value) {
          await this.pgPool!.query(
            `INSERT INTO ${qualified} ("id", "data", "updated_at") VALUES ($1, $2, NOW()) ON CONFLICT ("id") DO UPDATE SET "data" = EXCLUDED."data", "updated_at" = NOW()`,
            [parsed.id, op.value]
          );
        }
      })();
    }
  }

  /**
   * Flush/hydrate a collection from the remote MongoDB or PostgreSQL database.
   */
  async hydrateCollection(collectionName: string): Promise<number> {
    if (this.remoteProvider === 'mongodb' && this.mongoClient) {
      const docs = await this.mongoClient
        .db(this.mongoDbName)
        .collection(collectionName)
        .find({})
        .toArray();
      for (const doc of docs) {
        const id = String(doc._id);
        this.cache.set(`doc:${collectionName}:${id}`, JSON.stringify(doc));
      }
      return docs.length;
    }

    if (this.remoteProvider === 'postgresql' && this.pgPool) {
      const safeTable = collectionName.replace(/\W+/g, '_');
      const qualified = `"${this.pgSchema}"."${safeTable}"`;
      const res = await this.pgPool.query(`SELECT "id", "data" FROM ${qualified}`);
      for (const row of res.rows) {
        const dataStr =
          typeof row.data === 'string' ? row.data : JSON.stringify(row.data);
        this.cache.set(`doc:${collectionName}:${String(row.id)}`, dataStr);
      }
      return res.rows.length;
    }
    return 0;
  }

  open(): void {
    this.opened = true;
  }

  close(): void {
    this.opened = false;
  }

  isOpen(): boolean {
    return this.opened;
  }

  put(key: string, value: string): void {
    this.cache.set(key, value);
    this.mirrorOpAsync({ type: 'put', key, value });
  }

  get(key: string): string | null {
    const val = this.cache.get(key);
    return val === undefined ? null : val;
  }

  del(key: string): void {
    this.cache.delete(key);
    this.mirrorOpAsync({ type: 'del', key });
  }

  batch(ops: BatchOp[]): void {
    for (const op of ops) {
      if (op.type === 'put') {
        this.cache.set(op.key, op.value ?? '');
      } else {
        this.cache.delete(op.key);
      }
      this.mirrorOpAsync(op);
    }
  }

  scan(options: ScanOptions = {}): KVEntry[] {
    const { prefix, gte, gt, lte, lt, limit, reverse } = options;
    const keys = Array.from(this.cache.keys()).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    if (reverse) keys.reverse();
    const out: KVEntry[] = [];
    for (const k of keys) {
      if (prefix !== undefined && !k.startsWith(prefix)) continue;
      if (gte !== undefined && k < gte) continue;
      if (gt !== undefined && k <= gt) continue;
      if (lte !== undefined && k > lte) continue;
      if (lt !== undefined && k >= lt) continue;
      out.push({ key: k, value: this.cache.get(k)! });
      if (limit !== undefined && limit >= 0 && out.length >= limit) break;
    }
    return out;
  }

  async batchAsync(ops: BatchOp[]): Promise<void> {
    this.batch(ops);
  }

  async scanAsync(options?: ScanOptions): Promise<KVEntry[]> {
    return this.scan(options);
  }

  createSnapshot(): StorageSnapshot {
    const frozen = new Map(this.cache);
    return {
      get: (k) => frozen.get(k) ?? null,
      scan: (opts) => {
        const res: KVEntry[] = [];
        for (const [k, v] of frozen.entries()) {
          if (opts?.prefix && !k.startsWith(opts.prefix)) continue;
          res.push({ key: k, value: v });
        }
        return res;
      },
      release: () => frozen.clear(),
    };
  }

  verifyIntegrity(): IntegrityReport {
    return { ok: this.opened, keysVerified: this.cache.size };
  }

  repair(): void {
    // Managed by remote database
  }

  compactRange(): void {
    // Managed by remote database
  }

  async compactRangeAsync(): Promise<void> {
    // Managed by remote database
  }

  getStats(): StorageStats {
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes: 0,
      fileCount: 0,
      compactions: 0,
    };
  }

  destroy(): void {
    this.cache.clear();
    this.opened = false;
  }
}
