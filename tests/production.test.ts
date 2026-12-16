import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  Decimal128,
  FilesystemSyncAdapter,
  KitAccessDeniedError,
  KitDB,
  KitDBError,
  KitTransactionConflictError,
  KitTransactionTimeoutError,
  MongoSyncAdapter,
  PostgresSyncAdapter,
  Schema,
  validateExternalTlsUrl,
  type MongoClientLike,
  type PgPoolLike,
  type SyncAdapter,
  type SyncPushItem,
} from '../src/index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'kitdb-prod-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('1. Storage Engine Reliability, Async N-API, Snapshots, Locking & Crash Recovery', () => {
  it('supports async batch/scan/compaction, snapshots, durability policies, stats, and integrity checks on native C++ KitDB', async () => {
    const dbPath = path.join(makeTempDir('native-prod-'), 'db');
    const db = new KitDB(dbPath, { engine: 'native', durability: 'durable' });
    await db.open();
    expect(db.durability).toBe('durable');

    await db.batchAsync(
      Array.from({ length: 100 }, (_, i) => ({
        type: 'put' as const,
        key: `k:${String(i).padStart(4, '0')}`,
        value: `val-${i}`,
      })),
      true
    );

    // Take consistent point-in-time snapshot
    const snap = db.createSnapshot();
    db.put('k:0000', 'mutated-after-snapshot');
    db.put('k:9999', 'new-after-snapshot');

    expect(snap.get('k:0000')).toBe('val-0');
    expect(snap.get('k:9999')).toBeNull();
    expect(snap.scan({ prefix: 'k:' })).toHaveLength(100);
    snap.release();

    // Async scan sees live writes
    const live = await db.scanAsync({ prefix: 'k:' });
    expect(live).toHaveLength(101);
    expect(db.get('k:0000')).toBe('mutated-after-snapshot');

    // Compaction & integrity verification
    await db.compactRangeAsync();
    const integrity = db.verifyIntegrity();
    expect(integrity.ok).toBe(true);
    expect(integrity.keysVerified).toBeGreaterThanOrEqual(101);

    const stats = db.stats();
    expect(stats.engine).toBe('native-kitdb');
    expect(stats.diskBytes).toBeGreaterThan(0);
    expect(stats.compactions).toBe(1);
    expect(stats.lsmStats).toContain('Compactions');

    // Repair test
    db.repair();
    expect(db.get('k:0050')).toBe('val-50');
    await db.destroy();
  });

  it('enforces single-process locking and recovers from torn/corrupted WAL frames on FileStorageEngine', async () => {
    const dbPath = path.join(makeTempDir('wal-crash-'), 'db');
    const db1 = new KitDB(dbPath, { engine: 'file', durability: 'durable' });
    await db1.open();
    db1.put('order:1', 'paid');
    db1.put('order:2', 'pending');

    // Second open handle on same path must fail with KITDB_LOCKED
    const db2 = new KitDB(dbPath, { engine: 'file' });
    await expect(db2.open()).rejects.toThrow(KitDBError);

    await db1.close();

    // Simulate power loss: append torn JSON frame + tampered checksum frame to KITDB.wal
    const walFile = path.join(dbPath, 'KITDB.wal');
    fs.appendFileSync(
      walFile,
      JSON.stringify({ op: 'put', k: 'tampered', v: 'bad', crc: '0000000000000000' }) +
        '\n{"op":"put","k":"torn_write_cut_mid_line\n',
      'utf8'
    );

    // Paranoid check detects corruption immediately
    const strictDb = new KitDB(dbPath, {
      engine: 'file',
      paranoidChecks: true,
    });
    await expect(strictDb.open()).rejects.toThrow(/corruption/i);

    // Normal open recovers valid frames, integrity report flags corrupted lines, repair cleans WAL
    const recovered = new KitDB(dbPath, { engine: 'file' });
    await recovered.open();
    expect(recovered.get('order:1')).toBe('paid');
    expect(recovered.get('order:2')).toBe('pending');
    expect(recovered.get('tampered')).toBeNull();

    const preRepair = recovered.verifyIntegrity();
    expect(preRepair.ok).toBe(false);
    expect(preRepair.corruptedRecords).toBe(2);

    recovered.repair();
    const postRepair = recovered.verifyIntegrity();
    expect(postRepair.ok).toBe(true);
    expect(recovered.get('order:1')).toBe('paid');

    await recovered.destroy();
  });
});

