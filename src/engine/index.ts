import { KitDBError } from '../errors.js';
import { FileStorageEngine } from './file-engine.js';
import { MemoryStorageEngine } from './memory-engine.js';
import {
  getNativeVersion,
  isNativeAvailable,
  NativeKitDBEngine,
} from './native-engine.js';
import type { StorageEngine, StorageEngineOptions } from './types.js';

export type EngineKind = 'auto' | 'native' | 'file' | 'memory';

export function createStorageEngine(
  location: string,
  engine: EngineKind = 'auto',
  options: StorageEngineOptions = {}
): StorageEngine {
  if (location === ':memory:' || engine === 'memory') {
    return new MemoryStorageEngine(location);
  }
  if (engine === 'native') {
    return new NativeKitDBEngine(location, options);
  }
  if (engine === 'file') {
    return new FileStorageEngine(location, options);
  }

  // 'auto': prefer native C++ KitDB LSM engine.
  // Production engine enforcement: do NOT silently fall back when allowFallback is false
  // or when NODE_ENV === 'production' unless explicitly allowed.
  if (isNativeAvailable()) {
    return new NativeKitDBEngine(location, options);
  }

  const isProd = process.env.NODE_ENV === 'production';
  const allowFallback = options.allowFallback ?? !isProd;
  if (!allowFallback) {
    throw new KitDBError(
      'Production engine enforcement: Native C++ KitDB addon is unavailable and silent fallback to JS file engine is disabled. Run "npm run build:native" or pass { allowFallback: true }.',
      'KITDB_ENGINE_ENFORCEMENT'
    );
  }

  return new FileStorageEngine(location, options);
}

export {
  FileStorageEngine,
  MemoryStorageEngine,
  NativeKitDBEngine,
  isNativeAvailable,
  getNativeVersion,
};
export type {
  BatchOp,
  DurabilityPolicy,
  IntegrityReport,
  KVEntry,
  ScanOptions,
  StorageEngine,
  StorageEngineOptions,
  StorageSnapshot,
  StorageStats,
} from './types.js';
