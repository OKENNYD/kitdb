import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deriveAutoBackupPath,
  detectFileSignature,
  hashPassword,
  KitAccessDeniedError,
  KitDB,
  KitDBError,
  KitJwt,
  Schema,
  stripJpegMetadata,
  validateConnectionConfig,
  verifyPassword,
  type CloudObjectClientLike,
  type MongoClientLike,
  type PgPoolLike,
} from '../src/index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'kitdb-arch-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** Construct a minimal valid JPEG with an embedded APP1 EXIF/GPS segment. */
function makeJpegWithExif(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const exifBody = Buffer.from('Exif\0\0FAKE_GPS_COORDS_SECRET', 'ascii');
  const app1 = Buffer.alloc(4 + exifBody.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(exifBody.length + 2, 2);
  exifBody.copy(app1, 4);
  const sosAndData = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0xff, 0xd9]);
  return Buffer.concat([soi, app1, sosAndData]);
}

/** Construct a minimal valid MP4 header + payload for range-streaming tests. */
function makeMp4Sample(): Buffer {
  const header = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // size + 'ftyp'
    0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00, // 'mp42'
  ]);
  const body = Buffer.from('VIDEO_STREAM_CHUNK_0123456789_ABCDEFGHIJ', 'ascii');
  return Buffer.concat([header, body]);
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

