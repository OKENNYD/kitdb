import crypto from 'node:crypto';
import type { StorageEngine } from '../engine/types.js';
import { KitAccessDeniedError, KitDBError } from '../errors.js';

export type KitPermission =
  | 'read'
  | 'write'
  | 'delete'
  | 'admin'
  | 'backup'
  | 'restore'
  | 'sync'
  | 'migrate';

export interface AccessPrincipal {
  id: string;
  roles: string[];
  permissions?: KitPermission[];
}

const DEFAULT_ROLE_PERMS: Record<string, KitPermission[]> = {
  admin: ['read', 'write', 'delete', 'admin', 'backup', 'restore', 'sync', 'migrate'],
  operator: ['read', 'write', 'delete', 'backup', 'sync'],
  reader: ['read'],
  writer: ['read', 'write'],
};

/**
 * Lightweight role-based access controller for KitDB administrative and data operations.
 */
export class AccessController {
  private enabled = false;
  private currentPrincipal: AccessPrincipal | null = null;
  private rolePermissions = new Map<string, Set<KitPermission>>();

  constructor(options?: {
    enabled?: boolean;
    principal?: AccessPrincipal;
    roles?: Record<string, KitPermission[]>;
  }) {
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

  enable(principal?: AccessPrincipal): void {
    this.enabled = true;
    if (principal) this.currentPrincipal = principal;
  }

  disable(): void {
    this.enabled = false;
  }

  setPrincipal(principal: AccessPrincipal | null): void {
    this.currentPrincipal = principal;
  }

  getPrincipal(): AccessPrincipal | null {
    return this.currentPrincipal;
  }

  defineRole(role: string, permissions: KitPermission[]): void {
    this.rolePermissions.set(role, new Set(permissions));
  }

  hasPermission(action: KitPermission): boolean {
    if (!this.enabled) return true;
    if (!this.currentPrincipal) return false;
    if (this.currentPrincipal.permissions?.includes(action)) return true;
    for (const role of this.currentPrincipal.roles) {
      const perms = this.rolePermissions.get(role);
      if (perms?.has(action) || perms?.has('admin')) return true;
    }
    return false;
  }

  assertPermission(action: KitPermission, resource?: string): void {
    if (!this.hasPermission(action)) {
      throw new KitAccessDeniedError(action, resource);
    }
  }
}

export interface AuditEntry {
  seq: number;
  timestamp: string;
  actor: string;
  action: string;
  target?: string;
  status: 'success' | 'failure';
  details?: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

const AUDIT_PREFIX = 'audit:';
const AUDIT_META_KEY = 'meta:audit:seq';

function padSeq(n: number): string {
  return String(n).padStart(16, '0');
}

function computeAuditHash(entry: Omit<AuditEntry, 'hash'>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(entry))
    .digest('hex');
}

/**
 * Tamper-evident SHA-256 hash-chained Audit Logger stored directly in KitDB.
 */
export class AuditLogger {
  private readonly getEngine: () => StorageEngine;
  private readonly getActor: () => string;

  constructor(getEngine: () => StorageEngine, getActor?: () => string) {
    this.getEngine = getEngine;
    this.getActor = getActor ?? (() => 'system');
  }

  record(
    action: string,
    status: 'success' | 'failure' = 'success',
    details?: Record<string, unknown>,
    target?: string
  ): AuditEntry {
    const engine = this.getEngine();
    const rawMeta = engine.get(AUDIT_META_KEY);
    let seq = 1;
    let prevHash = 'GENESIS';

    if (rawMeta) {
      try {
        const parsed = JSON.parse(rawMeta) as { seq: number; hash: string };
        seq = parsed.seq + 1;
        prevHash = parsed.hash;
      } catch {
        // fallback to genesis
      }
    }

    const base: Omit<AuditEntry, 'hash'> = {
      seq,
      timestamp: new Date().toISOString(),
      actor: this.getActor(),
      action,
      target,
      status,
      details,
      prevHash,
    };
    const hash = computeAuditHash(base);
    const full: AuditEntry = { ...base, hash };

    engine.batch([
      { type: 'put', key: `${AUDIT_PREFIX}${padSeq(seq)}`, value: JSON.stringify(full) },
      { type: 'put', key: AUDIT_META_KEY, value: JSON.stringify({ seq, hash }) },
    ]);

    return full;
  }

  list(options: { limit?: number; reverse?: boolean; action?: string } = {}): AuditEntry[] {
    const entries = this.getEngine().scan({
      prefix: AUDIT_PREFIX,
      reverse: options.reverse,
    });
    const parsed = entries
      .map((e) => JSON.parse(e.value) as AuditEntry)
      .filter((a) => !options.action || a.action === options.action);
    if (options.limit !== undefined && options.limit >= 0) {
      return parsed.slice(0, options.limit);
    }
    return parsed;
  }

  /**
   * Verify tamper-evidence of the entire audit hash chain.
   */
  verifyChain(): { valid: boolean; entriesChecked: number; brokenAtSeq?: number } {
    const entries = this.list({ reverse: false });
    let expectedPrev = 'GENESIS';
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
}

/**
 * Validates external database URLs for TLS requirements (MongoDB / PostgreSQL).
 */
export function validateExternalTlsUrl(
  urlStr: string,
  options: { requireTls?: boolean } = {}
): { protocol: string; tlsEnabled: boolean; redactedUrl: string } {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new KitDBError('Invalid external database connection URL', 'KITDB_INVALID_URL');
  }

  const protocol = parsed.protocol.replace(/:$/, '').toLowerCase();
  const params = parsed.searchParams;
  const sslMode = (params.get('sslmode') ?? '').toLowerCase();
  const tlsParam = (params.get('tls') ?? params.get('ssl') ?? '').toLowerCase();

  const tlsEnabled =
    protocol === 'mongodb+srv' ||
    tlsParam === 'true' ||
    tlsParam === '1' ||
    ['require', 'verify-ca', 'verify-full'].includes(sslMode);

  if (options.requireTls && !tlsEnabled) {
    throw new KitDBError(
      `TLS is required for external connection (${protocol}://${parsed.host}), but TLS is not enabled in URL`,
      'KITDB_TLS_REQUIRED'
    );
  }

  if (params.get('tlsAllowInvalidCertificates') === 'true' && options.requireTls) {
    throw new KitDBError(
      'TLS certificate verification cannot be disabled when requireTls is true',
      'KITDB_TLS_INSECURE'
    );
  }

  const redacted = new URL(urlStr);
  if (redacted.password) redacted.password = '***';
  return { protocol, tlsEnabled, redactedUrl: redacted.toString() };
}
