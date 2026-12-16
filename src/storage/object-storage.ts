import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { KitDBError } from '../errors.js';
import {
  decryptBuffer,
  encryptBuffer,
  KeyRing,
  type EncryptionConfig,
} from '../security/crypto.js';
import {
  detectFileSignature,
  processImageBuffer,
  type ImageProcessingConfig,
} from './media.js';
import {
  createObjectBackupDestination,
  validateObjectBackupConfig,
  type ObjectBackupConfig,
  type ObjectBackupDestination,
} from './object-backup.js';

export type ObjectSyncState = 'local' | 'pending' | 'available' | 'failed';

export interface ObjectReference {
  bucket: string;
  objectId: string;
}

export interface ObjectMetadata {
  objectId: string;
  bucket: string;
  originalName?: string;
  mimeType: string;
  originalMimeType: string;
  category: 'image' | 'video' | 'pdf' | 'binary';
  size: number;
  checksum: string;
  encrypted: boolean;
  /** Non-secret envelope metadata (keyId/iv/authTag) — NEVER contains encryption keys. */
  encryptionEnvelope?: {
    algorithm: 'aes-256-gcm';
    keyId: string;
    iv: string;
    authTag: string;
  };
  storageLocation: string;
  createdAt: string;
  version: number;
  syncState: ObjectSyncState;
  lastSyncError?: string;
  thumbnailObjectId?: string;
}

export interface UploadObjectOptions {
  objectId?: string;
  originalName?: string;
  /** Override image processing per upload (set false to store original image unmodified). */
  processImage?: boolean;
  /** Override encryption per upload. */
  encrypt?: boolean;
}

export interface ObjectStorageConfig {
  provider?: 'local' | 'gcs' | 's3';
  path?: string;
  bucket?: string;
  backup?: ObjectBackupConfig;
  images?: ImageProcessingConfig;
  encryption?: EncryptionConfig | KeyRing;
}

export interface ObjectBackupRunReport {
  uploaded: number;
  verified: number;
  failed: number;
  errors: Array<{ objectId: string; error: string }>;
}

export interface ReferenceCheckReport {
  ok: boolean;
  checked: number;
  missing: ObjectReference[];
  pendingBackup: ObjectReference[];
  failedBackup: ObjectReference[];
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function safeBucketName(name: string): string {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
    throw new KitDBError(
      `Invalid bucket name "${name}". Use 1-64 alphanumeric, dash, or underscore characters.`,
      'KITDB_INVALID_BUCKET'
    );
  }
  return name;
}

/**
 * Bucket abstraction for KitDB Object Storage:
 *   const products = db.storage.bucket('products');
 *   const image = await products.upload('./product.jpg');
 *   const file = await products.get(image.objectId);
 */
export class ObjectBucket {
  public readonly name: string;
  private readonly manager: ObjectStorageManager;

  constructor(manager: ObjectStorageManager, name: string) {
    this.manager = manager;
    this.name = safeBucketName(name);
  }

  async upload(
    input: string | Buffer | Uint8Array,
    options: UploadObjectOptions = {}
  ): Promise<ObjectMetadata> {
    return this.manager.uploadToBucket(this.name, input, options);
  }

  async get(
    objectId: string
  ): Promise<{ metadata: ObjectMetadata; data: Buffer } | null> {
    return this.manager.getFromBucket(this.name, objectId);
  }

  /**
   * Byte-range / streaming reader for videos (MP4/MOV/WebM), PDFs, and large files.
   */
  createReadStream(
    objectId: string,
    range?: { start?: number; end?: number }
  ): { stream: Readable; metadata: ObjectMetadata; start: number; end: number } {
    return this.manager.createReadStream(this.name, objectId, range);
  }

  async head(objectId: string): Promise<ObjectMetadata | null> {
    return this.manager.headObject(this.name, objectId);
  }

  async delete(objectId: string): Promise<boolean> {
    return this.manager.deleteFromBucket(this.name, objectId);
  }

  async list(): Promise<ObjectMetadata[]> {
    return this.manager.listBucket(this.name);
  }

  ref(objectId: string): ObjectReference {
    return { bucket: this.name, objectId };
  }
}

/**
 * Independent Local-First Object Storage Manager for binary files, images, videos, and PDFs.
 * Supports buckets, magic-byte validation, WebP/EXIF media processing, byte-range streaming,
 * AES-256-GCM object encryption (using a dedicated objectKey), and independent cloud/FS object backups.
 */
export class ObjectStorageManager {
  public readonly provider: 'local' | 'gcs' | 's3';
  public readonly rootPath: string;
  private readonly imageConfig: ImageProcessingConfig;
  private keyRing: KeyRing | null;
  private backupDest: ObjectBackupDestination | null = null;
  private readonly backupConfig?: ObjectBackupConfig;

