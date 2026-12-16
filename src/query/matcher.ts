import { Decimal128 } from '../decimal128.js';
import { ObjectId } from '../object-id.js';

export type FilterQuery<T = Record<string, unknown>> = {
  [K in keyof T]?: T[K] | QueryCondition<T[K]>;
} & {
  $and?: Array<FilterQuery<T>>;
  $or?: Array<FilterQuery<T>>;
  $nor?: Array<FilterQuery<T>>;
  [key: string]: unknown;
};

export interface QueryCondition<V = unknown> {
  $eq?: V;
  $ne?: V;
  $gt?: V;
  $gte?: V;
  $lt?: V;
  $lte?: V;
  $in?: V[];
  $nin?: V[];
  $exists?: boolean;
  $regex?: RegExp | string;
  $options?: string;
  $not?: QueryCondition<V> | RegExp;
  $all?: unknown[];
  $size?: number;
  $elemMatch?: Record<string, unknown>;
  $type?: string;
}

export type SortSpec =
  | Record<string, 1 | -1 | 'asc' | 'desc' | 'ascending' | 'descending'>
  | string;

export type ProjectionSpec = Record<string, 0 | 1 | boolean> | string;

export function getByPath(obj: unknown, dotPath: string): unknown {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return undefined;
  }
  const parts = dotPath.split('.');
  let current: unknown = obj;
  for (let i = 0; i < parts.length; i++) {
    if (current === null || current === undefined) return undefined;
    const key = parts[i];
    if (Array.isArray(current)) {
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0 && idx < current.length) {
        current = current[idx];
      } else {
        // MongoDB array-of-objects traversal: collect matching nested values
        const rest = parts.slice(i).join('.');
        return current
          .map((item) => getByPath(item, rest))
          .filter((v) => v !== undefined);
      }
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return current;
}

export function setByPath(
  obj: Record<string, unknown>,
  dotPath: string,
  value: unknown
): void {
  const parts = dotPath.split('.');
  let current: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const next = current[key];
    if (next === null || next === undefined || typeof next !== 'object') {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
}

export function deleteByPath(
  obj: Record<string, unknown>,
  dotPath: string
): void {
  const parts = dotPath.split('.');
  let current: unknown = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return;
    }
    current = (current as Record<string, unknown>)[parts[i]];
  }
  if (current !== null && current !== undefined && typeof current === 'object') {
    delete (current as Record<string, unknown>)[parts[parts.length - 1]];
  }
}

function normalizeComparable(val: unknown): unknown {
  if (val instanceof ObjectId) return val.toHexString();
  if (val instanceof Date) return val.getTime();
  return val;
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Decimal128 || b instanceof Decimal128) {
    if (Decimal128.isValid(a) && Decimal128.isValid(b)) {
      return new Decimal128(a as Decimal128 | string | number | bigint).equals(b);
    }
    return false;
  }
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === nb) return true;
  if (na === null || nb === null || na === undefined || nb === undefined) {
    return na === nb;
  }
  if (Buffer.isBuffer(na) && Buffer.isBuffer(nb)) {
    return na.equals(nb);
  }
  if (Array.isArray(na) && Array.isArray(nb)) {
    if (na.length !== nb.length) return false;
    return na.every((v, i) => valuesEqual(v, nb[i]));
  }
  if (typeof na === 'object' && typeof nb === 'object') {
    const ka = Object.keys(na as Record<string, unknown>);
    const kb = Object.keys(nb as Record<string, unknown>);
    if (ka.length !== kb.length) return false;
    return ka.every((k) =>
      valuesEqual(
        (na as Record<string, unknown>)[k],
        (nb as Record<string, unknown>)[k]
      )
    );
  }
  return false;
}

