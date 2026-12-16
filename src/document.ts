import { ObjectId } from './object-id.js';
import {
  getByPath,
  setByPath,
  structuredCloneDoc,
  valuesEqual,
} from './query/matcher.js';
import type { ProjectionSpec } from './query/matcher.js';
import type { PopulateOption } from './query/query.js';
import type { Schema } from './schema/schema.js';
import type { TransactionSession } from './transactions/transaction.js';

export interface SaveOptions {
  session?: TransactionSession;
}

export interface DocumentModelAdapter {
  readonly modelName: string;
  readonly schema: Schema;
  saveDocument(doc: KitDocument, options?: SaveOptions): Promise<KitDocument>;
  deleteDocument(doc: KitDocument, options?: SaveOptions): Promise<{ deletedCount: number }>;
  populateDocument(
    doc: Record<string, unknown>,
    populates: PopulateOption[],
    session?: TransactionSession
  ): Promise<Record<string, unknown>>;
}

export interface ToObjectOptions {
  virtuals?: boolean;
  getters?: boolean;
}

const INTERNAL_KEYS = new Set([
  '$__adapter',
  '$__schema',
  '$__data',
  '$__original',
  '$__modified',
  '$__isNew',
  '$locals',
]);

/**
 * Mongoose-like Document instance returned by `new Model(data)` and query methods.
 */
export class KitDocument<TDoc extends Record<string, unknown> = Record<string, unknown>> {
  public readonly $__adapter: DocumentModelAdapter;
  public readonly $__schema: Schema;
  public $__data: Record<string, unknown>;
  public $__original: Record<string, unknown> | null;
  public $__modified: Set<string>;
  public $__isNew: boolean;
  public $locals: Record<string, unknown> = {};

  // Index signature for dynamic schema field access in JS & TS
  [key: string]: unknown;

