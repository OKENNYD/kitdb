import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KitBackupError, KitDBError } from '../errors.js';

export type ObjectBackupProvider = 'filesystem' | 'gcs' | 's3';

export interface ObjectBackupConfig {
  provider: ObjectBackupProvider;
  /** Required when provider === 'filesystem'. */
  path?: string;
  /** Required when provider === 'gcs' or 's3'. */
  bucket?: string;
  /** Optional prefix/folder inside cloud bucket. */
  prefix?: string;
  /** Optional S3 region/endpoint or GCS projectId. */
  region?: string;
  endpoint?: string;
  projectId?: string;
  /** Optional injected cloud destination implementation (for custom SDKs or unit testing). */
  client?: CloudObjectClientLike;
}

export interface CloudObjectClientLike {
  putObject(key: string, data: Buffer, metadata?: Record<string, string>): Promise<void>;
  getObject(key: string): Promise<Buffer | null>;
  deleteObject(key: string): Promise<void>;
  headObject?(key: string): Promise<{ size: number; sha256?: string } | null>;
}

export interface ObjectBackupDestination {
  readonly provider: ObjectBackupProvider;
  put(relKey: string, data: Buffer, sha256: string): Promise<void>;
  get(relKey: string): Promise<Buffer | null>;
  verify(relKey: string, expectedSha256: string): Promise<boolean>;
  delete(relKey: string): Promise<void>;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Enforces Section 9 rule: Object backups MUST ONLY use filesystem, GCS, or S3 — NEVER MongoDB or PostgreSQL.
 */
export function validateObjectBackupConfig(cfg: ObjectBackupConfig): void {
  const provider = String((cfg as { provider: unknown }).provider ?? '');
  if (provider === 'mongodb' || provider === 'postgresql') {
    throw new KitDBError(
      `Invalid object storage backup provider "${provider}": binary object backups must use "filesystem", "gcs", or "s3" — never MongoDB or PostgreSQL.`,
      'KITDB_INVALID_OBJECT_BACKUP_PROVIDER'
    );
  }
  if (!['filesystem', 'gcs', 's3'].includes(provider)) {
    throw new KitDBError(
      `Unsupported object storage backup provider "${provider}". Allowed: "filesystem", "gcs", "s3".`,
      'KITDB_INVALID_OBJECT_BACKUP_PROVIDER'
    );
  }
  if (provider === 'filesystem' && !cfg.path) {
    throw new KitDBError(
      'Object storage filesystem backup requires "path".',
      'KITDB_INVALID_CONFIG'
    );
  }
  if ((provider === 'gcs' || provider === 's3') && !cfg.bucket) {
    throw new KitDBError(
      `Object storage "${provider}" backup requires "bucket".`,
      'KITDB_INVALID_CONFIG'
    );
  }
}

export class FilesystemObjectBackupDestination
  implements ObjectBackupDestination
{
  public readonly provider = 'filesystem' as const;
  private readonly rootDir: string;

  constructor(destPath: string) {
    this.rootDir = path.resolve(destPath);
  }

  private resolvePath(relKey: string): string {
    return path.join(this.rootDir, relKey);
  }

  async put(relKey: string, data: Buffer, sha256: string): Promise<void> {
    const target = this.resolvePath(relKey);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, target);
    fs.writeFileSync(`${target}.sha256`, sha256, 'utf8');
  }

  async get(relKey: string): Promise<Buffer | null> {
    const target = this.resolvePath(relKey);
    if (!fs.existsSync(target)) return null;
    return fs.readFileSync(target);
  }

  async verify(relKey: string, expectedSha256: string): Promise<boolean> {
    const target = this.resolvePath(relKey);
    if (!fs.existsSync(target)) return false;
    const data = fs.readFileSync(target);
    return sha256Hex(data) === expectedSha256;
  }

  async delete(relKey: string): Promise<void> {
    const target = this.resolvePath(relKey);
    if (fs.existsSync(target)) fs.unlinkSync(target);
    if (fs.existsSync(`${target}.sha256`)) fs.unlinkSync(`${target}.sha256`);
  }
}

export class CloudObjectBackupDestination implements ObjectBackupDestination {
  public readonly provider: 'gcs' | 's3';
  private readonly config: ObjectBackupConfig;
  private client: CloudObjectClientLike | null = null;

