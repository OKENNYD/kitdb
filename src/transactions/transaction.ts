import crypto from 'node:crypto';
import type {
  BatchOp,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageSnapshot,
} from '../engine/types.js';
import {
  KitTransactionConflictError,
  KitTransactionError,
  KitTransactionTimeoutError,
} from '../errors.js';

export type TransactionLockMode = 'optimistic' | 'pessimistic';
export type TransactionState =
  | 'idle'
  | 'active'
  | 'committed'
  | 'aborted'
  | 'ended';

export interface TransactionOptions {
  /**
   * Concurrency control mode:
   * - 'optimistic' (default): snapshot reads + commit-time read-set conflict detection
   * - 'pessimistic': acquires exclusive resource locks during execution
   */
  lockMode?: TransactionLockMode;
  /** Maximum lifetime of the transaction in milliseconds (default: 30000). */
  timeoutMs?: number;
  /** Optional idempotency key to prevent duplicate execution of financial/inventory mutations. */
  idempotencyKey?: string;
  /** Maximum automatic retries on KitTransactionConflictError in `withTransaction` (default: 3). */
  maxRetries?: number;
  /** Force fsync durability on commit regardless of engine default. */
  sync?: boolean;
  /** Resource/collection names to lock upfront in pessimistic mode. */
  lockResources?: string[];
}

export interface StorageReadWriteView {
  get(key: string): string | null;
  scan(options?: ScanOptions): KVEntry[];
  batch(ops: BatchOp[]): void;
  readonly txId?: string;
}

const IDEMPOTENCY_PREFIX = 'meta:idem:';

/**
 * Simple async mutex + keyed pessimistic lock manager with timeout support.
 */
export class LockManager {
  private locks = new Map<string, string>(); // resource -> txId
  private waiters = new Map<
    string,
    Array<{
      txId: string;
      resolve: () => void;
      reject: (err: Error) => void;
      timer: NodeJS.Timeout;
    }>
  >();

  async acquire(
    resource: string,
    txId: string,
    timeoutMs = 10000
  ): Promise<void> {
    const owner = this.locks.get(resource);
    if (!owner || owner === txId) {
      this.locks.set(resource, txId);
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const queue = this.waiters.get(resource) ?? [];
      const timer = setTimeout(() => {
        const idx = queue.findIndex((w) => w.txId === txId);
        if (idx >= 0) queue.splice(idx, 1);
        reject(
          new KitTransactionTimeoutError(txId, timeoutMs)
        );
      }, timeoutMs);
      timer.unref();
      queue.push({ txId, resolve, reject, timer });
      this.waiters.set(resource, queue);
    });
  }

  releaseAll(txId: string): void {
    for (const [resource, owner] of Array.from(this.locks.entries())) {
      if (owner !== txId) continue;
      const queue = this.waiters.get(resource);
      if (queue && queue.length > 0) {
        const next = queue.shift()!;
        clearTimeout(next.timer);
        this.locks.set(resource, next.txId);
        next.resolve();
        if (queue.length === 0) this.waiters.delete(resource);
      } else {
        this.locks.delete(resource);
      }
    }
  }

  getActiveLocks(): number {
    return this.locks.size;
  }
}

export interface TransactionStats {
  active: number;
  committed: number;
  aborted: number;
  conflicts: number;
  timeouts: number;
  idempotentHits: number;
}

/**
 * An isolated KitDB transaction session supporting snapshot reads,
 * read-your-writes staging, optimistic conflict detection, pessimistic locks,
 * atomic multi-collection commits, and idempotency keys.
 */
export class TransactionSession implements StorageReadWriteView {
  public readonly txId: string;
  private readonly manager: TransactionManager;
  private readonly engine: StorageEngine;
  private state: TransactionState = 'idle';
  private options: TransactionOptions = {};
  private snapshot: StorageSnapshot | null = null;
  private staged = new Map<string, string | null>(); // null represents delete
  private readSet = new Map<string, string | null>(); // key -> snapshot value at read time
  private scanPrefixes = new Set<string>();
  private startedAt = 0;
  private timeoutTimer: NodeJS.Timeout | null = null;
  private timedOut = false;

  constructor(manager: TransactionManager, engine: StorageEngine) {
    this.txId = `tx_${crypto.randomBytes(8).toString('hex')}`;
    this.manager = manager;
    this.engine = engine;
  }

  get status(): TransactionState {
    return this.state;
  }

  get inTransaction(): boolean {
    return this.state === 'active';
  }

  get idempotencyKey(): string | undefined {
    return this.options.idempotencyKey;
  }