  constructor(config: ObjectStorageConfig) {
    this.provider = config.provider ?? 'local';
    this.rootPath = path.resolve(config.path ?? './kitdb-data/objects');
    this.imageConfig = {
      format: 'webp',
      quality: 82,
      generateThumbnail: false,
      stripMetadata: true,
      ...config.images,
    };
    this.keyRing = config.encryption
      ? config.encryption instanceof KeyRing
        ? config.encryption
        : new KeyRing(config.encryption)
      : null;

    if (config.backup) {
      validateObjectBackupConfig(config.backup);
      this.backupConfig = config.backup;
      this.backupDest = createObjectBackupDestination(config.backup);
    }

    fs.mkdirSync(this.rootPath, { recursive: true });
  }

  setKeyRing(keyRing: KeyRing | null): void {
    this.keyRing = keyRing;
  }

  hasBackupDestination(): boolean {
    return this.backupDest !== null;
  }

  getBackupProvider(): ObjectBackupConfig['provider'] | null {
    return this.backupConfig?.provider ?? null;
  }

  bucket(name: string): ObjectBucket {
    return new ObjectBucket(this, name);
  }

  private bucketDir(bucket: string): string {
    return path.join(this.rootPath, safeBucketName(bucket));
  }

  private metaPath(bucket: string, objectId: string): string {
    return path.join(this.bucketDir(bucket), `${objectId}.meta.json`);
  }

  private dataPath(bucket: string, objectId: string, ext: string): string {
    return path.join(this.bucketDir(bucket), `${objectId}${ext}`);
  }

  async uploadToBucket(
    bucket: string,
    input: string | Buffer | Uint8Array,
    options: UploadObjectOptions = {}
  ): Promise<ObjectMetadata> {
    const safeBucket = safeBucketName(bucket);
    const dir = this.bucketDir(safeBucket);
    fs.mkdirSync(dir, { recursive: true });

    let rawBuf: Buffer;
    let originalName = options.originalName;
    if (typeof input === 'string') {
      if (!fs.existsSync(input)) {
        throw new KitDBError(`File not found: ${input}`, 'KITDB_FILE_NOT_FOUND');
      }
      rawBuf = fs.readFileSync(input);
      originalName = originalName ?? path.basename(input);
    } else {
      rawBuf = Buffer.isBuffer(input) ? input : Buffer.from(input);
    }

    const detected = detectFileSignature(rawBuf);
    let finalBuf = rawBuf;
    let finalMime = detected.mimeType;
    let finalExt = detected.extension;
    let thumbnailObjectId: string | undefined;

    // Images: process according to `images` policy (videos & PDFs stay original!)
    if (detected.category === 'image' && options.processImage !== false) {
      const processed = await processImageBuffer(rawBuf, this.imageConfig);
      finalBuf = processed.data;
      finalMime = processed.mimeType;
      finalExt = processed.extension;

      if (processed.thumbnail) {
        const thumbMeta = await this.uploadToBucket(
          safeBucket,
          processed.thumbnail.data,
          {
            originalName: originalName ? `thumb_${originalName}` : 'thumbnail.webp',
            processImage: false,
            encrypt: options.encrypt,
          }
        );
        thumbnailObjectId = thumbMeta.objectId;
      }
    }

    const objectId =
      options.objectId ?? `obj_${crypto.randomBytes(12).toString('hex')}`;
    const checksum = sha256Hex(finalBuf);

    const shouldEncrypt =
      options.encrypt !== undefined ? options.encrypt : this.keyRing !== null;
    let storedBuf = finalBuf;
    let encryptionEnvelope: ObjectMetadata['encryptionEnvelope'];

    if (shouldEncrypt) {
      if (!this.keyRing) {
        throw new KitDBError(
          'Object encryption requested, but no object encryption key is configured',
          'KITDB_CRYPTO_ERROR'
        );
      }
      const enc = encryptBuffer(finalBuf, this.keyRing);
      storedBuf = enc.ciphertext;
      // Store ONLY non-secret envelope metadata — never the encryption key itself!
      encryptionEnvelope = {
        algorithm: 'aes-256-gcm',
        keyId: enc.keyId,
        iv: enc.iv,
        authTag: enc.authTag,
      };
    }

    const targetFile = this.dataPath(
      safeBucket,
      objectId,
      shouldEncrypt ? `${finalExt}.enc` : finalExt
    );
    const tmpFile = `${targetFile}.tmp`;
    fs.writeFileSync(tmpFile, storedBuf);
    fs.renameSync(tmpFile, targetFile);

    const prevMeta = await this.headObject(safeBucket, objectId);
    const metadata: ObjectMetadata = {
      objectId,
      bucket: safeBucket,
      originalName,
      mimeType: finalMime,
      originalMimeType: detected.mimeType,
      category: detected.category,
      size: finalBuf.length,
      checksum,
      encrypted: shouldEncrypt,
      encryptionEnvelope,
      storageLocation: path.relative(this.rootPath, targetFile),
      createdAt: new Date().toISOString(),
      version: prevMeta ? prevMeta.version + 1 : 1,
      syncState: this.backupDest ? 'pending' : 'local',
      thumbnailObjectId,
    };

    const metaFile = this.metaPath(safeBucket, objectId);
    fs.writeFileSync(metaFile, JSON.stringify(metadata, null, 2), 'utf8');
    return metadata;
  }

