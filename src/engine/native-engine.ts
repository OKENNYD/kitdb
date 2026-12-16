import fs from 'node:fs';
import { createRequire } from 'node:module';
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

interface NativeAddonBindings {
  open(dbPath: string, options?: StorageEngineOptions): unknown;
  close(handle: unknown): void;
  put(handle: unknown, key: string, value: string, sync?: boolean): void;
  get(handle: unknown, key: string, verifyChecksums?: boolean): string | null;
  del(handle: unknown, key: string, sync?: boolean): void;
  batch(handle: unknown, ops: BatchOp[], sync?: boolean): void;
  scan(handle: unknown, options?: ScanOptions): KVEntry[];
  createSnapshot(handle: unknown): unknown;
  releaseSnapshot(snapHandle: unknown): void;
  getSnapshot(snapHandle: unknown, key: string): string | null;
  scanSnapshot(snapHandle: unknown, options?: ScanOptions): KVEntry[];
  getProperty(handle: unknown, prop: string): string | null;
  compactRange(handle: unknown, start?: string, end?: string): void;
  verifyIntegrity(handle: unknown): IntegrityReport;
  batchAsync(handle: unknown, ops: BatchOp[], sync?: boolean): Promise<void>;
  scanAsync(handle: unknown, options?: ScanOptions): Promise<KVEntry[]>;
  compactRangeAsync(handle: unknown, start?: string, end?: string): Promise<void>;
  destroyDB(dbPath: string): void;
  repairDB(dbPath: string): void;
  version(): string;
}

let cachedBinding: NativeAddonBindings | null | undefined;

function getSearchRoots(): string[] {
  const roots: string[] = [];
  if (typeof __dirname === 'string') {
    roots.push(
      path.resolve(__dirname, '..'),
      path.resolve(__dirname, '..', '..'),
      path.resolve(__dirname, '..', '..', '..')
    );
  }
  roots.push(process.cwd());
  return Array.from(new Set(roots));
}

export function loadNativeBinding(): NativeAddonBindings | null {
  if (cachedBinding !== undefined) {
    return cachedBinding;
  }

  const candidateRelPaths = [
    path.join('native', 'build', 'Release', 'kitdb_native.node'),
    path.join('native', 'build', 'kitdb_native.node'),
    path.join('build', 'Release', 'kitdb_native.node'),
    path.join('prebuilds', `${process.platform}-${process.arch}`, 'kitdb_native.node'),
  ];

  const req = createRequire(
    typeof __filename === 'string'
      ? __filename
      : path.join(process.cwd(), 'package.json')
  );

  for (const root of getSearchRoots()) {
    for (const rel of candidateRelPaths) {
      const fullPath = path.join(root, rel);
      if (fs.existsSync(fullPath)) {
        try {
          cachedBinding = req(fullPath) as NativeAddonBindings;
          return cachedBinding;
        } catch {
          // Try next candidate
        }
      }
    }
  }

  cachedBinding = null;
  return null;
}

export function isNativeAvailable(): boolean {
  return loadNativeBinding() !== null;
}

export function getNativeVersion(): string | null {
  const binding = loadNativeBinding();
  return binding ? binding.version() : null;
}

/**
 * Storage engine backed directly by our rebranded C++ KitDB LSM-tree native addon.
 */
export class NativeKitDBEngine implements StorageEngine {
  public readonly engineName = 'native-kitdb' as const;
  public readonly location: string;
  public readonly durability: DurabilityPolicy;
  private readonly options: StorageEngineOptions;
  private readonly binding: NativeAddonBindings;
  private handle: unknown = null;
  private activeSnapshots = new Set<unknown>();
  private flushTimer: NodeJS.Timeout | null = null;
  private dirtySinceSync = false;
  private compactions = 0;

  constructor(location: string, options: StorageEngineOptions = {}) {
    const binding = loadNativeBinding();
    if (!binding) {
      throw new KitDBError(
        'Native C++ KitDB addon (kitdb_native.node) is not built. Run "npm run build:native" or select engine: "file" / "memory".',
        'KITDB_NATIVE_UNAVAILABLE'
      );
    }
    this.binding = binding;
    this.location = path.resolve(location);
    this.options = options;
    this.durability =
      options.durability ?? (options.sync ? 'durable' : 'balanced');
  }

  private resolveSync(override?: boolean): boolean {
    if (override !== undefined) return override;
    return this.durability === 'durable';
  }

  open(): void {
    if (this.handle !== null) return;
    const parentDir = path.dirname(this.location);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    this.handle = this.binding.open(this.location, {
      createIfMissing: this.options.createIfMissing ?? true,
      errorIfExists: this.options.errorIfExists ?? false,
      paranoidChecks: this.options.paranoidChecks ?? false,
      writeBufferSize: this.options.writeBufferSize,
      maxOpenFiles: this.options.maxOpenFiles,
      blockSize: this.options.blockSize,
    });

    if (this.durability === 'balanced') {
      const interval = this.options.balancedFlushIntervalMs ?? 500;
      this.flushTimer = setInterval(() => {
        if (this.handle !== null && this.dirtySinceSync) {
          try {
            // Perform a lightweight synced marker write to flush OS WAL buffer
            this.binding.put(
              this.handle,
              '__kitdb_sync__',
              String(Date.now()),
              true
            );
            this.dirtySinceSync = false;
          } catch {
            // ignore if closed concurrently
          }
        }
      }, interval);
      this.flushTimer.unref();
    }
  }