describe('2. ACID Transactions, Isolation, Conflicts, Pessimistic Locking & Idempotency', () => {
  it('executes atomic multi-collection POS sale & rolls back completely on failure', async () => {
    const dbPath = path.join(makeTempDir('tx-pos-'), 'db');
    const db = new KitDB(dbPath, { engine: 'native' });
    await db.open();

    const Product = db.model(
      'Product',
      new Schema({
        sku: { type: String, required: true, unique: true },
        stock: { type: Number, required: true, min: 0 },
        price: { type: Schema.Types.Decimal128, required: true },
      })
    );

    const Sale = db.model(
      'Sale',
      new Schema({
        receiptNo: { type: String, required: true, unique: true },
        sku: { type: String, required: true },
        qty: { type: Number, required: true, min: 1 },
        total: { type: Schema.Types.Decimal128, required: true },
      })
    );

    const milk = await Product.create({
      sku: 'MILK-1L',
      stock: 10,
      price: Decimal128.fromString('2.45'),
    });

    // 1. Successful atomic POS transaction with idempotency key
    const saleResult = await db.withTransaction(
      async (session) => {
        const item = await Product.findById(milk._id, undefined, { session });
        await Product.updateOne(
          { _id: milk._id },
          { $inc: { stock: -3 } },
          { session }
        );
        const total = (item!.price as Decimal128).mul(3);
        const sale = await Sale.create(
          { receiptNo: 'RCP-001', sku: 'MILK-1L', qty: 3, total },
          { session }
        );
        return { saleId: sale._id, total: total.toString() };
      },
      { idempotencyKey: 'pos-checkout-001' }
    );

    expect(saleResult.total).toBe('7.35');
    expect((await Product.findById(milk._id))!.stock).toBe(7);
    expect(await Sale.countDocuments()).toBe(1);

    // 2. Retrying with the SAME idempotency key does NOT deduct stock again!
    const replay = await db.withTransaction(
      async (session) => {
        await Product.updateOne(
          { _id: milk._id },
          { $inc: { stock: -3 } },
          { session }
        );
        return { saleId: 'should-not-run', total: '0' };
      },
      { idempotencyKey: 'pos-checkout-001' }
    );
    expect(replay.saleId).toBe(saleResult.saleId);
    expect((await Product.findById(milk._id))!.stock).toBe(7);
    expect(await Sale.countDocuments()).toBe(1);

    // 3. Failing transaction rolls back ALL collections atomically
    await expect(
      db.withTransaction(async (session) => {
        await Product.updateOne(
          { _id: milk._id },
          { $inc: { stock: -5 } },
          { session }
        );
        await Sale.create(
          {
            receiptNo: 'RCP-002',
            sku: 'MILK-1L',
            qty: 5,
            total: Decimal128.fromString('12.25'),
          },
          { session }
        );
        throw new Error('Payment terminal declined');
      })
    ).rejects.toThrow('Payment terminal declined');

    expect((await Product.findById(milk._id))!.stock).toBe(7);
    expect(await Sale.countDocuments()).toBe(1);

    await db.destroy();
  });

  it('detects optimistic write conflicts, supports pessimistic locking, and enforces timeouts', async () => {
    const db = new KitDB(':memory:');
    await db.open();
    const Account = db.model(
      'Account',
      new Schema({ name: String, balance: Number })
    );
    const acc = await Account.create({ name: 'Vault', balance: 100 });

    // Optimistic conflict detection
    const s1 = db.startSession();
    const s2 = db.startSession();
    await s1.startTransaction({ lockMode: 'optimistic' });
    await s2.startTransaction({ lockMode: 'optimistic' });

    const a1 = await Account.findById(acc._id, undefined, { session: s1 });
    const a2 = await Account.findById(acc._id, undefined, { session: s2 });

    await Account.updateOne(
      { _id: acc._id },
      { $set: { balance: (a1!.balance as number) + 50 } },
      { session: s1 }
    );
    await s1.commitTransaction();

    await Account.updateOne(
      { _id: acc._id },
      { $set: { balance: (a2!.balance as number) - 20 } },
      { session: s2 }
    );
    await expect(s2.commitTransaction()).rejects.toThrow(
      KitTransactionConflictError
    );
    await s1.endSession();
    await s2.endSession();
    expect((await Account.findById(acc._id))!.balance).toBe(150);

    // Pessimistic locking serializes concurrent decrements cleanly without conflict errors
    await Promise.all(
      Array.from({ length: 5 }, () =>
        db.withTransaction(
          async (session) => {
            const cur = await Account.findById(acc._id, undefined, { session });
            await new Promise((r) => setTimeout(r, 5));
            await Account.updateOne(
              { _id: acc._id },
              { $set: { balance: (cur!.balance as number) - 10 } },
              { session }
            );
          },
          { lockMode: 'pessimistic', lockResources: ['accounts'] }
        )
      )
    );
    expect((await Account.findById(acc._id))!.balance).toBe(100);

    // Timeout enforcement
    const sTimeout = db.startSession();
    await sTimeout.startTransaction({ timeoutMs: 25 });
    await new Promise((r) => setTimeout(r, 50));
    expect(() => sTimeout.get('any')).toThrow(KitTransactionTimeoutError);
    await sTimeout.endSession();

    await db.close();
  });
});

