"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  AccessController: () => AccessController,
  AuditLogger: () => AuditLogger,
  BackgroundWorkerManager: () => BackgroundWorkerManager,
  BackupManager: () => BackupManager,
  ChangeLog: () => ChangeLog,
  CloudObjectBackupDestination: () => CloudObjectBackupDestination,
  CredentialStore: () => CredentialStore,
  Decimal128: () => Decimal128,
  Decimal128Type: () => Decimal128Type,
  EncryptedStorageEngine: () => EncryptedStorageEngine,
  FileStorageEngine: () => FileStorageEngine,
  FilesystemObjectBackupDestination: () => FilesystemObjectBackupDestination,
  FilesystemSyncAdapter: () => FilesystemSyncAdapter,
  KeyRing: () => KeyRing,
  KitAccessDeniedError: () => KitAccessDeniedError,
  KitBackupError: () => KitBackupError,
  KitCastError: () => KitCastError,
  KitDB: () => KitDB,
  KitDBError: () => KitDBError,
  KitDocument: () => KitDocument,
  KitDocumentNotFoundError: () => KitDocumentNotFoundError,
  KitDuplicateKeyError: () => KitDuplicateKeyError,
  KitJwt: () => KitJwt,
  KitQuery: () => KitQuery,
  KitSyncError: () => KitSyncError,
  KitTransactionConflictError: () => KitTransactionConflictError,
  KitTransactionError: () => KitTransactionError,
  KitTransactionTimeoutError: () => KitTransactionTimeoutError,
  KitValidationError: () => KitValidationError,
  LocalAuthVault: () => LocalAuthVault,
  LockManager: () => LockManager,
  ManagedDatabaseBackupService: () => ManagedDatabaseBackupService,
  MemoryStorageEngine: () => MemoryStorageEngine,
  MetricsCollector: () => MetricsCollector,
  MigrationManager: () => MigrationManager,
  MixedType: () => MixedType,
  MongoSyncAdapter: () => MongoSyncAdapter,
  NativeKitDBEngine: () => NativeKitDBEngine,
  ObjectBucket: () => ObjectBucket,
  ObjectId: () => ObjectId,
  ObjectIdType: () => ObjectIdType,
  ObjectStorageManager: () => ObjectStorageManager,
  PostgresSyncAdapter: () => PostgresSyncAdapter,
  RecoveryManager: () => RecoveryManager,
  RemoteProviderEngine: () => RemoteProviderEngine,
  Schema: () => Schema,
  SchemaTypes: () => SchemaTypes,
  SyncManager: () => SyncManager,
  TransactionManager: () => TransactionManager,
  TransactionSession: () => TransactionSession,
  Types: () => Types,
  VirtualType: () => VirtualType,
  checkDiskCapacity: () => checkDiskCapacity,
  connect: () => connect,
  createObjectBackupDestination: () => createObjectBackupDestination,
  decryptBuffer: () => decryptBuffer,
  decryptString: () => decryptString,
  default: () => index_default,
  deriveAutoBackupPath: () => deriveAutoBackupPath,
  derivePurposeKeys: () => derivePurposeKeys,
  deserializeDoc: () => deserializeDoc,
  detectFileSignature: () => detectFileSignature,
  disconnect: () => disconnect,
  encryptBuffer: () => encryptBuffer,
  encryptString: () => encryptString,
  getConnection: () => getConnection,
  getNativeVersion: () => getNativeVersion,
  hashPassword: () => hashPassword,
  isNativeAvailable: () => isNativeAvailable,
  mergeUriWithAuth: () => mergeUriWithAuth,
  model: () => model,
  processImageBuffer: () => processImageBuffer,
  serializeDoc: () => serializeDoc,
  stripJpegMetadata: () => stripJpegMetadata,
  stripPngMetadata: () => stripPngMetadata,
  stripWebpMetadata: () => stripWebpMetadata,
  validateConnectionConfig: () => validateConnectionConfig,
  validateExternalTlsUrl: () => validateExternalTlsUrl,
  validateObjectBackupConfig: () => validateObjectBackupConfig,
  verifyPassword: () => verifyPassword,
  z: () => import_zod2.z
});
module.exports = __toCommonJS(index_exports);
var import_zod2 = require("zod");

// src/backup/backup-manager.ts
var import_node_crypto3 = __toESM(require("crypto"));
var import_node_fs3 = __toESM(require("fs"));
var import_node_path3 = __toESM(require("path"));
var import_node_zlib = __toESM(require("zlib"));

// src/errors.ts
var KitDBError = class extends Error {
  code;
  constructor(message, code = "KITDB_ERROR") {
    super(message);
    this.name = "KitDBError";
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
var KitValidationError = class _KitValidationError extends KitDBError {
  errors;
  zodError;
  constructor(message, errors = {}, zodError) {
    super(message, "KITDB_VALIDATION_ERROR");
    this.name = "KitValidationError";
    this.errors = errors;
    this.zodError = zodError;
  }
  static fromZodError(zodError, modelName, inputData) {
    const errors = {};
    const messages = [];
    for (const issue of zodError.issues) {
      const pathStr = issue.path.length > 0 ? issue.path.join(".") : "_root";
      const val = getValueAtPath(inputData, issue.path);
      const fieldErr = {
        message: issue.message,
        path: pathStr,
        kind: issue.code,
        value: val
      };
      if (!errors[pathStr]) {
        errors[pathStr] = fieldErr;
      }
      messages.push(`${pathStr}: ${issue.message}`);
    }
    const prefix = modelName ? `${modelName} validation failed` : "Validation failed";
    const fullMessage = messages.length > 0 ? `${prefix}: ${messages.join(", ")}` : prefix;
    return new _KitValidationError(fullMessage, errors, zodError);
  }
};
var KitDuplicateKeyError = class extends KitDBError {
  keyPattern;
  keyValue;
  constructor(collection, fields, values) {
    const keyPattern = {};
    for (const f of fields) {
      keyPattern[f] = 1;
    }
    const kvStr = Object.entries(values).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ");
    super(
      `E11000 duplicate key error collection: ${collection} dup key: { ${kvStr} }`,
      11e3
    );
    this.name = "KitDuplicateKeyError";
    this.keyPattern = keyPattern;
    this.keyValue = values;
  }
};
var KitDocumentNotFoundError = class extends KitDBError {
  constructor(message = "Document not found") {
    super(message, "KITDB_DOCUMENT_NOT_FOUND");
    this.name = "KitDocumentNotFoundError";
  }
};
var KitCastError = class extends KitDBError {
  path;
  value;
  kind;
  constructor(kind, value, path11, message) {
    super(
      message ?? `Cast to ${kind} failed for value "${String(value)}" at path "${path11}"`,
      "KITDB_CAST_ERROR"
    );
    this.name = "KitCastError";
    this.kind = kind;
    this.value = value;
    this.path = path11;
  }
};
var KitTransactionError = class extends KitDBError {
  constructor(message, code = "KITDB_TRANSACTION_ERROR") {
    super(message, code);
    this.name = "KitTransactionError";
  }
};
var KitTransactionConflictError = class extends KitTransactionError {
  conflictingKey;
  constructor(message = "Transaction write conflict detected", conflictingKey) {
    super(message, "KITDB_TX_CONFLICT");
    this.name = "KitTransactionConflictError";
    this.conflictingKey = conflictingKey;
  }
};
var KitTransactionTimeoutError = class extends KitTransactionError {
  constructor(txId, timeoutMs) {
    super(`Transaction ${txId} exceeded timeout of ${timeoutMs}ms`, "KITDB_TX_TIMEOUT");
    this.name = "KitTransactionTimeoutError";
  }
};
var KitAccessDeniedError = class extends KitDBError {
  constructor(action, resource) {
    super(
      `Access denied for action "${action}"${resource ? ` on "${resource}"` : ""}`,
      "KITDB_ACCESS_DENIED"
    );
    this.name = "KitAccessDeniedError";
  }
};
var KitBackupError = class extends KitDBError {
  constructor(message, code = "KITDB_BACKUP_ERROR") {
    super(message, code);
    this.name = "KitBackupError";
  }
};
var KitSyncError = class extends KitDBError {
  constructor(message, code = "KITDB_SYNC_ERROR") {
    super(message, code);
    this.name = "KitSyncError";
  }
};
function getValueAtPath(obj, path11) {
  let curr = obj;
  for (const seg of path11) {
    if (curr === null || curr === void 0 || typeof curr !== "object") {
      return void 0;
    }
    curr = curr[seg];
  }
  return curr;
}

// src/engine/file-engine.ts
var import_node_crypto = __toESM(require("crypto"));
var import_node_fs = __toESM(require("fs"));
var import_node_path = __toESM(require("path"));
function frameChecksum(op, k, v) {
  return import_node_crypto.default.createHash("sha256").update(op).update("\0").update(k).update("\0").update(v ?? "").digest("hex").slice(0, 16);
}
function scanMap(map, options = {}) {
  const { prefix, gte, gt, lte, lt, limit, reverse } = options;
  const keys = Array.from(map.keys()).sort(
    (a, b) => a < b ? -1 : a > b ? 1 : 0
  );
  if (reverse) keys.reverse();
  const result = [];
  for (const k of keys) {
    if (prefix !== void 0 && !k.startsWith(prefix)) continue;
    if (gte !== void 0 && k < gte) continue;
    if (gt !== void 0 && k <= gt) continue;
    if (lte !== void 0 && k > lte) continue;
    if (lt !== void 0 && k >= lt) continue;
    result.push({ key: k, value: map.get(k) });
    if (limit !== void 0 && limit >= 0 && result.length >= limit) break;
  }
  return result;
}
function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}
var FileStorageEngine = class _FileStorageEngine {
  engineName = "file";
  location;
  durability;
  options;
  walPath;
  lockPath;
  store = /* @__PURE__ */ new Map();
  opened = false;
  walFd = null;
  flushTimer = null;
  dirtySinceSync = false;
  compactions = 0;
  // In-process lock registry so two instances in the SAME process also respect single-handle locking
  static activeLocks = /* @__PURE__ */ new Set();
  constructor(location, options = {}) {
    this.location = import_node_path.default.resolve(location);
    this.options = options;
    this.durability = options.durability ?? (options.sync ? "durable" : "balanced");
    this.walPath = import_node_path.default.join(this.location, "KITDB.wal");
    this.lockPath = import_node_path.default.join(this.location, "KITDB.lock");
  }
  acquireLock() {
    if (_FileStorageEngine.activeLocks.has(this.location)) {
      throw new KitDBError(
        `Database at ${this.location} is already locked by another active handle`,
        "KITDB_LOCKED"
      );
    }
    const lockPayload = JSON.stringify({
      pid: process.pid,
      openedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    try {
      import_node_fs.default.writeFileSync(this.lockPath, lockPayload, { flag: "wx", encoding: "utf8" });
    } catch (err) {
      const code = err.code;
      if (code === "EEXIST") {
        try {
          const existing = JSON.parse(
            import_node_fs.default.readFileSync(this.lockPath, "utf8")
          );
          if (existing.pid && existing.pid !== process.pid && isProcessAlive(existing.pid)) {
            throw new KitDBError(
              `Database at ${this.location} is locked by process ${existing.pid}`,
              "KITDB_LOCKED"
            );
          }
          import_node_fs.default.writeFileSync(this.lockPath, lockPayload, { encoding: "utf8" });
        } catch (inner) {
          if (inner instanceof KitDBError) throw inner;
          import_node_fs.default.writeFileSync(this.lockPath, lockPayload, { encoding: "utf8" });
        }
      } else {
        throw err;
      }
    }
    _FileStorageEngine.activeLocks.add(this.location);
  }
  releaseLock() {
    _FileStorageEngine.activeLocks.delete(this.location);
    try {
      if (import_node_fs.default.existsSync(this.lockPath)) {
        import_node_fs.default.unlinkSync(this.lockPath);
      }
    } catch {
    }
  }
  open() {
    if (this.opened) return;
    const exists = import_node_fs.default.existsSync(this.location);
    if (exists && this.options.errorIfExists) {
      throw new KitDBError(
        `Database already exists at ${this.location}`,
        "KITDB_EXISTS"
      );
    }
    if (!exists) {
      if (this.options.createIfMissing === false) {
        throw new KitDBError(
          `Database does not exist at ${this.location}`,
          "KITDB_NOT_FOUND"
        );
      }
      import_node_fs.default.mkdirSync(this.location, { recursive: true });
    }
    this.acquireLock();
    try {
      this.replayWal(this.options.paranoidChecks === true);
      this.walFd = import_node_fs.default.openSync(this.walPath, "a+");
      this.opened = true;
      if (this.durability === "balanced") {
        const interval = this.options.balancedFlushIntervalMs ?? 250;
        this.flushTimer = setInterval(() => {
          if (this.opened && this.dirtySinceSync && this.walFd !== null) {
            try {
              import_node_fs.default.fsyncSync(this.walFd);
              this.dirtySinceSync = false;
            } catch {
            }
          }
        }, interval);
        this.flushTimer.unref();
      }
    } catch (err) {
      this.releaseLock();
      throw err;
    }
  }
  replayWal(strict) {
    this.store.clear();
    let corrupted = 0;
    if (!import_node_fs.default.existsSync(this.walPath)) return { corrupted: 0 };
    const content = import_node_fs.default.readFileSync(this.walPath, "utf8");
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      try {
        const rec = JSON.parse(trimmed);
        if (rec.crc !== void 0) {
          const expected = frameChecksum(rec.op, rec.k, rec.v);
          if (rec.crc !== expected) {
            corrupted++;
            if (strict) {
              throw new KitDBError(
                `WAL corruption detected at line ${i + 1}: checksum mismatch`,
                "KITDB_CORRUPTION"
              );
            }
            continue;
          }
        }
        if (rec.op === "put") {
          this.store.set(rec.k, rec.v ?? "");
        } else if (rec.op === "del") {
          this.store.delete(rec.k);
        }
      } catch (err) {
        if (err instanceof KitDBError) throw err;
        corrupted++;
        if (strict) {
          throw new KitDBError(
            `WAL corruption detected at line ${i + 1}: invalid frame`,
            "KITDB_CORRUPTION"
          );
        }
      }
    }
    return { corrupted };
  }
  close() {
    if (!this.opened) return;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.walFd !== null) {
      try {
        import_node_fs.default.fsyncSync(this.walFd);
      } catch {
      }
      import_node_fs.default.closeSync(this.walFd);
      this.walFd = null;
    }
    this.compactInternal();
    this.opened = false;
    this.releaseLock();
  }
  isOpen() {
    return this.opened;
  }
  assertOpen() {
    if (!this.opened) {
      throw new KitDBError("KitDB database is not open", "KITDB_CLOSED");
    }
  }
  shouldSync(override) {
    if (override !== void 0) return override;
    return this.durability === "durable";
  }
  appendFrames(frames, syncOverride) {
    if (frames.length === 0) return;
    const payload = frames.map((f) => JSON.stringify(f)).join("\n") + "\n";
    if (this.walFd !== null) {
      import_node_fs.default.writeSync(this.walFd, payload, null, "utf8");
      if (this.shouldSync(syncOverride)) {
        import_node_fs.default.fsyncSync(this.walFd);
        this.dirtySinceSync = false;
      } else {
        this.dirtySinceSync = true;
      }
    } else {
      import_node_fs.default.appendFileSync(this.walPath, payload, "utf8");
    }
  }
  compactInternal() {
    if (!import_node_fs.default.existsSync(this.location)) return;
    const lines = [];
    for (const [k, v] of this.store.entries()) {
      const frame = {
        op: "put",
        k,
        v,
        crc: frameChecksum("put", k, v)
      };
      lines.push(JSON.stringify(frame));
    }
    const tmpPath = this.walPath + ".compact.tmp";
    const tmpFd = import_node_fs.default.openSync(tmpPath, "w");
    try {
      const body = lines.length > 0 ? lines.join("\n") + "\n" : "";
      import_node_fs.default.writeSync(tmpFd, body, 0, "utf8");
      import_node_fs.default.fsyncSync(tmpFd);
    } finally {
      import_node_fs.default.closeSync(tmpFd);
    }
    import_node_fs.default.renameSync(tmpPath, this.walPath);
    this.compactions++;
  }
  put(key, value, sync) {
    this.assertOpen();
    this.store.set(key, value);
    this.appendFrames(
      [{ op: "put", k: key, v: value, crc: frameChecksum("put", key, value) }],
      sync
    );
  }
  get(key) {
    this.assertOpen();
    const val = this.store.get(key);
    return val === void 0 ? null : val;
  }
  del(key, sync) {
    this.assertOpen();
    this.store.delete(key);
    this.appendFrames(
      [{ op: "del", k: key, crc: frameChecksum("del", key) }],
      sync
    );
  }
  batch(ops, sync) {
    this.assertOpen();
    const frames = [];
    for (const op of ops) {
      if (op.type === "put") {
        const v = op.value ?? "";
        this.store.set(op.key, v);
        frames.push({
          op: "put",
          k: op.key,
          v,
          crc: frameChecksum("put", op.key, v)
        });
      } else {
        this.store.delete(op.key);
        frames.push({
          op: "del",
          k: op.key,
          crc: frameChecksum("del", op.key)
        });
      }
    }
    this.appendFrames(frames, sync);
  }
  scan(options = {}) {
    this.assertOpen();
    return scanMap(this.store, options);
  }
  async batchAsync(ops, sync) {
    await new Promise((resolve, reject) => {
      setImmediate(() => {
        try {
          this.batch(ops, sync);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  }
  async scanAsync(options = {}) {
    return new Promise((resolve, reject) => {
      setImmediate(() => {
        try {
          resolve(this.scan(options));
        } catch (err) {
          reject(err);
        }
      });
    });
  }
  createSnapshot() {
    this.assertOpen();
    const frozen = new Map(this.store);
    let released = false;
    return {
      get(key) {
        if (released) throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        const val = frozen.get(key);
        return val === void 0 ? null : val;
      },
      scan(opts) {
        if (released) throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        return scanMap(frozen, opts);
      },
      release() {
        released = true;
        frozen.clear();
      }
    };
  }
  verifyIntegrity() {
    if (!import_node_fs.default.existsSync(this.walPath)) {
      return { ok: true, keysVerified: this.store.size, corruptedRecords: 0 };
    }
    const content = import_node_fs.default.readFileSync(this.walPath, "utf8");
    const lines = content.split("\n");
    let valid = 0;
    let corrupted = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const rec = JSON.parse(trimmed);
        if (rec.crc !== void 0 && rec.crc !== frameChecksum(rec.op, rec.k, rec.v)) {
          corrupted++;
        } else {
          valid++;
        }
      } catch {
        corrupted++;
      }
    }
    return {
      ok: corrupted === 0,
      keysVerified: valid,
      corruptedRecords: corrupted,
      error: corrupted > 0 ? `${corrupted} corrupted WAL frame(s) detected` : void 0
    };
  }
  repair() {
    const wasOpen = this.opened;
    if (wasOpen) {
      if (this.walFd !== null) {
        import_node_fs.default.closeSync(this.walFd);
        this.walFd = null;
      }
    }
    this.replayWal(false);
    this.compactInternal();
    if (wasOpen) {
      this.walFd = import_node_fs.default.openSync(this.walPath, "a+");
    }
  }
  compactRange() {
    this.assertOpen();
    if (this.walFd !== null) {
      import_node_fs.default.closeSync(this.walFd);
      this.walFd = null;
    }
    this.compactInternal();
    this.walFd = import_node_fs.default.openSync(this.walPath, "a+");
  }
  async compactRangeAsync() {
    this.compactRange();
  }
  getStats() {
    let diskBytes = 0;
    let fileCount = 0;
    if (import_node_fs.default.existsSync(this.location)) {
      for (const name of import_node_fs.default.readdirSync(this.location)) {
        const full = import_node_path.default.join(this.location, name);
        try {
          const st = import_node_fs.default.statSync(full);
          if (st.isFile()) {
            diskBytes += st.size;
            fileCount++;
          }
        } catch {
        }
      }
    }
    let memBytes = 0;
    for (const [k, v] of this.store.entries()) {
      memBytes += (k.length + v.length) * 2;
    }
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes,
      fileCount,
      approximateMemoryBytes: memBytes,
      compactions: this.compactions
    };
  }
  destroy() {
    if (this.opened) {
      if (this.flushTimer) {
        clearInterval(this.flushTimer);
        this.flushTimer = null;
      }
      if (this.walFd !== null) {
        import_node_fs.default.closeSync(this.walFd);
        this.walFd = null;
      }
      this.opened = false;
    }
    this.store.clear();
    this.releaseLock();
    if (import_node_fs.default.existsSync(this.location)) {
      import_node_fs.default.rmSync(this.location, { recursive: true, force: true });
    }
  }
};

// src/engine/memory-engine.ts
function scanMap2(map, options = {}) {
  const { prefix, gte, gt, lte, lt, limit, reverse } = options;
  const keys = Array.from(map.keys()).sort(
    (a, b) => a < b ? -1 : a > b ? 1 : 0
  );
  if (reverse) {
    keys.reverse();
  }
  const result = [];
  for (const k of keys) {
    if (prefix !== void 0 && !k.startsWith(prefix)) continue;
    if (gte !== void 0 && k < gte) continue;
    if (gt !== void 0 && k <= gt) continue;
    if (lte !== void 0 && k > lte) continue;
    if (lt !== void 0 && k >= lt) continue;
    result.push({ key: k, value: map.get(k) });
    if (limit !== void 0 && limit >= 0 && result.length >= limit) break;
  }
  return result;
}
var MemoryStorageEngine = class {
  engineName = "memory";
  location;
  durability = "fast";
  store = /* @__PURE__ */ new Map();
  opened = false;
  compactions = 0;
  constructor(location = ":memory:") {
    this.location = location;
  }
  open() {
    this.opened = true;
  }
  close() {
    this.opened = false;
  }
  isOpen() {
    return this.opened;
  }
  assertOpen() {
    if (!this.opened) {
      throw new KitDBError("KitDB database is not open", "KITDB_CLOSED");
    }
  }
  put(key, value) {
    this.assertOpen();
    this.store.set(key, value);
  }
  get(key) {
    this.assertOpen();
    const val = this.store.get(key);
    return val === void 0 ? null : val;
  }
  del(key) {
    this.assertOpen();
    this.store.delete(key);
  }
  batch(ops) {
    this.assertOpen();
    for (const op of ops) {
      if (op.type === "put") {
        this.store.set(op.key, op.value ?? "");
      } else {
        this.store.delete(op.key);
      }
    }
  }
  scan(options = {}) {
    this.assertOpen();
    return scanMap2(this.store, options);
  }
  async batchAsync(ops) {
    this.batch(ops);
  }
  async scanAsync(options = {}) {
    return this.scan(options);
  }
  createSnapshot() {
    this.assertOpen();
    const frozen = new Map(this.store);
    let released = false;
    return {
      get(key) {
        if (released) throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        const val = frozen.get(key);
        return val === void 0 ? null : val;
      },
      scan(opts) {
        if (released) throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        return scanMap2(frozen, opts);
      },
      release() {
        released = true;
        frozen.clear();
      }
    };
  }
  verifyIntegrity() {
    this.assertOpen();
    return { ok: true, keysVerified: this.store.size };
  }
  repair() {
  }
  compactRange() {
    this.assertOpen();
    this.compactions++;
  }
  async compactRangeAsync() {
    this.compactRange();
  }
  getStats() {
    let memBytes = 0;
    for (const [k, v] of this.store.entries()) {
      memBytes += (k.length + v.length) * 2;
    }
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes: 0,
      fileCount: 0,
      approximateMemoryBytes: memBytes,
      compactions: this.compactions
    };
  }
  destroy() {
    this.store.clear();
    this.opened = false;
  }
};

// src/engine/native-engine.ts
var import_node_fs2 = __toESM(require("fs"));
var import_node_module = require("module");
var import_node_path2 = __toESM(require("path"));
var cachedBinding;
function getSearchRoots() {
  const roots = [];
  if (typeof __dirname === "string") {
    roots.push(
      import_node_path2.default.resolve(__dirname, ".."),
      import_node_path2.default.resolve(__dirname, "..", ".."),
      import_node_path2.default.resolve(__dirname, "..", "..", "..")
    );
  }
  roots.push(process.cwd());
  return Array.from(new Set(roots));
}
function loadNativeBinding() {
  if (cachedBinding !== void 0) {
    return cachedBinding;
  }
  const candidateRelPaths = [
    import_node_path2.default.join("native", "build", "Release", "kitdb_native.node"),
    import_node_path2.default.join("native", "build", "kitdb_native.node"),
    import_node_path2.default.join("build", "Release", "kitdb_native.node"),
    import_node_path2.default.join("prebuilds", `${process.platform}-${process.arch}`, "kitdb_native.node")
  ];
  const req = (0, import_node_module.createRequire)(
    typeof __filename === "string" ? __filename : import_node_path2.default.join(process.cwd(), "package.json")
  );
  for (const root of getSearchRoots()) {
    for (const rel of candidateRelPaths) {
      const fullPath = import_node_path2.default.join(root, rel);
      if (import_node_fs2.default.existsSync(fullPath)) {
        try {
          cachedBinding = req(fullPath);
          return cachedBinding;
        } catch {
        }
      }
    }
  }
  cachedBinding = null;
  return null;
}
function isNativeAvailable() {
  return loadNativeBinding() !== null;
}
function getNativeVersion() {
  const binding = loadNativeBinding();
  return binding ? binding.version() : null;
}
var NativeKitDBEngine = class {
  engineName = "native-kitdb";
  location;
  durability;
  options;
  binding;
  handle = null;
  activeSnapshots = /* @__PURE__ */ new Set();
  flushTimer = null;
  dirtySinceSync = false;
  compactions = 0;
  constructor(location, options = {}) {
    const binding = loadNativeBinding();
    if (!binding) {
      throw new KitDBError(
        'Native C++ KitDB addon (kitdb_native.node) is not built. Run "npm run build:native" or select engine: "file" / "memory".',
        "KITDB_NATIVE_UNAVAILABLE"
      );
    }
    this.binding = binding;
    this.location = import_node_path2.default.resolve(location);
    this.options = options;
    this.durability = options.durability ?? (options.sync ? "durable" : "balanced");
  }
  resolveSync(override) {
    if (override !== void 0) return override;
    return this.durability === "durable";
  }
  open() {
    if (this.handle !== null) return;
    const parentDir = import_node_path2.default.dirname(this.location);
    if (!import_node_fs2.default.existsSync(parentDir)) {
      import_node_fs2.default.mkdirSync(parentDir, { recursive: true });
    }
    this.handle = this.binding.open(this.location, {
      createIfMissing: this.options.createIfMissing ?? true,
      errorIfExists: this.options.errorIfExists ?? false,
      paranoidChecks: this.options.paranoidChecks ?? false,
      writeBufferSize: this.options.writeBufferSize,
      maxOpenFiles: this.options.maxOpenFiles,
      blockSize: this.options.blockSize
    });
    if (this.durability === "balanced") {
      const interval = this.options.balancedFlushIntervalMs ?? 500;
      this.flushTimer = setInterval(() => {
        if (this.handle !== null && this.dirtySinceSync) {
          try {
            this.binding.put(
              this.handle,
              "__kitdb_sync__",
              String(Date.now()),
              true
            );
            this.dirtySinceSync = false;
          } catch {
          }
        }
      }, interval);
      this.flushTimer.unref();
    }
  }
  close() {
    if (this.handle === null) return;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    for (const snap of this.activeSnapshots) {
      try {
        this.binding.releaseSnapshot(snap);
      } catch {
      }
    }
    this.activeSnapshots.clear();
    this.binding.close(this.handle);
    this.handle = null;
  }
  isOpen() {
    return this.handle !== null;
  }
  assertOpen() {
    if (this.handle === null) {
      throw new KitDBError("KitDB database is not open", "KITDB_CLOSED");
    }
    return this.handle;
  }
  put(key, value, sync) {
    const h = this.assertOpen();
    const doSync = this.resolveSync(sync);
    this.binding.put(h, key, value, doSync);
    this.dirtySinceSync = !doSync;
  }
  get(key) {
    const h = this.assertOpen();
    return this.binding.get(h, key, this.options.paranoidChecks === true);
  }
  del(key, sync) {
    const h = this.assertOpen();
    const doSync = this.resolveSync(sync);
    this.binding.del(h, key, doSync);
    this.dirtySinceSync = !doSync;
  }
  batch(ops, sync) {
    const h = this.assertOpen();
    if (ops.length === 0) return;
    const doSync = this.resolveSync(sync);
    this.binding.batch(h, ops, doSync);
    this.dirtySinceSync = !doSync;
  }
  scan(options) {
    const h = this.assertOpen();
    return this.binding.scan(h, options ?? {});
  }
  async batchAsync(ops, sync) {
    const h = this.assertOpen();
    if (ops.length === 0) return;
    const doSync = this.resolveSync(sync);
    await this.binding.batchAsync(h, ops, doSync);
    this.dirtySinceSync = !doSync;
  }
  async scanAsync(options) {
    const h = this.assertOpen();
    return this.binding.scanAsync(h, options ?? {});
  }
  createSnapshot() {
    const h = this.assertOpen();
    const snapHandle = this.binding.createSnapshot(h);
    this.activeSnapshots.add(snapHandle);
    let released = false;
    const binding = this.binding;
    const activeSet = this.activeSnapshots;
    return {
      get(key) {
        if (released) {
          throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        }
        return binding.getSnapshot(snapHandle, key);
      },
      scan(options) {
        if (released) {
          throw new KitDBError("Snapshot released", "KITDB_SNAPSHOT_RELEASED");
        }
        return binding.scanSnapshot(snapHandle, options ?? {});
      },
      release() {
        if (released) return;
        released = true;
        activeSet.delete(snapHandle);
        binding.releaseSnapshot(snapHandle);
      }
    };
  }
  verifyIntegrity() {
    const h = this.assertOpen();
    return this.binding.verifyIntegrity(h);
  }
  compactRange(start, end) {
    const h = this.assertOpen();
    this.binding.compactRange(h, start, end);
    this.compactions++;
  }
  async compactRangeAsync(start, end) {
    const h = this.assertOpen();
    await this.binding.compactRangeAsync(h, start, end);
    this.compactions++;
  }
  getProperty(prop) {
    const h = this.assertOpen();
    return this.binding.getProperty(h, prop);
  }
  getStats() {
    let diskBytes = 0;
    let fileCount = 0;
    if (import_node_fs2.default.existsSync(this.location)) {
      for (const name of import_node_fs2.default.readdirSync(this.location)) {
        const full = import_node_path2.default.join(this.location, name);
        try {
          const st = import_node_fs2.default.statSync(full);
          if (st.isFile()) {
            diskBytes += st.size;
            fileCount++;
          }
        } catch {
        }
      }
    }
    let lsmStats;
    let approximateMemoryBytes;
    if (this.handle !== null) {
      lsmStats = this.binding.getProperty(this.handle, "kitdb.stats") ?? void 0;
      const memStr = this.binding.getProperty(
        this.handle,
        "kitdb.approximate-memory-usage"
      );
      if (memStr) {
        const parsed = Number(memStr);
        if (!Number.isNaN(parsed)) approximateMemoryBytes = parsed;
      }
    }
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.handle !== null,
      durability: this.durability,
      diskBytes,
      fileCount,
      approximateMemoryBytes,
      lsmStats,
      compactions: this.compactions
    };
  }
  destroy() {
    if (this.handle !== null) {
      this.close();
    }
    this.binding.destroyDB(this.location);
  }
  repair() {
    const wasOpen = this.handle !== null;
    if (wasOpen) {
      this.close();
    }
    this.binding.repairDB(this.location);
    if (wasOpen) {
      this.open();
    }
  }
};

// src/engine/index.ts
function createStorageEngine(location, engine = "auto", options = {}) {
  if (location === ":memory:" || engine === "memory") {
    return new MemoryStorageEngine(location);
  }
  if (engine === "native") {
    return new NativeKitDBEngine(location, options);
  }
  if (engine === "file") {
    return new FileStorageEngine(location, options);
  }
  if (isNativeAvailable()) {
    return new NativeKitDBEngine(location, options);
  }
  const isProd = process.env.NODE_ENV === "production";
  const allowFallback = options.allowFallback ?? !isProd;
  if (!allowFallback) {
    throw new KitDBError(
      'Production engine enforcement: Native C++ KitDB addon is unavailable and silent fallback to JS file engine is disabled. Run "npm run build:native" or pass { allowFallback: true }.',
      "KITDB_ENGINE_ENFORCEMENT"
    );
  }
  return new FileStorageEngine(location, options);
}

// src/security/crypto.ts
var import_node_crypto2 = __toESM(require("crypto"));
function deriveKey32(raw) {
  if (Buffer.isBuffer(raw) && raw.length === 32) {
    return Buffer.from(raw);
  }
  return import_node_crypto2.default.createHash("sha256").update(raw).digest();
}
var KeyRing = class {
  activeKeyId;
  keys = /* @__PURE__ */ new Map();
  constructor(config) {
    this.activeKeyId = config.keyId ?? "v1";
    this.keys.set(this.activeKeyId, deriveKey32(config.key));
    if (config.previousKeys) {
      for (const [id, k] of Object.entries(config.previousKeys)) {
        this.keys.set(id, deriveKey32(k));
      }
    }
  }
  getActiveKeyId() {
    return this.activeKeyId;
  }
  getKey(keyId) {
    const k = this.keys.get(keyId);
    if (!k) {
      throw new KitDBError(
        `Encryption key "${keyId}" not found in KeyRing`,
        "KITDB_KEY_NOT_FOUND"
      );
    }
    return k;
  }
  addAndActivateKey(newKeyId, newKey) {
    this.keys.set(newKeyId, deriveKey32(newKey));
    this.activeKeyId = newKeyId;
  }
  listKeyIds() {
    return Array.from(this.keys.keys());
  }
};
var ENC_PREFIX = "kitenc:v1:";
function encryptBuffer(plaintext, keyRing) {
  const keyId = keyRing.getActiveKeyId();
  const key = keyRing.getKey(keyId);
  const iv = import_node_crypto2.default.randomBytes(12);
  const cipher = import_node_crypto2.default.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    keyId,
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    ciphertext: encrypted
  };
}
function decryptBuffer(ciphertext, keyRing, meta) {
  const key = keyRing.getKey(meta.keyId);
  const decipher = import_node_crypto2.default.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(meta.iv, "hex")
  );
  decipher.setAuthTag(Buffer.from(meta.authTag, "hex"));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
function encryptString(plaintext, keyRing) {
  const { keyId, iv, authTag, ciphertext } = encryptBuffer(
    Buffer.from(plaintext, "utf8"),
    keyRing
  );
  return `${ENC_PREFIX}${keyId}:${iv}:${authTag}:${ciphertext.toString("base64")}`;
}
function decryptString(encoded, keyRing) {
  if (!encoded.startsWith(ENC_PREFIX)) {
    return encoded;
  }
  const rest = encoded.slice(ENC_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 4) {
    throw new KitDBError("Corrupted encrypted record envelope", "KITDB_CRYPTO_ERROR");
  }
  const [keyId, iv, authTag, b64] = parts;
  const plain = decryptBuffer(Buffer.from(b64, "base64"), keyRing, {
    keyId,
    iv,
    authTag
  });
  return plain.toString("utf8");
}
var EncryptedStorageEngine = class {
  inner;
  keyRing;
  constructor(inner, config) {
    this.inner = inner;
    this.keyRing = config instanceof KeyRing ? config : new KeyRing(config);
  }
  get engineName() {
    return this.inner.engineName;
  }
  get location() {
    return this.inner.location;
  }
  get durability() {
    return this.inner.durability;
  }
  open() {
    this.inner.open();
  }
  close() {
    this.inner.close();
  }
  isOpen() {
    return this.inner.isOpen();
  }
  put(key, value, sync) {
    this.inner.put(key, encryptString(value, this.keyRing), sync);
  }
  get(key) {
    const raw = this.inner.get(key);
    return raw === null ? null : decryptString(raw, this.keyRing);
  }
  del(key, sync) {
    this.inner.del(key, sync);
  }
  batch(ops, sync) {
    const encOps = ops.map(
      (op) => op.type === "put" ? {
        type: "put",
        key: op.key,
        value: encryptString(op.value ?? "", this.keyRing)
      } : op
    );
    this.inner.batch(encOps, sync);
  }
  scan(options) {
    return this.inner.scan(options).map((e) => ({
      key: e.key,
      value: decryptString(e.value, this.keyRing)
    }));
  }
  async batchAsync(ops, sync) {
    const encOps = ops.map(
      (op) => op.type === "put" ? {
        type: "put",
        key: op.key,
        value: encryptString(op.value ?? "", this.keyRing)
      } : op
    );
    await this.inner.batchAsync(encOps, sync);
  }
  async scanAsync(options) {
    const entries = await this.inner.scanAsync(options);
    return entries.map((e) => ({
      key: e.key,
      value: decryptString(e.value, this.keyRing)
    }));
  }
  createSnapshot() {
    const innerSnap = this.inner.createSnapshot();
    const keyRing = this.keyRing;
    return {
      get(key) {
        const raw = innerSnap.get(key);
        return raw === null ? null : decryptString(raw, keyRing);
      },
      scan(options) {
        return innerSnap.scan(options).map((e) => ({
          key: e.key,
          value: decryptString(e.value, keyRing)
        }));
      },
      release() {
        innerSnap.release();
      }
    };
  }
  /**
   * Rotate the active encryption key and re-encrypt all stored records with the new key.
   */
  rotateKey(newKeyId, newKey) {
    const allPlain = this.scan();
    this.keyRing.addAndActivateKey(newKeyId, newKey);
    const chunkSize = 500;
    for (let i = 0; i < allPlain.length; i += chunkSize) {
      const slice = allPlain.slice(i, i + chunkSize);
      this.batch(
        slice.map((e) => ({ type: "put", key: e.key, value: e.value })),
        true
      );
    }
    return { reencryptedCount: allPlain.length };
  }
  verifyIntegrity() {
    const base = this.inner.verifyIntegrity();
    if (!base.ok) return base;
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
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }
  repair() {
    this.inner.repair();
  }
  compactRange(start, end) {
    this.inner.compactRange(start, end);
  }
  async compactRangeAsync(start, end) {
    await this.inner.compactRangeAsync(start, end);
  }
  getStats() {
    return this.inner.getStats();
  }
  destroy() {
    this.inner.destroy();
  }
};
var CredentialStore = class _CredentialStore {
  getEngine;
  keyRing;
  static PREFIX = "sec:cred:";
  constructor(getEngine, masterKey) {
    this.getEngine = getEngine;
    this.keyRing = masterKey instanceof KeyRing ? masterKey : new KeyRing({ key: masterKey });
  }
  set(name, secret) {
    const payload = typeof secret === "string" ? secret : JSON.stringify(secret);
    const enc = encryptString(payload, this.keyRing);
    this.getEngine().put(`${_CredentialStore.PREFIX}${name}`, enc, true);
  }
  get(name) {
    const raw = this.getEngine().get(`${_CredentialStore.PREFIX}${name}`);
    if (raw === null) return null;
    return decryptString(raw, this.keyRing);
  }
  getJson(name) {
    const val = this.get(name);
    return val === null ? null : JSON.parse(val);
  }
  delete(name) {
    this.getEngine().del(`${_CredentialStore.PREFIX}${name}`, true);
  }
  list() {
    return this.getEngine().scan({ prefix: _CredentialStore.PREFIX }).map((e) => e.key.slice(_CredentialStore.PREFIX.length));
  }
};

