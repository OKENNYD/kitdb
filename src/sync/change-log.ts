import type { BatchOp, StorageEngine } from '../engine/types.js';
import type { StorageReadWriteView } from '../transactions/transaction.js';

export type ChangeOperation = 'insert' | 'update' | 'delete';

export interface ChangeEvent {
  seq: number;
  timestamp: string;
  collection: string;
  docId: string;
  op: ChangeOperation;
  /** Serialized document JSON string (present for insert/update). */
  docJson?: string;
  /** True for delete tombstones so bidirectional sync propagates deletions cleanly. */
  tombstone?: boolean;
  /** Origin node/source identifier to prevent echo loops during bidirectional sync. */
  origin: string;
  txId?: string;
}

export const CHANGELOG_PREFIX = 'clog:';
export const CHANGELOG_SEQ_KEY = 'meta:clog:seq';

export function padChangeSeq(seq: number): string {
  return String(seq).padStart(16, '0');
}

/**
 * Durable, monotonic Change Data Capture (CDC) log persisted inside KitDB.
 * Powers incremental backups, filesystem/MongoDB/PostgreSQL sync, and tombstones.
 */
export class ChangeLog {
  private readonly getEngine: () => StorageEngine;
  public readonly originId: string;
  public enabled: boolean;

  constructor(
    getEngine: () => StorageEngine,
    options: { originId?: string; enabled?: boolean } = {}
  ) {
    this.getEngine = getEngine;
    this.originId = options.originId ?? 'local';
    this.enabled = options.enabled ?? true;
  }

  getCurrentSeq(view?: StorageReadWriteView): number {
    const reader = view ?? this.getEngine();
    const raw = reader.get(CHANGELOG_SEQ_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  /**
   * Builds atomic BatchOps to append a change event in the exact same WriteBatch
   * as the document & index mutation.
   */
  buildAppendOps(
    view: StorageReadWriteView,
    input: {
      collection: string;
      docId: string;
      op: ChangeOperation;
      docJson?: string;
      origin?: string;
      txId?: string;
    }
  ): { seq: number; ops: BatchOp[]; event: ChangeEvent } {
    if (!this.enabled) {
      const dummy: ChangeEvent = {
        seq: 0,
        timestamp: new Date().toISOString(),
        collection: input.collection,
        docId: input.docId,
        op: input.op,
        docJson: input.docJson,
        tombstone: input.op === 'delete',
        origin: input.origin ?? this.originId,
        txId: input.txId,
      };
      return { seq: 0, ops: [], event: dummy };
    }

    const nextSeq = this.getCurrentSeq(view) + 1;
    const event: ChangeEvent = {
      seq: nextSeq,
      timestamp: new Date().toISOString(),
      collection: input.collection,
      docId: input.docId,
      op: input.op,
      docJson: input.docJson,
      tombstone: input.op === 'delete',
      origin: input.origin ?? this.originId,
      txId: input.txId,
    };

    const ops: BatchOp[] = [
      {
        type: 'put',
        key: `${CHANGELOG_PREFIX}${padChangeSeq(nextSeq)}`,
        value: JSON.stringify(event),
      },
      {
        type: 'put',
        key: CHANGELOG_SEQ_KEY,
        value: String(nextSeq),
      },
    ];

    return { seq: nextSeq, ops, event };
  }

  readSince(
    afterSeq = 0,
    options: { limit?: number; collections?: string[]; excludeOrigin?: string } = {}
  ): ChangeEvent[] {
    const engine = this.getEngine();
    const gtKey =
      afterSeq > 0 ? `${CHANGELOG_PREFIX}${padChangeSeq(afterSeq)}` : undefined;
    const entries = engine.scan({
      prefix: CHANGELOG_PREFIX,
      gt: gtKey,
    });

    const out: ChangeEvent[] = [];
    for (const e of entries) {
      const ev = JSON.parse(e.value) as ChangeEvent;
      if (options.collections && !options.collections.includes(ev.collection)) {
        continue;
      }
      if (options.excludeOrigin && ev.origin === options.excludeOrigin) {
        continue;
      }
      out.push(ev);
      if (options.limit !== undefined && out.length >= options.limit) break;
    }
    return out;
  }

  pruneBefore(seqExclusive: number): number {
    const engine = this.getEngine();
    const ltKey = `${CHANGELOG_PREFIX}${padChangeSeq(seqExclusive)}`;
    const entries = engine.scan({
      prefix: CHANGELOG_PREFIX,
      lt: ltKey,
    });
    if (entries.length === 0) return 0;
    engine.batch(entries.map((e) => ({ type: 'del', key: e.key })));
    return entries.length;
  }
}