describe('3. Full & Incremental Backups, Compression, Encryption, Retention & Restoration', () => {
  it('creates compressed encrypted full + incremental backups, verifies integrity, applies retention, and restores chain', async () => {
    const root = makeTempDir('backup-test-');
    const sourcePath = path.join(root, 'source-db');
    const backupDir = path.join(root, 'backups');
    const restorePath = path.join(root, 'restored-db');
    const encryption = { key: 'super-secret-backup-passphrase', keyId: 'bkp-k1' };

    const db = new KitDB(sourcePath, { engine: 'native' });
    await db.open();
    const ItemSchema = new Schema({
      sku: { type: String, required: true, unique: true },
      qty: { type: Number, required: true },
    });
    const Item = db.model('Item', ItemSchema);

    await Item.create({ sku: 'A1', qty: 10 });
    await Item.create({ sku: 'B2', qty: 20 });

    // 1. Full compressed + encrypted backup
    const fullManifest = await db.backups.createBackup({
      destination: backupDir,
      type: 'full',
      compress: 'gzip',
      encryption,
    });
    expect(fullManifest.type).toBe('full');
    expect(fullManifest.encrypted).toBe(true);
    expect(fullManifest.compression).toBe('gzip');

    const verifyOk = db.backups.verifyBackup(
      path.join(backupDir, fullManifest.backupId),
      { encryption }
    );
    expect(verifyOk.valid).toBe(true);

    // Wrong key fails verification
    const verifyWrongKey = db.backups.verifyBackup(
      path.join(backupDir, fullManifest.backupId),
      { encryption: { key: 'wrong-key', keyId: 'bkp-k1' } }
    );
    expect(verifyWrongKey.valid).toBe(false);

    // 2. Mutate database & create incremental backup
    await Item.create({ sku: 'C3', qty: 30 });
    await Item.deleteOne({ sku: 'B2' });

    const incManifest = await db.backups.createBackup({
      destination: backupDir,
      type: 'incremental',
      compress: 'brotli',
      encryption,
    });
    expect(incManifest.type).toBe('incremental');
    expect(incManifest.parentId).toBe(fullManifest.backupId);
    expect(incManifest.entryCount).toBe(2);

    // 3. Retention with maxBackups: 1 must STILL protect parent full backup of kept incremental!
    const retention = db.backups.applyRetention(backupDir, { maxBackups: 1 });
    expect(retention.kept).toContain(fullManifest.backupId);
    expect(retention.kept).toContain(incManifest.backupId);

    // 4. Restore from the incremental backup into a brand-new DB path
    const restoreRes = await db.backups.restoreBackup(
      path.join(backupDir, incManifest.backupId),
      restorePath,
      { encryption, engine: 'native' }
    );
    expect(restoreRes.appliedBackups).toEqual([
      fullManifest.backupId,
      incManifest.backupId,
    ]);
    expect(restoreRes.eventsReplayed).toBe(2);

    // 5. Open restored DB, rebuild indexes, and verify exact final state!
    const restoredDb = new KitDB(restorePath, { engine: 'native' });
    await restoredDb.open();
    const RestoredItem = restoredDb.model('Item', ItemSchema);
    await RestoredItem.rebuildIndexes();

    const allItems = await RestoredItem.find().sort('sku').lean();
    expect(allItems.map((i) => ({ sku: i.sku, qty: i.qty }))).toEqual([
      { sku: 'A1', qty: 10 },
      { sku: 'C3', qty: 30 },
    ]);

    // 6. Simulate interrupted backup cleanup
    fs.mkdirSync(path.join(backupDir, 'bkp_interrupted.tmp'), { recursive: true });
    const cleaned = db.backups.cleanupInterrupted(backupDir);
    expect(cleaned).toContain('bkp_interrupted.tmp');

    await restoredDb.destroy();
    await db.destroy();
  });
});

