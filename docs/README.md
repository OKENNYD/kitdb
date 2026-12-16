# KitDB Documentation

Welcome to the official **KitDB** documentation.

KitDB is a local-first embedded document database and object storage platform for Node.js built on a rebranded **C++ LSM-tree engine** (evolved from LevelDB), featuring a **Mongoose-like ODM powered by Zod under the hood**, **ACID transactions**, **envelope encryption**, **managed backups**, **independent object storage**, and **external database synchronization**.

It works seamlessly in **JavaScript (CommonJS & ESM)** and **TypeScript**.

---

## Documentation Guides

| Guide | What It Covers |
| --- | --- |
| [1. Connection & Storage Engine](./connection.md) | `KitDB.connect()`, local/MongoDB/PostgreSQL providers, `auth` vault, `lock()`/`unlock()`, durability policies, native C++ async ops, snapshots, low-level KV API |
| [2. Schemas, Models, Queries & Types](./schemas-and-models.md) | `Schema`, Zod compilation (`toZod()`), all field rules (`required`, `unique`, `encrypt`, `ref`, etc.), `Model` CRUD, `KitDocument`, `KitQuery`, operators, cursors, indexes, `ObjectId`, `Decimal128` |
| [3. Transactions & Schema Migrations](./transactions-and-migrations.md) | `withTransaction()`, `startSession()`, snapshot isolation, optimistic/pessimistic locks, idempotency keys, `MigrationManager` (`migrate` / `rollback`) |
| [4. Object Storage & Media Processing](./object-storage.md) | `db.storage.bucket()`, uploads, byte-range streaming (MP4/MOV/WebM), WebP & EXIF stripping, GCS/S3/FS object backups, DB reference coordination |
| [5. Backup, Crash Recovery & Sync](./backup-recovery-and-sync.md) | `db.backups`, `db.managedBackup` (`manifest.json`, `latest/`, `snapshots/`), 3-stage `db.recovery`, `ChangeLog`, `db.sync` (Filesystem, MongoDB, PostgreSQL), conflict resolution & retry queues |
| [6. Security, Workers, Monitoring & API Reference](./security-monitoring-and-api-reference.md) | `LocalAuthVault`, HKDF purpose keys, `hashPassword`/`verifyPassword`, `KitJwt`, `CredentialStore`, `AccessController`, `AuditLogger`, `BackgroundWorkerManager`, `healthCheck()`, `benchmark()`, Error classes & full exports |

---

## Installation & Build

```bash
npm install kitdb
```

All storage, database, cloud, and media integrations (`zod`, `mongodb`, `pg`, `@google-cloud/storage`, `@aws-sdk/client-s3`, and `sharp`) are included directly as dependencies — no extra peer dependency installation required.

To launch the interactive documentation website locally:

```bash
npm run docs
```

Or open `docs/index.html` directly in your browser.

Building from source in this repository:

```bash
npm run build:native   # Compile C++ KitDB core + Node-API kitdb_native.node addon
npm run build:ts       # Build CJS (.cjs), ESM (.mjs), and TypeScript (.d.ts/.d.mts)
npm run build          # Build both native addon and JS/TS bundles
npm test               # Run full Vitest suite
```

---

## Quick Start

### TypeScript

```ts
import { KitDB, Schema, Decimal128, type InferSchemaType } from 'kitdb';

const db = await KitDB.connect({
  database: {
    provider: 'local',
    path: './my-app-data',
    auth: { username: 'admin', password: process.env.DB_PASSWORD! },
    backup: { provider: 'filesystem', path: './my-app-data_backup' },
  },
  storage: {
    provider: 'local',
    path: './my-app-data/objects',
    images: { format: 'webp', quality: 82, generateThumbnail: false },
  },
});

const productDef = {
  name: { type: String, required: true, trim: true },
  sku: { type: String, required: true, unique: true, uppercase: true },
  price: { type: Schema.Types.Decimal128, required: true, min: 0 },
  image: { bucket: String, objectId: String },
} as const;

type IProduct = InferSchemaType<typeof productDef>;
const Product = db.model<IProduct>('Product', new Schema<IProduct>(productDef, { timestamps: true }));

const item = await Product.create({
  name: '  Coca-Cola 50cl  ',
  sku: 'coke-50',
  price: Decimal128.fromString('900.00'),
});

console.log(item._id, item.sku, item.price.toString());
await db.close();
```

### JavaScript (ESM)

```js
import kitdb, { KitDB, Schema } from 'kitdb';

const db = await KitDB.connect({
  database: { provider: 'local', path: './my-app-data' },
});

const User = db.model('User', new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
}));

await User.create({ name: 'Ada', email: 'ADA@EXAMPLE.COM' });
const users = await User.find().lean();
console.log(users);

await db.close();
```

### JavaScript (CommonJS)

```js
const kitdb = require('kitdb');
const { KitDB, Schema } = kitdb;

async function main() {
  const db = await KitDB.connect({
    database: { provider: 'local', path: './my-app-data' },
  });

  const Note = db.model('Note', { title: String, done: { type: Boolean, default: false } });
  const note = await Note.create({ title: 'First note' });
  console.log(note._id, note.title);

  await db.close();
}

main();
```

---

## Core Architectural Pillars

```
KitDB.connect({ database, storage })
├── Database Layer (Structured Documents)
│   ├── Storage Engine   (Native C++ KitDB LSM-tree, Checksummed WAL fallback, Encryption at rest)
│   ├── ODM & Schemas    (Mongoose-style Schema -> Zod compiler, Models, Queries, Indexes, Migrations)
│   ├── Transactions     (Snapshot isolation, Optimistic/Pessimistic locks, Idempotency keys)
│   ├── Database Backup  (Filesystem, GCS, S3, MongoDB, PostgreSQL + 3-stage crash recovery)
│   └── Sync Manager     (Durable ChangeLog, Checkpoints, Retry Queue -> Filesystem, MongoDB, PostgreSQL)
└── Object Storage Layer (Binary Files & Media — Independent)
    ├── Buckets          (upload, get, createReadStream with byte ranges, head, delete, list)
    ├── Media Processor  (Magic-byte validation, EXIF/GPS stripping, WebP conversion, original videos/PDFs)
    └── Object Backups   (Filesystem, GCS, S3 ONLY — never MongoDB/PostgreSQL + reference verification)
```
