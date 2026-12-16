import type { z } from 'zod';
import { Decimal128 } from '../decimal128.js';
import { ObjectId } from '../object-id.js';

/**
 * Sentinel classes for Mongoose-compatible Schema.Types.*
 */
export class MixedType {
  static readonly schemaName = 'Mixed';
}

export class ObjectIdType {
  static readonly schemaName = 'ObjectId';
}

export class Decimal128Type {
  static readonly schemaName = 'Decimal128';
}

export const SchemaTypes = {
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
  Decimal128,
} as const;

export type SchemaTypeToken =
  | StringConstructor
  | NumberConstructor
  | BooleanConstructor
  | DateConstructor
  | BigIntConstructor
  | typeof Buffer
  | ArrayConstructor
  | ObjectConstructor
  | MapConstructor
  | typeof MixedType
  | typeof ObjectIdType
  | typeof ObjectId
  | typeof Decimal128Type
  | typeof Decimal128
  | 'String'
  | 'Number'
  | 'Boolean'
  | 'Date'
  | 'BigInt'
  | 'Buffer'
  | 'Mixed'
  | 'ObjectId'
  | 'Array'
  | 'Map'
  | 'Decimal128'
  | z.ZodTypeAny;

export type ValidatorFn<T = unknown> = (value: T) => boolean;

export interface ValidatorRule<T = unknown> {
  validator: ValidatorFn<T>;
  message?: string | ((props: { value: T; path: string }) => string);
}

export type FieldValidator<T = unknown> =
  | ValidatorFn<T>
  | ValidatorRule<T>
  | Array<ValidatorFn<T> | ValidatorRule<T>>;

export interface SchemaFieldOptions {
  type:
    | SchemaTypeToken
    | [SchemaTypeToken]
    | [SchemaFieldOptions]
    | [SchemaDefinition]
    | SchemaDefinition
    | { __isKitSchema: true; toZod(): z.ZodObject<z.ZodRawShape, z.UnknownKeysParam> };
  required?: boolean | [boolean, string];
  default?: unknown | (() => unknown);
  unique?: boolean;
  index?: boolean;
  sparse?: boolean;
  min?: number | Date | [number | Date, string];
  max?: number | Date | [number | Date, string];
  minlength?: number | [number, string];
  minLength?: number | [number, string];
  maxlength?: number | [number, string];
  maxLength?: number | [number, string];
  enum?: readonly unknown[] | { values: readonly unknown[]; message?: string };
  match?: RegExp | [RegExp, string];
  trim?: boolean;
  lowercase?: boolean;
  uppercase?: boolean;
  immutable?: boolean;
  select?: boolean;
  encrypt?: boolean;
  ref?: string;
  alias?: string;
  validate?: FieldValidator;
  /**
   * Optional Zod escape hatch: pass a custom Zod schema directly or a function
   * that refines/transforms the auto-generated Zod schema for this field.
   */
  zod?: z.ZodTypeAny | ((generated: z.ZodTypeAny) => z.ZodTypeAny);
}

export type SchemaFieldDefinition =
  | SchemaTypeToken
  | [SchemaTypeToken]
  | [SchemaFieldOptions]
  | [SchemaDefinition]
  | SchemaFieldOptions
  | SchemaDefinition
  | { __isKitSchema: true; toZod(): z.ZodObject<z.ZodRawShape> };

export interface SchemaDefinition {
  [path: string]: SchemaFieldDefinition;
}

export interface TimestampOptions {
  createdAt?: string | boolean;
  updatedAt?: string | boolean;
}

export interface SchemaOptions {
  timestamps?: boolean | TimestampOptions;
  strict?: boolean | 'throw';
  collection?: string;
  versionKey?: string | false;
  schemaVersion?: number;
  _id?: boolean;
  id?: boolean;
  toJSON?: { virtuals?: boolean; getters?: boolean };
  toObject?: { virtuals?: boolean; getters?: boolean };
}

export type HookEvent =
  | 'validate'
  | 'save'
  | 'updateOne'
  | 'deleteOne'
  | 'find'
  | 'findOne';

export type PreHookFn = (
  this: unknown,
  next: (err?: Error) => void
) => void | Promise<void>;

export type PostHookFn = (
  this: unknown,
  docOrResult: unknown,
  next?: (err?: Error) => void
) => void | Promise<void>;

export interface IndexDefinition {
  fields: Record<string, 1 | -1>;
  unique?: boolean;
  sparse?: boolean;
  name?: string;
}

/**
 * TypeScript utility to infer a document shape from a Mongoose-like SchemaDefinition.
 * Users can also pass an explicit interface `new Schema<IUser>(...)` just like Mongoose.
 */
type InferFieldToken<T> = T extends StringConstructor | 'String'
  ? string
  : T extends NumberConstructor | 'Number'
    ? number
    : T extends typeof Decimal128Type | typeof Decimal128 | 'Decimal128'
      ? Decimal128
      : T extends BigIntConstructor | 'BigInt'
        ? bigint
        : T extends BooleanConstructor | 'Boolean'
          ? boolean
          : T extends DateConstructor | 'Date'
            ? Date
            : T extends typeof Buffer | 'Buffer'
              ? Buffer
              : T extends typeof ObjectIdType | typeof ObjectId | 'ObjectId'
                ? string
                : T extends typeof MixedType | 'Mixed' | ObjectConstructor
                  ? unknown
                  : T extends z.ZodTypeAny
                    ? z.infer<T>
                    : T extends { __isKitSchema: true; toZod(): infer Z }
                      ? Z extends z.ZodTypeAny
                        ? z.infer<Z>
                        : Record<string, unknown>
                      : T extends readonly [infer Item]
                        ? Array<InferFieldDef<Item>>
                        : T extends Record<string, unknown>
                          ? { [K in keyof T]: InferFieldDef<T[K]> }
                          : unknown;

type InferFieldDef<F> = F extends { type: infer T }
  ? F extends { required: true } | { required: [true, string] } | { default: unknown }
    ? InferFieldToken<T>
    : InferFieldToken<T> | undefined
  : InferFieldToken<F>;

export type InferSchemaType<Def extends SchemaDefinition> = {
  _id: string;
} & {
  [K in keyof Def]: InferFieldDef<Def[K]>;
};