  constructor(config: ObjectBackupConfig) {
    if (config.provider !== 'gcs' && config.provider !== 's3') {
      throw new KitBackupError('CloudObjectBackupDestination requires gcs or s3');
    }
    this.provider = config.provider;
    this.config = config;
    if (config.client) {
      this.client = config.client;
    }
  }

  private fullKey(relKey: string): string {
    const clean = relKey.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.config.prefix
      ? `${this.config.prefix.replace(/\/+$/, '')}/${clean}`
      : clean;
  }

  private async ensureClient(): Promise<CloudObjectClientLike> {
    if (this.client) return this.client;

    if (this.provider === 'gcs') {
      try {
        const modName = '@google-cloud/storage';
        const gcsMod = (await import(modName)) as {
          Storage: new (opts?: Record<string, unknown>) => {
            bucket(name: string): {
              file(key: string): {
                save(data: Buffer, opts?: Record<string, unknown>): Promise<void>;
                download(): Promise<[Buffer]>;
                delete(opts?: Record<string, unknown>): Promise<void>;
                exists(): Promise<[boolean]>;
              };
            };
          };
        };
        const storage = new gcsMod.Storage({ projectId: this.config.projectId });
        const bucket = storage.bucket(this.config.bucket!);
        this.client = {
          async putObject(key, data, metadata) {
            await bucket.file(key).save(data, { metadata: { metadata } });
          },
          async getObject(key) {
            const [exists] = await bucket.file(key).exists();
            if (!exists) return null;
            const [buf] = await bucket.file(key).download();
            return buf;
          },
          async deleteObject(key) {
            await bucket.file(key).delete({ ignoreNotFound: true });
          },
        };
        return this.client;
      } catch (err) {
        throw new KitBackupError(
          `Failed to load/connect GCS client ("@google-cloud/storage"): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    // S3-compatible
    try {
      const modName = '@aws-sdk/client-s3';
      const s3Mod = (await import(modName)) as {
        S3Client: new (opts?: Record<string, unknown>) => {
          send(cmd: unknown): Promise<{ Body?: { transformToByteArray(): Promise<Uint8Array> } }>;
        };
        PutObjectCommand: new (input: Record<string, unknown>) => unknown;
        GetObjectCommand: new (input: Record<string, unknown>) => unknown;
        DeleteObjectCommand: new (input: Record<string, unknown>) => unknown;
      };
      const s3 = new s3Mod.S3Client({
        region: this.config.region ?? 'us-east-1',
        endpoint: this.config.endpoint,
      });
      const bucketName = this.config.bucket!;
      this.client = {
        async putObject(key, data, metadata) {
          await s3.send(
            new s3Mod.PutObjectCommand({
              Bucket: bucketName,
              Key: key,
              Body: data,
              Metadata: metadata,
            })
          );
        },
        async getObject(key) {
          try {
            const res = await s3.send(
              new s3Mod.GetObjectCommand({ Bucket: bucketName, Key: key })
            );
            if (!res.Body) return null;
            return Buffer.from(await res.Body.transformToByteArray());
          } catch {
            return null;
          }
        },
        async deleteObject(key) {
          await s3.send(
            new s3Mod.DeleteObjectCommand({ Bucket: bucketName, Key: key })
          );
        },
      };
      return this.client;
    } catch (err) {
      throw new KitBackupError(
        `Failed to load/connect S3 client ("@aws-sdk/client-s3"): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  async put(relKey: string, data: Buffer, sha256: string): Promise<void> {
    const client = await this.ensureClient();
    await client.putObject(this.fullKey(relKey), data, { sha256 });
  }

  async get(relKey: string): Promise<Buffer | null> {
    const client = await this.ensureClient();
    return client.getObject(this.fullKey(relKey));
  }

  async verify(relKey: string, expectedSha256: string): Promise<boolean> {
    const data = await this.get(relKey);
    if (!data) return false;
    return sha256Hex(data) === expectedSha256;
  }

  async delete(relKey: string): Promise<void> {
    const client = await this.ensureClient();
    await client.deleteObject(this.fullKey(relKey));
  }
}

export function createObjectBackupDestination(
  config: ObjectBackupConfig
): ObjectBackupDestination {
  validateObjectBackupConfig(config);
  if (config.provider === 'filesystem') {
    return new FilesystemObjectBackupDestination(config.path!);
  }
  return new CloudObjectBackupDestination(config);
}