  async startTransaction(options: TransactionOptions = {}): Promise<void> {
    if (this.state === 'active') {
      throw new KitTransactionError('Transaction is already active');
    }
    if (this.state === 'ended') {
      throw new KitTransactionError('Cannot start transaction on ended session');
    }

    this.options = {
      lockMode: options.lockMode ?? 'optimistic',
      timeoutMs: options.timeoutMs ?? 30000,
      idempotencyKey: options.idempotencyKey,
      maxRetries: options.maxRetries ?? 3,
      sync: options.sync,
      lockResources: options.lockResources,
    };

    this.staged.clear();
    this.readSet.clear();
    this.scanPrefixes.clear();
    this.timedOut = false;

    if (
      this.options.lockMode === 'pessimistic' &&
      this.options.lockResources &&
      this.options.lockResources.length > 0
    ) {
      const sorted = [...this.options.lockResources].sort();
      for (const res of sorted) {
        await this.manager.locks.acquire(res, this.txId, this.options.timeoutMs);
      }
    }

    this.snapshot = this.engine.createSnapshot();
    this.state = 'active';
    this.startedAt = Date.now();
    this.manager.registerActive(this);

    if (this.options.timeoutMs && this.options.timeoutMs > 0) {
      this.timeoutTimer = setTimeout(() => {
        if (this.state === 'active') {
          this.timedOut = true;
          this.manager.recordTimeout();
          this.abortInternal();
        }
      }, this.options.timeoutMs);
      this.timeoutTimer.unref();
    }
  }

  private assertActive(): void {
    if (this.timedOut) {
      throw new KitTransactionTimeoutError(
        this.txId,
        this.options.timeoutMs ?? 0
      );
    }
    if (this.state !== 'active' || !this.snapshot) {
      throw new KitTransactionError(
        `Transaction ${this.txId} is not active (state: ${this.state})`
      );
    }
    if (
      this.options.timeoutMs &&
      Date.now() - this.startedAt > this.options.timeoutMs
    ) {
      this.timedOut = true;
      this.manager.recordTimeout();
      this.abortInternal();
      throw new KitTransactionTimeoutError(this.txId, this.options.timeoutMs);
    }
  }

  /**
   * Acquire an explicit pessimistic lock on a key or collection during a transaction.
   */
  async lock(resource: string): Promise<void> {
    this.assertActive();
    await this.manager.locks.acquire(
      resource,
      this.txId,
      this.options.timeoutMs ?? 10000
    );
  }

  get(key: string): string | null {
    this.assertActive();
    if (this.staged.has(key)) {
      return this.staged.get(key) ?? null;
    }
    const snapVal = this.snapshot!.get(key);
    if (!this.readSet.has(key)) {
      this.readSet.set(key, snapVal);
    }
    return snapVal;
  }

  scan(options: ScanOptions = {}): KVEntry[] {
    this.assertActive();
    if (options.prefix) {
      this.scanPrefixes.add(options.prefix);
    }

    // Read base entries from point-in-time snapshot
    const baseEntries = this.snapshot!.scan({
      prefix: options.prefix,
      gte: options.gte,
      gt: options.gt,
      lte: options.lte,
      lt: options.lt,
    });

    const merged = new Map<string, string>();
    for (const e of baseEntries) {
      merged.set(e.key, e.value);
      if (!this.readSet.has(e.key)) {
        this.readSet.set(e.key, e.value);
      }
    }

    // Apply staged read-your-writes overlay
    for (const [k, v] of this.staged.entries()) {
      if (options.prefix !== undefined && !k.startsWith(options.prefix)) continue;
      if (options.gte !== undefined && k < options.gte) continue;
      if (options.gt !== undefined && k <= options.gt) continue;
      if (options.lte !== undefined && k > options.lte) continue;
      if (options.lt !== undefined && k >= options.lt) continue;

      if (v === null) {
        merged.delete(k);
      } else {
        merged.set(k, v);
      }
    }

    const keys = Array.from(merged.keys()).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    if (options.reverse) keys.reverse();

    const out: KVEntry[] = [];
    for (const k of keys) {
      out.push({ key: k, value: merged.get(k)! });
      if (options.limit !== undefined && options.limit >= 0 && out.length >= options.limit) {
        break;
      }
    }
    return out;
  }

  batch(ops: BatchOp[]): void {
    this.assertActive();
    for (const op of ops) {
      // Record pre-write snapshot value for conflict detection on blind writes too
      if (!this.readSet.has(op.key)) {
        this.readSet.set(op.key, this.snapshot!.get(op.key));
      }
      if (op.type === 'put') {
        this.staged.set(op.key, op.value ?? '');
      } else {
        this.staged.set(op.key, null);
      }
    }
  }

