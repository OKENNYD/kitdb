# Schemas, Models, Queries & Types

KitDB provides a **Mongoose-like ODM** where every `Schema` is compiled into a real **Zod** schema (`z.ZodObject`) under the hood.

---

## 1. Defining a `Schema`

```ts
import { Schema, z, type InferSchemaType } from 'kitdb';

const userDef = {
  firstName: { type: String, required: [true, 'First name is required'], trim: true, minlength: 2, maxlength: 50 },
  lastName: { type: String, required: true, trim: true },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    zod: (s) => (s as z.ZodString).email('Invalid email address'),
  },
  password: { type: String, required: true, select: false },
  phone: { type: String, encrypt: true }, // Schema-level AES-256-GCM encryption
  age: { type: Number, min: [13, 'Must be 13+'], max: 120, default: 18, index: true },
  balance: { type: Schema.Types.Decimal128, default: '0.00', min: 0 },
  role: { type: String, enum: ['admin', 'cashier', 'customer'], default: 'customer' },
  code: { type: String, uppercase: true, match: [/^[A-Z]{3}-\d{3}$/, 'Invalid format'] },
  tags: [String],
  website: z.string().url().optional(), // Direct Zod type!
  profile: {
    city: String,
    verified: { type: Boolean, default: false },
  },
  organization: { type: Schema.Types.ObjectId, ref: 'Organization' },
} as const;

type IUser = InferSchemaType<typeof userDef>;

const userSchema = new Schema<IUser>(userDef, {
  timestamps: true,
  strict: true,
  schemaVersion: 1,
});
```

### Supported Field Types (`Schema.Types`)

| Type Token | JavaScript / TypeScript Value | Notes |
| --- | --- | --- |
| `String` / `'String'` | `string` | Supports `trim`, `lowercase`, `uppercase`, `minlength`, `maxlength`, `match`, `enum`, `encrypt` |
| `Number` / `'Number'` | `number` | Supports `min`, `max`, `enum` |
| `Boolean` / `'Boolean'` | `boolean` | Strict boolean validation |
| `Date` / `'Date'` | `Date` | Accepts `Date`, ISO strings, or epoch timestamps; lossless persistence; supports `min`/`max` |
| `Schema.Types.Decimal128` / `Decimal128` / `'Decimal128'` | `Decimal128` | Exact base-10 monetary precision (no IEEE-754 drift); supports `min`/`max` |
| `BigInt` / `'BigInt'` | `bigint` | Accepts `bigint`, integer `number`, or digit `string`; lossless persistence |
| `Buffer` / `'Buffer'` | `Buffer` | Binary buffers; lossless persistence |
| `Schema.Types.ObjectId` / `ObjectId` / `'ObjectId'` | `string` (24-char hex) | Accepts `ObjectId` or valid 24-hex string; normalized to lowercase hex |
| `Schema.Types.Mixed` / `Object` / `'Mixed'` | `unknown` | Arbitrary JSON values |
| `Array` / `[Type]` / `[{ ... }]` | `T[]` | Arrays of primitives, sub-schemas, or refs; defaults to `[]` for shorthand `[Type]` |
| `Map` / `'Map'` | `Record<string, unknown>` | Key-value object maps |
| Nested `Schema` or plain object `{ ... }` | Nested object | Compiled recursively into nested `z.ZodObject` |
| Any `z.ZodType` (e.g. `z.string().email()`) | `z.infer<typeof field>` | Used directly inside the compiled Zod schema |

### All Supported Field Rules