describe('4. External Database Sync (Filesystem, MongoDB, PostgreSQL) & Retry Queue', () => {
  it('syncs full & incremental changes to Filesystem and pulls into a second KitDB node', async () => {
    const root = makeTempDir('sync-fs-');
    const syncDir = path.join(root, 'fs-sync');

    const nodeA = new KitDB(path.join(root, 'nodeA'), { engine: 'native', originId: 'pos-1' });
    const nodeB = new KitDB(path.join(root, 'nodeB'), { engine: 'native', originId: 'pos-2' });
    await nodeA.open();
    await nodeB.open();

    const CustomerSchema = new Schema(
      { name: { type: String, required: true }, points: { type: Number, default: 0 } },
      { timestamps: true }
    );
    const CustA = nodeA.model('Customer', CustomerSchema);
    const CustB = nodeB.model('Customer', CustomerSchema);

    const fsAdapter = new FilesystemSyncAdapter({ id: 'usb-sync', destination: syncDir });
    nodeA.sync.registerAdapter(fsAdapter);
    nodeB.sync.registerAdapter(fsAdapter);

    const c1 = await CustA.create({ name: 'Ada', points: 100 });
    const pushRes = await nodeA.sync.push('usb-sync');
    expect(pushRes.pushed).toBe(1);
    expect(fsAdapter.verifySyncFiles().valid).toBe(true);

    // Pull on nodeB
    const pullRes = await nodeB.sync.pull('usb-sync');
    expect(pullRes.applied).toBe(1);
    const pulled = await CustB.findById(c1._id);
    expect(pulled?.name).toBe('Ada');
    expect(pulled?.points).toBe(100);

    // Delete on nodeA -> tombstone propagates to nodeB
    await CustA.deleteOne({ _id: c1._id });
    await nodeA.sync.push('usb-sync');
    await nodeB.sync.pull('usb-sync');
    expect(await CustB.findById(c1._id)).toBeNull();

    await nodeA.destroy();
    await nodeB.destroy();
  });

  it('syncs bidirectionally with MongoDB adapter (full, incremental, tombstones, conflict policies, TLS check)', async () => {
    // TLS enforcement check
    expect(() =>
      validateExternalTlsUrl('mongodb://user:pass@host:27017/db', {
        requireTls: true,
      })
    ).toThrow(KitDBError);
    expect(
      validateExternalTlsUrl('mongodb+srv://user:pass@cluster.example.com/db', {
        requireTls: true,
      }).tlsEnabled
    ).toBe(true);

    // In-process MongoClientLike test double
    const mongoStore = new Map<string, Map<string, Record<string, unknown>>>();
    const getColMap = (name: string) => {
      if (!mongoStore.has(name)) mongoStore.set(name, new Map());
      return mongoStore.get(name)!;
    };
    const mockMongoClient: MongoClientLike = {
      async connect() {},
      async close() {},
      db() {
        return {
          collection(name: string) {
            const col = getColMap(name);
            return {
              async replaceOne(filter, replacement) {
                col.set(String(filter._id), { ...replacement });
              },
              async deleteOne(filter) {
                col.delete(String(filter._id));
              },
              find() {
                return {
                  async toArray() {
                    return Array.from(col.values());
                  },
                };
              },
            };
          },
        };
      },
    };

    const db = new KitDB(':memory:');
    await db.open();
    const Order = db.model(
      'Order',
      new Schema(
        { code: { type: String, required: true }, status: String },
        { timestamps: true }
      )
    );

    const mongoAdapter = new MongoSyncAdapter({
      id: 'central-mongo',
      url: 'mongodb+srv://vensale:secret@cluster.local/vensale',
      collectionMap: { orders: 'pos_orders' },
      pullCollections: ['orders'],
      requireTls: true,
      client: mockMongoClient,
    });
    db.sync.registerAdapter(mongoAdapter);

    const o1 = await Order.create({ code: 'ORD-1', status: 'open' });
    const full = await db.sync.initialFullSync('central-mongo');
    expect(full.pushed).toBe(1);
    expect(mongoStore.get('pos_orders')?.get(String(o1._id))?.code).toBe('ORD-1');

    // Incremental update + delete
    await Order.updateOne({ _id: o1._id }, { $set: { status: 'paid' } });
    const push = await db.sync.push('central-mongo');
    expect(push.pushed).toBe(1);
    expect(mongoStore.get('pos_orders')?.get(String(o1._id))?.status).toBe('paid');

    // Remote modification in Mongo -> pull with remote-wins
    mongoStore.get('pos_orders')!.set(String(o1._id), {
      _id: String(o1._id),
      code: 'ORD-1',
      status: 'refunded-remotely',
      updatedAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const pull = await db.sync.pull('central-mongo', {
      conflictPolicy: 'latest-timestamp',
    });
    expect(pull.conflicts).toBe(1);
    expect(pull.applied).toBe(1);
    expect((await Order.findById(o1._id))?.status).toBe('refunded-remotely');

    await db.close();
  });

  it('syncs JSONB + relational columns transactionally with PostgreSQL adapter and queues retries on network outage', async () => {
    const executedSql: Array<{ sql: string; params?: unknown[] }> = [];
    const pgRows = new Map<string, Record<string, unknown>>();

    const mockPool: PgPoolLike = {
      async connect() {
        return {
          async query(sql: string, params?: unknown[]) {
            executedSql.push({ sql, params });
            if (sql.startsWith('INSERT INTO') && params) {
              pgRows.set(String(params[0]), {
                id: params[0],
                data: params[1],
                updated_at: params[2],
                deleted: sql.includes('TRUE') && params.length === 3,
                sku: params[4],
              });
            }
            return { rows: [], rowCount: 1 };
          },
          release() {},
        };
      },
      async query(sql: string, params?: unknown[]) {
        executedSql.push({ sql, params });
        return { rows: Array.from(pgRows.values()) };
      },
      async end() {},
    };

    const db = new KitDB(':memory:');
    await db.open();
    const Product = db.model(
      'Product',
      new Schema({ sku: String, name: String, price: Number })
    );

    const pgAdapter = new PostgresSyncAdapter({
      id: 'hq-postgres',
      url: 'postgresql://vensale:secret@db.hq.local:5432/vensale?sslmode=require',
      tableMap: { products: 'pos_products' },
      relationalColumns: {
        products: [
          { column: 'sku', path: 'sku', sqlType: 'TEXT' },
          { column: 'price_num', path: 'price', sqlType: 'NUMERIC' },
        ],
      },
      requireTls: true,
      pool: mockPool,
    });
    db.sync.registerAdapter(pgAdapter);

    const p1 = await Product.create({ sku: 'TEA-50', name: 'Green Tea', price: 4.5 });
    const push = await db.sync.push('hq-postgres');
    expect(push.pushed).toBe(1);
    expect(executedSql.some((q) => q.sql === 'BEGIN')).toBe(true);
    expect(executedSql.some((q) => q.sql === 'COMMIT')).toBe(true);
    expect(
      executedSql.some((q) => q.sql.includes('"sku" TEXT') && q.sql.includes('"price_num" NUMERIC'))
    ).toBe(true);
    expect(pgRows.get(String(p1._id))?.sku).toBe('TEA-50');

    // Simulated network outage -> durable retry queue -> recovers on next push
    let online = false;
    const flakyAdapter: SyncAdapter = {
      id: 'flaky-cloud',
      type: 'custom',
      async pushChanges(events: SyncPushItem[]) {
        if (!online) {
          return {
            succeededSeqs: [],
            failed: events.map((e) => ({ seq: e.seq, error: 'ENETUNREACH' })),
          };
        }
        return { succeededSeqs: events.map((e) => e.seq), failed: [] };
      },
    };
    db.sync.registerAdapter(flakyAdapter);

    const failRun = await db.sync.push('flaky-cloud', { baseBackoffMs: 10 });
    expect(failRun.failed).toBe(1);
    expect(db.sync.getRetryQueue('flaky-cloud')).toHaveLength(1);

    online = true;
    const recoverRun = await db.sync.push('flaky-cloud', { ignoreBackoff: true });
    expect(recoverRun.retried).toBe(1);
    expect(recoverRun.failed).toBe(0);
    expect(db.sync.getRetryQueue('flaky-cloud')).toHaveLength(0);

    await db.close();
  });
});

describe('5. ODM Migrations, Cursors, Index Verification, Security, Encryption, ACL, Audit & Benchmarks', () => {
  it('handles Decimal128 & BigInt precision, cursors, index verification/rebuild, and schema migrations', async () => {
    const dbPath = path.join(makeTempDir('odm-adv-'), 'db');
    const db = new KitDB(dbPath, { engine: 'native' });
    await db.open();

    // Exact Decimal128 monetary precision: 0.1 + 0.2 === 0.3
    const sum = Decimal128.fromString('0.10').add('0.20');
    expect(sum.toString()).toBe('0.30');

    const invoiceSchema = new Schema(
      {
        tenant: { type: String, required: true },
        code: { type: String, required: true },
        amount: { type: Schema.Types.Decimal128, required: true, min: 0 },
        bigSeq: { type: BigInt, required: true },
        currency: { type: String, default: 'USD' },
      },
      { schemaVersion: 2 }
    );
    invoiceSchema.index({ tenant: 1, code: 1 }, { unique: true });

    const Invoice = db.model('Invoice', invoiceSchema);
    await Invoice.create([
      { tenant: 'store1', code: 'INV-1', amount: '19.99', bigSeq: 9007199254740993n },
      { tenant: 'store1', code: 'INV-2', amount: '100.05', bigSeq: 9007199254740994n },
      { tenant: 'store2', code: 'INV-1', amount: '50.00', bigSeq: 9007199254740995n },
    ]);

    // Cursor iteration
    const cursorIds: string[] = [];
    for await (const doc of Invoice.find().sort('code').cursor(2)) {
      cursorIds.push(String(doc._id));
      expect(doc.amount).toBeInstanceOf(Decimal128);
      expect(typeof doc.bigSeq).toBe('bigint');
    }
    expect(cursorIds).toHaveLength(3);

    // Index verification & rebuild after injecting an orphaned index entry
    db.put('idx:u:invoices:tenant+code:S:ghost|S:999', 'fake-id');
    const badCheck = await Invoice.verifyIndexes();
    expect(badCheck.ok).toBe(false);
    expect(badCheck.orphanedEntries).toBe(1);

    await Invoice.rebuildIndexes();
    const goodCheck = await Invoice.verifyIndexes();
    expect(goodCheck.ok).toBe(true);

    // Compound unique index lookup uses index hit
    const found = await Invoice.findOne({ tenant: 'store1', code: 'INV-2' });
    expect((found!.amount as Decimal128).toString()).toBe('100.05');
    expect(Invoice.indexStats().indexHits).toBeGreaterThanOrEqual(1);

    // Schema migration v1 -> v2 -> rollback v1
    db.migrations.register({
      model: 'Invoice',
      fromVersion: 1,
      toVersion: 2,
      up: (doc) => ({ ...doc, currency: 'NGN' }),
      down: (doc) => ({ ...doc, currency: 'USD' }),
    });

    const migReport = await db.migrations.migrate('Invoice', 2);
    expect(migReport.migratedDocuments).toBe(3);
    expect(db.migrations.getStoredVersion('Invoice')).toBe(2);
    expect((await Invoice.findOne({ tenant: 'store1', code: 'INV-1' }))!.currency).toBe('NGN');

    await db.migrations.rollback('Invoice', 1);
    expect(db.migrations.getStoredVersion('Invoice')).toBe(1);
    expect((await Invoice.findOne({ tenant: 'store1', code: 'INV-1' }))!.currency).toBe('USD');

    await db.destroy();
  });

  it('supports AES-256-GCM encryption at rest, online key rotation, credential store, ACL, audit chain, health check & benchmarks', async () => {
    const dbPath = path.join(makeTempDir('sec-test-'), 'db');
    const db = new KitDB(dbPath, {
      engine: 'native',
      encryption: { key: 'initial-master-key-v1', keyId: 'k1' },
      accessControl: {
        enabled: true,
        principal: { id: 'admin-1', roles: ['admin'] },
      },
    });
    await db.open();
    expect(db.isEncrypted).toBe(true);

    const Secret = db.model('Secret', new Schema({ label: String, token: String }));
    await Secret.create({ label: 'api', token: 'top-secret-value' });

    // Secure credential store
    const creds = db.createCredentialStore('cred-vault-key');
    creds.set('mongo_hq', 'mongodb+srv://user:pw@hq.example.com/pos');
    expect(creds.get('mongo_hq')).toBe('mongodb+srv://user:pw@hq.example.com/pos');
    expect(creds.list()).toEqual(['mongo_hq']);

    // Rotate encryption key online from k1 -> k2
    const rot = db.rotateEncryptionKey('k2', 'rotated-master-key-v2');
    expect(rot.reencryptedCount).toBeGreaterThan(0);
    expect((await Secret.findOne({ label: 'api' }))?.token).toBe('top-secret-value');

    // Audit hash chain verification
    const auditCheck = db.audit.verifyChain();
    expect(auditCheck.valid).toBe(true);
    expect(auditCheck.entriesChecked).toBeGreaterThanOrEqual(1);

    // ACL enforcement for read-only principal
    db.accessControl.setPrincipal({ id: 'cashier-readonly', roles: ['reader'] });
    expect((await Secret.findOne({ label: 'api' }))?.token).toBe('top-secret-value');
    await expect(
      Secret.create({ label: 'blocked', token: 'nope' })
    ).rejects.toThrow(KitAccessDeniedError);

    // Restore admin for health check & benchmark
    db.accessControl.setPrincipal({ id: 'admin-1', roles: ['admin'] });
    const health = db.healthCheck({ verifyIntegrity: true });
    expect(health.status).toBe('healthy');
    expect(health.integrity?.ok).toBe(true);
    expect(health.metrics.process.rssBytes).toBeGreaterThan(0);

    const bench = await db.benchmark({ records: 100, batchSize: 25, concurrentWorkers: 4 });
    expect(bench.sequentialWritesPerSec).toBeGreaterThan(0);
    expect(bench.batchWritesPerSec).toBeGreaterThan(0);
    expect(bench.pointReadsPerSec).toBeGreaterThan(0);
    expect(bench.concurrentOpsPerSec).toBeGreaterThan(0);

    await db.destroy();
  });
});