// src/sync/change-log.ts
var CHANGELOG_PREFIX = "clog:";
var CHANGELOG_SEQ_KEY = "meta:clog:seq";
function padChangeSeq(seq) {
  return String(seq).padStart(16, "0");
}
var ChangeLog = class {
  getEngine;
  originId;
  enabled;
  constructor(getEngine, options = {}) {
    this.getEngine = getEngine;
    this.originId = options.originId ?? "local";
    this.enabled = options.enabled ?? true;
  }
  getCurrentSeq(view) {
    const reader = view ?? this.getEngine();
    const raw = reader.get(CHANGELOG_SEQ_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  /**
   * Builds atomic BatchOps to append a change event in the exact same WriteBatch
   * as the document & index mutation.
   */
  buildAppendOps(view, input) {
    if (!this.enabled) {
      const dummy = {
        seq: 0,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        collection: input.collection,
        docId: input.docId,
        op: input.op,
        docJson: input.docJson,
        tombstone: input.op === "delete",
        origin: input.origin ?? this.originId,
        txId: input.txId
      };
      return { seq: 0, ops: [], event: dummy };
    }
    const nextSeq = this.getCurrentSeq(view) + 1;
    const event = {
      seq: nextSeq,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      collection: input.collection,
      docId: input.docId,
      op: input.op,
      docJson: input.docJson,
      tombstone: input.op === "delete",
      origin: input.origin ?? this.originId,
      txId: input.txId
    };
    const ops = [
      {
        type: "put",
        key: `${CHANGELOG_PREFIX}${padChangeSeq(nextSeq)}`,
        value: JSON.stringify(event)
      },
      {
        type: "put",
        key: CHANGELOG_SEQ_KEY,
        value: String(nextSeq)
      }
    ];
    return { seq: nextSeq, ops, event };
  }
  readSince(afterSeq = 0, options = {}) {
    const engine = this.getEngine();
    const gtKey = afterSeq > 0 ? `${CHANGELOG_PREFIX}${padChangeSeq(afterSeq)}` : void 0;
    const entries = engine.scan({
      prefix: CHANGELOG_PREFIX,
      gt: gtKey
    });
    const out = [];
    for (const e of entries) {
      const ev = JSON.parse(e.value);
      if (options.collections && !options.collections.includes(ev.collection)) {
        continue;
      }
      if (options.excludeOrigin && ev.origin === options.excludeOrigin) {
        continue;
      }
      out.push(ev);
      if (options.limit !== void 0 && out.length >= options.limit) break;
    }
    return out;
  }
  pruneBefore(seqExclusive) {
    const engine = this.getEngine();
    const ltKey = `${CHANGELOG_PREFIX}${padChangeSeq(seqExclusive)}`;
    const entries = engine.scan({
      prefix: CHANGELOG_PREFIX,
      lt: ltKey
    });
    if (entries.length === 0) return 0;
    engine.batch(entries.map((e) => ({ type: "del", key: e.key })));
    return entries.length;
  }
};

// src/backup/backup-manager.ts
function sha256Hex(buf) {
  return import_node_crypto3.default.createHash("sha256").update(buf).digest("hex");
}
function normalizeCompression(opt) {
  if (opt === true) return "gzip";
  if (!opt || opt === "none") return "none";
  return opt;
}
function compressBuf(buf, mode) {
  if (mode === "gzip") return import_node_zlib.default.gzipSync(buf, { level: 6 });
  if (mode === "brotli") return import_node_zlib.default.brotliCompressSync(buf);
  return buf;
}
function decompressBuf(buf, mode) {
  if (mode === "gzip") return import_node_zlib.default.gunzipSync(buf);
  if (mode === "brotli") return import_node_zlib.default.brotliDecompressSync(buf);
  return buf;
}
function resolveKeyRing(enc) {
  if (!enc) return null;
  return enc instanceof KeyRing ? enc : new KeyRing(enc);
}
var BackupManager = class {
  host;
  constructor(host) {
    this.host = host;
  }
  /**
   * Create a consistent full or incremental backup at any valid filesystem/network path.
   */
  async createBackup(options) {
    this.host.assertPermission?.("backup", options.destination);
    const start = performance.now();
    const destRoot = import_node_path3.default.resolve(options.destination);
    import_node_fs3.default.mkdirSync(destRoot, { recursive: true });
    const requestedType = options.type ?? "full";
    const compression = normalizeCompression(options.compress);
    const keyRing = resolveKeyRing(options.encryption);
    let parentManifest = null;
    let effectiveType = requestedType;
    if (requestedType === "incremental") {
      const existing = this.listBackups(destRoot);
      if (options.parentId) {
        parentManifest = existing.find((b) => b.backupId === options.parentId) ?? null;
        if (!parentManifest) {
          throw new KitBackupError(
            `Parent backup "${options.parentId}" not found in ${destRoot}`,
            "KITDB_BACKUP_PARENT_MISSING"
          );
        }
      } else if (existing.length > 0) {
        parentManifest = existing[existing.length - 1];
      } else {
        effectiveType = "full";
      }
    }
    const backupId = `bkp_${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}_${import_node_crypto3.default.randomBytes(4).toString("hex")}`;
    const finalDir = import_node_path3.default.join(destRoot, backupId);
    const stagingDir = import_node_path3.default.join(destRoot, `${backupId}.tmp`);
    const engine = this.host.getEngine();
    const snapshot = engine.createSnapshot();
    try {
      let baseSeq = 0;
      let endSeq = 0;
      let lines = [];
      const seqStr = snapshot.get(CHANGELOG_SEQ_KEY);
      endSeq = seqStr ? Number(seqStr) || 0 : 0;
      if (effectiveType === "full") {
        const allEntries = snapshot.scan();
        lines = allEntries.map((e) => JSON.stringify(e));
      } else {
        baseSeq = parentManifest.endSeq;
        const gtKey = baseSeq > 0 ? `${CHANGELOG_PREFIX}${padChangeSeq(baseSeq)}` : void 0;
        const logEntries = snapshot.scan({
          prefix: CHANGELOG_PREFIX,
          gt: gtKey
        });
        lines = logEntries.map((e) => e.value);
      }
      const rawBuf = Buffer.from(
        lines.length > 0 ? lines.join("\n") + "\n" : "",
        "utf8"
      );
      const rawSha256 = sha256Hex(rawBuf);
      let payloadBuf = compressBuf(rawBuf, compression);
      let encryptionMeta;
      if (keyRing) {
        const enc = encryptBuffer(payloadBuf, keyRing);
        payloadBuf = enc.ciphertext;
        encryptionMeta = {
          algorithm: "aes-256-gcm",
          keyId: enc.keyId,
          iv: enc.iv,
          authTag: enc.authTag
        };
      }
      const payloadSha256 = sha256Hex(payloadBuf);
      const ext = compression === "gzip" ? ".jsonl.gz" : compression === "brotli" ? ".jsonl.br" : ".jsonl";
      const payloadFile = `data${ext}${keyRing ? ".enc" : ""}`;
      import_node_fs3.default.mkdirSync(stagingDir, { recursive: true });
      const payloadPath = import_node_path3.default.join(stagingDir, payloadFile);
      const fd = import_node_fs3.default.openSync(payloadPath, "w");
      try {
        import_node_fs3.default.writeSync(fd, payloadBuf);
        import_node_fs3.default.fsyncSync(fd);
      } finally {
        import_node_fs3.default.closeSync(fd);
      }
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const manifest = {
        formatVersion: 1,
        backupId,
        type: effectiveType,
        status: "completed",
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        parentId: parentManifest ? parentManifest.backupId : null,
        baseSeq,
        endSeq,
        entryCount: lines.length,
        compression,
        encrypted: Boolean(keyRing),
        encryptionMeta,
        payloadFile,
        payloadBytes: payloadBuf.length,
        rawBytes: rawBuf.length,
        sha256: payloadSha256,
        rawSha256,
        durationMs,
        sourceEngine: engine.engineName
      };
      const manifestPath = import_node_path3.default.join(stagingDir, "manifest.json");
      const mfd = import_node_fs3.default.openSync(manifestPath, "w");
      try {
        import_node_fs3.default.writeSync(mfd, JSON.stringify(manifest, null, 2), 0, "utf8");
        import_node_fs3.default.fsyncSync(mfd);
      } finally {
        import_node_fs3.default.closeSync(mfd);
      }
      import_node_fs3.default.renameSync(stagingDir, finalDir);
      this.host.recordBackupMetric?.("backup", payloadBuf.length, durationMs);
      this.host.getAuditLogger?.().record(
        "backup.create",
        "success",
        {
          backupId,
          type: effectiveType,
          entryCount: lines.length,
          payloadBytes: payloadBuf.length,
          encrypted: Boolean(keyRing)
        },
        finalDir
      );
      return manifest;
    } catch (err) {
      try {
        if (import_node_fs3.default.existsSync(stagingDir)) {
          import_node_fs3.default.rmSync(stagingDir, { recursive: true, force: true });
        }
      } catch {
      }
      this.host.getAuditLogger?.().record(
        "backup.create",
        "failure",
        { error: err instanceof Error ? err.message : String(err) },
        destRoot
      );
      throw err;
    } finally {
      snapshot.release();
    }
  }
  /**
   * Remove leftover `.tmp` directories from interrupted backup or restore runs.
   */
  cleanupInterrupted(destinationDir) {
    const destRoot = import_node_path3.default.resolve(destinationDir);
    if (!import_node_fs3.default.existsSync(destRoot)) return [];
    const removed = [];
    for (const name of import_node_fs3.default.readdirSync(destRoot)) {
      if (name.endsWith(".tmp")) {
        const full = import_node_path3.default.join(destRoot, name);
        import_node_fs3.default.rmSync(full, { recursive: true, force: true });
        removed.push(name);
      }
    }
    return removed;
  }
  /**
   * List all completed backups in a destination directory, sorted oldest -> newest.
   */
  listBackups(destinationDir) {
    const destRoot = import_node_path3.default.resolve(destinationDir);
    if (!import_node_fs3.default.existsSync(destRoot)) return [];
    const manifests = [];
    for (const entry of import_node_fs3.default.readdirSync(destRoot)) {
      if (entry.endsWith(".tmp")) continue;
      const manifestPath = import_node_path3.default.join(destRoot, entry, "manifest.json");
      if (!import_node_fs3.default.existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(
          import_node_fs3.default.readFileSync(manifestPath, "utf8")
        );
        if (parsed.status === "completed" && parsed.backupId) {
          manifests.push(parsed);
        }
      } catch {
      }
    }
    manifests.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return manifests;
  }
  /**
   * Verify a backup's manifest, payload checksum, decryption, decompression, and record parsing.
   */
  verifyBackup(backupDirPath, options = {}) {
    const dir = import_node_path3.default.resolve(backupDirPath);
    const manifestPath = import_node_path3.default.join(dir, "manifest.json");
    if (!import_node_fs3.default.existsSync(manifestPath)) {
      return { valid: false, error: "manifest.json not found" };
    }
    let manifest;
    try {
      manifest = JSON.parse(
        import_node_fs3.default.readFileSync(manifestPath, "utf8")
      );
    } catch (err) {
      return {
        valid: false,
        error: `Invalid manifest.json: ${err instanceof Error ? err.message : String(err)}`
      };
    }
    const payloadPath = import_node_path3.default.join(dir, manifest.payloadFile);
    if (!import_node_fs3.default.existsSync(payloadPath)) {
      return {
        valid: false,
        backupId: manifest.backupId,
        error: `Payload file ${manifest.payloadFile} not found`
      };
    }
    try {
      const payloadBuf = import_node_fs3.default.readFileSync(payloadPath);
      if (sha256Hex(payloadBuf) !== manifest.sha256) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: "Payload SHA-256 checksum mismatch (backup may be corrupted)"
        };
      }
      let rawBuf = payloadBuf;
      if (manifest.encrypted) {
        const keyRing = resolveKeyRing(options.encryption);
        if (!keyRing || !manifest.encryptionMeta) {
          return {
            valid: false,
            backupId: manifest.backupId,
            error: "Backup is encrypted; provide encryption key to verify"
          };
        }
        rawBuf = decryptBuffer(rawBuf, keyRing, manifest.encryptionMeta);
      }
      rawBuf = decompressBuf(rawBuf, manifest.compression);
      if (sha256Hex(rawBuf) !== manifest.rawSha256) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: "Decompressed raw SHA-256 checksum mismatch"
        };
      }
      const text = rawBuf.toString("utf8");
      const lines = text.split("\n").filter((l) => l.trim().length > 0);
      if (lines.length !== manifest.entryCount) {
        return {
          valid: false,
          backupId: manifest.backupId,
          error: `Expected ${manifest.entryCount} entries, found ${lines.length}`
        };
      }
      for (const line of lines) {
        JSON.parse(line);
      }
      return {
        valid: true,
        backupId: manifest.backupId,
        type: manifest.type,
        entryCount: lines.length
      };
    } catch (err) {
      return {
        valid: false,
        backupId: manifest.backupId,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }
  /**
   * Apply retention policy while never deleting a full backup still referenced by a retained incremental.
   */
  applyRetention(destinationDir, policy) {
    this.host.assertPermission?.("backup", destinationDir);
    const destRoot = import_node_path3.default.resolve(destinationDir);
    const all = this.listBackups(destRoot);
    const now = Date.now();
    const keepIds = /* @__PURE__ */ new Set();
    let candidates = [...all];
    if (policy.maxAgeMs !== void 0) {
      candidates = candidates.filter(
        (b) => now - new Date(b.createdAt).getTime() <= policy.maxAgeMs
      );
    }
    if (policy.maxBackups !== void 0 && candidates.length > policy.maxBackups) {
      candidates = candidates.slice(candidates.length - policy.maxBackups);
    }
    for (const c of candidates) keepIds.add(c.backupId);
    if (policy.keepFullBackups !== void 0) {
      const fulls = all.filter((b) => b.type === "full");
      for (const f of fulls.slice(-policy.keepFullBackups)) {
        keepIds.add(f.backupId);
      }
    }
    const byId = new Map(all.map((b) => [b.backupId, b]));
    for (const id of Array.from(keepIds)) {
      let curr = byId.get(id);
      while (curr?.parentId) {
        keepIds.add(curr.parentId);
        curr = byId.get(curr.parentId);
      }
    }
    const deleted = [];
    const kept = [];
    for (const b of all) {
      if (keepIds.has(b.backupId)) {
        kept.push(b.backupId);
      } else {
        import_node_fs3.default.rmSync(import_node_path3.default.join(destRoot, b.backupId), { recursive: true, force: true });
        deleted.push(b.backupId);
      }
    }
    return { deleted, kept };
  }
  /**
   * Schedule recurring automatic backups with optional incremental rotation & retention.
   */
  scheduleBackup(options) {
    let runCount = 0;
    const fullEveryN = options.fullEveryN ?? 7;
    const runNow = async () => {
      runCount++;
      const useFull = options.type === "full" || runCount === 1 || options.type === "incremental" && runCount % fullEveryN === 1;
      const manifest = await this.createBackup({
        ...options,
        type: useFull ? "full" : options.type ?? "full"
      });
      if (options.retention) {
        this.applyRetention(options.destination, options.retention);
      }
      options.onBackup?.(manifest);
      return manifest;
    };
    const timer = setInterval(() => {
      runNow().catch((err) => {
        options.onError?.(err instanceof Error ? err : new Error(String(err)));
      });
    }, options.intervalMs);
    timer.unref();
    return {
      stop() {
        clearInterval(timer);
      },
      runNow
    };
  }
  /**
   * Restore a full backup (or an incremental backup + its parent chain) into a target DB path.
   * Uses crash-safe staging and atomic swap.
   */
  async restoreBackup(backupDirPath, targetDbPath, options = {}) {
    this.host.assertPermission?.("restore", targetDbPath);
    const start = performance.now();
    const leafDir = import_node_path3.default.resolve(backupDirPath);
    const parentRoot = import_node_path3.default.dirname(leafDir);
    const targetAbs = import_node_path3.default.resolve(targetDbPath);
    if (import_node_fs3.default.existsSync(targetAbs) && !options.overwrite) {
      throw new KitBackupError(
        `Restore target "${targetAbs}" already exists. Pass { overwrite: true } to replace it.`,
        "KITDB_RESTORE_EXISTS"
      );
    }
    const chain = [];
    let currentDir = leafDir;
    const visited = /* @__PURE__ */ new Set();
    while (true) {
      const check = this.verifyBackup(currentDir, {
        encryption: options.encryption
      });
      if (!check.valid) {
        throw new KitBackupError(
          `Backup verification failed for ${currentDir}: ${check.error}`,
          "KITDB_BACKUP_INVALID"
        );
      }
      const manifest = JSON.parse(
        import_node_fs3.default.readFileSync(import_node_path3.default.join(currentDir, "manifest.json"), "utf8")
      );
      if (visited.has(manifest.backupId)) {
        throw new KitBackupError("Cyclic backup parent chain detected");
      }
      visited.add(manifest.backupId);
      chain.unshift({ dir: currentDir, manifest });
      if (manifest.type === "full" || !manifest.parentId) {
        break;
      }
      currentDir = import_node_path3.default.join(parentRoot, manifest.parentId);
    }
    if (chain[0].manifest.type !== "full") {
      throw new KitBackupError(
        "Cannot restore incremental backup without a base full backup"
      );
    }
    const keyRing = resolveKeyRing(options.encryption);
    const stagingPath = `${targetAbs}.restore-${import_node_crypto3.default.randomBytes(4).toString("hex")}.tmp`;
    const rollbackPath = `${targetAbs}.pre-restore-${import_node_crypto3.default.randomBytes(4).toString("hex")}.tmp`;
    let entriesRestored = 0;
    let eventsReplayed = 0;
    let totalBytes = 0;
    const readLines = (dir, m) => {
      let buf = import_node_fs3.default.readFileSync(import_node_path3.default.join(dir, m.payloadFile));
      totalBytes += buf.length;
      if (m.encrypted && m.encryptionMeta && keyRing) {
        buf = decryptBuffer(buf, keyRing, m.encryptionMeta);
      }
      buf = decompressBuf(buf, m.compression);
      return buf.toString("utf8").split("\n").filter((l) => l.trim().length > 0);
    };
    const stagingEngine = createStorageEngine(
      stagingPath,
      options.engine ?? "auto",
      { durability: "durable" }
    );
    try {
      stagingEngine.open();
      const base = chain[0];
      const baseLines = readLines(base.dir, base.manifest);
      const baseOps = baseLines.map((line) => {
        const entry = JSON.parse(line);
        return { type: "put", key: entry.key, value: entry.value };
      });
      const chunkSize = 500;
      for (let i = 0; i < baseOps.length; i += chunkSize) {
        stagingEngine.batch(baseOps.slice(i, i + chunkSize), true);
      }
      entriesRestored = baseOps.length;
      for (let i = 1; i < chain.length; i++) {
        const inc = chain[i];
        const incLines = readLines(inc.dir, inc.manifest);
        for (const line of incLines) {
          const ev = JSON.parse(line);
          const docKey = `doc:${ev.collection}:${ev.docId}`;
          const ops = [
            {
              type: "put",
              key: `${CHANGELOG_PREFIX}${padChangeSeq(ev.seq)}`,
              value: line
            },
            {
              type: "put",
              key: CHANGELOG_SEQ_KEY,
              value: String(ev.seq)
            }
          ];
          if (ev.op === "delete") {
            ops.push({ type: "del", key: docKey });
          } else if (ev.docJson !== void 0) {
            ops.push({ type: "put", key: docKey, value: ev.docJson });
          }
          stagingEngine.batch(ops, true);
          eventsReplayed++;
        }
      }
      const integrity = stagingEngine.verifyIntegrity();
      if (!integrity.ok) {
        throw new KitBackupError(
          `Restored database failed integrity verification: ${integrity.error}`
        );
      }
      stagingEngine.close();
      import_node_fs3.default.mkdirSync(import_node_path3.default.dirname(targetAbs), { recursive: true });
      const hadExisting = import_node_fs3.default.existsSync(targetAbs);
      if (hadExisting) {
        import_node_fs3.default.renameSync(targetAbs, rollbackPath);
      }
      try {
        import_node_fs3.default.renameSync(stagingPath, targetAbs);
        if (hadExisting && import_node_fs3.default.existsSync(rollbackPath)) {
          import_node_fs3.default.rmSync(rollbackPath, { recursive: true, force: true });
        }
      } catch (swapErr) {
        if (hadExisting && import_node_fs3.default.existsSync(rollbackPath) && !import_node_fs3.default.existsSync(targetAbs)) {
          import_node_fs3.default.renameSync(rollbackPath, targetAbs);
        }
        throw swapErr;
      }
      if (options.onRestoreComplete) {
        await options.onRestoreComplete(targetAbs);
      }
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordBackupMetric?.("restore", totalBytes, durationMs);
      this.host.getAuditLogger?.().record(
        "backup.restore",
        "success",
        {
          appliedBackups: chain.map((c) => c.manifest.backupId),
          entriesRestored,
          eventsReplayed
        },
        targetAbs
      );
      return {
        restoredTo: targetAbs,
        appliedBackups: chain.map((c) => c.manifest.backupId),
        entriesRestored,
        eventsReplayed,
        durationMs
      };
    } catch (err) {
      try {
        if (stagingEngine.isOpen()) stagingEngine.close();
      } catch {
      }
      try {
        if (import_node_fs3.default.existsSync(stagingPath)) {
          import_node_fs3.default.rmSync(stagingPath, { recursive: true, force: true });
        }
      } catch {
      }
      this.host.getAuditLogger?.().record(
        "backup.restore",
        "failure",
        { error: err instanceof Error ? err.message : String(err) },
        targetAbs
      );
      throw err;
    }
  }
};

// src/backup/providers.ts
var import_node_crypto5 = __toESM(require("crypto"));
var import_node_fs5 = __toESM(require("fs"));
var import_node_path5 = __toESM(require("path"));

// src/storage/object-backup.ts
var import_node_crypto4 = __toESM(require("crypto"));
var import_node_fs4 = __toESM(require("fs"));
var import_node_path4 = __toESM(require("path"));
function sha256Hex2(buf) {
  return import_node_crypto4.default.createHash("sha256").update(buf).digest("hex");
}
function validateObjectBackupConfig(cfg) {
  const provider = String(cfg.provider ?? "");
  if (provider === "mongodb" || provider === "postgresql") {
    throw new KitDBError(
      `Invalid object storage backup provider "${provider}": binary object backups must use "filesystem", "gcs", or "s3" \u2014 never MongoDB or PostgreSQL.`,
      "KITDB_INVALID_OBJECT_BACKUP_PROVIDER"
    );
  }
  if (!["filesystem", "gcs", "s3"].includes(provider)) {
    throw new KitDBError(
      `Unsupported object storage backup provider "${provider}". Allowed: "filesystem", "gcs", "s3".`,
      "KITDB_INVALID_OBJECT_BACKUP_PROVIDER"
    );
  }
  if (provider === "filesystem" && !cfg.path) {
    throw new KitDBError(
      'Object storage filesystem backup requires "path".',
      "KITDB_INVALID_CONFIG"
    );
  }
  if ((provider === "gcs" || provider === "s3") && !cfg.bucket) {
    throw new KitDBError(
      `Object storage "${provider}" backup requires "bucket".`,
      "KITDB_INVALID_CONFIG"
    );
  }
}
var FilesystemObjectBackupDestination = class {
  provider = "filesystem";
  rootDir;
  constructor(destPath) {
    this.rootDir = import_node_path4.default.resolve(destPath);
  }
  resolvePath(relKey) {
    return import_node_path4.default.join(this.rootDir, relKey);
  }
  async put(relKey, data, sha2562) {
    const target = this.resolvePath(relKey);
    import_node_fs4.default.mkdirSync(import_node_path4.default.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    import_node_fs4.default.writeFileSync(tmp, data);
    import_node_fs4.default.renameSync(tmp, target);
    import_node_fs4.default.writeFileSync(`${target}.sha256`, sha2562, "utf8");
  }
  async get(relKey) {
    const target = this.resolvePath(relKey);
    if (!import_node_fs4.default.existsSync(target)) return null;
    return import_node_fs4.default.readFileSync(target);
  }
  async verify(relKey, expectedSha256) {
    const target = this.resolvePath(relKey);
    if (!import_node_fs4.default.existsSync(target)) return false;
    const data = import_node_fs4.default.readFileSync(target);
    return sha256Hex2(data) === expectedSha256;
  }
  async delete(relKey) {
    const target = this.resolvePath(relKey);
    if (import_node_fs4.default.existsSync(target)) import_node_fs4.default.unlinkSync(target);
    if (import_node_fs4.default.existsSync(`${target}.sha256`)) import_node_fs4.default.unlinkSync(`${target}.sha256`);
  }
};
var CloudObjectBackupDestination = class {
  provider;
  config;
  client = null;
  constructor(config) {
    if (config.provider !== "gcs" && config.provider !== "s3") {
      throw new KitBackupError("CloudObjectBackupDestination requires gcs or s3");
    }
    this.provider = config.provider;
    this.config = config;
    if (config.client) {
      this.client = config.client;
    }
  }
  fullKey(relKey) {
    const clean = relKey.replace(/\\/g, "/").replace(/^\/+/, "");
    return this.config.prefix ? `${this.config.prefix.replace(/\/+$/, "")}/${clean}` : clean;
  }
  async ensureClient() {
    if (this.client) return this.client;
    if (this.provider === "gcs") {
      try {
        const modName = "@google-cloud/storage";
        const gcsMod = await import(modName);
        const storage = new gcsMod.Storage({ projectId: this.config.projectId });
        const bucket = storage.bucket(this.config.bucket);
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
          }
        };
        return this.client;
      } catch (err) {
        throw new KitBackupError(
          `Failed to load/connect GCS client ("@google-cloud/storage"): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
    try {
      const modName = "@aws-sdk/client-s3";
      const s3Mod = await import(modName);
      const s3 = new s3Mod.S3Client({
        region: this.config.region ?? "us-east-1",
        endpoint: this.config.endpoint
      });
      const bucketName = this.config.bucket;
      this.client = {
        async putObject(key, data, metadata) {
          await s3.send(
            new s3Mod.PutObjectCommand({
              Bucket: bucketName,
              Key: key,
              Body: data,
              Metadata: metadata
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
        }
      };
      return this.client;
    } catch (err) {
      throw new KitBackupError(
        `Failed to load/connect S3 client ("@aws-sdk/client-s3"): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  async put(relKey, data, sha2562) {
    const client = await this.ensureClient();
    await client.putObject(this.fullKey(relKey), data, { sha256: sha2562 });
  }
  async get(relKey) {
    const client = await this.ensureClient();
    return client.getObject(this.fullKey(relKey));
  }
  async verify(relKey, expectedSha256) {
    const data = await this.get(relKey);
    if (!data) return false;
    return sha256Hex2(data) === expectedSha256;
  }
  async delete(relKey) {
    const client = await this.ensureClient();
    await client.deleteObject(this.fullKey(relKey));
  }
};
function createObjectBackupDestination(config) {
  validateObjectBackupConfig(config);
  if (config.provider === "filesystem") {
    return new FilesystemObjectBackupDestination(config.path);
  }
  return new CloudObjectBackupDestination(config);
}

// src/backup/providers.ts
function deriveAutoBackupPath(dbPath) {
  const resolved = import_node_path5.default.resolve(dbPath);
  const base = import_node_path5.default.basename(resolved);
  return import_node_path5.default.join(import_node_path5.default.dirname(resolved), `${base}_backup`);
}
function formatSnapshotDirName(date = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const suffix = import_node_crypto5.default.randomBytes(2).toString("hex");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}_${suffix}`;
}
function checkDiskCapacity(dirPath, minFreeBytes) {
  try {
    const statfs = import_node_fs5.default.statfsSync;
    if (typeof statfs !== "function") return { ok: true };
    import_node_fs5.default.mkdirSync(dirPath, { recursive: true });
    const info = statfs(dirPath);
    const freeBytes = Number(info.bavail) * Number(info.bsize);
    return { ok: freeBytes >= minFreeBytes, freeBytes };
  } catch {
    return { ok: true };
  }
}
var ManagedDatabaseBackupService = class {
  manager;
  dbName;
  config;
  localStagingRoot;
  constructor(manager, dbLocation, config) {
    this.manager = manager;
    this.dbName = import_node_path5.default.basename(import_node_path5.default.resolve(dbLocation)) || "kitdb";
    this.config = config;
    this.localStagingRoot = config.provider === "filesystem" ? import_node_path5.default.resolve(config.path ?? deriveAutoBackupPath(dbLocation)) : import_node_path5.default.join(import_node_path5.default.resolve(dbLocation), ".kitdb_backup_staging");
  }
  getDestinationSummary() {
    switch (this.config.provider) {
      case "filesystem":
        return { provider: "filesystem", target: this.localStagingRoot };
      case "gcs":
      case "s3":
        return {
          provider: this.config.provider,
          target: `${this.config.provider}://${this.config.bucket}/${this.config.prefix ?? this.dbName}`
        };
      case "mongodb":
        return {
          provider: "mongodb",
          target: `${this.config.database ?? "kitdb_backups"}/${this.dbName}`
        };
      case "postgresql":
        return {
          provider: "postgresql",
          target: `${this.config.schema ?? "kitdb_backups"}.${this.dbName}`
        };
    }
  }
  /**
   * Execute one managed, verified backup snapshot to the configured destination.
   * Never overwrites `latest/` until the newly created snapshot passes SHA-256 verification.
   */
  async runManagedBackup(options) {
    const encryption = options?.encryption ?? this.config.encryption;
    const minFree = this.config.minFreeDiskBytes ?? 10 * 1024 * 1024;
    const cap = checkDiskCapacity(this.localStagingRoot, minFree);
    if (!cap.ok) {
      throw new KitBackupError(
        `Insufficient disk space at backup destination (${cap.freeBytes ?? 0} bytes available, requires ${minFree})`,
        "KITDB_BACKUP_DISK_FULL"
      );
    }
    const snapshotsDir = import_node_path5.default.join(this.localStagingRoot, "snapshots");
    import_node_fs5.default.mkdirSync(snapshotsDir, { recursive: true });
    const manifest = await this.manager.createBackup({
      destination: snapshotsDir,
      type: options?.type ?? "full",
      compress: this.config.compress ?? "gzip",
      encryption
    });
    const createdDir = import_node_path5.default.join(snapshotsDir, manifest.backupId);
    const verified = this.manager.verifyBackup(createdDir, { encryption });
    if (!verified.valid) {
      import_node_fs5.default.rmSync(createdDir, { recursive: true, force: true });
      throw new KitBackupError(
        `Snapshot failed verification before promotion: ${verified.error}`,
        "KITDB_BACKUP_INVALID"
      );
    }
    const snapshotName = formatSnapshotDirName(new Date(manifest.createdAt));
    if (this.config.provider === "filesystem") {
      const namedDir = import_node_path5.default.join(snapshotsDir, snapshotName);
      import_node_fs5.default.renameSync(createdDir, namedDir);
      const latestTmp = import_node_path5.default.join(this.localStagingRoot, `latest.${import_node_crypto5.default.randomBytes(3).toString("hex")}.tmp`);
      const latestDir = import_node_path5.default.join(this.localStagingRoot, "latest");
      const latestOld = import_node_path5.default.join(this.localStagingRoot, `latest.old.${import_node_crypto5.default.randomBytes(3).toString("hex")}.tmp`);
      import_node_fs5.default.cpSync(namedDir, latestTmp, { recursive: true });
      if (import_node_fs5.default.existsSync(latestDir)) import_node_fs5.default.renameSync(latestDir, latestOld);
      import_node_fs5.default.renameSync(latestTmp, latestDir);
      if (import_node_fs5.default.existsSync(latestOld)) import_node_fs5.default.rmSync(latestOld, { recursive: true, force: true });
      this.updateRootIndex(snapshotName, manifest, namedDir);
      return { manifest, snapshotDir: namedDir };
    }
    const payloadBuf = import_node_fs5.default.readFileSync(import_node_path5.default.join(createdDir, manifest.payloadFile));
    let remoteKey = "";
    try {
      if (this.config.provider === "gcs" || this.config.provider === "s3") {
        const dest = new CloudObjectBackupDestination({
          provider: this.config.provider,
          bucket: this.config.bucket,
          prefix: this.config.prefix ?? `kitdb-backups/${this.dbName}`,
          region: this.config.region,
          endpoint: this.config.endpoint,
          projectId: this.config.projectId,
          client: this.config.cloudClient
        });
        remoteKey = `snapshots/${snapshotName}/${manifest.payloadFile}`;
        await dest.put(remoteKey, payloadBuf, manifest.sha256);
        const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");
        await dest.put(
          `snapshots/${snapshotName}/manifest.json`,
          manifestBuf,
          import_node_crypto5.default.createHash("sha256").update(manifestBuf).digest("hex")
        );
      } else if (this.config.provider === "mongodb") {
        remoteKey = await this.uploadToMongo(snapshotName, manifest, payloadBuf);
      } else if (this.config.provider === "postgresql") {
        remoteKey = await this.uploadToPostgres(snapshotName, manifest, payloadBuf);
      }
    } finally {
      import_node_fs5.default.rmSync(createdDir, { recursive: true, force: true });
    }
    return { manifest, remoteKey };
  }
  updateRootIndex(snapshotId, manifest, snapshotDir) {
    const rootManifestPath = import_node_path5.default.join(this.localStagingRoot, "manifest.json");
    let index = {
      databaseName: this.dbName,
      provider: this.config.provider,
      latestSnapshotId: null,
      latestPath: null,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      snapshots: []
    };
    if (import_node_fs5.default.existsSync(rootManifestPath)) {
      try {
        index = JSON.parse(
          import_node_fs5.default.readFileSync(rootManifestPath, "utf8")
        );
      } catch {
      }
    }
    index.latestSnapshotId = snapshotId;
    index.latestPath = import_node_path5.default.relative(this.localStagingRoot, snapshotDir);
    index.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    index.snapshots.push({
      snapshotId,
      backupId: manifest.backupId,
      type: manifest.type,
      createdAt: manifest.createdAt,
      sha256: manifest.sha256,
      entryCount: manifest.entryCount,
      verified: true
    });
    const tmp = `${rootManifestPath}.tmp`;
    import_node_fs5.default.writeFileSync(tmp, JSON.stringify(index, null, 2), "utf8");
    import_node_fs5.default.renameSync(tmp, rootManifestPath);
  }
  getLatestLocalSnapshotPath() {
    if (this.config.provider !== "filesystem") return null;
    const latestDir = import_node_path5.default.join(this.localStagingRoot, "latest");
    if (import_node_fs5.default.existsSync(import_node_path5.default.join(latestDir, "manifest.json"))) {
      return latestDir;
    }
    return null;
  }
  async uploadToMongo(snapshotId, manifest, payload) {
    let client = this.config.mongoClient;
    let owns = false;
    if (!client) {
      const modName = "mongodb";
      const mongoMod = await import(modName);
      client = new mongoMod.MongoClient(this.config.uri);
      owns = true;
    }
    await client.connect();
    try {
      const db = client.db(this.config.database ?? "kitdb_backups");
      const col = db.collection(`snapshots_${this.dbName.replace(/\W+/g, "_")}`);
      await col.replaceOne(
        { _id: snapshotId },
        {
          _id: snapshotId,
          databaseName: this.dbName,
          manifest,
          payloadBase64: payload.toString("base64"),
          createdAt: manifest.createdAt
        },
        { upsert: true }
      );
      return `${this.config.database ?? "kitdb_backups"}/${snapshotId}`;
    } finally {
      if (owns) await client.close();
    }
  }
  async uploadToPostgres(snapshotId, manifest, payload) {
    let pool = this.config.pgPool;
    let owns = false;
    if (!pool) {
      const modName = "pg";
      const pgMod = await import(modName);
      pool = new pgMod.Pool({ connectionString: this.config.uri });
      owns = true;
    }
    const client = await pool.connect();
    const schema = (this.config.schema ?? "kitdb_backups").replace(/\W+/g, "_");
    try {
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
      await client.query(
        `CREATE TABLE IF NOT EXISTS "${schema}"."kitdb_snapshots" (
          "snapshot_id" TEXT PRIMARY KEY,
          "database_name" TEXT NOT NULL,
          "manifest" JSONB NOT NULL,
          "payload_base64" TEXT NOT NULL,
          "created_at" TIMESTAMPTZ NOT NULL
        )`
      );
      await client.query(
        `INSERT INTO "${schema}"."kitdb_snapshots" ("snapshot_id", "database_name", "manifest", "payload_base64", "created_at")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("snapshot_id") DO UPDATE SET "manifest" = EXCLUDED."manifest", "payload_base64" = EXCLUDED."payload_base64"`,
        [
          snapshotId,
          this.dbName,
          JSON.stringify(manifest),
          payload.toString("base64"),
          manifest.createdAt
        ]
      );
      await client.query("COMMIT");
      return `${schema}.kitdb_snapshots/${snapshotId}`;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
      }
      throw err;
    } finally {
      client.release?.();
      if (owns) await pool.end();
    }
  }
};

