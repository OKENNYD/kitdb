import { z } from 'zod';
import { BackupManager } from './backup/backup-manager.js';
import {
  checkDiskCapacity,
  deriveAutoBackupPath,
  ManagedDatabaseBackupService,
} from './backup/providers.js';
import {
  mergeUriWithAuth,
  validateConnectionConfig,
  type KitDBConnectConfig,
} from './connection.js';
import { Decimal128 } from './decimal128.js';
import { KitDocument } from './document.js';
import {
  FileStorageEngine,
  getNativeVersion,
  isNativeAvailable,
  MemoryStorageEngine,
  NativeKitDBEngine,
} from './engine/index.js';
import {
  KitAccessDeniedError,
  KitBackupError,
  KitCastError,
  KitDBError,
  KitDocumentNotFoundError,
  KitDuplicateKeyError,
  KitSyncError,
  KitTransactionConflictError,
  KitTransactionError,
  KitTransactionTimeoutError,
  KitValidationError,
} from './errors.js';
import { KitDB, type KitDBOptions } from './kitdb.js';
import { MigrationManager } from './migrations/migration-manager.js';
import {
  createModel as createLazyModel,
  deserializeDoc,
  serializeDoc,
  type KitModel,
} from './model.js';
import { MetricsCollector } from './monitoring/metrics.js';
import { ObjectId } from './object-id.js';
import { RemoteProviderEngine } from './providers/remote-engine.js';
import { KitQuery } from './query/query.js';
import { RecoveryManager } from './recovery/recovery-manager.js';
import { Schema, VirtualType } from './schema/schema.js';
import {
  Decimal128Type,
  MixedType,
  ObjectIdType,
  SchemaTypes,
  type SchemaDefinition,
  type SchemaOptions,
} from './schema/types.js';
import {
  AccessController,
  AuditLogger,
  validateExternalTlsUrl,
} from './security/access-control.js';
import {
  derivePurposeKeys,
  hashPassword,
  KitJwt,
  LocalAuthVault,
  verifyPassword,
} from './security/auth.js';
import {
  CredentialStore,
  decryptBuffer,
  decryptString,
  EncryptedStorageEngine,
  encryptBuffer,
  encryptString,
  KeyRing,
} from './security/crypto.js';
import {
  detectFileSignature,
  processImageBuffer,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
} from './storage/media.js';
import {
  CloudObjectBackupDestination,
  createObjectBackupDestination,
  FilesystemObjectBackupDestination,
  validateObjectBackupConfig,
} from './storage/object-backup.js';
import {
  ObjectBucket,
  ObjectStorageManager,
} from './storage/object-storage.js';
import { FilesystemSyncAdapter } from './sync/adapters/filesystem-adapter.js';
import { MongoSyncAdapter } from './sync/adapters/mongo-adapter.js';
import { PostgresSyncAdapter } from './sync/adapters/postgres-adapter.js';
import { ChangeLog } from './sync/change-log.js';
import { SyncManager } from './sync/sync-manager.js';
import {
  LockManager,
  TransactionManager,
  TransactionSession,
} from './transactions/transaction.js';
import { BackgroundWorkerManager } from './workers/worker-manager.js';

// ---- Mongoose-style Default Singleton API ----

let defaultConnection: KitDB | null = null;
const pendingModels = new Map<
  string,
  { schema: Schema; model?: KitModel }
>();

/**
 * Connect default KitDB singleton using either:
 * - Consolidated config object: `await kitdb.connect({ database: { ... }, storage: { ... } })`
 * - Legacy shorthand path:      `await kitdb.connect('./my-db', options)`
 */
export async function connect(
  configOrLocation: string | KitDBConnectConfig = './kitdb-data',
  options?: KitDBOptions
): Promise<KitDB> {
  if (defaultConnection && defaultConnection.isOpen) {
    await defaultConnection.close();
  }

  if (typeof configOrLocation === 'object' && configOrLocation !== null) {
    defaultConnection = await KitDB.connect(configOrLocation);
  } else {
    defaultConnection = new KitDB(configOrLocation, options);
    await defaultConnection.open();
  }

  for (const [name, entry] of pendingModels.entries()) {
    defaultConnection.model(name, entry.schema);
  }

  return defaultConnection;
}

export async function disconnect(): Promise<void> {
  if (defaultConnection) {
    await defaultConnection.close();
    defaultConnection = null;
  }
}

export function model<
  TDoc extends Record<string, unknown> = Record<string, unknown>,
  TMethods extends Record<string, unknown> = Record<string, unknown>,
  TStatics extends Record<string, unknown> = Record<string, unknown>,
