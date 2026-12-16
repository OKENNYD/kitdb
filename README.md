<p align="center">
  <img src="./docs/assets/kitdb-icon.png" alt="KitDB Logo" width="180" />
</p>

# KitDB

**KitDB** is a local-first embedded document database + independent object storage platform for Node.js, built on a rebranded C++ LSM-tree engine (evolved from LevelDB) with a **Mongoose-like ODM powered by Zod under the hood**, **ACID transactions**, **envelope encryption**, **managed database backups**, **object storage & media processing**, and **external sync** — fully compatible with **JavaScript (CommonJS & ESM)** and **TypeScript**.

## Connection API (`KitDB.connect`)

KitDB exposes two independent top-level systems through `KitDB.connect()`:
- **`database`**: Structured documents, collections, Zod-validated Mongoose schemas, indexes, transactions, authentication, sync, and database backups (`local`, `mongodb`, or `postgresql`).
- **`storage`**: Binary objects (images, videos, PDFs, attachments), buckets, WebP/EXIF media processing, byte-range streaming, object encryption, and independent object backups (`filesystem`, `gcs`, or `s3` — never MongoDB/PostgreSQL).

```ts
import { KitDB, Schema } from 'kitdb';

const db = await KitDB.connect({
  database: {
    provider: 'local',
    path: './Vensale data',
    auth: {
      username: 'admin',
      password: process.env.DB_PASSWORD!,
    },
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

const Product = db.model('Product', new Schema({
  name: { type: String, required: true, trim: true },
  price: { type: Schema.Types.Decimal128, required: true, min: 0 },
  supplierEmail: { type: String, encrypt: true },
  image: { bucket: String, objectId: String },
}, { timestamps: true }));

const bucket = db.storage.bucket('products');
const img = await bucket.upload('./coca-cola.jpg');
const product = await Product.create({
  name: 'Coca-Cola',
  price: '900.00',
  supplierEmail: 'orders@supplier.ng',
  image: bucket.ref(img.objectId),
});

await db.close();
```

## Key Capabilities

- **Database Providers**: `local` (rebranded native C++ LSM engine + hardened WAL fallback), direct `mongodb`, and direct `postgresql`.
- **Zod-Backed Mongoose ODM**: Full schema rules (`required`, `default`, `unique`, `index`, `min`/`max`, `enum`, `match`, `trim`, `validate`, `encrypt`, `select`, `ref`/`populate`), `Decimal128` monetary precision, `BigInt`, automatic `_id`, cursors, index verification/rebuilding, and transactional schema migrations.
- **ACID Transactions**: Snapshot isolation, optimistic conflict detection + retry, pessimistic resource locking, timeouts, and persisted idempotency keys.
- **Security & Envelope Encryption**: `LocalAuthVault` with scrypt KDF, random Master DEK, recovery key, lock/unlock, HKDF-SHA256 purpose-separated keys (`databaseKey`, `objectKey`, `backupKey`, `jwtKey`, `fieldKey`), schema-level `encrypt: true`, strict HS256 `KitJwt`, salted+peppered password hashing, RBAC `AccessController`, and hash-chained `AuditLogger`.
- **Database Backups & 3-Stage Recovery**: Automatic `<dbName>_backup/{manifest.json, latest/, snapshots/}` layout + GCS/S3/MongoDB/PostgreSQL destinations; non-destructive 3-stage recovery (WAL replay → Repair + index rebuild → Preserved-damaged-copy verified snapshot restore).
- **Object Storage & Media**: Bucket API (`upload`, `get`, `createReadStream` with byte ranges for MP4/MOV/WebM, `delete`), magic-byte signature validation, EXIF/GPS metadata stripping, optional WebP conversion (quality 82, thumbnails off by default), independent `filesystem`/`gcs`/`s3` object backups, and DB reference verification (`db.verifyObjectReferences()`).
- **Background Workers & Monitoring**: Dedicated `BackgroundWorkerManager` (`db-sync`, `db-backup`, `object-backup`, `health-monitor`), `db.healthCheck()`, `db.metrics`, and `db.benchmark()`.

## Documentation

Full guides and complete API references are available in [`/docs`](./docs/README.md):
- [Documentation Index & Quick Start](./docs/README.md)
- [Connection & Storage Engine](./docs/connection.md)
- [Schemas, Models, Queries & Types](./docs/schemas-and-models.md)
- [Transactions & Schema Migrations](./docs/transactions-and-migrations.md)
- [Object Storage & Media Processing](./docs/object-storage.md)
- [Backup, Crash Recovery & External Sync](./docs/backup-recovery-and-sync.md)
- [Security, Workers, Monitoring & API Reference](./docs/security-monitoring-and-api-reference.md)

## Scripts

```bash
npm run build:native   # Compile C++ KitDB core + Node-API kitdb_native.node addon
npm run build:ts       # Build dual CJS (.cjs), ESM (.mjs), and TS declarations (.d.ts/.d.mts)
npm run build          # Build native addon + JS/TS bundles
npm run typecheck      # Strict TypeScript type checking
npm test               # Run full Vitest test suite
```