  async commitTransaction(idempotentResult?: unknown): Promise<void> {
    this.assertActive();

    try {
      // Optimistic conflict detection: verify all read/written keys match current committed DB
      for (const [key, expectedVal] of this.readSet.entries()) {
        const currentVal = this.engine.get(key);
        if (currentVal !== expectedVal) {
          this.manager.recordConflict();
          this.abortInternal();
          throw new KitTransactionConflictError(
            `Optimistic concurrency conflict on key "${key}" in transaction ${this.txId}`,
            key
          );
        }
      }

      // Build single atomic WriteBatch
      const ops: BatchOp[] = [];
      for (const [key, val] of this.staged.entries()) {
        if (val === null) {
          ops.push({ type: 'del', key });
        } else {
          ops.push({ type: 'put', key, value: val });
        }
      }

      // Persist idempotency marker atomically with the transaction writes
      if (this.options.idempotencyKey) {
        const idemKey = `${IDEMPOTENCY_PREFIX}${this.options.idempotencyKey}`;
        if (this.engine.get(idemKey) !== null) {
          this.manager.recordConflict();
          this.abortInternal();
          throw new KitTransactionConflictError(
            `Idempotency key "${this.options.idempotencyKey}" was already committed`,
            idemKey
          );
        }
        ops.push({
          type: 'put',
          key: idemKey,
          value: JSON.stringify({
            txId: this.txId,
            committedAt: new Date().toISOString(),
            result: idempotentResult ?? null,
          }),
        });
      }

      if (ops.length > 0) {
        this.engine.batch(ops, this.options.sync);
      }

      this.state = 'committed';
      this.manager.recordCommit();
    } finally {
      this.cleanupResources();
    }
  }

  async abortTransaction(): Promise<void> {
    if (this.state !== 'active') return;
    this.abortInternal();
  }

  private abortInternal(): void {
    if (this.state !== 'active') return;
    this.state = 'aborted';
    this.manager.recordAbort();
    this.cleanupResources();
  }

  private cleanupResources(): void {
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.snapshot) {
      try {
        this.snapshot.release();
      } catch {
        // ignore
      }
      this.snapshot = null;
    }
    this.staged.clear();
    this.readSet.clear();
    this.scanPrefixes.clear();
    this.manager.locks.releaseAll(this.txId);
    this.manager.unregisterActive(this);
  }

  async endSession(): Promise<void> {
    if (this.state === 'active') {
      await this.abortTransaction();
    }
    this.state = 'ended';
  }
}

/**
 * Coordinates KitDB transactions, locking, retries, idempotency, and graceful shutdown.
 */
export class TransactionManager {
  public readonly locks = new LockManager();
  private readonly getEngine: () => StorageEngine;
  private activeSessions = new Set<TransactionSession>();
  private stats = {
    committed: 0,
    aborted: 0,
    conflicts: 0,
    timeouts: 0,
    idempotentHits: 0,
  };

  constructor(getEngine: () => StorageEngine) {
    this.getEngine = getEngine;
  }

  registerActive(session: TransactionSession): void {
    this.activeSessions.add(session);
  }

  unregisterActive(session: TransactionSession): void {
    this.activeSessions.delete(session);
  }

  recordCommit(): void {
    this.stats.committed++;
  }

  recordAbort(): void {
    this.stats.aborted++;
  }

  recordConflict(): void {
    this.stats.conflicts++;
  }

  recordTimeout(): void {
    this.stats.timeouts++;
  }

  startSession(): TransactionSession {
    return new TransactionSession(this, this.getEngine());
  }

  /**
   * Check whether an idempotency key was already committed and return its stored result.
   */
  getIdempotentResult<T = unknown>(
    idempotencyKey: string
  ): { found: boolean; result?: T } {
    const raw = this.getEngine().get(`${IDEMPOTENCY_PREFIX}${idempotencyKey}`);
    if (raw === null) return { found: false };
    try {
      const parsed = JSON.parse(raw) as { result?: T };
      return { found: true, result: parsed.result };
    } catch {
      return { found: true };
    }
  }

  /**
   * Execute an async callback inside an ACID transaction with automatic rollback on error,
   * optional retry on optimistic conflicts, and optional idempotency key deduplication.
   */
  async withTransaction<T>(
    fn: (session: TransactionSession) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<T> {
    if (options.idempotencyKey) {
      const cached = this.getIdempotentResult<T>(options.idempotencyKey);
      if (cached.found) {
        this.stats.idempotentHits++;
        return cached.result as T;
      }
    }

    const maxRetries = options.maxRetries ?? 3;
    let attempt = 0;

    while (true) {
      const session = this.startSession();
      try {
        await session.startTransaction(options);
        const result = await fn(session);
        if (session.inTransaction) {
          await session.commitTransaction(result);
        }
        await session.endSession();
        return result;
      } catch (err) {
        await session.endSession();
        if (
          err instanceof KitTransactionConflictError &&
          attempt < maxRetries
        ) {
          // If idempotency key was just committed by a racing attempt, return it
          if (options.idempotencyKey) {
            const cached = this.getIdempotentResult<T>(options.idempotencyKey);
            if (cached.found) {
              this.stats.idempotentHits++;
              return cached.result as T;
            }
          }
          attempt++;
          continue;
        }
        throw err;
      }
    }
  }

  async abortAllActive(): Promise<void> {
    for (const s of Array.from(this.activeSessions)) {
      await s.abortTransaction();
    }
  }

  getStats(): TransactionStats {
    return {
      active: this.activeSessions.size,
      ...this.stats,
    };
  }
}
