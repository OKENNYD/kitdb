import type { ChangeOperation } from './change-log.js';

export interface SyncPushItem {
  seq: number;
  timestamp: string;
  collection: string;
  docId: string;
  op: ChangeOperation;
  doc?: Record<string, unknown>;
  tombstone?: boolean;
}

export interface RemoteChange {
  collection: string;
  docId: string;
  op: ChangeOperation;
  doc?: Record<string, unknown>;
  updatedAt?: string;
  tombstone?: boolean;
}

export interface PushBatchResult {
  succeededSeqs: number[];
  failed: Array<{ seq: number; error: string }>;
}

export interface PullBatchResult {
  changes: RemoteChange[];
  nextCursor: string | null;
}

export interface SyncAdapter {
  readonly id: string;
  readonly type: 'filesystem' | 'mongodb' | 'postgresql' | 'custom';
  connect?(): Promise<void>;
  disconnect?(): Promise<void>;
  pushFull?(
    collections: Record<string, Array<Record<string, unknown>>>
  ): Promise<{ pushed: number }>;
  pushChanges(events: SyncPushItem[]): Promise<PushBatchResult>;
  pullChanges?(sinceCursor: string | null): Promise<PullBatchResult>;
}

export interface ConflictContext {
  collection: string;
  docId: string;
  localDoc: Record<string, unknown> | null;
  remoteChange: RemoteChange;
}

export type ConflictResolverFn = (
  ctx: ConflictContext
) => 'local' | 'remote' | Record<string, unknown>;

export type ConflictPolicy =
  | 'local-wins'
  | 'remote-wins'
  | 'latest-timestamp'
  | ConflictResolverFn;

export interface SyncCheckpoint {
  adapterId: string;
  lastPushedSeq: number;
  lastPullCursor: string | null;
  lastSyncedAt: string | null;
  totalPushed: number;
  totalPulled: number;
  lastError?: string;
}

export interface RetryQueueItem {
  adapterId: string;
  seq: number;
  item: SyncPushItem;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  lastError: string;
}

export interface SyncPushReport {
  adapterId: string;
  pushed: number;
  retried: number;
  failed: number;
  queuedForRetry: number;
  lastPushedSeq: number;
  durationMs: number;
  errors: Array<{ seq: number; error: string }>;
}

export interface SyncPullReport {
  adapterId: string;
  pulled: number;
  applied: number;
  conflicts: number;
  skipped: number;
  nextCursor: string | null;
  durationMs: number;
}

export interface BidirectionalSyncReport {
  adapterId: string;
  pull: SyncPullReport;
  push: SyncPushReport;
}