// src/connection.ts
function mergeUriWithAuth(uri, auth) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new KitDBError(
      `Invalid database connection URI`,
      "KITDB_INVALID_URI"
    );
  }
  const uriHadCredentials = Boolean(parsed.username || parsed.password);
  if (!uriHadCredentials && auth?.username) {
    parsed.username = auth.username;
    if (auth.password) parsed.password = auth.password;
  }
  return { uri: parsed.toString(), uriHadCredentials };
}
function validateConnectionConfig(config) {
  if (!config || typeof config !== "object" || !config.database) {
    throw new KitDBError(
      'KitDB.connect() requires a "database" configuration object',
      "KITDB_INVALID_CONFIG"
    );
  }
  const db = config.database;
  const warnings = [];
  if (!db.provider || !["local", "mongodb", "postgresql"].includes(db.provider)) {
    throw new KitDBError(
      `Invalid database.provider "${String(db.provider)}". Must be "local", "mongodb", or "postgresql".`,
      "KITDB_INVALID_PROVIDER"
    );
  }
  let resolvedUri;
  if (db.provider === "local") {
    if (!db.path || typeof db.path !== "string") {
      throw new KitDBError(
        'database.path is required when database.provider is "local"',
        "KITDB_INVALID_CONFIG"
      );
    }
    if (db.uri) {
      warnings.push(
        'database.uri is not applicable when database.provider is "local" and will be ignored.'
      );
    }
    if (db.sync) {
      if ((db.sync.provider === "mongodb" || db.sync.provider === "postgresql") && !db.sync.uri) {
        throw new KitDBError(
          `database.sync.uri is required when sync.provider is "${db.sync.provider}"`,
          "KITDB_INVALID_CONFIG"
        );
      }
      if (db.sync.provider === "filesystem" && !db.sync.path) {
        throw new KitDBError(
          'database.sync.path is required when sync.provider is "filesystem"',
          "KITDB_INVALID_CONFIG"
        );
      }
    }
    if (db.backup) {
      if ((db.backup.provider === "gcs" || db.backup.provider === "s3") && !db.backup.bucket) {
        throw new KitDBError(
          `database.backup.bucket is required when backup.provider is "${db.backup.provider}"`,
          "KITDB_INVALID_CONFIG"
        );
      }
      if ((db.backup.provider === "mongodb" || db.backup.provider === "postgresql") && !db.backup.uri) {
        throw new KitDBError(
          `database.backup.uri is required when backup.provider is "${db.backup.provider}"`,
          "KITDB_INVALID_CONFIG"
        );
      }
    }
  } else {
    if (!db.uri || typeof db.uri !== "string") {
      throw new KitDBError(
        `database.uri is required when database.provider is "${db.provider}"`,
        "KITDB_INVALID_CONFIG"
      );
    }
    if (db.path) {
      warnings.push(
        `database.path is not applicable when database.provider is "${db.provider}" and will be ignored.`
      );
    }
    if (db.sync) {
      warnings.push(
        `database.sync is only applicable for local databases and will be ignored for provider "${db.provider}".`
      );
    }
    if (db.backup) {
      warnings.push(
        `database.backup is only applicable for local databases and will be ignored for provider "${db.provider}".`
      );
    }
    const merged = mergeUriWithAuth(db.uri, db.auth);
    resolvedUri = merged.uri;
    if (merged.uriHadCredentials && db.auth) {
      warnings.push(
        "Credentials were provided in both database.uri and database.auth; URI credentials take precedence."
      );
    }
  }
  if (config.storage) {
    const sp = config.storage.provider ?? "local";
    if (!["local", "gcs", "s3"].includes(sp)) {
      throw new KitDBError(
        `Invalid storage.provider "${sp}". Allowed: "local", "gcs", "s3".`,
        "KITDB_INVALID_CONFIG"
      );
    }
    if (config.storage.backup) {
      validateObjectBackupConfig(config.storage.backup);
    }
  }
  return { valid: true, warnings, resolvedUri };
}

// src/decimal128.ts
var DECIMAL_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
var Decimal128 = class _Decimal128 {
  unscaled;
  scale;
  constructor(value) {
    if (value instanceof _Decimal128) {
      this.unscaled = value.unscaled;
      this.scale = value.scale;
      return;
    }
    const raw = typeof value === "bigint" ? value.toString() : typeof value === "number" ? Number.isFinite(value) ? value.toString() : "" : String(value).trim();
    if (!DECIMAL_RE.test(raw)) {
      throw new Error(`Invalid Decimal128 value: "${String(value)}"`);
    }
    const negative = raw.startsWith("-");
    const unsigned = raw.replace(/^[+-]/, "");
    const [intPartRaw, fracPartRaw = ""] = unsigned.split(".");
    const intPart = intPartRaw || "0";
    const fracPart = fracPartRaw;
    const digits = (intPart + fracPart).replace(/^0+(?=\d)/, "") || "0";
    const bi = BigInt(digits);
    this.unscaled = negative && bi !== 0n ? -bi : bi;
    this.scale = fracPart.length;
  }
  static fromString(str) {
    return new _Decimal128(str);
  }
  static fromNumber(num) {
    return new _Decimal128(num);
  }
  static isValid(val) {
    if (val instanceof _Decimal128) return true;
    if (typeof val === "number") return Number.isFinite(val);
    if (typeof val === "bigint") return true;
    if (typeof val === "string") return DECIMAL_RE.test(val.trim());
    return false;
  }
  static align(a, b) {
    const scale = Math.max(a.scale, b.scale);
    const aMul = 10n ** BigInt(scale - a.scale);
    const bMul = 10n ** BigInt(scale - b.scale);
    return { aVal: a.unscaled * aMul, bVal: b.unscaled * bMul, scale };
  }
  static fromUnscaled(unscaled, scale) {
    const neg = unscaled < 0n;
    const abs = neg ? -unscaled : unscaled;
    let s = abs.toString();
    if (scale === 0) {
      return new _Decimal128((neg && abs !== 0n ? "-" : "") + s);
    }
    if (s.length <= scale) {
      s = "0".repeat(scale - s.length + 1) + s;
    }
    const intPart = s.slice(0, s.length - scale);
    const fracPart = s.slice(s.length - scale);
    return new _Decimal128(`${neg && abs !== 0n ? "-" : ""}${intPart}.${fracPart}`);
  }
  add(other) {
    const b = other instanceof _Decimal128 ? other : new _Decimal128(other);
    const { aVal, bVal, scale } = _Decimal128.align(this, b);
    return _Decimal128.fromUnscaled(aVal + bVal, scale);
  }
  sub(other) {
    const b = other instanceof _Decimal128 ? other : new _Decimal128(other);
    const { aVal, bVal, scale } = _Decimal128.align(this, b);
    return _Decimal128.fromUnscaled(aVal - bVal, scale);
  }
  mul(other) {
    const b = other instanceof _Decimal128 ? other : new _Decimal128(other);
    return _Decimal128.fromUnscaled(
      this.unscaled * b.unscaled,
      this.scale + b.scale
    );
  }
  div(other, precision = 6) {
    const b = other instanceof _Decimal128 ? other : new _Decimal128(other);
    if (b.unscaled === 0n) {
      throw new Error("Decimal128 division by zero");
    }
    const factor = 10n ** BigInt(precision + b.scale);
    const scaled = this.unscaled * factor / b.unscaled;
    return _Decimal128.fromUnscaled(scaled, this.scale + precision);
  }
  cmp(other) {
    const b = other instanceof _Decimal128 ? other : new _Decimal128(other);
    const { aVal, bVal } = _Decimal128.align(this, b);
    if (aVal < bVal) return -1;
    if (aVal > bVal) return 1;
    return 0;
  }
  equals(other) {
    if (!_Decimal128.isValid(other)) return false;
    return this.cmp(other) === 0;
  }
  toFixed(dp) {
    const neg = this.unscaled < 0n;
    const abs = neg ? -this.unscaled : this.unscaled;
    let rounded;
    if (dp >= this.scale) {
      rounded = abs * 10n ** BigInt(dp - this.scale);
    } else {
      const diff = this.scale - dp;
      const div = 10n ** BigInt(diff);
      const half = div / 2n;
      rounded = (abs + half) / div;
    }
    let s = rounded.toString();
    if (dp === 0) return (neg && rounded !== 0n ? "-" : "") + s;
    if (s.length <= dp) s = "0".repeat(dp - s.length + 1) + s;
    return `${neg && rounded !== 0n ? "-" : ""}${s.slice(0, s.length - dp)}.${s.slice(s.length - dp)}`;
  }
  toString() {
    const neg = this.unscaled < 0n;
    const abs = neg ? -this.unscaled : this.unscaled;
    let s = abs.toString();
    if (this.scale === 0) {
      return (neg && abs !== 0n ? "-" : "") + s;
    }
    if (s.length <= this.scale) {
      s = "0".repeat(this.scale - s.length + 1) + s;
    }
    return `${neg && abs !== 0n ? "-" : ""}${s.slice(0, s.length - this.scale)}.${s.slice(s.length - this.scale)}`;
  }
  toNumber() {
    return Number(this.toString());
  }
  toJSON() {
    return this.toString();
  }
  valueOf() {
    return this.toNumber();
  }
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `Decimal128("${this.toString()}")`;
  }
};

// src/object-id.ts
var import_node_crypto6 = __toESM(require("crypto"));
var HEX_24_RE = /^[0-9a-fA-F]{24}$/;
var PROCESS_RANDOM = import_node_crypto6.default.randomBytes(5);
var counter = import_node_crypto6.default.randomBytes(3).readUIntBE(0, 3);
var ObjectId = class _ObjectId {
  hex;
  constructor(id) {
    if (id === void 0 || id === null) {
      this.hex = _ObjectId.generateHex();
    } else if (id instanceof _ObjectId) {
      this.hex = id.hex;
    } else if (typeof id === "string") {
      if (!HEX_24_RE.test(id)) {
        throw new Error(`Invalid ObjectId string: "${id}"`);
      }
      this.hex = id.toLowerCase();
    } else if (id instanceof Uint8Array || Buffer.isBuffer(id)) {
      if (id.length !== 12) {
        throw new Error(`ObjectId buffer must be 12 bytes, got ${id.length}`);
      }
      this.hex = Buffer.from(id).toString("hex").toLowerCase();
    } else {
      throw new Error(`Unsupported ObjectId input: ${String(id)}`);
    }
  }
  static generateHex() {
    const buf = Buffer.allocUnsafe(12);
    const seconds = Math.floor(Date.now() / 1e3) >>> 0;
    buf.writeUInt32BE(seconds, 0);
    PROCESS_RANDOM.copy(buf, 4);
    counter = counter + 1 & 16777215;
    buf.writeUIntBE(counter, 9, 3);
    return buf.toString("hex");
  }
  static isValid(value) {
    if (value instanceof _ObjectId) return true;
    if (typeof value === "string") return HEX_24_RE.test(value);
    if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
      return value.length === 12;
    }
    return false;
  }
  static createFromTime(timeSeconds) {
    const buf = Buffer.alloc(12, 0);
    buf.writeUInt32BE(timeSeconds >>> 0, 0);
    return new _ObjectId(buf);
  }
  toHexString() {
    return this.hex;
  }
  toString() {
    return this.hex;
  }
  toJSON() {
    return this.hex;
  }
  valueOf() {
    return this.hex;
  }
  getTimestamp() {
    const seconds = parseInt(this.hex.slice(0, 8), 16);
    return new Date(seconds * 1e3);
  }
  equals(other) {
    if (other instanceof _ObjectId) return this.hex === other.hex;
    if (typeof other === "string") return this.hex === other.toLowerCase();
    return false;
  }
  [/* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")]() {
    return `new ObjectId("${this.hex}")`;
  }
};

// src/query/matcher.ts
function getByPath(obj, dotPath) {
  if (obj === null || obj === void 0 || typeof obj !== "object") {
    return void 0;
  }
  const parts = dotPath.split(".");
  let current = obj;
  for (let i = 0; i < parts.length; i++) {
    if (current === null || current === void 0) return void 0;
    const key = parts[i];
    if (Array.isArray(current)) {
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0 && idx < current.length) {
        current = current[idx];
      } else {
        const rest = parts.slice(i).join(".");
        return current.map((item) => getByPath(item, rest)).filter((v) => v !== void 0);
      }
    } else if (typeof current === "object") {
      current = current[key];
    } else {
      return void 0;
    }
  }
  return current;
}
function setByPath(obj, dotPath, value) {
  const parts = dotPath.split(".");
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = current[key];
    if (next === null || next === void 0 || typeof next !== "object") {
      current[key] = {};
    }
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
}
function deleteByPath(obj, dotPath) {
  const parts = dotPath.split(".");
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (current === null || current === void 0 || typeof current !== "object") {
      return;
    }
    current = current[parts[i]];
  }
  if (current !== null && current !== void 0 && typeof current === "object") {
    delete current[parts[parts.length - 1]];
  }
}
function normalizeComparable(val) {
  if (val instanceof ObjectId) return val.toHexString();
  if (val instanceof Date) return val.getTime();
  return val;
}
function valuesEqual(a, b) {
  if (a instanceof Decimal128 || b instanceof Decimal128) {
    if (Decimal128.isValid(a) && Decimal128.isValid(b)) {
      return new Decimal128(a).equals(b);
    }
    return false;
  }
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === nb) return true;
  if (na === null || nb === null || na === void 0 || nb === void 0) {
    return na === nb;
  }
  if (Buffer.isBuffer(na) && Buffer.isBuffer(nb)) {
    return na.equals(nb);
  }
  if (Array.isArray(na) && Array.isArray(nb)) {
    if (na.length !== nb.length) return false;
    return na.every((v, i) => valuesEqual(v, nb[i]));
  }
  if (typeof na === "object" && typeof nb === "object") {
    const ka = Object.keys(na);
    const kb = Object.keys(nb);
    if (ka.length !== kb.length) return false;
    return ka.every(
      (k) => valuesEqual(
        na[k],
        nb[k]
      )
    );
  }
  return false;
}
function compareValues(a, b) {
  if (a instanceof Decimal128 || b instanceof Decimal128) {
    if (Decimal128.isValid(a) && Decimal128.isValid(b)) {
      return new Decimal128(a).cmp(
        b
      );
    }
  }
  if (typeof a === "bigint" && typeof b === "bigint") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === nb) return 0;
  if (na === void 0 || na === null) return -1;
  if (nb === void 0 || nb === null) return 1;
  if (typeof na === "number" && typeof nb === "number") return na - nb;
  if (typeof na === "string" && typeof nb === "string") {
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  if (typeof na === "boolean" && typeof nb === "boolean") {
    return Number(na) - Number(nb);
  }
  const sa = String(na);
  const sb = String(nb);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
function isOperatorObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val) || val instanceof Date || val instanceof RegExp || val instanceof ObjectId || val instanceof Decimal128 || Buffer.isBuffer(val)) {
    return false;
  }
  const keys = Object.keys(val);
  return keys.length > 0 && keys.every((k) => k.startsWith("$"));
}
function matchRegex(val, pattern, flags) {
  const re = pattern instanceof RegExp ? flags ? new RegExp(pattern.source, flags) : pattern : new RegExp(pattern, flags);
  if (typeof val === "string") return re.test(val);
  if (Array.isArray(val)) return val.some((item) => typeof item === "string" && re.test(item));
  return false;
}
function matchCondition(fieldVal, cond) {
  if (cond instanceof RegExp) {
    return matchRegex(fieldVal, cond);
  }
  if (isOperatorObject(cond)) {
    for (const [op, operand] of Object.entries(cond)) {
      if (op === "$options") continue;
      switch (op) {
        case "$eq":
          if (Array.isArray(fieldVal)) {
            if (!valuesEqual(fieldVal, operand) && !fieldVal.some((v) => valuesEqual(v, operand))) {
              return false;
            }
          } else if (!valuesEqual(fieldVal, operand)) {
            return false;
          }
          break;
        case "$ne":
          if (Array.isArray(fieldVal)) {
            if (valuesEqual(fieldVal, operand) || fieldVal.some((v) => valuesEqual(v, operand))) {
              return false;
            }
          } else if (valuesEqual(fieldVal, operand)) {
            return false;
          }
          break;
        case "$gt":
          if (fieldVal === void 0 || fieldVal === null || compareValues(fieldVal, operand) <= 0) {
            return false;
          }
          break;
        case "$gte":
          if (fieldVal === void 0 || fieldVal === null || compareValues(fieldVal, operand) < 0) {
            return false;
          }
          break;
        case "$lt":
          if (fieldVal === void 0 || fieldVal === null || compareValues(fieldVal, operand) >= 0) {
            return false;
          }
          break;
        case "$lte":
          if (fieldVal === void 0 || fieldVal === null || compareValues(fieldVal, operand) > 0) {
            return false;
          }
          break;
        case "$in": {
          if (!Array.isArray(operand)) return false;
          const matchIn = Array.isArray(fieldVal) ? fieldVal.some((el) => operand.some((o) => valuesEqual(el, o))) : operand.some((o) => valuesEqual(fieldVal, o));
          if (!matchIn) return false;
          break;
        }
        case "$nin": {
          if (!Array.isArray(operand)) return false;
          const matchIn = Array.isArray(fieldVal) ? fieldVal.some((el) => operand.some((o) => valuesEqual(el, o))) : operand.some((o) => valuesEqual(fieldVal, o));
          if (matchIn) return false;
          break;
        }
        case "$exists": {
          const exists = fieldVal !== void 0;
          if (Boolean(operand) !== exists) return false;
          break;
        }
        case "$regex": {
          const flags = typeof cond.$options === "string" ? cond.$options : void 0;
          if (!matchRegex(fieldVal, operand, flags)) {
            return false;
          }
          break;
        }
        case "$not":
          if (matchCondition(fieldVal, operand)) return false;
          break;
        case "$all":
          if (!Array.isArray(fieldVal) || !Array.isArray(operand)) return false;
          if (!operand.every((req) => fieldVal.some((el) => valuesEqual(el, req)))) {
            return false;
          }
          break;
        case "$size":
          if (!Array.isArray(fieldVal) || fieldVal.length !== operand) return false;
          break;
        case "$elemMatch":
          if (!Array.isArray(fieldVal) || typeof operand !== "object" || operand === null) {
            return false;
          }
          if (!fieldVal.some(
            (el) => typeof el === "object" && el !== null ? matchesFilter(el, operand) : matchCondition(el, operand)
          )) {
            return false;
          }
          break;
        case "$type": {
          const actual = fieldVal === null ? "null" : Array.isArray(fieldVal) ? "array" : fieldVal instanceof Date ? "date" : typeof fieldVal;
          if (actual !== operand) return false;
          break;
        }
        default:
          return false;
      }
    }
    return true;
  }
  if (Array.isArray(fieldVal) && !Array.isArray(cond)) {
    return fieldVal.some((el) => valuesEqual(el, cond));
  }
  return valuesEqual(fieldVal, cond);
}
function matchesFilter(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, value] of Object.entries(filter)) {
    if (key === "$and") {
      if (!Array.isArray(value)) return false;
      if (!value.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === "$or") {
      if (!Array.isArray(value)) return false;
      if (!value.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === "$nor") {
      if (!Array.isArray(value)) return false;
      if (value.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const fieldVal = getByPath(doc, key);
    if (!matchCondition(fieldVal, value)) {
      return false;
    }
  }
  return true;
}
function parseSortSpec(sort) {
  if (!sort) return [];
  if (typeof sort === "string") {
    return sort.trim().split(/\s+/).filter(Boolean).map((token) => {
      if (token.startsWith("-")) return [token.slice(1), -1];
      if (token.startsWith("+")) return [token.slice(1), 1];
      return [token, 1];
    });
  }
  return Object.entries(sort).map(([k, dir]) => {
    const num = dir === -1 || dir === "desc" || dir === "descending" ? -1 : 1;
    return [k, num];
  });
}
function sortDocuments(docs, sort) {
  const specs = parseSortSpec(sort);
  if (specs.length === 0) return docs;
  return [...docs].sort((a, b) => {
    for (const [path11, dir] of specs) {
      const cmp = compareValues(getByPath(a, path11), getByPath(b, path11));
      if (cmp !== 0) return cmp * dir;
    }
    return 0;
  });
}
function applyProjection(doc, projection, hiddenPaths = []) {
  const includeFields = /* @__PURE__ */ new Set();
  const excludeFields = /* @__PURE__ */ new Set();
  const forceIncludeHidden = /* @__PURE__ */ new Set();
  if (typeof projection === "string") {
    const tokens = projection.trim().split(/\s+/).filter(Boolean);
    for (const t of tokens) {
      if (t.startsWith("+")) {
        const f = t.slice(1);
        forceIncludeHidden.add(f);
      } else if (t.startsWith("-")) {
        excludeFields.add(t.slice(1));
      } else {
        includeFields.add(t);
      }
    }
  } else if (projection && typeof projection === "object") {
    for (const [k, v] of Object.entries(projection)) {
      if (v === 1 || v === true) {
        includeFields.add(k);
        forceIncludeHidden.add(k);
      } else if (v === 0 || v === false) {
        excludeFields.add(k);
      }
    }
  }
  if (includeFields.size > 0) {
    const out2 = {};
    if (!excludeFields.has("_id") && "_id" in doc) {
      out2._id = doc._id;
    }
    for (const field of includeFields) {
      const val = getByPath(doc, field);
      if (val !== void 0) {
        setByPath(out2, field, val);
      }
    }
    return out2;
  }
  const out = structuredCloneDoc(doc);
  for (const hp of hiddenPaths) {
    if (!forceIncludeHidden.has(hp)) {
      deleteByPath(out, hp);
    }
  }
  for (const ef of excludeFields) {
    deleteByPath(out, ef);
  }
  return out;
}
function structuredCloneDoc(val) {
  if (val === null || val === void 0 || typeof val !== "object") return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof ObjectId) return new ObjectId(val);
  if (val instanceof Decimal128) return new Decimal128(val);
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (Array.isArray(val)) {
    return val.map((item) => structuredCloneDoc(item));
  }
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = structuredCloneDoc(v);
  }
  return out;
}

// src/document.ts
var INTERNAL_KEYS = /* @__PURE__ */ new Set([
  "$__adapter",
  "$__schema",
  "$__data",
  "$__original",
  "$__modified",
  "$__isNew",
  "$locals"
]);
var KitDocument = class {
  $__adapter;
  $__schema;
  $__data;
  $__original;
  $__modified;
  $__isNew;
  $locals = {};
  constructor(adapter, data = {}, isNew = true) {
    this.$__adapter = adapter;
    this.$__schema = adapter.schema;
    this.$__isNew = isNew;
    this.$__modified = /* @__PURE__ */ new Set();
    this.$__data = structuredCloneDoc(data);
    const meta = this.$__schema.getMetadata();
    if (meta.hasId && (this.$__data._id === void 0 || this.$__data._id === null)) {
      this.$__data._id = new ObjectId().toHexString();
    } else if (this.$__data._id instanceof ObjectId) {
      this.$__data._id = this.$__data._id.toHexString();
    }
    this.$__original = isNew ? null : structuredCloneDoc(this.$__data);
    if (isNew) {
      for (const k of Object.keys(this.$__data)) {
        this.$__modified.add(k);
      }
    }
    for (const [methodName, fn] of Object.entries(this.$__schema.methods)) {
      Object.defineProperty(this, methodName, {
        value: fn,
        writable: true,
        enumerable: false,
        configurable: true
      });
    }
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === "symbol") {
          if (prop === /* @__PURE__ */ Symbol.for("nodejs.util.inspect.custom")) {
            return () => target.toObject({ virtuals: false });
          }
          return Reflect.get(target, prop, receiver);
        }
        if (INTERNAL_KEYS.has(prop) || prop in target) {
          const val = Reflect.get(target, prop, receiver);
          if (typeof val === "function") {
            return val.bind(receiver);
          }
          return val;
        }
        if (prop === "id" && target.$__schema.options.id !== false) {
          return target.$__data._id !== void 0 ? String(target.$__data._id) : void 0;
        }
        const virt = target.$__schema.virtuals[prop];
        if (virt && virt.getters.length > 0) {
          return virt.applyGetters(receiver);
        }
        const aliasTarget = target.$__schema.getMetadata().aliases[prop];
        if (aliasTarget) {
          return getByPath(target.$__data, aliasTarget);
        }
        return target.$__data[prop];
      },
      set(target, prop, value, receiver) {
        if (typeof prop === "symbol" || INTERNAL_KEYS.has(prop)) {
          return Reflect.set(target, prop, value, receiver);
        }
        if (prop === "isNew") {
          target.$__isNew = Boolean(value);
          return true;
        }
        const virt = target.$__schema.virtuals[prop];
        if (virt && virt.setters.length > 0) {
          virt.applySetters(receiver, value);
          return true;
        }
        const aliasTarget = target.$__schema.getMetadata().aliases[prop];
        const actualPath = aliasTarget ?? prop;
        const prev = getByPath(target.$__data, actualPath);
        if (!valuesEqual(prev, value)) {
          target.$__modified.add(actualPath);
        }
        if (aliasTarget) {
          setByPath(target.$__data, aliasTarget, value);
        } else {
          target.$__data[prop] = value;
        }
        return true;
      },
      has(target, prop) {
        if (typeof prop === "string") {
          if (prop in target.$__data) return true;
          if (prop in target.$__schema.virtuals) return true;
          if (prop === "id" && target.$__schema.options.id !== false) return true;
        }
        return Reflect.has(target, prop);
      },
      ownKeys(target) {
        return Array.from(new Set(Object.keys(target.$__data)));
      },
      getOwnPropertyDescriptor(target, prop) {
        if (typeof prop === "string" && prop in target.$__data) {
          return {
            enumerable: true,
            configurable: true,
            writable: true,
            value: target.$__data[prop]
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      }
    });
  }
  get isNew() {
    return this.$__isNew;
  }
  set isNew(val) {
    this.$__isNew = val;
  }
  get(path11) {
    const virt = this.$__schema.virtuals[path11];
    if (virt && virt.getters.length > 0) {
      return virt.applyGetters(this);
    }
    return getByPath(this.$__data, path11);
  }
  set(path11, value) {
    const prev = getByPath(this.$__data, path11);
    if (!valuesEqual(prev, value)) {
      this.$__modified.add(path11);
    }
    setByPath(this.$__data, path11, value);
    return this;
  }
  markModified(path11) {
    this.$__modified.add(path11);
  }
  isModified(path11) {
    if (!path11) return this.$__modified.size > 0;
    if (this.$__modified.has(path11)) return true;
    for (const m of this.$__modified) {
      if (m.startsWith(`${path11}.`) || path11.startsWith(`${m}.`)) return true;
    }
    return false;
  }
  modifiedPaths() {
    return Array.from(this.$__modified);
  }
  /**
   * Synchronously validate this document against the compiled Zod schema.
   */
  validateSync() {
    const parsed = this.$__schema.validateSync(
      this.$__data,
      this.$__adapter.modelName
    );
    this.$__data = parsed;
  }
  /**
   * Run pre/post validate hooks + Zod schema validation.
   */
  async validate() {
    await this.$__schema.runPreHooks("validate", this);
    const parsed = await this.$__schema.validate(
      this.$__data,
      this.$__adapter.modelName
    );
    this.$__data = parsed;
    await this.$__schema.runPostHooks("validate", this, this);
  }
  /**
   * Persist this document to KitDB (validates via Zod, runs hooks, enforces unique indexes).
   */
  async save(options) {
    await this.$__adapter.saveDocument(this, options);
    return this;
  }
  /**
   * Remove this document from KitDB (runs pre/post deleteOne hooks, cleans up indexes).
   */
  async deleteOne(options) {
    return this.$__adapter.deleteDocument(this, options);
  }
  /**
   * Populate referenced Model documents in-place.
   */
  async populate(pathOrOption, select) {
    const opts = typeof pathOrOption === "string" ? pathOrOption.trim().split(/\s+/).filter(Boolean).map((p) => ({ path: p, select })) : [pathOrOption];
    this.$__data = await this.$__adapter.populateDocument(this.$__data, opts);
    return this;
  }
  toObject(options) {
    const useVirtuals = options?.virtuals ?? this.$__schema.options.toObject?.virtuals ?? false;
    const obj = structuredCloneDoc(this.$__data);
    if (useVirtuals) {
      if (this.$__schema.options.id !== false && obj._id !== void 0) {
        obj.id = String(obj._id);
      }
      for (const [name, virt] of Object.entries(this.$__schema.virtuals)) {
        if (virt.getters.length > 0) {
          obj[name] = virt.applyGetters(this);
        }
      }
    }
    return obj;
  }
  toJSON(options) {
    const useVirtuals = options?.virtuals ?? this.$__schema.options.toJSON?.virtuals ?? false;
    return this.toObject({ virtuals: useVirtuals });
  }
};

// src/kitdb.ts
var import_node_path10 = __toESM(require("path"));

// src/migrations/migration-manager.ts
var SCHEMA_META_PREFIX = "meta:schema:";
var MigrationManager = class {
  getEngine;
  getModel;
  txManager;
  migrations = [];
  constructor(getEngine, getModel, txManager) {
    this.getEngine = getEngine;
    this.getModel = getModel;
    this.txManager = txManager;
  }
  register(migration) {
    this.migrations.push(migration);
    return this;
  }
  getStoredVersion(modelName) {
    const model2 = this.getModel(modelName);
    const col = model2 ? model2.collectionName : modelName.toLowerCase();
    const raw = this.getEngine().get(`${SCHEMA_META_PREFIX}${col}`);
    if (!raw) return 1;
    try {
      const parsed = JSON.parse(raw);
      return parsed.version ?? 1;
    } catch {
      return 1;
    }
  }
  setStoredVersion(modelName, version) {
    const model2 = this.getModel(modelName);
    const col = model2 ? model2.collectionName : modelName.toLowerCase();
    this.getEngine().put(
      `${SCHEMA_META_PREFIX}${col}`,
      JSON.stringify({ model: modelName, version, updatedAt: (/* @__PURE__ */ new Date()).toISOString() }),
      true
    );
  }
  /**
   * Run all registered forward migrations for a model up to targetVersion (defaults to schema.options.schemaVersion).
   */
  async migrate(modelName, targetVersion) {
    const model2 = this.getModel(modelName);
    if (!model2) {
      throw new KitDBError(`Model "${modelName}" is not registered`, "KITDB_MISSING_MODEL");
    }
    const startVersion = this.getStoredVersion(modelName);
    const desiredVersion = targetVersion ?? model2.schema.options.schemaVersion ?? startVersion;
    if (desiredVersion <= startVersion) {
      return {
        model: modelName,
        fromVersion: startVersion,
        toVersion: startVersion,
        migratedDocuments: 0,
        appliedSteps: 0
      };
    }
    const chain = [];
    let cursor = startVersion;
    while (cursor < desiredVersion) {
      const step = this.migrations.find(
        (m) => m.model === modelName && m.fromVersion === cursor && m.toVersion > cursor
      );
      if (!step) {
        throw new KitDBError(
          `No migration path found for model "${modelName}" from version ${cursor} to ${desiredVersion}`,
          "KITDB_MIGRATION_MISSING"
        );
      }
      chain.push(step);
      cursor = step.toVersion;
    }
    let migratedCount = 0;
    await this.txManager.withTransaction(async (session) => {
      const docs = await model2.find({}, void 0, { lean: true, session }).exec();
      for (const rawDoc of docs) {
        let transformed = { ...rawDoc };
        for (const step of chain) {
          transformed = await step.up(transformed);
        }
        await model2.replaceOne(
          { _id: transformed._id },
          transformed,
          { session }
        );
        migratedCount++;
      }
    });
    this.setStoredVersion(modelName, cursor);
    await model2.rebuildIndexes();
    return {
      model: modelName,
      fromVersion: startVersion,
      toVersion: cursor,
      migratedDocuments: migratedCount,
      appliedSteps: chain.length
    };
  }
  /**
   * Rollback a model's schema version using registered `down` migrations.
   */
  async rollback(modelName, targetVersion) {
    const model2 = this.getModel(modelName);
    if (!model2) {
      throw new KitDBError(`Model "${modelName}" is not registered`, "KITDB_MISSING_MODEL");
    }
    const startVersion = this.getStoredVersion(modelName);
    if (targetVersion >= startVersion) {
      return {
        model: modelName,
        fromVersion: startVersion,
        toVersion: startVersion,
        migratedDocuments: 0,
        appliedSteps: 0
      };
    }
    const chain = [];
    let cursor = startVersion;
    while (cursor > targetVersion) {
      const step = this.migrations.find(
        (m) => m.model === modelName && m.toVersion === cursor && m.fromVersion < cursor
      );
      if (!step || !step.down) {
        throw new KitDBError(
          `No rollback (down) migration found for model "${modelName}" from version ${cursor}`,
          "KITDB_MIGRATION_MISSING"
        );
      }
      chain.push(step);
      cursor = step.fromVersion;
    }
    let migratedCount = 0;
    await this.txManager.withTransaction(async (session) => {
      const docs = await model2.find({}, void 0, { lean: true, session }).exec();
      for (const rawDoc of docs) {
        let transformed = { ...rawDoc };
        for (const step of chain) {
          transformed = await step.down(transformed);
        }
        await model2.replaceOne(
          { _id: transformed._id },
          transformed,
          { session, runValidators: false }
        );
        migratedCount++;
      }
    });
    this.setStoredVersion(modelName, cursor);
    await model2.rebuildIndexes();
    return {
      model: modelName,
      fromVersion: startVersion,
      toVersion: cursor,
      migratedDocuments: migratedCount,
      appliedSteps: chain.length
    };
  }
};

