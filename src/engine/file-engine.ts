import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KitDBError } from '../errors.js';
import type {
  BatchOp,
  DurabilityPolicy,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageEngineOptions,
  StorageSnapshot,
  StorageStats,
} from './types.js';

interface WalFrame {
  op: 'put' | 'del';
  k: string;
  v?: string;
  crc: string;
}

function frameChecksum(op: string, k: string, v?: string): string {
  return crypto
    .createHash('sha256')
    .update(op)
    .update('\0')
    .update(k)
    .update('\0')
    .update(v ?? '')
    .digest('hex')
    .slice(0, 16);
}

function scanMap(map: Map<string, string>, options: ScanOptions = {}): KVEntry[] {
  const { prefix, gte, gt, lte, lt, limit, reverse } = options;
  const keys = Array.from(map.keys()).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  if (reverse) keys.reverse();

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

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Hardened Pure-JS WAL-backed persistent storage engine with:
 * - SHA-256 frame checksums & torn-write crash recovery
 * - Single-process exclusive lockfile enforcement (KITDB.lock)
 * - Explicit durability policies ('fast' | 'balanced' | 'durable')
 * - Atomic compaction, integrity verification, repair, and point-in-time snapshots
 */
export class FileStorageEngine implements StorageEngine {
  public readonly engineName = 'file' as const;
  public readonly location: string;
  public readonly durability: DurabilityPolicy;
  private readonly options: StorageEngineOptions;
  private readonly walPath: string;
  private readonly lockPath: string;
  private store = new Map<string, string>();
  private opened = false;
  private walFd: number | null = null;
  private flushTimer: NodeJS.Timeout | null = null;
  private dirtySinceSync = false;
  private compactions = 0;

  // In-process lock registry so two instances in the SAME process also respect single-handle locking
  private static activeLocks = new Set<string>();

  constructor(location: string, options: StorageEngineOptions = {}) {
    this.location = path.resolve(location);
    this.options = options;
    this.durability =
      options.durability ?? (options.sync ? 'durable' : 'balanced');
    this.walPath = path.join(this.location, 'KITDB.wal');
    this.lockPath = path.join(this.location, 'KITDB.lock');
  }

  private acquireLock(): void {
    if (FileStorageEngine.activeLocks.has(this.location)) {
      throw new KitDBError(
        `Database at ${this.location} is already locked by another active handle`,
        'KITDB_LOCKED'
      );
    }

    const lockPayload = JSON.stringify({
      pid: process.pid,
      openedAt: new Date().toISOString(),
    });

    try {
      fs.writeFileSync(this.lockPath, lockPayload, { flag: 'wx', encoding: 'utf8' });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') {
        // Check if lock belongs to a stale dead process
        try {
          const existing = JSON.parse(
            fs.readFileSync(this.lockPath, 'utf8')
          ) as { pid?: number };
          if (existing.pid && existing.pid !== process.pid && isProcessAlive(existing.pid)) {
            throw new KitDBError(
              `Database at ${this.location} is locked by process ${existing.pid}`,
              'KITDB_LOCKED'
            );
          }
          // Stale lock from crashed process — reclaim safely
          fs.writeFileSync(this.lockPath, lockPayload, { encoding: 'utf8' });
        } catch (inner) {
          if (inner instanceof KitDBError) throw inner;
          fs.writeFileSync(this.lockPath, lockPayload, { encoding: 'utf8' });
        }
      } else {
        throw err;
      }
    }

    FileStorageEngine.activeLocks.add(this.location);
  }

  private releaseLock(): void {
    FileStorageEngine.activeLocks.delete(this.location);
    try {
      if (fs.existsSync(this.lockPath)) {
        fs.unlinkSync(this.lockPath);
      }
    } catch {
      // ignore lock removal errors during shutdown
    }
  }

  open(): void {
    if (this.opened) return;
    const exists = fs.existsSync(this.location);
    if (exists && this.options.errorIfExists) {
      throw new KitDBError(
        `Database already exists at ${this.location}`,
        'KITDB_EXISTS'
      );
    }
    if (!exists) {
      if (this.options.createIfMissing === false) {
        throw new KitDBError(
          `Database does not exist at ${this.location}`,
          'KITDB_NOT_FOUND'
        );
      }
      fs.mkdirSync(this.location, { recursive: true });
    }

    this.acquireLock();

    try {
      this.replayWal(this.options.paranoidChecks === true);
      this.walFd = fs.openSync(this.walPath, 'a+');
      this.opened = true;

      if (this.durability === 'balanced') {
        const interval = this.options.balancedFlushIntervalMs ?? 250;
        this.flushTimer = setInterval(() => {
          if (this.opened && this.dirtySinceSync && this.walFd !== null) {
            try {
              fs.fsyncSync(this.walFd);
              this.dirtySinceSync = false;
            } catch {
              // ignore transient flush error
            }
          }
        }, interval);
        this.flushTimer.unref();
      }
    } catch (err) {
      this.releaseLock();
      throw err;
    }
  }

  private replayWal(strict: boolean): { corrupted: number } {
    this.store.clear();
    let corrupted = 0;
    if (!fs.existsSync(this.walPath)) return { corrupted: 0 };

    const content = fs.readFileSync(this.walPath, 'utf8');
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      try {
        const rec = JSON.parse(trimmed) as WalFrame;
        if (rec.crc !== undefined) {
          const expected = frameChecksum(rec.op, rec.k, rec.v);
          if (rec.crc !== expected) {
            corrupted++;
            if (strict) {
              throw new KitDBError(
                `WAL corruption detected at line ${i + 1}: checksum mismatch`,
                'KITDB_CORRUPTION'
              );
            }
            continue;
          }
        }
        if (rec.op === 'put') {
          this.store.set(rec.k, rec.v ?? '');
        } else if (rec.op === 'del') {
          this.store.delete(rec.k);
        }
      } catch (err) {
        if (err instanceof KitDBError) throw err;
        corrupted++;
        if (strict) {
          throw new KitDBError(
            `WAL corruption detected at line ${i + 1}: invalid frame`,
            'KITDB_CORRUPTION'
          );
        }
      }
    }
    return { corrupted };
  }

  close(): void {
    if (!this.opened) return;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.walFd !== null) {
      try {
        fs.fsyncSync(this.walFd);
      } catch {
        // ignore
      }
      fs.closeSync(this.walFd);
      this.walFd = null;
    }
    this.compactInternal();
    this.opened = false;
    this.releaseLock();
  }

  isOpen(): boolean {
    return this.opened;
  }

  private assertOpen(): void {
    if (!this.opened) {
      throw new KitDBError('KitDB database is not open', 'KITDB_CLOSED');
    }
  }

  private shouldSync(override?: boolean): boolean {
    if (override !== undefined) return override;
    return this.durability === 'durable';
  }

  private appendFrames(frames: WalFrame[], syncOverride?: boolean): void {
    if (frames.length === 0) return;
    const payload = frames.map((f) => JSON.stringify(f)).join('\n') + '\n';
    if (this.walFd !== null) {
      fs.writeSync(this.walFd, payload, null, 'utf8');
      if (this.shouldSync(syncOverride)) {
        fs.fsyncSync(this.walFd);
        this.dirtySinceSync = false;
      } else {
        this.dirtySinceSync = true;
      }
    } else {
      fs.appendFileSync(this.walPath, payload, 'utf8');
    }
  }

  private compactInternal(): void {
    if (!fs.existsSync(this.location)) return;
    const lines: string[] = [];
    for (const [k, v] of this.store.entries()) {
      const frame: WalFrame = {
        op: 'put',
        k,
        v,
        crc: frameChecksum('put', k, v),
      };
      lines.push(JSON.stringify(frame));
    }
    const tmpPath = this.walPath + '.compact.tmp';
    const tmpFd = fs.openSync(tmpPath, 'w');
    try {
      const body = lines.length > 0 ? lines.join('\n') + '\n' : '';
      fs.writeSync(tmpFd, body, 0, 'utf8');
      fs.fsyncSync(tmpFd);
    } finally {
      fs.closeSync(tmpFd);
    }
    fs.renameSync(tmpPath, this.walPath);
    this.compactions++;
  }

  put(key: string, value: string, sync?: boolean): void {
    this.assertOpen();
    this.store.set(key, value);
    this.appendFrames(
      [{ op: 'put', k: key, v: value, crc: frameChecksum('put', key, value) }],
      sync
    );
  }

  get(key: string): string | null {
    this.assertOpen();
    const val = this.store.get(key);
    return val === undefined ? null : val;
  }

  del(key: string, sync?: boolean): void {
    this.assertOpen();
    this.store.delete(key);
    this.appendFrames(
      [{ op: 'del', k: key, crc: frameChecksum('del', key) }],
      sync
    );
  }

  batch(ops: BatchOp[], sync?: boolean): void {
    this.assertOpen();
    const frames: WalFrame[] = [];
    for (const op of ops) {
      if (op.type === 'put') {
        const v = op.value ?? '';
        this.store.set(op.key, v);
        frames.push({
          op: 'put',
          k: op.key,
          v,
          crc: frameChecksum('put', op.key, v),
        });
      } else {
        this.store.delete(op.key);
        frames.push({
          op: 'del',
          k: op.key,
          crc: frameChecksum('del', op.key),
        });
      }
    }
    this.appendFrames(frames, sync);
  }

  scan(options: ScanOptions = {}): KVEntry[] {
    this.assertOpen();
    return scanMap(this.store, options);
  }

  async batchAsync(ops: BatchOp[], sync?: boolean): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      setImmediate(() => {
        try {
          this.batch(ops, sync);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  async scanAsync(options: ScanOptions = {}): Promise<KVEntry[]> {
    return new Promise<KVEntry[]>((resolve, reject) => {
      setImmediate(() => {
        try {
          resolve(this.scan(options));
        } catch (err) {
          reject(err);
        }
      });
    });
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
    if (!fs.existsSync(this.walPath)) {
      return { ok: true, keysVerified: this.store.size, corruptedRecords: 0 };
    }
    const content = fs.readFileSync(this.walPath, 'utf8');
    const lines = content.split('\n');
    let valid = 0;
    let corrupted = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const rec = JSON.parse(trimmed) as WalFrame;
        if (rec.crc !== undefined && rec.crc !== frameChecksum(rec.op, rec.k, rec.v)) {
          corrupted++;
        } else {
          valid++;
        }
      } catch {
        corrupted++;
      }
    }
    return {
      ok: corrupted === 0,
      keysVerified: valid,
      corruptedRecords: corrupted,
      error: corrupted > 0 ? `${corrupted} corrupted WAL frame(s) detected` : undefined,
    };
  }

  repair(): void {
    const wasOpen = this.opened;
    if (wasOpen) {
      if (this.walFd !== null) {
        fs.closeSync(this.walFd);
        this.walFd = null;
      }
    }
    // Replay skipping corrupted frames, then rewrite a clean compacted WAL
    this.replayWal(false);
    this.compactInternal();
    if (wasOpen) {
      this.walFd = fs.openSync(this.walPath, 'a+');
    }
  }

  compactRange(): void {
    this.assertOpen();
    if (this.walFd !== null) {
      fs.closeSync(this.walFd);
      this.walFd = null;
    }
    this.compactInternal();
    this.walFd = fs.openSync(this.walPath, 'a+');
  }

  async compactRangeAsync(): Promise<void> {
    this.compactRange();
  }

  getStats(): StorageStats {
    let diskBytes = 0;
    let fileCount = 0;
    if (fs.existsSync(this.location)) {
      for (const name of fs.readdirSync(this.location)) {
        const full = path.join(this.location, name);
        try {
          const st = fs.statSync(full);
          if (st.isFile()) {
            diskBytes += st.size;
            fileCount++;
          }
        } catch {
          // ignore
        }
      }
    }
    let memBytes = 0;
    for (const [k, v] of this.store.entries()) {
      memBytes += (k.length + v.length) * 2;
    }
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes,
      fileCount,
      approximateMemoryBytes: memBytes,
      compactions: this.compactions,
    };
  }

  destroy(): void {
    if (this.opened) {
      if (this.flushTimer) {
        clearInterval(this.flushTimer);
        this.flushTimer = null;
      }
      if (this.walFd !== null) {
        fs.closeSync(this.walFd);
        this.walFd = null;
      }
      this.opened = false;
    }
    this.store.clear();
    this.releaseLock();
    if (fs.existsSync(this.location)) {
      fs.rmSync(this.location, { recursive: true, force: true });
    }
  }
}
