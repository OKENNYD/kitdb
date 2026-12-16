import path from 'node:path';
import { BackupManager } from './backup/backup-manager.js';
import {
  checkDiskCapacity,
  ManagedDatabaseBackupService,
  type DatabaseBackupDestinationConfig,
} from './backup/providers.js';
import {
  validateConnectionConfig,
  type DatabaseProvider,
  type KitDBConnectConfig,
} from './connection.js';
import {
  createStorageEngine,
  getNativeVersion,
  isNativeAvailable,
  type BatchOp,
  type DurabilityPolicy,
  type EngineKind,
  type IntegrityReport,
  type KVEntry,
  type ScanOptions,
  type StorageEngine,
  type StorageEngineOptions,
  type StorageSnapshot,
  type StorageStats,
} from './engine/index.js';
import { KitAccessDeniedError, KitDBError } from './errors.js';
import { MigrationManager } from './migrations/migration-manager.js';
import {
  createModel,
  deserializeDoc,
  type KitModel,
  type ModelHost,
} from './model.js';
import {
  MetricsCollector,
  type BenchmarkOptions,
  type BenchmarkReport,
  type HealthCheckReport,
} from './monitoring/metrics.js';
import { RemoteProviderEngine } from './providers/remote-engine.js';
import { RecoveryManager } from './recovery/recovery-manager.js';
import { Schema } from './schema/schema.js';
import type { SchemaDefinition, SchemaOptions } from './schema/types.js';
import {
  AccessController,
  AuditLogger,
  type AccessPrincipal,
  type KitPermission,
} from './security/access-control.js';
import {
  KitJwt,
  LocalAuthVault,
  type LocalAuthCredentials,
  type PurposeKeySet,
} from './security/auth.js';
import {
  CredentialStore,
  EncryptedStorageEngine,
  KeyRing,
  type EncryptionConfig,
} from './security/crypto.js';
import {
  ObjectStorageManager,
  type ObjectReference,
  type ObjectStorageConfig,
  type ReferenceCheckReport,
} from './storage/object-storage.js';
import { FilesystemSyncAdapter } from './sync/adapters/filesystem-adapter.js';
import { MongoSyncAdapter } from './sync/adapters/mongo-adapter.js';
import { PostgresSyncAdapter } from './sync/adapters/postgres-adapter.js';
import { ChangeLog } from './sync/change-log.js';
import { SyncManager } from './sync/sync-manager.js';
import {
  TransactionManager,
  type TransactionOptions,
  type TransactionSession,
} from './transactions/transaction.js';
import {
  BackgroundWorkerManager,
  type WorkerStatus,
} from './workers/worker-manager.js';

export interface KitDBOptions extends StorageEngineOptions {
  engine?: EngineKind;
  encryption?: EncryptionConfig | KeyRing;
  changeTracking?: boolean;
  originId?: string;
  accessControl?: {
    enabled?: boolean;
    principal?: AccessPrincipal;
    roles?: Record<string, KitPermission[]>;
  };
  storage?: ObjectStorageConfig;
  /** Internal options used by `KitDB.connect()`. */
  _provider?: DatabaseProvider;
  _remoteEngine?: RemoteProviderEngine;
  _purposeKeys?: PurposeKeySet;
  _vault?: LocalAuthVault;
  _recoveryKey?: string;
  _configWarnings?: string[];
  _managedBackupConfig?: DatabaseBackupDestinationConfig;
}

function extractObjectRefsFromValue(
  value: unknown,
  out: ObjectReference[]
): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) extractObjectRefsFromValue(item, out);
    return;
  }
  const obj = value as Record<string, unknown>;
  if (
    typeof obj.bucket === 'string' &&
    typeof obj.objectId === 'string' &&
    obj.bucket.length > 0 &&
    obj.objectId.length > 0
  ) {
    out.push({ bucket: obj.bucket, objectId: obj.objectId });
    return;
  }
  for (const v of Object.values(obj)) {
    extractObjectRefsFromValue(v, out);
  }
}

