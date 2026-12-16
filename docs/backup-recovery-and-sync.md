# Backup, Crash Recovery & External Synchronization

---

## 1. Managed Database Backups (`db.managedBackup`)

When `database.backup` is configured in `KitDB.connect()`, KitDB manages backup scheduling, snapshot verification, disk capacity checks, and safe promotion internally.

### Supported Database Backup Destinations

| Provider | Config Fields |
| --- | --- |
| `'filesystem'` | `path?` (defaults to `<dbPath>_backup`), `compress?`, `encryption?`, `minFreeDiskBytes?` |
| `'gcs'` | `bucket`, `prefix?`, `projectId?`, `compress?`, `encryption?` |
| `'s3'` | `bucket`, `prefix?`, `region?`, `endpoint?`, `compress?`, `encryption?` |
| `'mongodb'` | `uri`, `database?` (default `'kitdb_backups'`), `compress?`, `encryption?` |
| `'postgresql'` | `uri`, `schema?` (default `'kitdb_backups'`), `compress?`, `encryption?` |

### Automatic Filesystem Backup Directory Layout

For a database at `./Vensale data`, KitDB creates `./Vensale data_backup/`:

```
Vensale data_backup/
├── manifest.json             # Root index of verified snapshots & latest pointer
├── latest/                   # Atomic copy of last known-good verified backup
└── snapshots/
    ├── 2026-12-16_120000_a1b2/
    └── 2026-12-17_120000_c3d4/
```

`latest/` is **never overwritten** until the new snapshot passes full SHA-256 verification.

### Methods on `db.managedBackup`

- `await db.managedBackup.runManagedBackup({ type?: 'full' | 'incremental', encryption? })` — Creates, verifies, and promotes a snapshot to the configured destination.
- `db.managedBackup.getDestinationSummary()` — Returns `{ provider, target }`.
- `db.managedBackup.getLatestLocalSnapshotPath()` — Returns path to `latest/` for filesystem backups.

---

## 2. Low-Level Backup & Restoration Manager (`db.backups`)

For fine-grained manual control over full/incremental chains, compression, encryption, retention policies, and restoration:

```ts
// 1. Create a compressed, encrypted full backup from a consistent point-in-time snapshot
const full = await db.backups.createBackup({
  destination: 'E:/pos-backups',   // Any local, external USB, or network UNC path
  type: 'full',                    // 'full' | 'incremental'
  compress: 'gzip',                // true | 'gzip' | 'brotli' | false
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-v1' },
});

// 2. Create an incremental backup (captures only ChangeLog events since parent backup)
const inc = await db.backups.createBackup({
  destination: 'E:/pos-backups',
  type: 'incremental',
  compress: 'brotli',
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-v1' },
});

// 3. Verify backup integrity (checks manifest, AES-GCM authTag, gzip/brotli, SHA-256, JSON)
const check = db.backups.verifyBackup(`E:/pos-backups/${inc.backupId}`, {
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-v1' },
});
// { valid: true, backupId, type: 'incremental', entryCount }

// 4. List completed backups (oldest -> newest)
const backups = db.backups.listBackups('E:/pos-backups');

// 5. Apply retention policy (never deletes a full backup required by a retained incremental!)
const pruned = db.backups.applyRetention('E:/pos-backups', {
  maxBackups: 14,
  maxAgeMs: 30 * 24 * 60 * 60 * 1000,
  keepFullBackups: 2,
});

// 6. Clean up any interrupted `.tmp` backup directories
db.backups.cleanupInterrupted('E:/pos-backups');

// 7. Schedule recurring backups manually (if not using managedBackup)
const job = db.backups.scheduleBackup({
  destination: 'E:/pos-backups',
  intervalMs: 60 * 60 * 1000,
  type: 'incremental',
  fullEveryN: 7,
  compress: 'gzip',
  retention: { maxBackups: 30 },
  onBackup: (manifest) => console.log('Backed up:', manifest.backupId),
  onError: (err) => console.error(err),
});
await job.runNow();
job.stop();

// 8. Crash-safe restoration (automatically resolves full -> incremental chain via staging dir)
const restored = await db.backups.restoreBackup(
  `E:/pos-backups/${inc.backupId}`,
  './restored-pos-db',
  {
    encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-v1' },
    engine: 'native',
    overwrite: true,
  }
);
```

---

## 3. Non-Destructive 3-Stage Crash Recovery (`db.recovery`)

Health-check failures **never** automatically trigger a destructive backup restore. When recovery is needed, call `db.recovery.recover()`:

