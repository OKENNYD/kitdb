import type { StorageEngine } from '../engine/types.js';
import { KitSyncError } from '../errors.js';
import { deserializeDoc, serializeDoc, type KitModel } from '../model.js';
import type { AuditLogger, KitPermission } from '../security/access-control.js';
import { padChangeSeq, type ChangeLog } from './change-log.js';
import type {
  BidirectionalSyncReport,
  ConflictPolicy,
  RemoteChange,
  RetryQueueItem,
  SyncAdapter,
  SyncCheckpoint,
  SyncPullReport,
  SyncPushItem,
  SyncPushReport,
} from './types.js';

export interface SyncHost {
  getEngine(): StorageEngine;
  getChangeLog(): ChangeLog;
  getModelByCollection(collection: string): KitModel | undefined;
  listCollections(): string[];
  assertPermission?(action: KitPermission, resource?: string): void;
  getAuditLogger?(): AuditLogger;
  recordSyncMetric?(events: number, durationMs: number, failed: number): void;
}

export interface SyncPushOptions {
  batchSize?: number;
  collections?: string[];
  maxRetries?: number;
  baseBackoffMs?: number;
  ignoreBackoff?: boolean;
}

export interface SyncPullOptions {
  conflictPolicy?: ConflictPolicy;
  collections?: string[];
}

const CP_PREFIX = 'sync:cp:';
const RETRY_PREFIX = 'sync:retry:';

function retryKey(adapterId: string, seq: number): string {
  return `${RETRY_PREFIX}${adapterId}:${padChangeSeq(seq)}`;
}