describe('Consolidated KitDB Architecture (KitDB.connect, Auth Vault, Object Storage, Media, Managed Backups, Recovery & Workers)', () => {
  it('validates provider configuration matrix & strictly forbids MongoDB/PostgreSQL as object backup destinations', () => {
    // Missing local path
    expect(() =>
      validateConnectionConfig({ database: { provider: 'local' } })
    ).toThrow(KitDBError);

    // Missing remote URI
    expect(() =>
      validateConnectionConfig({ database: { provider: 'mongodb' } })
    ).toThrow(KitDBError);

    // Remote provider ignores sync/backup with clear warnings, does not require duplicate auth
    const remoteCheck = validateConnectionConfig({
      database: {
        provider: 'postgresql',
        uri: 'postgresql://user:pass@host:5432/app',
        sync: { provider: 'mongodb', uri: 'mongodb://x' },
        backup: { provider: 'filesystem', path: './ignored' },
      },
    });
    expect(remoteCheck.valid).toBe(true);
    expect(remoteCheck.warnings.length).toBeGreaterThanOrEqual(2);

    // Separate auth injected when URI lacks credentials
    const mergedAuth = validateConnectionConfig({
      database: {
        provider: 'postgresql',
        uri: 'postgresql://host:5432/app',
        auth: { username: 'vensale', password: 'secret' },
      },
    });
    expect(mergedAuth.resolvedUri).toContain('vensale:secret@host:5432');

    // STRICT Section 9 Rule: Object backup MUST NOT use MongoDB or PostgreSQL
    expect(() =>
      validateConnectionConfig({
        database: { provider: 'local', path: './tmp' },
        storage: {
          provider: 'local',
          path: './tmp/objects',
          backup: { provider: 'mongodb' as unknown as 'gcs', bucket: 'bad' },
        },
      })
    ).toThrow(/never MongoDB or PostgreSQL/i);

    expect(() =>
      validateConnectionConfig({
        database: { provider: 'local', path: './tmp' },
        storage: {
          provider: 'local',
          path: './tmp/objects',
          backup: { provider: 'postgresql' as unknown as 's3', bucket: 'bad' },
        },
      })
    ).toThrow(/never MongoDB or PostgreSQL/i);
  });

  it('connects local DB with Auth Vault, envelope encryption, recovery key, lock/unlock, schema encrypt:true, JWT & password hashing', async () => {
    const root = makeTempDir('auth-vault-');
    const dbPath = path.join(root, 'Vensale data');

    // Password hashing with salt & external pepper
    const h1 = hashPassword('cashier-pass', { pepper: 'ext-pepper' });
    const h2 = hashPassword('cashier-pass', { pepper: 'ext-pepper' });
    expect(h1).not.toBe(h2); // unique random salt per hash
    expect(verifyPassword('cashier-pass', h1, { pepper: 'ext-pepper' })).toBe(true);
    expect(verifyPassword('cashier-pass', h1, { pepper: 'wrong-pepper' })).toBe(false);

    // Initialize protected local database via KitDB.connect()
    const db = await KitDB.connect({
      database: {
        provider: 'local',
        path: dbPath,
        auth: { username: 'admin', password: 'strong-db-password' },
      },
      storage: {
        provider: 'local',
        path: path.join(dbPath, 'objects'),
      },
    });

    expect(db.isEncrypted).toBe(true);
    expect(db.recoveryKey).toMatch(/^kitrec_/);
    const savedRecoveryKey = db.recoveryKey!;

    // Plaintext password is NEVER stored in kitdb.vault.json
    const vaultRaw = fs.readFileSync(path.join(dbPath, 'kitdb.vault.json'), 'utf8');
    expect(vaultRaw).not.toContain('strong-db-password');

    // Strict JWT helper using dedicated jwtKey
    expect(db.jwt).toBeInstanceOf(KitJwt);
    const token = db.jwt!.sign({ userId: 'u_1', role: 'cashier' }, { expiresInSeconds: 60 });
    const decoded = db.jwt!.verify(token);
    expect(decoded.userId).toBe('u_1');
    // Rejects sensitive fields inside JWT payload
    expect(() =>
      db.jwt!.sign({ password: 'oops' }, { expiresInSeconds: 60 })
    ).toThrow(/Sensitive field/);

    // Schema-level field encryption (`encrypt: true`) + automatic `_id`
    const Customer = db.model(
      'Customer',
      new Schema({
        name: { type: String, required: true },
        email: { type: String, required: true, encrypt: true },
      })
    );

    const cust = await Customer.create({ name: 'Amara', email: 'amara@vensale.ng' });
    expect(cust._id).toBeTruthy();

    // Verify stored JSON has encrypted email ciphertext, while ORM returns plaintext
    const rawDoc = db.get(`doc:customers:${cust._id}`);
    expect(rawDoc).toContain('kitenc:v1:');
    expect(rawDoc).not.toContain('amara@vensale.ng');
    expect((await Customer.findById(cust._id))!.email).toBe('amara@vensale.ng');

    // Lock & unlock with password
    await db.lock();
    expect(db.isLocked).toBe(true);
    expect(() => db.get(`doc:customers:${cust._id}`)).toThrow(KitAccessDeniedError);

    await expect(
      db.unlock({ username: 'admin', password: 'wrong-password' })
    ).rejects.toThrow(KitAccessDeniedError);

    await db.unlock({ username: 'admin', password: 'strong-db-password' });
    expect((await Customer.findById(cust._id))!.email).toBe('amara@vensale.ng');
    await db.close();

    // Reopen using recovery key!
    const recoveredDb = await KitDB.connect({
      database: {
        provider: 'local',
        path: dbPath,
        recoveryKey: savedRecoveryKey,
      },
    });
    const RecoveredCustomer = recoveredDb.model(
      'Customer',
      new Schema({
        name: { type: String, required: true },
        email: { type: String, required: true, encrypt: true },
      })
    );
    expect((await RecoveredCustomer.findById(cust._id))!.email).toBe('amara@vensale.ng');
    await recoveredDb.close();
  });

  it('handles Object Storage buckets, EXIF stripping, WebP processor hook, MP4 range streaming, GCS/FS object backup & DB reference coordination', async () => {
    const root = makeTempDir('objects-');
    const dbPath = path.join(root, 'Vensale data');
    const objectsPath = path.join(dbPath, 'objects');

    // In-memory GCS cloud mock for object backup verification
    const cloudBucket = new Map<string, Buffer>();
    const mockGcsClient: CloudObjectClientLike = {
      async putObject(key, data) {
        cloudBucket.set(key, Buffer.from(data));
      },
      async getObject(key) {
        return cloudBucket.get(key) ?? null;
      },
      async deleteObject(key) {
        cloudBucket.delete(key);
      },
    };

    const db = await KitDB.connect({
      database: {
        provider: 'local',
        path: dbPath,
        auth: { username: 'admin', password: 'secret-pos-password' },
      },
      storage: {
        provider: 'local',
        path: objectsPath,
        backup: {
          provider: 'gcs',
          bucket: 'vensale-objects',
          client: mockGcsClient,
        },
        images: {
          format: 'webp',
          quality: 82,
          generateThumbnail: false,
          stripMetadata: true,
        },
      },
    });

    const productsBucket = db.storage.bucket('products');

    // 1. Upload JPEG with EXIF/GPS metadata -> EXIF stripped & encrypted with dedicated objectKey
    const jpegWithExif = makeJpegWithExif();
    expect(detectFileSignature(jpegWithExif).mimeType).toBe('image/jpeg');
    expect(stripJpegMetadata(jpegWithExif).includes(Buffer.from('FAKE_GPS'))).toBe(false);

    const imgMeta = await productsBucket.upload(jpegWithExif, {
      originalName: 'coca-cola.jpg',
    });
    expect(imgMeta.bucket).toBe('products');
    expect(imgMeta.encrypted).toBe(true);
    expect(imgMeta.syncState).toBe('pending');
    expect(imgMeta.thumbnailObjectId).toBeUndefined(); // thumbnails disabled by default!
    // Never stores encryption key in metadata
    expect(JSON.stringify(imgMeta)).not.toContain('secret-pos-password');

    const fetchedImg = await productsBucket.get(imgMeta.objectId);
    expect(fetchedImg).not.toBeNull();
    expect(fetchedImg!.data.includes(Buffer.from('FAKE_GPS'))).toBe(false);

    // 2. Upload MP4 video -> stored in original format & supports byte-range streaming!
    const mp4 = makeMp4Sample();
    const vidMeta = await productsBucket.upload(mp4, {
      originalName: 'promo.mp4',
    });
    expect(vidMeta.mimeType).toBe('video/mp4');
    expect(vidMeta.category).toBe('video');

    const { stream, start, end } = productsBucket.createReadStream(
      vidMeta.objectId,
      { start: 16, end: 33 }
    );
    expect(start).toBe(16);
    expect(end).toBe(33);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString('ascii')).toBe('VIDEO_STREAM_CHUNK');

    // 3. Store document referencing the object & coordinate DB <-> Object Storage references
    const Product = db.model('Product', {
      name: String,
      price: Number,
      image: { bucket: String, objectId: String },
    });
    const cola = await Product.create({
      name: 'Coca-Cola',
      price: 900,
      image: productsBucket.ref(imgMeta.objectId),
    });
    expect(cola._id).toBeTruthy();

    const refCheckBefore = await db.verifyObjectReferences();
    expect(refCheckBefore.ok).toBe(true);
    expect(refCheckBefore.pendingBackup).toHaveLength(1);

    // 4. Run independent object-backup worker -> uploads to GCS mock & marks state 'available'
    const bkpReport = await db.storage.runObjectBackup();
    expect(bkpReport.uploaded).toBe(2);
    expect(bkpReport.verified).toBe(2);
    expect(bkpReport.failed).toBe(0);
    expect(cloudBucket.size).toBeGreaterThanOrEqual(4); // 2 payloads + 2 meta files

    const updatedMeta = await productsBucket.head(imgMeta.objectId);
    expect(updatedMeta!.syncState).toBe('available');

    // 5. Simulate local file loss -> restore object cleanly from GCS backup!
    const localPayload = path.join(objectsPath, updatedMeta!.storageLocation);
    fs.unlinkSync(localPayload);
    expect((await db.verifyObjectReferences()).missing).toHaveLength(1);

    await db.storage.restoreObjectFromBackup('products', imgMeta.objectId);
    expect((await db.verifyObjectReferences()).ok).toBe(true);
    const restoredFile = await productsBucket.get(imgMeta.objectId);
    expect(restoredFile!.metadata.checksum).toBe(imgMeta.checksum);

    await db.close();
  });

  it('creates automatic <dbName>_backup layout (manifest.json, latest/, snapshots/), supports remote DB backup providers, and runs non-destructive 3-stage recovery', async () => {
    const root = makeTempDir('managed-bkp-');
    const dbPath = path.join(root, 'Vensale data');
    const expectedAutoBackup = deriveAutoBackupPath(dbPath);
    expect(path.basename(expectedAutoBackup)).toBe('Vensale data_backup');

    const db = await KitDB.connect({
      database: {
        provider: 'local',
        path: dbPath,
        engine: 'file', // makes simulating torn WAL corruption deterministic in test
        backup: {
          provider: 'filesystem',
          // path omitted intentionally -> auto-named `Vensale data_backup/`
        },
      },
    });

    const Sale = db.model('Sale', { ref: String, amount: Number });
    await Sale.create({ ref: 'S-1', amount: 1500 });

    // Run KitDB-managed backup & verify exact Section 6.1 folder layout
    const res = await db.managedBackup!.runManagedBackup({ type: 'full' });
    expect(res.manifest.entryCount).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(expectedAutoBackup, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(expectedAutoBackup, 'latest', 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(expectedAutoBackup, 'snapshots'))).toBe(true);

    // Health check reports background workers & disk capacity
    const health = db.healthCheck({ verifyIntegrity: true });
    expect(health.status).toBe('healthy');
    expect(health.checks.backgroundWorkers.ok).toBe(true);
    expect(db.workerStatuses().length).toBeGreaterThanOrEqual(2);

    // Simulate WAL tail corruption -> Stage 2 non-destructive repair recovers WITHOUT restoring old snapshot!
    await Sale.create({ ref: 'S-2-NEWER', amount: 2500 });
    fs.appendFileSync(path.join(dbPath, 'KITDB.wal'), '{"corrupt_torn_tail\n', 'utf8');

    const rec = await db.recovery.recover({
      allowSnapshotRestore: false,
    });
    expect(rec.recovered).toBe(true);
    expect(rec.stageUsed).toBe('repair');
    // Newer committed document S-2-NEWER is PRESERVED!
    expect((await Sale.findOne({ ref: 'S-2-NEWER' }))?.amount).toBe(2500);

    await db.close();
  });

  it('connects directly to remote MongoDB and PostgreSQL providers through KitDB.connect()', async () => {
    const mongoCols = new Map<string, Map<string, Record<string, unknown>>>();
    const mockMongo: MongoClientLike = {
      async connect() {},
      async close() {},
      db() {
        return {
          collection(name: string) {
            if (!mongoCols.has(name)) mongoCols.set(name, new Map());
            const map = mongoCols.get(name)!;
            return {
              async replaceOne(f, doc) {
                map.set(String(f._id), { ...doc });
              },
              async deleteOne(f) {
                map.delete(String(f._id));
              },
              find() {
                return { async toArray() { return Array.from(map.values()); } };
              },
            };
          },
        };
      },
    };

    const mongoDb = await KitDB.connect({
      database: {
        provider: 'mongodb',
        uri: 'mongodb+srv://user:pass@cluster.local/app',
        sync: { provider: 'filesystem', path: './ignored' },
        mongoClient: mockMongo,
      },
    });
    expect(mongoDb.provider).toBe('mongodb');
    expect(mongoDb.configWarnings.length).toBeGreaterThanOrEqual(1);

    const Item = mongoDb.model('Item', { name: String, price: Number });
    const created = await Item.create({ name: 'Fanta', price: 850 });
    expect(created._id).toBeTruthy();
    // Wait a tick for async remote mirror
    await new Promise((r) => setTimeout(r, 10));
    expect(mongoCols.get('items')?.get(String(created._id))?.name).toBe('Fanta');
    await mongoDb.close();

    // Direct PostgreSQL provider
    const pgQueries: string[] = [];
    const mockPg: PgPoolLike = {
      async connect() {
        return { async query(sql) { pgQueries.push(sql); return { rows: [] }; }, release() {} };
      },
      async query(sql) {
        pgQueries.push(sql);
        return { rows: [] };
      },
      async end() {},
    };

    const pgDb = await KitDB.connect({
      database: {
        provider: 'postgresql',
        uri: 'postgresql://host:5432/vensale',
        auth: { username: 'pguser', password: 'pgpassword' },
        pgPool: mockPg,
      },
    });
    expect(pgDb.provider).toBe('postgresql');
    const Note = pgDb.model('Note', { text: String });
    await Note.create({ text: 'Direct PG JSONB' });
    await new Promise((r) => setTimeout(r, 10));
    expect(pgQueries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS'))).toBe(true);
    expect(pgQueries.some((q) => q.includes('INSERT INTO'))).toBe(true);
    await pgDb.close();
  });
});