  async headObject(
    bucket: string,
    objectId: string
  ): Promise<ObjectMetadata | null> {
    const mf = this.metaPath(bucket, objectId);
    if (!fs.existsSync(mf)) return null;
    return JSON.parse(fs.readFileSync(mf, 'utf8')) as ObjectMetadata;
  }

  async getFromBucket(
    bucket: string,
    objectId: string
  ): Promise<{ metadata: ObjectMetadata; data: Buffer } | null> {
    const metadata = await this.headObject(bucket, objectId);
    if (!metadata) return null;

    const fullPath = path.join(this.rootPath, metadata.storageLocation);
    if (!fs.existsSync(fullPath)) {
      return null;
    }

    let buf: Buffer = fs.readFileSync(fullPath);
    if (metadata.encrypted) {
      if (!this.keyRing || !metadata.encryptionEnvelope) {
        throw new KitDBError(
          `Object "${objectId}" is encrypted; cannot decrypt without object key`,
          'KITDB_CRYPTO_ERROR'
        );
      }
      buf = decryptBuffer(buf, this.keyRing, metadata.encryptionEnvelope);
    }

    if (sha256Hex(buf) !== metadata.checksum) {
      throw new KitDBError(
        `Checksum mismatch for object "${bucket}/${objectId}" (possible corruption)`,
        'KITDB_OBJECT_CORRUPT'
      );
    }

    return { metadata, data: buf };
  }

  createReadStream(
    bucket: string,
    objectId: string,
    range?: { start?: number; end?: number }
  ): { stream: Readable; metadata: ObjectMetadata; start: number; end: number } {
    const mf = this.metaPath(bucket, objectId);
    if (!fs.existsSync(mf)) {
      throw new KitDBError(
        `Object "${bucket}/${objectId}" not found`,
        'KITDB_OBJECT_NOT_FOUND'
      );
    }
    const metadata = JSON.parse(fs.readFileSync(mf, 'utf8')) as ObjectMetadata;
    const fullPath = path.join(this.rootPath, metadata.storageLocation);
    if (!fs.existsSync(fullPath)) {
      throw new KitDBError(
        `Object payload missing for "${bucket}/${objectId}"`,
        'KITDB_OBJECT_NOT_FOUND'
      );
    }

    const totalSize = metadata.size;
    const start = Math.max(0, range?.start ?? 0);
    const end = Math.min(totalSize - 1, range?.end ?? totalSize - 1);

    if (!metadata.encrypted) {
      const stream = fs.createReadStream(fullPath, { start, end });
      return { stream, metadata, start, end };
    }

    // Encrypted objects: decrypt authenticated GCM payload then stream requested slice
    if (!this.keyRing || !metadata.encryptionEnvelope) {
      throw new KitDBError(
        `Object "${objectId}" is encrypted; cannot stream without object key`,
        'KITDB_CRYPTO_ERROR'
      );
    }
    const decrypted = decryptBuffer(
      fs.readFileSync(fullPath),
      this.keyRing,
      metadata.encryptionEnvelope
    );
    const slice = decrypted.subarray(start, end + 1);
    return { stream: Readable.from([slice]), metadata, start, end };
  }

  async deleteFromBucket(bucket: string, objectId: string): Promise<boolean> {
    const metadata = await this.headObject(bucket, objectId);
    if (!metadata) return false;
    const fullPath = path.join(this.rootPath, metadata.storageLocation);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    const mf = this.metaPath(bucket, objectId);
    if (fs.existsSync(mf)) fs.unlinkSync(mf);
    if (this.backupDest) {
      try {
        await this.backupDest.delete(metadata.storageLocation);
        await this.backupDest.delete(
          path.join(metadata.bucket, `${metadata.objectId}.meta.json`)
        );
      } catch {
        // ignore remote delete error
      }
    }
    return true;
  }

