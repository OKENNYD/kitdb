import { KitDBError } from '../errors.js';
import type {
  BatchOp,
  DurabilityPolicy,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageSnapshot,
  StorageStats,
} from './types.js';

function scanMap(
  map: Map<string, string>,
  options: ScanOptions = {}
): KVEntry[] {
  const { prefix, gte, gt, lte, lt, limit, reverse } = options;
  const keys = Array.from(map.keys()).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  if (reverse) {
    keys.reverse();
  }

  const result: KVEntry[] = [];
  for (const k of keys) {
    if (prefix !== undefined && !k.startsWith(prefix)) continue;
    if (gte !== undefined && k < gte) continue;
    if (gt !== undefined && k <= gt) continue;
    if (lte !== undefined && k > lte) continue;
    if (lt !== undefined && k >= lt) continue;
    result.push({ key: k, value: map.get(k)! });
    if (limit !== undefined && limit >= 0 && result.length >= limit) break;
  }
  return result;
}

/**
 * In-memory sorted key-value engine for KitDB (used with ':memory:' or { engine: 'memory' }).
 */
export class MemoryStorageEngine implements StorageEngine {
  public readonly engineName = 'memory' as const;
  public readonly location: string;
  public readonly durability: DurabilityPolicy = 'fast';
  private store = new Map<string, string>();
  private opened = false;
  private compactions = 0;

  constructor(location = ':memory:') {
    this.location = location;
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

  private assertOpen(): void {
    if (!this.opened) {
      throw new KitDBError('KitDB database is not open', 'KITDB_CLOSED');
    }
  }

  put(key: string, value: string): void {
    this.assertOpen();
    this.store.set(key, value);
  }

  get(key: string): string | null {
    this.assertOpen();
    const val = this.store.get(key);
    return val === undefined ? null : val;
  }

  del(key: string): void {
    this.assertOpen();
    this.store.delete(key);
  }

  batch(ops: BatchOp[]): void {
    this.assertOpen();
    for (const op of ops) {
      if (op.type === 'put') {
        this.store.set(op.key, op.value ?? '');
      } else {
        this.store.delete(op.key);
      }
    }
  }

  scan(options: ScanOptions = {}): KVEntry[] {
    this.assertOpen();
    return scanMap(this.store, options);
  }

  async batchAsync(ops: BatchOp[]): Promise<void> {
    this.batch(ops);
  }

  async scanAsync(options: ScanOptions = {}): Promise<KVEntry[]> {
    return this.scan(options);
  }

  createSnapshot(): StorageSnapshot {
    this.assertOpen();
    const frozen = new Map(this.store);
    let released = false;
    return {
      get(key: string): string | null {
        if (released) throw new KitDBError('Snapshot released', 'KITDB_SNAPSHOT_RELEASED');
        const val = frozen.get(key);
        return val === undefined ? null : val;
      },
      scan(opts?: ScanOptions): KVEntry[] {
        if (released) throw new KitDBError('Snapshot released', 'KITDB_SNAPSHOT_RELEASED');
        return scanMap(frozen, opts);
      },
      release(): void {
        released = true;
        frozen.clear();
      },
    };
  }

  verifyIntegrity(): IntegrityReport {
    this.assertOpen();
    return { ok: true, keysVerified: this.store.size };
  }

  repair(): void {
    // No-op for memory engine
  }

  compactRange(): void {
    this.assertOpen();
    this.compactions++;
  }

  async compactRangeAsync(): Promise<void> {
    this.compactRange();
  }

  getStats(): StorageStats {
    let memBytes = 0;
    for (const [k, v] of this.store.entries()) {
      memBytes += (k.length + v.length) * 2;
    }
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes: 0,
      fileCount: 0,
      approximateMemoryBytes: memBytes,
      compactions: this.compactions,
    };
  }

  destroy(): void {
    this.store.clear();
    this.opened = false;
  }
}