/**
 * KitDB — Embedded & Multi-Provider Document Database + Independent Object Storage.
 *
 * Supports both:
 *   const db = await KitDB.connect({ database: { provider: 'local', path: '...' }, storage: { ... } });
 * and direct instantiation:
 *   const db = new KitDB('./my-data'); await db.open();
 */
export class KitDB implements ModelHost {
  public readonly provider: DatabaseProvider;
  public readonly configWarnings: string[];
  /** Generated once when a new local auth vault is first initialized (save securely!). */
  public readonly recoveryKey?: string;

  private readonly rawEngine: StorageEngine;
  private readonly remoteEngine: RemoteProviderEngine | null;
  private readonly engine: StorageEngine;
  private readonly encryptedEngine: EncryptedStorageEngine | null;
  private readonly models = new Map<string, KitModel>();
  private readonly vault: LocalAuthVault | null;
  private purposeKeys: PurposeKeySet | null;
  private fieldKeyRing: KeyRing | null;
  private locked = false;

  public readonly transactions: TransactionManager;
  public readonly changeLog: ChangeLog;
  public readonly backups: BackupManager;
  public readonly managedBackup: ManagedDatabaseBackupService | null;
  public readonly sync: SyncManager;
  public readonly migrations: MigrationManager;
  public readonly accessControl: AccessController;
  public readonly audit: AuditLogger;
  public readonly metrics: MetricsCollector;
  public readonly storage: ObjectStorageManager;
  public readonly workers: BackgroundWorkerManager;
  public readonly recovery: RecoveryManager;
  public jwt: KitJwt | null;

  constructor(location = './kitdb-data', options: KitDBOptions = {}) {
    this.provider = options._provider ?? 'local';
    this.configWarnings = options._configWarnings ?? [];
    this.vault = options._vault ?? null;
    this.purposeKeys = options._purposeKeys ?? null;
    this.recoveryKey = options._recoveryKey;
    this.remoteEngine = options._remoteEngine ?? null;

    this.rawEngine =
      this.remoteEngine ??
      createStorageEngine(location, options.engine ?? 'auto', options);

    // Derive encryption-at-rest key (purpose-separated databaseKey from vault OR explicit encryption option)
    const dbEncryption = this.purposeKeys
      ? new KeyRing({
          key: this.purposeKeys.databaseKey,
          keyId: this.purposeKeys.keyId,
        })
      : options.encryption;

    if (dbEncryption) {
      this.encryptedEngine = new EncryptedStorageEngine(
        this.rawEngine,
        dbEncryption
      );
      this.engine = this.encryptedEngine;
    } else {
      this.encryptedEngine = null;
      this.engine = this.rawEngine;
    }

    // Separate purpose keys for schema field encryption (`encrypt: true`) and JWT signing
    this.fieldKeyRing = this.purposeKeys
      ? new KeyRing({
          key: this.purposeKeys.fieldKey,
          keyId: this.purposeKeys.keyId,
        })
      : options.encryption
        ? options.encryption instanceof KeyRing
          ? options.encryption
          : new KeyRing(options.encryption)
        : null;

    this.jwt = this.purposeKeys ? new KitJwt(this.purposeKeys.jwtKey) : null;

    this.accessControl = new AccessController(options.accessControl);
    this.metrics = new MetricsCollector();
    this.audit = new AuditLogger(
      () => this.getEngine(),
      () => this.accessControl.getPrincipal()?.id ?? 'system'
    );

    this.changeLog = new ChangeLog(() => this.getEngine(), {
      enabled:
        options.changeTracking ?? (this.provider === 'local' ? true : false),
      originId: options.originId ?? 'local',
    });

    this.transactions = new TransactionManager(() => this.getEngine());

    this.migrations = new MigrationManager(
      () => this.getEngine(),
      (name) => this.models.get(name),
      this.transactions
    );

    this.backups = new BackupManager({
      getEngine: () => this.getEngine(),
      getChangeLog: () => this.changeLog,
      assertPermission: (action, resource) =>
        this.accessControl.assertPermission(action, resource),
      getAuditLogger: () => this.audit,
      recordBackupMetric: (kind, bytes, ms) =>
        this.metrics.recordBackup(kind, bytes, ms),
    });

    this.managedBackup =
      this.provider === 'local' && options._managedBackupConfig
        ? new ManagedDatabaseBackupService(
            this.backups,
            location,
            options._managedBackupConfig
          )
        : null;

    this.sync = new SyncManager({
      getEngine: () => this.getEngine(),
      getChangeLog: () => this.changeLog,
      getModelByCollection: (col) => this.getModelByCollection(col),
      listCollections: () => this.listCollections(),
      assertPermission: (action, resource) =>
        this.accessControl.assertPermission(action, resource),
      getAuditLogger: () => this.audit,
      recordSyncMetric: (events, ms, failed) =>
        this.metrics.recordSync(events, ms, failed),
    });

    // Independent top-level Object Storage (uses dedicated `objectKey`, never `databaseKey`!)
    const defaultObjectsPath =
      location === ':memory:' || this.provider !== 'local'
        ? path.join(process.cwd(), '.kitdb-objects')
        : path.join(path.resolve(location), 'objects');

    const objectKeyRing = this.purposeKeys
      ? new KeyRing({
          key: this.purposeKeys.objectKey,
          keyId: this.purposeKeys.keyId,
        })
      : options.storage?.encryption;

    this.storage = new ObjectStorageManager({
      provider: 'local',
      path: defaultObjectsPath,
      ...options.storage,
      encryption: objectKeyRing,
    });

    this.workers = new BackgroundWorkerManager();

    this.recovery = new RecoveryManager({
      getEngine: () => this.engine,
      getLocation: () => this.location,
      getModels: () => Array.from(this.models.values()),
      getBackupManager: () => this.backups,
      getAuditLogger: () => this.audit,
      reopen: async () => {
        if (!this.engine.isOpen()) this.engine.open();
      },
      close: async () => {
        if (this.engine.isOpen()) this.engine.close();
      },
    });
  }