export function compareValues(a: unknown, b: unknown): number {
  if (a instanceof Decimal128 || b instanceof Decimal128) {
    if (Decimal128.isValid(a) && Decimal128.isValid(b)) {
      return new Decimal128(a as Decimal128 | string | number | bigint).cmp(
        b as Decimal128 | string | number
      );
    }
  }
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const na = normalizeComparable(a);
  const nb = normalizeComparable(b);
  if (na === nb) return 0;
  if (na === undefined || na === null) return -1;
  if (nb === undefined || nb === null) return 1;
  if (typeof na === 'number' && typeof nb === 'number') return na - nb;
  if (typeof na === 'string' && typeof nb === 'string') {
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  if (typeof na === 'boolean' && typeof nb === 'boolean') {
    return Number(na) - Number(nb);
  }
  const sa = String(na);
  const sb = String(nb);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function isOperatorObject(val: unknown): val is Record<string, unknown> {
  if (
    val === null ||
    typeof val !== 'object' ||
    Array.isArray(val) ||
    val instanceof Date ||
    val instanceof RegExp ||
    val instanceof ObjectId ||
    val instanceof Decimal128 ||
    Buffer.isBuffer(val)
  ) {
    return false;
  }
  const keys = Object.keys(val as Record<string, unknown>);
  return keys.length > 0 && keys.every((k) => k.startsWith('$'));
}

function matchRegex(val: unknown, pattern: RegExp | string, flags?: string): boolean {
  const re =
    pattern instanceof RegExp
      ? flags
        ? new RegExp(pattern.source, flags)
        : pattern
      : new RegExp(pattern, flags);
  if (typeof val === 'string') return re.test(val);
  if (Array.isArray(val)) return val.some((item) => typeof item === 'string' && re.test(item));
  return false;
}

function matchCondition(fieldVal: unknown, cond: unknown): boolean {
  if (cond instanceof RegExp) {
    return matchRegex(fieldVal, cond);
  }

  if (isOperatorObject(cond)) {
    for (const [op, operand] of Object.entries(cond)) {
      if (op === '$options') continue; // handled alongside $regex

      switch (op) {
        case '$eq':
          if (Array.isArray(fieldVal)) {
            if (!valuesEqual(fieldVal, operand) && !fieldVal.some((v) => valuesEqual(v, operand))) {
              return false;
            }
          } else if (!valuesEqual(fieldVal, operand)) {
            return false;
          }
          break;

        case '$ne':
          if (Array.isArray(fieldVal)) {
            if (valuesEqual(fieldVal, operand) || fieldVal.some((v) => valuesEqual(v, operand))) {
              return false;
            }
          } else if (valuesEqual(fieldVal, operand)) {
            return false;
          }
          break;

        case '$gt':
          if (fieldVal === undefined || fieldVal === null || compareValues(fieldVal, operand) <= 0) {
            return false;
          }
          break;

        case '$gte':
          if (fieldVal === undefined || fieldVal === null || compareValues(fieldVal, operand) < 0) {
            return false;
          }
          break;

        case '$lt':
          if (fieldVal === undefined || fieldVal === null || compareValues(fieldVal, operand) >= 0) {
            return false;
          }
          break;

        case '$lte':
          if (fieldVal === undefined || fieldVal === null || compareValues(fieldVal, operand) > 0) {
            return false;
          }
          break;

        case '$in': {
          if (!Array.isArray(operand)) return false;
          const matchIn = Array.isArray(fieldVal)
            ? fieldVal.some((el) => operand.some((o) => valuesEqual(el, o)))
            : operand.some((o) => valuesEqual(fieldVal, o));
          if (!matchIn) return false;
          break;
        }

        case '$nin': {
          if (!Array.isArray(operand)) return false;
          const matchIn = Array.isArray(fieldVal)
            ? fieldVal.some((el) => operand.some((o) => valuesEqual(el, o)))
            : operand.some((o) => valuesEqual(fieldVal, o));
          if (matchIn) return false;
          break;
        }

        case '$exists': {
          const exists = fieldVal !== undefined;
          if (Boolean(operand) !== exists) return false;
          break;
        }

        case '$regex': {
          const flags = typeof cond.$options === 'string' ? cond.$options : undefined;
          if (!matchRegex(fieldVal, operand as RegExp | string, flags)) {
            return false;
          }
          break;
        }

        case '$not':
          if (matchCondition(fieldVal, operand)) return false;
          break;

        case '$all':
          if (!Array.isArray(fieldVal) || !Array.isArray(operand)) return false;
          if (!operand.every((req) => fieldVal.some((el) => valuesEqual(el, req)))) {
            return false;
          }
          break;

        case '$size':
          if (!Array.isArray(fieldVal) || fieldVal.length !== operand) return false;
          break;

        case '$elemMatch':
          if (!Array.isArray(fieldVal) || typeof operand !== 'object' || operand === null) {
            return false;
          }
          if (
            !fieldVal.some((el) =>
              typeof el === 'object' && el !== null
                ? matchesFilter(el as Record<string, unknown>, operand as FilterQuery)
                : matchCondition(el, operand)
            )
          ) {
            return false;
          }
          break;

        case '$type': {
          const actual =
            fieldVal === null
              ? 'null'
              : Array.isArray(fieldVal)
                ? 'array'
                : fieldVal instanceof Date
                  ? 'date'
                  : typeof fieldVal;
          if (actual !== operand) return false;
          break;
        }

        default:
          return false;
      }
    }
    return true;
  }

  // Exact match (or MongoDB array contains match)
  if (Array.isArray(fieldVal) && !Array.isArray(cond)) {
    return fieldVal.some((el) => valuesEqual(el, cond));
  }
  return valuesEqual(fieldVal, cond);
}

export function matchesFilter(
  doc: Record<string, unknown>,
  filter?: FilterQuery | null
): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;

  for (const [key, value] of Object.entries(filter)) {
    if (key === '$and') {
      if (!Array.isArray(value)) return false;
      if (!value.every((sub) => matchesFilter(doc, sub as FilterQuery))) return false;
      continue;
    }
    if (key === '$or') {
      if (!Array.isArray(value)) return false;
      if (!value.some((sub) => matchesFilter(doc, sub as FilterQuery))) return false;
      continue;
    }
    if (key === '$nor') {
      if (!Array.isArray(value)) return false;
      if (value.some((sub) => matchesFilter(doc, sub as FilterQuery))) return false;
      continue;
    }

    const fieldVal = getByPath(doc, key);
    if (!matchCondition(fieldVal, value)) {
      return false;
    }
  }
  return true;
}

export function parseSortSpec(sort?: SortSpec): Array<[string, 1 | -1]> {
  if (!sort) return [];
  if (typeof sort === 'string') {
    return sort
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => {
        if (token.startsWith('-')) return [token.slice(1), -1] as [string, -1];
        if (token.startsWith('+')) return [token.slice(1), 1] as [string, 1];
        return [token, 1] as [string, 1];
      });
  }
  return Object.entries(sort).map(([k, dir]) => {
    const num: 1 | -1 =
      dir === -1 || dir === 'desc' || dir === 'descending' ? -1 : 1;
    return [k, num];
  });
}