  constructor(
    adapter: DocumentModelAdapter,
    data: Record<string, unknown> = {},
    isNew = true
  ) {
    this.$__adapter = adapter;
    this.$__schema = adapter.schema;
    this.$__isNew = isNew;
    this.$__modified = new Set<string>();
    this.$__data = structuredCloneDoc(data);

    const meta = this.$__schema.getMetadata();
    if (meta.hasId && (this.$__data._id === undefined || this.$__data._id === null)) {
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

    // Bind schema.methods directly onto the proxy target
    for (const [methodName, fn] of Object.entries(this.$__schema.methods)) {
      Object.defineProperty(this, methodName, {
        value: fn,
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }

    // Return a Proxy so `doc.name`, `doc.email = ...`, virtuals, and `Object.keys(doc)` feel native like Mongoose!
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol') {
          if (prop === Symbol.for('nodejs.util.inspect.custom')) {
            return () => target.toObject({ virtuals: false });
          }
          return Reflect.get(target, prop, receiver);
        }
        if (INTERNAL_KEYS.has(prop) || prop in target) {
          const val = Reflect.get(target, prop, receiver);
          if (typeof val === 'function') {
            return val.bind(receiver);
          }
          return val;
        }
        // Built-in Mongoose `id` virtual
        if (prop === 'id' && target.$__schema.options.id !== false) {
          return target.$__data._id !== undefined ? String(target.$__data._id) : undefined;
        }
        // User-defined virtuals
        const virt = target.$__schema.virtuals[prop];
        if (virt && virt.getters.length > 0) {
          return virt.applyGetters(receiver as unknown as Record<string, unknown>);
        }
        // Schema aliases
        const aliasTarget = target.$__schema.getMetadata().aliases[prop];
        if (aliasTarget) {
          return getByPath(target.$__data, aliasTarget);
        }
        return target.$__data[prop];
      },

      set(target, prop, value, receiver) {
        if (typeof prop === 'symbol' || INTERNAL_KEYS.has(prop)) {
          return Reflect.set(target, prop, value, receiver);
        }
        if (prop === 'isNew') {
          target.$__isNew = Boolean(value);
          return true;
        }
        const virt = target.$__schema.virtuals[prop];
        if (virt && virt.setters.length > 0) {
          virt.applySetters(receiver as unknown as Record<string, unknown>, value);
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
        if (typeof prop === 'string') {
          if (prop in target.$__data) return true;
          if (prop in target.$__schema.virtuals) return true;
          if (prop === 'id' && target.$__schema.options.id !== false) return true;
        }
        return Reflect.has(target, prop);
      },

      ownKeys(target) {
        return Array.from(new Set(Object.keys(target.$__data)));
      },

      getOwnPropertyDescriptor(target, prop) {
        if (typeof prop === 'string' && prop in target.$__data) {
          return {
            enumerable: true,
            configurable: true,
            writable: true,
            value: target.$__data[prop],
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
  }

  get isNew(): boolean {
    return this.$__isNew;
  }

  set isNew(val: boolean) {
    this.$__isNew = val;
  }

  get(path: string): unknown {
    const virt = this.$__schema.virtuals[path];
    if (virt && virt.getters.length > 0) {
      return virt.applyGetters(this as unknown as Record<string, unknown>);
    }
    return getByPath(this.$__data, path);
  }

  set(path: string, value: unknown): this {
    const prev = getByPath(this.$__data, path);
    if (!valuesEqual(prev, value)) {
      this.$__modified.add(path);
    }
    setByPath(this.$__data, path, value);
    return this;
  }

  markModified(path: string): void {
    this.$__modified.add(path);
  }

  isModified(path?: string): boolean {
    if (!path) return this.$__modified.size > 0;
    if (this.$__modified.has(path)) return true;
    for (const m of this.$__modified) {
      if (m.startsWith(`${path}.`) || path.startsWith(`${m}.`)) return true;
    }
    return false;
  }

  modifiedPaths(): string[] {
    return Array.from(this.$__modified);
  }

  /**
   * Synchronously validate this document against the compiled Zod schema.
   */
  validateSync(): void {
    const parsed = this.$__schema.validateSync(
      this.$__data,
      this.$__adapter.modelName
    );
    this.$__data = parsed;
  }

  /**
   * Run pre/post validate hooks + Zod schema validation.
   */
  async validate(): Promise<void> {
    await this.$__schema.runPreHooks('validate', this);
    const parsed = await this.$__schema.validate(
      this.$__data,
      this.$__adapter.modelName
    );
    this.$__data = parsed;
    await this.$__schema.runPostHooks('validate', this, this);
  }

  /**
   * Persist this document to KitDB (validates via Zod, runs hooks, enforces unique indexes).
   */
  async save(options?: SaveOptions): Promise<this & TDoc> {
    await this.$__adapter.saveDocument(this, options);
    return this as unknown as this & TDoc;
  }

  /**
   * Remove this document from KitDB (runs pre/post deleteOne hooks, cleans up indexes).
   */
  async deleteOne(options?: SaveOptions): Promise<{ deletedCount: number }> {
    return this.$__adapter.deleteDocument(this, options);
  }

  /**
   * Populate referenced Model documents in-place.
   */
  async populate(
    pathOrOption: string | PopulateOption,
    select?: ProjectionSpec
  ): Promise<this> {
    const opts: PopulateOption[] =
      typeof pathOrOption === 'string'
        ? pathOrOption
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((p) => ({ path: p, select }))
        : [pathOrOption];
    this.$__data = await this.$__adapter.populateDocument(this.$__data, opts);
    return this;
  }

  toObject(options?: ToObjectOptions): TDoc {
    const useVirtuals =
      options?.virtuals ?? this.$__schema.options.toObject?.virtuals ?? false;
    const obj = structuredCloneDoc(this.$__data);
    if (useVirtuals) {
      if (this.$__schema.options.id !== false && obj._id !== undefined) {
        obj.id = String(obj._id);
      }
      for (const [name, virt] of Object.entries(this.$__schema.virtuals)) {
        if (virt.getters.length > 0) {
          obj[name] = virt.applyGetters(this as unknown as Record<string, unknown>);
        }
      }
    }
    return obj as TDoc;
  }

  toJSON(options?: ToObjectOptions): TDoc {
    const useVirtuals =
      options?.virtuals ?? this.$__schema.options.toJSON?.virtuals ?? false;
    return this.toObject({ virtuals: useVirtuals });
  }
}

export type HydratedDocument<
  TDoc extends Record<string, unknown> = Record<string, unknown>,
  TMethods extends Record<string, unknown> = Record<string, unknown>,
> = KitDocument<TDoc> & TDoc & TMethods;