// src/query/query.ts
var KitQuery = class {
  state;
  executor;
  activePath;
  constructor(filter, executor, initial) {
    this.state = {
      filter: { ...filter },
      sort: initial?.sort,
      limit: initial?.limit,
      skip: initial?.skip,
      projection: initial?.projection,
      lean: initial?.lean ?? false,
      populates: initial?.populates ? [...initial.populates] : [],
      session: initial?.session,
      afterId: initial?.afterId,
      beforeId: initial?.beforeId
    };
    this.executor = executor;
  }
  where(path11, val) {
    this.activePath = path11;
    if (val !== void 0) {
      this.state.filter[path11] = val;
    }
    return this;
  }
  addPathOp(op, val) {
    if (!this.activePath) {
      throw new Error(`Call .where('field') before .${op}()`);
    }
    const existing = this.state.filter[this.activePath];
    if (existing !== null && typeof existing === "object" && !Array.isArray(existing) && !(existing instanceof Date) && !(existing instanceof RegExp)) {
      existing[op] = val;
    } else {
      this.state.filter[this.activePath] = { [op]: val };
    }
    return this;
  }
  equals(val) {
    if (!this.activePath) {
      throw new Error("Call .where('field') before .equals()");
    }
    this.state.filter[this.activePath] = val;
    return this;
  }
  ne(val) {
    return this.addPathOp("$ne", val);
  }
  gt(val) {
    return this.addPathOp("$gt", val);
  }
  gte(val) {
    return this.addPathOp("$gte", val);
  }
  lt(val) {
    return this.addPathOp("$lt", val);
  }
  lte(val) {
    return this.addPathOp("$lte", val);
  }
  in(vals) {
    return this.addPathOp("$in", vals);
  }
  nin(vals) {
    return this.addPathOp("$nin", vals);
  }
  regex(pattern) {
    return this.addPathOp("$regex", pattern);
  }
  exists(flag = true) {
    return this.addPathOp("$exists", flag);
  }
  sort(spec) {
    this.state.sort = spec;
    return this;
  }
  limit(n) {
    this.state.limit = n;
    return this;
  }
  skip(n) {
    this.state.skip = n;
    return this;
  }
  select(projection) {
    this.state.projection = projection;
    return this;
  }
  lean(flag = true) {
    this.state.lean = flag;
    return this;
  }
  populate(pathOrOption, select) {
    if (typeof pathOrOption === "string") {
      const paths = pathOrOption.trim().split(/\s+/).filter(Boolean);
      for (const p of paths) {
        this.state.populates.push({ path: p, select });
      }
    } else {
      this.state.populates.push(pathOrOption);
    }
    return this;
  }
  session(sess) {
    this.state.session = sess;
    return this;
  }
  /** Keyset pagination: return documents whose `_id` is strictly greater than `id`. */
  after(id) {
    this.state.afterId = id;
    return this;
  }
  /** Keyset pagination: return documents whose `_id` is strictly less than `id`. */
  before(id) {
    this.state.beforeId = id;
    return this;
  }
  /**
   * Async cursor iterator over query results in configurable batches.
   * Usage: `for await (const doc of User.find().cursor(50)) { ... }`
   */
  async *cursor(batchSize = 100) {
    const res = await this.exec();
    const list = Array.isArray(res) ? res : res !== null && res !== void 0 ? [res] : [];
    const step = Math.max(1, batchSize);
    for (let i = 0; i < list.length; i += step) {
      const chunk = list.slice(i, i + step);
      for (const item of chunk) {
        yield item;
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  getFilter() {
    return this.state.filter;
  }
  async exec() {
    return this.executor(this.state);
  }
  then(onfulfilled, onrejected) {
    return this.exec().then(onfulfilled, onrejected);
  }
  catch(onrejected) {
    return this.exec().catch(onrejected);
  }
  finally(onfinally) {
    return this.exec().finally(onfinally);
  }
};

// src/query/updater.ts
function applyUpdate(doc, update, options = {}) {
  const next = structuredCloneDoc(doc);
  const immutable = new Set(options.immutablePaths ?? []);
  const entries = Object.entries(update);
  const hasOperators = entries.some(([k]) => k.startsWith("$"));
  if (!hasOperators) {
    for (const [k, v] of entries) {
      if (k === "_id" || !options.isInsert && immutable.has(k)) continue;
      setByPath(next, k, structuredCloneDoc(v));
    }
    return next;
  }
  for (const [op, payload] of entries) {
    if (!op.startsWith("$")) {
      if (op === "_id" || !options.isInsert && immutable.has(op)) continue;
      setByPath(next, op, structuredCloneDoc(payload));
      continue;
    }
    if (payload === null || typeof payload !== "object") continue;
    const fields = payload;
    switch (op) {
      case "$set":
        for (const [k, v] of Object.entries(fields)) {
          if (k === "_id" || !options.isInsert && immutable.has(k)) continue;
          setByPath(next, k, structuredCloneDoc(v));
        }
        break;
      case "$setOnInsert":
        if (options.isInsert) {
          for (const [k, v] of Object.entries(fields)) {
            setByPath(next, k, structuredCloneDoc(v));
          }
        }
        break;
      case "$unset":
        for (const k of Object.keys(fields)) {
          if (k === "_id" || !options.isInsert && immutable.has(k)) continue;
          deleteByPath(next, k);
        }
        break;
      case "$inc":
        for (const [k, delta] of Object.entries(fields)) {
          if (typeof delta !== "number") continue;
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          const base = typeof curr === "number" ? curr : 0;
          setByPath(next, k, base + delta);
        }
        break;
      case "$mul":
        for (const [k, factor] of Object.entries(fields)) {
          if (typeof factor !== "number") continue;
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          const base = typeof curr === "number" ? curr : 0;
          setByPath(next, k, base * factor);
        }
        break;
      case "$min":
        for (const [k, val] of Object.entries(fields)) {
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          if (curr === void 0 || compareValues(val, curr) < 0) {
            setByPath(next, k, structuredCloneDoc(val));
          }
        }
        break;
      case "$max":
        for (const [k, val] of Object.entries(fields)) {
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          if (curr === void 0 || compareValues(val, curr) > 0) {
            setByPath(next, k, structuredCloneDoc(val));
          }
        }
        break;
      case "$rename":
        for (const [oldPath, newPath] of Object.entries(fields)) {
          if (typeof newPath !== "string") continue;
          const val = getByPath(next, oldPath);
          if (val !== void 0) {
            deleteByPath(next, oldPath);
            setByPath(next, newPath, val);
          }
        }
        break;
      case "$push":
        for (const [k, spec] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          const arr = Array.isArray(curr) ? [...curr] : [];
          if (spec !== null && typeof spec === "object" && "$each" in spec && Array.isArray(spec.$each)) {
            arr.push(
              ...spec.$each.map(
                (x) => structuredCloneDoc(x)
              )
            );
          } else {
            arr.push(structuredCloneDoc(spec));
          }
          setByPath(next, k, arr);
        }
        break;
      case "$addToSet":
        for (const [k, spec] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          const arr = Array.isArray(curr) ? [...curr] : [];
          const items = spec !== null && typeof spec === "object" && "$each" in spec && Array.isArray(spec.$each) ? spec.$each : [spec];
          for (const item of items) {
            if (!arr.some((el) => valuesEqual(el, item))) {
              arr.push(structuredCloneDoc(item));
            }
          }
          setByPath(next, k, arr);
        }
        break;
      case "$pull":
        for (const [k, target] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          if (!Array.isArray(curr)) continue;
          const filtered = curr.filter((el) => !valuesEqual(el, target));
          setByPath(next, k, filtered);
        }
        break;
      case "$pop":
        for (const [k, dir] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          if (!Array.isArray(curr)) continue;
          const arr = [...curr];
          if (dir === -1) arr.shift();
          else arr.pop();
          setByPath(next, k, arr);
        }
        break;
    }
  }
  return next;
}

// src/model.ts
function pluralizeCollection(modelName) {
  const lower = modelName.toLowerCase();
  if (lower.endsWith("s")) return lower;
  if (lower.endsWith("y") && !/[aeiou]y$/.test(lower)) {
    return lower.slice(0, -1) + "ies";
  }
  return lower + "s";
}
function encodeIndexValue(val) {
  if (val instanceof Date) return `D:${val.toISOString()}`;
  if (val instanceof ObjectId) return `O:${val.toHexString()}`;
  if (val instanceof Decimal128) return `M:${val.toString()}`;
  if (typeof val === "bigint") return `I:${val.toString()}`;
  if (typeof val === "string") return `S:${val}`;
  if (typeof val === "number") return `N:${val}`;
  if (typeof val === "boolean") return `B:${val ? "1" : "0"}`;
  return `J:${JSON.stringify(val)}`;
}
function serializeDoc(doc) {
  return JSON.stringify(doc, function(key, val) {
    const raw = this !== null && typeof this === "object" && key !== "" ? this[key] : val;
    if (raw instanceof Date) {
      return { __kitType: "Date", v: raw.toISOString() };
    }
    if (raw instanceof Decimal128) {
      return { __kitType: "Decimal128", v: raw.toString() };
    }
    if (typeof raw === "bigint") {
      return { __kitType: "BigInt", v: raw.toString() };
    }
    if (raw instanceof ObjectId) {
      return raw.toHexString();
    }
    return val;
  });
}
function reviveSpecialTypes(value, datePaths, bufferPaths, currentPath = "") {
  if (value === null || value === void 0) return value;
  if (typeof value === "object" && !Array.isArray(value)) {
    const obj = value;
    if (obj.__kitType === "Date" && typeof obj.v === "string") {
      return new Date(obj.v);
    }
    if (obj.__kitType === "Decimal128" && typeof obj.v === "string") {
      return new Decimal128(obj.v);
    }
    if (obj.__kitType === "BigInt" && typeof obj.v === "string") {
      return BigInt(obj.v);
    }
    if (obj.type === "Buffer" && Array.isArray(obj.data)) {
      return Buffer.from(obj.data);
    }
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      const nextPath = currentPath ? `${currentPath}.${k}` : k;
      out[k] = reviveSpecialTypes(v, datePaths, bufferPaths, nextPath);
    }
    return out;
  }
  if (Array.isArray(value)) {
    return value.map(
      (item) => reviveSpecialTypes(item, datePaths, bufferPaths, `${currentPath}[]`)
    );
  }
  if (typeof value === "string" && datePaths.has(currentPath)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return value;
}
function deserializeDoc(raw, datePaths = /* @__PURE__ */ new Set(), bufferPaths = /* @__PURE__ */ new Set()) {
  const parsed = JSON.parse(raw);
  return reviveSpecialTypes(
    parsed,
    datePaths,
    bufferPaths
  );
}
function isSimpleEqualityValue(val) {
  return val !== void 0 && val !== null && (typeof val !== "object" || val instanceof Date || val instanceof ObjectId || val instanceof Decimal128);
}
function createModel(host, modelName, schema) {
  const collectionName = schema.options.collection ?? pluralizeCollection(modelName);
  const docPrefix = `doc:${collectionName}:`;
  const docKey = (id) => `${docPrefix}${id}`;
  const uniqueKey = (fieldKey, encodedVal) => `idx:u:${collectionName}:${fieldKey}:${encodedVal}`;
  const secondaryKey = (field, encodedVal, id) => `idx:s:${collectionName}:${field}:${encodedVal}:${id}`;
  const secondaryPrefix = (field, encodedVal) => `idx:s:${collectionName}:${field}:${encodedVal}:`;
  const compoundKey = (fieldKey, encodedVal, id) => `idx:c:${collectionName}:${fieldKey}:${encodedVal}:${id}`;
  const compoundPrefix = (fieldKey, encodedVal) => `idx:c:${collectionName}:${fieldKey}:${encodedVal}:`;
  let localIndexHits = 0;
  let localCollectionScans = 0;
  function resolveView(session) {
    if (session && session.inTransaction) {
      return session;
    }
    return host.getEngine();
  }
  function getCompoundUniqueIndexes() {
    return schema.indexes.filter(
      (idx) => idx.unique && Object.keys(idx.fields).length > 1
    );
  }
  function getCompoundSecondaryIndexes() {
    return schema.indexes.filter(
      (idx) => !idx.unique && Object.keys(idx.fields).length > 1
    );
  }
  function buildIndexKeys(doc, id) {
    const meta = schema.getMetadata();
    const unique = [];
    const secondary = [];
    for (const field of meta.uniquePaths) {
      const val = getByPath(doc, field);
      if (val === void 0 || val === null) continue;
      unique.push({
        key: uniqueKey(field, encodeIndexValue(val)),
        fields: [field],
        values: { [field]: val }
      });
    }
    for (const idx of getCompoundUniqueIndexes()) {
      const fields = Object.keys(idx.fields);
      const values = {};
      const parts = [];
      let allNullish = true;
      for (const f of fields) {
        const val = getByPath(doc, f);
        if (val !== void 0 && val !== null) allNullish = false;
        values[f] = val;
        parts.push(encodeIndexValue(val));
      }
      if (idx.sparse && allNullish) continue;
      unique.push({
        key: uniqueKey(fields.join("+"), parts.join("|")),
        fields,
        values
      });
    }
    for (const field of meta.indexedPaths) {
      if (meta.uniquePaths.includes(field)) continue;
      const val = getByPath(doc, field);
      if (val === void 0 || val === null) continue;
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
      const parts = [];
      let allNullish = true;
      for (const f of fields) {
        const val = getByPath(doc, f);
        if (val !== void 0 && val !== null) allNullish = false;
        parts.push(encodeIndexValue(val));
      }
      if (idx.sparse && allNullish) continue;
      secondary.push(compoundKey(fields.join("+"), parts.join("|"), id));
    }
    return { unique, secondary };
  }
  function decryptFieldPaths(doc) {
    const meta = schema.getMetadata();
    if (meta.encryptedPaths.length === 0) return doc;
    const keyRing = host.getFieldKeyRing?.();
    if (!keyRing) return doc;
    for (const p of meta.encryptedPaths) {
      const val = getByPath(doc, p);
      if (typeof val === "string") {
        setByPath(doc, p, decryptString(val, keyRing));
      }
    }
    return doc;
  }
  function encryptFieldPaths(doc) {
    const meta = schema.getMetadata();
    if (meta.encryptedPaths.length === 0) return doc;
    const keyRing = host.getFieldKeyRing?.();
    if (!keyRing) {
      throw new KitDBError(
        `Schema defines encrypted field(s) [${meta.encryptedPaths.join(", ")}], but no encryption key or local auth vault is configured`,
        "KITDB_CRYPTO_ERROR"
      );
    }
    const copy = structuredCloneDoc(doc);
    for (const p of meta.encryptedPaths) {
      const val = getByPath(copy, p);
      if (typeof val === "string") {
        setByPath(copy, p, encryptString(val, keyRing));
      }
    }
    return copy;
  }
  function loadRawById(id, view) {
    const raw = view.get(docKey(id));
    if (raw === null) return null;
    const meta = schema.getMetadata();
    return decryptFieldPaths(deserializeDoc(raw, meta.datePaths, meta.bufferPaths));
  }
  function loadCandidates(filter, view) {
    const meta = schema.getMetadata();
    if (filter && typeof filter === "object") {
      if ("_id" in filter && (typeof filter._id === "string" || filter._id instanceof ObjectId)) {
        localIndexHits++;
        host.recordMetric?.("indexHit");
        const id = filter._id instanceof ObjectId ? filter._id.toHexString() : filter._id;
        const found = loadRawById(id, view);
        return found ? [found] : [];
      }
      for (const field of meta.uniquePaths) {
        const cond = filter[field];
        if (isSimpleEqualityValue(cond)) {
          localIndexHits++;
          host.recordMetric?.("indexHit");
          const targetId = view.get(uniqueKey(field, encodeIndexValue(cond)));
          if (targetId === null) return [];
          const found = loadRawById(targetId, view);
          return found ? [found] : [];
        }
      }
      for (const idx of getCompoundUniqueIndexes()) {
        const fields = Object.keys(idx.fields);
        if (fields.every((f) => isSimpleEqualityValue(filter[f]))) {
          localIndexHits++;
          host.recordMetric?.("indexHit");
          const parts = fields.map((f) => encodeIndexValue(filter[f]));
          const targetId = view.get(
            uniqueKey(fields.join("+"), parts.join("|"))
          );
          if (targetId === null) return [];
          const found = loadRawById(targetId, view);
          return found ? [found] : [];
        }
      }
      for (const idx of getCompoundSecondaryIndexes()) {
        const fields = Object.keys(idx.fields);
        if (fields.every((f) => isSimpleEqualityValue(filter[f]))) {
          localIndexHits++;
          host.recordMetric?.("indexHit");
          const parts = fields.map((f) => encodeIndexValue(filter[f]));
          const prefix = compoundPrefix(fields.join("+"), parts.join("|"));
          const entries2 = view.scan({ prefix });
          const docs = [];
          for (const e of entries2) {
            const id = e.key.slice(prefix.length);
            const found = loadRawById(id, view);
            if (found) docs.push(found);
          }
          return docs;
        }
      }
      for (const field of meta.indexedPaths) {
        if (meta.uniquePaths.includes(field)) continue;
        const cond = filter[field];
        if (isSimpleEqualityValue(cond)) {
          localIndexHits++;
          host.recordMetric?.("indexHit");
          const prefix = secondaryPrefix(field, encodeIndexValue(cond));
          const entries2 = view.scan({ prefix });
          const docs = [];
          for (const e of entries2) {
            const id = e.key.slice(prefix.length);
            const found = loadRawById(id, view);
            if (found) docs.push(found);
          }
          return docs;
        }
      }
    }
    localCollectionScans++;
    host.recordMetric?.("collectionScan");
    const entries = view.scan({ prefix: docPrefix });
    return entries.map(
      (e) => decryptFieldPaths(deserializeDoc(e.value, meta.datePaths, meta.bufferPaths))
    );
  }
  function persistRawDocument(newDoc, existingDoc, view, changeOrigin) {
    host.assertPermission?.("write", collectionName);
    const start = performance.now();
    const id = String(newDoc._id);
    const newIndexes = buildIndexKeys(newDoc, id);
    for (const u of newIndexes.unique) {
      const existingOwner = view.get(u.key);
      if (existingOwner !== null && existingOwner !== id) {
        throw new KitDuplicateKeyError(collectionName, u.fields, u.values);
      }
    }
    const ops = [];
    if (existingDoc) {
      const oldIndexes = buildIndexKeys(existingDoc, id);
      const newUniqueSet = new Set(newIndexes.unique.map((u) => u.key));
      const newSecSet = new Set(newIndexes.secondary);
      for (const oldU of oldIndexes.unique) {
        if (!newUniqueSet.has(oldU.key)) {
          ops.push({ type: "del", key: oldU.key });
        }
      }
      for (const oldS of oldIndexes.secondary) {
        if (!newSecSet.has(oldS)) {
          ops.push({ type: "del", key: oldS });
        }
      }
    }
    for (const u of newIndexes.unique) {
      ops.push({ type: "put", key: u.key, value: id });
    }
    for (const s of newIndexes.secondary) {
      ops.push({ type: "put", key: s, value: "1" });
    }
    const docForStorage = encryptFieldPaths(newDoc);
    const docJson = serializeDoc(docForStorage);
    ops.push({ type: "put", key: docKey(id), value: docJson });
    const changeLog = host.getChangeLog?.();
    if (changeLog) {
      const { ops: clogOps } = changeLog.buildAppendOps(view, {
        collection: collectionName,
        docId: id,
        op: existingDoc ? "update" : "insert",
        docJson,
        origin: changeOrigin,
        txId: view.txId
      });
      ops.push(...clogOps);
    }
    view.batch(ops);
    host.recordMetric?.("write", performance.now() - start);
  }
  function deleteRawDocument(existingDoc, view, changeOrigin) {
    host.assertPermission?.("delete", collectionName);
    const start = performance.now();
    const id = String(existingDoc._id);
    const oldIndexes = buildIndexKeys(existingDoc, id);
    const ops = [];
    for (const u of oldIndexes.unique) {
      ops.push({ type: "del", key: u.key });
    }
    for (const s of oldIndexes.secondary) {
      ops.push({ type: "del", key: s });
    }
    ops.push({ type: "del", key: docKey(id) });
    const changeLog = host.getChangeLog?.();
    if (changeLog) {
      const { ops: clogOps } = changeLog.buildAppendOps(view, {
        collection: collectionName,
        docId: id,
        op: "delete",
        origin: changeOrigin,
        txId: view.txId
      });
      ops.push(...clogOps);
    }
    view.batch(ops);
    host.recordMetric?.("delete", performance.now() - start);
  }
  async function populateSingleDoc(doc, populates, session) {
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
          "KITDB_MISSING_MODEL"
        );
      }
      const rawRefVal = getByPath(cloned, pop.path);
      if (rawRefVal === void 0 || rawRefVal === null) continue;
      if (Array.isArray(rawRefVal)) {
        const populatedArr = [];
        for (const item of rawRefVal) {
          if (item === null || item === void 0) continue;
          const refId = item instanceof ObjectId ? item.toHexString() : typeof item === "object" && "_id" in item ? String(item._id) : String(item);
          const found = await targetModel.findById(refId, pop.select, { session }).lean().exec();
          if (found) populatedArr.push(found);
        }
        setByPath(cloned, pop.path, populatedArr);
      } else {
        const refId = rawRefVal instanceof ObjectId ? rawRefVal.toHexString() : typeof rawRefVal === "object" && "_id" in rawRefVal ? String(rawRefVal._id) : String(rawRefVal);
        const found = await targetModel.findById(refId, pop.select, { session }).lean().exec();
        setByPath(cloned, pop.path, found);
      }
    }
    return cloned;
  }
  const adapter = {
    modelName,
    schema,
    async saveDocument(doc, options) {
      const view = resolveView(options?.session);
      const meta = schema.getMetadata();
      const now = /* @__PURE__ */ new Date();
      const isNew = doc.$__isNew;
      if (!isNew && doc.$__original) {
        for (const immPath of meta.immutablePaths) {
          const origVal = getByPath(doc.$__original, immPath);
          if (origVal !== void 0) {
            setByPath(doc.$__data, immPath, structuredCloneDoc(origVal));
          }
        }
      }
      if (meta.hasId && !doc.$__data._id) {
        doc.$__data._id = new ObjectId().toHexString();
      }
      if (meta.timestamps.createdAt && isNew && !doc.$__data[meta.timestamps.createdAt]) {
        doc.$__data[meta.timestamps.createdAt] = now;
      }
      if (meta.timestamps.updatedAt) {
        doc.$__data[meta.timestamps.updatedAt] = now;
      }
      if (meta.versionKey) {
        const currentV = doc.$__data[meta.versionKey];
        if (isNew) {
          doc.$__data[meta.versionKey] = typeof currentV === "number" ? currentV : 0;
        } else {
          doc.$__data[meta.versionKey] = typeof currentV === "number" ? currentV + 1 : 1;
        }
      }
      await doc.validate();
      await schema.runPreHooks("save", doc);
      doc.$__data = schema.validateSync(doc.$__data, modelName);
      const existing = isNew ? null : loadRawById(String(doc.$__data._id), view);
      persistRawDocument(doc.$__data, existing, view);
      doc.$__isNew = false;
      doc.$__original = structuredCloneDoc(doc.$__data);
      doc.$__modified.clear();
      await schema.runPostHooks("save", doc, doc);
      return doc;
    },
    async deleteDocument(doc, options) {
      const view = resolveView(options?.session);
      await schema.runPreHooks("deleteOne", doc);
      const id = String(doc.$__data._id);
      const existing = loadRawById(id, view);
      if (!existing) return { deletedCount: 0 };
      deleteRawDocument(existing, view);
      await schema.runPostHooks("deleteOne", doc, doc);
      return { deletedCount: 1 };
    },
    populateDocument: populateSingleDoc
  };
  function hydrate(raw, isNew = false) {
    return new KitDocument(
      adapter,
      raw,
      isNew
    );
  }
  function normalizePopulateOptions(pop) {
    if (!pop) return [];
    if (typeof pop === "string") {
      return pop.trim().split(/\s+/).filter(Boolean).map((p) => ({ path: p }));
    }
    return Array.isArray(pop) ? pop : [pop];
  }
  async function executeFind(state, single) {
    host.assertPermission?.("read", collectionName);
    const start = performance.now();
    const hookName = single ? "findOne" : "find";
    await schema.runPreHooks(hookName, state);
    const view = resolveView(state.session);
    const meta = schema.getMetadata();
    let docs = loadCandidates(state.filter, view).filter(
      (d) => matchesFilter(d, state.filter)
    );
    if (state.afterId !== void 0) {
      docs = docs.filter((d) => String(d._id ?? "") > state.afterId);
    }
    if (state.beforeId !== void 0) {
      docs = docs.filter((d) => String(d._id ?? "") < state.beforeId);
    }
    if (state.sort) {
      docs = sortDocuments(docs, state.sort);
    }
    if (state.skip && state.skip > 0) {
      docs = docs.slice(state.skip);
    }
    if (single) {
      docs = docs.slice(0, 1);
    } else if (state.limit !== void 0 && state.limit >= 0) {
      docs = docs.slice(0, state.limit);
    }
    docs = docs.map(
      (d) => applyProjection(d, state.projection, meta.hiddenPaths)
    );
    if (state.populates.length > 0) {
      docs = await Promise.all(
        docs.map((d) => populateSingleDoc(d, state.populates, state.session))
      );
    }
    const result = single ? docs.length > 0 ? state.lean ? docs[0] : hydrate(docs[0], false) : null : state.lean ? docs : docs.map((d) => hydrate(d, false));
    host.recordMetric?.("read", performance.now() - start);
    await schema.runPostHooks(hookName, state, result);
    return result;
  }
  class ModelClass {
    static modelName = modelName;
    static collectionName = collectionName;
    static schema = schema;
    static get zodSchema() {
      return schema.toZod();
    }
    constructor(data = {}) {
      return hydrate(data, true);
    }
    static async create(docOrDocs, options) {
      if (Array.isArray(docOrDocs)) {
        const results = [];
        for (const item of docOrDocs) {
          const doc2 = hydrate(item, true);
          await doc2.save(options);
          results.push(doc2);
        }
        return results;
      }
      const doc = hydrate(docOrDocs, true);
      await doc.save(options);
      return doc;
    }
    static async insertMany(docs, options) {
      return await ModelClass.create(docs, options);
    }
    static find(filter = {}, projection, options) {
      return new KitQuery(
        filter,
        (state) => executeFind(state, false),
        {
          projection,
          sort: options?.sort,
          limit: options?.limit,
          skip: options?.skip,
          lean: options?.lean ?? false,
          populates: normalizePopulateOptions(options?.populate),
          session: options?.session,
          afterId: options?.afterId,
          beforeId: options?.beforeId
        }
      );
    }
    static findOne(filter = {}, projection, options) {
      return new KitQuery(
        filter,
        (state) => executeFind(state, true),
        {
          projection,
          sort: options?.sort,
          skip: options?.skip,
          lean: options?.lean ?? false,
          populates: normalizePopulateOptions(options?.populate),
          session: options?.session
        }
      );
    }
    static findById(id, projection, options) {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOne(
        { _id: normalized },
        projection,
        options
      );
    }
    static async updateOne(filter, update, options = {}) {
      const ctx = { filter, update, options };
      await schema.runPreHooks("updateOne", ctx);
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const candidates = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (candidates.length === 0) {
        if (!options.upsert) {
          return {
            acknowledged: true,
            matchedCount: 0,
            modifiedCount: 0,
            upsertedCount: 0,
            upsertedId: null
          };
        }
        const baseDoc = extractEqualitySeedFromFilter(filter);
        const merged = applyUpdate(baseDoc, update, {
          isInsert: true,
          immutablePaths: meta.immutablePaths
        });
        const created = hydrate(merged, true);
        await created.save({ session: options.session });
        const res2 = {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: String(created._id)
        };
        await schema.runPostHooks("updateOne", ctx, res2);
        return res2;
      }
      const existing = candidates[0];
      const updated = applyUpdate(existing, update, {
        isInsert: false,
        immutablePaths: meta.immutablePaths
      });
      if (meta.timestamps.updatedAt) {
        updated[meta.timestamps.updatedAt] = /* @__PURE__ */ new Date();
      }
      if (meta.versionKey) {
        const curV = updated[meta.versionKey];
        updated[meta.versionKey] = typeof curV === "number" ? curV + 1 : 1;
      }
      const validated = options.runValidators === false ? updated : schema.validateSync(updated, modelName);
      persistRawDocument(validated, existing, view);
      const res = {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null
      };
      await schema.runPostHooks("updateOne", ctx, res);
      return res;
    }
    static async updateMany(filter, update, options = {}) {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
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
          upsertedId: null
        };
      }
      let modifiedCount = 0;
      for (const existing of matches) {
        const updated = applyUpdate(existing, update, {
          isInsert: false,
          immutablePaths: meta.immutablePaths
        });
        if (meta.timestamps.updatedAt) {
          updated[meta.timestamps.updatedAt] = /* @__PURE__ */ new Date();
        }
        if (meta.versionKey) {
          const curV = updated[meta.versionKey];
          updated[meta.versionKey] = typeof curV === "number" ? curV + 1 : 1;
        }
        const validated = options.runValidators === false ? updated : schema.validateSync(updated, modelName);
        persistRawDocument(validated, existing, view);
        modifiedCount++;
      }
      return {
        acknowledged: true,
        matchedCount: matches.length,
        modifiedCount,
        upsertedCount: 0,
        upsertedId: null
      };
    }
    static async replaceOne(filter, replacement, options = {}) {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (matches.length === 0) {
        if (!options.upsert) {
          return {
            acknowledged: true,
            matchedCount: 0,
            modifiedCount: 0,
            upsertedCount: 0,
            upsertedId: null
          };
        }
        const created = hydrate(replacement, true);
        await created.save({ session: options.session });
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: String(created._id)
        };
      }
      const existing = matches[0];
      const next = {
        ...structuredCloneDoc(replacement),
        _id: existing._id
      };
      if (meta.timestamps.createdAt && existing[meta.timestamps.createdAt]) {
        next[meta.timestamps.createdAt] = existing[meta.timestamps.createdAt];
      }
      if (meta.timestamps.updatedAt) {
        next[meta.timestamps.updatedAt] = /* @__PURE__ */ new Date();
      }
      const validated = options.runValidators === false ? next : schema.validateSync(next, modelName);
      persistRawDocument(validated, existing, view);
      return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null
      };
    }
    static async findOneAndUpdate(filter, update, options = {}) {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      let matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (options.sort) {
        matches = sortDocuments(matches, options.sort);
      }
      const returnNew = options.new === true || options.returnDocument === "after";
      if (matches.length === 0) {
        if (!options.upsert) return null;
        const seed = extractEqualitySeedFromFilter(filter);
        const merged = applyUpdate(seed, update, {
          isInsert: true,
          immutablePaths: meta.immutablePaths
        });
        const created = hydrate(merged, true);
        await created.save({ session: options.session });
        if (!returnNew) return null;
        const projected2 = applyProjection(
          created.$__data,
          options.projection,
          meta.hiddenPaths
        );
        return options.lean ? projected2 : hydrate(projected2, false);
      }
      const existing = matches[0];
      const updated = applyUpdate(existing, update, {
        isInsert: false,
        immutablePaths: meta.immutablePaths
      });
      if (meta.timestamps.updatedAt) {
        updated[meta.timestamps.updatedAt] = /* @__PURE__ */ new Date();
      }
      if (meta.versionKey) {
        const curV = updated[meta.versionKey];
        updated[meta.versionKey] = typeof curV === "number" ? curV + 1 : 1;
      }
      const validated = options.runValidators === false ? updated : schema.validateSync(updated, modelName);
      persistRawDocument(validated, existing, view);
      const chosen = returnNew ? validated : existing;
      const projected = applyProjection(
        chosen,
        options.projection,
        meta.hiddenPaths
      );
      return options.lean ? projected : hydrate(projected, false);
    }
    static async findByIdAndUpdate(id, update, options = {}) {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOneAndUpdate(
        { _id: normalized },
        update,
        options
      );
    }
    static async deleteOne(filter, options = {}) {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (matches.length === 0) {
        return { acknowledged: true, deletedCount: 0 };
      }
      const doc = hydrate(matches[0], false);
      await schema.runPreHooks("deleteOne", doc);
      deleteRawDocument(matches[0], view);
      await schema.runPostHooks("deleteOne", doc, doc);
      return { acknowledged: true, deletedCount: 1 };
    }
    static async deleteMany(filter = {}, options = {}) {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      for (const m of matches) {
        deleteRawDocument(m, view);
      }
      return { acknowledged: true, deletedCount: matches.length };
    }
    static async findOneAndDelete(filter, options = {}) {
      const view = resolveView(options.session);
      const meta = schema.getMetadata();
      let matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (options.sort) {
        matches = sortDocuments(matches, options.sort);
      }
      if (matches.length === 0) return null;
      const target = matches[0];
      const doc = hydrate(target, false);
      await schema.runPreHooks("deleteOne", doc);
      deleteRawDocument(target, view);
      await schema.runPostHooks("deleteOne", doc, doc);
      const projected = applyProjection(
        target,
        options.projection,
        meta.hiddenPaths
      );
      return hydrate(projected, false);
    }
    static async findByIdAndDelete(id, options = {}) {
      const normalized = id instanceof ObjectId ? id.toHexString() : id;
      return ModelClass.findOneAndDelete(
        { _id: normalized },
        options
      );
    }
    static async countDocuments(filter = {}, options = {}) {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      return matches.length;
    }
    static async estimatedDocumentCount() {
      return host.getEngine().scan({ prefix: docPrefix }).length;
    }
    static async exists(filter, options = {}) {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      if (matches.length === 0) return null;
      return { _id: String(matches[0]._id) };
    }
    static async distinct(field, filter = {}, options = {}) {
      const view = resolveView(options.session);
      const matches = loadCandidates(filter, view).filter(
        (d) => matchesFilter(d, filter)
      );
      const seen = [];
      for (const doc of matches) {
        const val = getByPath(doc, field);
        if (val === void 0) continue;
        const values = Array.isArray(val) ? val : [val];
        for (const v of values) {
          if (!seen.some((s) => JSON.stringify(s) === JSON.stringify(v))) {
            seen.push(v);
          }
        }
      }
      return seen;
    }
    static async validate(doc) {
      return await schema.validate(doc, modelName);
    }
    /**
     * Clears all existing index keys for this collection and rebuilds them from stored documents.
     */
    static async rebuildIndexes() {
      host.assertPermission?.("admin", collectionName);
      const engine = host.getEngine();
      const meta = schema.getMetadata();
      const oldIndexEntries = [
        ...engine.scan({ prefix: `idx:u:${collectionName}:` }),
        ...engine.scan({ prefix: `idx:s:${collectionName}:` }),
        ...engine.scan({ prefix: `idx:c:${collectionName}:` })
      ];
      const docEntries = engine.scan({ prefix: docPrefix });
      const ops = oldIndexEntries.map((e) => ({
        type: "del",
        key: e.key
      }));
      const seenUnique = /* @__PURE__ */ new Map();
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
          ops.push({ type: "put", key: u.key, value: id });
          indexEntries++;
        }
        for (const s of idx.secondary) {
          ops.push({ type: "put", key: s, value: "1" });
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
    static async verifyIndexes() {
      const engine = host.getEngine();
      const meta = schema.getMetadata();
      const expected = /* @__PURE__ */ new Map();
      const docEntries = engine.scan({ prefix: docPrefix });
      for (const entry of docEntries) {
        const doc = deserializeDoc(entry.value, meta.datePaths, meta.bufferPaths);
        const id = String(doc._id);
        const idx = buildIndexKeys(doc, id);
        for (const u of idx.unique) expected.set(u.key, id);
        for (const s of idx.secondary) expected.set(s, "1");
      }
      const actual = /* @__PURE__ */ new Map();
      for (const prefix of [
        `idx:u:${collectionName}:`,
        `idx:s:${collectionName}:`,
        `idx:c:${collectionName}:`
      ]) {
        for (const e of engine.scan({ prefix })) {
          actual.set(e.key, e.value);
        }
      }
      let missingEntries = 0;
      let orphanedEntries = 0;
      const details = [];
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
        details
      };
    }
    static indexStats() {
      const engine = host.getEngine();
      const meta = schema.getMetadata();
      const totalIndexEntries = engine.scan({ prefix: `idx:u:${collectionName}:` }).length + engine.scan({ prefix: `idx:s:${collectionName}:` }).length + engine.scan({ prefix: `idx:c:${collectionName}:` }).length;
      return {
        collection: collectionName,
        uniqueIndexes: [...meta.uniquePaths],
        secondaryIndexes: meta.indexedPaths.filter(
          (p) => !meta.uniquePaths.includes(p)
        ),
        compoundIndexes: schema.indexes.filter((i) => Object.keys(i.fields).length > 1).map((i) => ({
          fields: Object.keys(i.fields),
          unique: Boolean(i.unique)
        })),
        totalIndexEntries,
        indexHits: localIndexHits,
        collectionScans: localCollectionScans
      };
    }
    /**
     * Apply a pulled remote document (used by SyncManager for bidirectional sync).
     */
    static async applyRemoteDocument(doc, origin) {
      const view = host.getEngine();
      const validated = schema.validateSync(doc, modelName);
      const id = String(validated._id);
      const existing = loadRawById(id, view);
      persistRawDocument(validated, existing, view, origin);
    }
    static async applyRemoteDelete(docId, origin) {
      const view = host.getEngine();
      const existing = loadRawById(docId, view);
      if (existing) {
        deleteRawDocument(existing, view, origin);
      }
    }
    static async drop() {
      host.assertPermission?.("admin", collectionName);
      const engine = host.getEngine();
      const prefixes = [
        docPrefix,
        `idx:u:${collectionName}:`,
        `idx:s:${collectionName}:`,
        `idx:c:${collectionName}:`
      ];
      const ops = [];
      for (const prefix of prefixes) {
        for (const entry of engine.scan({ prefix })) {
          ops.push({ type: "del", key: entry.key });
        }
      }
      if (ops.length > 0) {
        engine.batch(ops);
      }
    }
  }
  for (const [staticName, fn] of Object.entries(schema.statics)) {
    ModelClass[staticName] = fn.bind(ModelClass);
  }
  return ModelClass;
}
function extractEqualitySeedFromFilter(filter) {
  const seed = {};
  for (const [k, v] of Object.entries(filter)) {
    if (k.startsWith("$")) continue;
    if (v === null || typeof v !== "object" || v instanceof Date || v instanceof ObjectId || v instanceof Decimal128) {
      setByPath(seed, k, v);
    } else if ("$eq" in v && Object.keys(v).length === 1) {
      setByPath(seed, k, v.$eq);
    }
  }
  return seed;
}

