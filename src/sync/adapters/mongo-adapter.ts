import { KitSyncError } from '../../errors.js';
import { validateExternalTlsUrl } from '../../security/access-control.js';
import type {
  PullBatchResult,
  PushBatchResult,
  RemoteChange,
  SyncAdapter,
  SyncPushItem,
} from '../types.js';

/**
 * Minimal structural interface matching the official `mongodb` Node.js driver.
 * Allows seamless use with `mongodb` (optional peer dependency) OR custom/mock drivers in tests.
 */
export interface MongoCollectionLike {
  replaceOne(
    filter: Record<string, unknown>,
    replacement: Record<string, unknown>,
    options?: { upsert?: boolean }
  ): Promise<unknown>;
  deleteOne(filter: Record<string, unknown>): Promise<unknown>;
  find(filter: Record<string, unknown>): {
    toArray(): Promise<Array<Record<string, unknown>>>;
  };
}

export interface MongoDbLike {
  collection(name: string): MongoCollectionLike;
}

export interface MongoClientLike {
  connect(): Promise<unknown>;
  close(): Promise<void>;
  db(dbName?: string): MongoDbLike;
}

export interface MongoSyncOptions {
  id?: string;
  /** MongoDB connection URI (mongodb:// or mongodb+srv://). */
  url: string;
  /** Target MongoDB database name (optional if specified in URL). */
  database?: string;
  /** Map KitDB collection names -> MongoDB collection names. */
  collectionMap?: Record<string, string>;
  /** Require TLS on the connection URL (defaults to true in production). */
  requireTls?: boolean;
  /** Additional MongoClient driver options (auth, tlsCAFile, etc.). */
  driverOptions?: Record<string, unknown>;
  /** Collections to pull during bidirectional sync. */
  pullCollections?: string[];
  /** Optional pre-configured MongoClientLike (for pooling or unit testing without network). */
  client?: MongoClientLike;
}

const TOMBSTONE_COLLECTION = '_kitdb_tombstones';

/**
 * MongoDB Synchronization Adapter:
 * - Initial full sync & incremental push (insert, update, delete with _id preservation)
 * - Collection mapping, TLS/auth validation, deletion tombstones, and bidirectional pull
 * - Zero mandatory runtime dependency on `mongodb` in KitDB core (dynamically imported on connect)
 */
export class MongoSyncAdapter implements SyncAdapter {
  public readonly id: string;
  public readonly type = 'mongodb' as const;
  private readonly options: MongoSyncOptions;
  private client: MongoClientLike | null = null;
  private ownsClient = false;

  constructor(options: MongoSyncOptions) {
    this.id = options.id ?? 'mongodb';
    const requireTls =
      options.requireTls ?? process.env.NODE_ENV === 'production';
    validateExternalTlsUrl(options.url, { requireTls });
    this.options = options;
  }

  private mapCollection(kitCollection: string): string {
    return this.options.collectionMap?.[kitCollection] ?? kitCollection;
  }

  async connect(): Promise<void> {
    if (this.client) return;
    if (this.options.client) {
      this.client = this.options.client;
      this.ownsClient = false;
      await this.client.connect();
      return;
    }

    try {
      // Dynamic import so KitDB core does not depend on `mongodb` unless used
      const modName = 'mongodb';
      const mongoMod = (await import(modName)) as {
        MongoClient: new (
          url: string,
          opts?: Record<string, unknown>
        ) => MongoClientLike;
      };
      this.client = new mongoMod.MongoClient(
        this.options.url,
        this.options.driverOptions
      );
      this.ownsClient = true;
      await this.client.connect();
    } catch (err) {
      throw new KitSyncError(
        `Failed to load/connect MongoDB driver: ${err instanceof Error ? err.message : String(err)}`,
        'KITDB_MONGO_CONNECT_ERROR'
      );
    }
  }

  async disconnect(): Promise<void> {
    if (this.client && this.ownsClient) {
      await this.client.close();
      this.client = null;
    }
  }

  private getDb(): MongoDbLike {
    if (!this.client) {
      throw new KitSyncError('MongoSyncAdapter is not connected');
    }
    return this.client.db(this.options.database);
  }

  async pushFull(
    collections: Record<string, Array<Record<string, unknown>>>
  ): Promise<{ pushed: number }> {
    const db = this.getDb();
    let pushed = 0;
    for (const [col, docs] of Object.entries(collections)) {
      const targetCol = db.collection(this.mapCollection(col));
      for (const doc of docs) {
        const id = String(doc._id);
        await targetCol.replaceOne({ _id: id }, { ...doc, _id: id }, { upsert: true });
        pushed++;
      }
    }
    return { pushed };
  }

  async pushChanges(events: SyncPushItem[]): Promise<PushBatchResult> {
    const db = this.getDb();
    const succeededSeqs: number[] = [];
    const failed: Array<{ seq: number; error: string }> = [];

    for (const ev of events) {
      try {
        const targetName = this.mapCollection(ev.collection);
        const col = db.collection(targetName);
        if (ev.op === 'delete' || ev.tombstone) {
          await col.deleteOne({ _id: ev.docId });
          await db.collection(TOMBSTONE_COLLECTION).replaceOne(
            { _id: `${ev.collection}:${ev.docId}` },
            {
              _id: `${ev.collection}:${ev.docId}`,
              collection: ev.collection,
              docId: ev.docId,
              deletedAt: ev.timestamp,
            },
            { upsert: true }
          );
        } else if (ev.doc) {
          await col.replaceOne(
            { _id: ev.docId },
            { ...ev.doc, _id: ev.docId, _kitSyncedAt: ev.timestamp },
            { upsert: true }
          );
        }
        succeededSeqs.push(ev.seq);
      } catch (err) {
        failed.push({
          seq: ev.seq,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { succeededSeqs, failed };
  }

  async pullChanges(sinceCursor: string | null): Promise<PullBatchResult> {
    const db = this.getDb();
    const collections = this.options.pullCollections ?? [];
    const sinceDate = sinceCursor ? new Date(sinceCursor) : new Date(0);
    const changes: RemoteChange[] = [];
    let latestIso = sinceCursor;

    const trackLatest = (ts?: string) => {
      if (ts && (!latestIso || ts > latestIso)) {
        latestIso = ts;
      }
    };

    for (const col of collections) {
      const target = db.collection(this.mapCollection(col));
      const docs = await target
        .find({ updatedAt: { $gt: sinceDate } })
        .toArray();
      for (const doc of docs) {
        const docId = String(doc._id);
        const updatedIso =
          doc.updatedAt instanceof Date
            ? doc.updatedAt.toISOString()
            : typeof doc.updatedAt === 'string'
              ? doc.updatedAt
              : new Date().toISOString();
        trackLatest(updatedIso);
        changes.push({
          collection: col,
          docId,
          op: 'update',
          doc,
          updatedAt: updatedIso,
        });
      }
    }

    // Pull deletion tombstones
    const tombstones = await db
      .collection(TOMBSTONE_COLLECTION)
      .find(sinceCursor ? { deletedAt: { $gt: sinceCursor } } : {})
      .toArray();
    for (const t of tombstones) {
      const col = String(t.collection ?? '');
      if (collections.length > 0 && !collections.includes(col)) continue;
      const deletedAt = String(t.deletedAt ?? new Date().toISOString());
      trackLatest(deletedAt);
      changes.push({
        collection: col,
        docId: String(t.docId),
        op: 'delete',
        updatedAt: deletedAt,
        tombstone: true,
      });
    }

    return { changes, nextCursor: latestIso };
  }
}
