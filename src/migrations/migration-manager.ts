import type { StorageEngine } from '../engine/types.js';
import { KitDBError } from '../errors.js';
import type { KitModel } from '../model.js';
import type { TransactionManager } from '../transactions/transaction.js';

export interface SchemaMigration {
  model: string;
  fromVersion: number;
  toVersion: number;
  description?: string;
  up: (doc: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  down?: (doc: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
}

export interface MigrationReport {
  model: string;
  fromVersion: number;
  toVersion: number;
  migratedDocuments: number;
  appliedSteps: number;
}

const SCHEMA_META_PREFIX = 'meta:schema:';

export class MigrationManager {
  private readonly getEngine: () => StorageEngine;
  private readonly getModel: (name: string) => KitModel | undefined;
  private readonly txManager: TransactionManager;
  private migrations: SchemaMigration[] = [];

  constructor(
    getEngine: () => StorageEngine,
    getModel: (name: string) => KitModel | undefined,
    txManager: TransactionManager
  ) {
    this.getEngine = getEngine;
    this.getModel = getModel;
    this.txManager = txManager;
  }

  register(migration: SchemaMigration): this {
    this.migrations.push(migration);
    return this;
  }

  getStoredVersion(modelName: string): number {
    const model = this.getModel(modelName);
    const col = model ? model.collectionName : modelName.toLowerCase();
    const raw = this.getEngine().get(`${SCHEMA_META_PREFIX}${col}`);
    if (!raw) return 1;
    try {
      const parsed = JSON.parse(raw) as { version?: number };
      return parsed.version ?? 1;
    } catch {
      return 1;
    }
  }

  setStoredVersion(modelName: string, version: number): void {
    const model = this.getModel(modelName);
    const col = model ? model.collectionName : modelName.toLowerCase();
    this.getEngine().put(
      `${SCHEMA_META_PREFIX}${col}`,
      JSON.stringify({ model: modelName, version, updatedAt: new Date().toISOString() }),
      true
    );
  }

  /**
   * Run all registered forward migrations for a model up to targetVersion (defaults to schema.options.schemaVersion).
   */
  async migrate(modelName: string, targetVersion?: number): Promise<MigrationReport> {
    const model = this.getModel(modelName);
    if (!model) {
      throw new KitDBError(`Model "${modelName}" is not registered`, 'KITDB_MISSING_MODEL');
    }

    const startVersion = this.getStoredVersion(modelName);
    const desiredVersion = targetVersion ?? model.schema.options.schemaVersion ?? startVersion;

    if (desiredVersion <= startVersion) {
      return {
        model: modelName,
        fromVersion: startVersion,
        toVersion: startVersion,
        migratedDocuments: 0,
        appliedSteps: 0,
      };
    }

    // Build ordered migration chain from startVersion -> desiredVersion
    const chain: SchemaMigration[] = [];
    let cursor = startVersion;
    while (cursor < desiredVersion) {
      const step = this.migrations.find(
        (m) => m.model === modelName && m.fromVersion === cursor && m.toVersion > cursor
      );
      if (!step) {
        throw new KitDBError(
          `No migration path found for model "${modelName}" from version ${cursor} to ${desiredVersion}`,
          'KITDB_MIGRATION_MISSING'
        );
      }
      chain.push(step);
      cursor = step.toVersion;
    }

    let migratedCount = 0;

    await this.txManager.withTransaction(async (session) => {
      const docs = await model.find({}, undefined, { lean: true, session }).exec();
      for (const rawDoc of docs) {
        let transformed: Record<string, unknown> = { ...(rawDoc as Record<string, unknown>) };
        for (const step of chain) {
          transformed = await step.up(transformed);
        }
        await model.replaceOne(
          { _id: transformed._id as string } as Record<string, unknown>,
          transformed,
          { session }
        );
        migratedCount++;
      }
    });

    this.setStoredVersion(modelName, cursor);
    await model.rebuildIndexes();

    return {
      model: modelName,
      fromVersion: startVersion,
      toVersion: cursor,
      migratedDocuments: migratedCount,
      appliedSteps: chain.length,
    };
  }

  /**
   * Rollback a model's schema version using registered `down` migrations.
   */
  async rollback(modelName: string, targetVersion: number): Promise<MigrationReport> {
    const model = this.getModel(modelName);
    if (!model) {
      throw new KitDBError(`Model "${modelName}" is not registered`, 'KITDB_MISSING_MODEL');
    }

    const startVersion = this.getStoredVersion(modelName);
    if (targetVersion >= startVersion) {
      return {
        model: modelName,
        fromVersion: startVersion,
        toVersion: startVersion,
        migratedDocuments: 0,
        appliedSteps: 0,
      };
    }

    const chain: SchemaMigration[] = [];
    let cursor = startVersion;
    while (cursor > targetVersion) {
      const step = this.migrations.find(
        (m) => m.model === modelName && m.toVersion === cursor && m.fromVersion < cursor
      );
      if (!step || !step.down) {
        throw new KitDBError(
          `No rollback (down) migration found for model "${modelName}" from version ${cursor}`,
          'KITDB_MIGRATION_MISSING'
        );
      }
      chain.push(step);
      cursor = step.fromVersion;
    }

    let migratedCount = 0;
    await this.txManager.withTransaction(async (session) => {
      const docs = await model.find({}, undefined, { lean: true, session }).exec();
      for (const rawDoc of docs) {
        let transformed: Record<string, unknown> = { ...(rawDoc as Record<string, unknown>) };
        for (const step of chain) {
          transformed = await step.down!(transformed);
        }
        await model.replaceOne(
          { _id: transformed._id as string } as Record<string, unknown>,
          transformed,
          { session, runValidators: false }
        );
        migratedCount++;
      }
    });

    this.setStoredVersion(modelName, cursor);
    await model.rebuildIndexes();

    return {
      model: modelName,
      fromVersion: startVersion,
      toVersion: cursor,
      migratedDocuments: migratedCount,
      appliedSteps: chain.length,
    };
  }
}
