# Connection & Storage Engine

KitDB can be opened either through the consolidated **`KitDB.connect({ database, storage })`** API (recommended) or by instantiating **`new KitDB(path, options)`** / singleton **`kitdb.connect(...)`**.

---

## 1. `KitDB.connect(config)`

```ts
const db = await KitDB.connect({
  database: {
    provider: 'local', // 'local' | 'mongodb' | 'postgresql'
    path: './Vensale data',
    auth: {
      username: 'admin',
      password: process.env.DB_PASSWORD!,
    },
    durability: 'balanced', // 'fast' | 'balanced' | 'durable'
    sync: {
      provider: 'mongodb',
      uri: process.env.MONGODB_URI,
      interval: 5000,
    },
    backup: {
      provider: 'filesystem',
      path: './Vensale data_backup',
    },
  },
  storage: {
    provider: 'local',
    path: './Vensale data/objects',
    backup: {
      provider: 'gcs',
      bucket: 'vensale-objects',
    },
    images: {
      format: 'webp',
      quality: 82,
      generateThumbnail: false,
    },
  },
});
```

### Provider Validation Matrix

| Option | `provider: 'local'` | `provider: 'mongodb'` | `provider: 'postgresql'` |
| --- | --- | --- | --- |
| `provider` | Required | Required | Required |
| `path` | **Required** | Ignored (warning) | Ignored (warning) |
| `uri` | Ignored (warning) | **Required** | **Required** |
| `auth` | Optional (enables local Auth Vault & envelope encryption; required once vault exists) | Optional if `uri` already contains credentials | Optional if `uri` already contains credentials |
| `recoveryKey` | Optional (unlocks protected local DB if password is lost) | N/A | N/A |
| `sync` | Optional | Ignored (warning) | Ignored (warning) |
| `backup` | Optional | Ignored (warning) | Ignored (warning) |

Any non-fatal configuration warnings (such as passing `sync` on a remote provider or duplicate URI + `auth` credentials) are available on `db.configWarnings: string[]`.

### Remote Database Examples

```ts
// Direct MongoDB connection
const mongoDb = await KitDB.connect({
  database: {
    provider: 'mongodb',
    uri: process.env.MONGODB_URI!,
    database: 'vensale',
  },
});

// Direct PostgreSQL connection (separate auth merged only when URI has no credentials)
const pgDb = await KitDB.connect({
  database: {
    provider: 'postgresql',
    uri: 'postgresql://db.example.com:5432/vensale?sslmode=require',
    auth: {
      username: process.env.POSTGRES_USERNAME!,
      password: process.env.POSTGRES_PASSWORD!,
    },
  },
});
```

---

## 2. Direct & Singleton Constructors

### Multi-Instance Constructor

```ts
import { KitDB } from 'kitdb';

const db = new KitDB('./my-data', {
  engine: 'auto',         // 'auto' | 'native' | 'file' | 'memory'
  durability: 'durable',  // 'fast' | 'balanced' | 'durable'
  allowFallback: false,   // Prevent silent fallback if native C++ addon is missing
  encryption: { key: process.env.MASTER_KEY!, keyId: 'v1' },
  changeTracking: true,   // Durable ChangeLog (default: true)
  originId: 'pos-node-1', // Origin tag for bidirectional sync
});

await db.open();
// ...
await db.close();
```

Use `':memory:'` as the path for an ephemeral in-memory database (ideal for unit tests):

```ts
const memDb = new KitDB(':memory:');
await memDb.open();
```

### Mongoose-Style Singleton API

```ts
import kitdb, { Schema } from 'kitdb';

// Models may even be registered before calling connect()
const User = kitdb.model('User', new Schema({ name: String }));

await kitdb.connect('./my-data');
// or: await kitdb.connect({ database: { provider: 'local', path: './my-data' } });

await User.create({ name: 'Ada' });
await kitdb.disconnect();
```

Singleton functions:
- `connect(configOrPath, options?) => Promise<KitDB>`
- `disconnect() => Promise<void>`
- `model(name, schema?, options?) => KitModel`
- `getConnection() => KitDB | null`

---

## 3. Storage Engines & Durability Policies

KitDB ships with three local engines:

| Engine | Description |
| --- | --- |
| `'native'` (`native-kitdb`) | Rebranded C++ KitDB LSM-tree (`kitdb_native.node`) with WAL, SSTables, Bloom filters, snapshots, and non-blocking libuv async workers |
| `'file'` | Hardened pure-JS engine with SHA-256 checksummed WAL frames, torn-write recovery, atomic compaction, and single-process lockfile (`KITDB.lock`) |
| `'memory'` | Sorted in-memory key-value engine for `:memory:` and fast tests |

### Production Engine Enforcement

When `engine: 'auto'` is used:
- If `kitdb_native.node` is available, KitDB uses `native-kitdb`.
- If `NODE_ENV === 'production'` (or `allowFallback: false`), KitDB **throws `KITDB_ENGINE_ENFORCEMENT`** instead of silently falling back to the JS file engine.

