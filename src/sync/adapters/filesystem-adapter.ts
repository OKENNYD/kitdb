import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  PullBatchResult,
  PushBatchResult,
  RemoteChange,
  SyncAdapter,
  SyncPushItem,
} from '../types.js';

export interface FilesystemSyncOptions {
  id?: string;
  /** Target directory path (local, external USB drive, or network share). */
  destination: string;
}

interface FsSyncManifest {
  adapterId: string;
  updatedAt: string;
  fullExports: Array<{ file: string; createdAt: string; sha256: string; docCount: number }>;
  incrementalFiles: Array<{
    file: string;
    createdAt: string;
    sha256: string;
    count: number;
    firstSeq: number;
    lastSeq: number;
  }>;
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Filesystem Sync Adapter:
 * Supports full exports, incremental JSONL change exports, SHA-256 verification,
 * and bidirectional pull/restore from any local, external, or network filesystem path.
 */
export class FilesystemSyncAdapter implements SyncAdapter {
  public readonly id: string;
  public readonly type = 'filesystem' as const;
  public readonly destination: string;
  private readonly manifestPath: string;

  constructor(options: FilesystemSyncOptions) {
    this.id = options.id ?? 'filesystem';
    this.destination = path.resolve(options.destination);
    this.manifestPath = path.join(this.destination, 'sync-manifest.json');
  }

  private ensureDirs(): void {
    fs.mkdirSync(path.join(this.destination, 'full'), { recursive: true });
    fs.mkdirSync(path.join(this.destination, 'incremental'), { recursive: true });
  }

  private loadManifest(): FsSyncManifest {
    if (!fs.existsSync(this.manifestPath)) {
      return {
        adapterId: this.id,
        updatedAt: new Date().toISOString(),
        fullExports: [],
        incrementalFiles: [],
      };
    }
    return JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as FsSyncManifest;
  }

  private saveManifest(m: FsSyncManifest): void {
    m.updatedAt = new Date().toISOString();
    const tmp = `${this.manifestPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(m, null, 2), 'utf8');
    fs.renameSync(tmp, this.manifestPath);
  }

  async pushFull(
    collections: Record<string, Array<Record<string, unknown>>>
  ): Promise<{ pushed: number }> {
    this.ensureDirs();
    const lines: string[] = [];
    let count = 0;
    for (const [collection, docs] of Object.entries(collections)) {
      for (const doc of docs) {
        lines.push(JSON.stringify({ collection, doc }));
        count++;
      }
    }
    const content = lines.length > 0 ? lines.join('\n') + '\n' : '';
    const fileName = `full_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.jsonl`;
    const relPath = path.join('full', fileName);
    fs.writeFileSync(path.join(this.destination, relPath), content, 'utf8');

    const manifest = this.loadManifest();
    manifest.fullExports.push({
      file: relPath,
      createdAt: new Date().toISOString(),
      sha256: sha256(content),
      docCount: count,
    });
    this.saveManifest(manifest);

    return { pushed: count };
  }

  async pushChanges(events: SyncPushItem[]): Promise<PushBatchResult> {
    if (events.length === 0) return { succeededSeqs: [], failed: [] };
    this.ensureDirs();

    const content = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const fileName = `inc_${String(events[0].seq).padStart(12, '0')}_${String(events[events.length - 1].seq).padStart(12, '0')}.jsonl`;
    const relPath = path.join('incremental', fileName);
    fs.writeFileSync(path.join(this.destination, relPath), content, 'utf8');

    const manifest = this.loadManifest();
    manifest.incrementalFiles.push({
      file: relPath,
      createdAt: new Date().toISOString(),
      sha256: sha256(content),
      count: events.length,
      firstSeq: events[0].seq,
      lastSeq: events[events.length - 1].seq,
    });
    this.saveManifest(manifest);

    return {
      succeededSeqs: events.map((e) => e.seq),
      failed: [],
    };
  }

  /**
   * Pull changes written to the filesystem sync folder (for bidirectional sync / restore).
   */
  async pullChanges(sinceCursor: string | null): Promise<PullBatchResult> {
    if (!fs.existsSync(this.manifestPath)) {
      return { changes: [], nextCursor: sinceCursor };
    }
    const manifest = this.loadManifest();
    const afterIdx = sinceCursor ? Number(sinceCursor) : -1;
    const changes: RemoteChange[] = [];

    for (let i = afterIdx + 1; i < manifest.incrementalFiles.length; i++) {
      const meta = manifest.incrementalFiles[i];
      const fullPath = path.join(this.destination, meta.file);
      if (!fs.existsSync(fullPath)) continue;
      const raw = fs.readFileSync(fullPath, 'utf8');
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const item = JSON.parse(trimmed) as SyncPushItem;
        changes.push({
          collection: item.collection,
          docId: item.docId,
          op: item.op,
          doc: item.doc,
          updatedAt: item.timestamp,
          tombstone: item.tombstone,
        });
      }
    }

    const nextCursor =
      manifest.incrementalFiles.length > 0
        ? String(manifest.incrementalFiles.length - 1)
        : sinceCursor;

    return { changes, nextCursor };
  }

  /**
   * Verify SHA-256 checksums of all full and incremental sync files in the destination folder.
   */
  verifySyncFiles(): { valid: boolean; filesChecked: number; errors: string[] } {
    if (!fs.existsSync(this.manifestPath)) {
      return { valid: true, filesChecked: 0, errors: [] };
    }
    const manifest = this.loadManifest();
    const errors: string[] = [];
    let filesChecked = 0;

    for (const f of [...manifest.fullExports, ...manifest.incrementalFiles]) {
      filesChecked++;
      const fullPath = path.join(this.destination, f.file);
      if (!fs.existsSync(fullPath)) {
        errors.push(`Missing file: ${f.file}`);
        continue;
      }
      const content = fs.readFileSync(fullPath, 'utf8');
      if (sha256(content) !== f.sha256) {
        errors.push(`Checksum mismatch: ${f.file}`);
      }
    }

    return { valid: errors.length === 0, filesChecked, errors };
  }
}
