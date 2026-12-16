import { z, ZodError } from 'zod';
export { z } from 'zod';
import { Readable } from 'node:stream';

type DurabilityPolicy = 'fast' | 'balanced' | 'durable';
interface BatchOp {
    type: 'put' | 'del';
    key: string;
    value?: string;
}
interface ScanOptions {
    prefix?: string;
    gte?: string;
    gt?: string;
    lte?: string;
    lt?: string;
    limit?: number;
    reverse?: boolean;
    verifyChecksums?: boolean;
}
interface KVEntry {
    key: string;
    value: string;
}
interface StorageSnapshot {
    get(key: string): string | null;
    scan(options?: ScanOptions): KVEntry[];
    release(): void;
}
interface IntegrityReport {
    ok: boolean;
    keysVerified: number;
    corruptedRecords?: number;
    error?: string;
}
interface StorageStats {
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
interface StorageEngineOptions {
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
interface StorageEngine {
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
    batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(start?: string, end?: string): void;
    compactRangeAsync(start?: string, end?: string): Promise<void>;
    getStats(): StorageStats;
    destroy(): void;
}

/**
 * Hardened Pure-JS WAL-backed persistent storage engine with:
 * - SHA-256 frame checksums & torn-write crash recovery
 * - Single-process exclusive lockfile enforcement (KITDB.lock)
 * - Explicit durability policies ('fast' | 'balanced' | 'durable')
 * - Atomic compaction, integrity verification, repair, and point-in-time snapshots
 */
declare class FileStorageEngine implements StorageEngine {
    readonly engineName: "file";
    readonly location: string;
    readonly durability: DurabilityPolicy;
    private readonly options;
    private readonly walPath;
    private readonly lockPath;
    private store;
    private opened;
    private walFd;
    private flushTimer;
    private dirtySinceSync;
    private compactions;
    private static activeLocks;
    constructor(location: string, options?: StorageEngineOptions);
    private acquireLock;
    private releaseLock;
    open(): void;
    private replayWal;
    close(): void;
    isOpen(): boolean;
    private assertOpen;
    private shouldSync;
    private appendFrames;
    private compactInternal;
    put(key: string, value: string, sync?: boolean): void;
    get(key: string): string | null;
    del(key: string, sync?: boolean): void;
    batch(ops: BatchOp[], sync?: boolean): void;
    scan(options?: ScanOptions): KVEntry[];
    batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(): void;
    compactRangeAsync(): Promise<void>;
    getStats(): StorageStats;
    destroy(): void;
}

/**
 * In-memory sorted key-value engine for KitDB (used with ':memory:' or { engine: 'memory' }).
 */
declare class MemoryStorageEngine implements StorageEngine {
    readonly engineName: "memory";
    readonly location: string;
    readonly durability: DurabilityPolicy;
    private store;
    private opened;
    private compactions;
    constructor(location?: string);
    open(): void;
    close(): void;
    isOpen(): boolean;
    private assertOpen;
    put(key: string, value: string): void;
    get(key: string): string | null;
    del(key: string): void;
    batch(ops: BatchOp[]): void;
    scan(options?: ScanOptions): KVEntry[];
    batchAsync(ops: BatchOp[]): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(): void;
    compactRangeAsync(): Promise<void>;
    getStats(): StorageStats;
    destroy(): void;
}

declare function isNativeAvailable(): boolean;
declare function getNativeVersion(): string | null;
/**
 * Storage engine backed directly by our rebranded C++ KitDB LSM-tree native addon.
 */
declare class NativeKitDBEngine implements StorageEngine {
    readonly engineName: "native-kitdb";
    readonly location: string;
    readonly durability: DurabilityPolicy;
    private readonly options;
    private readonly binding;
    private handle;
    private activeSnapshots;
    private flushTimer;
    private dirtySinceSync;
    private compactions;
    constructor(location: string, options?: StorageEngineOptions);
    private resolveSync;
    open(): void;
    close(): void;
    isOpen(): boolean;
    private assertOpen;
    put(key: string, value: string, sync?: boolean): void;
    get(key: string): string | null;
    del(key: string, sync?: boolean): void;
    batch(ops: BatchOp[], sync?: boolean): void;
    scan(options?: ScanOptions): KVEntry[];
    batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    compactRange(start?: string, end?: string): void;
    compactRangeAsync(start?: string, end?: string): Promise<void>;
    getProperty(prop: string): string | null;
    getStats(): StorageStats;
    destroy(): void;
    repair(): void;
}

type EngineKind = 'auto' | 'native' | 'file' | 'memory';

interface EncryptionConfig {
    /** Primary encryption key (32-byte Buffer or UTF-8/hex passphrase hashed via SHA-256). */
    key: string | Buffer;
    /** Key identifier for key rotation tracking (default: 'v1'). */
    keyId?: string;
    /** Previous keys retained for decrypting data encrypted before key rotation. */
    previousKeys?: Record<string, string | Buffer>;
}
/**
 * KeyRing managing active and retired AES-256-GCM encryption keys for zero-downtime key rotation.
 */
declare class KeyRing {
    private activeKeyId;
    private keys;
    constructor(config: EncryptionConfig);
    getActiveKeyId(): string;
    getKey(keyId: string): Buffer;
    addAndActivateKey(newKeyId: string, newKey: string | Buffer): void;
    listKeyIds(): string[];
}
declare function encryptBuffer(plaintext: Buffer, keyRing: KeyRing): {
    keyId: string;
    iv: string;
    authTag: string;
    ciphertext: Buffer;
};
declare function decryptBuffer(ciphertext: Buffer, keyRing: KeyRing, meta: {
    keyId: string;
    iv: string;
    authTag: string;
}): Buffer;
declare function encryptString(plaintext: string, keyRing: KeyRing): string;
declare function decryptString(encoded: string, keyRing: KeyRing): string;
/**
 * Transparent AES-256-GCM encryption-at-rest wrapper around any KitDB StorageEngine.
 * Supports online key rotation across all stored records in atomic batches.
 */
declare class EncryptedStorageEngine implements StorageEngine {
    private readonly inner;
    readonly keyRing: KeyRing;
    constructor(inner: StorageEngine, config: EncryptionConfig | KeyRing);
    get engineName(): 'native-kitdb' | 'file' | 'memory';
    get location(): string;
    get durability(): DurabilityPolicy;
    open(): void;
    close(): void;
    isOpen(): boolean;
    put(key: string, value: string, sync?: boolean): void;
    get(key: string): string | null;
    del(key: string, sync?: boolean): void;
    batch(ops: BatchOp[], sync?: boolean): void;
    scan(options?: ScanOptions): KVEntry[];
    batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    /**
     * Rotate the active encryption key and re-encrypt all stored records with the new key.
     */
    rotateKey(newKeyId: string, newKey: string | Buffer): {
        reencryptedCount: number;
    };
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(start?: string, end?: string): void;
    compactRangeAsync(start?: string, end?: string): Promise<void>;
    getStats(): StorageStats;
    destroy(): void;
}
/**
 * Securely stores encrypted external DB credentials / connection strings inside KitDB.
 */
declare class CredentialStore {
    private readonly getEngine;
    private readonly keyRing;
    private static readonly PREFIX;
    constructor(getEngine: () => StorageEngine, masterKey: string | Buffer | KeyRing);
    set(name: string, secret: string | Record<string, unknown>): void;
    get(name: string): string | null;
    getJson<T = Record<string, unknown>>(name: string): T | null;
    delete(name: string): void;
    list(): string[];
}

type KitPermission = 'read' | 'write' | 'delete' | 'admin' | 'backup' | 'restore' | 'sync' | 'migrate';
interface AccessPrincipal {
    id: string;
    roles: string[];
    permissions?: KitPermission[];
}
/**
 * Lightweight role-based access controller for KitDB administrative and data operations.
 */
declare class AccessController {
    private enabled;
    private currentPrincipal;
    private rolePermissions;
    constructor(options?: {
        enabled?: boolean;
        principal?: AccessPrincipal;
        roles?: Record<string, KitPermission[]>;
    });
    enable(principal?: AccessPrincipal): void;
    disable(): void;
    setPrincipal(principal: AccessPrincipal | null): void;
    getPrincipal(): AccessPrincipal | null;
    defineRole(role: string, permissions: KitPermission[]): void;
    hasPermission(action: KitPermission): boolean;
    assertPermission(action: KitPermission, resource?: string): void;
}
interface AuditEntry {
    seq: number;
    timestamp: string;
    actor: string;
    action: string;
    target?: string;
    status: 'success' | 'failure';
    details?: Record<string, unknown>;
    prevHash: string;
    hash: string;
}
/**
 * Tamper-evident SHA-256 hash-chained Audit Logger stored directly in KitDB.
 */
declare class AuditLogger {
    private readonly getEngine;
    private readonly getActor;
    constructor(getEngine: () => StorageEngine, getActor?: () => string);
    record(action: string, status?: 'success' | 'failure', details?: Record<string, unknown>, target?: string): AuditEntry;
    list(options?: {
        limit?: number;
        reverse?: boolean;
        action?: string;
    }): AuditEntry[];
    /**
     * Verify tamper-evidence of the entire audit hash chain.
     */
    verifyChain(): {
        valid: boolean;
        entriesChecked: number;
        brokenAtSeq?: number;
    };
}
/**
 * Validates external database URLs for TLS requirements (MongoDB / PostgreSQL).
 */
declare function validateExternalTlsUrl(urlStr: string, options?: {
    requireTls?: boolean;
}): {
    protocol: string;
    tlsEnabled: boolean;
    redactedUrl: string;
};

type TransactionLockMode = 'optimistic' | 'pessimistic';
type TransactionState = 'idle' | 'active' | 'committed' | 'aborted' | 'ended';
interface TransactionOptions {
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
interface StorageReadWriteView {
    get(key: string): string | null;
    scan(options?: ScanOptions): KVEntry[];
    batch(ops: BatchOp[]): void;
    readonly txId?: string;
}
/**
 * Simple async mutex + keyed pessimistic lock manager with timeout support.
 */
declare class LockManager {
    private locks;
    private waiters;
    acquire(resource: string, txId: string, timeoutMs?: number): Promise<void>;
    releaseAll(txId: string): void;
    getActiveLocks(): number;
}
interface TransactionStats {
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
declare class TransactionSession implements StorageReadWriteView {
    readonly txId: string;
    private readonly manager;
    private readonly engine;
    private state;
    private options;
    private snapshot;
    private staged;
    private readSet;
    private scanPrefixes;
    private startedAt;
    private timeoutTimer;
    private timedOut;
    constructor(manager: TransactionManager, engine: StorageEngine);
    get status(): TransactionState;
    get inTransaction(): boolean;
    get idempotencyKey(): string | undefined;
    startTransaction(options?: TransactionOptions): Promise<void>;
    private assertActive;
    /**
     * Acquire an explicit pessimistic lock on a key or collection during a transaction.
     */
    lock(resource: string): Promise<void>;
    get(key: string): string | null;
    scan(options?: ScanOptions): KVEntry[];
    batch(ops: BatchOp[]): void;
    commitTransaction(idempotentResult?: unknown): Promise<void>;
    abortTransaction(): Promise<void>;
    private abortInternal;
    private cleanupResources;
    endSession(): Promise<void>;
}
/**
 * Coordinates KitDB transactions, locking, retries, idempotency, and graceful shutdown.
 */
declare class TransactionManager {
    readonly locks: LockManager;
    private readonly getEngine;
    private activeSessions;
    private stats;
    constructor(getEngine: () => StorageEngine);
    registerActive(session: TransactionSession): void;
    unregisterActive(session: TransactionSession): void;
    recordCommit(): void;
    recordAbort(): void;
    recordConflict(): void;
    recordTimeout(): void;
    startSession(): TransactionSession;
    /**
     * Check whether an idempotency key was already committed and return its stored result.
     */
    getIdempotentResult<T = unknown>(idempotencyKey: string): {
        found: boolean;
        result?: T;
    };
    /**
     * Execute an async callback inside an ACID transaction with automatic rollback on error,
     * optional retry on optimistic conflicts, and optional idempotency key deduplication.
     */
    withTransaction<T>(fn: (session: TransactionSession) => Promise<T>, options?: TransactionOptions): Promise<T>;
    abortAllActive(): Promise<void>;
    getStats(): TransactionStats;
}

type ChangeOperation = 'insert' | 'update' | 'delete';
interface ChangeEvent {
    seq: number;
    timestamp: string;
    collection: string;
    docId: string;
    op: ChangeOperation;
    /** Serialized document JSON string (present for insert/update). */
    docJson?: string;
    /** True for delete tombstones so bidirectional sync propagates deletions cleanly. */
    tombstone?: boolean;
    /** Origin node/source identifier to prevent echo loops during bidirectional sync. */
    origin: string;
    txId?: string;
}
/**
 * Durable, monotonic Change Data Capture (CDC) log persisted inside KitDB.
 * Powers incremental backups, filesystem/MongoDB/PostgreSQL sync, and tombstones.
 */
declare class ChangeLog {
    private readonly getEngine;
    readonly originId: string;
    enabled: boolean;
    constructor(getEngine: () => StorageEngine, options?: {
        originId?: string;
        enabled?: boolean;
    });
    getCurrentSeq(view?: StorageReadWriteView): number;
    /**
     * Builds atomic BatchOps to append a change event in the exact same WriteBatch
     * as the document & index mutation.
     */
    buildAppendOps(view: StorageReadWriteView, input: {
        collection: string;
        docId: string;
        op: ChangeOperation;
        docJson?: string;
        origin?: string;
        txId?: string;
    }): {
        seq: number;
        ops: BatchOp[];
        event: ChangeEvent;
    };
    readSince(afterSeq?: number, options?: {
        limit?: number;
        collections?: string[];
        excludeOrigin?: string;
    }): ChangeEvent[];
    pruneBefore(seqExclusive: number): number;
}

type BackupType = 'full' | 'incremental';
type CompressionType = 'none' | 'gzip' | 'brotli';
interface BackupManifest {
    formatVersion: 1;
    backupId: string;
    type: BackupType;
    status: 'completed';
    createdAt: string;
    parentId: string | null;
    baseSeq: number;
    endSeq: number;
    entryCount: number;
    compression: CompressionType;
    encrypted: boolean;
    encryptionMeta?: {
        algorithm: 'aes-256-gcm';
        keyId: string;
        iv: string;
        authTag: string;
    };
    payloadFile: string;
    payloadBytes: number;
    rawBytes: number;
    sha256: string;
    rawSha256: string;
    durationMs: number;
    sourceEngine: string;
}
interface BackupOptions {
    /** Target directory where backup folder will be created (supports local, external drive, UNC/network paths). */
    destination: string;
    /** 'full' (default) or 'incremental' (only changes since last backup in destination). */
    type?: BackupType;
    /** Compression algorithm: true -> 'gzip', 'gzip', 'brotli', or false/'none'. */
    compress?: boolean | CompressionType;
    /** Optional AES-256-GCM encryption configuration or KeyRing. */
    encryption?: EncryptionConfig | KeyRing;
    /** Explicit parent backup ID for incremental backups (defaults to latest completed backup in destination). */
    parentId?: string;
}
interface BackupVerificationResult {
    valid: boolean;
    backupId?: string;
    type?: BackupType;
    entryCount?: number;
    error?: string;
}
interface RetentionPolicy {
    maxBackups?: number;
    maxAgeMs?: number;
    keepFullBackups?: number;
}
interface ScheduleBackupOptions extends BackupOptions {
    intervalMs: number;
    /** Force a full backup every N scheduled runs when type is 'incremental' (default: 7). */
    fullEveryN?: number;
    retention?: RetentionPolicy;
    onBackup?: (manifest: BackupManifest) => void;
    onError?: (err: Error) => void;
}
interface RestoreOptions {
    /** Decryption key/KeyRing if backup is encrypted. */
    encryption?: EncryptionConfig | KeyRing;
    /** Target storage engine for the restored database (default: 'auto'). */
    engine?: EngineKind;
    /** Overwrite destination DB if it already exists (default: false). */
    overwrite?: boolean;
    /** Optional callback to rebuild model indexes after incremental replay. */
    onRestoreComplete?: (targetPath: string) => Promise<void> | void;
}
interface RestoreResult {
    restoredTo: string;
    appliedBackups: string[];
    entriesRestored: number;
    eventsReplayed: number;
    durationMs: number;
}
interface BackupHost {
    getEngine(): StorageEngine;
    getChangeLog(): ChangeLog;
    assertPermission?(action: KitPermission, resource?: string): void;
    getAuditLogger?(): AuditLogger;
    recordBackupMetric?(kind: 'backup' | 'restore', bytes: number, durationMs: number): void;
}
/**
 * Production Backup & Restoration Manager for KitDB.
 * Supports consistent snapshots, full & incremental backups, compression,
 * AES-256-GCM encryption, manifests & SHA-256 verification, retention,
 * scheduling, and crash-safe staging restoration.
 */
declare class BackupManager {
    private readonly host;
    constructor(host: BackupHost);
    /**
     * Create a consistent full or incremental backup at any valid filesystem/network path.
     */
    createBackup(options: BackupOptions): Promise<BackupManifest>;
    /**
     * Remove leftover `.tmp` directories from interrupted backup or restore runs.
     */
    cleanupInterrupted(destinationDir: string): string[];
    /**
     * List all completed backups in a destination directory, sorted oldest -> newest.
     */
    listBackups(destinationDir: string): BackupManifest[];
    /**
     * Verify a backup's manifest, payload checksum, decryption, decompression, and record parsing.
     */
    verifyBackup(backupDirPath: string, options?: {
        encryption?: EncryptionConfig | KeyRing;
    }): BackupVerificationResult;
    /**
     * Apply retention policy while never deleting a full backup still referenced by a retained incremental.
     */
    applyRetention(destinationDir: string, policy: RetentionPolicy): {
        deleted: string[];
        kept: string[];
    };
    /**
     * Schedule recurring automatic backups with optional incremental rotation & retention.
     */
    scheduleBackup(options: ScheduleBackupOptions): {
        stop(): void;
        runNow(): Promise<BackupManifest>;
    };
    /**
     * Restore a full backup (or an incremental backup + its parent chain) into a target DB path.
     * Uses crash-safe staging and atomic swap.
     */
    restoreBackup(backupDirPath: string, targetDbPath: string, options?: RestoreOptions): Promise<RestoreResult>;
}

type ObjectBackupProvider = 'filesystem' | 'gcs' | 's3';
interface ObjectBackupConfig {
    provider: ObjectBackupProvider;
    /** Required when provider === 'filesystem'. */
    path?: string;
    /** Required when provider === 'gcs' or 's3'. */
    bucket?: string;
    /** Optional prefix/folder inside cloud bucket. */
    prefix?: string;
    /** Optional S3 region/endpoint or GCS projectId. */
    region?: string;
    endpoint?: string;
    projectId?: string;
    /** Optional injected cloud destination implementation (for custom SDKs or unit testing). */
    client?: CloudObjectClientLike;
}
interface CloudObjectClientLike {
    putObject(key: string, data: Buffer, metadata?: Record<string, string>): Promise<void>;
    getObject(key: string): Promise<Buffer | null>;
    deleteObject(key: string): Promise<void>;
    headObject?(key: string): Promise<{
        size: number;
        sha256?: string;
    } | null>;
}
interface ObjectBackupDestination {
    readonly provider: ObjectBackupProvider;
    put(relKey: string, data: Buffer, sha256: string): Promise<void>;
    get(relKey: string): Promise<Buffer | null>;
    verify(relKey: string, expectedSha256: string): Promise<boolean>;
    delete(relKey: string): Promise<void>;
}
/**
 * Enforces Section 9 rule: Object backups MUST ONLY use filesystem, GCS, or S3 — NEVER MongoDB or PostgreSQL.
 */
declare function validateObjectBackupConfig(cfg: ObjectBackupConfig): void;
declare class FilesystemObjectBackupDestination implements ObjectBackupDestination {
    readonly provider: "filesystem";
    private readonly rootDir;
    constructor(destPath: string);
    private resolvePath;
    put(relKey: string, data: Buffer, sha256: string): Promise<void>;
    get(relKey: string): Promise<Buffer | null>;
    verify(relKey: string, expectedSha256: string): Promise<boolean>;
    delete(relKey: string): Promise<void>;
}
declare class CloudObjectBackupDestination implements ObjectBackupDestination {
    readonly provider: 'gcs' | 's3';
    private readonly config;
    private client;
    constructor(config: ObjectBackupConfig);
    private fullKey;
    private ensureClient;
    put(relKey: string, data: Buffer, sha256: string): Promise<void>;
    get(relKey: string): Promise<Buffer | null>;
    verify(relKey: string, expectedSha256: string): Promise<boolean>;
    delete(relKey: string): Promise<void>;
}
declare function createObjectBackupDestination(config: ObjectBackupConfig): ObjectBackupDestination;

interface SyncPushItem {
    seq: number;
    timestamp: string;
    collection: string;
    docId: string;
    op: ChangeOperation;
    doc?: Record<string, unknown>;
    tombstone?: boolean;
}
interface RemoteChange {
    collection: string;
    docId: string;
    op: ChangeOperation;
    doc?: Record<string, unknown>;
    updatedAt?: string;
    tombstone?: boolean;
}
interface PushBatchResult {
    succeededSeqs: number[];
    failed: Array<{
        seq: number;
        error: string;
    }>;
}
interface PullBatchResult {
    changes: RemoteChange[];
    nextCursor: string | null;
}
interface SyncAdapter {
    readonly id: string;
    readonly type: 'filesystem' | 'mongodb' | 'postgresql' | 'custom';
    connect?(): Promise<void>;
    disconnect?(): Promise<void>;
    pushFull?(collections: Record<string, Array<Record<string, unknown>>>): Promise<{
        pushed: number;
    }>;
    pushChanges(events: SyncPushItem[]): Promise<PushBatchResult>;
    pullChanges?(sinceCursor: string | null): Promise<PullBatchResult>;
}
interface ConflictContext {
    collection: string;
    docId: string;
    localDoc: Record<string, unknown> | null;
    remoteChange: RemoteChange;
}
type ConflictResolverFn = (ctx: ConflictContext) => 'local' | 'remote' | Record<string, unknown>;
type ConflictPolicy = 'local-wins' | 'remote-wins' | 'latest-timestamp' | ConflictResolverFn;
interface SyncCheckpoint {
    adapterId: string;
    lastPushedSeq: number;
    lastPullCursor: string | null;
    lastSyncedAt: string | null;
    totalPushed: number;
    totalPulled: number;
    lastError?: string;
}
interface RetryQueueItem {
    adapterId: string;
    seq: number;
    item: SyncPushItem;
    attempts: number;
    maxAttempts: number;
    nextRetryAt: number;
    lastError: string;
}
interface SyncPushReport {
    adapterId: string;
    pushed: number;
    retried: number;
    failed: number;
    queuedForRetry: number;
    lastPushedSeq: number;
    durationMs: number;
    errors: Array<{
        seq: number;
        error: string;
    }>;
}
interface SyncPullReport {
    adapterId: string;
    pulled: number;
    applied: number;
    conflicts: number;
    skipped: number;
    nextCursor: string | null;
    durationMs: number;
}
interface BidirectionalSyncReport {
    adapterId: string;
    pull: SyncPullReport;
    push: SyncPushReport;
}

/**
 * Minimal structural interface matching the official `mongodb` Node.js driver.
 * Allows seamless use with `mongodb` (optional peer dependency) OR custom/mock drivers in tests.
 */
interface MongoCollectionLike {
    replaceOne(filter: Record<string, unknown>, replacement: Record<string, unknown>, options?: {
        upsert?: boolean;
    }): Promise<unknown>;
    deleteOne(filter: Record<string, unknown>): Promise<unknown>;
    find(filter: Record<string, unknown>): {
        toArray(): Promise<Array<Record<string, unknown>>>;
    };
}
interface MongoDbLike {
    collection(name: string): MongoCollectionLike;
}
interface MongoClientLike {
    connect(): Promise<unknown>;
    close(): Promise<void>;
    db(dbName?: string): MongoDbLike;
}
interface MongoSyncOptions {
    id?: string;
    /** MongoDB connection URI (mongodb:// or mongodb+srv://). */
    url: string;
    /** Target MongoDB database name (optional if specified in URL). */
    database?: string;
    /** Map KitDB collection names -> MongoDB collection names. */
    collectionMap?: Record<string, string>;
    /** Require TLS on the connection URL (defaults to true in production). */
    requireTls?: boolean;
    /** Additional MongoClient driver options (auth, tlsCAFile, etc.). */
    driverOptions?: Record<string, unknown>;
    /** Collections to pull during bidirectional sync. */
    pullCollections?: string[];
    /** Optional pre-configured MongoClientLike (for pooling or unit testing without network). */
    client?: MongoClientLike;
}
/**
 * MongoDB Synchronization Adapter:
 * - Initial full sync & incremental push (insert, update, delete with _id preservation)
 * - Collection mapping, TLS/auth validation, deletion tombstones, and bidirectional pull
 * - Zero mandatory runtime dependency on `mongodb` in KitDB core (dynamically imported on connect)
 */
declare class MongoSyncAdapter implements SyncAdapter {
    readonly id: string;
    readonly type: "mongodb";
    private readonly options;
    private client;
    private ownsClient;
    constructor(options: MongoSyncOptions);
    private mapCollection;
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    private getDb;
    pushFull(collections: Record<string, Array<Record<string, unknown>>>): Promise<{
        pushed: number;
    }>;
    pushChanges(events: SyncPushItem[]): Promise<PushBatchResult>;
    pullChanges(sinceCursor: string | null): Promise<PullBatchResult>;
}

/**
 * Minimal structural interface matching the `pg` (node-postgres) Pool / Client.
 */
interface PgQueryResult {
    rows: Array<Record<string, unknown>>;
    rowCount?: number | null;
}
interface PgClientLike {
    query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
    release?(): void;
}
interface PgPoolLike {
    connect(): Promise<PgClientLike>;
    query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
    end(): Promise<void>;
}
interface RelationalColumnMapping {
    /** SQL column name (sanitized identifier). */
    column: string;
    /** Document dotted path to extract value from (e.g., 'customer.email' or 'total'). */
    path: string;
    /** PostgreSQL column type (e.g., 'TEXT', 'NUMERIC', 'INTEGER', 'BOOLEAN', 'TIMESTAMPTZ'). */
    sqlType: string;
}
interface PostgresSyncOptions {
    id?: string;
    /** PostgreSQL connection URL (postgres:// or postgresql://). */
    url: string;
    /** Target PostgreSQL schema (default: 'public'). */
    schema?: string;
    /** Map KitDB collection names -> PostgreSQL table names. */
    tableMap?: Record<string, string>;
    /** Optional per-collection relational column extractions alongside JSONB `data`. */
    relationalColumns?: Record<string, RelationalColumnMapping[]>;
    /** Collections to pull during bidirectional sync. */
    pullCollections?: string[];
    /** Require TLS on URL (defaults to true in production). */
    requireTls?: boolean;
    /** Additional pg Pool ssl/driver options. */
    ssl?: boolean | Record<string, unknown>;
    /** Optional injected pg Pool (for shared pooling or unit testing). */
    pool?: PgPoolLike;
}
/**
 * PostgreSQL Synchronization Adapter:
 * - JSONB document storage + optional relational column mapping
 * - Configurable collection-to-table mapping
 * - Transactional BEGIN/COMMIT/ROLLBACK batch upserts and tombstone deletes
 * - Incremental pull via `updated_at` checkpoint cursor
 * - Zero mandatory runtime dependency on `pg` in KitDB core (dynamically imported)
 */
declare class PostgresSyncAdapter implements SyncAdapter {
    readonly id: string;
    readonly type: "postgresql";
    private readonly options;
    private pool;
    private ownsPool;
    private ensuredTables;
    constructor(options: PostgresSyncOptions);
    private tableRef;
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    private ensureTable;
    private buildUpsertSql;
    pushFull(collections: Record<string, Array<Record<string, unknown>>>): Promise<{
        pushed: number;
    }>;
    pushChanges(events: SyncPushItem[]): Promise<PushBatchResult>;
    pullChanges(sinceCursor: string | null): Promise<PullBatchResult>;
}

type DatabaseBackupProvider = 'filesystem' | 'gcs' | 's3' | 'mongodb' | 'postgresql';
interface DatabaseBackupDestinationConfig {
    provider: DatabaseBackupProvider;
    /** Target directory for filesystem backups (auto-defaults to `<dbPath>_backup`). */
    path?: string;
    /** Cloud bucket for gcs/s3 backups. */
    bucket?: string;
    prefix?: string;
    region?: string;
    endpoint?: string;
    projectId?: string;
    /** Connection URI for mongodb/postgresql backup destinations. */
    uri?: string;
    /** Logical database name for MongoDB backup (default: 'kitdb_backups'). */
    database?: string;
    /** Logical schema name for PostgreSQL backup (default: 'kitdb_backups'). */
    schema?: string;
    compress?: boolean | CompressionType;
    encryption?: EncryptionConfig | KeyRing;
    /** Minimum free bytes required on filesystem destination before backing up (default: 10 MB). */
    minFreeDiskBytes?: number;
    /** Optional injected clients for testing or custom pools. */
    cloudClient?: CloudObjectClientLike;
    mongoClient?: MongoClientLike;
    pgPool?: PgPoolLike;
}
interface RootBackupIndex {
    databaseName: string;
    provider: DatabaseBackupProvider;
    latestSnapshotId: string | null;
    latestPath: string | null;
    updatedAt: string;
    snapshots: Array<{
        snapshotId: string;
        backupId: string;
        type: BackupManifest['type'];
        createdAt: string;
        sha256: string;
        entryCount: number;
        verified: boolean;
    }>;
}
/**
 * Derive automatic backup directory path per Section 6.1:
 * e.g., `./Vensale data` -> `./Vensale data_backup`
 */
declare function deriveAutoBackupPath(dbPath: string): string;
declare function checkDiskCapacity(dirPath: string, minFreeBytes: number): {
    ok: boolean;
    freeBytes?: number;
};
/**
 * Coordinates managed KitDB database backups across all 5 supported destinations:
 * - filesystem (`<name>_backup/{manifest.json, latest/, snapshots/YYYY-MM-DD_HHMMSS/}`)
 * - gcs / s3
 * - mongodb (`kitdb_backups`)
 * - postgresql (`kitdb_backups`)
 */
declare class ManagedDatabaseBackupService {
    private readonly manager;
    private readonly dbName;
    private readonly config;
    private readonly localStagingRoot;
    constructor(manager: BackupManager, dbLocation: string, config: DatabaseBackupDestinationConfig);
    getDestinationSummary(): {
        provider: DatabaseBackupProvider;
        target: string;
    };
    /**
     * Execute one managed, verified backup snapshot to the configured destination.
     * Never overwrites `latest/` until the newly created snapshot passes SHA-256 verification.
     */
    runManagedBackup(options?: {
        type?: 'full' | 'incremental';
        encryption?: EncryptionConfig | KeyRing;
    }): Promise<{
        manifest: BackupManifest;
        snapshotDir?: string;
        remoteKey?: string;
    }>;
    private updateRootIndex;
    getLatestLocalSnapshotPath(): string | null;
    private uploadToMongo;
    private uploadToPostgres;
}

interface LocalAuthCredentials {
    username: string;
    password: string;
}
interface PurposeKeySet {
    keyId: string;
    databaseKey: Buffer;
    objectKey: Buffer;
    backupKey: Buffer;
    jwtKey: Buffer;
    fieldKey: Buffer;
    zeroize(): void;
}
/**
 * Application password hashing with automatic unique 16-byte salt and optional external pepper.
 * Uses Node.js native memory-hard scrypt (and constant-time verification).
 */
declare function hashPassword(password: string, options?: {
    pepper?: string;
}): string;
declare function verifyPassword(password: string, encodedHash: string, options?: {
    pepper?: string;
}): boolean;
/**
 * Derive strictly separated 256-bit purpose keys via HKDF-SHA256 from a single random Master DEK.
 * Ensures database, object storage, backups, field encryption, and JWT signing never reuse keys.
 */
declare function derivePurposeKeys(masterDek: Buffer, keyId?: string): PurposeKeySet;
/**
 * Local database authentication vault using envelope encryption.
 * The local DB password unlocks a randomly generated 256-bit Master DEK (and never gets stored in plaintext).
 */
declare class LocalAuthVault {
    private readonly vaultPath;
    constructor(dbPath: string);
    exists(): boolean;
    /**
     * Initialize a brand-new vault or unlock an existing vault with username/password.
     * Returns purpose-separated encryption keys (plus `recoveryKey` on first creation).
     */
    initializeOrUnlock(creds: LocalAuthCredentials): {
        keys: PurposeKeySet;
        created: boolean;
        recoveryKey?: string;
    };
    /**
     * Unlock the local database using the recovery key (e.g., if password was lost).
     */
    unlockWithRecoveryKey(recoveryKey: string): PurposeKeySet;
    /**
     * Re-wrap the Master DEK under a new password without needing to re-encrypt the database.
     */
    changePassword(username: string, currentPassword: string, newPassword: string): void;
}
/**
 * Strict HS256 JWT utility enforcing algorithm validation, expiration, and non-sensitive payloads.
 */
declare class KitJwt {
    private readonly signingKey;
    constructor(signingKey: Buffer | string);
    sign(payload: Record<string, unknown>, options: {
        expiresInSeconds: number;
        subject?: string;
        issuer?: string;
    }): string;
    verify<T extends Record<string, unknown> = Record<string, unknown>>(token: string): T;
}

type MediaCategory = 'image' | 'video' | 'pdf' | 'binary';
interface DetectedFileSignature {
    mimeType: string;
    extension: string;
    category: MediaCategory;
}
interface ImageProcessingConfig {
    /** Target format (default: 'webp'). */
    format?: 'webp' | 'original';
    /** Output quality 1-100 (default: 82). */
    quality?: number;
    /** Minimum acceptable quality when maxSizeBytes is enforced (default: 40). */
    minQuality?: number;
    /** Lossless WebP conversion (default: false). */
    lossless?: boolean;
    /** Optional dimension limits (null/undefined preserves original dimensions). */
    maxWidth?: number;
    maxHeight?: number;
    /** Optional max output size in bytes; fails cleanly rather than degrading below minQuality. */
    maxSizeBytes?: number;
    /** Strip EXIF/GPS/XMP metadata (default: true). */
    stripMetadata?: boolean;
    /** Thumbnail generation (disabled by default per spec). */
    generateThumbnail?: boolean;
    thumbnailWidth?: number;
    /**
     * Optional custom image processor hook (e.g., Rust WebP encoder or custom Sharp wrapper).
     */
    processor?: ImageProcessorFn;
}
interface ProcessedImageResult {
    data: Buffer;
    mimeType: string;
    extension: string;
    strippedMetadata: boolean;
    converted: boolean;
    thumbnail?: {
        data: Buffer;
        mimeType: string;
        extension: string;
    };
}
type ImageProcessorFn = (input: Buffer, detected: DetectedFileSignature, config: Required<Pick<ImageProcessingConfig, 'format' | 'quality' | 'lossless' | 'stripMetadata' | 'generateThumbnail'>> & ImageProcessingConfig) => Promise<ProcessedImageResult>;
/**
 * Inspect magic-byte file headers to validate real file formats (prevents MIME/extension spoofing).
 */
declare function detectFileSignature(buf: Buffer): DetectedFileSignature;
/**
 * Strip sensitive EXIF/APP1/APP13/COM metadata segments from JPEG buffers without external deps.
 */
declare function stripJpegMetadata(buf: Buffer): Buffer;
/**
 * Strip textual & EXIF metadata chunks (tEXt, iTXt, zTXt, eXIf) from PNG buffers.
 */
declare function stripPngMetadata(buf: Buffer): Buffer;
/**
 * Strip EXIF/XMP chunks from RIFF WebP containers.
 */
declare function stripWebpMetadata(buf: Buffer): Buffer;
/**
 * Process an uploaded image according to KitDB image configuration:
 * - Validates magic-byte signature
 * - Uses custom processor or optional `sharp` for WebP conversion (default quality 82, no thumbnails)
 * - Falls back to built-in zero-dependency EXIF/GPS metadata stripping when native image codec is not installed
 * - Enforces maxSizeBytes without silently degrading quality below acceptable threshold
 */
declare function processImageBuffer(input: Buffer, config?: ImageProcessingConfig): Promise<ProcessedImageResult>;

type ObjectSyncState = 'local' | 'pending' | 'available' | 'failed';
interface ObjectReference {
    bucket: string;
    objectId: string;
}
interface ObjectMetadata {
    objectId: string;
    bucket: string;
    originalName?: string;
    mimeType: string;
    originalMimeType: string;
    category: 'image' | 'video' | 'pdf' | 'binary';
    size: number;
    checksum: string;
    encrypted: boolean;
    /** Non-secret envelope metadata (keyId/iv/authTag) — NEVER contains encryption keys. */
    encryptionEnvelope?: {
        algorithm: 'aes-256-gcm';
        keyId: string;
        iv: string;
        authTag: string;
    };
    storageLocation: string;
    createdAt: string;
    version: number;
    syncState: ObjectSyncState;
    lastSyncError?: string;
    thumbnailObjectId?: string;
}
interface UploadObjectOptions {
    objectId?: string;
    originalName?: string;
    /** Override image processing per upload (set false to store original image unmodified). */
    processImage?: boolean;
    /** Override encryption per upload. */
    encrypt?: boolean;
}
interface ObjectStorageConfig {
    provider?: 'local' | 'gcs' | 's3';
    path?: string;
    bucket?: string;
    backup?: ObjectBackupConfig;
    images?: ImageProcessingConfig;
    encryption?: EncryptionConfig | KeyRing;
}
interface ObjectBackupRunReport {
    uploaded: number;
    verified: number;
    failed: number;
    errors: Array<{
        objectId: string;
        error: string;
    }>;
}
interface ReferenceCheckReport {
    ok: boolean;
    checked: number;
    missing: ObjectReference[];
    pendingBackup: ObjectReference[];
    failedBackup: ObjectReference[];
}
/**
 * Bucket abstraction for KitDB Object Storage:
 *   const products = db.storage.bucket('products');
 *   const image = await products.upload('./product.jpg');
 *   const file = await products.get(image.objectId);
 */
declare class ObjectBucket {
    readonly name: string;
    private readonly manager;
    constructor(manager: ObjectStorageManager, name: string);
    upload(input: string | Buffer | Uint8Array, options?: UploadObjectOptions): Promise<ObjectMetadata>;
    get(objectId: string): Promise<{
        metadata: ObjectMetadata;
        data: Buffer;
    } | null>;
    /**
     * Byte-range / streaming reader for videos (MP4/MOV/WebM), PDFs, and large files.
     */
    createReadStream(objectId: string, range?: {
        start?: number;
        end?: number;
    }): {
        stream: Readable;
        metadata: ObjectMetadata;
        start: number;
        end: number;
    };
    head(objectId: string): Promise<ObjectMetadata | null>;
    delete(objectId: string): Promise<boolean>;
    list(): Promise<ObjectMetadata[]>;
    ref(objectId: string): ObjectReference;
}
/**
 * Independent Local-First Object Storage Manager for binary files, images, videos, and PDFs.
 * Supports buckets, magic-byte validation, WebP/EXIF media processing, byte-range streaming,
 * AES-256-GCM object encryption (using a dedicated objectKey), and independent cloud/FS object backups.
 */
declare class ObjectStorageManager {
    readonly provider: 'local' | 'gcs' | 's3';
    readonly rootPath: string;
    private readonly imageConfig;
    private keyRing;
    private backupDest;
    private readonly backupConfig?;
    constructor(config: ObjectStorageConfig);
    setKeyRing(keyRing: KeyRing | null): void;
    hasBackupDestination(): boolean;
    getBackupProvider(): ObjectBackupConfig['provider'] | null;
    bucket(name: string): ObjectBucket;
    private bucketDir;
    private metaPath;
    private dataPath;
    uploadToBucket(bucket: string, input: string | Buffer | Uint8Array, options?: UploadObjectOptions): Promise<ObjectMetadata>;
    headObject(bucket: string, objectId: string): Promise<ObjectMetadata | null>;
    getFromBucket(bucket: string, objectId: string): Promise<{
        metadata: ObjectMetadata;
        data: Buffer;
    } | null>;
    createReadStream(bucket: string, objectId: string, range?: {
        start?: number;
        end?: number;
    }): {
        stream: Readable;
        metadata: ObjectMetadata;
        start: number;
        end: number;
    };
    deleteFromBucket(bucket: string, objectId: string): Promise<boolean>;
    listBucket(bucket: string): Promise<ObjectMetadata[]>;
    listAllObjects(): Promise<ObjectMetadata[]>;
    /**
     * Independent object backup worker pass: uploads pending/failed objects,
     * verifies checksums on the backup destination, and updates object syncState.
     */
    runObjectBackup(): Promise<ObjectBackupRunReport>;
    /**
     * Restore a missing local object from the configured object backup destination.
     */
    restoreObjectFromBackup(bucket: string, objectId: string): Promise<ObjectMetadata | null>;
    /**
     * Coordinate database document object references (`{ bucket, objectId }`) with object storage.
     */
    verifyReferences(refs: ObjectReference[]): Promise<ReferenceCheckReport>;
}

type DatabaseProvider = 'local' | 'mongodb' | 'postgresql';
interface DatabaseSyncConfig {
    provider: 'mongodb' | 'postgresql' | 'filesystem';
    uri?: string;
    path?: string;
    database?: string;
    schema?: string;
    collectionMap?: Record<string, string>;
    tableMap?: Record<string, string>;
    relationalColumns?: Record<string, RelationalColumnMapping[]>;
    /** Configurable sync worker interval in milliseconds (optional; sync can also be triggered manually). */
    interval?: number;
    requireTls?: boolean;
    /** Optional injected drivers for testing / shared connection pooling. */
    mongoClient?: MongoClientLike;
    pgPool?: PgPoolLike;
}
interface DatabaseConnectionConfig {
    provider: DatabaseProvider;
    /** Required when provider === 'local'. */
    path?: string;
    /** Required when provider === 'mongodb' or 'postgresql'. */
    uri?: string;
    /** Database name override (optional for MongoDB). */
    database?: string;
    /** Schema name override (optional for PostgreSQL, default: 'public'). */
    schema?: string;
    /**
     * Local database unlock credentials (for provider === 'local'),
     * or optional remote auth when credentials are not already embedded in `uri`.
     */
    auth?: LocalAuthCredentials;
    /** Optional recovery key to unlock a protected local database if password was lost. */
    recoveryKey?: string;
    /** Optional replication config (applies ONLY to provider === 'local'). */
    sync?: DatabaseSyncConfig;
    /** Optional database backup destination (applies ONLY to provider === 'local'). */
    backup?: DatabaseBackupDestinationConfig;
    /** Write durability policy for local engine ('fast' | 'balanced' | 'durable'). */
    durability?: DurabilityPolicy;
    /** Low-level local storage engine override ('auto' | 'native' | 'file' | 'memory'). */
    engine?: EngineKind;
    /** Prevent silent fallback to JS file engine when native C++ addon is unavailable. */
    allowFallback?: boolean;
    /** Optional explicit encryption config (when not using local `auth` envelope encryption). */
    encryption?: EncryptionConfig | KeyRing;
    /** Optional role-based access control configuration. */
    accessControl?: {
        enabled?: boolean;
        principal?: AccessPrincipal;
        roles?: Record<string, KitPermission[]>;
    };
    /** Require TLS on remote database URIs. */
    requireTls?: boolean;
    /** Enable background health monitor worker (default: true for local provider). */
    healthMonitor?: boolean | {
        intervalMs?: number;
    };
    /** Optional injected remote drivers for testing or custom pools. */
    mongoClient?: MongoClientLike;
    pgPool?: PgPoolLike;
}
interface KitDBConnectConfig {
    database: DatabaseConnectionConfig;
    storage?: ObjectStorageConfig & {
        backup?: ObjectBackupConfig;
    };
}
interface ConfigValidationResult {
    valid: true;
    warnings: string[];
    resolvedUri?: string;
}
/**
 * Injects separate `auth` credentials into a remote DB URI ONLY if the URI does not already contain credentials.
 */
declare function mergeUriWithAuth(uri: string, auth?: LocalAuthCredentials): {
    uri: string;
    uriHadCredentials: boolean;
};
/**
 * Validates `KitDB.connect({ database, storage })` strictly against Section 3.3 and Section 9 rules.
 */
declare function validateConnectionConfig(config: KitDBConnectConfig): ConfigValidationResult;

/**
 * Exact base-10 Decimal128 value for monetary/financial precision (no IEEE-754 float drift).
 * Stores value as an arbitrary-precision BigInt unscaled integer + scale.
 */
declare class Decimal128 {
    private readonly unscaled;
    private readonly scale;
    constructor(value: string | number | bigint | Decimal128);
    static fromString(str: string): Decimal128;
    static fromNumber(num: number): Decimal128;
    static isValid(val: unknown): boolean;
    private static align;
    private static fromUnscaled;
    add(other: Decimal128 | string | number): Decimal128;
    sub(other: Decimal128 | string | number): Decimal128;
    mul(other: Decimal128 | string | number): Decimal128;
    div(other: Decimal128 | string | number, precision?: number): Decimal128;
    cmp(other: Decimal128 | string | number): -1 | 0 | 1;
    equals(other: unknown): boolean;
    toFixed(dp: number): string;
    toString(): string;
    toNumber(): number;
    toJSON(): string;
    valueOf(): number;
}

type FilterQuery<T = Record<string, unknown>> = {
    [K in keyof T]?: T[K] | QueryCondition<T[K]>;
} & {
    $and?: Array<FilterQuery<T>>;
    $or?: Array<FilterQuery<T>>;
    $nor?: Array<FilterQuery<T>>;
    [key: string]: unknown;
};
interface QueryCondition<V = unknown> {
    $eq?: V;
    $ne?: V;
    $gt?: V;
    $gte?: V;
    $lt?: V;
    $lte?: V;
    $in?: V[];
    $nin?: V[];
    $exists?: boolean;
    $regex?: RegExp | string;
    $options?: string;
    $not?: QueryCondition<V> | RegExp;
    $all?: unknown[];
    $size?: number;
    $elemMatch?: Record<string, unknown>;
    $type?: string;
}
type SortSpec = Record<string, 1 | -1 | 'asc' | 'desc' | 'ascending' | 'descending'> | string;
type ProjectionSpec = Record<string, 0 | 1 | boolean> | string;

interface PopulateOption {
    path: string;
    select?: ProjectionSpec;
    model?: string;
}
interface QueryExecutionState {
    filter: FilterQuery;
    sort?: SortSpec;
    limit?: number;
    skip?: number;
    projection?: ProjectionSpec;
    lean: boolean;
    populates: PopulateOption[];
    session?: TransactionSession;
    afterId?: string;
    beforeId?: string;
}
type QueryExecutor<TResult> = (state: QueryExecutionState) => Promise<TResult>;
/**
 * Chainable, awaitable (thenable) Mongoose-style Query builder.
 *
 * Example:
 *   const users = await User.find({ active: true })
 *     .where('age').gte(18)
 *     .sort({ createdAt: -1 })
 *     .skip(10)
 *     .limit(20)
 *     .select('name email')
 *     .populate('organization')
 *     .lean();
 */
declare class KitQuery<TResult = unknown, TDoc = Record<string, unknown>> implements PromiseLike<TResult> {
    private state;
    private readonly executor;
    private activePath?;
    constructor(filter: FilterQuery<TDoc>, executor: QueryExecutor<TResult>, initial?: Partial<QueryExecutionState>);
    where(path: string, val?: unknown): this;
    private addPathOp;
    equals(val: unknown): this;
    ne(val: unknown): this;
    gt(val: unknown): this;
    gte(val: unknown): this;
    lt(val: unknown): this;
    lte(val: unknown): this;
    in(vals: unknown[]): this;
    nin(vals: unknown[]): this;
    regex(pattern: RegExp | string): this;
    exists(flag?: boolean): this;
    sort(spec: SortSpec): this;
    limit(n: number): this;
    skip(n: number): this;
    select(projection: ProjectionSpec): this;
    lean<TLeanResult = TResult>(flag?: boolean): KitQuery<TLeanResult, TDoc>;
    populate(pathOrOption: string | PopulateOption, select?: ProjectionSpec): this;
    session(sess?: TransactionSession): this;
    /** Keyset pagination: return documents whose `_id` is strictly greater than `id`. */
    after(id: string): this;
    /** Keyset pagination: return documents whose `_id` is strictly less than `id`. */
    before(id: string): this;
    /**
     * Async cursor iterator over query results in configurable batches.
     * Usage: `for await (const doc of User.find().cursor(50)) { ... }`
     */
    cursor(batchSize?: number): AsyncGenerator<TResult extends Array<infer U> ? U : NonNullable<TResult>, void, unknown>;
    getFilter(): FilterQuery;
    exec(): Promise<TResult>;
    then<TResult1 = TResult, TResult2 = never>(onfulfilled?: ((value: TResult) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2>;
    catch<TResult2 = never>(onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult | TResult2>;
    finally(onfinally?: (() => void) | null): Promise<TResult>;
}

/**
 * MongoDB/Mongoose-compatible 12-byte (24 hex chars) sortable ObjectId.
 * Layout: 4-byte unix timestamp (big-endian) + 5-byte random + 3-byte counter.
 */
declare class ObjectId {
    private readonly hex;
    constructor(id?: string | ObjectId | Buffer | Uint8Array);
    private static generateHex;
    static isValid(value: unknown): boolean;
    static createFromTime(timeSeconds: number): ObjectId;
    toHexString(): string;
    toString(): string;
    toJSON(): string;
    valueOf(): string;
    getTimestamp(): Date;
    equals(other: unknown): boolean;
}

/**
 * Sentinel classes for Mongoose-compatible Schema.Types.*
 */
declare class MixedType {
    static readonly schemaName = "Mixed";
}
declare class ObjectIdType {
    static readonly schemaName = "ObjectId";
}
declare class Decimal128Type {
    static readonly schemaName = "Decimal128";
}
declare const SchemaTypes: {
    readonly String: StringConstructor;
    readonly Number: NumberConstructor;
    readonly Boolean: BooleanConstructor;
    readonly Date: DateConstructor;
    readonly Buffer: BufferConstructor;
    readonly BigInt: BigIntConstructor;
    readonly Array: ArrayConstructor;
    readonly Object: ObjectConstructor;
    readonly Map: MapConstructor;
    readonly Mixed: typeof MixedType;
    readonly ObjectId: typeof ObjectIdType;
    readonly Decimal128: typeof Decimal128;
};
type SchemaTypeToken = StringConstructor | NumberConstructor | BooleanConstructor | DateConstructor | BigIntConstructor | typeof Buffer | ArrayConstructor | ObjectConstructor | MapConstructor | typeof MixedType | typeof ObjectIdType | typeof ObjectId | typeof Decimal128Type | typeof Decimal128 | 'String' | 'Number' | 'Boolean' | 'Date' | 'BigInt' | 'Buffer' | 'Mixed' | 'ObjectId' | 'Array' | 'Map' | 'Decimal128' | z.ZodTypeAny;
type ValidatorFn<T = unknown> = (value: T) => boolean;
interface ValidatorRule<T = unknown> {
    validator: ValidatorFn<T>;
    message?: string | ((props: {
        value: T;
        path: string;
    }) => string);
}
type FieldValidator<T = unknown> = ValidatorFn<T> | ValidatorRule<T> | Array<ValidatorFn<T> | ValidatorRule<T>>;
interface SchemaFieldOptions {
    type: SchemaTypeToken | [SchemaTypeToken] | [SchemaFieldOptions] | [SchemaDefinition] | SchemaDefinition | {
        __isKitSchema: true;
        toZod(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
    };
    required?: boolean | [boolean, string];
    default?: unknown | (() => unknown);
    unique?: boolean;
    index?: boolean;
    sparse?: boolean;
    min?: number | Date | [number | Date, string];
    max?: number | Date | [number | Date, string];
    minlength?: number | [number, string];
    minLength?: number | [number, string];
    maxlength?: number | [number, string];
    maxLength?: number | [number, string];
    enum?: readonly unknown[] | {
        values: readonly unknown[];
        message?: string;
    };
    match?: RegExp | [RegExp, string];
    trim?: boolean;
    lowercase?: boolean;
    uppercase?: boolean;
    immutable?: boolean;
    select?: boolean;
    encrypt?: boolean;
    ref?: string;
    alias?: string;
    validate?: FieldValidator;
    /**
     * Optional Zod escape hatch: pass a custom Zod schema directly or a function
     * that refines/transforms the auto-generated Zod schema for this field.
     */
    zod?: z.ZodTypeAny | ((generated: z.ZodTypeAny) => z.ZodTypeAny);
}
type SchemaFieldDefinition = SchemaTypeToken | [SchemaTypeToken] | [SchemaFieldOptions] | [SchemaDefinition] | SchemaFieldOptions | SchemaDefinition | {
    __isKitSchema: true;
    toZod(): z.ZodObject<z.ZodRawShape>;
};
interface SchemaDefinition {
    [path: string]: SchemaFieldDefinition;
}
interface TimestampOptions {
    createdAt?: string | boolean;
    updatedAt?: string | boolean;
}
interface SchemaOptions {
    timestamps?: boolean | TimestampOptions;
    strict?: boolean | 'throw';
    collection?: string;
    versionKey?: string | false;
    schemaVersion?: number;
    _id?: boolean;
    id?: boolean;
    toJSON?: {
        virtuals?: boolean;
        getters?: boolean;
    };
    toObject?: {
        virtuals?: boolean;
        getters?: boolean;
    };
}
type HookEvent = 'validate' | 'save' | 'updateOne' | 'deleteOne' | 'find' | 'findOne';
type PreHookFn = (this: unknown, next: (err?: Error) => void) => void | Promise<void>;
type PostHookFn = (this: unknown, docOrResult: unknown, next?: (err?: Error) => void) => void | Promise<void>;
interface IndexDefinition {
    fields: Record<string, 1 | -1>;
    unique?: boolean;
    sparse?: boolean;
    name?: string;
}
/**
 * TypeScript utility to infer a document shape from a Mongoose-like SchemaDefinition.
 * Users can also pass an explicit interface `new Schema<IUser>(...)` just like Mongoose.
 */
type InferFieldToken<T> = T extends StringConstructor | 'String' ? string : T extends NumberConstructor | 'Number' ? number : T extends typeof Decimal128Type | typeof Decimal128 | 'Decimal128' ? Decimal128 : T extends BigIntConstructor | 'BigInt' ? bigint : T extends BooleanConstructor | 'Boolean' ? boolean : T extends DateConstructor | 'Date' ? Date : T extends typeof Buffer | 'Buffer' ? Buffer : T extends typeof ObjectIdType | typeof ObjectId | 'ObjectId' ? string : T extends typeof MixedType | 'Mixed' | ObjectConstructor ? unknown : T extends z.ZodTypeAny ? z.infer<T> : T extends {
    __isKitSchema: true;
    toZod(): infer Z;
} ? Z extends z.ZodTypeAny ? z.infer<Z> : Record<string, unknown> : T extends readonly [infer Item] ? Array<InferFieldDef<Item>> : T extends Record<string, unknown> ? {
    [K in keyof T]: InferFieldDef<T[K]>;
} : unknown;
type InferFieldDef<F> = F extends {
    type: infer T;
} ? F extends {
    required: true;
} | {
    required: [true, string];
} | {
    default: unknown;
} ? InferFieldToken<T> : InferFieldToken<T> | undefined : InferFieldToken<F>;
type InferSchemaType<Def extends SchemaDefinition> = {
    _id: string;
} & {
    [K in keyof Def]: InferFieldDef<Def[K]>;
};

interface CompiledSchemaMetadata {
    zodSchema: z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
    uniquePaths: string[];
    indexedPaths: string[];
    immutablePaths: string[];
    hiddenPaths: string[];
    encryptedPaths: string[];
    refMap: Record<string, {
        ref: string;
        isArray: boolean;
    }>;
    aliases: Record<string, string>;
    datePaths: Set<string>;
    bufferPaths: Set<string>;
    paths: Record<string, SchemaFieldOptions>;
    timestamps: {
        createdAt: string | null;
        updatedAt: string | null;
    };
    versionKey: string | false;
    hasId: boolean;
}

declare class VirtualType {
    readonly name: string;
    getters: Array<(this: Record<string, unknown>, value: unknown) => unknown>;
    setters: Array<(this: Record<string, unknown>, value: unknown) => void>;
    constructor(name: string);
    get(fn: (this: Record<string, unknown>, value: unknown) => unknown): this;
    set(fn: (this: Record<string, unknown>, value: unknown) => void): this;
    applyGetters(doc: Record<string, unknown>): unknown;
    applySetters(doc: Record<string, unknown>, value: unknown): void;
}
/**
 * Mongoose-like Schema class powered by Zod under the hood.
 *
 * Works identically in JavaScript and TypeScript:
 * ```ts
 * const userSchema = new Schema({
 *   name: { type: String, required: true, trim: true },
 *   email: { type: String, required: true, unique: true, lowercase: true },
 *   age: { type: Number, min: 0, max: 150, default: 18 },
 * }, { timestamps: true });
 * ```
 */
declare class Schema<TDoc extends Record<string, unknown> = Record<string, unknown>, TMethods extends Record<string, (...args: never[]) => unknown> = Record<string, (...args: unknown[]) => unknown>, TStatics extends Record<string, (...args: never[]) => unknown> = Record<string, (...args: unknown[]) => unknown>> {
    static readonly Types: {
        readonly String: StringConstructor;
        readonly Number: NumberConstructor;
        readonly Boolean: BooleanConstructor;
        readonly Date: DateConstructor;
        readonly Buffer: BufferConstructor;
        readonly BigInt: BigIntConstructor;
        readonly Array: ArrayConstructor;
        readonly Object: ObjectConstructor;
        readonly Map: MapConstructor;
        readonly Mixed: typeof MixedType;
        readonly ObjectId: typeof ObjectIdType;
        readonly Decimal128: typeof Decimal128;
    };
    readonly __isKitSchema: true;
    definition: SchemaDefinition;
    readonly options: SchemaOptions;
    methods: Record<string, (...args: unknown[]) => unknown>;
    statics: Record<string, (...args: unknown[]) => unknown>;
    virtuals: Record<string, VirtualType>;
    indexes: IndexDefinition[];
    private preHooks;
    private postHooks;
    private compiled;
    readonly _docType: TDoc;
    readonly _methodsType: TMethods;
    readonly _staticsType: TStatics;
    constructor(definition?: SchemaDefinition, options?: SchemaOptions);
    /**
     * Returns the compiled underlying Zod object schema.
     */
    toZod(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
    /**
     * Alias getter for the compiled Zod object schema.
     */
    get zodSchema(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
    get paths(): Record<string, SchemaFieldOptions>;
    getMetadata(): CompiledSchemaMetadata;
    private recompile;
    /**
     * Add additional fields to the schema and recompile the Zod validator.
     */
    add(fields: SchemaDefinition): this;
    /**
     * Inspect a single field path configuration.
     */
    path(name: string): SchemaFieldOptions | undefined;
    /**
     * Define a single or compound index (supports `{ unique: true }`).
     */
    index(fields: Record<string, 1 | -1>, options?: {
        unique?: boolean;
        sparse?: boolean;
        name?: string;
    }): this;
    /**
     * Define a Mongoose-style virtual property.
     */
    virtual(name: string): VirtualType;
    /**
     * Register an instance method on documents of this schema.
     */
    method(name: string, fn: (...args: unknown[]) => unknown): this;
    /**
     * Register a static method on models using this schema.
     */
    static(name: string, fn: (...args: unknown[]) => unknown): this;
    /**
     * Register a Mongoose-style `pre` middleware hook.
     */
    pre(event: HookEvent, fn: PreHookFn): this;
    /**
     * Register a Mongoose-style `post` middleware hook.
     */
    post(event: HookEvent, fn: PostHookFn): this;
    /**
     * Apply a Mongoose-style schema plugin function.
     */
    plugin<TOpts = unknown>(fn: (schema: Schema<TDoc, TMethods, TStatics>, options?: TOpts) => void, options?: TOpts): this;
    /**
     * Run pre hooks for an event (supports both async functions and `next()` callbacks).
     */
    runPreHooks(event: HookEvent, context: unknown): Promise<void>;
    /**
     * Run post hooks for an event.
     */
    runPostHooks(event: HookEvent, context: unknown, docOrResult: unknown): Promise<void>;
    /**
     * Synchronously validate & coerce a plain object using the underlying Zod schema.
     */
    validateSync(data: Record<string, unknown>, modelName?: string): Record<string, unknown>;
    /**
     * Async validation wrapper (compatible with Mongoose `validate()`).
     */
    validate(data: Record<string, unknown>, modelName?: string): Promise<Record<string, unknown>>;
}

interface SaveOptions {
    session?: TransactionSession;
}
interface DocumentModelAdapter {
    readonly modelName: string;
    readonly schema: Schema;
    saveDocument(doc: KitDocument, options?: SaveOptions): Promise<KitDocument>;
    deleteDocument(doc: KitDocument, options?: SaveOptions): Promise<{
        deletedCount: number;
    }>;
    populateDocument(doc: Record<string, unknown>, populates: PopulateOption[], session?: TransactionSession): Promise<Record<string, unknown>>;
}
interface ToObjectOptions {
    virtuals?: boolean;
    getters?: boolean;
}
/**
 * Mongoose-like Document instance returned by `new Model(data)` and query methods.
 */
declare class KitDocument<TDoc extends Record<string, unknown> = Record<string, unknown>> {
    readonly $__adapter: DocumentModelAdapter;
    readonly $__schema: Schema;
    $__data: Record<string, unknown>;
    $__original: Record<string, unknown> | null;
    $__modified: Set<string>;
    $__isNew: boolean;
    $locals: Record<string, unknown>;
    [key: string]: unknown;
    constructor(adapter: DocumentModelAdapter, data?: Record<string, unknown>, isNew?: boolean);
    get isNew(): boolean;
    set isNew(val: boolean);
    get(path: string): unknown;
    set(path: string, value: unknown): this;
    markModified(path: string): void;
    isModified(path?: string): boolean;
    modifiedPaths(): string[];
    /**
     * Synchronously validate this document against the compiled Zod schema.
     */
    validateSync(): void;
    /**
     * Run pre/post validate hooks + Zod schema validation.
     */
    validate(): Promise<void>;
    /**
     * Persist this document to KitDB (validates via Zod, runs hooks, enforces unique indexes).
     */
    save(options?: SaveOptions): Promise<this & TDoc>;
    /**
     * Remove this document from KitDB (runs pre/post deleteOne hooks, cleans up indexes).
     */
    deleteOne(options?: SaveOptions): Promise<{
        deletedCount: number;
    }>;
    /**
     * Populate referenced Model documents in-place.
     */
    populate(pathOrOption: string | PopulateOption, select?: ProjectionSpec): Promise<this>;
    toObject(options?: ToObjectOptions): TDoc;
    toJSON(options?: ToObjectOptions): TDoc;
}
type HydratedDocument<TDoc extends Record<string, unknown> = Record<string, unknown>, TMethods extends Record<string, unknown> = Record<string, unknown>> = KitDocument<TDoc> & TDoc & TMethods;

interface FieldValidationError {
    message: string;
    path: string;
    kind: string;
    value?: unknown;
}
declare class KitDBError extends Error {
    readonly code: string | number;
    constructor(message: string, code?: string | number);
}
declare class KitValidationError extends KitDBError {
    readonly errors: Record<string, FieldValidationError>;
    readonly zodError?: ZodError;
    constructor(message: string, errors?: Record<string, FieldValidationError>, zodError?: ZodError);
    static fromZodError(zodError: ZodError, modelName?: string, inputData?: unknown): KitValidationError;
}
declare class KitDuplicateKeyError extends KitDBError {
    readonly keyPattern: Record<string, number>;
    readonly keyValue: Record<string, unknown>;
    constructor(collection: string, fields: string[], values: Record<string, unknown>);
}
declare class KitDocumentNotFoundError extends KitDBError {
    constructor(message?: string);
}
declare class KitCastError extends KitDBError {
    readonly path: string;
    readonly value: unknown;
    readonly kind: string;
    constructor(kind: string, value: unknown, path: string, message?: string);
}
declare class KitTransactionError extends KitDBError {
    constructor(message: string, code?: string);
}
declare class KitTransactionConflictError extends KitTransactionError {
    readonly conflictingKey?: string;
    constructor(message?: string, conflictingKey?: string);
}
declare class KitTransactionTimeoutError extends KitTransactionError {
    constructor(txId: string, timeoutMs: number);
}
declare class KitAccessDeniedError extends KitDBError {
    constructor(action: string, resource?: string);
}
declare class KitBackupError extends KitDBError {
    constructor(message: string, code?: string);
}
declare class KitSyncError extends KitDBError {
    constructor(message: string, code?: string);
}

interface UpdateOperators {
    $set?: Record<string, unknown>;
    $unset?: Record<string, unknown>;
    $inc?: Record<string, number>;
    $mul?: Record<string, number>;
    $min?: Record<string, unknown>;
    $max?: Record<string, unknown>;
    $rename?: Record<string, string>;
    $push?: Record<string, unknown>;
    $pull?: Record<string, unknown>;
    $addToSet?: Record<string, unknown>;
    $pop?: Record<string, 1 | -1>;
    $setOnInsert?: Record<string, unknown>;
    [key: string]: unknown;
}
type UpdateQuery<T = Record<string, unknown>> = Partial<T> | UpdateOperators;

interface ModelHost {
    getEngine(): StorageEngine;
    getModel(name: string): KitModel | undefined;
    getChangeLog?(): ChangeLog;
    getFieldKeyRing?(): KeyRing | null;
    assertPermission?(action: KitPermission, resource?: string): void;
    recordMetric?(op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error', durationMs?: number, details?: string): void;
}
interface SessionOption {
    session?: TransactionSession;
}
interface UpdateOptions extends SessionOption {
    upsert?: boolean;
    runValidators?: boolean;
}
interface FindAndModifyOptions extends UpdateOptions {
    new?: boolean;
    returnDocument?: 'before' | 'after';
    projection?: ProjectionSpec;
    sort?: SortSpec;
    lean?: boolean;
}
interface UpdateResult {
    acknowledged: boolean;
    matchedCount: number;
    modifiedCount: number;
    upsertedCount: number;
    upsertedId: string | null;
}
interface DeleteResult {
    acknowledged: boolean;
    deletedCount: number;
}
interface QueryOptions extends SessionOption {
    sort?: SortSpec;
    limit?: number;
    skip?: number;
    lean?: boolean;
    populate?: string | PopulateOption | PopulateOption[];
    afterId?: string;
    beforeId?: string;
}
interface IndexVerificationReport {
    ok: boolean;
    collection: string;
    documentsChecked: number;
    missingEntries: number;
    orphanedEntries: number;
    details: string[];
}
interface IndexStatsReport {
    collection: string;
    uniqueIndexes: string[];
    secondaryIndexes: string[];
    compoundIndexes: Array<{
        fields: string[];
        unique: boolean;
    }>;
    totalIndexEntries: number;
    indexHits: number;
    collectionScans: number;
}
interface KitModel<TDoc extends Record<string, unknown> = Record<string, unknown>, TMethods extends Record<string, unknown> = Record<string, unknown>, TStatics extends Record<string, unknown> = Record<string, unknown>> {
    new (data?: Partial<TDoc> & Record<string, unknown>): HydratedDocument<TDoc, TMethods>;
    readonly modelName: string;
    readonly collectionName: string;
    readonly schema: Schema<TDoc>;
    readonly zodSchema: z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
    create(doc: Partial<TDoc> & Record<string, unknown>, options?: SessionOption): Promise<HydratedDocument<TDoc, TMethods>>;
    create(docs: Array<Partial<TDoc> & Record<string, unknown>>, options?: SessionOption): Promise<Array<HydratedDocument<TDoc, TMethods>>>;
    insertMany(docs: Array<Partial<TDoc> & Record<string, unknown>>, options?: SessionOption): Promise<Array<HydratedDocument<TDoc, TMethods>>>;
    find(filter?: FilterQuery<TDoc>, projection?: ProjectionSpec, options?: QueryOptions): KitQuery<Array<HydratedDocument<TDoc, TMethods>>, TDoc>;
    findOne(filter?: FilterQuery<TDoc>, projection?: ProjectionSpec, options?: QueryOptions): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc>;
    findById(id: string | ObjectId, projection?: ProjectionSpec, options?: QueryOptions): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc>;
    updateOne(filter: FilterQuery<TDoc>, update: UpdateQuery<TDoc>, options?: UpdateOptions): Promise<UpdateResult>;
    updateMany(filter: FilterQuery<TDoc>, update: UpdateQuery<TDoc>, options?: UpdateOptions): Promise<UpdateResult>;
    replaceOne(filter: FilterQuery<TDoc>, replacement: Partial<TDoc> & Record<string, unknown>, options?: UpdateOptions): Promise<UpdateResult>;
    findOneAndUpdate(filter: FilterQuery<TDoc>, update: UpdateQuery<TDoc>, options?: FindAndModifyOptions): Promise<HydratedDocument<TDoc, TMethods> | null>;
    findByIdAndUpdate(id: string | ObjectId, update: UpdateQuery<TDoc>, options?: FindAndModifyOptions): Promise<HydratedDocument<TDoc, TMethods> | null>;
    deleteOne(filter: FilterQuery<TDoc>, options?: SessionOption): Promise<DeleteResult>;
    deleteMany(filter?: FilterQuery<TDoc>, options?: SessionOption): Promise<DeleteResult>;
    findOneAndDelete(filter: FilterQuery<TDoc>, options?: {
        sort?: SortSpec;
        projection?: ProjectionSpec;
        session?: TransactionSession;
    }): Promise<HydratedDocument<TDoc, TMethods> | null>;
    findByIdAndDelete(id: string | ObjectId, options?: {
        projection?: ProjectionSpec;
        session?: TransactionSession;
    }): Promise<HydratedDocument<TDoc, TMethods> | null>;
    countDocuments(filter?: FilterQuery<TDoc>, options?: SessionOption): Promise<number>;
    estimatedDocumentCount(): Promise<number>;
    exists(filter: FilterQuery<TDoc>, options?: SessionOption): Promise<{
        _id: string;
    } | null>;
    distinct<TVal = unknown>(field: string, filter?: FilterQuery<TDoc>, options?: SessionOption): Promise<TVal[]>;
    validate(doc: Record<string, unknown>): Promise<TDoc>;
    rebuildIndexes(): Promise<{
        documentsIndexed: number;
        indexEntries: number;
    }>;
    verifyIndexes(): Promise<IndexVerificationReport>;
    indexStats(): IndexStatsReport;
    applyRemoteDocument(doc: Record<string, unknown>, origin: string): Promise<void>;
    applyRemoteDelete(docId: string, origin: string): Promise<void>;
    drop(): Promise<void>;
    [staticName: string]: unknown;
}
/**
 * Lossless JSON serializer preserving Date, Decimal128, BigInt, Buffer, and ObjectId.
 */
declare function serializeDoc(doc: Record<string, unknown>): string;
declare function deserializeDoc(raw: string, datePaths?: Set<string>, bufferPaths?: Set<string>): Record<string, unknown>;

interface SchemaMigration {
    model: string;
    fromVersion: number;
    toVersion: number;
    description?: string;
    up: (doc: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
    down?: (doc: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
}
interface MigrationReport {
    model: string;
    fromVersion: number;
    toVersion: number;
    migratedDocuments: number;
    appliedSteps: number;
}
declare class MigrationManager {
    private readonly getEngine;
    private readonly getModel;
    private readonly txManager;
    private migrations;
    constructor(getEngine: () => StorageEngine, getModel: (name: string) => KitModel | undefined, txManager: TransactionManager);
    register(migration: SchemaMigration): this;
    getStoredVersion(modelName: string): number;
    setStoredVersion(modelName: string, version: number): void;
    /**
     * Run all registered forward migrations for a model up to targetVersion (defaults to schema.options.schemaVersion).
     */
    migrate(modelName: string, targetVersion?: number): Promise<MigrationReport>;
    /**
     * Rollback a model's schema version using registered `down` migrations.
     */
    rollback(modelName: string, targetVersion: number): Promise<MigrationReport>;
}

interface LatencySummary {
    count: number;
    avgMs: number;
    minMs: number;
    p95Ms: number;
    maxMs: number;
}
interface FailedOpRecord {
    timestamp: string;
    operation: string;
    error: string;
}
interface MetricsSnapshot {
    uptimeMs: number;
    reads: LatencySummary;
    writes: LatencySummary;
    deletes: LatencySummary;
    indexHits: number;
    collectionScans: number;
    indexHitRatio: number;
    backups: {
        count: number;
        totalBytes: number;
        avgThroughputMBps: number;
    };
    restores: {
        count: number;
        totalBytes: number;
        avgThroughputMBps: number;
    };
    sync: {
        runs: number;
        totalEvents: number;
        failedEvents: number;
        avgEventsPerSec: number;
    };
    errors: {
        total: number;
        recent: FailedOpRecord[];
    };
    process: {
        rssBytes: number;
        heapUsedBytes: number;
        heapTotalBytes: number;
        cpuUserMicros: number;
        cpuSystemMicros: number;
    };
}
interface HealthCheckReport {
    status: 'healthy' | 'degraded' | 'unhealthy';
    timestamp: string;
    engine: string;
    storage: StorageStats;
    integrity?: IntegrityReport;
    transactions: TransactionStats;
    metrics: MetricsSnapshot;
    checks: Record<string, {
        ok: boolean;
        detail?: string;
    }>;
}
/**
 * Runtime diagnostics, latency tracking, resource monitoring, and failure auditing for KitDB.
 */
declare class MetricsCollector {
    private readonly startedAt;
    private readSamples;
    private writeSamples;
    private deleteSamples;
    private readCount;
    private writeCount;
    private deleteCount;
    private indexHits;
    private collectionScans;
    private backupStats;
    private restoreStats;
    private syncStats;
    private totalErrors;
    private recentErrors;
    recordOp(op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error', durationMs?: number, errorDetail?: string): void;
    recordError(operation: string, err: unknown): void;
    recordBackup(kind: 'backup' | 'restore', bytes: number, durationMs: number): void;
    recordSync(events: number, durationMs: number, failed: number): void;
    snapshot(): MetricsSnapshot;
    reset(): void;
}
interface BenchmarkOptions {
    records?: number;
    batchSize?: number;
    concurrentWorkers?: number;
}
interface BenchmarkReport {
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

/**
 * Direct Remote Provider Bridge:
 * Allows `KitDB.connect({ database: { provider: 'mongodb' | 'postgresql', uri } })`
 * to expose the exact same Zod-validated Mongoose-style ODM (`db.model(...)`)
 * while reading/writing directly to remote MongoDB collections or PostgreSQL JSONB tables.
 */
declare class RemoteProviderEngine implements StorageEngine {
    readonly engineName: "memory";
    readonly location: string;
    readonly durability: DurabilityPolicy;
    readonly remoteProvider: 'mongodb' | 'postgresql';
    private opened;
    private cache;
    private mongoClient?;
    private mongoDbName?;
    private pgPool?;
    private pgSchema;
    private ownsDriver;
    private ensuredPgTables;
    constructor(options: {
        provider: 'mongodb' | 'postgresql';
        uri: string;
        database?: string;
        schema?: string;
        mongoClient?: MongoClientLike;
        pgPool?: PgPoolLike;
    });
    connectRemote(): Promise<void>;
    disconnectRemote(): Promise<void>;
    private parseDocKey;
    private mirrorOpAsync;
    /**
     * Flush/hydrate a collection from the remote MongoDB or PostgreSQL database.
     */
    hydrateCollection(collectionName: string): Promise<number>;
    open(): void;
    close(): void;
    isOpen(): boolean;
    put(key: string, value: string): void;
    get(key: string): string | null;
    del(key: string): void;
    batch(ops: BatchOp[]): void;
    scan(options?: ScanOptions): KVEntry[];
    batchAsync(ops: BatchOp[]): Promise<void>;
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(): void;
    compactRangeAsync(): Promise<void>;
    getStats(): StorageStats;
    destroy(): void;
}

interface RecoveryReport {
    recovered: boolean;
    stageUsed: 'wal-recovery' | 'repair' | 'snapshot-restore' | 'failed';
    preservedDamagedPath?: string;
    restoredFromBackup?: string;
    details: string[];
}
interface RecoveryOptions {
    /**
     * Explicit opt-in required for Stage 3 (restoring from backup snapshot).
     * Health checks MUST leave this false so transient failures never trigger destructive restores!
     */
    allowSnapshotRestore?: boolean;
    /** Verified backup directory path to restore from if Stage 1 & 2 cannot repair the DB. */
    backupPath?: string;
    encryption?: EncryptionConfig | KeyRing;
    engine?: EngineKind;
}
interface RecoveryHost {
    getEngine(): StorageEngine;
    getLocation(): string;
    getModels(): KitModel[];
    getBackupManager(): BackupManager;
    getAuditLogger(): AuditLogger;
    reopen(): Promise<void>;
    close(): Promise<void>;
}
/**
 * Staged Crash Recovery Manager implementing Section 7:
 * 1. WAL Crash Recovery (reopen & replay WAL without data loss)
 * 2. Engine Repair + Index Rebuild
 * 3. Snapshot Restoration (ONLY if Stages 1 & 2 fail and explicitly permitted — always preserving damaged DB first)
 */
declare class RecoveryManager {
    private readonly host;
    constructor(host: RecoveryHost);
    recover(options?: RecoveryOptions): Promise<RecoveryReport>;
}

interface SyncHost {
    getEngine(): StorageEngine;
    getChangeLog(): ChangeLog;
    getModelByCollection(collection: string): KitModel | undefined;
    listCollections(): string[];
    assertPermission?(action: KitPermission, resource?: string): void;
    getAuditLogger?(): AuditLogger;
    recordSyncMetric?(events: number, durationMs: number, failed: number): void;
}
interface SyncPushOptions {
    batchSize?: number;
    collections?: string[];
    maxRetries?: number;
    baseBackoffMs?: number;
    ignoreBackoff?: boolean;
}
interface SyncPullOptions {
    conflictPolicy?: ConflictPolicy;
    collections?: string[];
}
/**
 * Adapter-based External Database Synchronization Manager for KitDB.
 * Manages durable checkpoints, exponential-backoff retry queues, idempotent pushes,
 * initial full sync, and bidirectional conflict resolution with deletion tombstones.
 */
declare class SyncManager {
    private readonly host;
    private adapters;
    constructor(host: SyncHost);
    registerAdapter(adapter: SyncAdapter): this;
    unregisterAdapter(adapterId: string): boolean;
    getAdapter(adapterId: string): SyncAdapter;
    listAdapters(): Array<{
        id: string;
        type: SyncAdapter['type'];
    }>;
    getCheckpoint(adapterId: string): SyncCheckpoint;
    private saveCheckpoint;
    resetCheckpoint(adapterId: string): void;
    getRetryQueue(adapterId: string): RetryQueueItem[];
    /**
     * Perform an initial full synchronization of all collections (or specified collections)
     * and advance the adapter checkpoint to the current ChangeLog sequence.
     */
    initialFullSync(adapterId: string, options?: {
        collections?: string[];
    }): Promise<{
        pushed: number;
        checkpointSeq: number;
        durationMs: number;
    }>;
    /**
     * Push incremental ChangeLog events (and retry previously failed items) to an adapter.
     */
    push(adapterId: string, options?: SyncPushOptions): Promise<SyncPushReport>;
    /**
     * Pull remote changes from an adapter with conflict detection, resolution policy,
     * and deletion tombstone propagation.
     */
    pull(adapterId: string, options?: SyncPullOptions): Promise<SyncPullReport>;
    private resolveConflict;
    syncBidirectional(adapterId: string, options?: SyncPushOptions & SyncPullOptions): Promise<BidirectionalSyncReport>;
}

type WorkerName = 'wal-recovery' | 'db-sync' | 'db-backup' | 'object-storage' | 'object-backup' | 'health-monitor' | string;
interface WorkerDefinition {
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
interface WorkerStatus {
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
/**
 * Dedicated Background Worker Manager for KitDB.
 * Coordinates independent lifecycles, non-overlapping concurrency, retries,
 * diagnostics, and graceful shutdown without blocking primary DB operations.
 */
declare class BackgroundWorkerManager {
    private workers;
    register(def: WorkerDefinition): this;
    start(name: WorkerName): void;
    startAll(): void;
    runNow(name: WorkerName): Promise<void>;
    private executeOnce;
    stop(name: WorkerName): void;
    stopAll(graceTimeoutMs?: number): Promise<void>;
    getStatus(name: WorkerName): WorkerStatus | null;
    getAllStatuses(): WorkerStatus[];
}

interface KitDBOptions extends StorageEngineOptions {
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
/**
 * KitDB — Embedded & Multi-Provider Document Database + Independent Object Storage.
 *
 * Supports both:
 *   const db = await KitDB.connect({ database: { provider: 'local', path: '...' }, storage: { ... } });
 * and direct instantiation:
 *   const db = new KitDB('./my-data'); await db.open();
 */
declare class KitDB implements ModelHost {
    readonly provider: DatabaseProvider;
    readonly configWarnings: string[];
    /** Generated once when a new local auth vault is first initialized (save securely!). */
    readonly recoveryKey?: string;
    private readonly rawEngine;
    private readonly remoteEngine;
    private readonly engine;
    private readonly encryptedEngine;
    private readonly models;
    private readonly vault;
    private purposeKeys;
    private fieldKeyRing;
    private locked;
    readonly transactions: TransactionManager;
    readonly changeLog: ChangeLog;
    readonly backups: BackupManager;
    readonly managedBackup: ManagedDatabaseBackupService | null;
    readonly sync: SyncManager;
    readonly migrations: MigrationManager;
    readonly accessControl: AccessController;
    readonly audit: AuditLogger;
    readonly metrics: MetricsCollector;
    readonly storage: ObjectStorageManager;
    readonly workers: BackgroundWorkerManager;
    readonly recovery: RecoveryManager;
    jwt: KitJwt | null;
    constructor(location?: string, options?: KitDBOptions);
    /**
     * Primary consolidated connection entry point (Section 2):
     *   const db = await KitDB.connect({ database: { ... }, storage: { ... } });
     */
    static connect(config: KitDBConnectConfig): Promise<KitDB>;
    get location(): string;
    get engineName(): 'native-kitdb' | 'file' | 'memory';
    get durability(): DurabilityPolicy;
    get isOpen(): boolean;
    get isLocked(): boolean;
    get isEncrypted(): boolean;
    static isNativeAvailable(): boolean;
    static nativeVersion(): string | null;
    open(): Promise<this>;
    /**
     * Lock a local authenticated database and zeroize encryption keys from memory.
     */
    lock(): Promise<void>;
    /**
     * Unlock a locked local database with username/password or recoveryKey.
     */
    unlock(creds: LocalAuthCredentials | {
        recoveryKey: string;
    }): Promise<this>;
    /**
     * Graceful shutdown: stops background workers, aborts active transactions,
     * zeroizes keys in memory, and closes the storage engine.
     */
    close(): Promise<void>;
    getEngine(): StorageEngine;
    getChangeLog(): ChangeLog;
    getFieldKeyRing(): KeyRing | null;
    assertPermission(action: KitPermission, resource?: string): void;
    recordMetric(op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error', durationMs?: number, details?: string): void;
    createCredentialStore(masterKey: string | Buffer | KeyRing): CredentialStore;
    rotateEncryptionKey(newKeyId: string, newKey: string | Buffer): {
        reencryptedCount: number;
    };
    /**
     * Verify all `{ bucket, objectId }` references stored across all database documents
     * exist in Object Storage and report any missing or failed-backup objects.
     */
    verifyObjectReferences(): Promise<ReferenceCheckReport>;
    startSession(): TransactionSession;
    withTransaction<T>(fn: (session: TransactionSession) => Promise<T>, options?: TransactionOptions): Promise<T>;
    model<TDoc extends Record<string, unknown> = Record<string, unknown>, TMethods extends Record<string, unknown> = Record<string, unknown>, TStatics extends Record<string, unknown> = Record<string, unknown>>(name: string, schema?: Schema<TDoc> | SchemaDefinition, options?: SchemaOptions): KitModel<TDoc, TMethods, TStatics>;
    getModel<TDoc extends Record<string, unknown> = Record<string, unknown>>(name: string): KitModel<TDoc> | undefined;
    getModelByCollection(collectionName: string): KitModel | undefined;
    listCollections(): string[];
    modelNames(): string[];
    deleteModel(name: string): boolean;
    put(key: string, value: string, sync?: boolean): void;
    get(key: string): string | null;
    del(key: string, sync?: boolean): void;
    batch(ops: BatchOp[], sync?: boolean): void;
    batchAsync(ops: BatchOp[], sync?: boolean): Promise<void>;
    scan(options?: ScanOptions): KVEntry[];
    scanAsync(options?: ScanOptions): Promise<KVEntry[]>;
    createSnapshot(): StorageSnapshot;
    verifyIntegrity(): IntegrityReport;
    repair(): void;
    compactRange(start?: string, end?: string): void;
    compactRangeAsync(start?: string, end?: string): Promise<void>;
    stats(): StorageStats;
    workerStatuses(): WorkerStatus[];
    healthCheck(options?: {
        verifyIntegrity?: boolean;
    }): HealthCheckReport;
    benchmark(options?: BenchmarkOptions): Promise<BenchmarkReport>;
    dropDatabase(): Promise<void>;
    destroy(): Promise<void>;
}

interface FilesystemSyncOptions {
    id?: string;
    /** Target directory path (local, external USB drive, or network share). */
    destination: string;
}
/**
 * Filesystem Sync Adapter:
 * Supports full exports, incremental JSONL change exports, SHA-256 verification,
 * and bidirectional pull/restore from any local, external, or network filesystem path.
 */
declare class FilesystemSyncAdapter implements SyncAdapter {
    readonly id: string;
    readonly type: "filesystem";
    readonly destination: string;
    private readonly manifestPath;
    constructor(options: FilesystemSyncOptions);
    private ensureDirs;
    private loadManifest;
    private saveManifest;
    pushFull(collections: Record<string, Array<Record<string, unknown>>>): Promise<{
        pushed: number;
    }>;
    pushChanges(events: SyncPushItem[]): Promise<PushBatchResult>;
    /**
     * Pull changes written to the filesystem sync folder (for bidirectional sync / restore).
     */
    pullChanges(sinceCursor: string | null): Promise<PullBatchResult>;
    /**
     * Verify SHA-256 checksums of all full and incremental sync files in the destination folder.
     */
    verifySyncFiles(): {
        valid: boolean;
        filesChecked: number;
        errors: string[];
    };
}

/**
 * Connect default KitDB singleton using either:
 * - Consolidated config object: `await kitdb.connect({ database: { ... }, storage: { ... } })`
 * - Legacy shorthand path:      `await kitdb.connect('./my-db', options)`
 */
declare function connect(configOrLocation?: string | KitDBConnectConfig, options?: KitDBOptions): Promise<KitDB>;
declare function disconnect(): Promise<void>;
declare function model<TDoc extends Record<string, unknown> = Record<string, unknown>, TMethods extends Record<string, unknown> = Record<string, unknown>, TStatics extends Record<string, unknown> = Record<string, unknown>>(name: string, schema?: Schema<TDoc> | SchemaDefinition, options?: SchemaOptions): KitModel<TDoc, TMethods, TStatics>;
declare function getConnection(): KitDB | null;
declare const Types: {
    ObjectId: typeof ObjectId;
    Decimal128: typeof Decimal128;
    String: StringConstructor;
    Number: NumberConstructor;
    Boolean: BooleanConstructor;
    Date: DateConstructor;
    Buffer: BufferConstructor;
    BigInt: BigIntConstructor;
    Array: ArrayConstructor;
    Object: ObjectConstructor;
    Map: MapConstructor;
    Mixed: typeof MixedType;
};
declare const kitdb: {
    KitDB: typeof KitDB;
    Schema: typeof Schema;
    Types: {
        ObjectId: typeof ObjectId;
        Decimal128: typeof Decimal128;
        String: StringConstructor;
        Number: NumberConstructor;
        Boolean: BooleanConstructor;
        Date: DateConstructor;
        Buffer: BufferConstructor;
        BigInt: BigIntConstructor;
        Array: ArrayConstructor;
        Object: ObjectConstructor;
        Map: MapConstructor;
        Mixed: typeof MixedType;
    };
    SchemaTypes: {
        readonly String: StringConstructor;
        readonly Number: NumberConstructor;
        readonly Boolean: BooleanConstructor;
        readonly Date: DateConstructor;
        readonly Buffer: BufferConstructor;
        readonly BigInt: BigIntConstructor;
        readonly Array: ArrayConstructor;
        readonly Object: ObjectConstructor;
        readonly Map: MapConstructor;
        readonly Mixed: typeof MixedType;
        readonly ObjectId: typeof ObjectIdType;
        readonly Decimal128: typeof Decimal128;
    };
    ObjectId: typeof ObjectId;
    Decimal128: typeof Decimal128;
    KitDocument: typeof KitDocument;
    KitQuery: typeof KitQuery;
    VirtualType: typeof VirtualType;
    TransactionManager: typeof TransactionManager;
    TransactionSession: typeof TransactionSession;
    LockManager: typeof LockManager;
    BackupManager: typeof BackupManager;
    ManagedDatabaseBackupService: typeof ManagedDatabaseBackupService;
    ObjectStorageManager: typeof ObjectStorageManager;
    ObjectBucket: typeof ObjectBucket;
    FilesystemObjectBackupDestination: typeof FilesystemObjectBackupDestination;
    CloudObjectBackupDestination: typeof CloudObjectBackupDestination;
    BackgroundWorkerManager: typeof BackgroundWorkerManager;
    RecoveryManager: typeof RecoveryManager;
    RemoteProviderEngine: typeof RemoteProviderEngine;
    ChangeLog: typeof ChangeLog;
    SyncManager: typeof SyncManager;
    FilesystemSyncAdapter: typeof FilesystemSyncAdapter;
    MongoSyncAdapter: typeof MongoSyncAdapter;
    PostgresSyncAdapter: typeof PostgresSyncAdapter;
    MigrationManager: typeof MigrationManager;
    LocalAuthVault: typeof LocalAuthVault;
    KitJwt: typeof KitJwt;
    KeyRing: typeof KeyRing;
    EncryptedStorageEngine: typeof EncryptedStorageEngine;
    CredentialStore: typeof CredentialStore;
    AccessController: typeof AccessController;
    AuditLogger: typeof AuditLogger;
    MetricsCollector: typeof MetricsCollector;
    connect: typeof connect;
    disconnect: typeof disconnect;
    model: typeof model;
    getConnection: typeof getConnection;
    validateConnectionConfig: typeof validateConnectionConfig;
    validateObjectBackupConfig: typeof validateObjectBackupConfig;
    validateExternalTlsUrl: typeof validateExternalTlsUrl;
    mergeUriWithAuth: typeof mergeUriWithAuth;
    deriveAutoBackupPath: typeof deriveAutoBackupPath;
    hashPassword: typeof hashPassword;
    verifyPassword: typeof verifyPassword;
    derivePurposeKeys: typeof derivePurposeKeys;
    detectFileSignature: typeof detectFileSignature;
    processImageBuffer: typeof processImageBuffer;
    isNativeAvailable: typeof isNativeAvailable;
    getNativeVersion: typeof getNativeVersion;
    z: typeof z;
    errors: {
        KitDBError: typeof KitDBError;
        KitValidationError: typeof KitValidationError;
        KitDuplicateKeyError: typeof KitDuplicateKeyError;
        KitDocumentNotFoundError: typeof KitDocumentNotFoundError;
        KitCastError: typeof KitCastError;
        KitTransactionError: typeof KitTransactionError;
        KitTransactionConflictError: typeof KitTransactionConflictError;
        KitTransactionTimeoutError: typeof KitTransactionTimeoutError;
        KitAccessDeniedError: typeof KitAccessDeniedError;
        KitBackupError: typeof KitBackupError;
        KitSyncError: typeof KitSyncError;
    };
};

// @ts-ignore
export = kitdb;
export { AccessController, type AccessPrincipal, type AuditEntry, AuditLogger, BackgroundWorkerManager, BackupManager, type BackupManifest, type BackupOptions, type BackupType, type BackupVerificationResult, type BatchOp, type BenchmarkOptions, type BenchmarkReport, type BidirectionalSyncReport, type ChangeEvent, ChangeLog, type ChangeOperation, CloudObjectBackupDestination, type CloudObjectClientLike, type CompiledSchemaMetadata, type CompressionType, type ConfigValidationResult, type ConflictContext, type ConflictPolicy, type ConflictResolverFn, CredentialStore, type DatabaseBackupDestinationConfig, type DatabaseBackupProvider, type DatabaseConnectionConfig, type DatabaseProvider, type DatabaseSyncConfig, Decimal128, Decimal128Type, type DeleteResult, type DetectedFileSignature, type DurabilityPolicy, EncryptedStorageEngine, type EncryptionConfig, type EngineKind, type FailedOpRecord, type FieldValidationError, type FieldValidator, FileStorageEngine, FilesystemObjectBackupDestination, FilesystemSyncAdapter, type FilesystemSyncOptions, type FilterQuery, type FindAndModifyOptions, type HealthCheckReport, type HookEvent, type HydratedDocument, type ImageProcessingConfig, type ImageProcessorFn, type IndexDefinition, type IndexStatsReport, type IndexVerificationReport, type InferSchemaType, type IntegrityReport, type KVEntry, KeyRing, KitAccessDeniedError, KitBackupError, KitCastError, KitDB, type KitDBConnectConfig, KitDBError, type KitDBOptions, KitDocument, KitDocumentNotFoundError, KitDuplicateKeyError, KitJwt, type KitModel, type KitPermission, KitQuery, KitSyncError, KitTransactionConflictError, KitTransactionError, KitTransactionTimeoutError, KitValidationError, type LatencySummary, type LocalAuthCredentials, LocalAuthVault, LockManager, ManagedDatabaseBackupService, type MediaCategory, MemoryStorageEngine, MetricsCollector, type MetricsSnapshot, MigrationManager, type MigrationReport, MixedType, type MongoClientLike, type MongoCollectionLike, type MongoDbLike, MongoSyncAdapter, type MongoSyncOptions, NativeKitDBEngine, type ObjectBackupConfig, type ObjectBackupDestination, type ObjectBackupProvider, type ObjectBackupRunReport, ObjectBucket, ObjectId, ObjectIdType, type ObjectMetadata, type ObjectReference, type ObjectStorageConfig, ObjectStorageManager, type ObjectSyncState, type PgClientLike, type PgPoolLike, type PgQueryResult, type PopulateOption, type PostHookFn, PostgresSyncAdapter, type PostgresSyncOptions, type PreHookFn, type ProcessedImageResult, type ProjectionSpec, type PullBatchResult, type PurposeKeySet, type PushBatchResult, type QueryCondition, type QueryOptions, RecoveryManager, type RecoveryOptions, type RecoveryReport, type ReferenceCheckReport, type RelationalColumnMapping, type RemoteChange, RemoteProviderEngine, type RestoreOptions, type RestoreResult, type RetentionPolicy, type RetryQueueItem, type RootBackupIndex, type SaveOptions, type ScanOptions, type ScheduleBackupOptions, Schema, type SchemaDefinition, type SchemaFieldDefinition, type SchemaFieldOptions, type SchemaMigration, type SchemaOptions, type SchemaTypeToken, SchemaTypes, type SessionOption, type SortSpec, type StorageEngine, type StorageEngineOptions, type StorageReadWriteView, type StorageSnapshot, type StorageStats, type SyncAdapter, type SyncCheckpoint, SyncManager, type SyncPullOptions, type SyncPullReport, type SyncPushItem, type SyncPushOptions, type SyncPushReport, type TimestampOptions, type ToObjectOptions, type TransactionLockMode, TransactionManager, type TransactionOptions, TransactionSession, type TransactionState, type TransactionStats, Types, type UpdateOperators, type UpdateOptions, type UpdateQuery, type UpdateResult, type UploadObjectOptions, type ValidatorFn, type ValidatorRule, VirtualType, type WorkerDefinition, type WorkerName, type WorkerStatus, checkDiskCapacity, connect, createObjectBackupDestination, decryptBuffer, decryptString, deriveAutoBackupPath, derivePurposeKeys, deserializeDoc, detectFileSignature, disconnect, encryptBuffer, encryptString, getConnection, getNativeVersion, hashPassword, isNativeAvailable, mergeUriWithAuth, model, processImageBuffer, serializeDoc, stripJpegMetadata, stripPngMetadata, stripWebpMetadata, validateConnectionConfig, validateExternalTlsUrl, validateObjectBackupConfig, verifyPassword };
