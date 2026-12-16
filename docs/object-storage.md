# Object Storage & Media Processing

KitDB manages binary files (images, videos, PDFs, attachments) through its **independent `storage` system** (`db.storage`), separate from structured database collections and database backups.

---

## 1. Configuration

Configure `storage` at the top level of `KitDB.connect()`:

```ts
const db = await KitDB.connect({
  database: {
    provider: 'local',
    path: './Vensale data',
    auth: { username: 'admin', password: process.env.DB_PASSWORD! },
  },
  storage: {
    provider: 'local',               // 'local' (default) | 'gcs' | 's3'
    path: './Vensale data/objects',  // Default: <dbPath>/objects
    backup: {
      provider: 'gcs',               // ONLY 'filesystem' | 'gcs' | 's3' (NEVER MongoDB/PostgreSQL!)
      bucket: 'vensale-objects',
      prefix: 'store-01',
    },
    images: {
      format: 'webp',                // 'webp' (default) | 'original'
      quality: 82,                   // Default: 82
      minQuality: 40,                // Floor when maxSizeBytes is configured
      lossless: false,
      stripMetadata: true,           // Strips EXIF/GPS/XMP by default
      generateThumbnail: false,      // Disabled by default
      maxWidth: undefined,           // Preserves original dimensions by default
      maxHeight: undefined,
      maxSizeBytes: undefined,       // Optional size cap (errors cleanly if unreachable at >= minQuality)
    },
  },
});
```

> **Important Security & Architecture Rules:**
> 1. Object backup destinations **only accept `'filesystem'`, `'gcs'`, or `'s3'`**. Passing `'mongodb'` or `'postgresql'` throws `KitDBError` (`KITDB_INVALID_OBJECT_BACKUP_PROVIDER`).
> 2. When local auth vault is enabled, objects are encrypted at rest with a dedicated HKDF **`objectKey`** (separate from `databaseKey`), and encryption keys are **never** stored in object metadata.

---

## 2. Bucket Operations (`db.storage.bucket(name)`)

```ts
const products = db.storage.bucket('products');

// Upload from file path or Buffer / Uint8Array
const meta = await products.upload('./coca-cola.jpg', {
  objectId: undefined,      // Auto-generated `obj_<hex>` if omitted
  originalName: 'coke.jpg',
  processImage: true,       // Defaults to true for images
  encrypt: undefined,       // Defaults to true when objectKey is configured
});

// Store reference inside a database document
const Product = db.model('Product', {
  name: String,
  price: Number,
  image: { bucket: String, objectId: String },
});

await Product.create({
  name: 'Coca-Cola',
  price: 900,
  image: products.ref(meta.objectId), // { bucket: 'products', objectId: 'obj_...' }
});

// Fetch full object (automatically decrypts & verifies SHA-256 checksum)
const file = await products.get(meta.objectId);
// { metadata: ObjectMetadata, data: Buffer } | null

// Read metadata only
const info = await products.head(meta.objectId);

// List all objects in bucket
const all = await products.list();

// Delete object (removes local payload, metadata, and remote backup if configured)
await products.delete(meta.objectId);
```

### `ObjectMetadata` Shape

```ts
interface ObjectMetadata {
  objectId: string;
  bucket: string;
  originalName?: string;
  mimeType: string;
  originalMimeType: string;
  category: 'image' | 'video' | 'pdf' | 'binary';
  size: number;
  checksum: string;          // SHA-256 hex of plaintext payload
  encrypted: boolean;
  encryptionEnvelope?: { algorithm: 'aes-256-gcm'; keyId: string; iv: string; authTag: string };
  storageLocation: string;   // Relative path inside object root
  createdAt: string;
  version: number;
  syncState: 'local' | 'pending' | 'available' | 'failed';
  lastSyncError?: string;
  thumbnailObjectId?: string;
}
```

---

## 3. Video & Large File Byte-Range Streaming

Videos (`MP4`, `MOV`, `WebM`) and PDFs are stored in their **original formats** without transcoding and support byte-range streaming via `bucket.createReadStream()`:

```ts
// Example: HTTP 206 Partial Content video streaming in Express/Node
const videos = db.storage.bucket('promos');
const { stream, metadata, start, end } = videos.createReadStream(videoId, {
  start: 0,
  end: 1024 * 1024 - 1, // First 1 MB chunk
});

res.writeHead(206, {
  'Content-Type': metadata.mimeType,
  'Content-Range': `bytes ${start}-${end}/${metadata.size}`,
  'Content-Length': end - start + 1,
  'Accept-Ranges': 'bytes',
});
stream.pipe(res);
```

---

## 4. Media & Image Processing Utilities

KitDB exports its media helpers for direct use or custom codec integration (such as a Rust WebP encoder or Sharp):

- `detectFileSignature(buf: Buffer): DetectedFileSignature` — Validates magic bytes for JPEG, PNG, WebP, GIF, MP4, MOV, WebM, and PDF (prevents spoofed MIME types).
- `processImageBuffer(buf: Buffer, config?: ImageProcessingConfig): Promise<ProcessedImageResult>` — Uses custom `config.processor` if provided, then optional `sharp` if installed, or built-in zero-dependency metadata stripping.
- `stripJpegMetadata(buf: Buffer): Buffer` — Removes APP1 (EXIF/GPS/XMP), APP13 (IPTC), and COM segments from JPEGs.
- `stripPngMetadata(buf: Buffer): Buffer` — Removes `tEXt`, `iTXt`, `zTXt`, and `eXIf` chunks from PNGs.
- `stripWebpMetadata(buf: Buffer): Buffer` — Removes `EXIF` and `XMP ` RIFF chunks from WebP images.

### Plugging in a Custom Image Processor (e.g., Rust WebP Encoder)

```ts
storage: {
  provider: 'local',
  path: './objects',
  images: {
    format: 'webp',
    quality: 82,
    processor: async (input, detected, cfg) => {
      const webpBuffer = await myRustWebpEncode(input, { quality: cfg.quality });
      return {
        data: webpBuffer,
        mimeType: 'image/webp',
        extension: '.webp',
        strippedMetadata: true,
        converted: true,
      };
    },
  },
}
```

---

## 5. Independent Object Backups & Reference Coordination

When `storage.backup` is configured, KitDB registers an independent `object-backup` background worker, and you can also invoke backups/restores manually:

```ts
// Upload pending/failed objects to Filesystem / GCS / S3 and verify remote SHA-256
const report = await db.storage.runObjectBackup();
// { uploaded: 12, verified: 12, failed: 0, errors: [] }

// Restore a missing local object from backup destination
const restored = await db.storage.restoreObjectFromBackup('products', 'obj_123');

// Verify all { bucket, objectId } references stored across ALL database documents!
const refCheck = await db.verifyObjectReferences();
// { ok: true, checked: 50, missing: [], pendingBackup: [], failedBackup: [] }
```

### Object Sync States

| State | Meaning |
| --- | --- |
| `'local'` | Stored locally (no remote object backup destination configured) |
| `'pending'` | Saved locally, waiting for `object-backup` worker to upload & verify |
| `'available'` | Uploaded to backup destination and SHA-256 checksum verified |
| `'failed'` | Upload failed (`metadata.lastSyncError` populated); will be retried |