  /**
   * Primary consolidated connection entry point (Section 2):
   *   const db = await KitDB.connect({ database: { ... }, storage: { ... } });
   */
  static async connect(config: KitDBConnectConfig): Promise<KitDB> {
    const validation = validateConnectionConfig(config);
    const dbCfg = config.database;

    if (dbCfg.provider === 'local') {
      const dbPath = dbCfg.path!;
      let vault: LocalAuthVault | undefined;
      let purposeKeys: PurposeKeySet | undefined;
      let recoveryKey: string | undefined;

      // Local database authentication & envelope encryption
      const candidateVault = new LocalAuthVault(dbPath);
      if (dbCfg.auth || dbCfg.recoveryKey || candidateVault.exists()) {
        vault = candidateVault;
        if (dbCfg.recoveryKey) {
          purposeKeys = vault.unlockWithRecoveryKey(dbCfg.recoveryKey);
        } else if (dbCfg.auth) {
          const unlocked = vault.initializeOrUnlock(dbCfg.auth);
          purposeKeys = unlocked.keys;
          recoveryKey = unlocked.recoveryKey;
        } else {
          throw new KitAccessDeniedError(
            'connect',
            'Protected local database requires database.auth credentials or recoveryKey'
          );
        }
      }

      // Wire dedicated backupKey for database backups if local auth vault is active
      const backupConfig: DatabaseBackupDestinationConfig | undefined =
        dbCfg.backup
          ? {
              ...dbCfg.backup,
              encryption:
                dbCfg.backup.encryption ??
                (purposeKeys
                  ? new KeyRing({
                      key: purposeKeys.backupKey,
                      keyId: purposeKeys.keyId,
                    })
                  : undefined),
            }
          : undefined;

      const db = new KitDB(dbPath, {
        engine: dbCfg.engine ?? 'auto',
        durability: dbCfg.durability ?? 'balanced',
        allowFallback: dbCfg.allowFallback,
        encryption: dbCfg.encryption,
        accessControl: dbCfg.accessControl,
        storage: config.storage,
        _provider: 'local',
        _vault: vault,
        _purposeKeys: purposeKeys,
        _recoveryKey: recoveryKey,
        _configWarnings: validation.warnings,
        _managedBackupConfig: backupConfig,
      });

      await db.open();

      // Configure database sync adapter + independent background sync worker
      if (dbCfg.sync) {
        const s = dbCfg.sync;
        const adapterId = `sync_${s.provider}`;
        if (s.provider === 'mongodb') {
          db.sync.registerAdapter(
            new MongoSyncAdapter({
              id: adapterId,
              url: s.uri!,
              database: s.database,
              collectionMap: s.collectionMap,
              requireTls: s.requireTls,
              client: s.mongoClient,
            })
          );
        } else if (s.provider === 'postgresql') {
          db.sync.registerAdapter(
            new PostgresSyncAdapter({
              id: adapterId,
              url: s.uri!,
              schema: s.schema,
              tableMap: s.tableMap,
              relationalColumns: s.relationalColumns,
              requireTls: s.requireTls,
              pool: s.pgPool,
            })
          );
        } else if (s.provider === 'filesystem') {
          db.sync.registerAdapter(
            new FilesystemSyncAdapter({
              id: adapterId,
              destination: s.path!,
            })
          );
        }

        if (s.interval && s.interval > 0) {
          db.workers.register({
            name: 'db-sync',
            intervalMs: s.interval,
            maxRetries: 2,
            task: async () => {
              await db.sync.push(adapterId);
            },
          });
          db.workers.start('db-sync');
        }
      }

      // KitDB-managed automatic database backup worker (schedule controlled internally by KitDB)
      if (db.managedBackup) {
        db.workers.register({
          name: 'db-backup',
          intervalMs: 60 * 60 * 1000, // KitDB-managed internal hourly snapshot schedule
          runOnStart: false,
          maxRetries: 1,
          task: async () => {
            await db.managedBackup!.runManagedBackup({ type: 'full' });
          },
        });
        db.workers.start('db-backup');
      }

      // Independent object-storage backup worker
      if (db.storage.hasBackupDestination()) {
        db.workers.register({
          name: 'object-backup',
          intervalMs: 15_000,
          maxRetries: 2,
          task: async () => {
            await db.storage.runObjectBackup();
          },
        });
        db.workers.start('object-backup');
      }

      // Background health monitor (strictly non-destructive: reports faults, NEVER auto-restores!)
      if (dbCfg.healthMonitor !== false) {
        const hmInterval =
          typeof dbCfg.healthMonitor === 'object' && dbCfg.healthMonitor.intervalMs
            ? dbCfg.healthMonitor.intervalMs
            : 30_000;
        db.workers.register({
          name: 'health-monitor',
          intervalMs: hmInterval,
          task: () => {
            db.healthCheck({ verifyIntegrity: false });
          },
        });
        db.workers.start('health-monitor');
      }

      return db;
    }

    // Remote primary database provider: 'mongodb' | 'postgresql'
    const remoteEngine = new RemoteProviderEngine({
      provider: dbCfg.provider,
      uri: validation.resolvedUri!,
      database: dbCfg.database,
      schema: dbCfg.schema,
      mongoClient: dbCfg.mongoClient,
      pgPool: dbCfg.pgPool,
    });
    await remoteEngine.connectRemote();

    const db = new KitDB(validation.resolvedUri!, {
      accessControl: dbCfg.accessControl,
      storage: config.storage,
      changeTracking: false,
      _provider: dbCfg.provider,
      _remoteEngine: remoteEngine,
      _configWarnings: validation.warnings,
    });

    if (db.storage.hasBackupDestination()) {
      db.workers.register({
        name: 'object-backup',
        intervalMs: 15_000,
        maxRetries: 2,
        task: async () => {
          await db.storage.runObjectBackup();
        },
      });
      db.workers.start('object-backup');
    }

    return db;
  }