  close(): void {
    if (this.handle === null) return;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    for (const snap of this.activeSnapshots) {
      try {
        this.binding.releaseSnapshot(snap);
      } catch {
        // ignore
      }
    }
    this.activeSnapshots.clear();
    this.binding.close(this.handle);
    this.handle = null;
  }

  isOpen(): boolean {
    return this.handle !== null;
  }

  private assertOpen(): unknown {
    if (this.handle === null) {
      throw new KitDBError('KitDB database is not open', 'KITDB_CLOSED');
    }
    return this.handle;
  }

  put(key: string, value: string, sync?: boolean): void {
    const h = this.assertOpen();
    const doSync = this.resolveSync(sync);
    this.binding.put(h, key, value, doSync);
    this.dirtySinceSync = !doSync;
  }

  get(key: string): string | null {
    const h = this.assertOpen();
    return this.binding.get(h, key, this.options.paranoidChecks === true);
  }

  del(key: string, sync?: boolean): void {
    const h = this.assertOpen();
    const doSync = this.resolveSync(sync);
    this.binding.del(h, key, doSync);
    this.dirtySinceSync = !doSync;
  }

  batch(ops: BatchOp[], sync?: boolean): void {
    const h = this.assertOpen();
    if (ops.length === 0) return;
    const doSync = this.resolveSync(sync);
    this.binding.batch(h, ops, doSync);
    this.dirtySinceSync = !doSync;
  }

  scan(options?: ScanOptions): KVEntry[] {
    const h = this.assertOpen();
    return this.binding.scan(h, options ?? {});
  }

  async batchAsync(ops: BatchOp[], sync?: boolean): Promise<void> {
    const h = this.assertOpen();
    if (ops.length === 0) return;
    const doSync = this.resolveSync(sync);
    await this.binding.batchAsync(h, ops, doSync);
    this.dirtySinceSync = !doSync;
  }

  async scanAsync(options?: ScanOptions): Promise<KVEntry[]> {
    const h = this.assertOpen();
    return this.binding.scanAsync(h, options ?? {});
  }

  createSnapshot(): StorageSnapshot {
    const h = this.assertOpen();
    const snapHandle = this.binding.createSnapshot(h);
    this.activeSnapshots.add(snapHandle);
    let released = false;
    const binding = this.binding;
    const activeSet = this.activeSnapshots;

    return {
      get(key: string): string | null {
        if (released) {
          throw new KitDBError('Snapshot released', 'KITDB_SNAPSHOT_RELEASED');
        }
        return binding.getSnapshot(snapHandle, key);
      },
      scan(options?: ScanOptions): KVEntry[] {
        if (released) {
          throw new KitDBError('Snapshot released', 'KITDB_SNAPSHOT_RELEASED');
        }
        return binding.scanSnapshot(snapHandle, options ?? {});
      },
      release(): void {
        if (released) return;
        released = true;
        activeSet.delete(snapHandle);
        binding.releaseSnapshot(snapHandle);
      },
    };
  }

  verifyIntegrity(): IntegrityReport {
    const h = this.assertOpen();
    return this.binding.verifyIntegrity(h);
  }

  compactRange(start?: string, end?: string): void {
    const h = this.assertOpen();
    this.binding.compactRange(h, start, end);
    this.compactions++;
  }

  async compactRangeAsync(start?: string, end?: string): Promise<void> {
    const h = this.assertOpen();
    await this.binding.compactRangeAsync(h, start, end);
    this.compactions++;
  }

  getProperty(prop: string): string | null {
    const h = this.assertOpen();
    return this.binding.getProperty(h, prop);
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

    let lsmStats: string | undefined;
    let approximateMemoryBytes: number | undefined;
    if (this.handle !== null) {
      lsmStats = this.binding.getProperty(this.handle, 'kitdb.stats') ?? undefined;
      const memStr = this.binding.getProperty(
        this.handle,
        'kitdb.approximate-memory-usage'
      );
      if (memStr) {
        const parsed = Number(memStr);
        if (!Number.isNaN(parsed)) approximateMemoryBytes = parsed;
      }
    }

    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.handle !== null,
      durability: this.durability,
      diskBytes,
      fileCount,
      approximateMemoryBytes,
      lsmStats,
      compactions: this.compactions,
    };
  }

  destroy(): void {
    if (this.handle !== null) {
      this.close();
    }
    this.binding.destroyDB(this.location);
  }

  repair(): void {
    const wasOpen = this.handle !== null;
    if (wasOpen) {
      this.close();
    }
    this.binding.repairDB(this.location);
    if (wasOpen) {
      this.open();
    }
  }
}
