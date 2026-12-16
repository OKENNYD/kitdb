import { z } from 'zod';
import { Decimal128 } from '../decimal128.js';
import { ObjectId } from '../object-id.js';
import {
  Decimal128Type,
  MixedType,
  ObjectIdType,
  type FieldValidator,
  type IndexDefinition,
  type SchemaDefinition,
  type SchemaFieldDefinition,
  type SchemaFieldOptions,
  type SchemaOptions,
  type ValidatorRule,
} from './types.js';

export interface CompiledSchemaMetadata {
  zodSchema: z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>;
  uniquePaths: string[];
  indexedPaths: string[];
  immutablePaths: string[];
  hiddenPaths: string[];
  encryptedPaths: string[];
  refMap: Record<string, { ref: string; isArray: boolean }>;
  aliases: Record<string, string>;
  datePaths: Set<string>;
  bufferPaths: Set<string>;
  paths: Record<string, SchemaFieldOptions>;
  timestamps: { createdAt: string | null; updatedAt: string | null };
  versionKey: string | false;
  hasId: boolean;
}

function isZodType(val: unknown): val is z.ZodTypeAny {
  return (
    val !== null &&
    typeof val === 'object' &&
    '_def' in (val as Record<string, unknown>) &&
    typeof (val as z.ZodTypeAny).safeParse === 'function'
  );
}

