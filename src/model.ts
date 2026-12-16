import type { z } from 'zod';
import { Decimal128 } from './decimal128.js';
import {
  KitDocument,
  type DocumentModelAdapter,
  type HydratedDocument,
  type SaveOptions,
} from './document.js';
import type { BatchOp, StorageEngine } from './engine/types.js';
import { KitDBError, KitDuplicateKeyError } from './errors.js';
import { ObjectId } from './object-id.js';
import {
  applyProjection,
  getByPath,
  matchesFilter,
  setByPath,
  sortDocuments,
  structuredCloneDoc,
  type FilterQuery,
  type ProjectionSpec,
  type SortSpec,
} from './query/matcher.js';
import {
  KitQuery,
  type PopulateOption,
  type QueryExecutionState,
} from './query/query.js';
import { applyUpdate, type UpdateQuery } from './query/updater.js';
import type { Schema } from './schema/schema.js';
import type { IndexDefinition } from './schema/types.js';
import type { KitPermission } from './security/access-control.js';
import {
  decryptString,
  encryptString,
  type KeyRing,
} from './security/crypto.js';
import type { ChangeLog } from './sync/change-log.js';
import type {
  StorageReadWriteView,
  TransactionSession,
} from './transactions/transaction.js';

export interface ModelHost {
  getEngine(): StorageEngine;
  getModel(name: string): KitModel | undefined;
  getChangeLog?(): ChangeLog;
  getFieldKeyRing?(): KeyRing | null;
  assertPermission?(action: KitPermission, resource?: string): void;
  recordMetric?(
    op: 'read' | 'write' | 'delete' | 'indexHit' | 'collectionScan' | 'error',
    durationMs?: number,
    details?: string
  ): void;
}

export interface SessionOption {
  session?: TransactionSession;
}

export interface UpdateOptions extends SessionOption {
  upsert?: boolean;
  runValidators?: boolean;
}

export interface FindAndModifyOptions extends UpdateOptions {
  new?: boolean;
  returnDocument?: 'before' | 'after';
  projection?: ProjectionSpec;
  sort?: SortSpec;
  lean?: boolean;
}

export interface UpdateResult {
  acknowledged: boolean;
  matchedCount: number;
  modifiedCount: number;
  upsertedCount: number;
  upsertedId: string | null;
}

export interface DeleteResult {
  acknowledged: boolean;
  deletedCount: number;
}

export interface QueryOptions extends SessionOption {
  sort?: SortSpec;
  limit?: number;
  skip?: number;
  lean?: boolean;
  populate?: string | PopulateOption | PopulateOption[];
  afterId?: string;
  beforeId?: string;
}

export interface IndexVerificationReport {
  ok: boolean;
  collection: string;
  documentsChecked: number;
  missingEntries: number;
  orphanedEntries: number;
  details: string[];
}

export interface IndexStatsReport {
  collection: string;
  uniqueIndexes: string[];
  secondaryIndexes: string[];
  compoundIndexes: Array<{ fields: string[]; unique: boolean }>;
  totalIndexEntries: number;
  indexHits: number;
  collectionScans: number;
}

export interface KitModel<
  TDoc extends Record<string, unknown> = Record<string, unknown>,
  TMethods extends Record<string, unknown> = Record<string, unknown>,
  TStatics extends Record<string, unknown> = Record<string, unknown>,
> {
  new (data?: Partial<TDoc> & Record<string, unknown>): HydratedDocument<TDoc, TMethods>;
  readonly modelName: string;
  readonly collectionName: string;
  readonly schema: Schema<TDoc>;
  readonly zodSchema: z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;

  create(
    doc: Partial<TDoc> & Record<string, unknown>,
    options?: SessionOption
  ): Promise<HydratedDocument<TDoc, TMethods>>;
  create(
    docs: Array<Partial<TDoc> & Record<string, unknown>>,
    options?: SessionOption
  ): Promise<Array<HydratedDocument<TDoc, TMethods>>>;
  insertMany(
    docs: Array<Partial<TDoc> & Record<string, unknown>>,
    options?: SessionOption
  ): Promise<Array<HydratedDocument<TDoc, TMethods>>>;

  find(
    filter?: FilterQuery<TDoc>,
    projection?: ProjectionSpec,
    options?: QueryOptions
  ): KitQuery<Array<HydratedDocument<TDoc, TMethods>>, TDoc>;
  findOne(
    filter?: FilterQuery<TDoc>,
    projection?: ProjectionSpec,
    options?: QueryOptions
  ): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc>;
  findById(
    id: string | ObjectId,
    projection?: ProjectionSpec,
    options?: QueryOptions
  ): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc>;

  updateOne(
    filter: FilterQuery<TDoc>,
    update: UpdateQuery<TDoc>,
    options?: UpdateOptions
  ): Promise<UpdateResult>;
  updateMany(
    filter: FilterQuery<TDoc>,
    update: UpdateQuery<TDoc>,
    options?: UpdateOptions
  ): Promise<UpdateResult>;
  replaceOne(
    filter: FilterQuery<TDoc>,
    replacement: Partial<TDoc> & Record<string, unknown>,
    options?: UpdateOptions
  ): Promise<UpdateResult>;
  findOneAndUpdate(
    filter: FilterQuery<TDoc>,
    update: UpdateQuery<TDoc>,
    options?: FindAndModifyOptions
  ): Promise<HydratedDocument<TDoc, TMethods> | null>;
  findByIdAndUpdate(
    id: string | ObjectId,
    update: UpdateQuery<TDoc>,
    options?: FindAndModifyOptions
  ): Promise<HydratedDocument<TDoc, TMethods> | null>;

  deleteOne(
    filter: FilterQuery<TDoc>,
    options?: SessionOption
  ): Promise<DeleteResult>;
  deleteMany(
    filter?: FilterQuery<TDoc>,
    options?: SessionOption
  ): Promise<DeleteResult>;
  findOneAndDelete(
    filter: FilterQuery<TDoc>,
    options?: { sort?: SortSpec; projection?: ProjectionSpec; session?: TransactionSession }
  ): Promise<HydratedDocument<TDoc, TMethods> | null>;
  findByIdAndDelete(
    id: string | ObjectId,
    options?: { projection?: ProjectionSpec; session?: TransactionSession }
  ): Promise<HydratedDocument<TDoc, TMethods> | null>;

  countDocuments(
    filter?: FilterQuery<TDoc>,
    options?: SessionOption
  ): Promise<number>;
  estimatedDocumentCount(): Promise<number>;
  exists(
    filter: FilterQuery<TDoc>,
    options?: SessionOption
  ): Promise<{ _id: string } | null>;
  distinct<TVal = unknown>(
    field: string,
    filter?: FilterQuery<TDoc>,
    options?: SessionOption
  ): Promise<TVal[]>;
  validate(doc: Record<string, unknown>): Promise<TDoc>;
  rebuildIndexes(): Promise<{ documentsIndexed: number; indexEntries: number }>;
  verifyIndexes(): Promise<IndexVerificationReport>;
  indexStats(): IndexStatsReport;
  applyRemoteDocument(
    doc: Record<string, unknown>,
    origin: string
  ): Promise<void>;
  applyRemoteDelete(docId: string, origin: string): Promise<void>;
  drop(): Promise<void>;

  [staticName: string]: unknown;
}