  get location(): string {
    return this.engine.location;
  }

  get engineName(): 'native-kitdb' | 'file' | 'memory' {
    return this.engine.engineName;
  }

  get durability(): DurabilityPolicy {
    return this.engine.durability;
  }

  get isOpen(): boolean {
    return this.engine.isOpen() && !this.locked;
  }

  get isLocked(): boolean {
    return this.locked;
  }

  get isEncrypted(): boolean {
    return this.encryptedEngine !== null;
  }

  static isNativeAvailable(): boolean {
    return isNativeAvailable();
  }

  static nativeVersion(): string | null {
    return getNativeVersion();
  }

  async open(): Promise<this> {
    if (this.locked) {
      throw new KitAccessDeniedError(
        'open',
        'Database is locked. Call db.unlock(credentials) first.'
      );
    }
    this.engine.open();
    return this;
  }

  /**
   * Lock a local authenticated database and zeroize encryption keys from memory.
   */
  async lock(): Promise<void> {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    if (this.engine.isOpen()) {
      this.engine.close();
    }
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
    this.fieldKeyRing = null;
    this.jwt = null;
    this.storage.setKeyRing(null);
    this.locked = true;
  }

  /**
   * Unlock a locked local database with username/password or recoveryKey.
   */
  async unlock(
    creds: LocalAuthCredentials | { recoveryKey: string }
  ): Promise<this> {
    if (!this.vault) {
      throw new KitDBError(
        'This database does not have a local authentication vault configured',
        'KITDB_NO_AUTH_VAULT'
      );
    }
    const keys =
      'recoveryKey' in creds
        ? this.vault.unlockWithRecoveryKey(creds.recoveryKey)
        : this.vault.initializeOrUnlock(creds).keys;

    this.purposeKeys = keys;
    this.fieldKeyRing = new KeyRing({ key: keys.fieldKey, keyId: keys.keyId });
    this.jwt = new KitJwt(keys.jwtKey);
    this.storage.setKeyRing(
      new KeyRing({ key: keys.objectKey, keyId: keys.keyId })
    );
    if (this.encryptedEngine) {
      this.encryptedEngine.keyRing.addAndActivateKey(
        keys.keyId,
        keys.databaseKey
      );
    }
    this.locked = false;
    await this.open();
    return this;
  }