// src/monitoring/metrics.ts
var MAX_SAMPLES = 1e3;
var MAX_ERRORS = 100;
function summarize(samples, totalCount) {
  if (samples.length === 0) {
    return { count: totalCount, avgMs: 0, minMs: 0, p95Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    count: totalCount,
    avgMs: Math.round(sum / sorted.length * 1e3) / 1e3,
    minMs: Math.round(sorted[0] * 1e3) / 1e3,
    p95Ms: Math.round(sorted[p95Idx] * 1e3) / 1e3,
    maxMs: Math.round(sorted[sorted.length - 1] * 1e3) / 1e3
  };
}
function pushSample(arr, value) {
  if (arr.length >= MAX_SAMPLES) arr.shift();
  arr.push(value);
}
var MetricsCollector = class {
  startedAt = Date.now();
  readSamples = [];
  writeSamples = [];
  deleteSamples = [];
  readCount = 0;
  writeCount = 0;
  deleteCount = 0;
  indexHits = 0;
  collectionScans = 0;
  backupStats = { count: 0, totalBytes: 0, totalMs: 0 };
  restoreStats = { count: 0, totalBytes: 0, totalMs: 0 };
  syncStats = { runs: 0, totalEvents: 0, failedEvents: 0, totalMs: 0 };
  totalErrors = 0;
  recentErrors = [];
  recordOp(op, durationMs = 0, errorDetail) {
    switch (op) {
      case "read":
        this.readCount++;
        pushSample(this.readSamples, durationMs);
        break;
      case "write":
        this.writeCount++;
        pushSample(this.writeSamples, durationMs);
        break;
      case "delete":
        this.deleteCount++;
        pushSample(this.deleteSamples, durationMs);
        break;
      case "indexHit":
        this.indexHits++;
        break;
      case "collectionScan":
        this.collectionScans++;
        break;
      case "error":
        this.recordError("operation", errorDetail ?? "Unknown error");
        break;
    }
  }
  recordError(operation, err) {
    this.totalErrors++;
    if (this.recentErrors.length >= MAX_ERRORS) this.recentErrors.shift();
    this.recentErrors.push({
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      operation,
      error: err instanceof Error ? err.message : String(err)
    });
  }
  recordBackup(kind, bytes, durationMs) {
    const bucket = kind === "backup" ? this.backupStats : this.restoreStats;
    bucket.count++;
    bucket.totalBytes += bytes;
    bucket.totalMs += Math.max(durationMs, 1e-3);
  }
  recordSync(events, durationMs, failed) {
    this.syncStats.runs++;
    this.syncStats.totalEvents += events;
    this.syncStats.failedEvents += failed;
    this.syncStats.totalMs += Math.max(durationMs, 1e-3);
  }
  snapshot() {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const totalLookups = this.indexHits + this.collectionScans;
    const toMBps = (bytes, ms) => ms > 0 ? Math.round(bytes / (1024 * 1024) / (ms / 1e3) * 100) / 100 : 0;
    return {
      uptimeMs: Date.now() - this.startedAt,
      reads: summarize(this.readSamples, this.readCount),
      writes: summarize(this.writeSamples, this.writeCount),
      deletes: summarize(this.deleteSamples, this.deleteCount),
      indexHits: this.indexHits,
      collectionScans: this.collectionScans,
      indexHitRatio: totalLookups > 0 ? Math.round(this.indexHits / totalLookups * 1e4) / 1e4 : 1,
      backups: {
        count: this.backupStats.count,
        totalBytes: this.backupStats.totalBytes,
        avgThroughputMBps: toMBps(this.backupStats.totalBytes, this.backupStats.totalMs)
      },
      restores: {
        count: this.restoreStats.count,
        totalBytes: this.restoreStats.totalBytes,
        avgThroughputMBps: toMBps(this.restoreStats.totalBytes, this.restoreStats.totalMs)
      },
      sync: {
        runs: this.syncStats.runs,
        totalEvents: this.syncStats.totalEvents,
        failedEvents: this.syncStats.failedEvents,
        avgEventsPerSec: this.syncStats.totalMs > 0 ? Math.round(
          this.syncStats.totalEvents / (this.syncStats.totalMs / 1e3) * 100
        ) / 100 : 0
      },
      errors: {
        total: this.totalErrors,
        recent: [...this.recentErrors]
      },
      process: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        cpuUserMicros: cpu.user,
        cpuSystemMicros: cpu.system
      }
    };
  }
  reset() {
    this.readSamples = [];
    this.writeSamples = [];
    this.deleteSamples = [];
    this.readCount = 0;
    this.writeCount = 0;
    this.deleteCount = 0;
    this.indexHits = 0;
    this.collectionScans = 0;
    this.totalErrors = 0;
    this.recentErrors = [];
  }
};

// src/providers/remote-engine.ts
var RemoteProviderEngine = class {
  engineName = "memory";
  location;
  durability = "durable";
  remoteProvider;
  opened = false;
  cache = /* @__PURE__ */ new Map();
  mongoClient;
  mongoDbName;
  pgPool;
  pgSchema;
  ownsDriver = false;
  ensuredPgTables = /* @__PURE__ */ new Set();
  constructor(options) {
    this.remoteProvider = options.provider;
    this.location = options.uri;
    this.mongoDbName = options.database;
    this.pgSchema = (options.schema ?? "public").replace(/\W+/g, "_");
    this.mongoClient = options.mongoClient;
    this.pgPool = options.pgPool;
  }
  async connectRemote() {
    if (this.opened) return;
    if (this.remoteProvider === "mongodb") {
      if (!this.mongoClient) {
        try {
          const modName = "mongodb";
          const mod = await import(modName);
          this.mongoClient = new mod.MongoClient(this.location);
          this.ownsDriver = true;
        } catch (err) {
          throw new KitDBError(
            `Failed to load MongoDB driver ("mongodb"): ${err instanceof Error ? err.message : String(err)}`,
            "KITDB_REMOTE_DRIVER_MISSING"
          );
        }
      }
      await this.mongoClient.connect();
      this.opened = true;
      return;
    }
    if (!this.pgPool) {
      try {
        const modName = "pg";
        const mod = await import(modName);
        this.pgPool = new mod.Pool({ connectionString: this.location });
        this.ownsDriver = true;
      } catch (err) {
        throw new KitDBError(
          `Failed to load PostgreSQL driver ("pg"): ${err instanceof Error ? err.message : String(err)}`,
          "KITDB_REMOTE_DRIVER_MISSING"
        );
      }
    }
    this.opened = true;
  }
  async disconnectRemote() {
    if (!this.opened) return;
    if (this.ownsDriver) {
      if (this.mongoClient) await this.mongoClient.close();
      if (this.pgPool) await this.pgPool.end();
    }
    this.opened = false;
  }
  parseDocKey(key) {
    if (!key.startsWith("doc:")) return null;
    const rest = key.slice(4);
    const idx = rest.indexOf(":");
    if (idx <= 0) return null;
    return { collection: rest.slice(0, idx), id: rest.slice(idx + 1) };
  }
  mirrorOpAsync(op) {
    const parsed = this.parseDocKey(op.key);
    if (!parsed) return;
    if (this.remoteProvider === "mongodb" && this.mongoClient) {
      const col = this.mongoClient.db(this.mongoDbName).collection(parsed.collection);
      if (op.type === "del") {
        void col.deleteOne({ _id: parsed.id });
      } else if (op.value) {
        const doc = JSON.parse(op.value);
        void col.replaceOne({ _id: parsed.id }, { ...doc, _id: parsed.id }, { upsert: true });
      }
      return;
    }
    if (this.remoteProvider === "postgresql" && this.pgPool) {
      const safeTable = parsed.collection.replace(/\W+/g, "_");
      const qualified = `"${this.pgSchema}"."${safeTable}"`;
      void (async () => {
        if (!this.ensuredPgTables.has(qualified)) {
          await this.pgPool.query(
            `CREATE TABLE IF NOT EXISTS ${qualified} ("id" TEXT PRIMARY KEY, "data" JSONB NOT NULL, "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW())`
          );
          this.ensuredPgTables.add(qualified);
        }
        if (op.type === "del") {
          await this.pgPool.query(`DELETE FROM ${qualified} WHERE "id" = $1`, [
            parsed.id
          ]);
        } else if (op.value) {
          await this.pgPool.query(
            `INSERT INTO ${qualified} ("id", "data", "updated_at") VALUES ($1, $2, NOW()) ON CONFLICT ("id") DO UPDATE SET "data" = EXCLUDED."data", "updated_at" = NOW()`,
            [parsed.id, op.value]
          );
        }
      })();
    }
  }
  /**
   * Flush/hydrate a collection from the remote MongoDB or PostgreSQL database.
   */
  async hydrateCollection(collectionName) {
    if (this.remoteProvider === "mongodb" && this.mongoClient) {
      const docs = await this.mongoClient.db(this.mongoDbName).collection(collectionName).find({}).toArray();
      for (const doc of docs) {
        const id = String(doc._id);
        this.cache.set(`doc:${collectionName}:${id}`, JSON.stringify(doc));
      }
      return docs.length;
    }
    if (this.remoteProvider === "postgresql" && this.pgPool) {
      const safeTable = collectionName.replace(/\W+/g, "_");
      const qualified = `"${this.pgSchema}"."${safeTable}"`;
      const res = await this.pgPool.query(`SELECT "id", "data" FROM ${qualified}`);
      for (const row of res.rows) {
        const dataStr = typeof row.data === "string" ? row.data : JSON.stringify(row.data);
        this.cache.set(`doc:${collectionName}:${String(row.id)}`, dataStr);
      }
      return res.rows.length;
    }
    return 0;
  }
  open() {
    this.opened = true;
  }
  close() {
    this.opened = false;
  }
  isOpen() {
    return this.opened;
  }
  put(key, value) {
    this.cache.set(key, value);
    this.mirrorOpAsync({ type: "put", key, value });
  }
  get(key) {
    const val = this.cache.get(key);
    return val === void 0 ? null : val;
  }
  del(key) {
    this.cache.delete(key);
    this.mirrorOpAsync({ type: "del", key });
  }
  batch(ops) {
    for (const op of ops) {
      if (op.type === "put") {
        this.cache.set(op.key, op.value ?? "");
      } else {
        this.cache.delete(op.key);
      }
      this.mirrorOpAsync(op);
    }
  }
  scan(options = {}) {
    const { prefix, gte, gt, lte, lt, limit, reverse } = options;
    const keys = Array.from(this.cache.keys()).sort(
      (a, b) => a < b ? -1 : a > b ? 1 : 0
    );
    if (reverse) keys.reverse();
    const out = [];
    for (const k of keys) {
      if (prefix !== void 0 && !k.startsWith(prefix)) continue;
      if (gte !== void 0 && k < gte) continue;
      if (gt !== void 0 && k <= gt) continue;
      if (lte !== void 0 && k > lte) continue;
      if (lt !== void 0 && k >= lt) continue;
      out.push({ key: k, value: this.cache.get(k) });
      if (limit !== void 0 && limit >= 0 && out.length >= limit) break;
    }
    return out;
  }
  async batchAsync(ops) {
    this.batch(ops);
  }
  async scanAsync(options) {
    return this.scan(options);
  }
  createSnapshot() {
    const frozen = new Map(this.cache);
    return {
      get: (k) => frozen.get(k) ?? null,
      scan: (opts) => {
        const res = [];
        for (const [k, v] of frozen.entries()) {
          if (opts?.prefix && !k.startsWith(opts.prefix)) continue;
          res.push({ key: k, value: v });
        }
        return res;
      },
      release: () => frozen.clear()
    };
  }
  verifyIntegrity() {
    return { ok: this.opened, keysVerified: this.cache.size };
  }
  repair() {
  }
  compactRange() {
  }
  async compactRangeAsync() {
  }
  getStats() {
    return {
      engine: this.engineName,
      location: this.location,
      isOpen: this.opened,
      durability: this.durability,
      diskBytes: 0,
      fileCount: 0,
      compactions: 0
    };
  }
  destroy() {
    this.cache.clear();
    this.opened = false;
  }
};

// src/recovery/recovery-manager.ts
var import_node_fs6 = __toESM(require("fs"));
var import_node_path6 = __toESM(require("path"));
var RecoveryManager = class {
  host;
  constructor(host) {
    this.host = host;
  }
  async recover(options = {}) {
    const details = [];
    try {
      await this.host.reopen();
      const integrity = this.host.getEngine().verifyIntegrity();
      if (integrity.ok) {
        details.push(
          `Stage 1 (WAL recovery) succeeded: ${integrity.keysVerified} keys verified`
        );
        return { recovered: true, stageUsed: "wal-recovery", details };
      }
      details.push(
        `Stage 1 integrity check found issues: ${integrity.error ?? "unknown corruption"}`
      );
    } catch (err) {
      details.push(
        `Stage 1 reopen failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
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
        this.host.getAuditLogger().record("recovery.repair", "success", {
          details
        });
        return { recovered: true, stageUsed: "repair", details };
      }
      details.push(
        `Stage 2 post-repair integrity still failed: ${postRepair.error ?? "corrupted"}`
      );
    } catch (err) {
      details.push(
        `Stage 2 repair failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (!options.allowSnapshotRestore || !options.backupPath) {
      details.push(
        "Stage 3 skipped: snapshot restoration requires explicit opt-in and a verified backup path"
      );
      return { recovered: false, stageUsed: "failed", details };
    }
    const dbPath = import_node_path6.default.resolve(this.host.getLocation());
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    const preservedPath = `${dbPath}_damaged_${stamp}`;
    try {
      await this.host.close();
      if (import_node_fs6.default.existsSync(dbPath)) {
        import_node_fs6.default.cpSync(dbPath, preservedPath, { recursive: true });
        details.push(`Preserved damaged database for diagnostics at ${preservedPath}`);
      }
      const restoreRes = await this.host.getBackupManager().restoreBackup(
        options.backupPath,
        dbPath,
        {
          overwrite: true,
          encryption: options.encryption,
          engine: options.engine
        }
      );
      await this.host.reopen();
      for (const m of this.host.getModels()) {
        await m.rebuildIndexes();
      }
      details.push(
        `Stage 3 (snapshot restore) succeeded from ${options.backupPath} (${restoreRes.entriesRestored} entries restored)`
      );
      this.host.getAuditLogger().record("recovery.restore", "success", {
        preservedDamagedPath: preservedPath,
        restoredFromBackup: options.backupPath
      });
      return {
        recovered: true,
        stageUsed: "snapshot-restore",
        preservedDamagedPath: preservedPath,
        restoredFromBackup: options.backupPath,
        details
      };
    } catch (err) {
      details.push(
        `Stage 3 snapshot restoration failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return {
        recovered: false,
        stageUsed: "failed",
        preservedDamagedPath: import_node_fs6.default.existsSync(preservedPath) ? preservedPath : void 0,
        details
      };
    }
  }
};

// src/schema/types.ts
var MixedType = class {
  static schemaName = "Mixed";
};
var ObjectIdType = class {
  static schemaName = "ObjectId";
};
var Decimal128Type = class {
  static schemaName = "Decimal128";
};
var SchemaTypes = {
  String,
  Number,
  Boolean,
  Date,
  Buffer,
  BigInt,
  Array,
  Object,
  Map,
  Mixed: MixedType,
  ObjectId: ObjectIdType,
  Decimal128
};

// src/schema/zod-compiler.ts
var import_zod = require("zod");
function isZodType(val) {
  return val !== null && typeof val === "object" && "_def" in val && typeof val.safeParse === "function";
}
function isKitSchemaLike(val) {
  return val !== null && typeof val === "object" && val.__isKitSchema === true;
}
function isTypeToken(val) {
  if (isZodType(val) || isKitSchemaLike(val)) return true;
  if (val === String || val === Number || val === Boolean || val === Date || val === BigInt || val === Buffer || val === Array || val === Object || val === Map || val === MixedType || val === ObjectIdType || val === ObjectId || val === Decimal128Type || val === Decimal128) {
    return true;
  }
  if (typeof val === "string") {
    return [
      "String",
      "Number",
      "Boolean",
      "Date",
      "BigInt",
      "Buffer",
      "Mixed",
      "ObjectId",
      "Array",
      "Map",
      "Decimal128"
    ].includes(val);
  }
  return false;
}
function isFieldOptionsObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  if (isZodType(val) || isKitSchemaLike(val)) return false;
  const obj = val;
  if (!("type" in obj)) return false;
  if (isTypeToken(obj.type) || Array.isArray(obj.type)) {
    return true;
  }
  const knownOptionKeys = /* @__PURE__ */ new Set([
    "type",
    "required",
    "default",
    "unique",
    "index",
    "sparse",
    "min",
    "max",
    "minlength",
    "minLength",
    "maxlength",
    "maxLength",
    "enum",
    "match",
    "trim",
    "lowercase",
    "uppercase",
    "immutable",
    "select",
    "ref",
    "alias",
    "validate",
    "zod"
  ]);
  const keys = Object.keys(obj);
  if (keys.length > 1 && keys.every((k) => knownOptionKeys.has(k))) {
    return true;
  }
  return false;
}
function extractTuple(val) {
  if (val === void 0) return null;
  if (Array.isArray(val) && val.length >= 1) {
    return { value: val[0], message: val[1] };
  }
  return { value: val };
}
function normalizeValidators(validate) {
  if (!validate) return [];
  const list = Array.isArray(validate) ? validate : [validate];
  return list.map(
    (item) => typeof item === "function" ? { validator: item } : item
  );
}
function resolveTimestamps(opt) {
  if (!opt) return { createdAt: null, updatedAt: null };
  if (opt === true) return { createdAt: "createdAt", updatedAt: "updatedAt" };
  const createdAt = opt.createdAt === true ? "createdAt" : typeof opt.createdAt === "string" ? opt.createdAt : null;
  const updatedAt = opt.updatedAt === true ? "updatedAt" : typeof opt.updatedAt === "string" ? opt.updatedAt : null;
  return { createdAt, updatedAt };
}
function buildPrimitiveZod(token, fieldPath, opts, ctx) {
  if (isZodType(token)) {
    return token;
  }
  if (isKitSchemaLike(token)) {
    const subMeta = token.getMetadata();
    for (const dp of subMeta.datePaths) {
      ctx.datePaths.add(`${fieldPath}.${dp}`);
    }
    for (const bp of subMeta.bufferPaths) {
      ctx.bufferPaths.add(`${fieldPath}.${bp}`);
    }
    return token.toZod();
  }
  if (token === String || token === "String") {
    let s = import_zod.z.string({
      invalid_type_error: `Path \`${fieldPath}\` must be a String`
    });
    const minLen = extractTuple(opts.minlength ?? opts.minLength);
    if (minLen) {
      s = s.min(
        minLen.value,
        minLen.message ?? `Path \`${fieldPath}\` is shorter than the minimum allowed length (${minLen.value})`
      );
    }
    const maxLen = extractTuple(opts.maxlength ?? opts.maxLength);
    if (maxLen) {
      s = s.max(
        maxLen.value,
        maxLen.message ?? `Path \`${fieldPath}\` is longer than the maximum allowed length (${maxLen.value})`
      );
    }
    const match = extractTuple(opts.match);
    if (match) {
      s = s.regex(
        match.value,
        match.message ?? `Path \`${fieldPath}\` is invalid`
      );
    }
    let finalStringSchema = s;
    if (typeof opts.zod === "function") {
      finalStringSchema = opts.zod(s);
    }
    if (opts.trim || opts.lowercase || opts.uppercase) {
      return import_zod.z.preprocess((val) => {
        if (typeof val !== "string") return val;
        let out = val;
        if (opts.trim) out = out.trim();
        if (opts.lowercase) out = out.toLowerCase();
        if (opts.uppercase) out = out.toUpperCase();
        return out;
      }, finalStringSchema);
    }
    return finalStringSchema;
  }
  if (token === Decimal128 || token === Decimal128Type || token === "Decimal128") {
    let dec = import_zod.z.preprocess(
      (val) => {
        if (val instanceof Decimal128) return val;
        if (val !== null && typeof val === "object" && val.__kitType === "Decimal128") {
          return new Decimal128(String(val.v));
        }
        if (Decimal128.isValid(val)) {
          return new Decimal128(val);
        }
        return val;
      },
      import_zod.z.instanceof(Decimal128, {
        message: `Path \`${fieldPath}\` must be a valid Decimal128`
      })
    );
    const min = extractTuple(opts.min);
    if (min && (typeof min.value === "number" || typeof min.value === "string")) {
      const minDec = new Decimal128(min.value);
      dec = dec.refine((v) => v.cmp(minDec) >= 0, {
        message: min.message ?? `Path \`${fieldPath}\` is less than minimum allowed value (${minDec.toString()})`
      });
    }
    const max = extractTuple(opts.max);
    if (max && (typeof max.value === "number" || typeof max.value === "string")) {
      const maxDec = new Decimal128(max.value);
      dec = dec.refine((v) => v.cmp(maxDec) <= 0, {
        message: max.message ?? `Path \`${fieldPath}\` is more than maximum allowed value (${maxDec.toString()})`
      });
    }
    return dec;
  }
  if (token === BigInt || token === "BigInt") {
    return import_zod.z.preprocess(
      (val) => {
        if (typeof val === "bigint") return val;
        if (typeof val === "number" && Number.isInteger(val)) return BigInt(val);
        if (typeof val === "string" && /^[+-]?\d+$/.test(val.trim())) {
          return BigInt(val.trim());
        }
        return val;
      },
      import_zod.z.bigint({
        invalid_type_error: `Path \`${fieldPath}\` must be a BigInt`
      })
    );
  }
  if (token === Number || token === "Number") {
    let n = import_zod.z.number({
      invalid_type_error: `Path \`${fieldPath}\` must be a Number`
    });
    const min = extractTuple(opts.min);
    if (min && typeof min.value === "number") {
      n = n.min(
        min.value,
        min.message ?? `Path \`${fieldPath}\` (${min.value}) is less than minimum allowed value`
      );
    }
    const max = extractTuple(opts.max);
    if (max && typeof max.value === "number") {
      n = n.max(
        max.value,
        max.message ?? `Path \`${fieldPath}\` (${max.value}) is more than maximum allowed value`
      );
    }
    return n;
  }
  if (token === Boolean || token === "Boolean") {
    return import_zod.z.boolean({
      invalid_type_error: `Path \`${fieldPath}\` must be a Boolean`
    });
  }
  if (token === Date || token === "Date") {
    ctx.datePaths.add(fieldPath);
    let d = import_zod.z.date({
      invalid_type_error: `Path \`${fieldPath}\` must be a valid Date`
    });
    const min = extractTuple(opts.min);
    if (min) {
      const minDate = min.value instanceof Date ? min.value : new Date(min.value);
      d = d.min(
        minDate,
        min.message ?? `Path \`${fieldPath}\` is before minimum allowed date (${minDate.toISOString()})`
      );
    }
    const max = extractTuple(opts.max);
    if (max) {
      const maxDate = max.value instanceof Date ? max.value : new Date(max.value);
      d = d.max(
        maxDate,
        max.message ?? `Path \`${fieldPath}\` is after maximum allowed date (${maxDate.toISOString()})`
      );
    }
    return import_zod.z.preprocess((val) => {
      if (val instanceof Date) return val;
      if (typeof val === "string" || typeof val === "number") {
        const parsed = new Date(val);
        if (!Number.isNaN(parsed.getTime())) return parsed;
      }
      return val;
    }, d);
  }
  if (token === Buffer || token === "Buffer") {
    ctx.bufferPaths.add(fieldPath);
    return import_zod.z.preprocess((val) => {
      if (Buffer.isBuffer(val)) return val;
      if (val instanceof Uint8Array) return Buffer.from(val);
      if (val !== null && typeof val === "object" && val.type === "Buffer" && Array.isArray(val.data)) {
        return Buffer.from(val.data);
      }
      return val;
    }, import_zod.z.instanceof(Buffer, { message: `Path \`${fieldPath}\` must be a Buffer` }));
  }
  if (token === ObjectIdType || token === ObjectId || token === "ObjectId") {
    return import_zod.z.preprocess(
      (val) => {
        if (val instanceof ObjectId) return val.toHexString();
        return val;
      },
      import_zod.z.string({
        invalid_type_error: `Path \`${fieldPath}\` must be a valid ObjectId`
      }).refine((v) => ObjectId.isValid(v), {
        message: `Path \`${fieldPath}\` must be a valid 24-character hex ObjectId`
      }).transform((v) => v.toLowerCase())
    );
  }
  if (token === Array || token === "Array") {
    return import_zod.z.array(import_zod.z.any());
  }
  if (token === Map || token === "Map") {
    return import_zod.z.record(import_zod.z.string(), import_zod.z.any());
  }
  if (token === MixedType || token === "Mixed" || token === Object) {
    return import_zod.z.any();
  }
  if (token !== null && typeof token === "object" && !Array.isArray(token)) {
    return compileObjectDefinition(token, fieldPath, ctx);
  }
  return import_zod.z.any();
}
function compileField(def, fieldPath, ctx) {
  if (Array.isArray(def)) {
    const arrDef = def;
    if (arrDef.length === 0) {
      ctx.paths[fieldPath] = { type: Array };
      return import_zod.z.array(import_zod.z.any()).default([]);
    }
    const itemDef = arrDef[0];
    let itemZod;
    if (isFieldOptionsObject(itemDef)) {
      if (itemDef.ref) {
        ctx.refMap[fieldPath] = { ref: itemDef.ref, isArray: true };
      }
      itemZod = compileFieldOptions(itemDef, `${fieldPath}[]`, ctx, true);
    } else if (isTypeToken(itemDef)) {
      itemZod = buildPrimitiveZod(itemDef, `${fieldPath}[]`, { type: itemDef }, ctx);
    } else {
      itemZod = compileObjectDefinition(itemDef, `${fieldPath}[]`, ctx);
    }
    ctx.paths[fieldPath] = { type: def };
    return import_zod.z.array(itemZod).default([]);
  }
  if (isTypeToken(def)) {
    const opts = { type: def };
    ctx.paths[fieldPath] = opts;
    return compileFieldOptions(opts, fieldPath, ctx, false);
  }
  if (isFieldOptionsObject(def)) {
    ctx.paths[fieldPath] = def;
    return compileFieldOptions(def, fieldPath, ctx, false);
  }
  if (def !== null && typeof def === "object") {
    const nestedZod = compileObjectDefinition(def, fieldPath, ctx);
    return nestedZod.optional();
  }
  return import_zod.z.any().optional();
}
function compileFieldOptions(opts, fieldPath, ctx, isArrayElement) {
  if (!isArrayElement) {
    if (opts.unique) {
      ctx.uniquePaths.push(fieldPath);
      ctx.indexedPaths.push(fieldPath);
    } else if (opts.index) {
      ctx.indexedPaths.push(fieldPath);
    }
    if (opts.immutable) {
      ctx.immutablePaths.push(fieldPath);
    }
    if (opts.select === false) {
      ctx.hiddenPaths.push(fieldPath);
    }
    if (opts.encrypt === true) {
      ctx.encryptedPaths.push(fieldPath);
    }
    if (opts.alias) {
      ctx.aliases[opts.alias] = fieldPath;
    }
    if (opts.ref) {
      ctx.refMap[fieldPath] = {
        ref: opts.ref,
        isArray: Array.isArray(opts.type)
      };
    }
  }
  let fieldZod;
  if (opts.zod && isZodType(opts.zod)) {
    fieldZod = opts.zod;
  } else if (Array.isArray(opts.type)) {
    const inner = opts.type[0];
    let elemZod;
    if (!inner) {
      elemZod = import_zod.z.any();
    } else if (isFieldOptionsObject(inner)) {
      if (inner.ref && !isArrayElement) {
        ctx.refMap[fieldPath] = { ref: inner.ref, isArray: true };
      }
      elemZod = compileFieldOptions(inner, `${fieldPath}[]`, ctx, true);
    } else if (isTypeToken(inner)) {
      elemZod = buildPrimitiveZod(inner, `${fieldPath}[]`, { type: inner }, ctx);
    } else {
      elemZod = compileObjectDefinition(inner, `${fieldPath}[]`, ctx);
    }
    fieldZod = import_zod.z.array(elemZod);
  } else {
    fieldZod = buildPrimitiveZod(opts.type, fieldPath, opts, ctx);
  }
  if (opts.enum !== void 0) {
    const enumValues = Array.isArray(opts.enum) ? opts.enum : opts.enum.values;
    const enumMessage = !Array.isArray(opts.enum) ? opts.enum.message : void 0;
    fieldZod = fieldZod.refine((val) => enumValues.includes(val), {
      message: enumMessage ?? `\`${fieldPath}\` must be one of: ${enumValues.map((v) => JSON.stringify(v)).join(", ")}`
    });
  }
  const validators = normalizeValidators(opts.validate);
  for (const rule of validators) {
    fieldZod = fieldZod.superRefine((val, refinementCtx) => {
      const ok = rule.validator(val);
      if (!ok) {
        const msg = typeof rule.message === "function" ? rule.message({ value: val, path: fieldPath }) : rule.message ?? `Validator failed for path \`${fieldPath}\``;
        refinementCtx.addIssue({
          code: import_zod.z.ZodIssueCode.custom,
          message: msg
        });
      }
    });
  }
  const isStringToken = opts.type === String || opts.type === "String";
  if (typeof opts.zod === "function" && !isStringToken) {
    fieldZod = opts.zod(fieldZod);
  }
  const reqTuple = extractTuple(opts.required);
  const isRequired = reqTuple !== null && reqTuple.value === true;
  const requiredMsg = reqTuple?.message ?? `Path \`${fieldPath}\` is required.`;
  const hasDefault = "default" in opts && opts.default !== void 0;
  if (hasDefault) {
    const defVal = opts.default;
    const getDefault = () => typeof defVal === "function" ? defVal() : cloneDefault(defVal);
    if (isRequired) {
      fieldZod = import_zod.z.preprocess((val) => {
        if (val === void 0) return getDefault();
        return val;
      }, fieldZod);
    } else {
      fieldZod = import_zod.z.preprocess((val) => {
        if (val === void 0) return getDefault();
        return val;
      }, fieldZod.optional());
    }
  } else if (isRequired) {
    const innerSchema = fieldZod;
    fieldZod = import_zod.z.preprocess(
      (val) => val,
      import_zod.z.any().superRefine((val, refinementCtx) => {
        if (val === void 0 || val === null || val === "") {
          if (val === "" && opts.type !== String && opts.type !== "String") {
          } else {
            refinementCtx.addIssue({
              code: import_zod.z.ZodIssueCode.custom,
              message: requiredMsg
            });
            return;
          }
        }
        const res = innerSchema.safeParse(val);
        if (!res.success) {
          for (const issue of res.error.issues) {
            refinementCtx.addIssue(issue);
          }
        }
      }).transform((val) => {
        const res = innerSchema.safeParse(val);
        return res.success ? res.data : val;
      })
    );
  } else if (!isArrayElement) {
    fieldZod = fieldZod.optional();
  }
  return fieldZod;
}
function compileObjectDefinition(definition, prefix, ctx) {
  const shape = {};
  for (const [key, fieldDef] of Object.entries(definition)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    shape[key] = compileField(fieldDef, fullPath, ctx);
  }
  return import_zod.z.object(shape);
}
function cloneDefault(val) {
  if (val === null || typeof val !== "object") return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof ObjectId) return new ObjectId(val);
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (Array.isArray(val)) return val.map(cloneDefault);
  return { ...val };
}
function compileSchemaToZod(definition, options = {}, extraIndexes = []) {
  const ctx = {
    uniquePaths: [],
    indexedPaths: [],
    immutablePaths: [],
    hiddenPaths: [],
    encryptedPaths: [],
    refMap: {},
    aliases: {},
    datePaths: /* @__PURE__ */ new Set(),
    bufferPaths: /* @__PURE__ */ new Set(),
    paths: {}
  };
  const shape = {};
  const hasId = options._id !== false;
  if (hasId && !("_id" in definition)) {
    shape._id = import_zod.z.preprocess(
      (v) => v instanceof ObjectId ? v.toHexString() : v,
      import_zod.z.string().min(1)
    ).optional();
  }
  for (const [key, fieldDef] of Object.entries(definition)) {
    shape[key] = compileField(fieldDef, key, ctx);
  }
  const timestamps = resolveTimestamps(options.timestamps);
  if (timestamps.createdAt && !(timestamps.createdAt in shape)) {
    ctx.datePaths.add(timestamps.createdAt);
    shape[timestamps.createdAt] = import_zod.z.preprocess(
      (v) => typeof v === "string" || typeof v === "number" ? new Date(v) : v,
      import_zod.z.date()
    ).optional();
  }
  if (timestamps.updatedAt && !(timestamps.updatedAt in shape)) {
    ctx.datePaths.add(timestamps.updatedAt);
    shape[timestamps.updatedAt] = import_zod.z.preprocess(
      (v) => typeof v === "string" || typeof v === "number" ? new Date(v) : v,
      import_zod.z.date()
    ).optional();
  }
  const versionKey = options.versionKey === false ? false : options.versionKey ?? "__v";
  if (versionKey && !(versionKey in shape)) {
    shape[versionKey] = import_zod.z.number().int().nonnegative().optional();
  }
  for (const idx of extraIndexes) {
    const fieldNames = Object.keys(idx.fields);
    if (fieldNames.length === 1) {
      const p = fieldNames[0];
      if (!ctx.indexedPaths.includes(p)) ctx.indexedPaths.push(p);
      if (idx.unique && !ctx.uniquePaths.includes(p)) ctx.uniquePaths.push(p);
    }
  }
  let zodSchema = import_zod.z.object(shape);
  if (options.strict === "throw") {
    zodSchema = zodSchema.strict();
  } else if (options.strict === false) {
    zodSchema = zodSchema.passthrough();
  } else {
    zodSchema = zodSchema.strip();
  }
  return {
    zodSchema,
    uniquePaths: Array.from(new Set(ctx.uniquePaths)),
    indexedPaths: Array.from(new Set(ctx.indexedPaths)),
    immutablePaths: Array.from(new Set(ctx.immutablePaths)),
    hiddenPaths: Array.from(new Set(ctx.hiddenPaths)),
    encryptedPaths: Array.from(new Set(ctx.encryptedPaths)),
    refMap: ctx.refMap,
    aliases: ctx.aliases,
    datePaths: ctx.datePaths,
    bufferPaths: ctx.bufferPaths,
    paths: ctx.paths,
    timestamps,
    versionKey,
    hasId
  };
}

// src/schema/schema.ts
var VirtualType = class {
  name;
  getters = [];
  setters = [];
  constructor(name) {
    this.name = name;
  }
  get(fn) {
    this.getters.push(fn);
    return this;
  }
  set(fn) {
    this.setters.push(fn);
    return this;
  }
  applyGetters(doc) {
    let val;
    for (const fn of this.getters) {
      val = fn.call(doc, val);
    }
    return val;
  }
  applySetters(doc, value) {
    for (const fn of this.setters) {
      fn.call(doc, value);
    }
  }
};
var Schema = class {
  static Types = SchemaTypes;
  __isKitSchema = true;
  definition;
  options;
  methods = {};
  statics = {};
  virtuals = {};
  indexes = [];
  preHooks = /* @__PURE__ */ new Map();
  postHooks = /* @__PURE__ */ new Map();
  compiled;
  constructor(definition = {}, options = {}) {
    this.definition = { ...definition };
    this.options = { strict: true, _id: true, id: true, ...options };
    this.compiled = compileSchemaToZod(this.definition, this.options, this.indexes);
  }
  /**
   * Returns the compiled underlying Zod object schema.
   */
  toZod() {
    return this.compiled.zodSchema;
  }
  /**
   * Alias getter for the compiled Zod object schema.
   */
  get zodSchema() {
    return this.compiled.zodSchema;
  }
  get paths() {
    return this.compiled.paths;
  }
  getMetadata() {
    return this.compiled;
  }
  recompile() {
    this.compiled = compileSchemaToZod(this.definition, this.options, this.indexes);
  }
  /**
   * Add additional fields to the schema and recompile the Zod validator.
   */
  add(fields) {
    Object.assign(this.definition, fields);
    this.recompile();
    return this;
  }
  /**
   * Inspect a single field path configuration.
   */
  path(name) {
    return this.compiled.paths[name];
  }
  /**
   * Define a single or compound index (supports `{ unique: true }`).
   */
  index(fields, options = {}) {
    this.indexes.push({
      fields,
      unique: options.unique,
      sparse: options.sparse,
      name: options.name
    });
    this.recompile();
    return this;
  }
  /**
   * Define a Mongoose-style virtual property.
   */
  virtual(name) {
    if (!this.virtuals[name]) {
      this.virtuals[name] = new VirtualType(name);
    }
    return this.virtuals[name];
  }
  /**
   * Register an instance method on documents of this schema.
   */
  method(name, fn) {
    this.methods[name] = fn;
    return this;
  }
  /**
   * Register a static method on models using this schema.
   */
  static(name, fn) {
    this.statics[name] = fn;
    return this;
  }
  /**
   * Register a Mongoose-style `pre` middleware hook.
   */
  pre(event, fn) {
    const list = this.preHooks.get(event) ?? [];
    list.push(fn);
    this.preHooks.set(event, list);
    return this;
  }
  /**
   * Register a Mongoose-style `post` middleware hook.
   */
  post(event, fn) {
    const list = this.postHooks.get(event) ?? [];
    list.push(fn);
    this.postHooks.set(event, list);
    return this;
  }
  /**
   * Apply a Mongoose-style schema plugin function.
   */
  plugin(fn, options) {
    fn(this, options);
    return this;
  }
  /**
   * Run pre hooks for an event (supports both async functions and `next()` callbacks).
   */
  async runPreHooks(event, context) {
    const hooks = this.preHooks.get(event);
    if (!hooks || hooks.length === 0) return;
    for (const fn of hooks) {
      if (fn.length >= 1) {
        await new Promise((resolve, reject) => {
          let settled = false;
          const next = (err) => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve();
          };
          try {
            const ret = fn.call(context, next);
            if (ret && typeof ret.then === "function") {
              ret.then(
                () => next(),
                (e) => next(e instanceof Error ? e : new Error(String(e)))
              );
            }
          } catch (e) {
            next(e instanceof Error ? e : new Error(String(e)));
          }
        });
      } else {
        await fn.call(context);
      }
    }
  }
  /**
   * Run post hooks for an event.
   */
  async runPostHooks(event, context, docOrResult) {
    const hooks = this.postHooks.get(event);
    if (!hooks || hooks.length === 0) return;
    for (const fn of hooks) {
      if (fn.length >= 2) {
        await new Promise((resolve, reject) => {
          let settled = false;
          const next = (err) => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve();
          };
          try {
            const ret = fn.call(context, docOrResult, next);
            if (ret && typeof ret.then === "function") {
              ret.then(
                () => next(),
                (e) => next(e instanceof Error ? e : new Error(String(e)))
              );
            }
          } catch (e) {
            next(e instanceof Error ? e : new Error(String(e)));
          }
        });
      } else {
        await fn.call(context, docOrResult);
      }
    }
  }
  /**
   * Synchronously validate & coerce a plain object using the underlying Zod schema.
   */
  validateSync(data, modelName) {
    const input = { ...data };
    for (const [alias, targetPath] of Object.entries(this.compiled.aliases)) {
      if (alias in input && !(targetPath in input)) {
        input[targetPath] = input[alias];
        delete input[alias];
      }
    }
    const result = this.compiled.zodSchema.safeParse(input);
    if (!result.success) {
      throw KitValidationError.fromZodError(result.error, modelName, input);
    }
    return result.data;
  }
  /**
   * Async validation wrapper (compatible with Mongoose `validate()`).
   */
  async validate(data, modelName) {
    return this.validateSync(data, modelName);
  }
};

