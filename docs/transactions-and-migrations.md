# Transactions & Schema Migrations

---

## 1. ACID Transaction Management

KitDB's `TransactionManager` provides **snapshot-isolated, atomic multi-collection transactions** with optimistic conflict detection, pessimistic resource locking, timeouts, and persisted **idempotency keys** — designed for POS checkouts, inventory updates, payments, and refunds.

### High-Level API: `db.withTransaction(fn, options?)`

Automatically opens a session, commits on success, rolls back ALL collections on error, retries transient `KitTransactionConflictError`, and deduplicates retries when `idempotencyKey` is supplied:

```ts
import { Decimal128 } from 'kitdb';

const receipt = await db.withTransaction(
  async (session) => {
    const product = await Product.findOne({ sku: 'MILK-1L' }, undefined, { session });
    if (!product || product.stock < 3) {
      throw new Error('Insufficient stock');
    }

    await Product.updateOne(
      { _id: product._id },
      { $inc: { stock: -3 } },
      { session }
    );

    const total = product.price.mul(3);
    const sale = await Sale.create(
      { receiptNo: 'RCP-1001', sku: 'MILK-1L', qty: 3, total },
      { session }
    );

    return { saleId: sale._id, total: total.toString() };
  },
  {
    lockMode: 'optimistic',           // 'optimistic' (default) | 'pessimistic'
    timeoutMs: 15_000,                // Auto-aborts after 15s (default: 30000)
    maxRetries: 3,                    // Auto-retries on conflict (default: 3)
    idempotencyKey: 'checkout-1001',  // Re-running returns cached result safely!
    sync: true,                       // Force fsync on commit
  }
);
```

### Pessimistic Locking

For high-contention resources (like hot inventory SKUs or cash-drawer balances), use `lockMode: 'pessimistic'` with `lockResources`, or call `await session.lock('resource')`:

```ts
await db.withTransaction(
  async (session) => {
    await session.lock('drawer:register-1');
    const drawer = await CashDrawer.findOne({ code: 'register-1' }, undefined, { session });
    await CashDrawer.updateOne(
      { _id: drawer!._id },
      { $inc: { balance: 5000 } },
      { session }
    );
  },
  { lockMode: 'pessimistic', lockResources: ['cashdrawers'], timeoutMs: 10_000 }
);
```

### Low-Level Session API: `db.startSession()`

```ts
const session = db.startSession();
try {
  await session.startTransaction({ lockMode: 'optimistic', timeoutMs: 10_000 });

  await Account.updateOne({ code: 'A' }, { $inc: { balance: -100 } }, { session });
  await Account.updateOne({ code: 'B' }, { $inc: { balance: +100 } }, { session });

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  await session.endSession();
}
```

### `TransactionManager` & `TransactionSession` Reference

| Method / Property | Description |
| --- | --- |
| `db.startSession()` | Creates a new `TransactionSession` |
| `db.withTransaction(fn, opts?)` | Runs `fn(session)` transactionally with auto-commit, auto-rollback, conflict retry, and idempotency |
| `db.transactions.getIdempotentResult(key)` | Returns `{ found: boolean, result? }` for a previously committed idempotency key |
| `db.transactions.getStats()` | Returns `{ active, committed, aborted, conflicts, timeouts, idempotentHits }` |
| `db.transactions.abortAllActive()` | Aborts all active sessions (called automatically on `db.close()`) |
| `session.startTransaction(opts?)` | Begins snapshot-isolated transaction |
| `session.lock(resource)` | Acquires an exclusive pessimistic lock on `resource` until commit/abort |
| `session.commitTransaction(result?)` | Verifies read-set (optimistic), persists idempotency key, flushes atomic WriteBatch |
| `session.abortTransaction()` | Discards all staged writes and releases snapshots & locks |
| `session.endSession()` | Aborts if active and marks session ended |
| `session.txId` / `session.status` / `session.inTransaction` | Session metadata & state (`'idle' \| 'active' \| 'committed' \| 'aborted' \| 'ended'`) |

---

## 2. Schema Versioning & Migrations (`db.migrations`)

KitDB tracks schema versions per collection and executes forward (`up`) and rollback (`down`) document migrations **transactionally**, automatically rebuilding indexes afterward.

```ts
const invoiceSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    amount: { type: Schema.Types.Decimal128, required: true },
    currency: { type: String, required: true, default: 'NGN' },
  },
  { schemaVersion: 2 }
);

const Invoice = db.model('Invoice', invoiceSchema);

// Register migration steps
db.migrations.register({
  model: 'Invoice',
  fromVersion: 1,
  toVersion: 2,
  description: 'Add default NGN currency to legacy invoices',
  up: (doc) => ({ ...doc, currency: doc.currency ?? 'NGN' }),
  down: (doc) => {
    const copy = { ...doc };
    delete copy.currency;
    return copy;
  },
});

// Check current stored version
const ver = db.migrations.getStoredVersion('Invoice'); // 1

// Run migrations up to schemaVersion (or explicit version)
const report = await db.migrations.migrate('Invoice', 2);
// { model: 'Invoice', fromVersion: 1, toVersion: 2, migratedDocuments: 142, appliedSteps: 1 }

// Roll back to an earlier version
await db.migrations.rollback('Invoice', 1);
```

### `MigrationManager` Methods

- `db.migrations.register(migration: SchemaMigration)` — Registers a versioned `up`/`down` step.
- `db.migrations.getStoredVersion(modelName: string): number` — Returns persisted schema version (defaults to `1`).
- `db.migrations.setStoredVersion(modelName: string, version: number)` — Manually updates stored version metadata.
- `await db.migrations.migrate(modelName: string, targetVersion?: number): Promise<MigrationReport>` — Executes forward chain in a transaction and rebuilds model indexes.
- `await db.migrations.rollback(modelName: string, targetVersion: number): Promise<MigrationReport>` — Executes reverse `down` chain in a transaction and rebuilds model indexes.