  /**
   * Graceful shutdown: stops background workers, aborts active transactions,
   * zeroizes keys in memory, and closes the storage engine.
   */
  async close(): Promise<void> {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    if (this.remoteEngine) {
      await this.remoteEngine.disconnectRemote();
    } else {
      this.engine.close();
    }
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
  }

  getEngine(): StorageEngine {
    if (this.locked) {
      throw new KitAccessDeniedError('access', 'Database is locked');
    }
    if (!this.engine.isOpen()) {
      this.engine.open();
    }
    return this.engine;
  }

  getChangeLog(): ChangeLog {
    return this.changeLog;
  }

  getFieldKeyRing(): KeyRing | null {
    return this.fieldKeyRing;
  }

  assertPermission(action: KitPermission, resource?: string): void {
    this.accessControl.assertPermission(action, resource);
  }

  recordMetric(
    op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error',
    durationMs?: number,
    details?: string
  ): void {
    this.metrics.recordOp(op, durationMs, details);
  }

  createCredentialStore(masterKey: string | Buffer | KeyRing): CredentialStore {
    return new CredentialStore(() => this.getEngine(), masterKey);
  }

  rotateEncryptionKey(
    newKeyId: string,
    newKey: string | Buffer
  ): { reencryptedCount: number } {
    this.accessControl.assertPermission('admin', 'encryption');
    if (!this.encryptedEngine) {
      throw new KitDBError(
        'Encryption at rest is not enabled on this KitDB instance',
        'KITDB_NOT_ENCRYPTED'
      );
    }
    const result = this.encryptedEngine.rotateKey(newKeyId, newKey);
    this.audit.record('security.key_rotate', 'success', {
      newKeyId,
      reencryptedCount: result.reencryptedCount,
    });
    return result;
  }

