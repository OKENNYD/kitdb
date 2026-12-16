import { KitSyncError } from '../../errors.js';
import { getByPath } from '../../query/matcher.js';
import { validateExternalTlsUrl } from '../../security/access-control.js';
import type {
  PullBatchResult,
  PushBatchResult,
  RemoteChange,
  SyncAdapter,
  SyncPushItem,
} from '../types.js';

/**
 * Minimal structural interface matching the `pg` (node-postgres) Pool / Client.
 */
export interface PgQueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

export interface PgClientLike {
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  release?(): void;
}

export interface PgPoolLike {
  connect(): Promise<PgClientLike>;
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  end(): Promise<void>;
}

export interface RelationalColumnMapping {
  /** SQL column name (sanitized identifier). */
  column: string;
  /** Document dotted path to extract value from (e.g., 'customer.email' or 'total'). */
  path: string;
  /** PostgreSQL column type (e.g., 'TEXT', 'NUMERIC', 'INTEGER', 'BOOLEAN', 'TIMESTAMPTZ'). */
  sqlType: string;
}

export interface PostgresSyncOptions {
  id?: string;
  /** PostgreSQL connection URL (postgres:// or postgresql://). */
  url: string;
  /** Target PostgreSQL schema (default: 'public'). */
  schema?: string;
  /** Map KitDB collection names -> PostgreSQL table names. */
  tableMap?: Record<string, string>;
  /** Optional per-collection relational column extractions alongside JSONB `data`. */
  relationalColumns?: Record<string, RelationalColumnMapping[]>;
  /** Collections to pull during bidirectional sync. */
  pullCollections?: string[];
  /** Require TLS on URL (defaults to true in production). */
  requireTls?: boolean;
  /** Additional pg Pool ssl/driver options. */
  ssl?: boolean | Record<string, unknown>;
  /** Optional injected pg Pool (for shared pooling or unit testing). */
  pool?: PgPoolLike;
}

function safeIdent(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new KitSyncError(
      `Unsafe SQL identifier: "${name}"`,
      'KITDB_PG_UNSAFE_IDENT'
    );
  }
  return `"${name}"`;
}

/**
 * PostgreSQL Synchronization Adapter:
 * - JSONB document storage + optional relational column mapping
 * - Configurable collection-to-table mapping
 * - Transactional BEGIN/COMMIT/ROLLBACK batch upserts and tombstone deletes
 * - Incremental pull via `updated_at` checkpoint cursor
 * - Zero mandatory runtime dependency on `pg` in KitDB core (dynamically imported)
 */
export class PostgresSyncAdapter implements SyncAdapter {
  public readonly id: string;
  public readonly type = 'postgresql' as const;
  private readonly options: PostgresSyncOptions;
  private pool: PgPoolLike | null = null;
  private ownsPool = false;
  private ensuredTables = new Set<string>();

  constructor(options: PostgresSyncOptions) {
    this.id = options.id ?? 'postgresql';
    const requireTls =
      options.requireTls ?? process.env.NODE_ENV === 'production';
    validateExternalTlsUrl(options.url, { requireTls });
    this.options = options;
  }

  private tableRef(kitCollection: string): { raw: string; qualified: string } {
    const schema = safeIdent(this.options.schema ?? 'public');
    const table = safeIdent(
      this.options.tableMap?.[kitCollection] ?? `kitdb_${kitCollection}`
    );
    return { raw: `${schema}.${table}`, qualified: `${schema}.${table}` };
  }

  async connect(): Promise<void> {
    if (this.pool) return;
    if (this.options.pool) {
      this.pool = this.options.pool;
      this.ownsPool = false;
      return;
    }

    try {
      const modName = 'pg';
      const pgMod = (await import(modName)) as {
        Pool: new (cfg: Record<string, unknown>) => PgPoolLike;
      };
      this.pool = new pgMod.Pool({
        connectionString: this.options.url,
        ssl: this.options.ssl,
      });
      this.ownsPool = true;
    } catch (err) {
      throw new KitSyncError(
        `Failed to load/connect PostgreSQL driver: ${err instanceof Error ? err.message : String(err)}`,
        'KITDB_PG_CONNECT_ERROR'
      );
    }
  }