// src/security/access-control.ts
var import_node_crypto7 = __toESM(require("crypto"));
var DEFAULT_ROLE_PERMS = {
  admin: ["read", "write", "delete", "admin", "backup", "restore", "sync", "migrate"],
  operator: ["read", "write", "delete", "backup", "sync"],
  reader: ["read"],
  writer: ["read", "write"]
};
var AccessController = class {
  enabled = false;
  currentPrincipal = null;
  rolePermissions = /* @__PURE__ */ new Map();
  constructor(options) {
    for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMS)) {
      this.rolePermissions.set(role, new Set(perms));
    }
    if (options?.roles) {
      for (const [role, perms] of Object.entries(options.roles)) {
        this.rolePermissions.set(role, new Set(perms));
      }
    }
    if (options?.enabled) this.enabled = true;
    if (options?.principal) this.currentPrincipal = options.principal;
  }
  enable(principal) {
    this.enabled = true;
    if (principal) this.currentPrincipal = principal;
  }
  disable() {
    this.enabled = false;
  }
  setPrincipal(principal) {
    this.currentPrincipal = principal;
  }
  getPrincipal() {
    return this.currentPrincipal;
  }
  defineRole(role, permissions) {
    this.rolePermissions.set(role, new Set(permissions));
  }
  hasPermission(action) {
    if (!this.enabled) return true;
    if (!this.currentPrincipal) return false;
    if (this.currentPrincipal.permissions?.includes(action)) return true;
    for (const role of this.currentPrincipal.roles) {
      const perms = this.rolePermissions.get(role);
      if (perms?.has(action) || perms?.has("admin")) return true;
    }
    return false;
  }
  assertPermission(action, resource) {
    if (!this.hasPermission(action)) {
      throw new KitAccessDeniedError(action, resource);
    }
  }
};
var AUDIT_PREFIX = "audit:";
var AUDIT_META_KEY = "meta:audit:seq";
function padSeq(n) {
  return String(n).padStart(16, "0");
}
function computeAuditHash(entry) {
  return import_node_crypto7.default.createHash("sha256").update(JSON.stringify(entry)).digest("hex");
}
var AuditLogger = class {
  getEngine;
  getActor;
  constructor(getEngine, getActor) {
    this.getEngine = getEngine;
    this.getActor = getActor ?? (() => "system");
  }
  record(action, status = "success", details, target) {
    const engine = this.getEngine();
    const rawMeta = engine.get(AUDIT_META_KEY);
    let seq = 1;
    let prevHash = "GENESIS";
    if (rawMeta) {
      try {
        const parsed = JSON.parse(rawMeta);
        seq = parsed.seq + 1;
        prevHash = parsed.hash;
      } catch {
      }
    }
    const base = {
      seq,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      actor: this.getActor(),
      action,
      target,
      status,
      details,
      prevHash
    };
    const hash = computeAuditHash(base);
    const full = { ...base, hash };
    engine.batch([
      { type: "put", key: `${AUDIT_PREFIX}${padSeq(seq)}`, value: JSON.stringify(full) },
      { type: "put", key: AUDIT_META_KEY, value: JSON.stringify({ seq, hash }) }
    ]);
    return full;
  }
  list(options = {}) {
    const entries = this.getEngine().scan({
      prefix: AUDIT_PREFIX,
      reverse: options.reverse
    });
    const parsed = entries.map((e) => JSON.parse(e.value)).filter((a) => !options.action || a.action === options.action);
    if (options.limit !== void 0 && options.limit >= 0) {
      return parsed.slice(0, options.limit);
    }
    return parsed;
  }
  /**
   * Verify tamper-evidence of the entire audit hash chain.
   */
  verifyChain() {
    const entries = this.list({ reverse: false });
    let expectedPrev = "GENESIS";
    for (const entry of entries) {
      if (entry.prevHash !== expectedPrev) {
        return { valid: false, entriesChecked: entries.length, brokenAtSeq: entry.seq };
      }
      const { hash, ...base } = entry;
      const expectedHash = computeAuditHash(base);
      if (hash !== expectedHash) {
        return { valid: false, entriesChecked: entries.length, brokenAtSeq: entry.seq };
      }
      expectedPrev = hash;
    }
    return { valid: true, entriesChecked: entries.length };
  }
};
function validateExternalTlsUrl(urlStr, options = {}) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new KitDBError("Invalid external database connection URL", "KITDB_INVALID_URL");
  }
  const protocol = parsed.protocol.replace(/:$/, "").toLowerCase();
  const params = parsed.searchParams;
  const sslMode = (params.get("sslmode") ?? "").toLowerCase();
  const tlsParam = (params.get("tls") ?? params.get("ssl") ?? "").toLowerCase();
  const tlsEnabled = protocol === "mongodb+srv" || tlsParam === "true" || tlsParam === "1" || ["require", "verify-ca", "verify-full"].includes(sslMode);
  if (options.requireTls && !tlsEnabled) {
    throw new KitDBError(
      `TLS is required for external connection (${protocol}://${parsed.host}), but TLS is not enabled in URL`,
      "KITDB_TLS_REQUIRED"
    );
  }
  if (params.get("tlsAllowInvalidCertificates") === "true" && options.requireTls) {
    throw new KitDBError(
      "TLS certificate verification cannot be disabled when requireTls is true",
      "KITDB_TLS_INSECURE"
    );
  }
  const redacted = new URL(urlStr);
  if (redacted.password) redacted.password = "***";
  return { protocol, tlsEnabled, redactedUrl: redacted.toString() };
}

// src/security/auth.ts
var import_node_crypto8 = __toESM(require("crypto"));
var import_node_fs7 = __toESM(require("fs"));
var import_node_path7 = __toESM(require("path"));
var SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
function hashPassword(password, options = {}) {
  const salt = import_node_crypto8.default.randomBytes(16);
  const input = options.pepper ? `${password}\0${options.pepper}` : password;
  const derived = import_node_crypto8.default.scryptSync(input, salt, 64, SCRYPT_PARAMS);
  return `scrypt$v1$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${derived.toString("hex")}`;
}
function verifyPassword(password, encodedHash, options = {}) {
  const parts = encodedHash.split("$");
  if (parts.length !== 7 || parts[0] !== "scrypt" || parts[1] !== "v1") {
    return false;
  }
  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  const salt = Buffer.from(parts[5], "hex");
  const expected = Buffer.from(parts[6], "hex");
  const input = options.pepper ? `${password}\0${options.pepper}` : password;
  const actual = import_node_crypto8.default.scryptSync(input, salt, expected.length, { N, r, p });
  if (actual.length !== expected.length) return false;
  return import_node_crypto8.default.timingSafeEqual(actual, expected);
}
function derivePurposeKeys(masterDek, keyId = "v1") {
  const derive = (info) => Buffer.from(
    import_node_crypto8.default.hkdfSync("sha256", masterDek, Buffer.from(keyId, "utf8"), Buffer.from(info, "utf8"), 32)
  );
  const databaseKey = derive("kitdb:purpose:database:v1");
  const objectKey = derive("kitdb:purpose:object:v1");
  const backupKey = derive("kitdb:purpose:backup:v1");
  const jwtKey = derive("kitdb:purpose:jwt:v1");
  const fieldKey = derive("kitdb:purpose:field:v1");
  return {
    keyId,
    databaseKey,
    objectKey,
    backupKey,
    jwtKey,
    fieldKey,
    zeroize() {
      databaseKey.fill(0);
      objectKey.fill(0);
      backupKey.fill(0);
      jwtKey.fill(0);
      fieldKey.fill(0);
    }
  };
}
function wrapDek(dek, secret) {
  const salt = import_node_crypto8.default.randomBytes(16);
  const kek = import_node_crypto8.default.scryptSync(secret, salt, 32, SCRYPT_PARAMS);
  const iv = import_node_crypto8.default.randomBytes(12);
  const cipher = import_node_crypto8.default.createCipheriv("aes-256-gcm", kek, iv);
  const ciphertext = Buffer.concat([cipher.update(dek), cipher.final()]);
  const authTag = cipher.getAuthTag();
  kek.fill(0);
  return {
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    ciphertext: ciphertext.toString("hex")
  };
}
function unwrapDek(blob, secret) {
  const salt = Buffer.from(blob.salt, "hex");
  const kek = import_node_crypto8.default.scryptSync(secret, salt, 32, SCRYPT_PARAMS);
  try {
    const decipher = import_node_crypto8.default.createDecipheriv(
      "aes-256-gcm",
      kek,
      Buffer.from(blob.iv, "hex")
    );
    decipher.setAuthTag(Buffer.from(blob.authTag, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(blob.ciphertext, "hex")),
      decipher.final()
    ]);
  } finally {
    kek.fill(0);
  }
}
var LocalAuthVault = class {
  vaultPath;
  constructor(dbPath) {
    this.vaultPath = import_node_path7.default.join(import_node_path7.default.resolve(dbPath), "kitdb.vault.json");
  }
  exists() {
    return import_node_fs7.default.existsSync(this.vaultPath);
  }
  /**
   * Initialize a brand-new vault or unlock an existing vault with username/password.
   * Returns purpose-separated encryption keys (plus `recoveryKey` on first creation).
   */
  initializeOrUnlock(creds) {
    if (!creds.username || !creds.password) {
      throw new KitAccessDeniedError("unlock", "local-database");
    }
    if (!this.exists()) {
      import_node_fs7.default.mkdirSync(import_node_path7.default.dirname(this.vaultPath), { recursive: true });
      const masterDek2 = import_node_crypto8.default.randomBytes(32);
      const recoveryKey = `kitrec_${import_node_crypto8.default.randomBytes(24).toString("hex")}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const vault2 = {
        version: 1,
        username: creds.username,
        keyId: "v1",
        passwordHash: hashPassword(creds.password),
        wrappedByPassword: wrapDek(masterDek2, creds.password),
        wrappedByRecovery: wrapDek(masterDek2, recoveryKey),
        createdAt: now,
        updatedAt: now
      };
      import_node_fs7.default.writeFileSync(this.vaultPath, JSON.stringify(vault2, null, 2), {
        encoding: "utf8",
        mode: 384
      });
      const keys2 = derivePurposeKeys(masterDek2, vault2.keyId);
      masterDek2.fill(0);
      return { keys: keys2, created: true, recoveryKey };
    }
    const vault = JSON.parse(
      import_node_fs7.default.readFileSync(this.vaultPath, "utf8")
    );
    if (vault.username !== creds.username || !verifyPassword(creds.password, vault.passwordHash)) {
      throw new KitAccessDeniedError("unlock", "Invalid database credentials");
    }
    let masterDek;
    try {
      masterDek = unwrapDek(vault.wrappedByPassword, creds.password);
    } catch {
      throw new KitAccessDeniedError("unlock", "Failed to unwrap database key");
    }
    const keys = derivePurposeKeys(masterDek, vault.keyId);
    masterDek.fill(0);
    return { keys, created: false };
  }
  /**
   * Unlock the local database using the recovery key (e.g., if password was lost).
   */
  unlockWithRecoveryKey(recoveryKey) {
    if (!this.exists()) {
      throw new KitDBError("Auth vault does not exist", "KITDB_VAULT_MISSING");
    }
    const vault = JSON.parse(
      import_node_fs7.default.readFileSync(this.vaultPath, "utf8")
    );
    let masterDek;
    try {
      masterDek = unwrapDek(vault.wrappedByRecovery, recoveryKey);
    } catch {
      throw new KitAccessDeniedError("unlock", "Invalid recovery key");
    }
    const keys = derivePurposeKeys(masterDek, vault.keyId);
    masterDek.fill(0);
    return keys;
  }
  /**
   * Re-wrap the Master DEK under a new password without needing to re-encrypt the database.
   */
  changePassword(username, currentPassword, newPassword) {
    if (!this.exists()) {
      throw new KitDBError("Auth vault does not exist", "KITDB_VAULT_MISSING");
    }
    const vault = JSON.parse(
      import_node_fs7.default.readFileSync(this.vaultPath, "utf8")
    );
    if (vault.username !== username || !verifyPassword(currentPassword, vault.passwordHash)) {
      throw new KitAccessDeniedError("changePassword", "Invalid current credentials");
    }
    const masterDek = unwrapDek(vault.wrappedByPassword, currentPassword);
    try {
      vault.passwordHash = hashPassword(newPassword);
      vault.wrappedByPassword = wrapDek(masterDek, newPassword);
      vault.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      import_node_fs7.default.writeFileSync(this.vaultPath, JSON.stringify(vault, null, 2), {
        encoding: "utf8",
        mode: 384
      });
    } finally {
      masterDek.fill(0);
    }
  }
};
var SENSITIVE_JWT_KEYS = /* @__PURE__ */ new Set([
  "password",
  "passwordHash",
  "secret",
  "privateKey",
  "encryptionKey",
  "recoveryKey"
]);
function b64urlEncode(buf) {
  return Buffer.from(buf).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function b64urlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - padded.length % 4) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}
var KitJwt = class {
  signingKey;
  constructor(signingKey) {
    this.signingKey = Buffer.isBuffer(signingKey) ? Buffer.from(signingKey) : import_node_crypto8.default.createHash("sha256").update(signingKey).digest();
  }
  sign(payload, options) {
    for (const k of Object.keys(payload)) {
      if (SENSITIVE_JWT_KEYS.has(k)) {
        throw new KitDBError(
          `Sensitive field "${k}" must not be placed inside a JWT payload`,
          "KITDB_JWT_UNSAFE_PAYLOAD"
        );
      }
    }
    if (!Number.isFinite(options.expiresInSeconds) || options.expiresInSeconds <= 0) {
      throw new KitDBError(
        "JWT expiresInSeconds must be a positive number",
        "KITDB_JWT_INVALID_EXP"
      );
    }
    const nowSec = Math.floor(Date.now() / 1e3);
    const fullPayload = {
      ...payload,
      iat: nowSec,
      exp: nowSec + Math.floor(options.expiresInSeconds)
    };
    if (options.subject) fullPayload.sub = options.subject;
    if (options.issuer) fullPayload.iss = options.issuer;
    const headerPart = b64urlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payloadPart = b64urlEncode(JSON.stringify(fullPayload));
    const signingInput = `${headerPart}.${payloadPart}`;
    const sig = import_node_crypto8.default.createHmac("sha256", this.signingKey).update(signingInput).digest();
    return `${signingInput}.${b64urlEncode(sig)}`;
  }
  verify(token) {
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new KitAccessDeniedError("jwt.verify", "Malformed JWT");
    }
    const [headerPart, payloadPart, sigPart] = parts;
    let header;
    try {
      header = JSON.parse(b64urlDecode(headerPart).toString("utf8"));
    } catch {
      throw new KitAccessDeniedError("jwt.verify", "Invalid JWT header");
    }
    if (header.alg !== "HS256") {
      throw new KitAccessDeniedError(
        "jwt.verify",
        `Unsupported or rejected JWT algorithm: ${String(header.alg)}`
      );
    }
    const expectedSig = import_node_crypto8.default.createHmac("sha256", this.signingKey).update(`${headerPart}.${payloadPart}`).digest();
    const actualSig = b64urlDecode(sigPart);
    if (actualSig.length !== expectedSig.length || !import_node_crypto8.default.timingSafeEqual(actualSig, expectedSig)) {
      throw new KitAccessDeniedError("jwt.verify", "Invalid JWT signature");
    }
    const payload = JSON.parse(
      b64urlDecode(payloadPart).toString("utf8")
    );
    if (typeof payload.exp !== "number") {
      throw new KitAccessDeniedError("jwt.verify", "JWT missing exp claim");
    }
    if (Math.floor(Date.now() / 1e3) >= payload.exp) {
      throw new KitAccessDeniedError("jwt.verify", "JWT expired");
    }
    return payload;
  }
};

// src/storage/object-storage.ts
var import_node_crypto9 = __toESM(require("crypto"));
var import_node_fs8 = __toESM(require("fs"));
var import_node_path8 = __toESM(require("path"));
var import_node_stream = require("stream");

// src/storage/media.ts
function detectFileSignature(buf) {
  if (buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
    return { mimeType: "image/jpeg", extension: ".jpg", category: "image" };
  }
  if (buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return { mimeType: "image/png", extension: ".png", category: "image" };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mimeType: "image/webp", extension: ".webp", category: "image" };
  }
  if (buf.length >= 6 && (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a")) {
    return { mimeType: "image/gif", extension: ".gif", category: "image" };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mimeType: "application/pdf", extension: ".pdf", category: "pdf" };
  }
  if (buf.length >= 4 && buf[0] === 26 && buf[1] === 69 && buf[2] === 223 && buf[3] === 163) {
    return { mimeType: "video/webm", extension: ".webm", category: "video" };
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").toLowerCase();
    if (brand === "qt  ") {
      return { mimeType: "video/quicktime", extension: ".mov", category: "video" };
    }
    return { mimeType: "video/mp4", extension: ".mp4", category: "video" };
  }
  return {
    mimeType: "application/octet-stream",
    extension: ".bin",
    category: "binary"
  };
}
function stripJpegMetadata(buf) {
  if (buf.length < 4 || buf[0] !== 255 || buf[1] !== 216) return buf;
  const chunks = [buf.subarray(0, 2)];
  let pos = 2;
  while (pos + 1 < buf.length) {
    if (buf[pos] !== 255) break;
    const marker = buf[pos + 1];
    if (marker === 218) {
      chunks.push(buf.subarray(pos));
      return Buffer.concat(chunks);
    }
    if (marker === 217) {
      chunks.push(buf.subarray(pos, pos + 2));
      return Buffer.concat(chunks);
    }
    if (pos + 4 > buf.length) break;
    const segLen = buf.readUInt16BE(pos + 2);
    const segEnd = pos + 2 + segLen;
    if (segEnd > buf.length || segLen < 2) break;
    const isSensitiveMeta = marker === 225 || marker === 237 || marker === 254;
    if (!isSensitiveMeta) {
      chunks.push(buf.subarray(pos, segEnd));
    }
    pos = segEnd;
  }
  return Buffer.concat(chunks);
}
function stripPngMetadata(buf) {
  if (buf.length < 8) return buf;
  const out = [buf.subarray(0, 8)];
  let pos = 8;
  const dropTypes = /* @__PURE__ */ new Set(["tEXt", "iTXt", "zTXt", "eXIf"]);
  while (pos + 12 <= buf.length) {
    const dataLen = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const totalLen = 12 + dataLen;
    if (pos + totalLen > buf.length) break;
    if (!dropTypes.has(type)) {
      out.push(buf.subarray(pos, pos + totalLen));
    }
    pos += totalLen;
    if (type === "IEND") break;
  }
  return Buffer.concat(out);
}
function stripWebpMetadata(buf) {
  if (buf.length < 12) return buf;
  const chunks = [];
  let pos = 12;
  const dropFourCC = /* @__PURE__ */ new Set(["EXIF", "XMP "]);
  while (pos + 8 <= buf.length) {
    const fourCC = buf.subarray(pos, pos + 4).toString("ascii");
    const size = buf.readUInt32LE(pos + 4);
    const padded = size + size % 2;
    const end = Math.min(buf.length, pos + 8 + padded);
    if (!dropFourCC.has(fourCC)) {
      chunks.push(buf.subarray(pos, end));
    }
    pos = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length + 4, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, body]);
}
async function trySharpConvert(input, opts) {
  try {
    const modName = "sharp";
    const sharpMod = await import(modName);
    sharpMod.default.block({
  operation: ["VipsForeignLoadSvg"]
});
    const sharpFn = sharpMod.default ?? sharpMod;
    if (typeof sharpFn !== "function") return null;
    const minQuality = opts.minQuality ?? 40;
    let currentQuality = opts.quality;
    while (true) {
      let pipeline = sharpFn(input);
      if (opts.maxWidth || opts.maxHeight) {
        pipeline = pipeline.resize(opts.maxWidth, opts.maxHeight, {
          fit: "inside",
          withoutEnlargement: true
        });
      }
      const outBuf = opts.format === "webp" ? await pipeline.webp({ quality: currentQuality, lossless: opts.lossless }).toBuffer() : await pipeline.toBuffer();
      if (opts.maxSizeBytes && outBuf.length > opts.maxSizeBytes) {
        if (currentQuality - 10 >= minQuality && opts.format === "webp" && !opts.lossless) {
          currentQuality -= 10;
          continue;
        }
        throw new KitDBError(
          `Image output size (${outBuf.length} bytes) exceeds maxSizeBytes (${opts.maxSizeBytes}) even at minimum acceptable quality (${minQuality})`,
          "KITDB_IMAGE_SIZE_EXCEEDED"
        );
      }
      let thumbnail;
      if (opts.generateThumbnail) {
        const thumbPipe = sharpFn(input).resize(
          opts.thumbnailWidth ?? 320,
          void 0,
          { fit: "inside", withoutEnlargement: true }
        );
        const thumbBuf = await thumbPipe.webp({ quality: 75 }).toBuffer();
        thumbnail = {
          data: thumbBuf,
          mimeType: "image/webp",
          extension: ".webp"
        };
      }
      return {
        data: outBuf,
        mimeType: opts.format === "webp" ? "image/webp" : detectFileSignature(outBuf).mimeType,
        extension: opts.format === "webp" ? ".webp" : detectFileSignature(outBuf).extension,
        strippedMetadata: true,
        converted: opts.format === "webp",
        thumbnail
      };
    }
  } catch (err) {
    if (err instanceof KitDBError) throw err;
    return null;
  }
}
async function processImageBuffer(input, config = {}) {
  const detected = detectFileSignature(input);
  if (detected.category !== "image") {
    throw new KitDBError(
      `Expected valid image signature, got ${detected.mimeType}`,
      "KITDB_INVALID_IMAGE"
    );
  }
  const normalized = {
    ...config,
    format: config.format ?? "webp",
    quality: config.quality ?? 82,
    lossless: config.lossless ?? false,
    stripMetadata: config.stripMetadata ?? true,
    generateThumbnail: config.generateThumbnail ?? false
  };
  if (normalized.processor) {
    return normalized.processor(input, detected, normalized);
  }
  const sharpResult = await trySharpConvert(input, normalized);
  if (sharpResult) {
    return sharpResult;
  }
  let cleaned = input;
  let stripped = false;
  if (normalized.stripMetadata) {
    if (detected.mimeType === "image/jpeg") {
      cleaned = stripJpegMetadata(input);
      stripped = true;
    } else if (detected.mimeType === "image/png") {
      cleaned = stripPngMetadata(input);
      stripped = true;
    } else if (detected.mimeType === "image/webp") {
      cleaned = stripWebpMetadata(input);
      stripped = true;
    }
  }
  if (normalized.maxSizeBytes && cleaned.length > normalized.maxSizeBytes) {
    throw new KitDBError(
      `Image size (${cleaned.length} bytes) exceeds maxSizeBytes (${normalized.maxSizeBytes}) at acceptable quality`,
      "KITDB_IMAGE_SIZE_EXCEEDED"
    );
  }
  return {
    data: cleaned,
    mimeType: detected.mimeType,
    extension: detected.extension,
    strippedMetadata: stripped,
    converted: detected.mimeType === "image/webp"
  };
}

// src/storage/object-storage.ts
function sha256Hex3(buf) {
  return import_node_crypto9.default.createHash("sha256").update(buf).digest("hex");
}
function safeBucketName(name) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
    throw new KitDBError(
      `Invalid bucket name "${name}". Use 1-64 alphanumeric, dash, or underscore characters.`,
      "KITDB_INVALID_BUCKET"
    );
  }
  return name;
}
var ObjectBucket = class {
  name;
  manager;
  constructor(manager, name) {
    this.manager = manager;
    this.name = safeBucketName(name);
  }
  async upload(input, options = {}) {
    return this.manager.uploadToBucket(this.name, input, options);
  }
  async get(objectId) {
    return this.manager.getFromBucket(this.name, objectId);
  }
  /**
   * Byte-range / streaming reader for videos (MP4/MOV/WebM), PDFs, and large files.
   */
  createReadStream(objectId, range) {
    return this.manager.createReadStream(this.name, objectId, range);
  }
  async head(objectId) {
    return this.manager.headObject(this.name, objectId);
  }
  async delete(objectId) {
    return this.manager.deleteFromBucket(this.name, objectId);
  }
  async list() {
    return this.manager.listBucket(this.name);
  }
  ref(objectId) {
    return { bucket: this.name, objectId };
  }
};
var ObjectStorageManager = class {
  provider;
  rootPath;
  imageConfig;
  keyRing;
  backupDest = null;
  backupConfig;
  constructor(config) {
    this.provider = config.provider ?? "local";
    this.rootPath = import_node_path8.default.resolve(config.path ?? "./kitdb-data/objects");
    this.imageConfig = {
      format: "webp",
      quality: 82,
      generateThumbnail: false,
      stripMetadata: true,
      ...config.images
    };
    this.keyRing = config.encryption ? config.encryption instanceof KeyRing ? config.encryption : new KeyRing(config.encryption) : null;
    if (config.backup) {
      validateObjectBackupConfig(config.backup);
      this.backupConfig = config.backup;
      this.backupDest = createObjectBackupDestination(config.backup);
    }
    import_node_fs8.default.mkdirSync(this.rootPath, { recursive: true });
  }
  setKeyRing(keyRing) {
    this.keyRing = keyRing;
  }
  hasBackupDestination() {
    return this.backupDest !== null;
  }
  getBackupProvider() {
    return this.backupConfig?.provider ?? null;
  }
  bucket(name) {
    return new ObjectBucket(this, name);
  }
  bucketDir(bucket) {
    return import_node_path8.default.join(this.rootPath, safeBucketName(bucket));
  }
  metaPath(bucket, objectId) {
    return import_node_path8.default.join(this.bucketDir(bucket), `${objectId}.meta.json`);
  }
  dataPath(bucket, objectId, ext) {
    return import_node_path8.default.join(this.bucketDir(bucket), `${objectId}${ext}`);
  }
  async uploadToBucket(bucket, input, options = {}) {
    const safeBucket = safeBucketName(bucket);
    const dir = this.bucketDir(safeBucket);
    import_node_fs8.default.mkdirSync(dir, { recursive: true });
    let rawBuf;
    let originalName = options.originalName;
    if (typeof input === "string") {
      if (!import_node_fs8.default.existsSync(input)) {
        throw new KitDBError(`File not found: ${input}`, "KITDB_FILE_NOT_FOUND");
      }
      rawBuf = import_node_fs8.default.readFileSync(input);
      originalName = originalName ?? import_node_path8.default.basename(input);
    } else {
      rawBuf = Buffer.isBuffer(input) ? input : Buffer.from(input);
    }
    const detected = detectFileSignature(rawBuf);
    let finalBuf = rawBuf;
    let finalMime = detected.mimeType;
    let finalExt = detected.extension;
    let thumbnailObjectId;
    if (detected.category === "image" && options.processImage !== false) {
      const processed = await processImageBuffer(rawBuf, this.imageConfig);
      finalBuf = processed.data;
      finalMime = processed.mimeType;
      finalExt = processed.extension;
      if (processed.thumbnail) {
        const thumbMeta = await this.uploadToBucket(
          safeBucket,
          processed.thumbnail.data,
          {
            originalName: originalName ? `thumb_${originalName}` : "thumbnail.webp",
            processImage: false,
            encrypt: options.encrypt
          }
        );
        thumbnailObjectId = thumbMeta.objectId;
      }
    }
    const objectId = options.objectId ?? `obj_${import_node_crypto9.default.randomBytes(12).toString("hex")}`;
    const checksum = sha256Hex3(finalBuf);
    const shouldEncrypt = options.encrypt !== void 0 ? options.encrypt : this.keyRing !== null;
    let storedBuf = finalBuf;
    let encryptionEnvelope;
    if (shouldEncrypt) {
      if (!this.keyRing) {
        throw new KitDBError(
          "Object encryption requested, but no object encryption key is configured",
          "KITDB_CRYPTO_ERROR"
        );
      }
      const enc = encryptBuffer(finalBuf, this.keyRing);
      storedBuf = enc.ciphertext;
      encryptionEnvelope = {
        algorithm: "aes-256-gcm",
        keyId: enc.keyId,
        iv: enc.iv,
        authTag: enc.authTag
      };
    }
    const targetFile = this.dataPath(
      safeBucket,
      objectId,
      shouldEncrypt ? `${finalExt}.enc` : finalExt
    );
    const tmpFile = `${targetFile}.tmp`;
    import_node_fs8.default.writeFileSync(tmpFile, storedBuf);
    import_node_fs8.default.renameSync(tmpFile, targetFile);
    const prevMeta = await this.headObject(safeBucket, objectId);
    const metadata = {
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
      storageLocation: import_node_path8.default.relative(this.rootPath, targetFile),
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      version: prevMeta ? prevMeta.version + 1 : 1,
      syncState: this.backupDest ? "pending" : "local",
      thumbnailObjectId
    };
    const metaFile = this.metaPath(safeBucket, objectId);
    import_node_fs8.default.writeFileSync(metaFile, JSON.stringify(metadata, null, 2), "utf8");
    return metadata;
  }
  async headObject(bucket, objectId) {
    const mf = this.metaPath(bucket, objectId);
    if (!import_node_fs8.default.existsSync(mf)) return null;
    return JSON.parse(import_node_fs8.default.readFileSync(mf, "utf8"));
  }
  async getFromBucket(bucket, objectId) {
    const metadata = await this.headObject(bucket, objectId);
    if (!metadata) return null;
    const fullPath = import_node_path8.default.join(this.rootPath, metadata.storageLocation);
    if (!import_node_fs8.default.existsSync(fullPath)) {
      return null;
    }
    let buf = import_node_fs8.default.readFileSync(fullPath);
    if (metadata.encrypted) {
      if (!this.keyRing || !metadata.encryptionEnvelope) {
        throw new KitDBError(
          `Object "${objectId}" is encrypted; cannot decrypt without object key`,
          "KITDB_CRYPTO_ERROR"
        );
      }
      buf = decryptBuffer(buf, this.keyRing, metadata.encryptionEnvelope);
    }
    if (sha256Hex3(buf) !== metadata.checksum) {
      throw new KitDBError(
        `Checksum mismatch for object "${bucket}/${objectId}" (possible corruption)`,
        "KITDB_OBJECT_CORRUPT"
      );
    }
    return { metadata, data: buf };
  }
  createReadStream(bucket, objectId, range) {
    const mf = this.metaPath(bucket, objectId);
    if (!import_node_fs8.default.existsSync(mf)) {
      throw new KitDBError(
        `Object "${bucket}/${objectId}" not found`,
        "KITDB_OBJECT_NOT_FOUND"
      );
    }
    const metadata = JSON.parse(import_node_fs8.default.readFileSync(mf, "utf8"));
    const fullPath = import_node_path8.default.join(this.rootPath, metadata.storageLocation);
    if (!import_node_fs8.default.existsSync(fullPath)) {
      throw new KitDBError(
        `Object payload missing for "${bucket}/${objectId}"`,
        "KITDB_OBJECT_NOT_FOUND"
      );
    }
    const totalSize = metadata.size;
    const start = Math.max(0, range?.start ?? 0);
    const end = Math.min(totalSize - 1, range?.end ?? totalSize - 1);
    if (!metadata.encrypted) {
      const stream = import_node_fs8.default.createReadStream(fullPath, { start, end });
      return { stream, metadata, start, end };
    }
    if (!this.keyRing || !metadata.encryptionEnvelope) {
      throw new KitDBError(
        `Object "${objectId}" is encrypted; cannot stream without object key`,
        "KITDB_CRYPTO_ERROR"
      );
    }
    const decrypted = decryptBuffer(
      import_node_fs8.default.readFileSync(fullPath),
      this.keyRing,
      metadata.encryptionEnvelope
    );
    const slice = decrypted.subarray(start, end + 1);
    return { stream: import_node_stream.Readable.from([slice]), metadata, start, end };
  }
  async deleteFromBucket(bucket, objectId) {
    const metadata = await this.headObject(bucket, objectId);
    if (!metadata) return false;
    const fullPath = import_node_path8.default.join(this.rootPath, metadata.storageLocation);
    if (import_node_fs8.default.existsSync(fullPath)) import_node_fs8.default.unlinkSync(fullPath);
    const mf = this.metaPath(bucket, objectId);
    if (import_node_fs8.default.existsSync(mf)) import_node_fs8.default.unlinkSync(mf);
    if (this.backupDest) {
      try {
        await this.backupDest.delete(metadata.storageLocation);
        await this.backupDest.delete(
          import_node_path8.default.join(metadata.bucket, `${metadata.objectId}.meta.json`)
        );
      } catch {
      }
    }
    return true;
  }
  async listBucket(bucket) {
    const dir = this.bucketDir(bucket);
    if (!import_node_fs8.default.existsSync(dir)) return [];
    const results = [];
    for (const file of import_node_fs8.default.readdirSync(dir)) {
      if (!file.endsWith(".meta.json")) continue;
      try {
        results.push(
          JSON.parse(
            import_node_fs8.default.readFileSync(import_node_path8.default.join(dir, file), "utf8")
          )
        );
      } catch {
      }
    }
    return results;
  }
  async listAllObjects() {
    if (!import_node_fs8.default.existsSync(this.rootPath)) return [];
    const all = [];
    for (const entry of import_node_fs8.default.readdirSync(this.rootPath)) {
      const full = import_node_path8.default.join(this.rootPath, entry);
      if (import_node_fs8.default.statSync(full).isDirectory()) {
        all.push(...await this.listBucket(entry));
      }
    }
    return all;
  }
  /**
   * Independent object backup worker pass: uploads pending/failed objects,
   * verifies checksums on the backup destination, and updates object syncState.
   */
  async runObjectBackup() {
    if (!this.backupDest) {
      return { uploaded: 0, verified: 0, failed: 0, errors: [] };
    }
    const all = await this.listAllObjects();
    const pending = all.filter((m) => m.syncState !== "available");
    let uploaded = 0;
    let verified = 0;
    let failed = 0;
    const errors = [];
    for (const meta of pending) {
      const localFile = import_node_path8.default.join(this.rootPath, meta.storageLocation);
      if (!import_node_fs8.default.existsSync(localFile)) {
        failed++;
        errors.push({ objectId: meta.objectId, error: "Local object payload missing" });
        continue;
      }
      try {
        const storedBuf = import_node_fs8.default.readFileSync(localFile);
        const storedSha = sha256Hex3(storedBuf);
        await this.backupDest.put(meta.storageLocation, storedBuf, storedSha);
        uploaded++;
        const ok = await this.backupDest.verify(meta.storageLocation, storedSha);
        if (!ok) {
          throw new Error("Remote object checksum verification failed");
        }
        verified++;
        meta.syncState = "available";
        delete meta.lastSyncError;
        const metaBuf = Buffer.from(JSON.stringify(meta, null, 2), "utf8");
        await this.backupDest.put(
          import_node_path8.default.join(meta.bucket, `${meta.objectId}.meta.json`),
          metaBuf,
          sha256Hex3(metaBuf)
        );
        import_node_fs8.default.writeFileSync(
          this.metaPath(meta.bucket, meta.objectId),
          metaBuf,
          "utf8"
        );
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push({ objectId: meta.objectId, error: msg });
        meta.syncState = "failed";
        meta.lastSyncError = msg;
        import_node_fs8.default.writeFileSync(
          this.metaPath(meta.bucket, meta.objectId),
          JSON.stringify(meta, null, 2),
          "utf8"
        );
      }
    }
    return { uploaded, verified, failed, errors };
  }
  /**
   * Restore a missing local object from the configured object backup destination.
   */
  async restoreObjectFromBackup(bucket, objectId) {
    if (!this.backupDest) return null;
    const metaKey = import_node_path8.default.join(safeBucketName(bucket), `${objectId}.meta.json`);
    const metaBuf = await this.backupDest.get(metaKey);
    if (!metaBuf) return null;
    const meta = JSON.parse(metaBuf.toString("utf8"));
    const payload = await this.backupDest.get(meta.storageLocation);
    if (!payload) return null;
    const localFile = import_node_path8.default.join(this.rootPath, meta.storageLocation);
    import_node_fs8.default.mkdirSync(import_node_path8.default.dirname(localFile), { recursive: true });
    import_node_fs8.default.writeFileSync(localFile, payload);
    import_node_fs8.default.writeFileSync(this.metaPath(bucket, objectId), metaBuf);
    return meta;
  }
  /**
   * Coordinate database document object references (`{ bucket, objectId }`) with object storage.
   */
  async verifyReferences(refs) {
    const missing = [];
    const pendingBackup = [];
    const failedBackup = [];
    for (const ref of refs) {
      const meta = await this.headObject(ref.bucket, ref.objectId);
      if (!meta) {
        missing.push(ref);
        continue;
      }
      const localFile = import_node_path8.default.join(this.rootPath, meta.storageLocation);
      if (!import_node_fs8.default.existsSync(localFile)) {
        missing.push(ref);
        continue;
      }
      if (meta.syncState === "pending") pendingBackup.push(ref);
      if (meta.syncState === "failed") failedBackup.push(ref);
    }
    return {
      ok: missing.length === 0,
      checked: refs.length,
      missing,
      pendingBackup,
      failedBackup
    };
  }
};

// src/sync/adapters/filesystem-adapter.ts
var import_node_crypto10 = __toESM(require("crypto"));
var import_node_fs9 = __toESM(require("fs"));
var import_node_path9 = __toESM(require("path"));
function sha256(content) {
  return import_node_crypto10.default.createHash("sha256").update(content, "utf8").digest("hex");
}
var FilesystemSyncAdapter = class {
  id;
  type = "filesystem";
  destination;
  manifestPath;
  constructor(options) {
    this.id = options.id ?? "filesystem";
    this.destination = import_node_path9.default.resolve(options.destination);
    this.manifestPath = import_node_path9.default.join(this.destination, "sync-manifest.json");
  }
  ensureDirs() {
    import_node_fs9.default.mkdirSync(import_node_path9.default.join(this.destination, "full"), { recursive: true });
    import_node_fs9.default.mkdirSync(import_node_path9.default.join(this.destination, "incremental"), { recursive: true });
  }
  loadManifest() {
    if (!import_node_fs9.default.existsSync(this.manifestPath)) {
      return {
        adapterId: this.id,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        fullExports: [],
        incrementalFiles: []
      };
    }
    return JSON.parse(import_node_fs9.default.readFileSync(this.manifestPath, "utf8"));
  }
  saveManifest(m) {
    m.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const tmp = `${this.manifestPath}.tmp`;
    import_node_fs9.default.writeFileSync(tmp, JSON.stringify(m, null, 2), "utf8");
    import_node_fs9.default.renameSync(tmp, this.manifestPath);
  }
  async pushFull(collections) {
    this.ensureDirs();
    const lines = [];
    let count = 0;
    for (const [collection, docs] of Object.entries(collections)) {
      for (const doc of docs) {
        lines.push(JSON.stringify({ collection, doc }));
        count++;
      }
    }
    const content = lines.length > 0 ? lines.join("\n") + "\n" : "";
    const fileName = `full_${Date.now()}_${import_node_crypto10.default.randomBytes(3).toString("hex")}.jsonl`;
    const relPath = import_node_path9.default.join("full", fileName);
    import_node_fs9.default.writeFileSync(import_node_path9.default.join(this.destination, relPath), content, "utf8");
    const manifest = this.loadManifest();
    manifest.fullExports.push({
      file: relPath,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      sha256: sha256(content),
      docCount: count
    });
    this.saveManifest(manifest);
    return { pushed: count };
  }
  async pushChanges(events) {
    if (events.length === 0) return { succeededSeqs: [], failed: [] };
    this.ensureDirs();
    const content = events.map((e) => JSON.stringify(e)).join("\n") + "\n";
    const fileName = `inc_${String(events[0].seq).padStart(12, "0")}_${String(events[events.length - 1].seq).padStart(12, "0")}.jsonl`;
    const relPath = import_node_path9.default.join("incremental", fileName);
    import_node_fs9.default.writeFileSync(import_node_path9.default.join(this.destination, relPath), content, "utf8");
    const manifest = this.loadManifest();
    manifest.incrementalFiles.push({
      file: relPath,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      sha256: sha256(content),
      count: events.length,
      firstSeq: events[0].seq,
      lastSeq: events[events.length - 1].seq
    });
    this.saveManifest(manifest);
    return {
      succeededSeqs: events.map((e) => e.seq),
      failed: []
    };
  }
  /**
   * Pull changes written to the filesystem sync folder (for bidirectional sync / restore).
   */
  async pullChanges(sinceCursor) {
    if (!import_node_fs9.default.existsSync(this.manifestPath)) {
      return { changes: [], nextCursor: sinceCursor };
    }
    const manifest = this.loadManifest();
    const afterIdx = sinceCursor ? Number(sinceCursor) : -1;
    const changes = [];
    for (let i = afterIdx + 1; i < manifest.incrementalFiles.length; i++) {
      const meta = manifest.incrementalFiles[i];
      const fullPath = import_node_path9.default.join(this.destination, meta.file);
      if (!import_node_fs9.default.existsSync(fullPath)) continue;
      const raw = import_node_fs9.default.readFileSync(fullPath, "utf8");
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const item = JSON.parse(trimmed);
        changes.push({
          collection: item.collection,
          docId: item.docId,
          op: item.op,
          doc: item.doc,
          updatedAt: item.timestamp,
          tombstone: item.tombstone
        });
      }
    }
    const nextCursor = manifest.incrementalFiles.length > 0 ? String(manifest.incrementalFiles.length - 1) : sinceCursor;
    return { changes, nextCursor };
  }
  /**
   * Verify SHA-256 checksums of all full and incremental sync files in the destination folder.
   */
  verifySyncFiles() {
    if (!import_node_fs9.default.existsSync(this.manifestPath)) {
      return { valid: true, filesChecked: 0, errors: [] };
    }
    const manifest = this.loadManifest();
    const errors = [];
    let filesChecked = 0;
    for (const f of [...manifest.fullExports, ...manifest.incrementalFiles]) {
      filesChecked++;
      const fullPath = import_node_path9.default.join(this.destination, f.file);
      if (!import_node_fs9.default.existsSync(fullPath)) {
        errors.push(`Missing file: ${f.file}`);
        continue;
      }
      const content = import_node_fs9.default.readFileSync(fullPath, "utf8");
      if (sha256(content) !== f.sha256) {
        errors.push(`Checksum mismatch: ${f.file}`);
      }
    }
    return { valid: errors.length === 0, filesChecked, errors };
  }
};

// src/sync/adapters/mongo-adapter.ts
var TOMBSTONE_COLLECTION = "_kitdb_tombstones";
var MongoSyncAdapter = class {
  id;
  type = "mongodb";
  options;
  client = null;
  ownsClient = false;
  constructor(options) {
    this.id = options.id ?? "mongodb";
    const requireTls = options.requireTls ?? process.env.NODE_ENV === "production";
    validateExternalTlsUrl(options.url, { requireTls });
    this.options = options;
  }
  mapCollection(kitCollection) {
    return this.options.collectionMap?.[kitCollection] ?? kitCollection;
  }
  async connect() {
    if (this.client) return;
    if (this.options.client) {
      this.client = this.options.client;
      this.ownsClient = false;
      await this.client.connect();
      return;
    }
    try {
      const modName = "mongodb";
      const mongoMod = await import(modName);
      this.client = new mongoMod.MongoClient(
        this.options.url,
        this.options.driverOptions
      );
      this.ownsClient = true;
      await this.client.connect();
    } catch (err) {
      throw new KitSyncError(
        `Failed to load/connect MongoDB driver: ${err instanceof Error ? err.message : String(err)}`,
        "KITDB_MONGO_CONNECT_ERROR"
      );
    }
  }
  async disconnect() {
    if (this.client && this.ownsClient) {
      await this.client.close();
      this.client = null;
    }
  }
  getDb() {
    if (!this.client) {
      throw new KitSyncError("MongoSyncAdapter is not connected");
    }
    return this.client.db(this.options.database);
  }
  async pushFull(collections) {
    const db = this.getDb();
    let pushed = 0;
    for (const [col, docs] of Object.entries(collections)) {
      const targetCol = db.collection(this.mapCollection(col));
      for (const doc of docs) {
        const id = String(doc._id);
        await targetCol.replaceOne({ _id: id }, { ...doc, _id: id }, { upsert: true });
        pushed++;
      }
    }
    return { pushed };
  }
  async pushChanges(events) {
    const db = this.getDb();
    const succeededSeqs = [];
    const failed = [];
    for (const ev of events) {
      try {
        const targetName = this.mapCollection(ev.collection);
        const col = db.collection(targetName);
        if (ev.op === "delete" || ev.tombstone) {
          await col.deleteOne({ _id: ev.docId });
          await db.collection(TOMBSTONE_COLLECTION).replaceOne(
            { _id: `${ev.collection}:${ev.docId}` },
            {
              _id: `${ev.collection}:${ev.docId}`,
              collection: ev.collection,
              docId: ev.docId,
              deletedAt: ev.timestamp
            },
            { upsert: true }
          );
        } else if (ev.doc) {
          await col.replaceOne(
            { _id: ev.docId },
            { ...ev.doc, _id: ev.docId, _kitSyncedAt: ev.timestamp },
            { upsert: true }
          );
        }
        succeededSeqs.push(ev.seq);
      } catch (err) {
        failed.push({
          seq: ev.seq,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }
    return { succeededSeqs, failed };
  }
  async pullChanges(sinceCursor) {
    const db = this.getDb();
    const collections = this.options.pullCollections ?? [];
    const sinceDate = sinceCursor ? new Date(sinceCursor) : /* @__PURE__ */ new Date(0);
    const changes = [];
    let latestIso = sinceCursor;
    const trackLatest = (ts) => {
      if (ts && (!latestIso || ts > latestIso)) {
        latestIso = ts;
      }
    };
    for (const col of collections) {
      const target = db.collection(this.mapCollection(col));
      const docs = await target.find({ updatedAt: { $gt: sinceDate } }).toArray();
      for (const doc of docs) {
        const docId = String(doc._id);
        const updatedIso = doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : typeof doc.updatedAt === "string" ? doc.updatedAt : (/* @__PURE__ */ new Date()).toISOString();
        trackLatest(updatedIso);
        changes.push({
          collection: col,
          docId,
          op: "update",
          doc,
          updatedAt: updatedIso
        });
      }
    }
    const tombstones = await db.collection(TOMBSTONE_COLLECTION).find(sinceCursor ? { deletedAt: { $gt: sinceCursor } } : {}).toArray();
    for (const t of tombstones) {
      const col = String(t.collection ?? "");
      if (collections.length > 0 && !collections.includes(col)) continue;
      const deletedAt = String(t.deletedAt ?? (/* @__PURE__ */ new Date()).toISOString());
      trackLatest(deletedAt);
      changes.push({
        collection: col,
        docId: String(t.docId),
        op: "delete",
        updatedAt: deletedAt,
        tombstone: true
      });
    }
    return { changes, nextCursor: latestIso };
  }
};

// src/sync/adapters/postgres-adapter.ts
function safeIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new KitSyncError(
      `Unsafe SQL identifier: "${name}"`,
      "KITDB_PG_UNSAFE_IDENT"
    );
  }
  return `"${name}"`;
}
var PostgresSyncAdapter = class {
  id;
  type = "postgresql";
  options;
  pool = null;
  ownsPool = false;
  ensuredTables = /* @__PURE__ */ new Set();
  constructor(options) {
    this.id = options.id ?? "postgresql";
    const requireTls = options.requireTls ?? process.env.NODE_ENV === "production";
    validateExternalTlsUrl(options.url, { requireTls });
    this.options = options;
  }
  tableRef(kitCollection) {
    const schema = safeIdent(this.options.schema ?? "public");
    const table = safeIdent(
      this.options.tableMap?.[kitCollection] ?? `kitdb_${kitCollection}`
    );
    return { raw: `${schema}.${table}`, qualified: `${schema}.${table}` };
  }
  async connect() {
    if (this.pool) return;
    if (this.options.pool) {
      this.pool = this.options.pool;
      this.ownsPool = false;
      return;
    }
    try {
      const modName = "pg";
      const pgMod = await import(modName);
      this.pool = new pgMod.Pool({
        connectionString: this.options.url,
        ssl: this.options.ssl
      });
      this.ownsPool = true;
    } catch (err) {
      throw new KitSyncError(
        `Failed to load/connect PostgreSQL driver: ${err instanceof Error ? err.message : String(err)}`,
        "KITDB_PG_CONNECT_ERROR"
      );
    }
  }
  async disconnect() {
    if (this.pool && this.ownsPool) {
      await this.pool.end();
      this.pool = null;
    }
  }
  async ensureTable(client, kitCollection) {
    const { qualified } = this.tableRef(kitCollection);
    if (this.ensuredTables.has(qualified)) return;
    const relCols = this.options.relationalColumns?.[kitCollection] ?? [];
    const extraColsSql = relCols.map((c) => `, ${safeIdent(c.column)} ${c.sqlType}`).join("");
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${qualified} (
        "id" TEXT PRIMARY KEY,
        "data" JSONB NOT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted" BOOLEAN NOT NULL DEFAULT FALSE${extraColsSql}
      )`
    );
    this.ensuredTables.add(qualified);
  }
  buildUpsertSql(kitCollection, docId, doc, timestamp) {
    const { qualified } = this.tableRef(kitCollection);
    const relCols = this.options.relationalColumns?.[kitCollection] ?? [];
    const colNames = ['"id"', '"data"', '"updated_at"', '"deleted"'];
    const params = [docId, JSON.stringify(doc), timestamp, false];
    for (const rc of relCols) {
      colNames.push(safeIdent(rc.column));
      const val = getByPath(doc, rc.path);
      params.push(val === void 0 ? null : val);
    }
    const placeholders = params.map((_, i) => `$${i + 1}`).join(", ");
    const updateAssignments = colNames.slice(1).map((c) => `${c} = EXCLUDED.${c}`).join(", ");
    const sql = `INSERT INTO ${qualified} (${colNames.join(", ")}) VALUES (${placeholders}) ON CONFLICT ("id") DO UPDATE SET ${updateAssignments}`;
    return { sql, params };
  }
  async pushFull(collections) {
    if (!this.pool) throw new KitSyncError("PostgresSyncAdapter is not connected");
    const client = await this.pool.connect();
    let pushed = 0;
    try {
      await client.query("BEGIN");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      for (const [col, docs] of Object.entries(collections)) {
        await this.ensureTable(client, col);
        for (const doc of docs) {
          const { sql, params } = this.buildUpsertSql(
            col,
            String(doc._id),
            doc,
            nowIso
          );
          await client.query(sql, params);
          pushed++;
        }
      }
      await client.query("COMMIT");
      return { pushed };
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
      }
      throw err;
    } finally {
      client.release?.();
    }
  }
  async pushChanges(events) {
    if (!this.pool) throw new KitSyncError("PostgresSyncAdapter is not connected");
    if (events.length === 0) return { succeededSeqs: [], failed: [] };
    const client = await this.pool.connect();
    const succeededSeqs = [];
    const failed = [];
    try {
      await client.query("BEGIN");
      for (const ev of events) {
        await this.ensureTable(client, ev.collection);
        const { qualified } = this.tableRef(ev.collection);
        if (ev.op === "delete" || ev.tombstone) {
          await client.query(
            `INSERT INTO ${qualified} ("id", "data", "updated_at", "deleted") VALUES ($1, $2, $3, TRUE) ON CONFLICT ("id") DO UPDATE SET "deleted" = TRUE, "updated_at" = EXCLUDED."updated_at"`,
            [ev.docId, JSON.stringify({ _id: ev.docId }), ev.timestamp]
          );
        } else if (ev.doc) {
          const { sql, params } = this.buildUpsertSql(
            ev.collection,
            ev.docId,
            ev.doc,
            ev.timestamp
          );
          await client.query(sql, params);
        }
        succeededSeqs.push(ev.seq);
      }
      await client.query("COMMIT");
      return { succeededSeqs, failed };
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        succeededSeqs: [],
        failed: events.map((e) => ({ seq: e.seq, error: msg }))
      };
    } finally {
      client.release?.();
    }
  }
  async pullChanges(sinceCursor) {
    if (!this.pool) throw new KitSyncError("PostgresSyncAdapter is not connected");
    const collections = this.options.pullCollections ?? [];
    const since = sinceCursor ?? "1970-01-01T00:00:00.000Z";
    const changes = [];
    let latestIso = sinceCursor;
    for (const col of collections) {
      const { qualified } = this.tableRef(col);
      const res = await this.pool.query(
        `SELECT "id", "data", "updated_at", "deleted" FROM ${qualified} WHERE "updated_at" > $1 ORDER BY "updated_at" ASC`,
        [since]
      );
      for (const row of res.rows) {
        const updatedIso = row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at);
        if (!latestIso || updatedIso > latestIso) latestIso = updatedIso;
        const parsedData = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
        const deleted = Boolean(row.deleted);
        changes.push({
          collection: col,
          docId: String(row.id),
          op: deleted ? "delete" : "update",
          doc: deleted ? void 0 : parsedData,
          updatedAt: updatedIso,
          tombstone: deleted
        });
      }
    }
    return { changes, nextCursor: latestIso };
  }
};