| Rule | Type | Description |
| --- | --- | --- |
| `type` | Type token / Schema / Zod | Field data type (required in options object) |
| `required` | `boolean \| [boolean, string]` | Rejects `undefined`, `null`, and empty string `''` (for strings) with optional custom error message |
| `default` | `T \| (() => T)` | Static value or factory function evaluated per document |
| `unique` | `boolean` | Enforces uniqueness via atomic index; throws `KitDuplicateKeyError` (code `11000`) |
| `index` | `boolean` | Creates secondary index for O(log N) equality lookups |
| `min` / `max` | `number \| Date \| [val, string]` | Lower/upper bounds for `Number`, `Date`, and `Decimal128` |
| `minlength` / `minLength` | `number \| [number, string]` | Minimum string length |
| `maxlength` / `maxLength` | `number \| [number, string]` | Maximum string length |
| `enum` | `unknown[] \| { values, message? }` | Restricts value to allowed list |
| `match` | `RegExp \| [RegExp, string]` | Regex validation for strings |
| `trim` / `lowercase` / `uppercase` | `boolean` | String transforms applied before validation |
| `validate` | `fn \| { validator, message } \| Array<...>` | Custom synchronous validator(s) compiled into Zod `.superRefine()` |
| `immutable` | `boolean` | Prevents modifying field after initial document creation |
| `select` | `boolean` | Set `select: false` to hide field by default (e.g. `password`); reveal with `.select('+password')` |
| `encrypt` | `boolean` | Encrypts string field with AES-256-GCM using the dedicated `fieldKey` before storing |
| `ref` | `string` | Target Model name for `.populate()` |
| `alias` | `string` | Virtual alias mapping to the real field path |
| `zod` | `z.ZodType \| ((zSchema) => z.ZodType)` | Direct Zod override or refinement callback (e.g. `zod: (s) => s.email()`) |

### `SchemaOptions`

| Option | Default | Description |
| --- | --- | --- |
| `timestamps` | `false` | `true` adds `createdAt` & `updatedAt`, or `{ createdAt?: string \| boolean, updatedAt?: string \| boolean }` |
| `strict` | `true` | `true` strips unknown keys (Zod `.strip()`), `'throw'` rejects unknown keys (Zod `.strict()`), `false` keeps them (Zod `.passthrough()`) |
| `collection` | pluralized model name | Custom collection name |
| `versionKey` | `'__v'` | Auto-incremented document version key, or `false` to disable |
| `schemaVersion` | `1` | Logical schema version used by `db.migrations` |
| `_id` | `true` | Auto-generates MongoDB-compatible 24-hex ObjectId `_id` before commit when omitted |
| `id` | `true` | Exposes virtual string getter `doc.id` returning `String(doc._id)` |
| `toJSON` / `toObject` | `{ virtuals: false }` | Default serialization options for `doc.toJSON()` / `doc.toObject()` |

---

## 2. `Schema` Methods & Middleware

```ts
// Inspect or reuse the compiled Zod schema directly (e.g. in Express/Fastify/tRPC!)
const zodObj = userSchema.toZod(); // also accessible via userSchema.zodSchema or User.zodSchema

// Standalone validation (throws KitValidationError with `.errors` AND `.zodError`)
const clean = userSchema.validateSync(rawInput);
const cleanAsync = await userSchema.validate(rawInput);

// Dynamically extend a schema (recompiles Zod automatically)
userSchema.add({ nickname: String });
const emailRule = userSchema.path('email');

// Compound unique or secondary indexes
userSchema.index({ tenant: 1, sku: 1 }, { unique: true });
userSchema.index({ category: 1, active: 1 });

// Virtual properties
userSchema.virtual('fullName')
  .get(function () { return `${this.firstName} ${this.lastName}`; })
  .set(function (val) {
    const [first, ...rest] = String(val).split(' ');
    this.firstName = first;
    this.lastName = rest.join(' ');
  });

// Instance & Static methods
userSchema.method('greet', function () { return `Hello, ${this.firstName}!`; });
userSchema.static('findByEmail', function (email: string) {
  return this.findOne({ email: email.toLowerCase() });
});

// Middleware hooks: 'validate' | 'save' | 'updateOne' | 'deleteOne' | 'find' | 'findOne'
// Supports both async functions and Mongoose next() callbacks
userSchema.pre('save', async function () { /* mutate `this` before save */ });
userSchema.post('save', function (doc) { /* run after save */ });

// Schema plugins
userSchema.plugin((schema, opts) => {
  schema.add({ tenantId: { type: String, required: true, default: opts.defaultTenant } });
}, { defaultTenant: 'main' });
```