  async listBucket(bucket: string): Promise<ObjectMetadata[]> {
    const dir = this.bucketDir(bucket);
    if (!fs.existsSync(dir)) return [];
    const results: ObjectMetadata[] = [];
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.meta.json')) continue;
      try {
        results.push(
          JSON.parse(
            fs.readFileSync(path.join(dir, file), 'utf8')
          ) as ObjectMetadata
        );
      } catch {
        // skip corrupted meta
      }
    }
    return results;
  }

  async listAllObjects(): Promise<ObjectMetadata[]> {
    if (!fs.existsSync(this.rootPath)) return [];
    const all: ObjectMetadata[] = [];
    for (const entry of fs.readdirSync(this.rootPath)) {
      const full = path.join(this.rootPath, entry);
      if (fs.statSync(full).isDirectory()) {
        all.push(...(await this.listBucket(entry)));
      }
    }
    return all;
  }

  /**
   * Independent object backup worker pass: uploads pending/failed objects,
   * verifies checksums on the backup destination, and updates object syncState.
   */
  async runObjectBackup(): Promise<ObjectBackupRunReport> {
    if (!this.backupDest) {
      return { uploaded: 0, verified: 0, failed: 0, errors: [] };
    }

    const all = await this.listAllObjects();
    const pending = all.filter((m) => m.syncState !== 'available');

    let uploaded = 0;
    let verified = 0;
    let failed = 0;
    const errors: Array<{ objectId: string; error: string }> = [];

    for (const meta of pending) {
      const localFile = path.join(this.rootPath, meta.storageLocation);
      if (!fs.existsSync(localFile)) {
        failed++;
        errors.push({ objectId: meta.objectId, error: 'Local object payload missing' });
        continue;
      }

      try {
        const storedBuf = fs.readFileSync(localFile);
        const storedSha = sha256Hex(storedBuf);
        await this.backupDest.put(meta.storageLocation, storedBuf, storedSha);
        uploaded++;

        const ok = await this.backupDest.verify(meta.storageLocation, storedSha);
        if (!ok) {
          throw new Error('Remote object checksum verification failed');
        }
        verified++;

        meta.syncState = 'available';
        delete meta.lastSyncError;
        const metaBuf = Buffer.from(JSON.stringify(meta, null, 2), 'utf8');
        await this.backupDest.put(
          path.join(meta.bucket, `${meta.objectId}.meta.json`),
          metaBuf,
          sha256Hex(metaBuf)
        );
        fs.writeFileSync(
          this.metaPath(meta.bucket, meta.objectId),
          metaBuf,
          'utf8'
        );
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push({ objectId: meta.objectId, error: msg });
        meta.syncState = 'failed';
        meta.lastSyncError = msg;
        fs.writeFileSync(
          this.metaPath(meta.bucket, meta.objectId),
          JSON.stringify(meta, null, 2),
          'utf8'
        );
      }
    }

    return { uploaded, verified, failed, errors };
  }

  /**
   * Restore a missing local object from the configured object backup destination.
   */
  async restoreObjectFromBackup(
    bucket: string,
    objectId: string
  ): Promise<ObjectMetadata | null> {
    if (!this.backupDest) return null;
    const metaKey = path.join(safeBucketName(bucket), `${objectId}.meta.json`);
    const metaBuf = await this.backupDest.get(metaKey);
    if (!metaBuf) return null;
    const meta = JSON.parse(metaBuf.toString('utf8')) as ObjectMetadata;
    const payload = await this.backupDest.get(meta.storageLocation);
    if (!payload) return null;

    const localFile = path.join(this.rootPath, meta.storageLocation);
    fs.mkdirSync(path.dirname(localFile), { recursive: true });
    fs.writeFileSync(localFile, payload);
    fs.writeFileSync(this.metaPath(bucket, objectId), metaBuf);
    return meta;
  }

  /**
   * Coordinate database document object references (`{ bucket, objectId }`) with object storage.
   */
  async verifyReferences(refs: ObjectReference[]): Promise<ReferenceCheckReport> {
    const missing: ObjectReference[] = [];
    const pendingBackup: ObjectReference[] = [];
    const failedBackup: ObjectReference[] = [];

    for (const ref of refs) {
      const meta = await this.headObject(ref.bucket, ref.objectId);
      if (!meta) {
        missing.push(ref);
        continue;
      }
      const localFile = path.join(this.rootPath, meta.storageLocation);
      if (!fs.existsSync(localFile)) {
        missing.push(ref);
        continue;
      }
      if (meta.syncState === 'pending') pendingBackup.push(ref);
      if (meta.syncState === 'failed') failedBackup.push(ref);
    }

    return {
      ok: missing.length === 0,
      checked: refs.length,
      missing,
      pendingBackup,
      failedBackup,
    };
  }
}