// src/sync/sync-manager.ts
var CP_PREFIX = "sync:cp:";
var RETRY_PREFIX = "sync:retry:";
function retryKey(adapterId, seq) {
  return `${RETRY_PREFIX}${adapterId}:${padChangeSeq(seq)}`;
}
function getUpdatedMs(doc) {
  if (!doc) return 0;
  const raw = doc.updatedAt ?? doc.updated_at ?? doc.createdAt;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === "string" || typeof raw === "number") {
    const t = new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}
var SyncManager = class {
  host;
  adapters = /* @__PURE__ */ new Map();
  constructor(host) {
    this.host = host;
  }
  registerAdapter(adapter) {
    this.adapters.set(adapter.id, adapter);
    return this;
  }
  unregisterAdapter(adapterId) {
    return this.adapters.delete(adapterId);
  }
  getAdapter(adapterId) {
    const a = this.adapters.get(adapterId);
    if (!a) {
      throw new KitSyncError(
        `Sync adapter "${adapterId}" is not registered`,
        "KITDB_SYNC_ADAPTER_MISSING"
      );
    }
    return a;
  }
  listAdapters() {
    return Array.from(this.adapters.values()).map((a) => ({
      id: a.id,
      type: a.type
    }));
  }
  getCheckpoint(adapterId) {
    const raw = this.host.getEngine().get(`${CP_PREFIX}${adapterId}`);
    if (!raw) {
      return {
        adapterId,
        lastPushedSeq: 0,
        lastPullCursor: null,
        lastSyncedAt: null,
        totalPushed: 0,
        totalPulled: 0
      };
    }
    return JSON.parse(raw);
  }
  saveCheckpoint(cp) {
    this.host.getEngine().put(`${CP_PREFIX}${cp.adapterId}`, JSON.stringify(cp), true);
  }
  resetCheckpoint(adapterId) {
    this.host.assertPermission?.("sync", adapterId);
    const engine = this.host.getEngine();
    const retries = engine.scan({ prefix: `${RETRY_PREFIX}${adapterId}:` });
    engine.batch(
      [
        { type: "del", key: `${CP_PREFIX}${adapterId}` },
        ...retries.map((r) => ({ type: "del", key: r.key }))
      ],
      true
    );
  }
  getRetryQueue(adapterId) {
    return this.host.getEngine().scan({ prefix: `${RETRY_PREFIX}${adapterId}:` }).map((e) => JSON.parse(e.value));
  }
  /**
   * Perform an initial full synchronization of all collections (or specified collections)
   * and advance the adapter checkpoint to the current ChangeLog sequence.
   */
  async initialFullSync(adapterId, options = {}) {
    this.host.assertPermission?.("sync", adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);
    const engine = this.host.getEngine();
    const currentSeq = this.host.getChangeLog().getCurrentSeq();
    const collections = options.collections ?? this.host.listCollections();
    const payload = {};
    for (const col of collections) {
      const entries = engine.scan({ prefix: `doc:${col}:` });
      payload[col] = entries.map((e) => deserializeDoc(e.value));
    }
    if (adapter.connect) await adapter.connect();
    try {
      let pushed = 0;
      if (adapter.pushFull) {
        const res = await adapter.pushFull(payload);
        pushed = res.pushed;
      } else {
        const items = [];
        let fakeSeq = 0;
        for (const [col, docs] of Object.entries(payload)) {
          for (const doc of docs) {
            fakeSeq++;
            items.push({
              seq: fakeSeq,
              timestamp: (/* @__PURE__ */ new Date()).toISOString(),
              collection: col,
              docId: String(doc._id),
              op: "insert",
              doc
            });
          }
        }
        if (items.length > 0) {
          const res = await adapter.pushChanges(items);
          pushed = res.succeededSeqs.length;
        }
      }
      const cp = this.getCheckpoint(adapterId);
      cp.lastPushedSeq = currentSeq;
      cp.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
      cp.totalPushed += pushed;
      delete cp.lastError;
      this.saveCheckpoint(cp);
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(pushed, durationMs, 0);
      this.host.getAuditLogger?.().record(
        "sync.full",
        "success",
        { adapterId, pushed, checkpointSeq: currentSeq },
        adapterId
      );
      return { pushed, checkpointSeq: currentSeq, durationMs };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }
  /**
   * Push incremental ChangeLog events (and retry previously failed items) to an adapter.
   */
  async push(adapterId, options = {}) {
    this.host.assertPermission?.("sync", adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);
    const engine = this.host.getEngine();
    const cp = this.getCheckpoint(adapterId);
    const batchSize = options.batchSize ?? 100;
    const maxRetries = options.maxRetries ?? 5;
    const baseBackoffMs = options.baseBackoffMs ?? 1e3;
    let pushed = 0;
    let retried = 0;
    let failedCount = 0;
    const errors = [];
    if (adapter.connect) await adapter.connect();
    try {
      const now = Date.now();
      const queued = this.getRetryQueue(adapterId).filter(
        (q) => q.attempts < q.maxAttempts && (options.ignoreBackoff || q.nextRetryAt <= now)
      );
      if (queued.length > 0) {
        const retryResult = await adapter.pushChanges(
          queued.map((q) => q.item)
        );
        const succeededSet = new Set(retryResult.succeededSeqs);
        const failMap = new Map(
          retryResult.failed.map((f) => [f.seq, f.error])
        );
        for (const q of queued) {
          if (succeededSet.has(q.seq)) {
            engine.del(retryKey(adapterId, q.seq));
            retried++;
            pushed++;
          } else {
            const errMsg = failMap.get(q.seq) ?? "Unknown retry failure";
            const nextAttempts = q.attempts + 1;
            const updated = {
              ...q,
              attempts: nextAttempts,
              nextRetryAt: Date.now() + baseBackoffMs * Math.pow(2, nextAttempts - 1),
              lastError: errMsg
            };
            engine.put(retryKey(adapterId, q.seq), JSON.stringify(updated));
            failedCount++;
            errors.push({ seq: q.seq, error: errMsg });
          }
        }
      }
      const newEvents = this.host.getChangeLog().readSince(cp.lastPushedSeq, {
        collections: options.collections,
        excludeOrigin: `sync:${adapterId}`
      });
      let highestProcessedSeq = cp.lastPushedSeq;
      for (let i = 0; i < newEvents.length; i += batchSize) {
        const slice = newEvents.slice(i, i + batchSize);
        const items = slice.map((ev) => ({
          seq: ev.seq,
          timestamp: ev.timestamp,
          collection: ev.collection,
          docId: ev.docId,
          op: ev.op,
          doc: ev.docJson ? deserializeDoc(ev.docJson) : void 0,
          tombstone: ev.tombstone
        }));
        const res = await adapter.pushChanges(items);
        const succeededSet = new Set(res.succeededSeqs);
        const failMap = new Map(res.failed.map((f) => [f.seq, f.error]));
        for (const item of items) {
          if (item.seq > highestProcessedSeq) highestProcessedSeq = item.seq;
          if (succeededSet.has(item.seq)) {
            pushed++;
          } else {
            const errMsg = failMap.get(item.seq) ?? "Push rejected by adapter";
            const retryEntry = {
              adapterId,
              seq: item.seq,
              item,
              attempts: 1,
              maxAttempts: maxRetries,
              nextRetryAt: Date.now() + baseBackoffMs,
              lastError: errMsg
            };
            engine.put(retryKey(adapterId, item.seq), JSON.stringify(retryEntry));
            failedCount++;
            errors.push({ seq: item.seq, error: errMsg });
          }
        }
      }
      cp.lastPushedSeq = highestProcessedSeq;
      cp.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
      cp.totalPushed += pushed;
      if (errors.length > 0) {
        cp.lastError = errors[errors.length - 1].error;
      } else {
        delete cp.lastError;
      }
      this.saveCheckpoint(cp);
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(pushed, durationMs, failedCount);
      this.host.getAuditLogger?.().record(
        "sync.push",
        failedCount === 0 ? "success" : "failure",
        { adapterId, pushed, retried, failed: failedCount, lastPushedSeq: cp.lastPushedSeq },
        adapterId
      );
      return {
        adapterId,
        pushed,
        retried,
        failed: failedCount,
        queuedForRetry: this.getRetryQueue(adapterId).length,
        lastPushedSeq: cp.lastPushedSeq,
        durationMs,
        errors
      };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }
  /**
   * Pull remote changes from an adapter with conflict detection, resolution policy,
   * and deletion tombstone propagation.
   */
  async pull(adapterId, options = {}) {
    this.host.assertPermission?.("sync", adapterId);
    const start = performance.now();
    const adapter = this.getAdapter(adapterId);
    if (!adapter.pullChanges) {
      throw new KitSyncError(
        `Sync adapter "${adapterId}" does not support pulling changes`,
        "KITDB_SYNC_PULL_UNSUPPORTED"
      );
    }
    const cp = this.getCheckpoint(adapterId);
    const policy = options.conflictPolicy ?? "latest-timestamp";
    const engine = this.host.getEngine();
    const originTag = `sync:${adapterId}`;
    let applied = 0;
    let conflicts = 0;
    let skipped = 0;
    if (adapter.connect) await adapter.connect();
    try {
      const pullRes = await adapter.pullChanges(cp.lastPullCursor);
      const changes = options.collections ? pullRes.changes.filter(
        (c) => options.collections.includes(c.collection)
      ) : pullRes.changes;
      for (const remote of changes) {
        const localRaw = engine.get(`doc:${remote.collection}:${remote.docId}`);
        const localDoc = localRaw ? deserializeDoc(localRaw) : null;
        let winner = "remote";
        if (localDoc) {
          conflicts++;
          winner = this.resolveConflict(policy, localDoc, remote);
        }
        if (winner === "local") {
          skipped++;
          continue;
        }
        const model2 = this.host.getModelByCollection(remote.collection);
        if (remote.op === "delete" || remote.tombstone) {
          if (model2) {
            await model2.applyRemoteDelete(remote.docId, originTag);
          } else {
            engine.del(`doc:${remote.collection}:${remote.docId}`);
          }
          applied++;
        } else {
          const docToApply = typeof winner === "object" ? winner : remote.doc;
          if (!docToApply) {
            skipped++;
            continue;
          }
          const withId = { ...docToApply, _id: remote.docId };
          if (model2) {
            await model2.applyRemoteDocument(withId, originTag);
          } else {
            engine.put(
              `doc:${remote.collection}:${remote.docId}`,
              serializeDoc(withId)
            );
          }
          applied++;
        }
      }
      cp.lastPullCursor = pullRes.nextCursor;
      cp.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
      cp.totalPulled += applied;
      this.saveCheckpoint(cp);
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      this.host.recordSyncMetric?.(applied, durationMs, 0);
      this.host.getAuditLogger?.().record(
        "sync.pull",
        "success",
        { adapterId, pulled: changes.length, applied, conflicts, skipped },
        adapterId
      );
      return {
        adapterId,
        pulled: changes.length,
        applied,
        conflicts,
        skipped,
        nextCursor: pullRes.nextCursor,
        durationMs
      };
    } finally {
      if (adapter.disconnect) await adapter.disconnect();
    }
  }
  resolveConflict(policy, localDoc, remote) {
    if (typeof policy === "function") {
      return policy({
        collection: remote.collection,
        docId: remote.docId,
        localDoc,
        remoteChange: remote
      });
    }
    if (policy === "local-wins") return "local";
    if (policy === "remote-wins") return "remote";
    const localMs = getUpdatedMs(localDoc);
    const remoteMs = remote.updatedAt ? new Date(remote.updatedAt).getTime() : getUpdatedMs(remote.doc);
    return remoteMs >= localMs ? "remote" : "local";
  }
  async syncBidirectional(adapterId, options = {}) {
    const pull = await this.pull(adapterId, options);
    const push = await this.push(adapterId, options);
    return { adapterId, pull, push };
  }
};

// src/transactions/transaction.ts
var import_node_crypto11 = __toESM(require("crypto"));
var IDEMPOTENCY_PREFIX = "meta:idem:";
var LockManager = class {
  locks = /* @__PURE__ */ new Map();
  // resource -> txId
  waiters = /* @__PURE__ */ new Map();
  async acquire(resource, txId, timeoutMs = 1e4) {
    const owner = this.locks.get(resource);
    if (!owner || owner === txId) {
      this.locks.set(resource, txId);
      return;
    }
    await new Promise((resolve, reject) => {
      const queue = this.waiters.get(resource) ?? [];
      const timer = setTimeout(() => {
        const idx = queue.findIndex((w) => w.txId === txId);
        if (idx >= 0) queue.splice(idx, 1);
        reject(
          new KitTransactionTimeoutError(txId, timeoutMs)
        );
      }, timeoutMs);
      timer.unref();
      queue.push({ txId, resolve, reject, timer });
      this.waiters.set(resource, queue);
    });
  }
  releaseAll(txId) {
    for (const [resource, owner] of Array.from(this.locks.entries())) {
      if (owner !== txId) continue;
      const queue = this.waiters.get(resource);
      if (queue && queue.length > 0) {
        const next = queue.shift();
        clearTimeout(next.timer);
        this.locks.set(resource, next.txId);
        next.resolve();
        if (queue.length === 0) this.waiters.delete(resource);
      } else {
        this.locks.delete(resource);
      }
    }
  }
  getActiveLocks() {
    return this.locks.size;
  }
};
var TransactionSession = class {
  txId;
  manager;
  engine;
  state = "idle";
  options = {};
  snapshot = null;
  staged = /* @__PURE__ */ new Map();
  // null represents delete
  readSet = /* @__PURE__ */ new Map();
  // key -> snapshot value at read time
  scanPrefixes = /* @__PURE__ */ new Set();
  startedAt = 0;
  timeoutTimer = null;
  timedOut = false;
  constructor(manager, engine) {
    this.txId = `tx_${import_node_crypto11.default.randomBytes(8).toString("hex")}`;
    this.manager = manager;
    this.engine = engine;
  }
  get status() {
    return this.state;
  }
  get inTransaction() {
    return this.state === "active";
  }
  get idempotencyKey() {
    return this.options.idempotencyKey;
  }
  async startTransaction(options = {}) {
    if (this.state === "active") {
      throw new KitTransactionError("Transaction is already active");
    }
    if (this.state === "ended") {
      throw new KitTransactionError("Cannot start transaction on ended session");
    }
    this.options = {
      lockMode: options.lockMode ?? "optimistic",
      timeoutMs: options.timeoutMs ?? 3e4,
      idempotencyKey: options.idempotencyKey,
      maxRetries: options.maxRetries ?? 3,
      sync: options.sync,
      lockResources: options.lockResources
    };
    this.staged.clear();
    this.readSet.clear();
    this.scanPrefixes.clear();
    this.timedOut = false;
    if (this.options.lockMode === "pessimistic" && this.options.lockResources && this.options.lockResources.length > 0) {
      const sorted = [...this.options.lockResources].sort();
      for (const res of sorted) {
        await this.manager.locks.acquire(res, this.txId, this.options.timeoutMs);
      }
    }
    this.snapshot = this.engine.createSnapshot();
    this.state = "active";
    this.startedAt = Date.now();
    this.manager.registerActive(this);
    if (this.options.timeoutMs && this.options.timeoutMs > 0) {
      this.timeoutTimer = setTimeout(() => {
        if (this.state === "active") {
          this.timedOut = true;
          this.manager.recordTimeout();
          this.abortInternal();
        }
      }, this.options.timeoutMs);
      this.timeoutTimer.unref();
    }
  }
  assertActive() {
    if (this.timedOut) {
      throw new KitTransactionTimeoutError(
        this.txId,
        this.options.timeoutMs ?? 0
      );
    }
    if (this.state !== "active" || !this.snapshot) {
      throw new KitTransactionError(
        `Transaction ${this.txId} is not active (state: ${this.state})`
      );
    }
    if (this.options.timeoutMs && Date.now() - this.startedAt > this.options.timeoutMs) {
      this.timedOut = true;
      this.manager.recordTimeout();
      this.abortInternal();
      throw new KitTransactionTimeoutError(this.txId, this.options.timeoutMs);
    }
  }
  /**
   * Acquire an explicit pessimistic lock on a key or collection during a transaction.
   */
  async lock(resource) {
    this.assertActive();
    await this.manager.locks.acquire(
      resource,
      this.txId,
      this.options.timeoutMs ?? 1e4
    );
  }
  get(key) {
    this.assertActive();
    if (this.staged.has(key)) {
      return this.staged.get(key) ?? null;
    }
    const snapVal = this.snapshot.get(key);
    if (!this.readSet.has(key)) {
      this.readSet.set(key, snapVal);
    }
    return snapVal;
  }
  scan(options = {}) {
    this.assertActive();
    if (options.prefix) {
      this.scanPrefixes.add(options.prefix);
    }
    const baseEntries = this.snapshot.scan({
      prefix: options.prefix,
      gte: options.gte,
      gt: options.gt,
      lte: options.lte,
      lt: options.lt
    });
    const merged = /* @__PURE__ */ new Map();
    for (const e of baseEntries) {
      merged.set(e.key, e.value);
      if (!this.readSet.has(e.key)) {
        this.readSet.set(e.key, e.value);
      }
    }
    for (const [k, v] of this.staged.entries()) {
      if (options.prefix !== void 0 && !k.startsWith(options.prefix)) continue;
      if (options.gte !== void 0 && k < options.gte) continue;
      if (options.gt !== void 0 && k <= options.gt) continue;
      if (options.lte !== void 0 && k > options.lte) continue;
      if (options.lt !== void 0 && k >= options.lt) continue;
      if (v === null) {
        merged.delete(k);
      } else {
        merged.set(k, v);
      }
    }
    const keys = Array.from(merged.keys()).sort(
      (a, b) => a < b ? -1 : a > b ? 1 : 0
    );
    if (options.reverse) keys.reverse();
    const out = [];
    for (const k of keys) {
      out.push({ key: k, value: merged.get(k) });
      if (options.limit !== void 0 && options.limit >= 0 && out.length >= options.limit) {
        break;
      }
    }
    return out;
  }
  batch(ops) {
    this.assertActive();
    for (const op of ops) {
      if (!this.readSet.has(op.key)) {
        this.readSet.set(op.key, this.snapshot.get(op.key));
      }
      if (op.type === "put") {
        this.staged.set(op.key, op.value ?? "");
      } else {
        this.staged.set(op.key, null);
      }
    }
  }
  async commitTransaction(idempotentResult) {
    this.assertActive();
    try {
      for (const [key, expectedVal] of this.readSet.entries()) {
        const currentVal = this.engine.get(key);
        if (currentVal !== expectedVal) {
          this.manager.recordConflict();
          this.abortInternal();
          throw new KitTransactionConflictError(
            `Optimistic concurrency conflict on key "${key}" in transaction ${this.txId}`,
            key
          );
        }
      }
      const ops = [];
      for (const [key, val] of this.staged.entries()) {
        if (val === null) {
          ops.push({ type: "del", key });
        } else {
          ops.push({ type: "put", key, value: val });
        }
      }
      if (this.options.idempotencyKey) {
        const idemKey = `${IDEMPOTENCY_PREFIX}${this.options.idempotencyKey}`;
        if (this.engine.get(idemKey) !== null) {
          this.manager.recordConflict();
          this.abortInternal();
          throw new KitTransactionConflictError(
            `Idempotency key "${this.options.idempotencyKey}" was already committed`,
            idemKey
          );
        }
        ops.push({
          type: "put",
          key: idemKey,
          value: JSON.stringify({
            txId: this.txId,
            committedAt: (/* @__PURE__ */ new Date()).toISOString(),
            result: idempotentResult ?? null
          })
        });
      }
      if (ops.length > 0) {
        this.engine.batch(ops, this.options.sync);
      }
      this.state = "committed";
      this.manager.recordCommit();
    } finally {
      this.cleanupResources();
    }
  }
  async abortTransaction() {
    if (this.state !== "active") return;
    this.abortInternal();
  }
  abortInternal() {
    if (this.state !== "active") return;
    this.state = "aborted";
    this.manager.recordAbort();
    this.cleanupResources();
  }
  cleanupResources() {
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.snapshot) {
      try {
        this.snapshot.release();
      } catch {
      }
      this.snapshot = null;
    }
    this.staged.clear();
    this.readSet.clear();
    this.scanPrefixes.clear();
    this.manager.locks.releaseAll(this.txId);
    this.manager.unregisterActive(this);
  }
  async endSession() {
    if (this.state === "active") {
      await this.abortTransaction();
    }
    this.state = "ended";
  }
};
var TransactionManager = class {
  locks = new LockManager();
  getEngine;
  activeSessions = /* @__PURE__ */ new Set();
  stats = {
    committed: 0,
    aborted: 0,
    conflicts: 0,
    timeouts: 0,
    idempotentHits: 0
  };
  constructor(getEngine) {
    this.getEngine = getEngine;
  }
  registerActive(session) {
    this.activeSessions.add(session);
  }
  unregisterActive(session) {
    this.activeSessions.delete(session);
  }
  recordCommit() {
    this.stats.committed++;
  }
  recordAbort() {
    this.stats.aborted++;
  }
  recordConflict() {
    this.stats.conflicts++;
  }
  recordTimeout() {
    this.stats.timeouts++;
  }
  startSession() {
    return new TransactionSession(this, this.getEngine());
  }
  /**
   * Check whether an idempotency key was already committed and return its stored result.
   */
  getIdempotentResult(idempotencyKey) {
    const raw = this.getEngine().get(`${IDEMPOTENCY_PREFIX}${idempotencyKey}`);
    if (raw === null) return { found: false };
    try {
      const parsed = JSON.parse(raw);
      return { found: true, result: parsed.result };
    } catch {
      return { found: true };
    }
  }
  /**
   * Execute an async callback inside an ACID transaction with automatic rollback on error,
   * optional retry on optimistic conflicts, and optional idempotency key deduplication.
   */
  async withTransaction(fn, options = {}) {
    if (options.idempotencyKey) {
      const cached = this.getIdempotentResult(options.idempotencyKey);
      if (cached.found) {
        this.stats.idempotentHits++;
        return cached.result;
      }
    }
    const maxRetries = options.maxRetries ?? 3;
    let attempt = 0;
    while (true) {
      const session = this.startSession();
      try {
        await session.startTransaction(options);
        const result = await fn(session);
        if (session.inTransaction) {
          await session.commitTransaction(result);
        }
        await session.endSession();
        return result;
      } catch (err) {
        await session.endSession();
        if (err instanceof KitTransactionConflictError && attempt < maxRetries) {
          if (options.idempotencyKey) {
            const cached = this.getIdempotentResult(options.idempotencyKey);
            if (cached.found) {
              this.stats.idempotentHits++;
              return cached.result;
            }
          }
          attempt++;
          continue;
        }
        throw err;
      }
    }
  }
  async abortAllActive() {
    for (const s of Array.from(this.activeSessions)) {
      await s.abortTransaction();
    }
  }
  getStats() {
    return {
      active: this.activeSessions.size,
      ...this.stats
    };
  }
};

// src/workers/worker-manager.ts
var BackgroundWorkerManager = class {
  workers = /* @__PURE__ */ new Map();
  register(def) {
    if (this.workers.has(def.name)) {
      this.stop(def.name);
    }
    this.workers.set(def.name, {
      def,
      timer: null,
      running: false,
      inFlight: false,
      inFlightPromise: null,
      runCount: 0,
      successCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
      lastRunAt: null,
      lastSuccessAt: null,
      lastError: null
    });
    return this;
  }
  start(name) {
    const w = this.workers.get(name);
    if (!w || w.running) return;
    w.running = true;
    const tick = () => {
      if (!w.running || w.inFlight) return;
      void this.executeOnce(w);
    };
    w.timer = setInterval(tick, Math.max(50, w.def.intervalMs));
    w.timer.unref();
    if (w.def.runOnStart) {
      setImmediate(tick);
    }
  }
  startAll() {
    for (const name of this.workers.keys()) {
      this.start(name);
    }
  }
  async runNow(name) {
    const w = this.workers.get(name);
    if (!w) return;
    if (w.inFlight && w.inFlightPromise) {
      await w.inFlightPromise;
      return;
    }
    await this.executeOnce(w);
  }
  async executeOnce(w) {
    w.inFlight = true;
    w.runCount++;
    w.lastRunAt = (/* @__PURE__ */ new Date()).toISOString();
    const maxRetries = w.def.maxRetries ?? 0;
    const retryDelay = w.def.retryDelayMs ?? 500;
    const promise = (async () => {
      let attempt = 0;
      while (true) {
        try {
          await w.def.task();
          w.successCount++;
          w.consecutiveFailures = 0;
          w.lastSuccessAt = (/* @__PURE__ */ new Date()).toISOString();
          w.lastError = null;
          return;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          if (attempt < maxRetries && w.running) {
            attempt++;
            await new Promise((r) => setTimeout(r, retryDelay * attempt));
            continue;
          }
          w.failureCount++;
          w.consecutiveFailures++;
          w.lastError = error.message;
          w.def.onError?.(error, w.def.name);
          return;
        }
      }
    })();
    w.inFlightPromise = promise;
    try {
      await promise;
    } finally {
      w.inFlight = false;
      w.inFlightPromise = null;
    }
  }
  stop(name) {
    const w = this.workers.get(name);
    if (!w) return;
    w.running = false;
    if (w.timer) {
      clearInterval(w.timer);
      w.timer = null;
    }
  }
  async stopAll(graceTimeoutMs = 5e3) {
    const inFlightPromises = [];
    for (const w of this.workers.values()) {
      w.running = false;
      if (w.timer) {
        clearInterval(w.timer);
        w.timer = null;
      }
      if (w.inFlightPromise) {
        inFlightPromises.push(w.inFlightPromise);
      }
    }
    if (inFlightPromises.length > 0) {
      await Promise.race([
        Promise.allSettled(inFlightPromises),
        new Promise((resolve) => {
          const t = setTimeout(resolve, graceTimeoutMs);
          t.unref();
        })
      ]);
    }
  }
  getStatus(name) {
    const w = this.workers.get(name);
    if (!w) return null;
    return {
      name: w.def.name,
      running: w.running,
      inFlight: w.inFlight,
      intervalMs: w.def.intervalMs,
      runCount: w.runCount,
      successCount: w.successCount,
      failureCount: w.failureCount,
      consecutiveFailures: w.consecutiveFailures,
      lastRunAt: w.lastRunAt,
      lastSuccessAt: w.lastSuccessAt,
      lastError: w.lastError
    };
  }
  getAllStatuses() {
    return Array.from(this.workers.keys()).map((name) => this.getStatus(name)).filter(Boolean);
  }
};

// src/kitdb.ts
function extractObjectRefsFromValue(value, out) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) extractObjectRefsFromValue(item, out);
    return;
  }
  const obj = value;
  if (typeof obj.bucket === "string" && typeof obj.objectId === "string" && obj.bucket.length > 0 && obj.objectId.length > 0) {
    out.push({ bucket: obj.bucket, objectId: obj.objectId });
    return;
  }
  for (const v of Object.values(obj)) {
    extractObjectRefsFromValue(v, out);
  }
}
var KitDB = class _KitDB {
  provider;
  configWarnings;
  /** Generated once when a new local auth vault is first initialized (save securely!). */
  recoveryKey;
  rawEngine;
  remoteEngine;
  engine;
  encryptedEngine;
  models = /* @__PURE__ */ new Map();
  vault;
  purposeKeys;
  fieldKeyRing;
  locked = false;
  transactions;
  changeLog;
  backups;
  managedBackup;
  sync;
  migrations;
  accessControl;
  audit;
  metrics;
  storage;
  workers;
  recovery;
  jwt;
  constructor(location = "./kitdb-data", options = {}) {
    this.provider = options._provider ?? "local";
    this.configWarnings = options._configWarnings ?? [];
    this.vault = options._vault ?? null;
    this.purposeKeys = options._purposeKeys ?? null;
    this.recoveryKey = options._recoveryKey;
    this.remoteEngine = options._remoteEngine ?? null;
    this.rawEngine = this.remoteEngine ?? createStorageEngine(location, options.engine ?? "auto", options);
    const dbEncryption = this.purposeKeys ? new KeyRing({
      key: this.purposeKeys.databaseKey,
      keyId: this.purposeKeys.keyId
    }) : options.encryption;
    if (dbEncryption) {
      this.encryptedEngine = new EncryptedStorageEngine(
        this.rawEngine,
        dbEncryption
      );
      this.engine = this.encryptedEngine;
    } else {
      this.encryptedEngine = null;
      this.engine = this.rawEngine;
    }
    this.fieldKeyRing = this.purposeKeys ? new KeyRing({
      key: this.purposeKeys.fieldKey,
      keyId: this.purposeKeys.keyId
    }) : options.encryption ? options.encryption instanceof KeyRing ? options.encryption : new KeyRing(options.encryption) : null;
    this.jwt = this.purposeKeys ? new KitJwt(this.purposeKeys.jwtKey) : null;
    this.accessControl = new AccessController(options.accessControl);
    this.metrics = new MetricsCollector();
    this.audit = new AuditLogger(
      () => this.getEngine(),
      () => this.accessControl.getPrincipal()?.id ?? "system"
    );
    this.changeLog = new ChangeLog(() => this.getEngine(), {
      enabled: options.changeTracking ?? (this.provider === "local" ? true : false),
      originId: options.originId ?? "local"
    });
    this.transactions = new TransactionManager(() => this.getEngine());
    this.migrations = new MigrationManager(
      () => this.getEngine(),
      (name) => this.models.get(name),
      this.transactions
    );
    this.backups = new BackupManager({
      getEngine: () => this.getEngine(),
      getChangeLog: () => this.changeLog,
      assertPermission: (action, resource) => this.accessControl.assertPermission(action, resource),
      getAuditLogger: () => this.audit,
      recordBackupMetric: (kind, bytes, ms) => this.metrics.recordBackup(kind, bytes, ms)
    });
    this.managedBackup = this.provider === "local" && options._managedBackupConfig ? new ManagedDatabaseBackupService(
      this.backups,
      location,
      options._managedBackupConfig
    ) : null;
    this.sync = new SyncManager({
      getEngine: () => this.getEngine(),
      getChangeLog: () => this.changeLog,
      getModelByCollection: (col) => this.getModelByCollection(col),
      listCollections: () => this.listCollections(),
      assertPermission: (action, resource) => this.accessControl.assertPermission(action, resource),
      getAuditLogger: () => this.audit,
      recordSyncMetric: (events, ms, failed) => this.metrics.recordSync(events, ms, failed)
    });
    const defaultObjectsPath = location === ":memory:" || this.provider !== "local" ? import_node_path10.default.join(process.cwd(), ".kitdb-objects") : import_node_path10.default.join(import_node_path10.default.resolve(location), "objects");
    const objectKeyRing = this.purposeKeys ? new KeyRing({
      key: this.purposeKeys.objectKey,
      keyId: this.purposeKeys.keyId
    }) : options.storage?.encryption;
    this.storage = new ObjectStorageManager({
      provider: "local",
      path: defaultObjectsPath,
      ...options.storage,
      encryption: objectKeyRing
    });
    this.workers = new BackgroundWorkerManager();
    this.recovery = new RecoveryManager({
      getEngine: () => this.engine,
      getLocation: () => this.location,
      getModels: () => Array.from(this.models.values()),
      getBackupManager: () => this.backups,
      getAuditLogger: () => this.audit,
      reopen: async () => {
        if (!this.engine.isOpen()) this.engine.open();
      },
      close: async () => {
        if (this.engine.isOpen()) this.engine.close();
      }
    });
  }
  /**
   * Primary consolidated connection entry point (Section 2):
   *   const db = await KitDB.connect({ database: { ... }, storage: { ... } });
   */
  static async connect(config) {
    const validation = validateConnectionConfig(config);
    const dbCfg = config.database;
    if (dbCfg.provider === "local") {
      const dbPath = dbCfg.path;
      let vault;
      let purposeKeys;
      let recoveryKey;
      const candidateVault = new LocalAuthVault(dbPath);
      if (dbCfg.auth || dbCfg.recoveryKey || candidateVault.exists()) {
        vault = candidateVault;
        if (dbCfg.recoveryKey) {
          purposeKeys = vault.unlockWithRecoveryKey(dbCfg.recoveryKey);
        } else if (dbCfg.auth) {
          const unlocked = vault.initializeOrUnlock(dbCfg.auth);
          purposeKeys = unlocked.keys;
          recoveryKey = unlocked.recoveryKey;
        } else {
          throw new KitAccessDeniedError(
            "connect",
            "Protected local database requires database.auth credentials or recoveryKey"
          );
        }
      }
      const backupConfig = dbCfg.backup ? {
        ...dbCfg.backup,
        encryption: dbCfg.backup.encryption ?? (purposeKeys ? new KeyRing({
          key: purposeKeys.backupKey,
          keyId: purposeKeys.keyId
        }) : void 0)
      } : void 0;
      const db2 = new _KitDB(dbPath, {
        engine: dbCfg.engine ?? "auto",
        durability: dbCfg.durability ?? "balanced",
        allowFallback: dbCfg.allowFallback,
        encryption: dbCfg.encryption,
        accessControl: dbCfg.accessControl,
        storage: config.storage,
        _provider: "local",
        _vault: vault,
        _purposeKeys: purposeKeys,
        _recoveryKey: recoveryKey,
        _configWarnings: validation.warnings,
        _managedBackupConfig: backupConfig
      });
      await db2.open();
      if (dbCfg.sync) {
        const s = dbCfg.sync;
        const adapterId = `sync_${s.provider}`;
        if (s.provider === "mongodb") {
          db2.sync.registerAdapter(
            new MongoSyncAdapter({
              id: adapterId,
              url: s.uri,
              database: s.database,
              collectionMap: s.collectionMap,
              requireTls: s.requireTls,
              client: s.mongoClient
            })
          );
        } else if (s.provider === "postgresql") {
          db2.sync.registerAdapter(
            new PostgresSyncAdapter({
              id: adapterId,
              url: s.uri,
              schema: s.schema,
              tableMap: s.tableMap,
              relationalColumns: s.relationalColumns,
              requireTls: s.requireTls,
              pool: s.pgPool
            })
          );
        } else if (s.provider === "filesystem") {
          db2.sync.registerAdapter(
            new FilesystemSyncAdapter({
              id: adapterId,
              destination: s.path
            })
          );
        }
        if (s.interval && s.interval > 0) {
          db2.workers.register({
            name: "db-sync",
            intervalMs: s.interval,
            maxRetries: 2,
            task: async () => {
              await db2.sync.push(adapterId);
            }
          });
          db2.workers.start("db-sync");
        }
      }
      if (db2.managedBackup) {
        db2.workers.register({
          name: "db-backup",
          intervalMs: 60 * 60 * 1e3,
          // KitDB-managed internal hourly snapshot schedule
          runOnStart: false,
          maxRetries: 1,
          task: async () => {
            await db2.managedBackup.runManagedBackup({ type: "full" });
          }
        });
        db2.workers.start("db-backup");
      }
      if (db2.storage.hasBackupDestination()) {
        db2.workers.register({
          name: "object-backup",
          intervalMs: 15e3,
          maxRetries: 2,
          task: async () => {
            await db2.storage.runObjectBackup();
          }
        });
        db2.workers.start("object-backup");
      }
      if (dbCfg.healthMonitor !== false) {
        const hmInterval = typeof dbCfg.healthMonitor === "object" && dbCfg.healthMonitor.intervalMs ? dbCfg.healthMonitor.intervalMs : 3e4;
        db2.workers.register({
          name: "health-monitor",
          intervalMs: hmInterval,
          task: () => {
            db2.healthCheck({ verifyIntegrity: false });
          }
        });
        db2.workers.start("health-monitor");
      }
      return db2;
    }
    const remoteEngine = new RemoteProviderEngine({
      provider: dbCfg.provider,
      uri: validation.resolvedUri,
      database: dbCfg.database,
      schema: dbCfg.schema,
      mongoClient: dbCfg.mongoClient,
      pgPool: dbCfg.pgPool
    });
    await remoteEngine.connectRemote();
    const db = new _KitDB(validation.resolvedUri, {
      accessControl: dbCfg.accessControl,
      storage: config.storage,
      changeTracking: false,
      _provider: dbCfg.provider,
      _remoteEngine: remoteEngine,
      _configWarnings: validation.warnings
    });
    if (db.storage.hasBackupDestination()) {
      db.workers.register({
        name: "object-backup",
        intervalMs: 15e3,
        maxRetries: 2,
        task: async () => {
          await db.storage.runObjectBackup();
        }
      });
      db.workers.start("object-backup");
    }
    return db;
  }
  get location() {
    return this.engine.location;
  }
  get engineName() {
    return this.engine.engineName;
  }
  get durability() {
    return this.engine.durability;
  }
  get isOpen() {
    return this.engine.isOpen() && !this.locked;
  }
  get isLocked() {
    return this.locked;
  }
  get isEncrypted() {
    return this.encryptedEngine !== null;
  }
  static isNativeAvailable() {
    return isNativeAvailable();
  }
  static nativeVersion() {
    return getNativeVersion();
  }
  async open() {
    if (this.locked) {
      throw new KitAccessDeniedError(
        "open",
        "Database is locked. Call db.unlock(credentials) first."
      );
    }
    this.engine.open();
    return this;
  }
  /**
   * Lock a local authenticated database and zeroize encryption keys from memory.
   */
  async lock() {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    if (this.engine.isOpen()) {
      this.engine.close();
    }
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
    this.fieldKeyRing = null;
    this.jwt = null;
    this.storage.setKeyRing(null);
    this.locked = true;
  }
  /**
   * Unlock a locked local database with username/password or recoveryKey.
   */
  async unlock(creds) {
    if (!this.vault) {
      throw new KitDBError(
        "This database does not have a local authentication vault configured",
        "KITDB_NO_AUTH_VAULT"
      );
    }
    const keys = "recoveryKey" in creds ? this.vault.unlockWithRecoveryKey(creds.recoveryKey) : this.vault.initializeOrUnlock(creds).keys;
    this.purposeKeys = keys;
    this.fieldKeyRing = new KeyRing({ key: keys.fieldKey, keyId: keys.keyId });
    this.jwt = new KitJwt(keys.jwtKey);
    this.storage.setKeyRing(
      new KeyRing({ key: keys.objectKey, keyId: keys.keyId })
    );
    if (this.encryptedEngine) {
      this.encryptedEngine.keyRing.addAndActivateKey(
        keys.keyId,
        keys.databaseKey
      );
    }
    this.locked = false;
    await this.open();
    return this;
  }
  /**
   * Graceful shutdown: stops background workers, aborts active transactions,
   * zeroizes keys in memory, and closes the storage engine.
   */
  async close() {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    if (this.remoteEngine) {
      await this.remoteEngine.disconnectRemote();
    } else {
      this.engine.close();
    }
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
  }
  getEngine() {
    if (this.locked) {
      throw new KitAccessDeniedError("access", "Database is locked");
    }
    if (!this.engine.isOpen()) {
      this.engine.open();
    }
    return this.engine;
  }
  getChangeLog() {
    return this.changeLog;
  }
  getFieldKeyRing() {
    return this.fieldKeyRing;
  }
  assertPermission(action, resource) {
    this.accessControl.assertPermission(action, resource);
  }
  recordMetric(op, durationMs, details) {
    this.metrics.recordOp(op, durationMs, details);
  }
  createCredentialStore(masterKey) {
    return new CredentialStore(() => this.getEngine(), masterKey);
  }
  rotateEncryptionKey(newKeyId, newKey) {
    this.accessControl.assertPermission("admin", "encryption");
    if (!this.encryptedEngine) {
      throw new KitDBError(
        "Encryption at rest is not enabled on this KitDB instance",
        "KITDB_NOT_ENCRYPTED"
      );
    }
    const result = this.encryptedEngine.rotateKey(newKeyId, newKey);
    this.audit.record("security.key_rotate", "success", {
      newKeyId,
      reencryptedCount: result.reencryptedCount
    });
    return result;
  }
  /**
   * Verify all `{ bucket, objectId }` references stored across all database documents
   * exist in Object Storage and report any missing or failed-backup objects.
   */
  async verifyObjectReferences() {
    const refs = [];
    for (const entry of this.getEngine().scan({ prefix: "doc:" })) {
      try {
        const doc = deserializeDoc(entry.value);
        extractObjectRefsFromValue(doc, refs);
      } catch {
      }
    }
    return this.storage.verifyReferences(refs);
  }
  // ---- Transactions ----
  startSession() {
    return this.transactions.startSession();
  }
  async withTransaction(fn, options) {
    return this.transactions.withTransaction(fn, options);
  }
  // ---- ODM Model Registry ----
  model(name, schema, options) {
    if (!schema) {
      const existing = this.models.get(name);
      if (!existing) {
        throw new KitDBError(
          `Model "${name}" has not been registered.`,
          "KITDB_MISSING_MODEL"
        );
      }
      return existing;
    }
    const kitSchema = schema instanceof Schema ? schema : new Schema(schema, options);
    const created = createModel(
      this,
      name,
      kitSchema
    );
    this.models.set(name, created);
    return created;
  }
  getModel(name) {
    return this.models.get(name);
  }
  getModelByCollection(collectionName) {
    for (const m of this.models.values()) {
      if (m.collectionName === collectionName) return m;
    }
    return void 0;
  }
  listCollections() {
    const cols = /* @__PURE__ */ new Set();
    for (const m of this.models.values()) {
      cols.add(m.collectionName);
    }
    for (const e of this.getEngine().scan({ prefix: "doc:" })) {
      const rest = e.key.slice(4);
      const colonIdx = rest.indexOf(":");
      if (colonIdx > 0) cols.add(rest.slice(0, colonIdx));
    }
    return Array.from(cols);
  }
  modelNames() {
    return Array.from(this.models.keys());
  }
  deleteModel(name) {
    return this.models.delete(name);
  }
  // ---- Low-Level Key-Value, Snapshots, Integrity & Compaction ----
  put(key, value, sync) {
    this.accessControl.assertPermission("write", key);
    const start = performance.now();
    this.getEngine().put(key, value, sync);
    this.metrics.recordOp("write", performance.now() - start);
  }
  get(key) {
    this.accessControl.assertPermission("read", key);
    const start = performance.now();
    const res = this.getEngine().get(key);
    this.metrics.recordOp("read", performance.now() - start);
    return res;
  }
  del(key, sync) {
    this.accessControl.assertPermission("delete", key);
    const start = performance.now();
    this.getEngine().del(key, sync);
    this.metrics.recordOp("delete", performance.now() - start);
  }
  batch(ops, sync) {
    this.accessControl.assertPermission("write", "batch");
    const start = performance.now();
    this.getEngine().batch(ops, sync);
    this.metrics.recordOp("write", performance.now() - start);
  }
  async batchAsync(ops, sync) {
    this.accessControl.assertPermission("write", "batch");
    const start = performance.now();
    await this.getEngine().batchAsync(ops, sync);
    this.metrics.recordOp("write", performance.now() - start);
  }
  scan(options) {
    this.accessControl.assertPermission("read", options?.prefix);
    const start = performance.now();
    const res = this.getEngine().scan(options);
    this.metrics.recordOp("read", performance.now() - start);
    return res;
  }
  async scanAsync(options) {
    this.accessControl.assertPermission("read", options?.prefix);
    const start = performance.now();
    const res = await this.getEngine().scanAsync(options);
    this.metrics.recordOp("read", performance.now() - start);
    return res;
  }
  createSnapshot() {
    return this.getEngine().createSnapshot();
  }
  verifyIntegrity() {
    return this.getEngine().verifyIntegrity();
  }
  repair() {
    this.accessControl.assertPermission("admin", "repair");
    this.getEngine().repair();
    this.audit.record("db.repair", "success");
  }
  compactRange(start, end) {
    this.accessControl.assertPermission("admin", "compact");
    this.getEngine().compactRange(start, end);
  }
  async compactRangeAsync(start, end) {
    this.accessControl.assertPermission("admin", "compact");
    await this.getEngine().compactRangeAsync(start, end);
  }
  stats() {
    return this.engine.getStats();
  }
  workerStatuses() {
    return this.workers.getAllStatuses();
  }
  // ---- Health Check & Built-in Benchmarks ----
  healthCheck(options = {}) {
    const storage = this.engine.getStats();
    const txStats = this.transactions.getStats();
    const metricsSnap = this.metrics.snapshot();
    const checks = {
      databaseOpen: {
        ok: storage.isOpen && !this.locked,
        detail: this.locked ? "Database is locked" : storage.isOpen ? "Database is open" : "Database is closed"
      },
      writeProbe: { ok: false }
    };
    if (this.provider === "local" && this.location !== ":memory:") {
      const cap = checkDiskCapacity(this.location, 1024 * 1024);
      checks.diskCapacity = {
        ok: cap.ok,
        detail: cap.freeBytes !== void 0 ? `${Math.round(cap.freeBytes / (1024 * 1024))} MB free` : "Capacity check OK"
      };
    }
    const failedWorkers = this.workers.getAllStatuses().filter((w) => w.consecutiveFailures > 0);
    checks.backgroundWorkers = {
      ok: failedWorkers.length === 0,
      detail: failedWorkers.length === 0 ? `${this.workers.getAllStatuses().length} worker(s) healthy` : `Failing workers: ${failedWorkers.map((w) => w.name).join(", ")}`
    };
    let integrity;
    if (storage.isOpen && !this.locked) {
      try {
        const probeKey = "__kitdb_health__";
        const probeVal = String(Date.now());
        this.engine.put(probeKey, probeVal);
        const readBack = this.engine.get(probeKey);
        this.engine.del(probeKey);
        checks.writeProbe = {
          ok: readBack === probeVal,
          detail: readBack === probeVal ? "Read/write probe OK" : "Probe value mismatch"
        };
      } catch (err) {
        checks.writeProbe = {
          ok: false,
          detail: err instanceof Error ? err.message : String(err)
        };
      }
      if (options.verifyIntegrity) {
        integrity = this.engine.verifyIntegrity();
        checks.integrity = {
          ok: integrity.ok,
          detail: integrity.ok ? `${integrity.keysVerified} keys verified` : integrity.error
        };
      }
    }
    const allOk = Object.values(checks).every((c) => c.ok);
    const status = !checks.databaseOpen.ok ? "unhealthy" : allOk ? "healthy" : "degraded";
    return {
      status,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      engine: this.provider === "local" ? this.engineName : `remote-${this.provider}`,
      storage,
      integrity,
      transactions: txStats,
      metrics: metricsSnap,
      checks
    };
  }
  async benchmark(options = {}) {
    const records = options.records ?? 200;
    const batchSize = options.batchSize ?? 50;
    const workers = options.concurrentWorkers ?? 4;
    const engine = this.getEngine();
    const prefix = `__bench_${Date.now()}:`;
    const t0 = performance.now();
    for (let i = 0; i < records; i++) {
      engine.put(`${prefix}seq:${i}`, JSON.stringify({ i, payload: "kitdb-bench" }));
    }
    const seqWriteMs = Math.max(performance.now() - t0, 0.01);
    const t1 = performance.now();
    for (let i = 0; i < records; i += batchSize) {
      const ops = [];
      for (let j = i; j < Math.min(i + batchSize, records); j++) {
        ops.push({
          type: "put",
          key: `${prefix}bat:${j}`,
          value: JSON.stringify({ j, payload: "kitdb-batch" })
        });
      }
      await engine.batchAsync(ops);
    }
    const batchWriteMs = Math.max(performance.now() - t1, 0.01);
    const t2 = performance.now();
    for (let i = 0; i < records; i++) {
      engine.get(`${prefix}seq:${i}`);
    }
    const pointReadMs = Math.max(performance.now() - t2, 0.01);
    const t3 = performance.now();
    const perWorker = Math.max(1, Math.floor(records / workers));
    await Promise.all(
      Array.from({ length: workers }, async (_, w) => {
        for (let i = 0; i < perWorker; i++) {
          const k = `${prefix}conc:${w}:${i}`;
          await engine.batchAsync([{ type: "put", key: k, value: "ok" }]);
          engine.get(k);
        }
      })
    );
    const concurrentMs = Math.max(performance.now() - t3, 0.01);
    const benchKeys = engine.scan({ prefix });
    if (benchKeys.length > 0) {
      engine.batch(benchKeys.map((e) => ({ type: "del", key: e.key })));
    }
    const r = (n) => Math.round(n * 100) / 100;
    return {
      records,
      sequentialWriteMs: r(seqWriteMs),
      sequentialWritesPerSec: r(records / seqWriteMs * 1e3),
      batchWriteMs: r(batchWriteMs),
      batchWritesPerSec: r(records / batchWriteMs * 1e3),
      pointReadMs: r(pointReadMs),
      pointReadsPerSec: r(records / pointReadMs * 1e3),
      concurrentMixedMs: r(concurrentMs),
      concurrentOpsPerSec: r(perWorker * workers * 2 / concurrentMs * 1e3)
    };
  }
  async dropDatabase() {
    this.accessControl.assertPermission("admin", "dropDatabase");
    const engine = this.getEngine();
    const entries = engine.scan();
    if (entries.length > 0) {
      engine.batch(entries.map((e) => ({ type: "del", key: e.key })));
    }
  }
  async destroy() {
    await this.workers.stopAll();
    await this.transactions.abortAllActive();
    this.models.clear();
    this.engine.destroy();
    this.purposeKeys?.zeroize();
    this.purposeKeys = null;
  }
};