---

## 3. Registering & Using `Model`s

Register a model on a `KitDB` instance (accepts a `Schema` instance OR a plain definition object):

```ts
const User = db.model('User', userSchema);
const Simple = db.model('Simple', { title: String, count: Number });

// Registry helpers
db.getModel('User');       // KitModel | undefined
db.modelNames();           // ['User', 'Simple']
db.listCollections();      // ['users', 'simples']
db.deleteModel('Simple');  // boolean
```

### Complete `Model` Method Reference

All read/write model methods accept an optional `{ session }` for [ACID Transactions](./transactions-and-migrations.md).

#### Create
- `new Model(data)` — Constructs an unsaved `KitDocument` instance (`doc.isNew === true`).
- `await Model.create(doc, { session? })` — Validates via Zod, runs hooks, persists document & indexes.
- `await Model.create(docs[], { session? })` — Creates multiple documents.
- `await Model.insertMany(docs[], { session? })` — Alias for batch creation.

#### Read & Aggregate
- `Model.find(filter?, projection?, options?)` — Returns a chainable, awaitable `KitQuery` resolving to `HydratedDocument[]` (or plain objects with `.lean()`).
- `Model.findOne(filter?, projection?, options?)` — Returns `KitQuery` resolving to `HydratedDocument | null`.
- `Model.findById(id, projection?, options?)` — O(1) primary key lookup returning `KitQuery` resolving to `HydratedDocument | null`.
- `await Model.countDocuments(filter?, { session? })` — Exact count matching `filter`.
- `await Model.estimatedDocumentCount()` — Fast count of all documents in the collection.
- `await Model.exists(filter, { session? })` — Returns `{ _id: string } | null`.
- `await Model.distinct(field, filter?, { session? })` — Returns array of unique values at `field`.
- `await Model.validate(plainObj)` — Runs schema Zod validation without saving.

#### Update
- `await Model.updateOne(filter, update, { upsert?, runValidators?, session? })` — Updates first matching doc; returns `UpdateResult`.
- `await Model.updateMany(filter, update, { upsert?, runValidators?, session? })` — Updates all matching docs.
- `await Model.replaceOne(filter, replacement, { upsert?, runValidators?, session? })` — Replaces entire document (preserving `_id` and `createdAt`).
- `await Model.findOneAndUpdate(filter, update, { new?, returnDocument?, upsert?, runValidators?, sort?, projection?, lean?, session? })`
- `await Model.findByIdAndUpdate(id, update, options?)`

#### Delete
- `await Model.deleteOne(filter, { session? })` — Deletes first match & cleans up indexes/tombstones; returns `{ acknowledged, deletedCount }`.
- `await Model.deleteMany(filter?, { session? })` — Deletes all matching documents.
- `await Model.findOneAndDelete(filter, { sort?, projection?, session? })`
- `await Model.findByIdAndDelete(id, { projection?, session? })`
- `await Model.drop()` — Deletes all documents and index keys for this collection.

#### Index Management & Diagnostics
- `await Model.rebuildIndexes()` — Clears stale index keys and rebuilds all unique, secondary, and compound indexes atomically; returns `{ documentsIndexed, indexEntries }`.
- `await Model.verifyIndexes()` — Audits every document against every index entry; returns `{ ok, collection, documentsChecked, missingEntries, orphanedEntries, details }`.
- `Model.indexStats()` — Returns `{ collection, uniqueIndexes, secondaryIndexes, compoundIndexes, totalIndexEntries, indexHits, collectionScans }`.

---