  /**
   * Verify all `{ bucket, objectId }` references stored across all database documents
   * exist in Object Storage and report any missing or failed-backup objects.
   */
  async verifyObjectReferences(): Promise<ReferenceCheckReport> {
    const refs: ObjectReference[] = [];
    for (const entry of this.getEngine().scan({ prefix: 'doc:' })) {
      try {
        const doc = deserializeDoc(entry.value);
        extractObjectRefsFromValue(doc, refs);
      } catch {
        // ignore unparseable
      }
    }
    return this.storage.verifyReferences(refs);
  }

  // ---- Transactions ----

  startSession(): TransactionSession {
    return this.transactions.startSession();
  }

  async withTransaction<T>(
    fn: (session: TransactionSession) => Promise<T>,
    options?: TransactionOptions
  ): Promise<T> {
    return this.transactions.withTransaction(fn, options);
  }

  // ---- ODM Model Registry ----

  model<
    TDoc extends Record<string, unknown> = Record<string, unknown>,
    TMethods extends Record<string, unknown> = Record<string, unknown>,
    TStatics extends Record<string, unknown> = Record<string, unknown>,
  >(
    name: string,
    schema?: Schema<TDoc> | SchemaDefinition,
    options?: SchemaOptions
  ): KitModel<TDoc, TMethods, TStatics> {
    if (!schema) {
      const existing = this.models.get(name);
      if (!existing) {
        throw new KitDBError(
          `Model "${name}" has not been registered.`,
          'KITDB_MISSING_MODEL'
        );
      }
      return existing as unknown as KitModel<TDoc, TMethods, TStatics>;
    }

    const kitSchema =
      schema instanceof Schema ? schema : new Schema<TDoc>(schema, options);
    const created = createModel<TDoc, TMethods, TStatics>(
      this,
      name,
      kitSchema
    );
    this.models.set(name, created as unknown as KitModel);
    return created;
  }

  getModel<TDoc extends Record<string, unknown> = Record<string, unknown>>(
    name: string
  ): KitModel<TDoc> | undefined {
    return this.models.get(name) as unknown as KitModel<TDoc> | undefined;
  }

  getModelByCollection(collectionName: string): KitModel | undefined {
    for (const m of this.models.values()) {
      if (m.collectionName === collectionName) return m;
    }
    return undefined;
  }

  listCollections(): string[] {
    const cols = new Set<string>();
    for (const m of this.models.values()) {
      cols.add(m.collectionName);
    }
    for (const e of this.getEngine().scan({ prefix: 'doc:' })) {
      const rest = e.key.slice(4);
      const colonIdx = rest.indexOf(':');
      if (colonIdx > 0) cols.add(rest.slice(0, colonIdx));
    }
    return Array.from(cols);
  }

  modelNames(): string[] {
    return Array.from(this.models.keys());
  }

  deleteModel(name: string): boolean {
    return this.models.delete(name);
  }

  // ---- Low-Level Key-Value, Snapshots, Integrity & Compaction ----

  put(key: string, value: string, sync?: boolean): void {
    this.accessControl.assertPermission('write', key);
    const start = performance.now();
    this.getEngine().put(key, value, sync);
    this.metrics.recordOp('write', performance.now() - start);
  }

  get(key: string): string | null {
    this.accessControl.assertPermission('read', key);
    const start = performance.now();
    const res = this.getEngine().get(key);
    this.metrics.recordOp('read', performance.now() - start);
    return res;
  }

