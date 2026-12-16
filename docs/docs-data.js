/* KitDB Interactive Documentation Content */
window.KITDB_DOCS = {
  groups: [
    {
      title: 'Getting Started',
      pages: [
        { id: 'overview', title: 'Overview & Quick Start' },
        { id: 'connection', title: 'Connection & Providers' },
        { id: 'storage-engine', title: 'Storage Engine & Low-Level KV' },
      ],
    },
    {
      title: 'ODM & Schemas',
      pages: [
        { id: 'schemas', title: 'Schemas & Zod Rules' },
        { id: 'models-crud', title: 'Models, Documents & CRUD' },
        { id: 'queries-operators', title: 'Queries, Operators & Cursors' },
        { id: 'types-utils', title: 'ObjectId & Decimal128' },
      ],
    },
    {
      title: 'Reliability & Data',
      pages: [
        { id: 'transactions', title: 'ACID Transactions & Locks' },
        { id: 'migrations', title: 'Schema Migrations' },
        { id: 'object-storage', title: 'Object Storage & Media' },
        { id: 'backups-recovery', title: 'Backups & 3-Stage Recovery' },
        { id: 'sync', title: 'External Database Sync' },
      ],
    },
    {
      title: 'Operations & Reference',
      pages: [
        { id: 'security', title: 'Security, Auth Vault & Audit' },
        { id: 'workers-monitoring', title: 'Workers, Health & Benchmarks' },
        { id: 'errors-exports', title: 'Errors & Full Exports' },
      ],
    },
  ],

  pages: {
    overview: {
      eyebrow: 'Getting Started',
      title: 'KitDB Documentation',
      lead: 'Local-first embedded LSM-tree document database and independent object storage platform for Node.js — featuring Mongoose-style schemas compiled to Zod under the hood, ACID transactions, envelope encryption, managed backups, and external sync.',
      sections: [
        {
          id: 'install',
          heading: 'Installation',
          html: `
            <div class="hero-brand-card">
              <div class="hero-logo-box">
                <img src="./assets/kitdb-icon.png" alt="KitDB Official Logo" />
              </div>
              <div class="hero-tagline">
                <strong>KitDB &mdash; Local-First Document Database &amp; Object Storage</strong>
                <span>Native C++ LSM-tree storage engine, Zod-backed Mongoose ODM, ACID transactions, encrypted backups, object storage, and MongoDB/PostgreSQL sync.</span>
              </div>
            </div>
            <p>Install KitDB directly with npm. All integrations (<code>zod</code>, <code>mongodb</code>, <code>pg</code>, <code>@google-cloud/storage</code>, <code>@aws-sdk/client-s3</code>, and <code>sharp</code>) are included as direct dependencies.</p>
          `,
          code: {
            lang: 'bash',
            code: `npm install kitdb\n\n# In this repository:\nnpm run build      # Compile native C++ KitDB addon + dual CJS/ESM/TS bundles\nnpm test           # Run full Vitest suite\nnpm run docs       # Launch this documentation website locally`,
          },
        },
        {
          id: 'architecture',
          heading: 'Two Top-Level Systems',
          html: `
            <p><code>KitDB.connect()</code> exposes two independent yet coordinated storage systems:</p>
            <div class="card-grid">
              <a href="#connection" class="feature-card" data-page="connection">
                <h4>1. Database Layer</h4>
                <p>Structured collections, Zod-backed Mongoose ODM, indexes, ACID transactions, auth vault, database backups, and MongoDB/PostgreSQL sync.</p>
              </a>
              <a href="#object-storage" class="feature-card" data-page="object-storage">
                <h4>2. Object Storage Layer</h4>
                <p>Buckets for images, videos, PDFs, and binary files with EXIF stripping, WebP processing, range streaming, and GCS/S3/FS object backups.</p>
              </a>
              <a href="#transactions" class="feature-card" data-page="transactions">
                <h4>ACID Transactions</h4>
                <p>Snapshot isolation, optimistic conflict detection, pessimistic locking, atomic multi-collection commits, and persisted idempotency keys.</p>
              </a>
              <a href="#backups-recovery" class="feature-card" data-page="backups-recovery">
                <h4>Backups &amp; 3-Stage Recovery</h4>
                <p>Encrypted full &amp; incremental snapshots, verification, retention, and non-destructive WAL &rarr; Repair &rarr; Verified Restore recovery.</p>
              </a>
            </div>
          `,
        },
        {
          id: 'quick-start',
          heading: 'Quick Start (TS, ESM & CommonJS)',
          html: `<p>KitDB ships dual CommonJS (<code>.cjs</code>), ESM (<code>.mjs</code>), and TypeScript declaration (<code>.d.ts</code> / <code>.d.mts</code>) builds.</p>`,
          tabs: [
            {
              label: 'TypeScript',
              lang: 'ts',
              code: `import { KitDB, Schema, Decimal128, type InferSchemaType } from 'kitdb';

const db = await KitDB.connect({
  database: {
    provider: 'local',
    path: './Vensale data',
    auth: { username: 'admin', password: process.env.DB_PASSWORD! },
    backup: { provider: 'filesystem', path: './Vensale data_backup' },
  },
  storage: {
    provider: 'local',
    path: './Vensale data/objects',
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

const bucket = db.storage.bucket('products');
const img = await bucket.upload('./coca-cola.jpg');

const cola = await Product.create({
  name: '  Coca-Cola 50cl  ',
  sku: 'coke-50',
  price: Decimal128.fromString('900.00'),
  image: bucket.ref(img.objectId),
});

console.log(cola._id, cola.sku, cola.price.toString());
await db.close();`,
            },
            {
              label: 'JavaScript (ESM)',
              lang: 'js',
              code: `import kitdb, { KitDB, Schema } from 'kitdb';

const db = await KitDB.connect({
  database: { provider: 'local', path: './my-app-data' },
});

const User = db.model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
}, { timestamps: true }));

const ada = await User.create({ name: 'Ada', email: 'ADA@KITDB.DEV' });
const found = await User.findOne({ email: 'ada@kitdb.dev' }).lean();
console.log(found);

await db.close();`,
            },
            {
              label: 'JavaScript (CommonJS)',
              lang: 'js',
              code: `const kitdb = require('kitdb');
const { KitDB, Schema } = kitdb;

async function main() {
  const db = await KitDB.connect({
    database: { provider: 'local', path: './my-app-data' },
  });

  const Product = db.model('Product', new Schema({
    name: { type: String, required: true },
    price: { type: Number, min: 0 },
  }));

  const p = await Product.create({ name: 'Bread', price: 1200 });
  console.log(p._id, p.name);

  await db.close();
}

main();`,
            },
          ],
        },
      ],
    },

    connection: {
      eyebrow: 'Core Database',
      title: 'Connection & Providers',
      lead: 'Connect to KitDB\'s embedded local LSM engine or directly to MongoDB or PostgreSQL through a single unified KitDB.connect() API.',
      sections: [
        {
          id: 'connect-api',
          heading: 'KitDB.connect({ database, storage })',
          html: `<p>The recommended entry point configures both structured database access and independent object storage.</p>`,
          code: {
            lang: 'ts',
            code: `const db = await KitDB.connect({
  database: {
    provider: 'local',              // 'local' | 'mongodb' | 'postgresql'
    path: './Vensale data',         // Required for 'local'
    auth: {
      username: 'admin',
      password: process.env.DB_PASSWORD!,
    },
    durability: 'durable',          // 'fast' | 'balanced' | 'durable'
    sync: {
      provider: 'mongodb',          // 'mongodb' | 'postgresql' | 'filesystem'
      uri: process.env.MONGODB_URI,
      interval: 5000,               // Background sync interval (ms)
    },
    backup: {
      provider: 'filesystem',       // 'filesystem' | 'gcs' | 's3' | 'mongodb' | 'postgresql'
      path: './Vensale data_backup',
    },
  },
  storage: {
    provider: 'local',              // 'local' | 'gcs' | 's3'
    path: './Vensale data/objects',
    backup: {
      provider: 'gcs',              // ONLY 'filesystem' | 'gcs' | 's3'
      bucket: 'vensale-objects',
    },
    images: {
      format: 'webp',
      quality: 82,
      generateThumbnail: false,
    },
  },
});`,
          },
        },
        {
          id: 'provider-matrix',
          heading: 'Provider Validation Matrix',
          html: `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr><th>Option</th><th>local</th><th>mongodb</th><th>postgresql</th></tr>
                </thead>
                <tbody>
                  <tr><td><code>provider</code></td><td>Required</td><td>Required</td><td>Required</td></tr>
                  <tr><td><code>path</code></td><td><strong>Required</strong></td><td>Ignored (warning)</td><td>Ignored (warning)</td></tr>
                  <tr><td><code>uri</code></td><td>Ignored (warning)</td><td><strong>Required</strong></td><td><strong>Required</strong></td></tr>
                  <tr><td><code>auth</code></td><td>Protects local DB via Auth Vault &amp; envelope encryption</td><td>Optional if URI already has credentials</td><td>Optional if URI already has credentials</td></tr>
                  <tr><td><code>recoveryKey</code></td><td>Unlocks protected local DB if password is lost</td><td>N/A</td><td>N/A</td></tr>
                  <tr><td><code>sync</code></td><td>Optional background replication</td><td>Ignored (warning)</td><td>Ignored (warning)</td></tr>
                  <tr><td><code>backup</code></td><td>Optional managed backup destination</td><td>Ignored (warning)</td><td>Ignored (warning)</td></tr>
                </tbody>
              </table>
            </div>
            <div class="callout tip"><strong>Warnings:</strong> Non-fatal config mismatches are collected on <code>db.configWarnings</code>. You can also call <code>validateConnectionConfig(config)</code> standalone.</div>
          `,
        },
        {
          id: 'remote-providers',
          heading: 'Direct MongoDB & PostgreSQL Connections',
          html: `<p>When connecting directly to MongoDB or PostgreSQL, KitDB does not require duplicate credentials if your URI already includes them.</p>`,
          code: {
            lang: 'ts',
            code: `// Direct MongoDB
const mongoDb = await KitDB.connect({
  database: {
    provider: 'mongodb',
    uri: process.env.MONGODB_URI!,
    database: 'vensale',
  },
});

// Direct PostgreSQL (with separate auth merged when URI has no credentials)
const pgDb = await KitDB.connect({
  database: {
    provider: 'postgresql',
    uri: 'postgresql://db.example.com:5432/vensale?sslmode=require',
    auth: {
      username: process.env.POSTGRES_USERNAME!,
      password: process.env.POSTGRES_PASSWORD!,
    },
  },
});`,
          },
        },
        {
          id: 'lifecycle-methods',
          heading: 'Lifecycle, Singleton & Lock Methods',
          html: `
            <div class="method-item">
              <div class="method-sig">KitDB.connect(config: KitDBConnectConfig): Promise&lt;KitDB&gt;</div>
              <p class="method-desc">Validates configuration, unlocks auth vault if configured, opens database &amp; object storage, and starts managed background workers.</p>
            </div>
            <div class="method-item">
              <div class="method-sig">new KitDB(location?: string, options?: KitDBOptions)</div>
              <p class="method-desc">Direct multi-instance constructor. Pass <code>':memory:'</code> for an ephemeral in-memory database. Follow with <code>await db.open()</code>.</p>
            </div>
            <div class="method-item">
              <div class="method-sig">kitdb.connect(configOrPath, options?) / kitdb.disconnect() / kitdb.model(name, schema?) / kitdb.getConnection()</div>
              <p class="method-desc">Mongoose-style global singleton helpers. Models can be registered before calling <code>connect()</code>.</p>
            </div>
            <div class="method-item">
              <div class="method-sig">await db.lock() / await db.unlock(creds | { recoveryKey })</div>
              <p class="method-desc">Stops workers, closes engine, and zeroizes all in-memory keys; <code>unlock()</code> re-derives purpose keys and reopens the database.</p>
            </div>
            <div class="method-item">
              <div class="method-sig">await db.close() / await db.dropDatabase() / await db.destroy()</div>
              <p class="method-desc"><code>close()</code> gracefully stops workers, aborts active transactions, zeroizes keys, and flushes WAL. <code>destroy()</code> deletes all database files on disk.</p>
            </div>
          `,
        },
      ],
    },

    'storage-engine': {
      eyebrow: 'Core Database',
      title: 'Storage Engine & Low-Level KV API',
      lead: 'KitDB compiles its rebranded C++ LevelDB LSM-tree core directly into a Node-API addon (kitdb_native.node) with non-blocking async workers, snapshots, durability policies, and a hardened WAL fallback.',
      sections: [
        {
          id: 'engines-durability',
          heading: 'Engines & Durability Policies',
          html: `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Option</th><th>Values</th><th>Details</th></tr></thead>
                <tbody>
                  <tr><td><code>engine</code></td><td><code>'auto'</code> | <code>'native'</code> | <code>'file'</code> | <code>'memory'</code></td><td><code>'native'</code> uses C++ <code>kitdb_native.node</code>. In production (<code>NODE_ENV=production</code>) or when <code>allowFallback: false</code>, silent fallback to <code>'file'</code> is blocked.</td></tr>
                  <tr><td><code>durability</code></td><td><code>'fast'</code> | <code>'balanced'</code> | <code>'durable'</code></td><td><code>'fast'</code>: OS-buffered; <code>'balanced'</code>: periodic background fsync (500ms); <code>'durable'</code>: fsync on every write/commit.</td></tr>
                </tbody>
              </table>
            </div>
          `,
        },
        {
          id: 'kv-methods',
          heading: 'Key-Value, Async, Snapshot & Maintenance Methods',
          html: `
            <div class="method-item"><div class="method-sig">db.put(key: string, value: string, sync?: boolean): void</div><p class="method-desc">Writes a key-value pair synchronously.</p></div>
            <div class="method-item"><div class="method-sig">db.get(key: string): string | null</div><p class="method-desc">Reads a value by exact key, returning <code>null</code> if not found.</p></div>
            <div class="method-item"><div class="method-sig">db.del(key: string, sync?: boolean): void</div><p class="method-desc">Deletes a key synchronously.</p></div>
            <div class="method-item"><div class="method-sig">db.batch(ops: BatchOp[], sync?: boolean) / await db.batchAsync(ops, sync?)</div><p class="method-desc">Executes an atomic WriteBatch of <code>{ type: 'put' | 'del', key, value? }</code> operations. <code>batchAsync</code> runs on the libuv threadpool without blocking the event loop.</p></div>
            <div class="method-item"><div class="method-sig">db.scan(options?: ScanOptions) / await db.scanAsync(options?)</div><p class="method-desc">Sorted range/prefix scan supporting <code>{ prefix, gte, gt, lte, lt, limit, reverse, verifyChecksums }</code>.</p></div>
            <div class="method-item"><div class="method-sig">db.createSnapshot(): StorageSnapshot</div><p class="method-desc">Captures a consistent point-in-time snapshot with <code>snap.get(k)</code>, <code>snap.scan(opts)</code>, and <code>snap.release()</code>.</p></div>
            <div class="method-item"><div class="method-sig">db.verifyIntegrity() / db.repair() / db.compactRange(start?, end?) / await db.compactRangeAsync(start?, end?)</div><p class="method-desc">Verifies checksums across every SSTable/WAL record, repairs damaged metadata, and triggers manual LSM compaction.</p></div>
            <div class="method-item"><div class="method-sig">db.stats() / KitDB.isNativeAvailable() / KitDB.nativeVersion()</div><p class="method-desc">Reports disk bytes, file count, approximate memory bytes, LSM level stats, and compaction counts.</p></div>
          `,
          code: {
            lang: 'ts',
            code: `await db.batchAsync([
  { type: 'put', key: 'k:1', value: 'alpha' },
  { type: 'put', key: 'k:2', value: 'beta' },
], true);

const snap = db.createSnapshot();
db.put('k:1', 'updated');
console.log(snap.get('k:1')); // 'alpha' (isolated snapshot!)
snap.release();

await db.compactRangeAsync();
console.log(db.verifyIntegrity()); // { ok: true, keysVerified: 2 }
console.log(db.stats());`,
          },
        },
      ],
    },

    schemas: {
      eyebrow: 'ODM & Schemas',
      title: 'Schemas & Zod Rules',
      lead: 'Write schemas with familiar Mongoose syntax — KitDB compiles every field, constraint, transform, and custom validator into a real Zod z.ZodObject under the hood.',
      sections: [
        {
          id: 'schema-example',
          heading: 'Defining a Schema',
          html: `<p>Pass Mongoose shorthand types, rich field rule objects, nested schemas, or raw Zod schemas directly.</p>`,
          code: {
            lang: 'ts',
            code: `import { Schema, z, type InferSchemaType } from 'kitdb';

const userDef = {
  firstName: { type: String, required: [true, 'First name required'], trim: true, minlength: 2 },
  lastName: { type: String, required: true, trim: true },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    zod: (s) => (s as z.ZodString).email('Invalid email'),
  },
  password: { type: String, required: true, select: false },
  nationalId: { type: String, encrypt: true }, // AES-256-GCM field encryption
  age: { type: Number, min: 13, max: 120, default: 18, index: true },
  balance: { type: Schema.Types.Decimal128, default: '0.00', min: 0 },
  role: { type: String, enum: ['admin', 'cashier', 'customer'], default: 'customer' },
  code: { type: String, uppercase: true, match: [/^[A-Z]{3}-\\d{3}$/, 'Bad code'] },
  tags: [String],
  website: z.string().url().optional(), // Raw Zod field
  org: { type: Schema.Types.ObjectId, ref: 'Organization' },
} as const;

type IUser = InferSchemaType<typeof userDef>;
const userSchema = new Schema<IUser>(userDef, {
  timestamps: true,
  strict: true,      // true (strip) | 'throw' (reject unknown) | false (passthrough)
  schemaVersion: 1,
});`,
          },
        },
        {
          id: 'field-types',
          heading: 'Supported Types & Field Rules',
          html: `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Rule</th><th>Type</th><th>Behavior</th></tr></thead>
                <tbody>
                  <tr><td><code>type</code></td><td><code>String</code>, <code>Number</code>, <code>Boolean</code>, <code>Date</code>, <code>BigInt</code>, <code>Buffer</code>, <code>Schema.Types.Decimal128</code>, <code>Schema.Types.ObjectId</code>, <code>Schema.Types.Mixed</code>, <code>Array</code>, <code>Map</code>, nested <code>Schema</code>, or <code>z.ZodType</code></td><td>Base type compiled into Zod</td></tr>
                  <tr><td><code>required</code></td><td><code>boolean | [boolean, string]</code></td><td>Rejects <code>undefined</code>, <code>null</code>, and <code>''</code> (for strings)</td></tr>
                  <tr><td><code>default</code></td><td><code>T | (() =&gt; T)</code></td><td>Static default or per-document factory</td></tr>
                  <tr><td><code>unique</code> / <code>index</code></td><td><code>boolean</code></td><td>Atomic unique constraint (<code>E11000</code>) or secondary lookup index</td></tr>
                  <tr><td><code>min</code> / <code>max</code></td><td><code>number | Date | [val, string]</code></td><td>Bounds for <code>Number</code>, <code>Date</code>, and <code>Decimal128</code></td></tr>
                  <tr><td><code>minlength</code> / <code>maxlength</code></td><td><code>number | [number, string]</code></td><td>String length bounds</td></tr>
                  <tr><td><code>enum</code></td><td><code>unknown[] | { values, message? }</code></td><td>Whitelist validation</td></tr>
                  <tr><td><code>match</code></td><td><code>RegExp | [RegExp, string]</code></td><td>Regex validation</td></tr>
                  <tr><td><code>trim</code> / <code>lowercase</code> / <code>uppercase</code></td><td><code>boolean</code></td><td>Pre-validation string normalization</td></tr>
                  <tr><td><code>validate</code></td><td><code>fn | { validator, message } | Array</code></td><td>Custom Zod <code>.superRefine()</code> validators</td></tr>
                  <tr><td><code>immutable</code></td><td><code>boolean</code></td><td>Blocks updates after initial insert</td></tr>
                  <tr><td><code>select</code></td><td><code>boolean</code></td><td>Set <code>false</code> to hide by default; reveal via <code>.select('+field')</code></td></tr>
                  <tr><td><code>encrypt</code></td><td><code>boolean</code></td><td>Encrypts string at rest with dedicated <code>fieldKey</code></td></tr>
                  <tr><td><code>ref</code> / <code>alias</code></td><td><code>string</code></td><td>Model name for <code>.populate()</code> / property alias</td></tr>
                  <tr><td><code>zod</code></td><td><code>z.ZodType | ((zSchema) =&gt; z.ZodType)</code></td><td>Direct Zod schema override or refinement</td></tr>
                </tbody>
              </table>
            </div>
          `,
        },
        {
          id: 'schema-methods',
          heading: 'Schema Methods, Virtuals, Indexes & Hooks',
          html: `
            <div class="method-item"><div class="method-sig">schema.toZod() / schema.zodSchema</div><p class="method-desc">Returns the compiled underlying <code>z.ZodObject</code> for direct reuse in API validation (Express, Fastify, tRPC, etc.).</p></div>
            <div class="method-item"><div class="method-sig">schema.validateSync(data, modelName?) / await schema.validate(data, modelName?)</div><p class="method-desc">Validates and coerces a plain object via Zod, throwing <code>KitValidationError</code> (with both Mongoose <code>.errors</code> and raw <code>.zodError</code>).</p></div>
            <div class="method-item"><div class="method-sig">schema.add(fields) / schema.path(name)</div><p class="method-desc">Extends the schema and recompiles Zod, or inspects a path's rule config.</p></div>
            <div class="method-item"><div class="method-sig">schema.index(fields, { unique?, sparse?, name? })</div><p class="method-desc">Defines single or compound unique/secondary indexes (e.g. <code>schema.index({ tenant: 1, sku: 1 }, { unique: true })</code>).</p></div>
            <div class="method-item"><div class="method-sig">schema.virtual(name).get(fn).set(fn)</div><p class="method-desc">Defines computed properties accessible on hydrated documents and optionally in <code>toObject({ virtuals: true })</code>.</p></div>
            <div class="method-item"><div class="method-sig">schema.method(name, fn) / schema.static(name, fn) / schema.plugin(fn, opts?)</div><p class="method-desc">Attaches instance methods to documents, static methods to models, or reusable schema plugins.</p></div>
            <div class="method-item"><div class="method-sig">schema.pre(event, fn) / schema.post(event, fn)</div><p class="method-desc">Middleware hooks for <code>'validate' | 'save' | 'updateOne' | 'deleteOne' | 'find' | 'findOne'</code> (supports both async functions and <code>next()</code> callbacks).</p></div>
          `,
        },
      ],
    },

    'models-crud': {
      eyebrow: 'ODM & Schemas',
      title: 'Models, Documents & CRUD',
      lead: 'Register models with db.model(name, schema) and perform full CRUD, population, and index management — with automatic pre-commit _id generation.',
      sections: [
        {
          id: 'model-crud',
          heading: 'Complete Model CRUD Reference',
          html: `
            <p>All model read/write methods accept an optional <code>{ session }</code> parameter for ACID transactions.</p>
            <div class="method-item"><div class="method-sig">new Model(data) / await doc.save({ session? })</div><p class="method-desc">Constructs an unsaved <code>KitDocument</code> and persists it (running validate/save hooks, Zod validation, timestamps, versionKey, and unique indexes).</p></div>
            <div class="method-item"><div class="method-sig">await Model.create(doc | docs[], { session? }) / await Model.insertMany(docs[], { session? })</div><p class="method-desc">Validates and inserts one or many documents, auto-generating 24-hex ObjectId <code>_id</code>s when not supplied.</p></div>
            <div class="method-item"><div class="method-sig">Model.find(filter?, projection?, options?) / Model.findOne(...) / Model.findById(id, ...)</div><p class="method-desc">Returns a chainable, awaitable <code>KitQuery</code>. <code>findById</code> and unique/indexed equalities use O(1)/indexed lookups.</p></div>
            <div class="method-item"><div class="method-sig">await Model.updateOne(filter, update, { upsert?, runValidators?, session? }) / Model.updateMany(...) / Model.replaceOne(...)</div><p class="method-desc">Updates documents using MongoDB operators or plain objects, re-validates via Zod, and atomically updates indexes and ChangeLog.</p></div>
            <div class="method-item"><div class="method-sig">await Model.findOneAndUpdate(filter, update, options?) / Model.findByIdAndUpdate(id, update, options?)</div><p class="method-desc">Supports <code>{ new: true, returnDocument: 'after', upsert, runValidators, sort, projection, lean, session }</code>.</p></div>
            <div class="method-item"><div class="method-sig">await Model.deleteOne(filter, { session? }) / Model.deleteMany(filter?, { session? }) / Model.findByIdAndDelete(id) / Model.findOneAndDelete(filter)</div><p class="method-desc">Removes matching documents, cleans up all index entries, and appends deletion tombstones to the ChangeLog.</p></div>
            <div class="method-item"><div class="method-sig">await Model.countDocuments(filter?, { session? }) / Model.estimatedDocumentCount() / Model.exists(filter) / Model.distinct(field, filter?)</div><p class="method-desc">Fast counting, existence checks, and distinct field value queries.</p></div>
            <div class="method-item"><div class="method-sig">await Model.rebuildIndexes() / await Model.verifyIndexes() / Model.indexStats() / await Model.drop()</div><p class="method-desc">Rebuilds indexes from stored documents, audits missing/orphaned index keys, reports index hit vs scan ratios, or drops the collection.</p></div>
          `,
        },
        {
          id: 'document-api',
          heading: 'KitDocument Instance Methods',
          html: `<p>Non-<code>.lean()</code> results return hydrated <code>KitDocument</code> instances with direct field access, virtuals, and custom methods:</p>`,
          code: {
            lang: 'ts',
            code: `const user = new User({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@kit.dev', password: 'pw' });
user.isNew;                    // true
user.set('profile.city', 'London');
user.get('profile.city');      // 'London'
user.isModified('profile');    // true
user.markModified('tags');
user.modifiedPaths();          // ['firstName', ...]

user.validateSync();
await user.validate();
await user.save();
await user.populate('org', 'name');
const plain = user.toObject({ virtuals: true });
const json = user.toJSON({ virtuals: true });
await user.deleteOne();`,
          },
        },
      ],
    },

    'queries-operators': {
      eyebrow: 'ODM & Schemas',
      title: 'Queries, Operators & Cursors',
      lead: 'Chainable Mongoose-style KitQuery builder with full MongoDB query & update operators, keyset pagination, and non-blocking async cursors.',
      sections: [
        {
          id: 'query-builder',
          heading: 'Chainable KitQuery Methods',
          html: `<p>Every <code>KitQuery</code> is both directly <code>await</code>-able and executable via <code>.exec()</code>:</p>`,
          code: {
            lang: 'ts',
            code: `const users = await User.find({ role: 'admin' })
  .where('age').gte(18).lte(65)
  .sort({ age: -1, firstName: 1 })      // or string: '-age firstName'
  .skip(0)
  .limit(25)
  .select('firstName email +password')  // '+' reveals select:false fields
  .populate('org', 'name')              // single or array ref population
  .session(session)
  .lean();

// Keyset pagination (stable under concurrent inserts)
const nextPage = await User.find().after(lastId).sort('_id').limit(25);
const prevPage = await User.find().before(firstId).sort('_id').limit(25);

// Async cursor iteration (yields to event loop between batches)
for await (const doc of User.find({ active: true }).cursor(100)) {
  console.log(doc.email);
}`,
          },
        },
        {
          id: 'operators-table',
          heading: 'Supported Query & Update Operators',
          html: `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Category</th><th>Operators</th></tr></thead>
                <tbody>
                  <tr><td>Comparison</td><td><code>$eq</code>, <code>$ne</code>, <code>$gt</code>, <code>$gte</code>, <code>$lt</code>, <code>$lte</code>, <code>$in</code>, <code>$nin</code></td></tr>
                  <tr><td>Logical</td><td><code>$and</code>, <code>$or</code>, <code>$nor</code>, <code>$not</code></td></tr>
                  <tr><td>Element &amp; Evaluation</td><td><code>$exists</code>, <code>$type</code>, <code>$regex</code> (with <code>$options</code>), native <code>RegExp</code></td></tr>
                  <tr><td>Array &amp; Nested</td><td><code>$all</code>, <code>$size</code>, <code>$elemMatch</code>, array membership match, dot-notation (<code>'address.city'</code>)</td></tr>
                  <tr><td>Field Updates</td><td><code>$set</code>, <code>$unset</code>, <code>$setOnInsert</code>, <code>$inc</code>, <code>$mul</code>, <code>$min</code>, <code>$max</code>, <code>$rename</code></td></tr>
                  <tr><td>Array Updates</td><td><code>$push</code> (with <code>$each</code>), <code>$addToSet</code> (with <code>$each</code>), <code>$pull</code>, <code>$pop</code></td></tr>
                </tbody>
              </table>
            </div>
          `,
        },
      ],
    },

    'types-utils': {
      eyebrow: 'ODM & Schemas',
      title: 'ObjectId & Decimal128',
      lead: 'Built-in sortable MongoDB-compatible ObjectIds and exact base-10 Decimal128 arithmetic for monetary precision.',
      sections: [
        {
          id: 'objectid',
          heading: 'ObjectId',
          html: `<p>12-byte (24-character hex) ID layout: 4-byte timestamp + 5-byte process random + 3-byte monotonic counter.</p>`,
          code: {
            lang: 'ts',
            code: `import { ObjectId } from 'kitdb';

const id = new ObjectId();
id.toHexString();            // 24-char lowercase hex
id.getTimestamp();           // Date
id.equals(id.toString());    // true
ObjectId.isValid('6b22...'); // boolean
ObjectId.createFromTime(Math.floor(Date.now() / 1000));`,
          },
        },
        {
          id: 'decimal128',
          heading: 'Decimal128 (Exact Monetary Precision)',
          html: `<p>Backed by arbitrary-precision <code>BigInt</code> unscaled integers + scale so financial math never suffers IEEE-754 float drift, and serializes losslessly in KitDB.</p>`,
          code: {
            lang: 'ts',
            code: `import { Decimal128 } from 'kitdb';

const unit = Decimal128.fromString('19.99');
const subtotal = unit.mul(3);            // Decimal128("59.97")
const tax = subtotal.mul('0.075');       // Decimal128("4.49775")
const grand = subtotal.add(tax);
grand.toFixed(2);                        // "64.47"

Decimal128.fromString('0.10').add('0.20').toString(); // "0.30" (exact!)
unit.sub('5.00');
unit.div('2', 4);
unit.cmp('20.00');                       // -1 | 0 | 1
unit.equals('19.99');                    // true
Decimal128.isValid('123.45');            // true`,
          },
        },
      ],
    },

    transactions: {
      eyebrow: 'Reliability & Data',
      title: 'ACID Transactions & Locks',
      lead: 'Snapshot-isolated multi-collection transactions with optimistic conflict detection, pessimistic locking, automatic rollback, timeouts, and idempotency keys.',
      sections: [
        {
          id: 'with-transaction',
          heading: 'db.withTransaction(fn, options?)',
          html: `<p>Recommended transaction wrapper: handles session setup, commit, rollback on any thrown error, automatic retries on optimistic conflicts, and idempotency deduplication.</p>`,
          code: {
            lang: 'ts',
            code: `const sale = await db.withTransaction(
  async (session) => {
    const item = await Product.findOne({ sku: 'MILK-1L' }, undefined, { session });
    if (!item || item.stock < 3) throw new Error('Out of stock');

    await Product.updateOne({ _id: item._id }, { $inc: { stock: -3 } }, { session });

    const total = item.price.mul(3);
    const receipt = await Sale.create(
      { receiptNo: 'RCP-1001', sku: 'MILK-1L', qty: 3, total },
      { session }
    );
    return { saleId: receipt._id, total: total.toString() };
  },
  {
    lockMode: 'optimistic',           // 'optimistic' (default) | 'pessimistic'
    timeoutMs: 15_000,                // Default: 30000ms
    maxRetries: 3,                    // Auto-retry on KitTransactionConflictError
    idempotencyKey: 'checkout-1001',  // Re-running returns cached result — never double-charges!
    sync: true,                       // Force fsync on commit
  }
);`,
          },
        },
        {
          id: 'pessimistic-manual',
          heading: 'Pessimistic Locking & Manual Sessions',
          html: `
            <div class="method-item"><div class="method-sig">db.startSession(): TransactionSession</div><p class="method-desc">Creates a session with <code>startTransaction(opts?)</code>, <code>lock(resource)</code>, <code>commitTransaction(result?)</code>, <code>abortTransaction()</code>, and <code>endSession()</code>.</p></div>
            <div class="method-item"><div class="method-sig">db.transactions.getIdempotentResult(key) / db.transactions.getStats() / await db.transactions.abortAllActive()</div><p class="method-desc">Inspects committed idempotency results and transaction metrics (<code>active, committed, aborted, conflicts, timeouts, idempotentHits</code>).</p></div>
          `,
          code: {
            lang: 'ts',
            code: `// Pessimistic locking serializes concurrent mutations cleanly
await db.withTransaction(
  async (session) => {
    await session.lock('sku:MILK-1L');
    await Product.updateOne({ sku: 'MILK-1L' }, { $inc: { stock: -1 } }, { session });
  },
  { lockMode: 'pessimistic', lockResources: ['products'], timeoutMs: 10_000 }
);`,
          },
        },
      ],
    },

    migrations: {
      eyebrow: 'Reliability & Data',
      title: 'Schema Migrations',
      lead: 'Version your schemas and run transactional forward (up) and rollback (down) migrations with automatic Zod validation and index rebuilding.',
      sections: [
        {
          id: 'migration-api',
          heading: 'MigrationManager (db.migrations)',
          html: `
            <div class="method-item"><div class="method-sig">db.migrations.register({ model, fromVersion, toVersion, description?, up, down? })</div><p class="method-desc">Registers a forward and optional rollback transformation step.</p></div>
            <div class="method-item"><div class="method-sig">db.migrations.getStoredVersion(modelName) / db.migrations.setStoredVersion(modelName, version)</div><p class="method-desc">Reads or writes the persisted schema version for a collection.</p></div>
            <div class="method-item"><div class="method-sig">await db.migrations.migrate(modelName, targetVersion?) / await db.migrations.rollback(modelName, targetVersion)</div><p class="method-desc">Executes the migration chain inside a transaction, persists the new schema version, and rebuilds all model indexes.</p></div>
          `,
          code: {
            lang: 'ts',
            code: `db.migrations.register({
  model: 'Invoice',
  fromVersion: 1,
  toVersion: 2,
  description: 'Default legacy invoices to NGN currency',
  up: (doc) => ({ ...doc, currency: doc.currency ?? 'NGN' }),
  down: (doc) => { const c = { ...doc }; delete c.currency; return c; },
});

const report = await db.migrations.migrate('Invoice', 2);
console.log(report); // { model: 'Invoice', fromVersion: 1, toVersion: 2, migratedDocuments: 42, appliedSteps: 1 }

await db.migrations.rollback('Invoice', 1);`,
          },
        },
      ],
    },

    'object-storage': {
      eyebrow: 'Reliability & Data',
      title: 'Object Storage & Media Processing',
      lead: 'Independent bucket-based binary storage for images, videos, PDFs, and attachments with magic-byte validation, EXIF stripping, WebP conversion, range streaming, and GCS/S3/Filesystem object backups.',
      sections: [
        {
          id: 'bucket-api',
          heading: 'Bucket API (db.storage.bucket)',
          html: `
            <div class="callout danger"><strong>Strict Backup Rule:</strong> Object storage backups ONLY support <code>'filesystem'</code>, <code>'gcs'</code>, or <code>'s3'</code>. Attempting to configure <code>'mongodb'</code> or <code>'postgresql'</code> as an object backup throws <code>KITDB_INVALID_OBJECT_BACKUP_PROVIDER</code>.</div>
            <div class="method-item"><div class="method-sig">await bucket.upload(filePathOrBuffer, { objectId?, originalName?, processImage?, encrypt? }): Promise&lt;ObjectMetadata&gt;</div><p class="method-desc">Validates file magic bytes, strips EXIF/GPS and converts images to WebP (quality 82, thumbnails off by default), encrypts with dedicated <code>objectKey</code>, and persists metadata.</p></div>
            <div class="method-item"><div class="method-sig">await bucket.get(objectId): Promise&lt;{ metadata, data: Buffer } | null&gt;</div><p class="method-desc">Reads, decrypts, and verifies SHA-256 checksum of an object.</p></div>
            <div class="method-item"><div class="method-sig">bucket.createReadStream(objectId, { start?, end? })</div><p class="method-desc">Returns <code>{ stream, metadata, start, end }</code> for HTTP 206 byte-range video (MP4/MOV/WebM) and large PDF streaming.</p></div>
            <div class="method-item"><div class="method-sig">await bucket.head(objectId) / await bucket.list() / await bucket.delete(objectId) / bucket.ref(objectId)</div><p class="method-desc">Inspects metadata, lists bucket objects, deletes local &amp; remote backup copies, or creates a <code>{ bucket, objectId }</code> document reference.</p></div>
          `,
          code: {
            lang: 'ts',
            code: `const products = db.storage.bucket('products');

// Upload image (EXIF stripped, WebP quality 82, encrypted with objectKey)
const meta = await products.upload('./coca-cola.jpg');
await Product.create({ name: 'Coca-Cola', price: 900, image: products.ref(meta.objectId) });

// Byte-range stream for an MP4 video (stored in original format, no transcoding)
const videos = db.storage.bucket('promos');
const vid = await videos.upload('./promo.mp4');
const { stream, start, end, metadata } = videos.createReadStream(vid.objectId, { start: 0, end: 65535 });

// Run object backup & verify all database -> object references!
const backupReport = await db.storage.runObjectBackup();
const refCheck = await db.verifyObjectReferences();
// Restore a missing local file from GCS/S3/FS backup:
await db.storage.restoreObjectFromBackup('products', meta.objectId);`,
          },
        },
        {
          id: 'media-utils',
          heading: 'Media Utilities & Sync States',
          html: `
            <p>Object sync states tracked per object: <code>'local'</code> | <code>'pending'</code> | <code>'available'</code> | <code>'failed'</code>.</p>
            <p>Exported helpers: <code>detectFileSignature(buf)</code>, <code>processImageBuffer(buf, cfg)</code>, <code>stripJpegMetadata(buf)</code>, <code>stripPngMetadata(buf)</code>, <code>stripWebpMetadata(buf)</code>, and <code>validateObjectBackupConfig(cfg)</code>.</p>
          `,
        },
      ],
    },

    'backups-recovery': {
      eyebrow: 'Reliability & Data',
      title: 'Backups & 3-Stage Crash Recovery',
      lead: 'Consistent full & incremental database backups with gzip/brotli compression, AES-256-GCM encryption, retention policies, 5 backup destinations, and non-destructive 3-stage crash recovery.',
      sections: [
        {
          id: 'managed-backups',
          heading: 'Managed Database Backups (db.managedBackup)',
          html: `
            <p>Supports 5 database backup destinations: <code>filesystem</code>, <code>gcs</code>, <code>s3</code>, <code>mongodb</code>, and <code>postgresql</code>. For filesystem backups, KitDB automatically uses <code>&lt;dbName&gt;_backup/</code> with <code>manifest.json</code>, <code>latest/</code>, and <code>snapshots/YYYY-MM-DD_HHMMSS/</code>, verifying every snapshot before updating <code>latest/</code>.</p>
          `,
          code: {
            lang: 'ts',
            code: `// Trigger an immediate managed snapshot
const { manifest, snapshotDir } = await db.managedBackup!.runManagedBackup({ type: 'full' });

// Low-level BackupManager (db.backups) for custom full + incremental chains
const full = await db.backups.createBackup({
  destination: 'E:/pos-backups',
  type: 'full',
  compress: 'gzip',
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-1' },
});

const inc = await db.backups.createBackup({
  destination: 'E:/pos-backups',
  type: 'incremental',
  compress: 'brotli',
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-1' },
});

// Verify, apply retention (protects full parents of retained incrementals), and restore
db.backups.verifyBackup(\`E:/pos-backups/\${inc.backupId}\`, { encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-1' } });
db.backups.applyRetention('E:/pos-backups', { maxBackups: 14, keepFullBackups: 2 });
await db.backups.restoreBackup(\`E:/pos-backups/\${inc.backupId}\`, './restored-db', {
  encryption: { key: process.env.BACKUP_KEY!, keyId: 'bkp-1' },
  overwrite: true,
});`,
          },
        },
        {
          id: 'recovery-stages',
          heading: 'Non-Destructive 3-Stage Recovery (db.recovery)',
          html: `
            <ol>
              <li><strong>Stage 1 — WAL Recovery:</strong> Reopens database, replays WAL, verifies integrity without discarding committed data.</li>
              <li><strong>Stage 2 — Repair &amp; Index Rebuild:</strong> Repairs engine metadata and rebuilds every model's indexes.</li>
              <li><strong>Stage 3 — Verified Snapshot Restore</strong> (explicit opt-in only): Copies damaged DB to <code>&lt;dbPath&gt;_damaged_&lt;timestamp&gt;/</code> for diagnostics before restoring from a verified backup.</li>
            </ol>
          `,
          code: {
            lang: 'ts',
            code: `const report = await db.recovery.recover({
  allowSnapshotRestore: true, // Default: false (never triggered automatically by health monitor!)
  backupPath: db.managedBackup?.getLatestLocalSnapshotPath() ?? undefined,
});
// { recovered: true, stageUsed: 'wal-recovery' | 'repair' | 'snapshot-restore' | 'failed', preservedDamagedPath?, details }`,
          },
        },
      ],
    },

    sync: {
      eyebrow: 'Reliability & Data',
      title: 'External Database Synchronization',
      lead: 'Replicate local KitDB changes to Filesystem, MongoDB, or PostgreSQL using a durable ChangeLog, persistent checkpoints, exponential-backoff retry queues, and bidirectional conflict resolution.',
      sections: [
        {
          id: 'adapters',
          heading: 'Built-In Adapters (Filesystem, MongoDB & PostgreSQL)',
          html: `<p>Register one or more adapters on <code>db.sync</code>, or configure <code>database.sync</code> in <code>KitDB.connect()</code> for automatic background syncing.</p>`,
          code: {
            lang: 'ts',
            code: `import { FilesystemSyncAdapter, MongoSyncAdapter, PostgresSyncAdapter } from 'kitdb';

// 1. Filesystem adapter
db.sync.registerAdapter(new FilesystemSyncAdapter({
  id: 'usb-sync',
  destination: 'E:/vensale-sync',
}));

// 2. MongoDB adapter (collection mapping, _id preservation, TLS verification, tombstones)
db.sync.registerAdapter(new MongoSyncAdapter({
  id: 'hq-mongo',
  url: process.env.MONGODB_URI!,
  database: 'vensale_hq',
  collectionMap: { sales: 'pos_sales' },
  pullCollections: ['products', 'sales'],
  requireTls: true,
}));

// 3. PostgreSQL adapter (JSONB + optional relational columns in transactional batches)
db.sync.registerAdapter(new PostgresSyncAdapter({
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
}));`,
          },
        },
        {
          id: 'sync-methods',
          heading: 'SyncManager & ChangeLog Methods',
          html: `
            <div class="method-item"><div class="method-sig">await db.sync.initialFullSync(adapterId, { collections? })</div><p class="method-desc">Pushes all local documents and advances the checkpoint to the current ChangeLog sequence.</p></div>
            <div class="method-item"><div class="method-sig">await db.sync.push(adapterId, { batchSize?, collections?, maxRetries?, baseBackoffMs?, ignoreBackoff? })</div><p class="method-desc">Drains eligible failed retry-queue entries first, then pushes incremental inserts/updates/tombstone deletes.</p></div>
            <div class="method-item"><div class="method-sig">await db.sync.pull(adapterId, { conflictPolicy?, collections? })</div><p class="method-desc">Pulls remote changes using conflict policy <code>'local-wins' | 'remote-wins' | 'latest-timestamp' | (ctx) =&gt; winner</code>.</p></div>
            <div class="method-item"><div class="method-sig">await db.sync.syncBidirectional(adapterId, opts?)</div><p class="method-desc">Executes pull followed by echo-safe push.</p></div>
            <div class="method-item"><div class="method-sig">db.sync.getCheckpoint(id) / db.sync.getRetryQueue(id) / db.sync.resetCheckpoint(id) / db.changeLog.readSince(seq)</div><p class="method-desc">Inspects sync progress, pending retries, and raw durable ChangeLog events.</p></div>
          `,
        },
      ],
    },

    security: {
      eyebrow: 'Operations & Reference',
      title: 'Security, Auth Vault & Audit Logs',
      lead: 'Defense-in-depth cryptography: scrypt Auth Vault with envelope encryption, HKDF purpose-separated keys, schema field encryption, salted password hashing, strict HS256 JWT, RBAC, and hash-chained audit logs.',
      sections: [
        {
          id: 'crypto-purposes',
          heading: 'Separated Cryptographic Keys',
          html: `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Key / Mechanism</th><th>Purpose</th></tr></thead>
                <tbody>
                  <tr><td><code>LocalAuthVault</code> (scrypt + AES-256-GCM)</td><td>Unwraps random 256-bit Master DEK using local DB password or recovery key</td></tr>
                  <tr><td><code>databaseKey</code></td><td>Encrypts local database records at rest (<code>EncryptedStorageEngine</code>)</td></tr>
                  <tr><td><code>objectKey</code></td><td>Encrypts stored binary objects independently of database records</td></tr>
                  <tr><td><code>backupKey</code></td><td>Encrypts managed database backup snapshots</td></tr>
                  <tr><td><code>fieldKey</code></td><td>Encrypts schema fields declared with <code>encrypt: true</code></td></tr>
                  <tr><td><code>jwtKey</code></td><td>Signs &amp; verifies HS256 tokens via <code>KitJwt</code> (rejects <code>alg: 'none'</code> &amp; sensitive payloads)</td></tr>
                  <tr><td><code>hashPassword</code> / <code>verifyPassword</code></td><td>Salted + optionally peppered scrypt hashing for application user accounts</td></tr>
                </tbody>
              </table>
            </div>
          `,
          code: {
            lang: 'ts',
            code: `import { hashPassword, verifyPassword, validateExternalTlsUrl } from 'kitdb';

// Application user password hashing
const hash = hashPassword('user-secret', { pepper: process.env.PEPPER });
verifyPassword('user-secret', hash, { pepper: process.env.PEPPER }); // true

// Strict HS256 JWT (auto-initialized on db.jwt when local auth vault is enabled)
const token = db.jwt!.sign({ userId: 'u_1', role: 'cashier' }, { expiresInSeconds: 3600 });
const claims = db.jwt!.verify(token);

// Online encryption key rotation
db.rotateEncryptionKey('v2', process.env.NEW_DB_KEY!);

// Encrypted credential store
const creds = db.createCredentialStore(process.env.CRED_MASTER_KEY!);
creds.set('mongo_hq', process.env.MONGODB_URI!);
const uri = creds.get('mongo_hq');

// Role-based Access Control & tamper-evident SHA-256 hash-chained audit log
db.accessControl.enable({ id: 'admin-1', roles: ['admin'] });
db.audit.record('pos.refund', 'success', { receiptNo: 'RCP-1001' }, 'sales');
console.log(db.audit.verifyChain()); // { valid: true, entriesChecked: 3 }`,
          },
        },
      ],
    },

    'workers-monitoring': {
      eyebrow: 'Operations & Reference',
      title: 'Background Workers, Health & Benchmarks',
      lead: 'Independent worker lifecycles, comprehensive health diagnostics, live latency/resource metrics, and built-in workload benchmarking.',
      sections: [
        {
          id: 'workers',
          heading: 'BackgroundWorkerManager (db.workers)',
          html: `
            <p>Manages <code>'db-sync'</code>, <code>'db-backup'</code>, <code>'object-backup'</code>, <code>'health-monitor'</code>, and custom workers with non-overlapping concurrency, retries, diagnostics, and graceful shutdown.</p>
          `,
          code: {
            lang: 'ts',
            code: `db.workers.register({
  name: 'nightly-rollup',
  intervalMs: 60_000,
  maxRetries: 2,
  task: async () => { /* run background job */ },
});
db.workers.start('nightly-rollup');
await db.workers.runNow('db-sync');
console.log(db.workerStatuses());`,
          },
        },
        {
          id: 'health-bench',
          heading: 'Health Checks, Metrics & Benchmarks',
          html: `
            <div class="method-item"><div class="method-sig">db.healthCheck({ verifyIntegrity?: boolean }): HealthCheckReport</div><p class="method-desc">Returns <code>status</code> (<code>'healthy' | 'degraded' | 'unhealthy'</code>), storage stats, write probe, disk capacity, worker statuses, transaction stats, and live metrics.</p></div>
            <div class="method-item"><div class="method-sig">db.metrics.snapshot() / db.metrics.reset()</div><p class="method-desc">Reports read/write/delete latency percentiles (min/avg/p95/max), index hit ratio, backup/restore MB/s, sync throughput, recent errors, and Node.js memory/CPU usage.</p></div>
            <div class="method-item"><div class="method-sig">await db.benchmark({ records?, batchSize?, concurrentWorkers? }): Promise&lt;BenchmarkReport&gt;</div><p class="method-desc">Measures sequential writes, async batch writes, point reads, and concurrent mixed read/writes, then cleans up temporary keys automatically.</p></div>
          `,
          code: {
            lang: 'ts',
            code: `const health = db.healthCheck({ verifyIntegrity: true });
console.log(health.status, health.checks);

const bench = await db.benchmark({ records: 500, batchSize: 50, concurrentWorkers: 4 });
console.log(bench);`,
          },
        },
      ],
    },

    'errors-exports': {
      eyebrow: 'Operations & Reference',
      title: 'Errors & Full Package Exports',
      lead: 'Every structured KitDB error class and top-level export available in ESM, CommonJS, and TypeScript.',
      sections: [
        {
          id: 'errors-table',
          heading: 'Error Classes',
          html: `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Class</th><th>Code</th><th>When Thrown</th></tr></thead>
                <tbody>
                  <tr><td><code>KitDBError</code></td><td><code>KITDB_*</code></td><td>Base class for storage, config, locking, and engine enforcement errors</td></tr>
                  <tr><td><code>KitValidationError</code></td><td><code>KITDB_VALIDATION_ERROR</code></td><td>Zod schema validation failure (exposes <code>.errors[path]</code> and <code>.zodError</code>)</td></tr>
                  <tr><td><code>KitDuplicateKeyError</code></td><td><code>11000</code></td><td>Unique or compound unique index violation (exposes <code>.keyPattern</code> &amp; <code>.keyValue</code>)</td></tr>
                  <tr><td><code>KitDocumentNotFoundError</code></td><td><code>KITDB_DOCUMENT_NOT_FOUND</code></td><td>Expected document not found</td></tr>
                  <tr><td><code>KitCastError</code></td><td><code>KITDB_CAST_ERROR</code></td><td>Type casting failure</td></tr>
                  <tr><td><code>KitTransactionError</code></td><td><code>KITDB_TRANSACTION_ERROR</code></td><td>Invalid transaction state/lifecycle call</td></tr>
                  <tr><td><code>KitTransactionConflictError</code></td><td><code>KITDB_TX_CONFLICT</code></td><td>Optimistic read-set write conflict or duplicate idempotency key</td></tr>
                  <tr><td><code>KitTransactionTimeoutError</code></td><td><code>KITDB_TX_TIMEOUT</code></td><td>Transaction or pessimistic lock exceeded <code>timeoutMs</code></td></tr>
                  <tr><td><code>KitAccessDeniedError</code></td><td><code>KITDB_ACCESS_DENIED</code></td><td>Missing ACL permission, locked DB, bad credentials, or invalid/expired JWT</td></tr>
                  <tr><td><code>KitBackupError</code></td><td><code>KITDB_BACKUP_ERROR</code></td><td>Backup verification, disk capacity, or restore error</td></tr>
                  <tr><td><code>KitSyncError</code></td><td><code>KITDB_SYNC_ERROR</code></td><td>External adapter connection or sync error</td></tr>
                </tbody>
              </table>
            </div>
          `,
        },
        {
          id: 'exports-list',
          heading: 'All Top-Level Exports',
          html: `<p>Available as named imports (<code>import { ... } from 'kitdb'</code>) and on the default export (<code>const kitdb = require('kitdb')</code>).</p>`,
          code: {
            lang: 'ts',
            code: `import kitdb, {
  // Connection & Core
  KitDB, connect, disconnect, model, getConnection, validateConnectionConfig, mergeUriWithAuth,
  // ODM & Types
  Schema, SchemaTypes, Types, ObjectId, Decimal128, KitDocument, KitQuery, VirtualType, z,
  serializeDoc, deserializeDoc,
  // Engines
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
  AccessController, AuditLogger, validateExternalTlsUrl, BackgroundWorkerManager, MetricsCollector,
  // Errors
  KitDBError, KitValidationError, KitDuplicateKeyError, KitDocumentNotFoundError, KitCastError,
  KitTransactionError, KitTransactionConflictError, KitTransactionTimeoutError,
  KitAccessDeniedError, KitBackupError, KitSyncError,
} from 'kitdb';`,
          },
        },
      ],
    },
  },
};