  async disconnect(): Promise<void> {
    if (this.pool && this.ownsPool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  private async ensureTable(
    client: PgClientLike,
    kitCollection: string
  ): Promise<void> {
    const { qualified } = this.tableRef(kitCollection);
    if (this.ensuredTables.has(qualified)) return;

    const relCols = this.options.relationalColumns?.[kitCollection] ?? [];
    const extraColsSql = relCols
      .map((c) => `, ${safeIdent(c.column)} ${c.sqlType}`)
      .join('');

    await client.query(
      `CREATE TABLE IF NOT EXISTS ${qualified} (
        "id" TEXT PRIMARY KEY,
        "data" JSONB NOT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted" BOOLEAN NOT NULL DEFAULT FALSE${extraColsSql}
      )`
    );
    this.ensuredTables.add(qualified);
  }

  private buildUpsertSql(
    kitCollection: string,
    docId: string,
    doc: Record<string, unknown>,
    timestamp: string
  ): { sql: string; params: unknown[] } {
    const { qualified } = this.tableRef(kitCollection);
    const relCols = this.options.relationalColumns?.[kitCollection] ?? [];
    const colNames = ['"id"', '"data"', '"updated_at"', '"deleted"'];
    const params: unknown[] = [docId, JSON.stringify(doc), timestamp, false];

    for (const rc of relCols) {
      colNames.push(safeIdent(rc.column));
      const val = getByPath(doc, rc.path);
      params.push(val === undefined ? null : val);
    }

    const placeholders = params.map((_, i) => `$${i + 1}`).join(', ');
    const updateAssignments = colNames
      .slice(1)
      .map((c) => `${c} = EXCLUDED.${c}`)
      .join(', ');

    const sql = `INSERT INTO ${qualified} (${colNames.join(', ')}) VALUES (${placeholders}) ON CONFLICT ("id") DO UPDATE SET ${updateAssignments}`;
    return { sql, params };
  }

  async pushFull(
    collections: Record<string, Array<Record<string, unknown>>>
  ): Promise<{ pushed: number }> {
    if (!this.pool) throw new KitSyncError('PostgresSyncAdapter is not connected');
    const client = await this.pool.connect();
    let pushed = 0;

    try {
      await client.query('BEGIN');
      const nowIso = new Date().toISOString();
      for (const [col, docs] of Object.entries(collections)) {
        await this.ensureTable(client, col);
        for (const doc of docs) {
          const { sql, params } = this.buildUpsertSql(
            col,
            String(doc._id),
            doc,
            nowIso
          );
          await client.query(sql, params);
          pushed++;
        }
      }
      await client.query('COMMIT');
      return { pushed };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release?.();
    }
  }

  async pushChanges(events: SyncPushItem[]): Promise<PushBatchResult> {
    if (!this.pool) throw new KitSyncError('PostgresSyncAdapter is not connected');
    if (events.length === 0) return { succeededSeqs: [], failed: [] };

    const client = await this.pool.connect();
    const succeededSeqs: number[] = [];
    const failed: Array<{ seq: number; error: string }> = [];

    try {
      await client.query('BEGIN');
      for (const ev of events) {
        await this.ensureTable(client, ev.collection);
        const { qualified } = this.tableRef(ev.collection);
        if (ev.op === 'delete' || ev.tombstone) {
          await client.query(
            `INSERT INTO ${qualified} ("id", "data", "updated_at", "deleted") VALUES ($1, $2, $3, TRUE) ON CONFLICT ("id") DO UPDATE SET "deleted" = TRUE, "updated_at" = EXCLUDED."updated_at"`,
            [ev.docId, JSON.stringify({ _id: ev.docId }), ev.timestamp]
          );
        } else if (ev.doc) {
          const { sql, params } = this.buildUpsertSql(
            ev.collection,
            ev.docId,
            ev.doc,
            ev.timestamp
          );
          await client.query(sql, params);
        }
        succeededSeqs.push(ev.seq);
      }
      await client.query('COMMIT');
      return { succeededSeqs, failed };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        succeededSeqs: [],
        failed: events.map((e) => ({ seq: e.seq, error: msg })),
      };
    } finally {
      client.release?.();
    }
  }

  async pullChanges(sinceCursor: string | null): Promise<PullBatchResult> {
    if (!this.pool) throw new KitSyncError('PostgresSyncAdapter is not connected');
    const collections = this.options.pullCollections ?? [];
    const since = sinceCursor ?? '1970-01-01T00:00:00.000Z';
    const changes: RemoteChange[] = [];
    let latestIso = sinceCursor;

    for (const col of collections) {
      const { qualified } = this.tableRef(col);
      const res = await this.pool.query(
        `SELECT "id", "data", "updated_at", "deleted" FROM ${qualified} WHERE "updated_at" > $1 ORDER BY "updated_at" ASC`,
        [since]
      );
      for (const row of res.rows) {
        const updatedIso =
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : String(row.updated_at);
        if (!latestIso || updatedIso > latestIso) latestIso = updatedIso;
        const parsedData =
          typeof row.data === 'string'
            ? (JSON.parse(row.data) as Record<string, unknown>)
            : (row.data as Record<string, unknown>);
        const deleted = Boolean(row.deleted);
        changes.push({
          collection: col,
          docId: String(row.id),
          op: deleted ? 'delete' : 'update',
          doc: deleted ? undefined : parsedData,
          updatedAt: updatedIso,
          tombstone: deleted,
        });
      }
    }

    return { changes, nextCursor: latestIso };
  }
}
