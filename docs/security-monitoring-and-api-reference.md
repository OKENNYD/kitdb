# Security, Background Workers, Monitoring & API Reference

---

## 1. Security & Cryptography

### 1.1 Local Database Authentication & Envelope Encryption (`LocalAuthVault`)

When `database.auth: { username, password }` is passed to `KitDB.connect({ database: { provider: 'local', ... } })`:
- KitDB generates a random 256-bit **Master DEK** and wraps it with a scrypt-derived KEK in `kitdb.vault.json` (never storing the plaintext password).
- KitDB also generates a one-time `db.recoveryKey` (`kitrec_...`) so you can recover access if the password is lost.
- From the Master DEK, `derivePurposeKeys()` derives **strictly separated 256-bit HKDF-SHA256 keys** — never reusing keys across purposes:
  - `databaseKey` — Local database encryption at rest
  - `objectKey` — Object storage binary file encryption
  - `backupKey` — Database backup encryption
  - `fieldKey` — Schema-level `encrypt: true` fields
  - `jwtKey` — HS256 JWT token signing

```ts
// Lock & zeroize keys from memory
await db.lock();

// Unlock with credentials or recovery key
await db.unlock({ username: 'admin', password: process.env.DB_PASSWORD! });
await db.unlock({ recoveryKey: savedRecoveryKey });

// Rotate local vault password without re-encrypting the DB
const vault = new LocalAuthVault('./Vensale data');
vault.changePassword('admin', 'old-password', 'new-password');
```

### 1.2 Application Password Hashing (`hashPassword` / `verifyPassword`)

Separate from database encryption — always hash application user passwords with unique random salts and optional external pepper:

```ts
import { hashPassword, verifyPassword } from 'kitdb';

const hash = hashPassword(userPassword, { pepper: process.env.PASSWORD_PEPPER });
const ok = verifyPassword(candidate, hash, { pepper: process.env.PASSWORD_PEPPER });
```

### 1.3 Strict HS256 JWT (`KitJwt` / `db.jwt`)

- Enforces `alg === 'HS256'` (explicitly rejects `alg: 'none'` or mismatched algorithms).
- Requires positive `expiresInSeconds` and validates `exp`.
- Refuses sensitive fields (`password`, `passwordHash`, `secret`, `privateKey`, `encryptionKey`, `recoveryKey`) in payloads.

```ts
const token = db.jwt!.sign({ userId: 'u_42', role: 'cashier' }, { expiresInSeconds: 3600, subject: 'u_42' });
const claims = db.jwt!.verify<{ userId: string; role: string }>(token);
```

### 1.4 Encryption at Rest, Key Rotation & Credential Store

```ts
// Online key rotation (re-encrypts all stored records in atomic batches)
const { reencryptedCount } = db.rotateEncryptionKey('v2', process.env.NEW_MASTER_KEY!);

// Encrypted credential store for external connection strings / API keys
const creds = db.createCredentialStore(process.env.CRED_MASTER_KEY!);
creds.set('mongo_hq', process.env.MONGODB_URI!);
creds.set('s3_config', { accessKeyId: '...', secretAccessKey: '...' });
const uri = creds.get('mongo_hq');
const s3 = creds.getJson('s3_config');
const names = creds.list();
creds.delete('mongo_hq');

// TLS verification helper for external MongoDB/PostgreSQL URLs
import { validateExternalTlsUrl } from 'kitdb';
const info = validateExternalTlsUrl('postgresql://host:5432/db?sslmode=require', { requireTls: true });
```

### 1.5 Role-Based Access Control (`db.accessControl`)

Permissions: `'read' | 'write' | 'delete' | 'admin' | 'backup' | 'restore' | 'sync' | 'migrate'`.

Built-in roles: `admin`, `operator`, `reader`, `writer`.

```ts
db.accessControl.defineRole('auditor', ['read', 'backup']);
db.accessControl.enable({ id: 'cashier-1', roles: ['writer'] });
db.accessControl.setPrincipal({ id: 'admin-1', roles: ['admin'] });
db.accessControl.hasPermission('delete');         // boolean
db.accessControl.assertPermission('admin');       // throws KitAccessDeniedError
db.accessControl.disable();
```

### 1.6 Tamper-Evident Audit Logging (`db.audit`)

Every audit entry is SHA-256 hash-chained to the previous entry (`prevHash -> hash`):

```ts
db.audit.record('pos.refund', 'success', { receiptNo: 'RCP-1001', amount: '7.35' }, 'sales');
const recent = db.audit.list({ limit: 50, reverse: true, action: 'backup.create' });
const verification = db.audit.verifyChain();
// { valid: true, entriesChecked: 24, brokenAtSeq?: number }
```

---

## 2. Background Workers (`db.workers`)

KitDB runs background tasks independently so syncing, backups, object uploads, and health checks never block POS transactions:

| Built-In Worker Name | Purpose |
| --- | --- |
| `'db-sync'` | Periodically pushes local ChangeLog updates when `database.sync.interval` is set |
| `'db-backup'` | KitDB-managed automatic database backup worker |
| `'object-backup'` | Uploads & verifies pending/failed objects to Filesystem/GCS/S3 |
| `'health-monitor'` | Periodically monitors DB & worker health (strictly non-destructive) |

### Worker Management Methods

```ts
db.workers.register({
  name: 'custom-cleanup',
  intervalMs: 60_000,
  runOnStart: false,
  maxRetries: 2,
  task: async () => { /* background work */ },
  onError: (err, name) => console.error(name, err),
});

db.workers.start('custom-cleanup');
await db.workers.runNow('db-sync');       // Trigger an immediate run
db.workers.stop('custom-cleanup');
const statuses = db.workerStatuses();     // Or db.workers.getAllStatuses()
const syncStatus = db.workers.getStatus('db-sync');
await db.workers.stopAll();               // Called automatically by db.close()
```

