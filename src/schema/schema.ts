import type { z } from 'zod';
import { KitValidationError } from '../errors.js';
import {
  SchemaTypes,
  type HookEvent,
  type IndexDefinition,
  type PostHookFn,
  type PreHookFn,
  type SchemaDefinition,
  type SchemaFieldOptions,
  type SchemaOptions,
} from './types.js';
import {
  compileSchemaToZod,
  type CompiledSchemaMetadata,
} from './zod-compiler.js';

export class VirtualType {
  public readonly name: string;
  public getters: Array<(this: Record<string, unknown>, value: unknown) => unknown> = [];
  public setters: Array<(this: Record<string, unknown>, value: unknown) => void> = [];

  constructor(name: string) {
    this.name = name;
  }

  get(fn: (this: Record<string, unknown>, value: unknown) => unknown): this {
    this.getters.push(fn);
    return this;
  }

  set(fn: (this: Record<string, unknown>, value: unknown) => void): this {
    this.setters.push(fn);
    return this;
  }

  applyGetters(doc: Record<string, unknown>): unknown {
    let val: unknown;
    for (const fn of this.getters) {
      val = fn.call(doc, val);
    }
    return val;
  }

  applySetters(doc: Record<string, unknown>, value: unknown): void {
    for (const fn of this.setters) {
      fn.call(doc, value);
    }
  }
}

/**
 * Mongoose-like Schema class powered by Zod under the hood.
 *
 * Works identically in JavaScript and TypeScript:
 * ```ts
 * const userSchema = new Schema({
 *   name: { type: String, required: true, trim: true },
 *   email: { type: String, required: true, unique: true, lowercase: true },
 *   age: { type: Number, min: 0, max: 150, default: 18 },
 * }, { timestamps: true });
 * ```
 */
export class Schema<
  TDoc extends Record<string, unknown> = Record<string, unknown>,
  TMethods extends Record<string, (...args: never[]) => unknown> = Record<string, (...args: unknown[]) => unknown>,
  TStatics extends Record<string, (...args: never[]) => unknown> = Record<string, (...args: unknown[]) => unknown>,
