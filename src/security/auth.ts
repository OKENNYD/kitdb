import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KitAccessDeniedError, KitDBError } from '../errors.js';

export interface LocalAuthCredentials {
  username: string;
  password: string;
}

export interface PurposeKeySet {
  keyId: string;
  databaseKey: Buffer;
  objectKey: Buffer;
  backupKey: Buffer;
  jwtKey: Buffer;
  fieldKey: Buffer;
  zeroize(): void;
}

interface WrappedKeyBlob {
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

interface VaultFileFormat {
  version: 1;
  username: string;
  keyId: string;
  passwordHash: string;
  wrappedByPassword: WrappedKeyBlob;
  wrappedByRecovery: WrappedKeyBlob;
  createdAt: string;
  updatedAt: string;
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

/**
 * Application password hashing with automatic unique 16-byte salt and optional external pepper.
 * Uses Node.js native memory-hard scrypt (and constant-time verification).
 */
export function hashPassword(
  password: string,
  options: { pepper?: string } = {}
): string {
  const salt = crypto.randomBytes(16);
  const input = options.pepper ? `${password}\0${options.pepper}` : password;
  const derived = crypto.scryptSync(input, salt, 64, SCRYPT_PARAMS);
  return `scrypt$v1$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(
  password: string,
  encodedHash: string,
  options: { pepper?: string } = {}
): boolean {
  const parts = encodedHash.split('$');
  if (parts.length !== 7 || parts[0] !== 'scrypt' || parts[1] !== 'v1') {
    return false;
  }
  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  const salt = Buffer.from(parts[5], 'hex');
  const expected = Buffer.from(parts[6], 'hex');
  const input = options.pepper ? `${password}\0${options.pepper}` : password;
  const actual = crypto.scryptSync(input, salt, expected.length, { N, r, p });
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Derive strictly separated 256-bit purpose keys via HKDF-SHA256 from a single random Master DEK.
 * Ensures database, object storage, backups, field encryption, and JWT signing never reuse keys.
 */
export function derivePurposeKeys(
  masterDek: Buffer,
  keyId = 'v1'
): PurposeKeySet {
  const derive = (info: string): Buffer =>
    Buffer.from(
      crypto.hkdfSync('sha256', masterDek, Buffer.from(keyId, 'utf8'), Buffer.from(info, 'utf8'), 32)
    );

  const databaseKey = derive('kitdb:purpose:database:v1');
  const objectKey = derive('kitdb:purpose:object:v1');
  const backupKey = derive('kitdb:purpose:backup:v1');
  const jwtKey = derive('kitdb:purpose:jwt:v1');
  const fieldKey = derive('kitdb:purpose:field:v1');

  return {
    keyId,
    databaseKey,
    objectKey,
    backupKey,
    jwtKey,
    fieldKey,
    zeroize(): void {
      databaseKey.fill(0);
      objectKey.fill(0);
      backupKey.fill(0);
      jwtKey.fill(0);
      fieldKey.fill(0);
    },
  };
}

function wrapDek(dek: Buffer, secret: string): WrappedKeyBlob {
  const salt = crypto.randomBytes(16);
  const kek = crypto.scryptSync(secret, salt, 32, SCRYPT_PARAMS);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const ciphertext = Buffer.concat([cipher.update(dek), cipher.final()]);
  const authTag = cipher.getAuthTag();
  kek.fill(0);
  return {
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: ciphertext.toString('hex'),
  };
}

function unwrapDek(blob: WrappedKeyBlob, secret: string): Buffer {
  const salt = Buffer.from(blob.salt, 'hex');
  const kek = crypto.scryptSync(secret, salt, 32, SCRYPT_PARAMS);
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      kek,
      Buffer.from(blob.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(blob.authTag, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(blob.ciphertext, 'hex')),
      decipher.final(),
    ]);
  } finally {
    kek.fill(0);
  }
}

/**
 * Local database authentication vault using envelope encryption.
 * The local DB password unlocks a randomly generated 256-bit Master DEK (and never gets stored in plaintext).
 */
export class LocalAuthVault {
  private readonly vaultPath: string;

  constructor(dbPath: string) {
    this.vaultPath = path.join(path.resolve(dbPath), 'kitdb.vault.json');
  }

  exists(): boolean {
    return fs.existsSync(this.vaultPath);
  }

  /**
   * Initialize a brand-new vault or unlock an existing vault with username/password.
   * Returns purpose-separated encryption keys (plus `recoveryKey` on first creation).
   */
  initializeOrUnlock(creds: LocalAuthCredentials): {
    keys: PurposeKeySet;
    created: boolean;
    recoveryKey?: string;
  } {
    if (!creds.username || !creds.password) {
      throw new KitAccessDeniedError('unlock', 'local-database');
    }

    if (!this.exists()) {
      fs.mkdirSync(path.dirname(this.vaultPath), { recursive: true });
      const masterDek = crypto.randomBytes(32);
      const recoveryKey = `kitrec_${crypto.randomBytes(24).toString('hex')}`;
      const now = new Date().toISOString();

      const vault: VaultFileFormat = {
        version: 1,
        username: creds.username,
        keyId: 'v1',
        passwordHash: hashPassword(creds.password),
        wrappedByPassword: wrapDek(masterDek, creds.password),
        wrappedByRecovery: wrapDek(masterDek, recoveryKey),
        createdAt: now,
        updatedAt: now,
      };

      fs.writeFileSync(this.vaultPath, JSON.stringify(vault, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });

      const keys = derivePurposeKeys(masterDek, vault.keyId);
      masterDek.fill(0);
      return { keys, created: true, recoveryKey };
    }

    const vault = JSON.parse(
      fs.readFileSync(this.vaultPath, 'utf8')
    ) as VaultFileFormat;

    if (
      vault.username !== creds.username ||
      !verifyPassword(creds.password, vault.passwordHash)
    ) {
      throw new KitAccessDeniedError('unlock', 'Invalid database credentials');
    }

    let masterDek: Buffer;
    try {
      masterDek = unwrapDek(vault.wrappedByPassword, creds.password);
    } catch {
      throw new KitAccessDeniedError('unlock', 'Failed to unwrap database key');
    }

    const keys = derivePurposeKeys(masterDek, vault.keyId);
    masterDek.fill(0);
    return { keys, created: false };
  }

  /**
   * Unlock the local database using the recovery key (e.g., if password was lost).
   */
  unlockWithRecoveryKey(recoveryKey: string): PurposeKeySet {
    if (!this.exists()) {
      throw new KitDBError('Auth vault does not exist', 'KITDB_VAULT_MISSING');
    }
    const vault = JSON.parse(
      fs.readFileSync(this.vaultPath, 'utf8')
    ) as VaultFileFormat;
    let masterDek: Buffer;
    try {
      masterDek = unwrapDek(vault.wrappedByRecovery, recoveryKey);
    } catch {
      throw new KitAccessDeniedError('unlock', 'Invalid recovery key');
    }
    const keys = derivePurposeKeys(masterDek, vault.keyId);
    masterDek.fill(0);
    return keys;
  }

  /**
   * Re-wrap the Master DEK under a new password without needing to re-encrypt the database.
   */
  changePassword(
    username: string,
    currentPassword: string,
    newPassword: string
  ): void {
    if (!this.exists()) {
      throw new KitDBError('Auth vault does not exist', 'KITDB_VAULT_MISSING');
    }
    const vault = JSON.parse(
      fs.readFileSync(this.vaultPath, 'utf8')
    ) as VaultFileFormat;
    if (
      vault.username !== username ||
      !verifyPassword(currentPassword, vault.passwordHash)
    ) {
      throw new KitAccessDeniedError('changePassword', 'Invalid current credentials');
    }
    const masterDek = unwrapDek(vault.wrappedByPassword, currentPassword);
    try {
      vault.passwordHash = hashPassword(newPassword);
      vault.wrappedByPassword = wrapDek(masterDek, newPassword);
      vault.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.vaultPath, JSON.stringify(vault, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } finally {
      masterDek.fill(0);
    }
  }
}

const SENSITIVE_JWT_KEYS = new Set([
  'password',
  'passwordHash',
  'secret',
  'privateKey',
  'encryptionKey',
  'recoveryKey',
]);

function b64urlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function b64urlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

/**
 * Strict HS256 JWT utility enforcing algorithm validation, expiration, and non-sensitive payloads.
 */
export class KitJwt {
  private readonly signingKey: Buffer;

  constructor(signingKey: Buffer | string) {
    this.signingKey = Buffer.isBuffer(signingKey)
      ? Buffer.from(signingKey)
      : crypto.createHash('sha256').update(signingKey).digest();
  }

  sign(
    payload: Record<string, unknown>,
    options: { expiresInSeconds: number; subject?: string; issuer?: string }
  ): string {
    for (const k of Object.keys(payload)) {
      if (SENSITIVE_JWT_KEYS.has(k)) {
        throw new KitDBError(
          `Sensitive field "${k}" must not be placed inside a JWT payload`,
          'KITDB_JWT_UNSAFE_PAYLOAD'
        );
      }
    }
    if (!Number.isFinite(options.expiresInSeconds) || options.expiresInSeconds <= 0) {
      throw new KitDBError(
        'JWT expiresInSeconds must be a positive number',
        'KITDB_JWT_INVALID_EXP'
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const fullPayload: Record<string, unknown> = {
      ...payload,
      iat: nowSec,
      exp: nowSec + Math.floor(options.expiresInSeconds),
    };
    if (options.subject) fullPayload.sub = options.subject;
    if (options.issuer) fullPayload.iss = options.issuer;

    const headerPart = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payloadPart = b64urlEncode(JSON.stringify(fullPayload));
    const signingInput = `${headerPart}.${payloadPart}`;
    const sig = crypto
      .createHmac('sha256', this.signingKey)
      .update(signingInput)
      .digest();

    return `${signingInput}.${b64urlEncode(sig)}`;
  }

  verify<T extends Record<string, unknown> = Record<string, unknown>>(
    token: string
  ): T {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new KitAccessDeniedError('jwt.verify', 'Malformed JWT');
    }
    const [headerPart, payloadPart, sigPart] = parts;
    let header: { alg?: string; typ?: string };
    try {
      header = JSON.parse(b64urlDecode(headerPart).toString('utf8')) as {
        alg?: string;
        typ?: string;
      };
    } catch {
      throw new KitAccessDeniedError('jwt.verify', 'Invalid JWT header');
    }

    // Strict algorithm enforcement: reject `none` or anything other than HS256
    if (header.alg !== 'HS256') {
      throw new KitAccessDeniedError(
        'jwt.verify',
        `Unsupported or rejected JWT algorithm: ${String(header.alg)}`
      );
    }

    const expectedSig = crypto
      .createHmac('sha256', this.signingKey)
      .update(`${headerPart}.${payloadPart}`)
      .digest();
    const actualSig = b64urlDecode(sigPart);
    if (
      actualSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(actualSig, expectedSig)
    ) {
      throw new KitAccessDeniedError('jwt.verify', 'Invalid JWT signature');
    }

    const payload = JSON.parse(
      b64urlDecode(payloadPart).toString('utf8')
    ) as T & { exp?: number };

    if (typeof payload.exp !== 'number') {
      throw new KitAccessDeniedError('jwt.verify', 'JWT missing exp claim');
    }
    if (Math.floor(Date.now() / 1000) >= payload.exp) {
      throw new KitAccessDeniedError('jwt.verify', 'JWT expired');
    }

    return payload;
  }
}