---

## 3. Monitoring, Health Checks & Benchmarks

### `db.healthCheck({ verifyIntegrity? })`

```ts
const health = db.healthCheck({ verifyIntegrity: true });
/*
{
  status: 'healthy' | 'degraded' | 'unhealthy',
  timestamp: '2026-12-16T...',
  engine: 'native-kitdb',
  storage: { diskBytes, fileCount, approximateMemoryBytes, lsmStats, compactions, ... },
  integrity: { ok: true, keysVerified: 1200 },
  transactions: { active, committed, aborted, conflicts, timeouts, idempotentHits },
  metrics: { reads, writes, deletes, indexHits, collectionScans, indexHitRatio, backups, restores, sync, errors, process },
  checks: { databaseOpen, diskCapacity, backgroundWorkers, writeProbe, integrity }
}
*/
```

### `db.metrics`

- `db.metrics.snapshot()` — Returns latency summaries (`minMs`, `avgMs`, `p95Ms`, `maxMs`), index hit ratio, backup/restore MB/s, sync events/sec, recent errors, and Node.js RSS/heap/CPU usage.
- `db.metrics.reset()` — Resets collected counters and samples.

### `await db.benchmark(options?)`

Built-in workload benchmark (cleans up its temporary keys automatically):

```ts
const bench = await db.benchmark({
  records: 500,
  batchSize: 50,
  concurrentWorkers: 4,
});
// { records, sequentialWriteMs, sequentialWritesPerSec, batchWriteMs, batchWritesPerSec, pointReadMs, pointReadsPerSec, concurrentMixedMs, concurrentOpsPerSec }
```

---

## 4. Error Classes Reference

All KitDB errors extend `KitDBError` (which has `.code` and `.name`) and are exported both directly and on `kitdb.errors`:

| Error Class | Code | When Thrown |
| --- | --- | --- |
| `KitDBError` | `KITDB_*` | Base class for storage, config, engine enforcement, or IO errors |
| `KitValidationError` | `KITDB_VALIDATION_ERROR` | Schema Zod validation fails (exposes `.errors[path]` AND `.zodError`) |
| `KitDuplicateKeyError` | `11000` | Single or compound `unique` index violated (exposes `.keyPattern` & `.keyValue`) |
| `KitDocumentNotFoundError` | `KITDB_DOCUMENT_NOT_FOUND` | Expected document does not exist |
| `KitCastError` | `KITDB_CAST_ERROR` | Explicit type casting failure |
| `KitTransactionError` | `KITDB_TRANSACTION_ERROR` | Invalid transaction lifecycle operation |
| `KitTransactionConflictError` | `KITDB_TX_CONFLICT` | Optimistic read-set conflict or duplicate idempotency key commit |
| `KitTransactionTimeoutError` | `KITDB_TX_TIMEOUT` | Transaction or pessimistic lock acquisition exceeded `timeoutMs` |
| `KitAccessDeniedError` | `KITDB_ACCESS_DENIED` | Missing ACL permission, locked DB, bad credentials, or invalid/expired JWT |
| `KitBackupError` | `KITDB_BACKUP_ERROR` | Backup verification, disk space, or restoration failure |
| `KitSyncError` | `KITDB_SYNC_ERROR` | External adapter connection, missing adapter, or pull/push failure |

---

## 5. Complete Package Exports

```ts
import kitdb, {
  // Core & Connection
  KitDB, connect, disconnect, model, getConnection, validateConnectionConfig, mergeUriWithAuth,
  // ODM & Types
  Schema, SchemaTypes, Types, ObjectId, Decimal128, KitDocument, KitQuery, VirtualType, z,
  serializeDoc, deserializeDoc,
  // Storage Engines
  NativeKitDBEngine, FileStorageEngine, MemoryStorageEngine, RemoteProviderEngine,
  isNativeAvailable, getNativeVersion,
  // Transactions & Migrations
  TransactionManager, TransactionSession, LockManager, MigrationManager,
  // Backups & Recovery
  BackupManager, ManagedDatabaseBackupService, deriveAutoBackupPath, checkDiskCapacity, RecoveryManager,
  // Object Storage & Media
  ObjectStorageManager, ObjectBucket, FilesystemObjectBackupDestination, CloudObjectBackupDestination,
  createObjectBackupDestination, validateObjectBackupConfig,
  detectFileSignature, processImageBuffer, stripJpegMetadata, stripPngMetadata, stripWebpMetadata,
  // ChangeLog & Sync
  ChangeLog, SyncManager, FilesystemSyncAdapter, MongoSyncAdapter, PostgresSyncAdapter,
  // Security, Workers & Monitoring
  LocalAuthVault, KitJwt, hashPassword, verifyPassword, derivePurposeKeys,
  KeyRing, EncryptedStorageEngine, CredentialStore, encryptBuffer, decryptBuffer, encryptString, decryptString,
  AccessController, AuditLogger, validateExternalTlsUrl,
  BackgroundWorkerManager, MetricsCollector,
  // Errors
  KitDBError, KitValidationError, KitDuplicateKeyError, KitDocumentNotFoundError, KitCastError,
  KitTransactionError, KitTransactionConflictError, KitTransactionTimeoutError,
  KitAccessDeniedError, KitBackupError, KitSyncError,
} from 'kitdb';
```
