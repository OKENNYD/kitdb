import {
  compareValues,
  deleteByPath,
  getByPath,
  setByPath,
  structuredCloneDoc,
  valuesEqual,
} from './matcher.js';

export interface UpdateOperators {
  $set?: Record<string, unknown>;
  $unset?: Record<string, unknown>;
  $inc?: Record<string, number>;
  $mul?: Record<string, number>;
  $min?: Record<string, unknown>;
  $max?: Record<string, unknown>;
  $rename?: Record<string, string>;
  $push?: Record<string, unknown>;
  $pull?: Record<string, unknown>;
  $addToSet?: Record<string, unknown>;
  $pop?: Record<string, 1 | -1>;
  $setOnInsert?: Record<string, unknown>;
  [key: string]: unknown;
}

export type UpdateQuery<T = Record<string, unknown>> =
  | Partial<T>
  | UpdateOperators;

export function applyUpdate(
  doc: Record<string, unknown>,
  update: UpdateQuery,
  options: { isInsert?: boolean; immutablePaths?: string[] } = {}
): Record<string, unknown> {
  const next = structuredCloneDoc(doc);
  const immutable = new Set(options.immutablePaths ?? []);
  const entries = Object.entries(update as Record<string, unknown>);
  const hasOperators = entries.some(([k]) => k.startsWith('$'));

  if (!hasOperators) {
    // Plain object update acts like $set (Mongoose behavior for updateOne / findByIdAndUpdate)
    for (const [k, v] of entries) {
      if (k === '_id' || (!options.isInsert && immutable.has(k))) continue;
      setByPath(next, k, structuredCloneDoc(v));
    }
    return next;
  }

  for (const [op, payload] of entries) {
    if (!op.startsWith('$')) {
      if (op === '_id' || (!options.isInsert && immutable.has(op))) continue;
      setByPath(next, op, structuredCloneDoc(payload));
      continue;
    }

    if (payload === null || typeof payload !== 'object') continue;
    const fields = payload as Record<string, unknown>;

    switch (op) {
      case '$set':
        for (const [k, v] of Object.entries(fields)) {
          if (k === '_id' || (!options.isInsert && immutable.has(k))) continue;
          setByPath(next, k, structuredCloneDoc(v));
        }
        break;

      case '$setOnInsert':
        if (options.isInsert) {
          for (const [k, v] of Object.entries(fields)) {
            setByPath(next, k, structuredCloneDoc(v));
          }
        }
        break;

      case '$unset':
        for (const k of Object.keys(fields)) {
          if (k === '_id' || (!options.isInsert && immutable.has(k))) continue;
          deleteByPath(next, k);
        }
        break;

      case '$inc':
        for (const [k, delta] of Object.entries(fields)) {
          if (typeof delta !== 'number') continue;
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          const base = typeof curr === 'number' ? curr : 0;
          setByPath(next, k, base + delta);
        }
        break;

      case '$mul':
        for (const [k, factor] of Object.entries(fields)) {
          if (typeof factor !== 'number') continue;
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          const base = typeof curr === 'number' ? curr : 0;
          setByPath(next, k, base * factor);
        }
        break;

      case '$min':
        for (const [k, val] of Object.entries(fields)) {
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          if (curr === undefined || compareValues(val, curr) < 0) {
            setByPath(next, k, structuredCloneDoc(val));
          }
        }
        break;

      case '$max':
        for (const [k, val] of Object.entries(fields)) {
          if (!options.isInsert && immutable.has(k)) continue;
          const curr = getByPath(next, k);
          if (curr === undefined || compareValues(val, curr) > 0) {
            setByPath(next, k, structuredCloneDoc(val));
          }
        }
        break;

      case '$rename':
        for (const [oldPath, newPath] of Object.entries(fields)) {
          if (typeof newPath !== 'string') continue;
          const val = getByPath(next, oldPath);
          if (val !== undefined) {
            deleteByPath(next, oldPath);
            setByPath(next, newPath, val);
          }
        }
        break;

      case '$push':
        for (const [k, spec] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          const arr = Array.isArray(curr) ? [...curr] : [];
          if (
            spec !== null &&
            typeof spec === 'object' &&
            '$each' in (spec as Record<string, unknown>) &&
            Array.isArray((spec as { $each: unknown[] }).$each)
          ) {
            arr.push(
              ...(spec as { $each: unknown[] }).$each.map((x) =>
                structuredCloneDoc(x)
              )
            );
          } else {
            arr.push(structuredCloneDoc(spec));
          }
          setByPath(next, k, arr);
        }
        break;

      case '$addToSet':
        for (const [k, spec] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          const arr = Array.isArray(curr) ? [...curr] : [];
          const items =
            spec !== null &&
            typeof spec === 'object' &&
            '$each' in (spec as Record<string, unknown>) &&
            Array.isArray((spec as { $each: unknown[] }).$each)
              ? (spec as { $each: unknown[] }).$each
              : [spec];
          for (const item of items) {
            if (!arr.some((el) => valuesEqual(el, item))) {
              arr.push(structuredCloneDoc(item));
            }
          }
          setByPath(next, k, arr);
        }
        break;

      case '$pull':
        for (const [k, target] of Object.entries(fields)) {
          const curr = getByPath(next, k);
          if (!Array.isArray(curr)) continue;
          const filtered = curr.filter((el) => !valuesEqual(el, target));
          setByPath(next, k, filtered);
        }
        break;

      case '$pop':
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