function pluralizeCollection(modelName: string): string {
  const lower = modelName.toLowerCase();
  if (lower.endsWith('s')) return lower;
  if (lower.endsWith('y') && !/[aeiou]y$/.test(lower)) {
    return lower.slice(0, -1) + 'ies';
  }
  return lower + 's';
}

function encodeIndexValue(val: unknown): string {
  if (val instanceof Date) return `D:${val.toISOString()}`;
  if (val instanceof ObjectId) return `O:${val.toHexString()}`;
  if (val instanceof Decimal128) return `M:${val.toString()}`;
  if (typeof val === 'bigint') return `I:${val.toString()}`;
  if (typeof val === 'string') return `S:${val}`;
  if (typeof val === 'number') return `N:${val}`;
  if (typeof val === 'boolean') return `B:${val ? '1' : '0'}`;
  return `J:${JSON.stringify(val)}`;
}

/**
 * Lossless JSON serializer preserving Date, Decimal128, BigInt, Buffer, and ObjectId.
 */
export function serializeDoc(doc: Record<string, unknown>): string {
  return JSON.stringify(doc, function (key, val) {
    const raw =
      this !== null && typeof this === 'object' && key !== ''
        ? (this as Record<string, unknown>)[key]
        : val;
    if (raw instanceof Date) {
      return { __kitType: 'Date', v: raw.toISOString() };
    }
    if (raw instanceof Decimal128) {
      return { __kitType: 'Decimal128', v: raw.toString() };
    }
    if (typeof raw === 'bigint') {
      return { __kitType: 'BigInt', v: raw.toString() };
    }
    if (raw instanceof ObjectId) {
      return raw.toHexString();
    }
    return val;
  });
}

function reviveSpecialTypes(
  value: unknown,
  datePaths: Set<string>,
  bufferPaths: Set<string>,
  currentPath = ''
): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (obj.__kitType === 'Date' && typeof obj.v === 'string') {
      return new Date(obj.v);
    }
    if (obj.__kitType === 'Decimal128' && typeof obj.v === 'string') {
      return new Decimal128(obj.v);
    }
    if (obj.__kitType === 'BigInt' && typeof obj.v === 'string') {
      return BigInt(obj.v);
    }
    if (obj.type === 'Buffer' && Array.isArray(obj.data)) {
      return Buffer.from(obj.data as number[]);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const nextPath = currentPath ? `${currentPath}.${k}` : k;
      out[k] = reviveSpecialTypes(v, datePaths, bufferPaths, nextPath);
    }
    return out;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      reviveSpecialTypes(item, datePaths, bufferPaths, `${currentPath}[]`)
    );
  }

  if (typeof value === 'string' && datePaths.has(currentPath)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }

  return value;
}

export function deserializeDoc(
  raw: string,
  datePaths: Set<string> = new Set(),
  bufferPaths: Set<string> = new Set()
): Record<string, unknown> {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return reviveSpecialTypes(
    parsed,
    datePaths,
    bufferPaths
  ) as Record<string, unknown>;
}

function isSimpleEqualityValue(val: unknown): boolean {
  return (
    val !== undefined &&
    val !== null &&
    (typeof val !== 'object' ||
      val instanceof Date ||
      val instanceof ObjectId ||
      val instanceof Decimal128)
  );
}

export function createModel<
  TDoc extends Record<string, unknown> = Record<string, unknown>,
  TMethods extends Record<string, unknown> = Record<string, unknown>,
  TStatics extends Record<string, unknown> = Record<string, unknown>,