  del(key: string, sync?: boolean): void {
    this.accessControl.assertPermission('delete', key);
    const start = performance.now();
    this.getEngine().del(key, sync);
    this.metrics.recordOp('delete', performance.now() - start);
  }

  batch(ops: BatchOp[], sync?: boolean): void {
    this.accessControl.assertPermission('write', 'batch');
    const start = performance.now();
    this.getEngine().batch(ops, sync);
    this.metrics.recordOp('write', performance.now() - start);
  }

  async batchAsync(ops: BatchOp[], sync?: boolean): Promise<void> {
    this.accessControl.assertPermission('write', 'batch');
    const start = performance.now();
    await this.getEngine().batchAsync(ops, sync);
    this.metrics.recordOp('write', performance.now() - start);
  }

  scan(options?: ScanOptions): KVEntry[] {
    this.accessControl.assertPermission('read', options?.prefix);
    const start = performance.now();
    const res = this.getEngine().scan(options);
    this.metrics.recordOp('read', performance.now() - start);
    return res;
  }

  async scanAsync(options?: ScanOptions): Promise<KVEntry[]> {
    this.accessControl.assertPermission('read', options?.prefix);
    const start = performance.now();
    const res = await this.getEngine().scanAsync(options);
    this.metrics.recordOp('read', performance.now() - start);
    return res;
  }

  createSnapshot(): StorageSnapshot {
    return this.getEngine().createSnapshot();
  }

  verifyIntegrity(): IntegrityReport {
    return this.getEngine().verifyIntegrity();
  }

  repair(): void {
    this.accessControl.assertPermission('admin', 'repair');
    this.getEngine().repair();
    this.audit.record('db.repair', 'success');
  }

  compactRange(start?: string, end?: string): void {
    this.accessControl.assertPermission('admin', 'compact');
    this.getEngine().compactRange(start, end);
  }

  async compactRangeAsync(start?: string, end?: string): Promise<void> {
    this.accessControl.assertPermission('admin', 'compact');
    await this.getEngine().compactRangeAsync(start, end);
  }

  stats(): StorageStats {
    return this.engine.getStats();
  }

  workerStatuses(): WorkerStatus[] {
    return this.workers.getAllStatuses();
  }

  // ---- Health Check & Built-in Benchmarks ----

  healthCheck(options: { verifyIntegrity?: boolean } = {}): HealthCheckReport {
    const storage = this.engine.getStats();
    const txStats = this.transactions.getStats();
    const metricsSnap = this.metrics.snapshot();

    const checks: Record<string, { ok: boolean; detail?: string }> = {
      databaseOpen: {
        ok: storage.isOpen && !this.locked,
        detail: this.locked
          ? 'Database is locked'
          : storage.isOpen
            ? 'Database is open'
            : 'Database is closed',
      },
      writeProbe: { ok: false },
    };

    if (this.provider === 'local' && this.location !== ':memory:') {
      const cap = checkDiskCapacity(this.location, 1024 * 1024);
      checks.diskCapacity = {
        ok: cap.ok,
        detail:
          cap.freeBytes !== undefined
            ? `${Math.round(cap.freeBytes / (1024 * 1024))} MB free`
            : 'Capacity check OK',
      };
    }

    const failedWorkers = this.workers
      .getAllStatuses()
      .filter((w) => w.consecutiveFailures > 0);
    checks.backgroundWorkers = {
      ok: failedWorkers.length === 0,
      detail:
        failedWorkers.length === 0
          ? `${this.workers.getAllStatuses().length} worker(s) healthy`
          : `Failing workers: ${failedWorkers.map((w) => w.name).join(', ')}`,
    };

    let integrity: IntegrityReport | undefined;

    if (storage.isOpen && !this.locked) {
      try {
        const probeKey = '__kitdb_health__';
        const probeVal = String(Date.now());
        this.engine.put(probeKey, probeVal);
        const readBack = this.engine.get(probeKey);
        this.engine.del(probeKey);
        checks.writeProbe = {
          ok: readBack === probeVal,
          detail: readBack === probeVal ? 'Read/write probe OK' : 'Probe value mismatch',
        };
      } catch (err) {
        checks.writeProbe = {
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        };
      }

      if (options.verifyIntegrity) {
        integrity = this.engine.verifyIntegrity();
        checks.integrity = {
          ok: integrity.ok,
          detail: integrity.ok
            ? `${integrity.keysVerified} keys verified`
            : integrity.error,
        };
      }
    }

    const allOk = Object.values(checks).every((c) => c.ok);
    const status: HealthCheckReport['status'] = !checks.databaseOpen.ok
      ? 'unhealthy'
      : allOk
        ? 'healthy'
        : 'degraded';

    return {
      status,
      timestamp: new Date().toISOString(),
      engine:
        this.provider === 'local' ? this.engineName : `remote-${this.provider}`,
      storage,
      integrity,
      transactions: txStats,
      metrics: metricsSnap,
      checks,
    };
  }