// src/index.ts
var defaultConnection = null;
var pendingModels = /* @__PURE__ */ new Map();
async function connect(configOrLocation = "./kitdb-data", options) {
  if (defaultConnection && defaultConnection.isOpen) {
    await defaultConnection.close();
  }
  if (typeof configOrLocation === "object" && configOrLocation !== null) {
    defaultConnection = await KitDB.connect(configOrLocation);
  } else {
    defaultConnection = new KitDB(configOrLocation, options);
    await defaultConnection.open();
  }
  for (const [name, entry] of pendingModels.entries()) {
    defaultConnection.model(name, entry.schema);
  }
  return defaultConnection;
}
async function disconnect() {
  if (defaultConnection) {
    await defaultConnection.close();
    defaultConnection = null;
  }
}
function model(name, schema, options) {
  if (!defaultConnection) {
    if (!schema) {
      const pending = pendingModels.get(name);
      if (pending?.model) {
        return pending.model;
      }
      throw new KitDBError(
        `Model "${name}" is not registered. Call kitdb.connect() and define the model first.`,
        "KITDB_MISSING_MODEL"
      );
    }
    const kitSchema = schema instanceof Schema ? schema : new Schema(schema, options);
    const lazyHost = {
      getEngine() {
        if (!defaultConnection) {
          throw new KitDBError(
            "KitDB is not connected. Call `await kitdb.connect(...)` before querying.",
            "KITDB_NOT_CONNECTED"
          );
        }
        return defaultConnection.getEngine();
      },
      getModel(targetName) {
        return defaultConnection?.getModel(targetName) ?? pendingModels.get(targetName)?.model;
      },
      getChangeLog() {
        return defaultConnection.changeLog;
      },
      getFieldKeyRing() {
        return defaultConnection?.getFieldKeyRing() ?? null;
      },
      assertPermission(action, resource) {
        defaultConnection?.assertPermission(action, resource);
      },
      recordMetric(op, durationMs, details) {
        defaultConnection?.recordMetric(op, durationMs, details);
      }
    };
    const m = createModel(
      lazyHost,
      name,
      kitSchema
    );
    pendingModels.set(name, {
      schema: kitSchema,
      model: m
    });
    return m;
  }
  return defaultConnection.model(
    name,
    schema,
    options
  );
}
function getConnection() {
  return defaultConnection;
}
var Types = {
  ...SchemaTypes,
  ObjectId,
  Decimal128
};
var kitdb = {
  KitDB,
  Schema,
  Types,
  SchemaTypes,
  ObjectId,
  Decimal128,
  KitDocument,
  KitQuery,
  VirtualType,
  TransactionManager,
  TransactionSession,
  LockManager,
  BackupManager,
  ManagedDatabaseBackupService,
  ObjectStorageManager,
  ObjectBucket,
  FilesystemObjectBackupDestination,
  CloudObjectBackupDestination,
  BackgroundWorkerManager,
  RecoveryManager,
  RemoteProviderEngine,
  ChangeLog,
  SyncManager,
  FilesystemSyncAdapter,
  MongoSyncAdapter,
  PostgresSyncAdapter,
  MigrationManager,
  LocalAuthVault,
  KitJwt,
  KeyRing,
  EncryptedStorageEngine,
  CredentialStore,
  AccessController,
  AuditLogger,
  MetricsCollector,
  connect,
  disconnect,
  model,
  getConnection,
  validateConnectionConfig,
  validateObjectBackupConfig,
  validateExternalTlsUrl,
  mergeUriWithAuth,
  deriveAutoBackupPath,
  hashPassword,
  verifyPassword,
  derivePurposeKeys,
  detectFileSignature,
  processImageBuffer,
  isNativeAvailable,
  getNativeVersion,
  z: import_zod2.z,
  errors: {
    KitDBError,
    KitValidationError,
    KitDuplicateKeyError,
    KitDocumentNotFoundError,
    KitCastError,
    KitTransactionError,
    KitTransactionConflictError,
    KitTransactionTimeoutError,
    KitAccessDeniedError,
    KitBackupError,
    KitSyncError
  }
};
var index_default = kitdb;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AccessController,
  AuditLogger,
  BackgroundWorkerManager,
  BackupManager,
  ChangeLog,
  CloudObjectBackupDestination,
  CredentialStore,
  Decimal128,
  Decimal128Type,
  EncryptedStorageEngine,
  FileStorageEngine,
  FilesystemObjectBackupDestination,
  FilesystemSyncAdapter,
  KeyRing,
  KitAccessDeniedError,
  KitBackupError,
  KitCastError,
  KitDB,
  KitDBError,
  KitDocument,
  KitDocumentNotFoundError,
  KitDuplicateKeyError,
  KitJwt,
  KitQuery,
  KitSyncError,
  KitTransactionConflictError,
  KitTransactionError,
  KitTransactionTimeoutError,
  KitValidationError,
  LocalAuthVault,
  LockManager,
  ManagedDatabaseBackupService,
  MemoryStorageEngine,
  MetricsCollector,
  MigrationManager,
  MixedType,
  MongoSyncAdapter,
  NativeKitDBEngine,
  ObjectBucket,
  ObjectId,
  ObjectIdType,
  ObjectStorageManager,
  PostgresSyncAdapter,
  RecoveryManager,
  RemoteProviderEngine,
  Schema,
  SchemaTypes,
  SyncManager,
  TransactionManager,
  TransactionSession,
  Types,
  VirtualType,
  checkDiskCapacity,
  connect,
  createObjectBackupDestination,
  decryptBuffer,
  decryptString,
  deriveAutoBackupPath,
  derivePurposeKeys,
  deserializeDoc,
  detectFileSignature,
  disconnect,
  encryptBuffer,
  encryptString,
  getConnection,
  getNativeVersion,
  hashPassword,
  isNativeAvailable,
  mergeUriWithAuth,
  model,
  processImageBuffer,
  serializeDoc,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
  validateConnectionConfig,
  validateExternalTlsUrl,
  validateObjectBackupConfig,
  verifyPassword,
  z
});
//# sourceMappingURL=index.cjs.map