### Write Durability Policies

| Policy | Behaviour |
| --- | --- |
| `'fast'` | OS-buffered writes (`sync: false`) for maximum throughput |
| `'balanced'` (default) | Fast writes with periodic background WAL `fsync` flush (`balancedFlushIntervalMs`, default 500ms) |
| `'durable'` | Synchronous `fsync` (`sync: true`) on every write and transaction commit (recommended for POS / financial ledgers) |

---

## 4. `KitDB` Instance Properties & Lifecycle Methods

### Properties

| Property | Type | Description |
| --- | --- | --- |
| `db.provider` | `'local' \| 'mongodb' \| 'postgresql'` | Active primary database provider |
| `db.engineName` | `'native-kitdb' \| 'file' \| 'memory'` | Active low-level engine |
| `db.durability` | `'fast' \| 'balanced' \| 'durable'` | Configured write durability policy |
| `db.location` | `string` | Resolved database path or URI |
| `db.isOpen` | `boolean` | `true` if open and unlocked |
| `db.isLocked` | `boolean` | `true` if locked via `db.lock()` |
| `db.isEncrypted` | `boolean` | `true` if encryption at rest is enabled |
| `db.recoveryKey` | `string \| undefined` | Returned **once** when a new local auth vault is created |
| `db.configWarnings` | `string[]` | Non-fatal configuration warnings from `KitDB.connect()` |
| `db.transactions` | `TransactionManager` | ACID transaction subsystem |
| `db.backups` | `BackupManager` | Low-level full/incremental backup subsystem |
| `db.managedBackup` | `ManagedDatabaseBackupService \| null` | Configured managed backup service (when `database.backup` is set) |
| `db.changeLog` | `ChangeLog` | Durable Change Data Capture log |
| `db.sync` | `SyncManager` | External database synchronization manager |
| `db.migrations` | `MigrationManager` | Schema versioning & migration manager |
| `db.storage` | `ObjectStorageManager` | Independent binary object storage |
| `db.workers` | `BackgroundWorkerManager` | Background worker lifecycle manager |
| `db.recovery` | `RecoveryManager` | 3-stage crash recovery orchestrator |
| `db.accessControl` | `AccessController` | Role-based access control |
| `db.audit` | `AuditLogger` | Tamper-evident hash-chained audit log |
| `db.metrics` | `MetricsCollector` | Performance & resource metrics |
| `db.jwt` | `KitJwt \| null` | Strict HS256 JWT helper (auto-configured with local auth vault) |

### Static Helpers

- `KitDB.connect(config: KitDBConnectConfig): Promise<KitDB>`
- `KitDB.isNativeAvailable(): boolean` — Returns `true` if `kitdb_native.node` is loaded.
- `KitDB.nativeVersion(): string | null` — Returns native C++ engine version string.

### Lifecycle & Lock Methods

- `await db.open()` — Opens the underlying storage engine.
- `await db.close()` — Gracefully stops all background workers, aborts active transactions, zeroizes in-memory keys, flushes WAL, and closes the database.
- `await db.lock()` — Stops workers, closes engine, and zeroizes all in-memory encryption keys.
- `await db.unlock({ username, password })` or `await db.unlock({ recoveryKey })` — Unlocks a locked local database.
- `await db.dropDatabase()` — Deletes all keys in the database (requires `'admin'` permission if ACL enabled).
- `await db.destroy()` — Closes and permanently deletes the database files from disk.

---

## 5. Low-Level Key-Value, Snapshot & Maintenance API

You can also use KitDB directly as a high-performance LevelDB-style key-value store:

```ts
// Synchronous KV operations
db.put('config:currency', 'NGN');
const val = db.get('config:currency'); // 'NGN' | null
db.del('config:currency');

// Atomic WriteBatch (sync or non-blocking async on native libuv threadpool)
db.batch([
  { type: 'put', key: 'k:1', value: 'one' },
  { type: 'put', key: 'k:2', value: 'two' },
  { type: 'del', key: 'k:0' },
]);
await db.batchAsync([
  { type: 'put', key: 'k:3', value: 'three' },
], true); // force fsync

// Range / prefix scans (sync or non-blocking async)
const entries = db.scan({ prefix: 'k:', limit: 50, reverse: false });
const asyncEntries = await db.scanAsync({ gte: 'k:1', lte: 'k:9' });

// Consistent point-in-time snapshot
const snap = db.createSnapshot();
const oldVal = snap.get('k:1');
const snapList = snap.scan({ prefix: 'k:' });
snap.release(); // Always release snapshots when done!

// Integrity verification, repair, compaction & storage statistics
const report = db.verifyIntegrity();     // { ok: true, keysVerified: 42 }
db.repair();                             // Repairs WAL / LSM metadata
db.compactRange();                       // Sync compaction
await db.compactRangeAsync('a', 'z');    // Non-blocking async compaction
const stats = db.stats();                // Disk bytes, file count, LSM stats, memory
```