>(
  name: string,
  schema?: Schema<TDoc> | SchemaDefinition,
  options?: SchemaOptions
): KitModel<TDoc, TMethods, TStatics> {
  if (!defaultConnection) {
    if (!schema) {
      const pending = pendingModels.get(name);
      if (pending?.model) {
        return pending.model as unknown as KitModel<TDoc, TMethods, TStatics>;
      }
      throw new KitDBError(
        `Model "${name}" is not registered. Call kitdb.connect() and define the model first.`,
        'KITDB_MISSING_MODEL'
      );
    }

    const kitSchema =
      schema instanceof Schema ? schema : new Schema<TDoc>(schema, options);

    const lazyHost = {
      getEngine() {
        if (!defaultConnection) {
          throw new KitDBError(
            'KitDB is not connected. Call `await kitdb.connect(...)` before querying.',
            'KITDB_NOT_CONNECTED'
          );
        }
        return defaultConnection.getEngine();
      },
      getModel(targetName: string) {
        return (
          defaultConnection?.getModel(targetName) ??
          pendingModels.get(targetName)?.model
        );
      },
      getChangeLog() {
        return defaultConnection!.changeLog;
      },
      getFieldKeyRing() {
        return defaultConnection?.getFieldKeyRing() ?? null;
      },
      assertPermission(
        action: Parameters<KitDB['assertPermission']>[0],
        resource?: string
      ) {
        defaultConnection?.assertPermission(action, resource);
      },
      recordMetric(
        op: Parameters<KitDB['recordMetric']>[0],
        durationMs?: number,
        details?: string
      ) {
        defaultConnection?.recordMetric(op, durationMs, details);
      },
    };

    const m = createLazyModel<TDoc, TMethods, TStatics>(
      lazyHost,
      name,
      kitSchema
    );
    pendingModels.set(name, {
      schema: kitSchema as unknown as Schema,
      model: m as unknown as KitModel,
    });
    return m;
  }

  return defaultConnection.model<TDoc, TMethods, TStatics>(
    name,
    schema,
    options
  );
}

export function getConnection(): KitDB | null {
  return defaultConnection;
}

export const Types = {
  ...SchemaTypes,
  ObjectId,
  Decimal128,
};

const kitdb = {
  KitDB,
  Schema,
  Types,
  SchemaTypes,
  ObjectId,
  Decimal128,
  KitDocument,
  KitQuery,
  VirtualType,
  TransactionManager,
  TransactionSession,
  LockManager,
  BackupManager,
  ManagedDatabaseBackupService,
  ObjectStorageManager,
  ObjectBucket,
  FilesystemObjectBackupDestination,
  CloudObjectBackupDestination,
  BackgroundWorkerManager,
  RecoveryManager,
  RemoteProviderEngine,
  ChangeLog,
  SyncManager,
  FilesystemSyncAdapter,
  MongoSyncAdapter,
  PostgresSyncAdapter,
  MigrationManager,
  LocalAuthVault,
  KitJwt,
  KeyRing,
  EncryptedStorageEngine,
  CredentialStore,
  AccessController,
  AuditLogger,
  MetricsCollector,
  connect,
  disconnect,
  model,
  getConnection,
  validateConnectionConfig,
  validateObjectBackupConfig,
  validateExternalTlsUrl,
  mergeUriWithAuth,
  deriveAutoBackupPath,
  hashPassword,
  verifyPassword,
  derivePurposeKeys,
  detectFileSignature,
  processImageBuffer,
  isNativeAvailable,
  getNativeVersion,
  z,
  errors: {
    KitDBError,
    KitValidationError,
    KitDuplicateKeyError,
    KitDocumentNotFoundError,
    KitCastError,
    KitTransactionError,
    KitTransactionConflictError,
    KitTransactionTimeoutError,
    KitAccessDeniedError,
    KitBackupError,
    KitSyncError,
  },
};

export default kitdb;

export {
  KitDB,
  Schema,
  SchemaTypes,
  ObjectId,
  Decimal128,
  MixedType,
  ObjectIdType,
  Decimal128Type,
  KitDocument,
  KitQuery,
  VirtualType,
  TransactionManager,
  TransactionSession,
  LockManager,
  BackupManager,
  ManagedDatabaseBackupService,
  deriveAutoBackupPath,
  checkDiskCapacity,
  ObjectStorageManager,
  ObjectBucket,
  FilesystemObjectBackupDestination,
  CloudObjectBackupDestination,
  createObjectBackupDestination,
  validateObjectBackupConfig,
  detectFileSignature,
  processImageBuffer,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
  BackgroundWorkerManager,
  RecoveryManager,
  RemoteProviderEngine,
  validateConnectionConfig,
  mergeUriWithAuth,
  ChangeLog,
  SyncManager,
  FilesystemSyncAdapter,
  MongoSyncAdapter,
  PostgresSyncAdapter,
  MigrationManager,
  LocalAuthVault,
  KitJwt,
  hashPassword,
  verifyPassword,
  derivePurposeKeys,
  KeyRing,
  EncryptedStorageEngine,
  CredentialStore,
  encryptBuffer,
  decryptBuffer,
  encryptString,
  decryptString,
  AccessController,
  AuditLogger,
  validateExternalTlsUrl,
  MetricsCollector,
  KitDBError,
  KitValidationError,
  KitDuplicateKeyError,
  KitDocumentNotFoundError,
  KitCastError,
  KitTransactionError,
  KitTransactionConflictError,
  KitTransactionTimeoutError,
  KitAccessDeniedError,
  KitBackupError,
  KitSyncError,
  NativeKitDBEngine,
  FileStorageEngine,
  MemoryStorageEngine,
  isNativeAvailable,
  getNativeVersion,
  serializeDoc,
  deserializeDoc,
  z,
};