> {
  public static readonly Types = SchemaTypes;
  public readonly __isKitSchema = true as const;

  public definition: SchemaDefinition;
  public readonly options: SchemaOptions;
  public methods: Record<string, (...args: unknown[]) => unknown> = {};
  public statics: Record<string, (...args: unknown[]) => unknown> = {};
  public virtuals: Record<string, VirtualType> = {};
  public indexes: IndexDefinition[] = [];

  private preHooks = new Map<HookEvent, PreHookFn[]>();
  private postHooks = new Map<HookEvent, PostHookFn[]>();
  private compiled: CompiledSchemaMetadata;

  // Phantom type carriers for TypeScript inference
  declare readonly _docType: TDoc;
  declare readonly _methodsType: TMethods;
  declare readonly _staticsType: TStatics;

  constructor(definition: SchemaDefinition = {}, options: SchemaOptions = {}) {
    this.definition = { ...definition };
    this.options = { strict: true, _id: true, id: true, ...options };
    this.compiled = compileSchemaToZod(this.definition, this.options, this.indexes);
  }

  /**
   * Returns the compiled underlying Zod object schema.
   */
  toZod(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam> {
    return this.compiled.zodSchema;
  }

  /**
   * Alias getter for the compiled Zod object schema.
   */
  get zodSchema(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam> {
    return this.compiled.zodSchema;
  }

  get paths(): Record<string, SchemaFieldOptions> {
    return this.compiled.paths;
  }

  getMetadata(): CompiledSchemaMetadata {
    return this.compiled;
  }

  private recompile(): void {
    this.compiled = compileSchemaToZod(this.definition, this.options, this.indexes);
  }

  /**
   * Add additional fields to the schema and recompile the Zod validator.
   */
  add(fields: SchemaDefinition): this {
    Object.assign(this.definition, fields);
    this.recompile();
    return this;
  }

  /**
   * Inspect a single field path configuration.
   */
  path(name: string): SchemaFieldOptions | undefined {
    return this.compiled.paths[name];
  }

  /**
   * Define a single or compound index (supports `{ unique: true }`).
   */
  index(
    fields: Record<string, 1 | -1>,
    options: { unique?: boolean; sparse?: boolean; name?: string } = {}
  ): this {
    this.indexes.push({
      fields,
      unique: options.unique,
      sparse: options.sparse,
      name: options.name,
    });
    this.recompile();
    return this;
  }

  /**
   * Define a Mongoose-style virtual property.
   */
  virtual(name: string): VirtualType {
    if (!this.virtuals[name]) {
      this.virtuals[name] = new VirtualType(name);
    }
    return this.virtuals[name];
  }

  /**
   * Register an instance method on documents of this schema.
   */
  method(name: string, fn: (...args: unknown[]) => unknown): this {
    this.methods[name] = fn;
    return this;
  }

  /**
   * Register a static method on models using this schema.
   */
  static(name: string, fn: (...args: unknown[]) => unknown): this {
    this.statics[name] = fn;
    return this;
  }

  /**
   * Register a Mongoose-style `pre` middleware hook.
   */
  pre(event: HookEvent, fn: PreHookFn): this {
    const list = this.preHooks.get(event) ?? [];
    list.push(fn);
    this.preHooks.set(event, list);
    return this;
  }

  /**
   * Register a Mongoose-style `post` middleware hook.
   */
  post(event: HookEvent, fn: PostHookFn): this {
    const list = this.postHooks.get(event) ?? [];
    list.push(fn);
    this.postHooks.set(event, list);
    return this;
  }

  /**
   * Apply a Mongoose-style schema plugin function.
   */
  plugin<TOpts = unknown>(
    fn: (schema: Schema<TDoc, TMethods, TStatics>, options?: TOpts) => void,
    options?: TOpts
  ): this {
    fn(this, options);
    return this;
  }

  /**
   * Run pre hooks for an event (supports both async functions and `next()` callbacks).
   */
  async runPreHooks(event: HookEvent, context: unknown): Promise<void> {
    const hooks = this.preHooks.get(event);
    if (!hooks || hooks.length === 0) return;

    for (const fn of hooks) {
      if (fn.length >= 1) {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const next = (err?: Error) => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve();
          };
          try {
            const ret = fn.call(context, next);
            if (ret && typeof (ret as Promise<void>).then === 'function') {
              (ret as Promise<void>).then(
                () => next(),
                (e) => next(e instanceof Error ? e : new Error(String(e)))
              );
            }
          } catch (e) {
            next(e instanceof Error ? e : new Error(String(e)));
          }
        });
      } else {
        await (fn as (this: unknown) => void | Promise<void>).call(context);
      }
    }
  }

  /**
   * Run post hooks for an event.
   */
  async runPostHooks(
    event: HookEvent,
    context: unknown,
    docOrResult: unknown
  ): Promise<void> {
    const hooks = this.postHooks.get(event);
    if (!hooks || hooks.length === 0) return;

    for (const fn of hooks) {
      if (fn.length >= 2) {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const next = (err?: Error) => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve();
          };
          try {
            const ret = fn.call(context, docOrResult, next);
            if (ret && typeof (ret as Promise<void>).then === 'function') {
              (ret as Promise<void>).then(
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
  validateSync(data: Record<string, unknown>, modelName?: string): Record<string, unknown> {
    // Map aliases onto real field names before Zod parsing
    const input: Record<string, unknown> = { ...data };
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
    return result.data as Record<string, unknown>;
  }

  /**
   * Async validation wrapper (compatible with Mongoose `validate()`).
   */
  async validate(
    data: Record<string, unknown>,
    modelName?: string
  ): Promise<Record<string, unknown>> {
    return this.validateSync(data, modelName);
  }
}
