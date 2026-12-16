export type DurabilityPolicy = 'fast' | 'balanced' | 'durable';

export interface BatchOp {
  type: 'put' | 'del';
  key: string;
  value?: string;
}

export interface ScanOptions {
  prefix?: string;
  gte?: string;
  gt?: string;
  lte?: string;
  lt?: string;
  limit?: number;
  reverse?: boolean;
  verifyChecksums?: boolean;
}

export interface KVEntry {
  key: string;
  value: string;
}

export interface StorageSnapshot {
  get(key: string): string | null;
  scan(options?: ScanOptions): KVEntry[];
  release(): void;
}

export interface IntegrityReport {
  ok: boolean;
  keysVerified: number;
  corruptedRecords?: number;
  error?: string;
}

export interface StorageStats {
  engine: 'native-kitdb' | 'file' | 'memory';
  location: string;
  isOpen: boolean;
  durability: DurabilityPolicy;
  diskBytes: number;
  fileCount: number;
  approximateMemoryBytes?: number;
  lsmStats?: string;
  compactions: number;
}

export interface StorageEngineOptions {
  createIfMissing?: boolean;
  errorIfExists?: boolean;
  paranoidChecks?: boolean;
  writeBufferSize?: number;
  maxOpenFiles?: number;
  blockSize?: number;
  sync?: boolean;
  durability?: DurabilityPolicy;
  balancedFlushIntervalMs?: number;
  /**
   * Prevent silent fallback to the JS file engine if the native C++ addon is unavailable.
   * Defaults to true when NODE_ENV === 'production'.
   */
  allowFallback?: boolean;
}

export interface StorageEngine {
  readonly engineName: 'native-kitdb' | 'file' | 'memory';
  readonly location: string;
  readonly durability: DurabilityPolicy;
  open(): void;
  close(): void;
  isOpen(): boolean;
  put(key: string, value: string, sync?: boolean): void;
  get(key: string): string | null;
  del(key: string, sync?: boolean): void;
  batch(ops: BatchOp[], sync?: boolean): void;
  scan(options?: ScanOptions): KVEntry[];

  // Async non-blocking operations
  batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
  scanAsync(options?: ScanOptions): Promise<KVEntry[]>;

  // Consistent snapshots
  createSnapshot(): StorageSnapshot;

  // Durability, integrity, compaction & diagnostics
  verifyIntegrity(): IntegrityReport;
  repair(): void;
  compactRange(start?: string, end?: string): void;
  compactRangeAsync(start?: string, end?: string): Promise<void>;
  getStats(): StorageStats;
  destroy(): void;
}