function isKitSchemaLike(
  val: unknown
): val is { __isKitSchema: true; toZod(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam>; getMetadata(): CompiledSchemaMetadata } {
  return (
    val !== null &&
    typeof val === 'object' &&
    (val as Record<string, unknown>).__isKitSchema === true
  );
}

function isTypeToken(val: unknown): boolean {
  if (isZodType(val) || isKitSchemaLike(val)) return true;
  if (
    val === String ||
    val === Number ||
    val === Boolean ||
    val === Date ||
    val === BigInt ||
    val === Buffer ||
    val === Array ||
    val === Object ||
    val === Map ||
    val === MixedType ||
    val === ObjectIdType ||
    val === ObjectId ||
    val === Decimal128Type ||
    val === Decimal128
  ) {
    return true;
  }
  if (typeof val === 'string') {
    return [
      'String',
      'Number',
      'Boolean',
      'Date',
      'BigInt',
      'Buffer',
      'Mixed',
      'ObjectId',
      'Array',
      'Map',
      'Decimal128',
    ].includes(val);
  }
  return false;
}

function isFieldOptionsObject(val: unknown): val is SchemaFieldOptions {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  if (isZodType(val) || isKitSchemaLike(val)) return false;
  const obj = val as Record<string, unknown>;
  if (!('type' in obj)) return false;
  // Distinguish `{ type: String, required: true }` from nested doc `{ type: { type: String }, name: String }`
  // If `obj.type` itself is a valid type token, array of type token, or KitSchema, treat as FieldOptions
  // unless `obj.type` is a plain object that itself looks like a FieldOptions (i.e. a field literally named "type").
  if (isTypeToken(obj.type) || Array.isArray(obj.type)) {
    return true;
  }
  // Check if any known Mongoose field option keys exist alongside `type`
  const knownOptionKeys = new Set([
    'type',
    'required',
    'default',
    'unique',
    'index',
    'sparse',
    'min',
    'max',
    'minlength',
    'minLength',
    'maxlength',
    'maxLength',
    'enum',
    'match',
    'trim',
    'lowercase',
    'uppercase',
    'immutable',
    'select',
    'ref',
    'alias',
    'validate',
    'zod',
  ]);
  const keys = Object.keys(obj);
  if (keys.length > 1 && keys.every((k) => knownOptionKeys.has(k))) {
    return true;
  }
  return false;
}

function extractTuple<T>(
  val: T | [T, string] | undefined
): { value: T; message?: string } | null {
  if (val === undefined) return null;
  if (Array.isArray(val) && val.length >= 1) {
    return { value: val[0] as T, message: val[1] as string | undefined };
  }
  return { value: val as T };
}

function normalizeValidators(validate?: FieldValidator): ValidatorRule[] {
  if (!validate) return [];
  const list = Array.isArray(validate) ? validate : [validate];
  return list.map((item) =>
    typeof item === 'function' ? { validator: item } : item
  );
}

function resolveTimestamps(
  opt?: SchemaOptions['timestamps']
): { createdAt: string | null; updatedAt: string | null } {
  if (!opt) return { createdAt: null, updatedAt: null };
  if (opt === true) return { createdAt: 'createdAt', updatedAt: 'updatedAt' };
  const createdAt =
    opt.createdAt === true
      ? 'createdAt'
      : typeof opt.createdAt === 'string'
        ? opt.createdAt
        : null;
  const updatedAt =
    opt.updatedAt === true
      ? 'updatedAt'
      : typeof opt.updatedAt === 'string'
        ? opt.updatedAt
        : null;
  return { createdAt, updatedAt };
}

function buildPrimitiveZod(
  token: unknown,
  fieldPath: string,
  opts: SchemaFieldOptions,
  ctx: CompilerContext
): z.ZodTypeAny {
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

  // String
  if (token === String || token === 'String') {
    let s = z.string({
      invalid_type_error: `Path \`${fieldPath}\` must be a String`,
    });

    const minLen = extractTuple(opts.minlength ?? opts.minLength);
    if (minLen) {
      s = s.min(
        minLen.value,
        minLen.message ??
          `Path \`${fieldPath}\` is shorter than the minimum allowed length (${minLen.value})`
      );
    }

    const maxLen = extractTuple(opts.maxlength ?? opts.maxLength);
    if (maxLen) {
      s = s.max(
        maxLen.value,
        maxLen.message ??
          `Path \`${fieldPath}\` is longer than the maximum allowed length (${maxLen.value})`
      );
    }

    const match = extractTuple(opts.match);
    if (match) {
      s = s.regex(
        match.value,
        match.message ?? `Path \`${fieldPath}\` is invalid`
      );
    }

    // Apply optional Zod callback directly to the ZodString BEFORE wrapping with trim/lowercase/uppercase preprocess
    let finalStringSchema: z.ZodTypeAny = s;
    if (typeof opts.zod === 'function') {
      finalStringSchema = opts.zod(s);
    }

    // Apply trim / lowercase / uppercase before validation via preprocess
    if (opts.trim || opts.lowercase || opts.uppercase) {
      return z.preprocess((val) => {
        if (typeof val !== 'string') return val;
        let out = val;
        if (opts.trim) out = out.trim();
        if (opts.lowercase) out = out.toLowerCase();
        if (opts.uppercase) out = out.toUpperCase();
        return out;
      }, finalStringSchema);
    }

    return finalStringSchema;
  }

  // Decimal128 (exact monetary/financial precision)
  if (token === Decimal128 || token === Decimal128Type || token === 'Decimal128') {
    let dec: z.ZodTypeAny = z.preprocess(
      (val) => {
        if (val instanceof Decimal128) return val;
        if (
          val !== null &&
          typeof val === 'object' &&
          (val as Record<string, unknown>).__kitType === 'Decimal128'
        ) {
          return new Decimal128(String((val as { v: string }).v));
        }
        if (Decimal128.isValid(val)) {
          return new Decimal128(val as string | number | bigint);
        }
        return val;
      },
      z.instanceof(Decimal128, {
        message: `Path \`${fieldPath}\` must be a valid Decimal128`,
      })
    );

    const min = extractTuple(opts.min);
    if (min && (typeof min.value === 'number' || typeof min.value === 'string')) {
      const minDec = new Decimal128(min.value);
      dec = dec.refine((v) => (v as Decimal128).cmp(minDec) >= 0, {
        message:
          min.message ??
          `Path \`${fieldPath}\` is less than minimum allowed value (${minDec.toString()})`,
      });
    }
    const max = extractTuple(opts.max);
    if (max && (typeof max.value === 'number' || typeof max.value === 'string')) {
      const maxDec = new Decimal128(max.value);
      dec = dec.refine((v) => (v as Decimal128).cmp(maxDec) <= 0, {
        message:
          max.message ??
          `Path \`${fieldPath}\` is more than maximum allowed value (${maxDec.toString()})`,
      });
    }
    return dec;
  }

  // BigInt
  if (token === BigInt || token === 'BigInt') {
    return z.preprocess(
      (val) => {
        if (typeof val === 'bigint') return val;
        if (typeof val === 'number' && Number.isInteger(val)) return BigInt(val);
        if (typeof val === 'string' && /^[+-]?\d+$/.test(val.trim())) {
          return BigInt(val.trim());
        }
        return val;
      },
      z.bigint({
        invalid_type_error: `Path \`${fieldPath}\` must be a BigInt`,
      })
    );
  }

  // Number
  if (token === Number || token === 'Number') {
    let n = z.number({
      invalid_type_error: `Path \`${fieldPath}\` must be a Number`,
    });

    const min = extractTuple(opts.min);
    if (min && typeof min.value === 'number') {
      n = n.min(
        min.value,
        min.message ??
          `Path \`${fieldPath}\` (${min.value}) is less than minimum allowed value`
      );
    }

    const max = extractTuple(opts.max);
    if (max && typeof max.value === 'number') {
      n = n.max(
        max.value,
        max.message ??
          `Path \`${fieldPath}\` (${max.value}) is more than maximum allowed value`
      );
    }

    return n;
  }

  // Boolean
  if (token === Boolean || token === 'Boolean') {
    return z.boolean({
      invalid_type_error: `Path \`${fieldPath}\` must be a Boolean`,
    });
  }

  // Date
  if (token === Date || token === 'Date') {
    ctx.datePaths.add(fieldPath);
    let d = z.date({
      invalid_type_error: `Path \`${fieldPath}\` must be a valid Date`,
    });

    const min = extractTuple(opts.min);
    if (min) {
      const minDate = min.value instanceof Date ? min.value : new Date(min.value);
      d = d.min(
        minDate,
        min.message ??
          `Path \`${fieldPath}\` is before minimum allowed date (${minDate.toISOString()})`
      );
    }

    const max = extractTuple(opts.max);
    if (max) {
      const maxDate = max.value instanceof Date ? max.value : new Date(max.value);
      d = d.max(
        maxDate,
        max.message ??
          `Path \`${fieldPath}\` is after maximum allowed date (${maxDate.toISOString()})`
      );
    }

    return z.preprocess((val) => {
      if (val instanceof Date) return val;
      if (typeof val === 'string' || typeof val === 'number') {
        const parsed = new Date(val);
        if (!Number.isNaN(parsed.getTime())) return parsed;
      }
      return val;
    }, d);
  }

  // Buffer
  if (token === Buffer || token === 'Buffer') {
    ctx.bufferPaths.add(fieldPath);
    return z.preprocess((val) => {
      if (Buffer.isBuffer(val)) return val;
      if (val instanceof Uint8Array) return Buffer.from(val);
      if (
        val !== null &&
        typeof val === 'object' &&
        (val as Record<string, unknown>).type === 'Buffer' &&
        Array.isArray((val as Record<string, unknown>).data)
      ) {
        return Buffer.from((val as { data: number[] }).data);
      }
      return val;
    }, z.instanceof(Buffer, { message: `Path \`${fieldPath}\` must be a Buffer` }));
  }

  // ObjectId
  if (token === ObjectIdType || token === ObjectId || token === 'ObjectId') {
    return z.preprocess(
      (val) => {
        if (val instanceof ObjectId) return val.toHexString();
        return val;
      },
      z
        .string({
          invalid_type_error: `Path \`${fieldPath}\` must be a valid ObjectId`,
        })
        .refine((v) => ObjectId.isValid(v), {
          message: `Path \`${fieldPath}\` must be a valid 24-character hex ObjectId`,
        })
        .transform((v) => v.toLowerCase())
    );
  }

  // Array (bare)
  if (token === Array || token === 'Array') {
    return z.array(z.any());
  }

  // Map
  if (token === Map || token === 'Map') {
    return z.record(z.string(), z.any());
  }

  // Mixed / Object
  if (token === MixedType || token === 'Mixed' || token === Object) {
    return z.any();
  }

  // Nested plain SchemaDefinition inside `type: { ... }`
  if (token !== null && typeof token === 'object' && !Array.isArray(token)) {
    return compileObjectDefinition(token as SchemaDefinition, fieldPath, ctx);
  }

  return z.any();
}

interface CompilerContext {
  uniquePaths: string[];
  indexedPaths: string[];
  immutablePaths: string[];
  hiddenPaths: string[];
  encryptedPaths: string[];
  refMap: Record<string, { ref: string; isArray: boolean }>;
  aliases: Record<string, string>;
  datePaths: Set<string>;
  bufferPaths: Set<string>;
  paths: Record<string, SchemaFieldOptions>;
}

function compileField(
  def: SchemaFieldDefinition,
  fieldPath: string,
  ctx: CompilerContext
): z.ZodTypeAny {
  // Case 1: Shorthand array: [String] or [{ type: String, ref: 'Tag' }] or [{ title: String }]
  if (Array.isArray(def)) {
    const arrDef = def as unknown[];
    if (arrDef.length === 0) {
      ctx.paths[fieldPath] = { type: Array };
      return z.array(z.any()).default([]);
    }
    const itemDef = arrDef[0];
    let itemZod: z.ZodTypeAny;
    if (isFieldOptionsObject(itemDef)) {
      if (itemDef.ref) {
        ctx.refMap[fieldPath] = { ref: itemDef.ref, isArray: true };
      }
      itemZod = compileFieldOptions(itemDef, `${fieldPath}[]`, ctx, true);
    } else if (isTypeToken(itemDef)) {
      itemZod = buildPrimitiveZod(itemDef, `${fieldPath}[]`, { type: itemDef as SchemaFieldOptions['type'] }, ctx);
    } else {
      itemZod = compileObjectDefinition(itemDef as SchemaDefinition, `${fieldPath}[]`, ctx);
    }
    ctx.paths[fieldPath] = { type: def as SchemaFieldOptions['type'] };
    return z.array(itemZod).default([]);
  }

  // Case 2: Direct type token (String, Number, z.string(), nested Schema, etc.)
  if (isTypeToken(def)) {
    const opts: SchemaFieldOptions = { type: def as SchemaFieldOptions['type'] };
    ctx.paths[fieldPath] = opts;
    return compileFieldOptions(opts, fieldPath, ctx, false);
  }

  // Case 3: Full Mongoose field options object: { type: String, required: true, ... }
  if (isFieldOptionsObject(def)) {
    ctx.paths[fieldPath] = def;
    return compileFieldOptions(def, fieldPath, ctx, false);
  }

  // Case 4: Plain nested object definition: { city: String, zip: { type: String, required: true } }
  if (def !== null && typeof def === 'object') {
    const nestedZod = compileObjectDefinition(def as SchemaDefinition, fieldPath, ctx);
    return nestedZod.optional();
  }

  return z.any().optional();
}

function compileFieldOptions(
  opts: SchemaFieldOptions,
  fieldPath: string,
  ctx: CompilerContext,
  isArrayElement: boolean
): z.ZodTypeAny {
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
        isArray: Array.isArray(opts.type),
      };
    }
  }

  let fieldZod: z.ZodTypeAny;

  if (opts.zod && isZodType(opts.zod)) {
    fieldZod = opts.zod;
  } else if (Array.isArray(opts.type)) {
    const inner = opts.type[0];
    let elemZod: z.ZodTypeAny;
    if (!inner) {
      elemZod = z.any();
    } else if (isFieldOptionsObject(inner)) {
      if (inner.ref && !isArrayElement) {
        ctx.refMap[fieldPath] = { ref: inner.ref, isArray: true };
      }
      elemZod = compileFieldOptions(inner, `${fieldPath}[]`, ctx, true);
    } else if (isTypeToken(inner)) {
      elemZod = buildPrimitiveZod(inner, `${fieldPath}[]`, { type: inner as SchemaFieldOptions['type'] }, ctx);
    } else {
      elemZod = compileObjectDefinition(inner as SchemaDefinition, `${fieldPath}[]`, ctx);
    }
    fieldZod = z.array(elemZod);
  } else {
    fieldZod = buildPrimitiveZod(opts.type, fieldPath, opts, ctx);
  }

  // Apply enum constraint via Zod refine
  if (opts.enum !== undefined) {
    const enumValues = Array.isArray(opts.enum)
      ? opts.enum
      : (opts.enum as { values: readonly unknown[]; message?: string }).values;
    const enumMessage = !Array.isArray(opts.enum)
      ? (opts.enum as { values: readonly unknown[]; message?: string }).message
      : undefined;

    fieldZod = fieldZod.refine((val) => enumValues.includes(val), {
      message:
        enumMessage ??
        `\`${fieldPath}\` must be one of: ${enumValues.map((v) => JSON.stringify(v)).join(', ')}`,
    });
  }

  // Apply custom Mongoose-style `validate` rules via Zod superRefine
  const validators = normalizeValidators(opts.validate);
  for (const rule of validators) {
    fieldZod = fieldZod.superRefine((val, refinementCtx) => {
      const ok = rule.validator(val);
      if (!ok) {
        const msg =
          typeof rule.message === 'function'
            ? rule.message({ value: val, path: fieldPath })
            : rule.message ?? `Validator failed for path \`${fieldPath}\``;
        refinementCtx.addIssue({
          code: z.ZodIssueCode.custom,
          message: msg,
        });
      }
    });
  }

  // Apply optional Zod callback refinement/transform (already applied for String tokens above)
  const isStringToken = opts.type === String || opts.type === 'String';
  if (typeof opts.zod === 'function' && !isStringToken) {
    fieldZod = opts.zod(fieldZod);
  }

  // Required vs Optional + Default
  const reqTuple = extractTuple(opts.required);
  const isRequired = reqTuple !== null && reqTuple.value === true;
  const requiredMsg =
    reqTuple?.message ?? `Path \`${fieldPath}\` is required.`;

  const hasDefault = 'default' in opts && opts.default !== undefined;

  if (hasDefault) {
    const defVal = opts.default;
    const getDefault = () =>
      typeof defVal === 'function' ? (defVal as () => unknown)() : cloneDefault(defVal);

    if (isRequired) {
      fieldZod = z.preprocess((val) => {
        if (val === undefined) return getDefault();
        return val;
      }, fieldZod);
    } else {
      fieldZod = z.preprocess((val) => {
        if (val === undefined) return getDefault();
        return val;
      }, fieldZod.optional());
    }
  } else if (isRequired) {
    // Reject undefined/null with custom Mongoose-style required message
    const innerSchema = fieldZod;
    fieldZod = z.preprocess(
      (val) => val,
      z
        .any()
        .superRefine((val, refinementCtx) => {
          if (val === undefined || val === null || val === '') {
            // For strings, Mongoose treats empty string '' as failing `required: true`
            if (
              val === '' &&
              opts.type !== String &&
              opts.type !== 'String'
            ) {
              // non-string will fail type check below
            } else {
              refinementCtx.addIssue({
                code: z.ZodIssueCode.custom,
                message: requiredMsg,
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
        })
        .transform((val) => {
          const res = innerSchema.safeParse(val);
          return res.success ? res.data : val;
        })
    );
  } else if (!isArrayElement) {
    fieldZod = fieldZod.optional();
  }

  return fieldZod;
}

function compileObjectDefinition(
  definition: SchemaDefinition,
  prefix: string,
  ctx: CompilerContext
): z.ZodObject<z.ZodRawShape> {
  const shape: z.ZodRawShape = {};
  for (const [key, fieldDef] of Object.entries(definition)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    shape[key] = compileField(fieldDef, fullPath, ctx);
  }
  return z.object(shape);
}

function cloneDefault(val: unknown): unknown {
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof ObjectId) return new ObjectId(val);
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (Array.isArray(val)) return val.map(cloneDefault);
  return { ...(val as Record<string, unknown>) };
}

export function compileSchemaToZod(
  definition: SchemaDefinition,
  options: SchemaOptions = {},
  extraIndexes: IndexDefinition[] = []
): CompiledSchemaMetadata {
  const ctx: CompilerContext = {
    uniquePaths: [],
    indexedPaths: [],
    immutablePaths: [],
    hiddenPaths: [],
    encryptedPaths: [],
    refMap: {},
    aliases: {},
    datePaths: new Set(),
    bufferPaths: new Set(),
    paths: {},
  };

  const shape: z.ZodRawShape = {};
  const hasId = options._id !== false;

  if (hasId && !('_id' in definition)) {
    shape._id = z
      .preprocess(
        (v) => (v instanceof ObjectId ? v.toHexString() : v),
        z.string().min(1)
      )
      .optional();
  }

  for (const [key, fieldDef] of Object.entries(definition)) {
    shape[key] = compileField(fieldDef, key, ctx);
  }

  const timestamps = resolveTimestamps(options.timestamps);
  if (timestamps.createdAt && !(timestamps.createdAt in shape)) {
    ctx.datePaths.add(timestamps.createdAt);
    shape[timestamps.createdAt] = z
      .preprocess(
        (v) => (typeof v === 'string' || typeof v === 'number' ? new Date(v) : v),
        z.date()
      )
      .optional();
  }
  if (timestamps.updatedAt && !(timestamps.updatedAt in shape)) {
    ctx.datePaths.add(timestamps.updatedAt);
    shape[timestamps.updatedAt] = z
      .preprocess(
        (v) => (typeof v === 'string' || typeof v === 'number' ? new Date(v) : v),
        z.date()
      )
      .optional();
  }

  const versionKey =
    options.versionKey === false ? false : (options.versionKey ?? '__v');
  if (versionKey && !(versionKey in shape)) {
    shape[versionKey] = z.number().int().nonnegative().optional();
  }

  // Incorporate explicit schema.index() definitions
  for (const idx of extraIndexes) {
    const fieldNames = Object.keys(idx.fields);
    if (fieldNames.length === 1) {
      const p = fieldNames[0];
      if (!ctx.indexedPaths.includes(p)) ctx.indexedPaths.push(p);
      if (idx.unique && !ctx.uniquePaths.includes(p)) ctx.uniquePaths.push(p);
    }
  }

  let zodSchema: z.ZodObject<z.ZodRawShape, z.UnknownKeysParam> = z.object(shape);
  if (options.strict === 'throw') {
    zodSchema = zodSchema.strict();
  } else if (options.strict === false) {
    zodSchema = zodSchema.passthrough();
  } else {
    // Mongoose default: strict = true strips unknown keys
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
    hasId,
  };
}