1. **Stage 1 — WAL Crash Recovery**: Reopens the DB, replays the WAL, and verifies integrity without losing committed writes.
2. **Stage 2 — Repair & Index Rebuild**: Runs engine `repair()` and calls `Model.rebuildIndexes()` on all registered models, then re-verifies integrity.
3. **Stage 3 — Verified Snapshot Restoration** *(explicit opt-in only)*: If Stages 1 and 2 cannot repair the database AND `allowSnapshotRestore: true` is passed, KitDB first **preserves the damaged DB directory** at `<dbPath>_damaged_<timestamp>/` for diagnostics, then restores from the verified backup.

```ts
const report = await db.recovery.recover({
  allowSnapshotRestore: true, // Default: false
  backupPath: db.managedBackup?.getLatestLocalSnapshotPath() ?? undefined,
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-v1' },
});
// { recovered: true, stageUsed: 'wal-recovery' | 'repair' | 'snapshot-restore' | 'failed', preservedDamagedPath?, details }
```

---

## 4. Durable Change Tracking (`db.changeLog`)

Every document insert, update, or delete atomically appends a sequenced `ChangeEvent` (including deletion tombstones) inside the exact same WriteBatch:

- `db.changeLog.getCurrentSeq(): number` — Latest monotonic sequence number.
- `db.changeLog.readSince(afterSeq, { limit?, collections?, excludeOrigin? }): ChangeEvent[]` — Reads events after a sequence checkpoint.
- `db.changeLog.pruneBefore(seqExclusive): number` — Deletes old changelog entries prior to `seqExclusive`.

---

## 5. External Database Synchronization (`db.sync`)

KitDB replicates local database changes via pluggable adapters with durable checkpoints, exponential-backoff retry queues, idempotent upserts, deletion tombstones, and bidirectional conflict resolution.

### Built-In Adapters

#### Filesystem Adapter (`FilesystemSyncAdapter`)

```ts
import { FilesystemSyncAdapter } from 'kitdb';

const fsAdapter = new FilesystemSyncAdapter({
  id: 'usb-drive',
  destination: 'E:/vensale-sync',
});
db.sync.registerAdapter(fsAdapter);

await db.sync.initialFullSync('usb-drive');
await db.sync.push('usb-drive');
fsAdapter.verifySyncFiles(); // Verifies SHA-256 of all exported full & incremental files
```

#### MongoDB Adapter (`MongoSyncAdapter`)

```ts
import { MongoSyncAdapter } from 'kitdb';

db.sync.registerAdapter(
  new MongoSyncAdapter({
    id: 'hq-mongo',
    url: process.env.MONGODB_URI!,          // TLS verified when requireTls: true (default in prod)
    database: 'vensale_hq',
    collectionMap: { sales: 'pos_sales' },  // Optional collection name mapping
    pullCollections: ['products', 'sales'], // For bidirectional pull()
    requireTls: true,
  })
);
```

#### PostgreSQL Adapter (`PostgresSyncAdapter`)

Stores canonical documents in JSONB **plus optional relational columns** extracted automatically in transactional `BEGIN`/`COMMIT`/`ROLLBACK` batches:

```ts
import { PostgresSyncAdapter } from 'kitdb';

db.sync.registerAdapter(
  new PostgresSyncAdapter({
    id: 'hq-postgres',
    url: process.env.POSTGRES_URI!,
    schema: 'public',
    tableMap: { sales: 'pos_sales' },
    relationalColumns: {
      sales: [
        { column: 'receipt_no', path: 'receiptNo', sqlType: 'TEXT' },
        { column: 'total_amount', path: 'total', sqlType: 'NUMERIC' },
      ],
    },
    pullCollections: ['products'],
    requireTls: true,
  })
);
```

### `SyncManager` Methods

```ts
// Register / manage adapters
db.sync.registerAdapter(adapter);
db.sync.unregisterAdapter('hq-mongo');
db.sync.listAdapters(); // [{ id, type }]

// Initial full sync (pushes all collections & advances checkpoint)
await db.sync.initialFullSync('hq-mongo', { collections?: ['products', 'sales'] });

// Incremental push (drains eligible retry queue first, then pushes new ChangeLog events)
const pushReport = await db.sync.push('hq-mongo', {
  batchSize: 100,
  collections: ['sales'],
  maxRetries: 5,
  baseBackoffMs: 1000,
  ignoreBackoff: false,
});

// Pull remote changes with conflict resolution policy
// Policies: 'local-wins' | 'remote-wins' | 'latest-timestamp' | (ctx) => 'local' | 'remote' | mergedDoc
const pullReport = await db.sync.pull('hq-mongo', {
  conflictPolicy: 'latest-timestamp',
  collections: ['products'],
});

// Bidirectional sync (pull then push, echo-loop safe via origin tags)
const biReport = await db.sync.syncBidirectional('hq-mongo', {
  conflictPolicy: 'latest-timestamp',
});

// Checkpoint & retry queue inspection
const cp = db.sync.getCheckpoint('hq-mongo');
const failedQueue = db.sync.getRetryQueue('hq-mongo');
db.sync.resetCheckpoint('hq-mongo');
```
