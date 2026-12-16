import fs from 'node:fs';
import path from 'node:path';
import type { BackupManager } from '../backup/backup-manager.js';
import type { EngineKind, StorageEngine } from '../engine/index.js';
import type { KitModel } from '../model.js';
import type { AuditLogger } from '../security/access-control.js';
import type { EncryptionConfig, KeyRing } from '../security/crypto.js';

export interface RecoveryReport {
  recovered: boolean;
  stageUsed: 'wal-recovery' | 'repair' | 'snapshot-restore' | 'failed';
  preservedDamagedPath?: string;
  restoredFromBackup?: string;
  details: string[];
}

export interface RecoveryOptions {
  /**
   * Explicit opt-in required for Stage 3 (restoring from backup snapshot).
   * Health checks MUST leave this false so transient failures never trigger destructive restores!
   */
  allowSnapshotRestore?: boolean;
  /** Verified backup directory path to restore from if Stage 1 & 2 cannot repair the DB. */
  backupPath?: string;
  encryption?: EncryptionConfig | KeyRing;
  engine?: EngineKind;
}

export interface RecoveryHost {
  getEngine(): StorageEngine;
  getLocation(): string;
  getModels(): KitModel[];
  getBackupManager(): BackupManager;
  getAuditLogger(): AuditLogger;
  reopen(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Staged Crash Recovery Manager implementing Section 7:
 * 1. WAL Crash Recovery (reopen & replay WAL without data loss)
 * 2. Engine Repair + Index Rebuild
 * 3. Snapshot Restoration (ONLY if Stages 1 & 2 fail and explicitly permitted — always preserving damaged DB first)
 */
export class RecoveryManager {
  private readonly host: RecoveryHost;

  constructor(host: RecoveryHost) {
    this.host = host;
  }

  async recover(options: RecoveryOptions = {}): Promise<RecoveryReport> {
    const details: string[] = [];

    // ---- Stage 1: WAL / Crash Recovery ----
    try {
      await this.host.reopen();
      const integrity = this.host.getEngine().verifyIntegrity();
      if (integrity.ok) {
        details.push(
          `Stage 1 (WAL recovery) succeeded: ${integrity.keysVerified} keys verified`
        );
        return { recovered: true, stageUsed: 'wal-recovery', details };
      }
      details.push(
        `Stage 1 integrity check found issues: ${integrity.error ?? 'unknown corruption'}`
      );
    } catch (err) {
      details.push(
        `Stage 1 reopen failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    // ---- Stage 2: Repair & Index Rebuild ----
    try {
      this.host.getEngine().repair();
      await this.host.reopen();
      for (const m of this.host.getModels()) {
        await m.rebuildIndexes();
      }
      const postRepair = this.host.getEngine().verifyIntegrity();
      if (postRepair.ok) {
        details.push(
          `Stage 2 (repair + index rebuild) succeeded: ${postRepair.keysVerified} keys verified`
        );
        this.host.getAuditLogger().record('recovery.repair', 'success', {
          details,
        });
        return { recovered: true, stageUsed: 'repair', details };
      }
      details.push(
        `Stage 2 post-repair integrity still failed: ${postRepair.error ?? 'corrupted'}`
      );
    } catch (err) {
      details.push(
        `Stage 2 repair failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    // ---- Stage 3: Verified Snapshot Restoration (preserving damaged DB first) ----
    if (!options.allowSnapshotRestore || !options.backupPath) {
      details.push(
        'Stage 3 skipped: snapshot restoration requires explicit opt-in and a verified backup path'
      );
      return { recovered: false, stageUsed: 'failed', details };
    }

    const dbPath = path.resolve(this.host.getLocation());
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const preservedPath = `${dbPath}_damaged_${stamp}`;

    try {
      await this.host.close();
      if (fs.existsSync(dbPath)) {
        fs.cpSync(dbPath, preservedPath, { recursive: true });
        details.push(`Preserved damaged database for diagnostics at ${preservedPath}`);
      }

      const restoreRes = await this.host.getBackupManager().restoreBackup(
        options.backupPath,
        dbPath,
        {
          overwrite: true,
          encryption: options.encryption,
          engine: options.engine,
        }
      );

      await this.host.reopen();
      for (const m of this.host.getModels()) {
        await m.rebuildIndexes();
      }

      details.push(
        `Stage 3 (snapshot restore) succeeded from ${options.backupPath} (${restoreRes.entriesRestored} entries restored)`
      );
      this.host.getAuditLogger().record('recovery.restore', 'success', {
        preservedDamagedPath: preservedPath,
        restoredFromBackup: options.backupPath,
      });

      return {
        recovered: true,
        stageUsed: 'snapshot-restore',
        preservedDamagedPath: preservedPath,
        restoredFromBackup: options.backupPath,
        details,
      };
    } catch (err) {
      details.push(
        `Stage 3 snapshot restoration failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return {
        recovered: false,
        stageUsed: 'failed',
        preservedDamagedPath: fs.existsSync(preservedPath)
          ? preservedPath
          : undefined,
        details,
      };
    }
  }
}