export type {
  KitDBOptions,
  KitModel,
  SchemaDefinition,
  SchemaOptions,
  KitDBConnectConfig,
};
export type {
  ConfigValidationResult,
  DatabaseConnectionConfig,
  DatabaseProvider,
  DatabaseSyncConfig,
} from './connection.js';
export type {
  DatabaseBackupDestinationConfig,
  DatabaseBackupProvider,
  RootBackupIndex,
} from './backup/providers.js';
export type {
  ObjectBackupRunReport,
  ObjectMetadata,
  ObjectReference,
  ObjectStorageConfig,
  ObjectSyncState,
  ReferenceCheckReport,
  UploadObjectOptions,
} from './storage/object-storage.js';
export type {
  CloudObjectClientLike,
  ObjectBackupConfig,
  ObjectBackupDestination,
  ObjectBackupProvider,
} from './storage/object-backup.js';
export type {
  DetectedFileSignature,
  ImageProcessingConfig,
  ImageProcessorFn,
  MediaCategory,
  ProcessedImageResult,
} from './storage/media.js';
export type {
  WorkerDefinition,
  WorkerName,
  WorkerStatus,
} from './workers/worker-manager.js';
export type {
  RecoveryOptions,
  RecoveryReport,
} from './recovery/recovery-manager.js';
export type {
  LocalAuthCredentials,
  PurposeKeySet,
} from './security/auth.js';
export type {
  FieldValidator,
  HookEvent,
  IndexDefinition,
  InferSchemaType,
  PostHookFn,
  PreHookFn,
  SchemaFieldDefinition,
  SchemaFieldOptions,
  SchemaTypeToken,
  TimestampOptions,
  ValidatorFn,
  ValidatorRule,
} from './schema/types.js';
export type { CompiledSchemaMetadata } from './schema/zod-compiler.js';
export type {
  HydratedDocument,
  SaveOptions,
  ToObjectOptions,
} from './document.js';
export type {
  FilterQuery,
  ProjectionSpec,
  QueryCondition,
  SortSpec,
} from './query/matcher.js';
export type { PopulateOption } from './query/query.js';
export type { UpdateOperators, UpdateQuery } from './query/updater.js';
export type {
  DeleteResult,
  FindAndModifyOptions,
  IndexStatsReport,
  IndexVerificationReport,
  QueryOptions,
  SessionOption,
  UpdateOptions,
  UpdateResult,
} from './model.js';
export type {
  BatchOp,
  DurabilityPolicy,
  EngineKind,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageEngineOptions,
  StorageSnapshot,
  StorageStats,
} from './engine/index.js';
export type { FieldValidationError } from './errors.js';
export type {
  StorageReadWriteView,
  TransactionLockMode,
  TransactionOptions,
  TransactionState,
  TransactionStats,
} from './transactions/transaction.js';
export type {
  BackupManifest,
  BackupOptions,
  BackupType,
  BackupVerificationResult,
  CompressionType,
  RestoreOptions,
  RestoreResult,
  RetentionPolicy,
  ScheduleBackupOptions,
} from './backup/backup-manager.js';
export type { ChangeEvent, ChangeOperation } from './sync/change-log.js';
export type {
  BidirectionalSyncReport,
  ConflictContext,
  ConflictPolicy,
  ConflictResolverFn,
  PullBatchResult,
  PushBatchResult,
  RemoteChange,
  RetryQueueItem,
  SyncAdapter,
  SyncCheckpoint,
  SyncPullReport,
  SyncPushItem,
  SyncPushReport,
} from './sync/types.js';
export type { SyncPullOptions, SyncPushOptions } from './sync/sync-manager.js';
export type { FilesystemSyncOptions } from './sync/adapters/filesystem-adapter.js';
export type {
  MongoClientLike,
  MongoCollectionLike,
  MongoDbLike,
  MongoSyncOptions,
} from './sync/adapters/mongo-adapter.js';
export type {
  PgClientLike,
  PgPoolLike,
  PgQueryResult,
  PostgresSyncOptions,
  RelationalColumnMapping,
} from './sync/adapters/postgres-adapter.js';
export type {
  MigrationReport,
  SchemaMigration,
} from './migrations/migration-manager.js';
export type { EncryptionConfig } from './security/crypto.js';
export type {
  AccessPrincipal,
  AuditEntry,
  KitPermission,
} from './security/access-control.js';
export type {
  BenchmarkOptions,
  BenchmarkReport,
  FailedOpRecord,
  HealthCheckReport,
  LatencySummary,
  MetricsSnapshot,
} from './monitoring/metrics.js';