function getUpdatedMs(doc: Record<string, unknown> | null | undefined): number {
  if (!doc) return 0;
  const raw = doc.updatedAt ?? doc.updated_at ?? doc.createdAt;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string' || typeof raw === 'number') {
    const t = new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

/**
 * Adapter-based External Database Synchronization Manager for KitDB.
 * Manages durable checkpoints, exponential-backoff retry queues, idempotent pushes,
 * initial full sync, and bidirectional conflict resolution with deletion tombstones.
 */
export class SyncManager {
  private readonly host: SyncHost;
  private adapters = new Map<string, SyncAdapter>();

  constructor(host: SyncHost) {
    this.host = host;
  }

  registerAdapter(adapter: SyncAdapter): this {
    this.adapters.set(adapter.id, adapter);
    return this;
  }

  unregisterAdapter(adapterId: string): boolean {
    return this.adapters.delete(adapterId);
  }

  getAdapter(adapterId: string): SyncAdapter {
    const a = this.adapters.get(adapterId);
    if (!a) {
      throw new KitSyncError(
        `Sync adapter "${adapterId}" is not registered`,
        'KITDB_SYNC_ADAPTER_MISSING'
      );
    }
    return a;
  }

  listAdapters(): Array<{ id: string; type: SyncAdapter['type'] }> {
    return Array.from(this.adapters.values()).map((a) => ({
      id: a.id,
      type: a.type,
    }));
  }

  getCheckpoint(adapterId: string): SyncCheckpoint {
    const raw = this.host.getEngine().get(`${CP_PREFIX}${adapterId}`);
    if (!raw) {
      return {
        adapterId,
        lastPushedSeq: 0,
        lastPullCursor: null,
        lastSyncedAt: null,
        totalPushed: 0,
        totalPulled: 0,
      };
    }
    return JSON.parse(raw) as SyncCheckpoint;
  }

  private saveCheckpoint(cp: SyncCheckpoint): void {
    this.host
      .getEngine()
      .put(`${CP_PREFIX}${cp.adapterId}`, JSON.stringify(cp), true);
  }

  resetCheckpoint(adapterId: string): void {
    this.host.assertPermission?.('sync', adapterId);
    const engine = this.host.getEngine();
    const retries = engine.scan({ prefix: `${RETRY_PREFIX}${adapterId}:` });
    engine.batch(
      [
        { type: 'del', key: `${CP_PREFIX}${adapterId}` },
        ...retries.map((r) => ({ type: 'del' as const, key: r.key })),
      ],
      true
    );
  }

  getRetryQueue(adapterId: string): RetryQueueItem[] {
    return this.host
      .getEngine()
      .scan({ prefix: `${RETRY_PREFIX}${adapterId}:` })
      .map((e) => JSON.parse(e.value) as RetryQueueItem);
  }

  /**
   * Perform an initial full synchronization of all collections (or specified collections)
   * and advance the adapter checkpoint to the current ChangeLog sequence.
   */
  async initialFullSync(
    adapterId: string,
    options: { collections?: string[] } = {}
  ): Promise<{ pushed: number; checkpointSeq: number; durationMs: number }> {
    this.host.assertPermission?.('sync', adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);
    const engine = this.host.getEngine();
    const currentSeq = this.host.getChangeLog().getCurrentSeq();

    const collections = options.collections ?? this.host.listCollections();
    const payload: Record<string, Array<Record<string, unknown>>> = {};

    for (const col of collections) {
      const entries = engine.scan({ prefix: `doc:${col}:` });
      payload[col] = entries.map((e) => deserializeDoc(e.value));
    }

    if (adapter.connect) await adapter.connect();
    try {
      let pushed = 0;
      if (adapter.pushFull) {
        const res = await adapter.pushFull(payload);
        pushed = res.pushed;
      } else {
        // Fallback: synthesize insert events
        const items: SyncPushItem[] = [];
        let fakeSeq = 0;
        for (const [col, docs] of Object.entries(payload)) {
          for (const doc of docs) {
            fakeSeq++;
            items.push({
              seq: fakeSeq,
              timestamp: new Date().toISOString(),
              collection: col,
              docId: String(doc._id),
              op: 'insert',
              doc,
            });
          }
        }
        if (items.length > 0) {
          const res = await adapter.pushChanges(items);
          pushed = res.succeededSeqs.length;
        }
      }

      const cp = this.getCheckpoint(adapterId);
      cp.lastPushedSeq = currentSeq;
      cp.lastSyncedAt = new Date().toISOString();
      cp.totalPushed += pushed;
      delete cp.lastError;
      this.saveCheckpoint(cp);

      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(pushed, durationMs, 0);
      this.host.getAuditLogger?.().record(
        'sync.full',
        'success',
        { adapterId, pushed, checkpointSeq: currentSeq },
        adapterId
      );

      return { pushed, checkpointSeq: currentSeq, durationMs };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }

  /**
   * Push incremental ChangeLog events (and retry previously failed items) to an adapter.
   */
  async push(
    adapterId: string,
    options: SyncPushOptions = {}
  ): Promise<SyncPushReport> {
    this.host.assertPermission?.('sync', adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);
    const engine = this.host.getEngine();
    const cp = this.getCheckpoint(adapterId);
    const batchSize = options.batchSize ?? 100;
    const maxRetries = options.maxRetries ?? 5;
    const baseBackoffMs = options.baseBackoffMs ?? 1000;

    let pushed = 0;
    let retried = 0;
    let failedCount = 0;
    const errors: Array<{ seq: number; error: string }> = [];

    if (adapter.connect) await adapter.connect();
    try {
      // 1. Drain eligible items from durable retry queue first
      const now = Date.now();
      const queued = this.getRetryQueue(adapterId).filter(
        (q) =>
          q.attempts < q.maxAttempts &&
          (options.ignoreBackoff || q.nextRetryAt <= now)
      );

      if (queued.length > 0) {
        const retryResult = await adapter.pushChanges(
          queued.map((q) => q.item)
        );
        const succeededSet = new Set(retryResult.succeededSeqs);
        const failMap = new Map(
          retryResult.failed.map((f) => [f.seq, f.error])
        );

        for (const q of queued) {
          if (succeededSet.has(q.seq)) {
            engine.del(retryKey(adapterId, q.seq));
            retried++;
            pushed++;
          } else {
            const errMsg = failMap.get(q.seq) ?? 'Unknown retry failure';
            const nextAttempts = q.attempts + 1;
            const updated: RetryQueueItem = {
              ...q,
              attempts: nextAttempts,
              nextRetryAt:
                Date.now() + baseBackoffMs * Math.pow(2, nextAttempts - 1),
              lastError: errMsg,
            };
            engine.put(retryKey(adapterId, q.seq), JSON.stringify(updated));
            failedCount++;
            errors.push({ seq: q.seq, error: errMsg });
          }
        }
      }

      // 2. Read new local ChangeLog events since checkpoint (skip events pulled from this same adapter!)
      const newEvents = this.host.getChangeLog().readSince(cp.lastPushedSeq, {
        collections: options.collections,
        excludeOrigin: `sync:${adapterId}`,
      });

      let highestProcessedSeq = cp.lastPushedSeq;

      for (let i = 0; i < newEvents.length; i += batchSize) {
        const slice = newEvents.slice(i, i + batchSize);
        const items: SyncPushItem[] = slice.map((ev) => ({
          seq: ev.seq,
          timestamp: ev.timestamp,
          collection: ev.collection,
          docId: ev.docId,
          op: ev.op,
          doc: ev.docJson ? deserializeDoc(ev.docJson) : undefined,
          tombstone: ev.tombstone,
        }));

        const res = await adapter.pushChanges(items);
        const succeededSet = new Set(res.succeededSeqs);
        const failMap = new Map(res.failed.map((f) => [f.seq, f.error]));

        for (const item of items) {
          if (item.seq > highestProcessedSeq) highestProcessedSeq = item.seq;
          if (succeededSet.has(item.seq)) {
            pushed++;
          } else {
            const errMsg = failMap.get(item.seq) ?? 'Push rejected by adapter';
            const retryEntry: RetryQueueItem = {
              adapterId,
              seq: item.seq,
              item,
              attempts: 1,
              maxAttempts: maxRetries,
              nextRetryAt: Date.now() + baseBackoffMs,
              lastError: errMsg,
            };
            engine.put(retryKey(adapterId, item.seq), JSON.stringify(retryEntry));
            failedCount++;
            errors.push({ seq: item.seq, error: errMsg });
          }
        }
      }

      cp.lastPushedSeq = highestProcessedSeq;
      cp.lastSyncedAt = new Date().toISOString();
      cp.totalPushed += pushed;
      if (errors.length > 0) {
        cp.lastError = errors[errors.length - 1].error;
      } else {
        delete cp.lastError;
      }
      this.saveCheckpoint(cp);

      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(pushed, durationMs, failedCount);
      this.host.getAuditLogger?.().record(
        'sync.push',
        failedCount === 0 ? 'success' : 'failure',
        { adapterId, pushed, retried, failed: failedCount, lastPushedSeq: cp.lastPushedSeq },
        adapterId
      );

      return {
        adapterId,
        pushed,
        retried,
        failed: failedCount,
        queuedForRetry: this.getRetryQueue(adapterId).length,
        lastPushedSeq: cp.lastPushedSeq,
        durationMs,
        errors,
      };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }

  /**
   * Pull remote changes from an adapter with conflict detection, resolution policy,
   * and deletion tombstone propagation.
   */
  async pull(
    adapterId: string,
    options: SyncPullOptions = {}
  ): Promise<SyncPullReport> {
    this.host.assertPermission?.('sync', adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);

    if (!adapter.pullChanges) {
      throw new KitSyncError(
        `Sync adapter "${adapterId}" does not support pulling changes`,
        'KITDB_SYNC_PULL_UNSUPPORTED'
      );
    }

    const cp = this.getCheckpoint(adapterId);
    const policy: ConflictPolicy = options.conflictPolicy ?? 'latest-timestamp';
    const engine = this.host.getEngine();
    const originTag = `sync:${adapterId}`;

    let applied = 0;
    let conflicts = 0;
    let skipped = 0;

    if (adapter.connect) await adapter.connect();
    try {
      const pullRes = await adapter.pullChanges(cp.lastPullCursor);
      const changes = options.collections
        ? pullRes.changes.filter((c) =>
            options.collections!.includes(c.collection)
          )
        : pullRes.changes;

      for (const remote of changes) {
        const localRaw = engine.get(`doc:${remote.collection}:${remote.docId}`);
        const localDoc = localRaw ? deserializeDoc(localRaw) : null;

        let winner: 'local' | 'remote' | Record<string, unknown> = 'remote';

        if (localDoc) {
          conflicts++;
          winner = this.resolveConflict(policy, localDoc, remote);
        }

        if (winner === 'local') {
          skipped++;
          continue;
        }

        const model = this.host.getModelByCollection(remote.collection);

        if (remote.op === 'delete' || remote.tombstone) {
          if (model) {
            await model.applyRemoteDelete(remote.docId, originTag);
          } else {
            engine.del(`doc:${remote.collection}:${remote.docId}`);
          }
          applied++;
        } else {
          const docToApply =
            typeof winner === 'object' ? winner : remote.doc;
          if (!docToApply) {
            skipped++;
            continue;
          }
          const withId = { ...docToApply, _id: remote.docId };
          if (model) {
            await model.applyRemoteDocument(withId, originTag);
          } else {
            engine.put(
              `doc:${remote.collection}:${remote.docId}`,
              serializeDoc(withId)
            );
          }
          applied++;
        }
      }

      cp.lastPullCursor = pullRes.nextCursor;
      cp.lastSyncedAt = new Date().toISOString();
      cp.totalPulled += applied;
      this.saveCheckpoint(cp);

      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(applied, durationMs, 0);
      this.host.getAuditLogger?.().record(
        'sync.pull',
        'success',
        { adapterId, pulled: changes.length, applied, conflicts, skipped },
        adapterId
      );

      return {
        adapterId,
        pulled: changes.length,
        applied,
        conflicts,
        skipped,
        nextCursor: pullRes.nextCursor,
        durationMs,
      };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }

  private resolveConflict(
    policy: ConflictPolicy,
    localDoc: Record<string, unknown>,
    remote: RemoteChange
  ): 'local' | 'remote' | Record<string, unknown> {
    if (typeof policy === 'function') {
      return policy({
        collection: remote.collection,
        docId: remote.docId,
        localDoc,
        remoteChange: remote,
      });
    }
    if (policy === 'local-wins') return 'local';
    if (policy === 'remote-wins') return 'remote';

    // 'latest-timestamp'
    const localMs = getUpdatedMs(localDoc);
    const remoteMs = remote.updatedAt
      ? new Date(remote.updatedAt).getTime()
      : getUpdatedMs(remote.doc);
    return remoteMs >= localMs ? 'remote' : 'local';
  }

  async syncBidirectional(
    adapterId: string,
    options: SyncPushOptions & SyncPullOptions = {}
  ): Promise<BidirectionalSyncReport> {
    const pull = await this.pull(adapterId, options);
    const push = await this.push(adapterId, options);
    return { adapterId, pull, push };
  }
}
