import type { IntegrityReport, StorageStats } from '../engine/types.js';
import type { TransactionStats } from '../transactions/transaction.js';

export interface LatencySummary {
  count: number;
  avgMs: number;
  minMs: number;
  p95Ms: number;
  maxMs: number;
}

export interface FailedOpRecord {
  timestamp: string;
  operation: string;
  error: string;
}

export interface MetricsSnapshot {
  uptimeMs: number;
  reads: LatencySummary;
  writes: LatencySummary;
  deletes: LatencySummary;
  indexHits: number;
  collectionScans: number;
  indexHitRatio: number;
  backups: { count: number; totalBytes: number; avgThroughputMBps: number };
  restores: { count: number; totalBytes: number; avgThroughputMBps: number };
  sync: {
    runs: number;
    totalEvents: number;
    failedEvents: number;
    avgEventsPerSec: number;
  };
  errors: { total: number; recent: FailedOpRecord[] };
  process: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    cpuUserMicros: number;
    cpuSystemMicros: number;
  };
}

export interface HealthCheckReport {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  engine: string;
  storage: StorageStats;
  integrity?: IntegrityReport;
  transactions: TransactionStats;
  metrics: MetricsSnapshot;
  checks: Record<string, { ok: boolean; detail?: string }>;
}

const MAX_SAMPLES = 1000;
const MAX_ERRORS = 100;

function summarize(samples: number[], totalCount: number): LatencySummary {
  if (samples.length === 0) {
    return { count: totalCount, avgMs: 0, minMs: 0, p95Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    count: totalCount,
    avgMs: Math.round((sum / sorted.length) * 1000) / 1000,
    minMs: Math.round(sorted[0] * 1000) / 1000,
    p95Ms: Math.round(sorted[p95Idx] * 1000) / 1000,
    maxMs: Math.round(sorted[sorted.length - 1] * 1000) / 1000,
  };
}

function pushSample(arr: number[], value: number): void {
  if (arr.length >= MAX_SAMPLES) arr.shift();
  arr.push(value);
}

/**
 * Runtime diagnostics, latency tracking, resource monitoring, and failure auditing for KitDB.
 */
export class MetricsCollector {
  private readonly startedAt = Date.now();
  private readSamples: number[] = [];
  private writeSamples: number[] = [];
  private deleteSamples: number[] = [];
  private readCount = 0;
  private writeCount = 0;
  private deleteCount = 0;
  private indexHits = 0;
  private collectionScans = 0;

  private backupStats = { count: 0, totalBytes: 0, totalMs: 0 };
  private restoreStats = { count: 0, totalBytes: 0, totalMs: 0 };
  private syncStats = { runs: 0, totalEvents: 0, failedEvents: 0, totalMs: 0 };
  private totalErrors = 0;
  private recentErrors: FailedOpRecord[] = [];

  recordOp(
    op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error',
    durationMs = 0,
    errorDetail?: string
  ): void {
    switch (op) {
      case 'read':
        this.readCount++;
        pushSample(this.readSamples, durationMs);
        break;
      case 'write':
        this.writeCount++;
        pushSample(this.writeSamples, durationMs);
        break;
      case 'delete':
        this.deleteCount++;
        pushSample(this.deleteSamples, durationMs);
        break;
      case 'indexHit':
        this.indexHits++;
        break;
      case 'collectionScan':
        this.collectionScans++;
        break;
      case 'error':
        this.recordError('operation', errorDetail ?? 'Unknown error');
        break;
    }
  }

  recordError(operation: string, err: unknown): void {
    this.totalErrors++;
    if (this.recentErrors.length >= MAX_ERRORS) this.recentErrors.shift();
    this.recentErrors.push({
      timestamp: new Date().toISOString(),
      operation,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  recordBackup(kind: 'backup' | 'restore', bytes: number, durationMs: number): void {
    const bucket = kind === 'backup' ? this.backupStats : this.restoreStats;
    bucket.count++;
    bucket.totalBytes += bytes;
    bucket.totalMs += Math.max(durationMs, 0.001);
  }

  recordSync(events: number, durationMs: number, failed: number): void {
    this.syncStats.runs++;
    this.syncStats.totalEvents += events;
    this.syncStats.failedEvents += failed;
    this.syncStats.totalMs += Math.max(durationMs, 0.001);
  }

  snapshot(): MetricsSnapshot {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const totalLookups = this.indexHits + this.collectionScans;

    const toMBps = (bytes: number, ms: number) =>
      ms > 0 ? Math.round(((bytes / (1024 * 1024)) / (ms / 1000)) * 100) / 100 : 0;

    return {
      uptimeMs: Date.now() - this.startedAt,
      reads: summarize(this.readSamples, this.readCount),
      writes: summarize(this.writeSamples, this.writeCount),
      deletes: summarize(this.deleteSamples, this.deleteCount),
      indexHits: this.indexHits,
      collectionScans: this.collectionScans,
      indexHitRatio:
        totalLookups > 0
          ? Math.round((this.indexHits / totalLookups) * 10000) / 10000
          : 1,
      backups: {
        count: this.backupStats.count,
        totalBytes: this.backupStats.totalBytes,
        avgThroughputMBps: toMBps(this.backupStats.totalBytes, this.backupStats.totalMs),
      },
      restores: {
        count: this.restoreStats.count,
        totalBytes: this.restoreStats.totalBytes,
        avgThroughputMBps: toMBps(this.restoreStats.totalBytes, this.restoreStats.totalMs),
      },
      sync: {
        runs: this.syncStats.runs,
        totalEvents: this.syncStats.totalEvents,
        failedEvents: this.syncStats.failedEvents,
        avgEventsPerSec:
          this.syncStats.totalMs > 0
            ? Math.round(
                (this.syncStats.totalEvents / (this.syncStats.totalMs / 1000)) * 100
              ) / 100
            : 0,
      },
      errors: {
        total: this.totalErrors,
        recent: [...this.recentErrors],
      },
      process: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        cpuUserMicros: cpu.user,
        cpuSystemMicros: cpu.system,
      },
    };
  }

  reset(): void {
    this.readSamples = [];
    this.writeSamples = [];
    this.deleteSamples = [];
    this.readCount = 0;
    this.writeCount = 0;
    this.deleteCount = 0;
    this.indexHits = 0;
    this.collectionScans = 0;
    this.totalErrors = 0;
    this.recentErrors = [];
  }
}

export interface BenchmarkOptions {
  records?: number;
  batchSize?: number;
  concurrentWorkers?: number;
}

export interface BenchmarkReport {
  records: number;
  sequentialWriteMs: number;
  sequentialWritesPerSec: number;
  batchWriteMs: number;
  batchWritesPerSec: number;
  pointReadMs: number;
  pointReadsPerSec: number;
  concurrentMixedMs: number;
  concurrentOpsPerSec: number;
}
