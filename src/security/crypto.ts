import crypto from 'node:crypto';
import type {
  BatchOp,
  DurabilityPolicy,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageSnapshot,
  StorageStats,
} from '../engine/types.js';
import { KitDBError } from '../errors.js';

export interface EncryptionConfig {
  /** Primary encryption key (32-byte Buffer or UTF-8/hex passphrase hashed via SHA-256). */
  key: string | Buffer;
  /** Key identifier for key rotation tracking (default: 'v1'). */
  keyId?: string;
  /** Previous keys retained for decrypting data encrypted before key rotation. */
  previousKeys?: Record<string, string | Buffer>;
}

function deriveKey32(raw: string | Buffer): Buffer {
  if (Buffer.isBuffer(raw) && raw.length === 32) {
    return Buffer.from(raw);
  }
  return crypto.createHash('sha256').update(raw).digest();
}

/**
 * KeyRing managing active and retired AES-256-GCM encryption keys for zero-downtime key rotation.
 */
export class KeyRing {
  private activeKeyId: string;
  private keys = new Map<string, Buffer>();

  constructor(config: EncryptionConfig) {
    this.activeKeyId = config.keyId ?? 'v1';
    this.keys.set(this.activeKeyId, deriveKey32(config.key));
    if (config.previousKeys) {
      for (const [id, k] of Object.entries(config.previousKeys)) {
        this.keys.set(id, deriveKey32(k));
      }
    }
  }

  getActiveKeyId(): string {
    return this.activeKeyId;
  }

  getKey(keyId: string): Buffer {
    const k = this.keys.get(keyId);
    if (!k) {
      throw new KitDBError(
        `Encryption key "${keyId}" not found in KeyRing`,
        'KITDB_KEY_NOT_FOUND'
      );
    }
    return k;
  }

  addAndActivateKey(newKeyId: string, newKey: string | Buffer): void {
    this.keys.set(newKeyId, deriveKey32(newKey));
    this.activeKeyId = newKeyId;
  }

  listKeyIds(): string[] {
    return Array.from(this.keys.keys());
  }
}

const ENC_PREFIX = 'kitenc:v1:';

export function encryptBuffer(
  plaintext: Buffer,
  keyRing: KeyRing
): { keyId: string; iv: string; authTag: string; ciphertext: Buffer } {
  const keyId = keyRing.getActiveKeyId();
  const key = keyRing.getKey(keyId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    keyId,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: encrypted,
  };
}