export function sortDocuments<T extends Record<string, unknown>>(
  docs: T[],
  sort?: SortSpec
): T[] {
  const specs = parseSortSpec(sort);
  if (specs.length === 0) return docs;

  return [...docs].sort((a, b) => {
    for (const [path, dir] of specs) {
      const cmp = compareValues(getByPath(a, path), getByPath(b, path));
      if (cmp !== 0) return cmp * dir;
    }
    return 0;
  });
}

export function applyProjection(
  doc: Record<string, unknown>,
  projection?: ProjectionSpec,
  hiddenPaths: string[] = []
): Record<string, unknown> {
  const includeFields = new Set<string>();
  const excludeFields = new Set<string>();
  const forceIncludeHidden = new Set<string>();

  if (typeof projection === 'string') {
    const tokens = projection.trim().split(/\s+/).filter(Boolean);
    for (const t of tokens) {
      if (t.startsWith('+')) {
        const f = t.slice(1);
        forceIncludeHidden.add(f);
      } else if (t.startsWith('-')) {
        excludeFields.add(t.slice(1));
      } else {
        includeFields.add(t);
      }
    }
  } else if (projection && typeof projection === 'object') {
    for (const [k, v] of Object.entries(projection)) {
      if (v === 1 || v === true) {
        includeFields.add(k);
        forceIncludeHidden.add(k);
      } else if (v === 0 || v === false) {
        excludeFields.add(k);
      }
    }
  }

  // Inclusion mode
  if (includeFields.size > 0) {
    const out: Record<string, unknown> = {};
    if (!excludeFields.has('_id') && '_id' in doc) {
      out._id = doc._id;
    }
    for (const field of includeFields) {
      const val = getByPath(doc, field);
      if (val !== undefined) {
        setByPath(out, field, val);
      }
    }
    return out;
  }

  // Exclusion mode (also strips schema `select: false` hidden paths unless `+field`)
  const out: Record<string, unknown> = structuredCloneDoc(doc);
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

export function structuredCloneDoc<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (val instanceof ObjectId) return new ObjectId(val) as unknown as T;
  if (val instanceof Decimal128) return new Decimal128(val) as unknown as T;
  if (Buffer.isBuffer(val)) return Buffer.from(val) as unknown as T;
  if (Array.isArray(val)) {
    return val.map((item) => structuredCloneDoc(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = structuredCloneDoc(v);
  }
  return out as T;
}
