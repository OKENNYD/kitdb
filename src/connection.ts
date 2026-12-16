import type { DatabaseBackupDestinationConfig } from './backup/providers.js';
import type { DurabilityPolicy, EngineKind } from './engine/index.js';
import { KitDBError } from './errors.js';
import type { AccessPrincipal, KitPermission } from './security/access-control.js';
import type { LocalAuthCredentials } from './security/auth.js';
import type { EncryptionConfig, KeyRing } from './security/crypto.js';
import {
  validateObjectBackupConfig,
  type ObjectBackupConfig,
} from './storage/object-backup.js';
import type { ObjectStorageConfig } from './storage/object-storage.js';
import type { MongoClientLike } from './sync/adapters/mongo-adapter.js';
import type {
  PgPoolLike,
  RelationalColumnMapping,
} from './sync/adapters/postgres-adapter.js';

export type DatabaseProvider = 'local' | 'mongodb' | 'postgresql';

export interface DatabaseSyncConfig {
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

export interface DatabaseConnectionConfig {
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
  healthMonitor?: boolean | { intervalMs?: number };
  /** Optional injected remote drivers for testing or custom pools. */
  mongoClient?: MongoClientLike;
  pgPool?: PgPoolLike;
}

export interface KitDBConnectConfig {
  database: DatabaseConnectionConfig;
  storage?: ObjectStorageConfig & {
    backup?: ObjectBackupConfig;
  };
}

export interface ConfigValidationResult {
  valid: true;
  warnings: string[];
  resolvedUri?: string;
}

/**
 * Injects separate `auth` credentials into a remote DB URI ONLY if the URI does not already contain credentials.
 */
export function mergeUriWithAuth(
  uri: string,
  auth?: LocalAuthCredentials
): { uri: string; uriHadCredentials: boolean } {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new KitDBError(
      `Invalid database connection URI`,
      'KITDB_INVALID_URI'
    );
  }

  const uriHadCredentials = Boolean(parsed.username || parsed.password);
  if (!uriHadCredentials && auth?.username) {
    parsed.username = auth.username;
    if (auth.password) parsed.password = auth.password;
  }

  return { uri: parsed.toString(), uriHadCredentials };
}

/**
 * Validates `KitDB.connect({ database, storage })` strictly against Section 3.3 and Section 9 rules.
 */
export function validateConnectionConfig(
  config: KitDBConnectConfig
): ConfigValidationResult {
  if (!config || typeof config !== 'object' || !config.database) {
    throw new KitDBError(
      'KitDB.connect() requires a "database" configuration object',
      'KITDB_INVALID_CONFIG'
    );
  }

  const db = config.database;
  const warnings: string[] = [];

  if (!db.provider || !['local', 'mongodb', 'postgresql'].includes(db.provider)) {
    throw new KitDBError(
      `Invalid database.provider "${String(db.provider)}". Must be "local", "mongodb", or "postgresql".`,
      'KITDB_INVALID_PROVIDER'
    );
  }

  let resolvedUri: string | undefined;

  if (db.provider === 'local') {
    if (!db.path || typeof db.path !== 'string') {
      throw new KitDBError(
        'database.path is required when database.provider is "local"',
        'KITDB_INVALID_CONFIG'
      );
    }
    if (db.uri) {
      warnings.push(
        'database.uri is not applicable when database.provider is "local" and will be ignored.'
      );
    }
    if (db.sync) {
      if (
        (db.sync.provider === 'mongodb' || db.sync.provider === 'postgresql') &&
        !db.sync.uri
      ) {
        throw new KitDBError(
          `database.sync.uri is required when sync.provider is "${db.sync.provider}"`,
          'KITDB_INVALID_CONFIG'
        );
      }
      if (db.sync.provider === 'filesystem' && !db.sync.path) {
        throw new KitDBError(
          'database.sync.path is required when sync.provider is "filesystem"',
          'KITDB_INVALID_CONFIG'
        );
      }
    }
    if (db.backup) {
      if (
        (db.backup.provider === 'gcs' || db.backup.provider === 's3') &&
        !db.backup.bucket
      ) {
        throw new KitDBError(
          `database.backup.bucket is required when backup.provider is "${db.backup.provider}"`,
          'KITDB_INVALID_CONFIG'
        );
      }
      if (
        (db.backup.provider === 'mongodb' || db.backup.provider === 'postgresql') &&
        !db.backup.uri
      ) {
        throw new KitDBError(
          `database.backup.uri is required when backup.provider is "${db.backup.provider}"`,
          'KITDB_INVALID_CONFIG'
        );
      }
    }
  } else {
    // Remote provider: 'mongodb' | 'postgresql'
    if (!db.uri || typeof db.uri !== 'string') {
      throw new KitDBError(
        `database.uri is required when database.provider is "${db.provider}"`,
        'KITDB_INVALID_CONFIG'
      );
    }
    if (db.path) {
      warnings.push(
        `database.path is not applicable when database.provider is "${db.provider}" and will be ignored.`
      );
    }
    if (db.sync) {
      warnings.push(
        `database.sync is only applicable for local databases and will be ignored for provider "${db.provider}".`
      );
    }
    if (db.backup) {
      warnings.push(
        `database.backup is only applicable for local databases and will be ignored for provider "${db.provider}".`
      );
    }

    const merged = mergeUriWithAuth(db.uri, db.auth);
    resolvedUri = merged.uri;
    if (merged.uriHadCredentials && db.auth) {
      warnings.push(
        'Credentials were provided in both database.uri and database.auth; URI credentials take precedence.'
      );
    }
  }

  // Validate top-level `storage` configuration (independent of `database`)
  if (config.storage) {
    const sp = config.storage.provider ?? 'local';
    if (!['local', 'gcs', 's3'].includes(sp)) {
      throw new KitDBError(
        `Invalid storage.provider "${sp}". Allowed: "local", "gcs", "s3".`,
        'KITDB_INVALID_CONFIG'
      );
    }
    if (config.storage.backup) {
      validateObjectBackupConfig(config.storage.backup);
    }
  }

  return { valid: true, warnings, resolvedUri };
}