export function decryptBuffer(
  ciphertext: Buffer,
  keyRing: KeyRing,
  meta: { keyId: string; iv: string; authTag: string }
): Buffer {
  const key = keyRing.getKey(meta.keyId);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(meta.iv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(meta.authTag, 'hex'));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptString(plaintext: string, keyRing: KeyRing): string {
  const { keyId, iv, authTag, ciphertext } = encryptBuffer(
    Buffer.from(plaintext, 'utf8'),
    keyRing
  );
  return `${ENC_PREFIX}${keyId}:${iv}:${authTag}:${ciphertext.toString('base64')}`;
}

export function decryptString(encoded: string, keyRing: KeyRing): string {
  if (!encoded.startsWith(ENC_PREFIX)) {
    // Allow transparent reading of pre-encryption plaintext during migration
    return encoded;
  }
  const rest = encoded.slice(ENC_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 4) {
    throw new KitDBError('Corrupted encrypted record envelope', 'KITDB_CRYPTO_ERROR');
  }
  const [keyId, iv, authTag, b64] = parts;
  const plain = decryptBuffer(Buffer.from(b64, 'base64'), keyRing, {
    keyId,
    iv,
    authTag,
  });
  return plain.toString('utf8');
}

/**
 * Transparent AES-256-GCM encryption-at-rest wrapper around any KitDB StorageEngine.
 * Supports online key rotation across all stored records in atomic batches.
 */
export class EncryptedStorageEngine implements StorageEngine {
  private readonly inner: StorageEngine;
  public readonly keyRing: KeyRing;

  constructor(inner: StorageEngine, config: EncryptionConfig | KeyRing) {
    this.inner = inner;
    this.keyRing = config instanceof KeyRing ? config : new KeyRing(config);
  }

  get engineName(): 'native-kitdb' | 'file' | 'memory' {
    return this.inner.engineName;
  }

  get location(): string {
    return this.inner.location;
  }

  get durability(): DurabilityPolicy {
    return this.inner.durability;
  }

  open(): void {
    this.inner.open();
  }

  close(): void {
    this.inner.close();
  }

  isOpen(): boolean {
    return this.inner.isOpen();
  }

  put(key: string, value: string, sync?: boolean): void {
    this.inner.put(key, encryptString(value, this.keyRing), sync);
  }

  get(key: string): string | null {
    const raw = this.inner.get(key);
    return raw === null ? null : decryptString(raw, this.keyRing);
  }

  del(key: string, sync?: boolean): void {
    this.inner.del(key, sync);
  }

  batch(ops: BatchOp[], sync?: boolean): void {
    const encOps: BatchOp[] = ops.map((op) =>
      op.type === 'put'
        ? {
            type: 'put',
            key: op.key,
            value: encryptString(op.value ?? '', this.keyRing),
          }
        : op
    );
    this.inner.batch(encOps, sync);
  }

  scan(options?: ScanOptions): KVEntry[] {
    return this.inner.scan(options).map((e) => ({
      key: e.key,
      value: decryptString(e.value, this.keyRing),
    }));
  }

  async batchAsync(ops: BatchOp[], sync?: boolean): Promise<void> {
    const encOps: BatchOp[] = ops.map((op) =>
      op.type === 'put'
        ? {
            type: 'put',
            key: op.key,
            value: encryptString(op.value ?? '', this.keyRing),
          }
        : op
    );
    await this.inner.batchAsync(encOps, sync);
  }

  async scanAsync(options?: ScanOptions): Promise<KVEntry[]> {
    const entries = await this.inner.scanAsync(options);
    return entries.map((e) => ({
      key: e.key,
      value: decryptString(e.value, this.keyRing),
    }));
  }

  createSnapshot(): StorageSnapshot {
    const innerSnap = this.inner.createSnapshot();
    const keyRing = this.keyRing;
    return {
      get(key: string): string | null {
        const raw = innerSnap.get(key);
        return raw === null ? null : decryptString(raw, keyRing);
      },
      scan(options?: ScanOptions): KVEntry[] {
        return innerSnap.scan(options).map((e) => ({
          key: e.key,
          value: decryptString(e.value, keyRing),
        }));
      },
      release(): void {
        innerSnap.release();
      },
    };
  }

  /**
   * Rotate the active encryption key and re-encrypt all stored records with the new key.
   */
  rotateKey(newKeyId: string, newKey: string | Buffer): { reencryptedCount: number } {
    const allPlain = this.scan();
    this.keyRing.addAndActivateKey(newKeyId, newKey);

    const chunkSize = 500;
    for (let i = 0; i < allPlain.length; i += chunkSize) {
      const slice = allPlain.slice(i, i + chunkSize);
      this.batch(
        slice.map((e) => ({ type: 'put' as const, key: e.key, value: e.value })),
        true
      );
    }

    return { reencryptedCount: allPlain.length };
  }

  verifyIntegrity(): IntegrityReport {
    const base = this.inner.verifyIntegrity();
    if (!base.ok) return base;
    // Also verify all encrypted payloads decrypt cleanly with valid GCM auth tags
    try {
      const entries = this.inner.scan();
      for (const e of entries) {
        decryptString(e.value, this.keyRing);
      }
      return { ok: true, keysVerified: entries.length };
    } catch (err) {
      return {
        ok: false,
        keysVerified: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  repair(): void {
    this.inner.repair();
  }

  compactRange(start?: string, end?: string): void {
    this.inner.compactRange(start, end);
  }

  async compactRangeAsync(start?: string, end?: string): Promise<void> {
    await this.inner.compactRangeAsync(start, end);
  }

  getStats(): StorageStats {
    return this.inner.getStats();
  }

  destroy(): void {
    this.inner.destroy();
  }
}

/**
 * Securely stores encrypted external DB credentials / connection strings inside KitDB.
 */
export class CredentialStore {
  private readonly getEngine: () => StorageEngine;
  private readonly keyRing: KeyRing;
  private static readonly PREFIX = 'sec:cred:';

  constructor(getEngine: () => StorageEngine, masterKey: string | Buffer | KeyRing) {
    this.getEngine = getEngine;
    this.keyRing =
      masterKey instanceof KeyRing ? masterKey : new KeyRing({ key: masterKey });
  }

  set(name: string, secret: string | Record<string, unknown>): void {
    const payload = typeof secret === 'string' ? secret : JSON.stringify(secret);
    const enc = encryptString(payload, this.keyRing);
    this.getEngine().put(`${CredentialStore.PREFIX}${name}`, enc, true);
  }

  get(name: string): string | null {
    const raw = this.getEngine().get(`${CredentialStore.PREFIX}${name}`);
    if (raw === null) return null;
    return decryptString(raw, this.keyRing);
  }

  getJson<T = Record<string, unknown>>(name: string): T | null {
    const val = this.get(name);
    return val === null ? null : (JSON.parse(val) as T);
  }

  delete(name: string): void {
    this.getEngine().del(`${CredentialStore.PREFIX}${name}`, true);
  }

  list(): string[] {
    return this.getEngine()
      .scan({ prefix: CredentialStore.PREFIX })
      .map((e) => e.key.slice(CredentialStore.PREFIX.length));
  }
}