>(
  host: ModelHost,
  modelName: string,
  schema: Schema<TDoc>
): KitModel<TDoc, TMethods, TStatics> {
  const collectionName =
    schema.options.collection ?? pluralizeCollection(modelName);
  const docPrefix = `doc:${collectionName}:`;

  const docKey = (id: string) => `${docPrefix}${id}`;
  const uniqueKey = (fieldKey: string, encodedVal: string) =>
    `idx:u:${collectionName}:${fieldKey}:${encodedVal}`;
  const secondaryKey = (field: string, encodedVal: string, id: string) =>
    `idx:s:${collectionName}:${field}:${encodedVal}:${id}`;
  const secondaryPrefix = (field: string, encodedVal: string) =>
    `idx:s:${collectionName}:${field}:${encodedVal}:`;
  const compoundKey = (fieldKey: string, encodedVal: string, id: string) =>
    `idx:c:${collectionName}:${fieldKey}:${encodedVal}:${id}`;
  const compoundPrefix = (fieldKey: string, encodedVal: string) =>
    `idx:c:${collectionName}:${fieldKey}:${encodedVal}:`;

  let localIndexHits = 0;
  let localCollectionScans = 0;

  function resolveView(session?: TransactionSession): StorageReadWriteView {
    if (session && session.inTransaction) {
      return session;
    }
    return host.getEngine();
  }

  function getCompoundUniqueIndexes(): IndexDefinition[] {
    return schema.indexes.filter(
      (idx) => idx.unique && Object.keys(idx.fields).length > 1
    );
  }

  function getCompoundSecondaryIndexes(): IndexDefinition[] {
    return schema.indexes.filter(
      (idx) => !idx.unique && Object.keys(idx.fields).length > 1
    );
  }

  function buildIndexKeys(
    doc: Record<string, unknown>,
    id: string
  ): {
    unique: Array<{ key: string; fields: string[]; values: Record<string, unknown> }>;
    secondary: string[];
  } {
    const meta = schema.getMetadata();
    const unique: Array<{
      key: string;
      fields: string[];
      values: Record<string, unknown>;
    }> = [];
    const secondary: string[] = [];

    for (const field of meta.uniquePaths) {
      const val = getByPath(doc, field);
      if (val === undefined || val === null) continue;
      unique.push({
        key: uniqueKey(field, encodeIndexValue(val)),
        fields: [field],
        values: { [field]: val },
      });
    }

    for (const idx of getCompoundUniqueIndexes()) {
      const fields = Object.keys(idx.fields);
      const values: Record<string, unknown> = {};
      const parts: string[] = [];
      let allNullish = true;
      for (const f of fields) {
        const val = getByPath(doc, f);
        if (val !== undefined && val !== null) allNullish = false;
        values[f] = val;
        parts.push(encodeIndexValue(val));
      }
      if (idx.sparse && allNullish) continue;
      unique.push({
        key: uniqueKey(fields.join('+'), parts.join('|')),
        fields,
        values,
      });
    }

    for (const field of meta.indexedPaths) {
      if (meta.uniquePaths.includes(field)) continue;
      const val = getByPath(doc, field);
      if (val === undefined || val === null) continue;
      if (Array.isArray(val)) {
        for (const item of val) {
          secondary.push(secondaryKey(field, encodeIndexValue(item), id));
        }
      } else {
        secondary.push(secondaryKey(field, encodeIndexValue(val), id));
      }
    }

    for (const idx of getCompoundSecondaryIndexes()) {
      const fields = Object.keys(idx.fields);
      const parts: string[] = [];
      let allNullish = true;
      for (const f of fields) {
        const val = getByPath(doc, f);
        if (val !== undefined && val !== null) allNullish = false;
        parts.push(encodeIndexValue(val));
      }
      if (idx.sparse && allNullish) continue;
      secondary.push(compoundKey(fields.join('+'), parts.join('|'), id));
    }

    return { unique, secondary };
  }

  function decryptFieldPaths(doc: Record<string, unknown>): Record<string, unknown> {
    const meta = schema.getMetadata();
    if (meta.encryptedPaths.length === 0) return doc;
    const keyRing = host.getFieldKeyRing?.();
    if (!keyRing) return doc;
    for (const p of meta.encryptedPaths) {
      const val = getByPath(doc, p);
      if (typeof val === 'string') {
        setByPath(doc, p, decryptString(val, keyRing));
      }
    }
    return doc;
  }

  function encryptFieldPaths(doc: Record<string, unknown>): Record<string, unknown> {
    const meta = schema.getMetadata();
    if (meta.encryptedPaths.length === 0) return doc;
    const keyRing = host.getFieldKeyRing?.();
    if (!keyRing) {
      throw new KitDBError(
        `Schema defines encrypted field(s) [${meta.encryptedPaths.join(', ')}], but no encryption key or local auth vault is configured`,
        'KITDB_CRYPTO_ERROR'
      );
    }
    const copy = structuredCloneDoc(doc);
    for (const p of meta.encryptedPaths) {
      const val = getByPath(copy, p);
      if (typeof val === 'string') {
        setByPath(copy, p, encryptString(val, keyRing));
      }
    }
    return copy;
  }

  function loadRawById(
    id: string,
    view: StorageReadWriteView
  ): Record<string, unknown> | null {
    const raw = view.get(docKey(id));
    if (raw === null) return null;
    const meta = schema.getMetadata();
    return decryptFieldPaths(deserializeDoc(raw, meta.datePaths, meta.bufferPaths));
  }

  /**
   * Uses primary key, unique index, compound index, or secondary index when possible.
   */
  function loadCandidates(
    filter: FilterQuery | undefined,
    view: StorageReadWriteView
  ): Record<string, unknown>[] {
    const meta = schema.getMetadata();

    if (filter && typeof filter === 'object') {
      // Fast path 1: direct _id equality lookup
      if (
        '_id' in filter &&
        (typeof filter._id === 'string' || filter._id instanceof ObjectId)
      ) {
        localIndexHits++;
        host.recordMetric?.('indexHit');
        const id =
          filter._id instanceof ObjectId ? filter._id.toHexString() : filter._id;
        const found = loadRawById(id, view);
        return found ? [found] : [];
      }

      // Fast path 2: single-field unique index lookup
      for (const field of meta.uniquePaths) {
        const cond = filter[field];
        if (isSimpleEqualityValue(cond)) {
          localIndexHits++;
          host.recordMetric?.('indexHit');
          const targetId = view.get(uniqueKey(field, encodeIndexValue(cond)));
          if (targetId === null) return [];
          const found = loadRawById(targetId, view);
          return found ? [found] : [];
        }
      }

      // Fast path 3: compound unique index lookup
      for (const idx of getCompoundUniqueIndexes()) {
        const fields = Object.keys(idx.fields);
        if (fields.every((f) => isSimpleEqualityValue(filter[f]))) {
          localIndexHits++;
          host.recordMetric?.('indexHit');
          const parts = fields.map((f) => encodeIndexValue(filter[f]));
          const targetId = view.get(
            uniqueKey(fields.join('+'), parts.join('|'))
          );
          if (targetId === null) return [];
          const found = loadRawById(targetId, view);
          return found ? [found] : [];
        }
      }

      // Fast path 4: compound secondary index lookup
      for (const idx of getCompoundSecondaryIndexes()) {
        const fields = Object.keys(idx.fields);
        if (fields.every((f) => isSimpleEqualityValue(filter[f]))) {
          localIndexHits++;
          host.recordMetric?.('indexHit');
          const parts = fields.map((f) => encodeIndexValue(filter[f]));
          const prefix = compoundPrefix(fields.join('+'), parts.join('|'));
          const entries = view.scan({ prefix });
          const docs: Record<string, unknown>[] = [];
          for (const e of entries) {
            const id = e.key.slice(prefix.length);
            const found = loadRawById(id, view);
            if (found) docs.push(found);
          }
          return docs;
        }
      }

      // Fast path 5: single-field secondary index lookup
      for (const field of meta.indexedPaths) {
        if (meta.uniquePaths.includes(field)) continue;
        const cond = filter[field];
        if (isSimpleEqualityValue(cond)) {
          localIndexHits++;
          host.recordMetric?.('indexHit');
          const prefix = secondaryPrefix(field, encodeIndexValue(cond));
          const entries = view.scan({ prefix });
          const docs: Record<string, unknown>[] = [];
          for (const e of entries) {
            const id = e.key.slice(prefix.length);
            const found = loadRawById(id, view);
            if (found) docs.push(found);
          }
          return docs;
        }
      }
    }

    // Fallback: collection prefix scan
    localCollectionScans++;
    host.recordMetric?.('collectionScan');
    const entries = view.scan({ prefix: docPrefix });
    return entries.map((e) =>
      decryptFieldPaths(deserializeDoc(e.value, meta.datePaths, meta.bufferPaths))
    );
  }

  function persistRawDocument(
    newDoc: Record<string, unknown>,
    existingDoc: Record<string, unknown> | null,
    view: StorageReadWriteView,
    changeOrigin?: string
  ): void {
    host.assertPermission?.('write', collectionName);
    const start = performance.now();
    const id = String(newDoc._id);
    const newIndexes = buildIndexKeys(newDoc, id);

    // 1. Check all unique constraints BEFORE writing batch
    for (const u of newIndexes.unique) {
      const existingOwner = view.get(u.key);
      if (existingOwner !== null && existingOwner !== id) {
        throw new KitDuplicateKeyError(collectionName, u.fields, u.values);
      }
    }

    const ops: BatchOp[] = [];

    // 2. Remove stale index entries if updating an existing document
    if (existingDoc) {
      const oldIndexes = buildIndexKeys(existingDoc, id);
      const newUniqueSet = new Set(newIndexes.unique.map((u) => u.key));
      const newSecSet = new Set(newIndexes.secondary);

      for (const oldU of oldIndexes.unique) {
        if (!newUniqueSet.has(oldU.key)) {
          ops.push({ type: 'del', key: oldU.key });
        }
      }
      for (const oldS of oldIndexes.secondary) {
        if (!newSecSet.has(oldS)) {
          ops.push({ type: 'del', key: oldS });
        }
      }
    }

    // 3. Write new index entries + serialized document atomically
    for (const u of newIndexes.unique) {
      ops.push({ type: 'put', key: u.key, value: id });
    }
    for (const s of newIndexes.secondary) {
      ops.push({ type: 'put', key: s, value: '1' });
    }

    const docForStorage = encryptFieldPaths(newDoc);
    const docJson = serializeDoc(docForStorage);
    ops.push({ type: 'put', key: docKey(id), value: docJson });

    // 4. Append durable ChangeLog event atomically in the exact same WriteBatch!
    const changeLog = host.getChangeLog?.();
    if (changeLog) {
      const { ops: clogOps } = changeLog.buildAppendOps(view, {
        collection: collectionName,
        docId: id,
        op: existingDoc ? 'update' : 'insert',
        docJson,
        origin: changeOrigin,
        txId: view.txId,
      });
      ops.push(...clogOps);
    }

    view.batch(ops);
    host.recordMetric?.('write', performance.now() - start);
  }

  function deleteRawDocument(
    existingDoc: Record<string, unknown>,
    view: StorageReadWriteView,
    changeOrigin?: string
  ): void {
    host.assertPermission?.('delete', collectionName);
    const start = performance.now();
    const id = String(existingDoc._id);
    const oldIndexes = buildIndexKeys(existingDoc, id);
    const ops: BatchOp[] = [];

    for (const u of oldIndexes.unique) {
      ops.push({ type: 'del', key: u.key });
    }
    for (const s of oldIndexes.secondary) {
      ops.push({ type: 'del', key: s });
    }
    ops.push({ type: 'del', key: docKey(id) });

    // Append durable deletion tombstone in ChangeLog atomically
    const changeLog = host.getChangeLog?.();
    if (changeLog) {
      const { ops: clogOps } = changeLog.buildAppendOps(view, {
        collection: collectionName,
        docId: id,
        op: 'delete',
        origin: changeOrigin,
        txId: view.txId,
      });
      ops.push(...clogOps);
    }

    view.batch(ops);
    host.recordMetric?.('delete', performance.now() - start);
  }

  async function populateSingleDoc(
    doc: Record<string, unknown>,
    populates: PopulateOption[],
    session?: TransactionSession
  ): Promise<Record<string, unknown>> {
    if (populates.length === 0) return doc;
    const meta = schema.getMetadata();
    const cloned = structuredCloneDoc(doc);

    for (const pop of populates) {
      const refInfo = meta.refMap[pop.path];
      const targetModelName = pop.model ?? refInfo?.ref;
      if (!targetModelName) continue;

      const targetModel = host.getModel(targetModelName);
      if (!targetModel) {
        throw new KitDBError(
          `Cannot populate path "${pop.path}": model "${targetModelName}" is not registered`,
          'KITDB_MISSING_MODEL'
        );
      }

      const rawRefVal = getByPath(cloned, pop.path);
      if (rawRefVal === undefined || rawRefVal === null) continue;

      if (Array.isArray(rawRefVal)) {
        const populatedArr: unknown[] = [];
        for (const item of rawRefVal) {
          if (item === null || item === undefined) continue;
          const refId =
            item instanceof ObjectId
              ? item.toHexString()
              : typeof item === 'object' &&
                  '_id' in (item as Record<string, unknown>)
                ? String((item as Record<string, unknown>)._id)
                : String(item);
          const found = await targetModel
            .findById(refId, pop.select, { session })
            .lean()
            .exec();
          if (found) populatedArr.push(found);
        }
        setByPath(cloned, pop.path, populatedArr);
      } else {
        const refId =
          rawRefVal instanceof ObjectId
            ? rawRefVal.toHexString()
            : typeof rawRefVal === 'object' &&
                '_id' in (rawRefVal as Record<string, unknown>)
              ? String((rawRefVal as Record<string, unknown>)._id)
              : String(rawRefVal);
        const found = await targetModel
          .findById(refId, pop.select, { session })
          .lean()
          .exec();
        setByPath(cloned, pop.path, found);
      }
    }

    return cloned;
  }

  const adapter: DocumentModelAdapter = {
    modelName,
    schema: schema as unknown as Schema,

    async saveDocument(
      doc: KitDocument,
      options?: SaveOptions
    ): Promise<KitDocument> {
      const view = resolveView(options?.session);
      const meta = schema.getMetadata();
      const now = new Date();
      const isNew = doc.$__isNew;

      // Preserve immutable fields on existing documents
      if (!isNew && doc.$__original) {
        for (const immPath of meta.immutablePaths) {
          const origVal = getByPath(doc.$__original, immPath);
          if (origVal !== undefined) {
            setByPath(doc.$__data, immPath, structuredCloneDoc(origVal));
          }
        }
      }

      if (meta.hasId && !doc.$__data._id) {
        doc.$__data._id = new ObjectId().toHexString();
      }

      if (
        meta.timestamps.createdAt &&
        isNew &&
        !doc.$__data[meta.timestamps.createdAt]
      ) {
        doc.$__data[meta.timestamps.createdAt] = now;
      }
      if (meta.timestamps.updatedAt) {
        doc.$__data[meta.timestamps.updatedAt] = now;
      }

      if (meta.versionKey) {
        const currentV = doc.$__data[meta.versionKey];
        if (isNew) {
          doc.$__data[meta.versionKey] =
            typeof currentV === 'number' ? currentV : 0;
        } else {
          doc.$__data[meta.versionKey] =
            typeof currentV === 'number' ? currentV + 1 : 1;
        }
      }

      await doc.validate();
      await schema.runPreHooks('save', doc);
      doc.$__data = schema.validateSync(doc.$__data, modelName);

      const existing = isNew ? null : loadRawById(String(doc.$__data._id), view);
      persistRawDocument(doc.$__data, existing, view);

      doc.$__isNew = false;
      doc.$__original = structuredCloneDoc(doc.$__data);
      doc.$__modified.clear();

      await schema.runPostHooks('save', doc, doc);
      return doc;
    },

    async deleteDocument(
      doc: KitDocument,
      options?: SaveOptions
    ): Promise<{ deletedCount: number }> {
      const view = resolveView(options?.session);
      await schema.runPreHooks('deleteOne', doc);
      const id = String(doc.$__data._id);
      const existing = loadRawById(id, view);
      if (!existing) return { deletedCount: 0 };
      deleteRawDocument(existing, view);
      await schema.runPostHooks('deleteOne', doc, doc);
      return { deletedCount: 1 };
    },

    populateDocument: populateSingleDoc,
  };

  function hydrate(
    raw: Record<string, unknown>,
    isNew = false
  ): HydratedDocument<TDoc, TMethods> {
    return new KitDocument<TDoc>(
      adapter,
      raw,
      isNew
    ) as unknown as HydratedDocument<TDoc, TMethods>;
  }

  function normalizePopulateOptions(
    pop?: QueryOptions['populate']
  ): PopulateOption[] {
    if (!pop) return [];
    if (typeof pop === 'string') {
      return pop
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((p) => ({ path: p }));
    }
    return Array.isArray(pop) ? pop : [pop];
  }

  async function executeFind(
    state: QueryExecutionState,
    single: boolean
  ): Promise<unknown> {
    host.assertPermission?.('read', collectionName);
    const start = performance.now();
    const hookName = single ? 'findOne' : 'find';
    await schema.runPreHooks(hookName, state);

    const view = resolveView(state.session);
    const meta = schema.getMetadata();
    let docs = loadCandidates(state.filter, view).filter((d) =>
      matchesFilter(d, state.filter)
    );

    // Keyset cursor filtering
    if (state.afterId !== undefined) {
      docs = docs.filter((d) => String(d._id ?? '') > state.afterId!);
    }
    if (state.beforeId !== undefined) {
      docs = docs.filter((d) => String(d._id ?? '') < state.beforeId!);
    }

    if (state.sort) {
      docs = sortDocuments(docs, state.sort);
    }

    if (state.skip && state.skip > 0) {
      docs = docs.slice(state.skip);
    }

    if (single) {
      docs = docs.slice(0, 1);
    } else if (state.limit !== undefined && state.limit >= 0) {
      docs = docs.slice(0, state.limit);
    }

    docs = docs.map((d) =>
      applyProjection(d, state.projection, meta.hiddenPaths)
    );

    if (state.populates.length > 0) {
      docs = await Promise.all(
        docs.map((d) => populateSingleDoc(d, state.populates, state.session))
      );
    }

    const result = single
      ? docs.length > 0
        ? state.lean
          ? docs[0]
          : hydrate(docs[0], false)
        : null
      : state.lean
        ? docs
        : docs.map((d) => hydrate(d, false));

    host.recordMetric?.('read', performance.now() - start);
    await schema.runPostHooks(hookName, state, result);
    return result;
  }

  class ModelClass {
    static readonly modelName = modelName;
    static readonly collectionName = collectionName;
    static readonly schema = schema;
    static get zodSchema(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam> {
      return schema.toZod();
    }

    constructor(data: Partial<TDoc> & Record<string, unknown> = {}) {
      return hydrate(data, true) as unknown as ModelClass;
    }

    static async create(
      docOrDocs:
        | (Partial<TDoc> & Record<string, unknown>)
        | Array<Partial<TDoc> & Record<string, unknown>>,
      options?: SessionOption
    ): Promise<unknown> {
      if (Array.isArray(docOrDocs)) {
        const results: Array<HydratedDocument<TDoc, TMethods>> = [];
        for (const item of docOrDocs) {
          const doc = hydrate(item, true);
          await doc.save(options);
          results.push(doc);
        }
        return results;
      }
      const doc = hydrate(docOrDocs, true);
      await doc.save(options);
      return doc;
    }

    static async insertMany(
      docs: Array<Partial<TDoc> & Record<string, unknown>>,
      options?: SessionOption
    ): Promise<Array<HydratedDocument<TDoc, TMethods>>> {
      return (await ModelClass.create(docs, options)) as Array<
        HydratedDocument<TDoc, TMethods>
      >;
    }

    static find(
      filter: FilterQuery<TDoc> = {},
      projection?: ProjectionSpec,
      options?: QueryOptions
    ): KitQuery<Array<HydratedDocument<TDoc, TMethods>>, TDoc> {
      return new KitQuery<Array<HydratedDocument<TDoc, TMethods>>, TDoc>(
        filter,
        (state) =>
          executeFind(state, false) as Promise<
            Array<HydratedDocument<TDoc, TMethods>>
          >,
        {
          projection,
          sort: options?.sort,
          limit: options?.limit,
          skip: options?.skip,
          lean: options?.lean ?? false,
          populates: normalizePopulateOptions(options?.populate),
          session: options?.session,
          afterId: options?.afterId,
          beforeId: options?.beforeId,
        }
      );
    }

    static findOne(
      filter: FilterQuery<TDoc> = {},
      projection?: ProjectionSpec,
      options?: QueryOptions
    ): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc> {
      return new KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc>(
        filter,
        (state) =>
          executeFind(state, true) as Promise<HydratedDocument<
            TDoc,
            TMethods
          > | null>,
        {
          projection,
          sort: options?.sort,
          skip: options?.skip,
          lean: options?.lean ?? false,
          populates: normalizePopulateOptions(options?.populate),
          session: options?.session,
        }
      );
    }

    static findById(
      id: string | ObjectId,
      projection?: ProjectionSpec,
      options?: QueryOptions
    ): KitQuery<HydratedDocument<TDoc, TMethods> | null, TDoc> {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOne(
        { _id: normalized } as FilterQuery<TDoc>,
        projection,
        options
      );
    }

    static async updateOne(
      filter: FilterQuery<TDoc>,
      update: UpdateQuery<TDoc>,
      options: UpdateOptions = {}
    ): Promise<UpdateResult> {
      const ctx = { filter, update, options };
      await schema.runPreHooks('updateOne', ctx);

      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const candidates = loadCandidates(filter as FilterQuery, view).filter(
        (d) => matchesFilter(d, filter as FilterQuery)
      );

      if (candidates.length === 0) {
        if (!options.upsert) {
          return {
            acknowledged: true,
            matchedCount: 0,
            modifiedCount: 0,
            upsertedCount: 0,
            upsertedId: null,
          };
        }
        const baseDoc = extractEqualitySeedFromFilter(filter as FilterQuery);
        const merged = applyUpdate(baseDoc, update as UpdateQuery, {
          isInsert: true,
          immutablePaths: meta.immutablePaths,
        });
        const created = hydrate(merged, true);
        await created.save({ session: options.session });
        const res: UpdateResult = {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: String(created._id),
        };
        await schema.runPostHooks('updateOne', ctx, res);
        return res;
      }

      const existing = candidates[0];
      const updated = applyUpdate(existing, update as UpdateQuery, {
        isInsert: false,
        immutablePaths: meta.immutablePaths,
      });

      if (meta.timestamps.updatedAt) {
        updated[meta.timestamps.updatedAt] = new Date();
      }
      if (meta.versionKey) {
        const curV = updated[meta.versionKey];
        updated[meta.versionKey] = typeof curV === 'number' ? curV + 1 : 1;
      }

      const validated =
        options.runValidators === false
          ? updated
          : schema.validateSync(updated, modelName);

      persistRawDocument(validated, existing, view);

      const res: UpdateResult = {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null,
      };
      await schema.runPostHooks('updateOne', ctx, res);
      return res;
    }

    static async updateMany(
      filter: FilterQuery<TDoc>,
      update: UpdateQuery<TDoc>,
      options: UpdateOptions = {}
    ): Promise<UpdateResult> {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );

      if (matches.length === 0) {
        if (options.upsert) {
          return ModelClass.updateOne(filter, update, options);
        }
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 0,
          upsertedId: null,
        };
      }

      let modifiedCount = 0;
      for (const existing of matches) {
        const updated = applyUpdate(existing, update as UpdateQuery, {
          isInsert: false,
          immutablePaths: meta.immutablePaths,
        });
        if (meta.timestamps.updatedAt) {
          updated[meta.timestamps.updatedAt] = new Date();
        }
        if (meta.versionKey) {
          const curV = updated[meta.versionKey];
          updated[meta.versionKey] = typeof curV === 'number' ? curV + 1 : 1;
        }
        const validated =
          options.runValidators === false
            ? updated
            : schema.validateSync(updated, modelName);
        persistRawDocument(validated, existing, view);
        modifiedCount++;
      }

      return {
        acknowledged: true,
        matchedCount: matches.length,
        modifiedCount,
        upsertedCount: 0,
        upsertedId: null,
      };
    }

    static async replaceOne(
      filter: FilterQuery<TDoc>,
      replacement: Partial<TDoc> & Record<string, unknown>,
      options: UpdateOptions = {}
    ): Promise<UpdateResult> {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );

      if (matches.length === 0) {
        if (!options.upsert) {
          return {
            acknowledged: true,
            matchedCount: 0,
            modifiedCount: 0,
            upsertedCount: 0,
            upsertedId: null,
          };
        }
        const created = hydrate(replacement, true);
        await created.save({ session: options.session });
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: String(created._id),
        };
      }

      const existing = matches[0];
      const next: Record<string, unknown> = {
        ...structuredCloneDoc(replacement),
        _id: existing._id,
      };
      if (meta.timestamps.createdAt && existing[meta.timestamps.createdAt]) {
        next[meta.timestamps.createdAt] = existing[meta.timestamps.createdAt];
      }
      if (meta.timestamps.updatedAt) {
        next[meta.timestamps.updatedAt] = new Date();
      }
      const validated =
        options.runValidators === false
          ? next
          : schema.validateSync(next, modelName);
      persistRawDocument(validated, existing, view);
      return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null,
      };
    }

    static async findOneAndUpdate(
      filter: FilterQuery<TDoc>,
      update: UpdateQuery<TDoc>,
      options: FindAndModifyOptions = {}
    ): Promise<HydratedDocument<TDoc, TMethods> | null> {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      let matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      if (options.sort) {
        matches = sortDocuments(matches, options.sort);
      }

      const returnNew =
        options.new === true || options.returnDocument === 'after';

      if (matches.length === 0) {
        if (!options.upsert) return null;
        const seed = extractEqualitySeedFromFilter(filter as FilterQuery);
        const merged = applyUpdate(seed, update as UpdateQuery, {
          isInsert: true,
          immutablePaths: meta.immutablePaths,
        });
        const created = hydrate(merged, true);
        await created.save({ session: options.session });
        if (!returnNew) return null;
        const projected = applyProjection(
          created.$__data,
          options.projection,
          meta.hiddenPaths
        );
        return options.lean
          ? (projected as unknown as HydratedDocument<TDoc, TMethods>)
          : hydrate(projected, false);
      }

      const existing = matches[0];
      const updated = applyUpdate(existing, update as UpdateQuery, {
        isInsert: false,
        immutablePaths: meta.immutablePaths,
      });

      if (meta.timestamps.updatedAt) {
        updated[meta.timestamps.updatedAt] = new Date();
      }
      if (meta.versionKey) {
        const curV = updated[meta.versionKey];
        updated[meta.versionKey] = typeof curV === 'number' ? curV + 1 : 1;
      }

      const validated =
        options.runValidators === false
          ? updated
          : schema.validateSync(updated, modelName);

      persistRawDocument(validated, existing, view);

      const chosen = returnNew ? validated : existing;
      const projected = applyProjection(
        chosen,
        options.projection,
        meta.hiddenPaths
      );
      return options.lean
        ? (projected as unknown as HydratedDocument<TDoc, TMethods>)
        : hydrate(projected, false);
    }

    static async findByIdAndUpdate(
      id: string | ObjectId,
      update: UpdateQuery<TDoc>,
      options: FindAndModifyOptions = {}
    ): Promise<HydratedDocument<TDoc, TMethods> | null> {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOneAndUpdate(
        { _id: normalized } as FilterQuery<TDoc>,
        update,
        options
      );
    }

    static async deleteOne(
      filter: FilterQuery<TDoc>,
      options: SessionOption = {}
    ): Promise<DeleteResult> {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      if (matches.length === 0) {
        return { acknowledged: true, deletedCount: 0 };
      }
      const doc = hydrate(matches[0], false);
      await schema.runPreHooks('deleteOne', doc);
      deleteRawDocument(matches[0], view);
      await schema.runPostHooks('deleteOne', doc, doc);
      return { acknowledged: true, deletedCount: 1 };
    }

    static async deleteMany(
      filter: FilterQuery<TDoc> = {},
      options: SessionOption = {}
    ): Promise<DeleteResult> {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      for (const m of matches) {
        deleteRawDocument(m, view);
      }
      return { acknowledged: true, deletedCount: matches.length };
    }

    static async findOneAndDelete(
      filter: FilterQuery<TDoc>,
      options: {
        sort?: SortSpec;
        projection?: ProjectionSpec;
        session?: TransactionSession;
      } = {}
    ): Promise<HydratedDocument<TDoc, TMethods> | null> {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      let matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      if (options.sort) {
        matches = sortDocuments(matches, options.sort);
      }
      if (matches.length === 0) return null;

      const target = matches[0];
      const doc = hydrate(target, false);
      await schema.runPreHooks('deleteOne', doc);
      deleteRawDocument(target, view);
      await schema.runPostHooks('deleteOne', doc, doc);

      const projected = applyProjection(
        target,
        options.projection,
        meta.hiddenPaths
      );
      return hydrate(projected, false);
    }

    static async findByIdAndDelete(
      id: string | ObjectId,
      options: { projection?: ProjectionSpec; session?: TransactionSession } = {}
    ): Promise<HydratedDocument<TDoc, TMethods> | null> {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOneAndDelete(
        { _id: normalized } as FilterQuery<TDoc>,
        options
      );
    }

    static async countDocuments(
      filter: FilterQuery<TDoc> = {},
      options: SessionOption = {}
    ): Promise<number> {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      return matches.length;
    }

    static async estimatedDocumentCount(): Promise<number> {
      return host.getEngine().scan({ prefix: docPrefix }).length;
    }

    static async exists(
      filter: FilterQuery<TDoc>,
      options: SessionOption = {}
    ): Promise<{ _id: string } | null> {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      if (matches.length === 0) return null;
      return { _id: String(matches[0]._id) };
    }

    static async distinct<TVal = unknown>(
      field: string,
      filter: FilterQuery<TDoc> = {},
      options: SessionOption = {}
    ): Promise<TVal[]> {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter as FilterQuery, view).filter((d) =>
        matchesFilter(d, filter as FilterQuery)
      );
      const seen: unknown[] = [];
      for (const doc of matches) {
        const val = getByPath(doc, field);
        if (val === undefined) continue;
        const values = Array.isArray(val) ? val : [val];
        for (const v of values) {
          if (!seen.some((s) => JSON.stringify(s) === JSON.stringify(v))) {
            seen.push(v);
          }
        }
      }
      return seen as TVal[];
    }

    static async validate(doc: Record<string, unknown>): Promise<TDoc> {
      return (await schema.validate(doc, modelName)) as TDoc;
    }

    /**
     * Clears all existing index keys for this collection and rebuilds them from stored documents.
     */
    static async rebuildIndexes(): Promise<{
      documentsIndexed: number;
      indexEntries: number;
    }> {
      host.assertPermission?.('admin', collectionName);
      const engine = host.getEngine();
      const meta = schema.getMetadata();

      const oldIndexEntries = [
        ...engine.scan({ prefix: `idx:u:${collectionName}:` }),
        ...engine.scan({ prefix: `idx:s:${collectionName}:` }),
        ...engine.scan({ prefix: `idx:c:${collectionName}:` }),
      ];

      const docEntries = engine.scan({ prefix: docPrefix });
      const ops: BatchOp[] = oldIndexEntries.map((e) => ({
        type: 'del',
        key: e.key,
      }));

      const seenUnique = new Map<string, string>();
      let indexEntries = 0;

      for (const entry of docEntries) {
        const doc = deserializeDoc(entry.value, meta.datePaths, meta.bufferPaths);
        const id = String(doc._id);
        const idx = buildIndexKeys(doc, id);

        for (const u of idx.unique) {
          const prev = seenUnique.get(u.key);
          if (prev && prev !== id) {
            throw new KitDuplicateKeyError(collectionName, u.fields, u.values);
          }
          seenUnique.set(u.key, id);
          ops.push({ type: 'put', key: u.key, value: id });
          indexEntries++;
        }
        for (const s of idx.secondary) {
          ops.push({ type: 'put', key: s, value: '1' });
          indexEntries++;
        }
      }

      if (ops.length > 0) {
        engine.batch(ops, true);
      }

      return { documentsIndexed: docEntries.length, indexEntries };
    }

    /**
     * Audits index consistency: verifies every document has its expected unique/secondary
     * index keys and no orphaned index keys exist.
     */
    static async verifyIndexes(): Promise<IndexVerificationReport> {
      const engine = host.getEngine();
      const meta = schema.getMetadata();
      const expected = new Map<string, string>();
      const docEntries = engine.scan({ prefix: docPrefix });

      for (const entry of docEntries) {
        const doc = deserializeDoc(entry.value, meta.datePaths, meta.bufferPaths);
        const id = String(doc._id);
        const idx = buildIndexKeys(doc, id);
        for (const u of idx.unique) expected.set(u.key, id);
        for (const s of idx.secondary) expected.set(s, '1');
      }

      const actual = new Map<string, string>();
      for (const prefix of [
        `idx:u:${collectionName}:`,
        `idx:s:${collectionName}:`,
        `idx:c:${collectionName}:`,
      ]) {
        for (const e of engine.scan({ prefix })) {
          actual.set(e.key, e.value);
        }
      }

      let missingEntries = 0;
      let orphanedEntries = 0;
      const details: string[] = [];

      for (const [k, v] of expected.entries()) {
        if (actual.get(k) !== v) {
          missingEntries++;
          if (details.length < 20) details.push(`Missing/mismatched index: ${k}`);
        }
      }
      for (const k of actual.keys()) {
        if (!expected.has(k)) {
          orphanedEntries++;
          if (details.length < 20) details.push(`Orphaned index: ${k}`);
        }
      }

      return {
        ok: missingEntries === 0 && orphanedEntries === 0,
        collection: collectionName,
        documentsChecked: docEntries.length,
        missingEntries,
        orphanedEntries,
        details,
      };
    }

    static indexStats(): IndexStatsReport {
      const engine = host.getEngine();
      const meta = schema.getMetadata();
      const totalIndexEntries =
        engine.scan({ prefix: `idx:u:${collectionName}:` }).length +
        engine.scan({ prefix: `idx:s:${collectionName}:` }).length +
        engine.scan({ prefix: `idx:c:${collectionName}:` }).length;

      return {
        collection: collectionName,
        uniqueIndexes: [...meta.uniquePaths],
        secondaryIndexes: meta.indexedPaths.filter(
          (p) => !meta.uniquePaths.includes(p)
        ),
        compoundIndexes: schema.indexes
          .filter((i) => Object.keys(i.fields).length > 1)
          .map((i) => ({
            fields: Object.keys(i.fields),
            unique: Boolean(i.unique),
          })),
        totalIndexEntries,
        indexHits: localIndexHits,
        collectionScans: localCollectionScans,
      };
    }

    /**
     * Apply a pulled remote document (used by SyncManager for bidirectional sync).
     */
    static async applyRemoteDocument(
      doc: Record<string, unknown>,
      origin: string
    ): Promise<void> {
      const view = host.getEngine();
      const validated = schema.validateSync(doc, modelName);
      const id = String(validated._id);
      const existing = loadRawById(id, view);
      persistRawDocument(validated, existing, view, origin);
    }

    static async applyRemoteDelete(
      docId: string,
      origin: string
    ): Promise<void> {
      const view = host.getEngine();
      const existing = loadRawById(docId, view);
      if (existing) {
        deleteRawDocument(existing, view, origin);
      }
    }

    static async drop(): Promise<void> {
      host.assertPermission?.('admin', collectionName);
      const engine = host.getEngine();
      const prefixes = [
        docPrefix,
        `idx:u:${collectionName}:`,
        `idx:s:${collectionName}:`,
        `idx:c:${collectionName}:`,
      ];
      const ops: BatchOp[] = [];
      for (const prefix of prefixes) {
        for (const entry of engine.scan({ prefix })) {
          ops.push({ type: 'del', key: entry.key });
        }
      }
      if (ops.length > 0) {
        engine.batch(ops);
      }
    }
  }

  for (const [staticName, fn] of Object.entries(schema.statics)) {
    (ModelClass as unknown as Record<string, unknown>)[staticName] =
      fn.bind(ModelClass);
  }

  return ModelClass as unknown as KitModel<TDoc, TMethods, TStatics>;
}

function extractEqualitySeedFromFilter(
  filter: FilterQuery
): Record<string, unknown> {
  const seed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(filter)) {
    if (k.startsWith('$')) continue;
    if (
      v === null ||
      typeof v !== 'object' ||
      v instanceof Date ||
      v instanceof ObjectId ||
      v instanceof Decimal128
    ) {
      setByPath(seed, k, v);
    } else if (
      '$eq' in (v as Record<string, unknown>) &&
      Object.keys(v as Record<string, unknown>).length === 1
    ) {
      setByPath(seed, k, (v as { $eq: unknown }).$eq);
    }
  }
  return seed;
}
