export type WorkerName =
  | 'wal-recovery'
  | 'db-sync'
  | 'db-backup'
  | 'object-storage'
  | 'object-backup'
  | 'health-monitor'
  | string;

export interface WorkerDefinition {
  name: WorkerName;
  intervalMs: number;
  /** Run immediately once upon start (default: false). */
  runOnStart?: boolean;
  /** Max retries per tick on transient error (default: 0). */
  maxRetries?: number;
  retryDelayMs?: number;
  task: () => Promise<void> | void;
  onError?: (err: Error, name: WorkerName) => void;
}

export interface WorkerStatus {
  name: WorkerName;
  running: boolean;
  inFlight: boolean;
  intervalMs: number;
  runCount: number;
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
}

interface ManagedWorker {
  def: WorkerDefinition;
  timer: NodeJS.Timeout | null;
  running: boolean;
  inFlight: boolean;
  inFlightPromise: Promise<void> | null;
  runCount: number;
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
}

/**
 * Dedicated Background Worker Manager for KitDB.
 * Coordinates independent lifecycles, non-overlapping concurrency, retries,
 * diagnostics, and graceful shutdown without blocking primary DB operations.
 */
export class BackgroundWorkerManager {
  private workers = new Map<WorkerName, ManagedWorker>();

  register(def: WorkerDefinition): this {
    if (this.workers.has(def.name)) {
      this.stop(def.name);
    }
    this.workers.set(def.name, {
      def,
      timer: null,
      running: false,
      inFlight: false,
      inFlightPromise: null,
      runCount: 0,
      successCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
      lastRunAt: null,
      lastSuccessAt: null,
      lastError: null,
    });
    return this;
  }

  start(name: WorkerName): void {
    const w = this.workers.get(name);
    if (!w || w.running) return;
    w.running = true;

    const tick = () => {
      if (!w.running || w.inFlight) return;
      void this.executeOnce(w);
    };

    w.timer = setInterval(tick, Math.max(50, w.def.intervalMs));
    w.timer.unref();

    if (w.def.runOnStart) {
      setImmediate(tick);
    }
  }

  startAll(): void {
    for (const name of this.workers.keys()) {
      this.start(name);
    }
  }

  async runNow(name: WorkerName): Promise<void> {
    const w = this.workers.get(name);
    if (!w) return;
    if (w.inFlight && w.inFlightPromise) {
      await w.inFlightPromise;
      return;
    }
    await this.executeOnce(w);
  }

  private async executeOnce(w: ManagedWorker): Promise<void> {
    w.inFlight = true;
    w.runCount++;
    w.lastRunAt = new Date().toISOString();

    const maxRetries = w.def.maxRetries ?? 0;
    const retryDelay = w.def.retryDelayMs ?? 500;

    const promise = (async () => {
      let attempt = 0;
      while (true) {
        try {
          await w.def.task();
          w.successCount++;
          w.consecutiveFailures = 0;
          w.lastSuccessAt = new Date().toISOString();
          w.lastError = null;
          return;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          if (attempt < maxRetries && w.running) {
            attempt++;
            await new Promise((r) => setTimeout(r, retryDelay * attempt));
            continue;
          }
          w.failureCount++;
          w.consecutiveFailures++;
          w.lastError = error.message;
          w.def.onError?.(error, w.def.name);
          return;
        }
      }
    })();

    w.inFlightPromise = promise;
    try {
      await promise;
    } finally {
      w.inFlight = false;
      w.inFlightPromise = null;
    }
  }

  stop(name: WorkerName): void {
    const w = this.workers.get(name);
    if (!w) return;
    w.running = false;
    if (w.timer) {
      clearInterval(w.timer);
      w.timer = null;
    }
  }

  async stopAll(graceTimeoutMs = 5000): Promise<void> {
    const inFlightPromises: Promise<void>[] = [];
    for (const w of this.workers.values()) {
      w.running = false;
      if (w.timer) {
        clearInterval(w.timer);
        w.timer = null;
      }
      if (w.inFlightPromise) {
        inFlightPromises.push(w.inFlightPromise);
      }
    }

    if (inFlightPromises.length > 0) {
      await Promise.race([
        Promise.allSettled(inFlightPromises),
        new Promise<void>((resolve) => {
          const t = setTimeout(resolve, graceTimeoutMs);
          t.unref();
        }),
      ]);
    }
  }

  getStatus(name: WorkerName): WorkerStatus | null {
    const w = this.workers.get(name);
    if (!w) return null;
    return {
      name: w.def.name,
      running: w.running,
      inFlight: w.inFlight,
      intervalMs: w.def.intervalMs,
      runCount: w.runCount,
      successCount: w.successCount,
      failureCount: w.failureCount,
      consecutiveFailures: w.consecutiveFailures,
      lastRunAt: w.lastRunAt,
      lastSuccessAt: w.lastSuccessAt,
      lastError: w.lastError,
    };
  }

  getAllStatuses(): WorkerStatus[] {
    return Array.from(this.workers.keys())
      .map((name) => this.getStatus(name)!)
      .filter(Boolean);
  }
}