## 4. `KitDocument` Instance API

Documents returned by `new Model(data)` and non-`.lean()` queries are hydrated `KitDocument` proxies:

```ts
const user = new User({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@kit.dev', password: 'pw' });

user.isNew;                // true before first save, false after
user.set('profile.city', 'London');
user.get('profile.city');  // 'London'
user.isModified('profile');// true
user.markModified('tags');
user.modifiedPaths();      // ['firstName', ...]

user.validateSync();       // Throws KitValidationError if invalid
await user.validate();     // Runs pre/post validate hooks + Zod
await user.save({ session? });
await user.populate('organization', 'name');
await user.deleteOne({ session? });

const plain = user.toObject({ virtuals: true });
const json = user.toJSON({ virtuals: true });
```

---

## 5. `KitQuery` Chainable API, Cursors & Operators

`Model.find()`, `Model.findOne()`, and `Model.findById()` return a `KitQuery` that is directly `await`-able or callable with `.exec()`:

```ts
const results = await User.find({ role: 'admin' })
  .where('age').gte(18).lte(65)
  .sort({ age: -1, firstName: 1 })  // or string syntax: .sort('-age firstName')
  .skip(10)
  .limit(20)
  .select('firstName email +password') // or object: { firstName: 1, email: 1 }
  .populate('organization', 'name')
  .session(session)
  .lean();
```

### Keyset Pagination & Async Cursors

```ts
// Keyset pagination (faster & stable under concurrent inserts)
const page1 = await User.find().sort('_id').limit(25);
const lastId = page1[page1.length - 1]._id;
const page2 = await User.find().after(lastId).sort('_id').limit(25);
const prevPage = await User.find().before(lastId).sort('_id').limit(25);

// Async cursor iteration (yields to event loop between batches)
for await (const user of User.find({ active: true }).cursor(100)) {
  console.log(user.email);
}
```

### Supported Query Filter Operators

- **Comparison**: `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`
- **Logical**: `$and`, `$or`, `$nor`, `$not`
- **Element**: `$exists`, `$type`
- **Evaluation**: `$regex` (with `$options`, e.g. `'i'`) or native `RegExp`
- **Array**: `$all`, `$size`, `$elemMatch`, plus automatic array membership matching (`{ tags: 'js' }`)
- **Nested fields**: Dot-notation (`{ 'profile.city': 'Lagos' }`)

### Supported Update Operators

- `$set`, `$unset`, `$setOnInsert`
- `$inc`, `$mul`, `$min`, `$max`, `$rename`
- `$push` (supports `{ $each: [...] }`), `$addToSet` (supports `{ $each: [...] }`), `$pull`, `$pop` (`1` or `-1`)
- Plain object updates (without `$` keys) automatically behave like `$set`.

---

## 6. `ObjectId` & `Decimal128` Utility Classes

### `ObjectId`

12-byte (24 hex chars) time-sortable MongoDB-compatible ID:

```ts
import { ObjectId } from 'kitdb';

const id = new ObjectId();           // Auto-generated
ObjectId.isValid(id.toHexString());  // true
id.getTimestamp();                   // Creation Date (1-second resolution)
id.equals(id.toString());            // true
ObjectId.createFromTime(Math.floor(Date.now() / 1000));
```

### `Decimal128`

Exact arbitrary-precision base-10 decimal for monetary/POS calculations (zero floating-point rounding errors):

```ts
import { Decimal128 } from 'kitdb';

const price = Decimal128.fromString('19.99');
const tax = price.mul('0.075');      // exact
const total = price.add(tax);
total.toFixed(2);                    // '21.49'
Decimal128.fromString('0.10').add('0.20').toString(); // '0.30'
price.sub('5.00');
price.div('2', 4);
price.cmp('20.00');                  // -1 | 0 | 1
price.equals('19.99');               // true
price.toNumber();                    // 19.99
Decimal128.isValid('123.45');        // true
```