  async benchmark(options: BenchmarkOptions = {}): Promise<BenchmarkReport> {
    const records = options.records ?? 200;
    const batchSize = options.batchSize ?? 50;
    const workers = options.concurrentWorkers ?? 4;
    const engine = this.getEngine();
    const prefix = `__bench_${Date.now()}:`;

    const t0 = performance.now();
    for (let i = 0; i < records; i++) {
      engine.put(`${prefix}seq:${i}`, JSON.stringify({ i, payload: 'kitdb-bench' }));
    }
    const seqWriteMs = Math.max(performance.now() - t0, 0.01);

    const t1 = performance.now();
    for (let i = 0; i < records; i += batchSize) {
      const ops: BatchOp[] = [];
      for (let j = i; j < Math.min(i + batchSize, records); j++) {
        ops.push({
          type: 'put',
          key: `${prefix}bat:${j}`,
          value: JSON.stringify({ j, payload: 'kitdb-batch' }),
        });
      }
      await engine.batchAsync(ops);
    }
    const batchWriteMs = Math.max(performance.now() - t1, 0.01);

    const t2 = performance.now();
    for (let i = 0; i < records; i++) {
      engine.get(`${prefix}seq:${i}`);
    }
    const pointReadMs = Math.max(performance.now() - t2, 0.01);

    const t3 = performance.now();
    const perWorker = Math.max(1, Math.floor(records / workers));
    await Promise.all(
      Array.from({ length: workers }, async (_, w) => {
        for (let i = 0; i < perWorker; i++) {
          const k = `${prefix}conc:${w}:${i}`;
          await engine.batchAsync([{ type: 'put', key: k, value: 'ok' }]);
          engine.get(k);
        }
      })
    );
    const concurrentMs = Math.max(performance.now() - t3, 0.01);

    const benchKeys = engine.scan({ prefix });
    if (benchKeys.length > 0) {
      engine.batch(benchKeys.map((e) => ({ type: 'del', key: e.key })));
    }

    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      records,
      sequentialWriteMs: r(seqWriteMs),
      sequentialWritesPerSec: r((records / seqWriteMs) * 1000),
      batchWriteMs: r(batchWriteMs),
      batchWritesPerSec: r((records / batchWriteMs) * 1000),
      pointReadMs: r(pointReadMs),
      pointReadsPerSec: r((records / pointReadMs) * 1000),
      concurrentMixedMs: r(concurrentMs),
      concurrentOpsPerSec: r(((perWorker * workers * 2) / concurrentMs) * 1000),
    };
  }

  async dropDatabase(): Promise<void> {
    this.accessControl.assertPermission('admin', 'dropDatabase');
    const engine = this.getEngine();
    const entries = engine.scan();
    if (entries.length > 0) {
      engine.batch(entries.map((e) => ({ type: 'del', key: e.key })));
    }
  }

  async destroy(): Promise<void> {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    this.models.clear();
    this.engine.destroy();
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
  }
}
