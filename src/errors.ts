import type { ZodError, ZodIssue } from 'zod';

export interface FieldValidationError {
  message: string;
  path: string;
  kind: string;
  value?: unknown;
}

export class KitDBError extends Error {
  public readonly code: string | number;

  constructor(message: string, code: string | number = 'KITDB_ERROR') {
    super(message);
    this.name = 'KitDBError';
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class KitValidationError extends KitDBError {
  public readonly errors: Record<string, FieldValidationError>;
  public readonly zodError?: ZodError;

  constructor(
    message: string,
    errors: Record<string, FieldValidationError> = {},
    zodError?: ZodError
  ) {
    super(message, 'KITDB_VALIDATION_ERROR');
    this.name = 'KitValidationError';
    this.errors = errors;
    this.zodError = zodError;
  }

  static fromZodError(
    zodError: ZodError,
    modelName?: string,
    inputData?: unknown
  ): KitValidationError {
    const errors: Record<string, FieldValidationError> = {};
    const messages: string[] = [];

    for (const issue of zodError.issues) {
      const pathStr = issue.path.length > 0 ? issue.path.join('.') : '_root';
      const val = getValueAtPath(inputData, issue.path);
      const fieldErr: FieldValidationError = {
        message: issue.message,
        path: pathStr,
        kind: issue.code,
        value: val,
      };
      if (!errors[pathStr]) {
        errors[pathStr] = fieldErr;
      }
      messages.push(`${pathStr}: ${issue.message}`);
    }

    const prefix = modelName
      ? `${modelName} validation failed`
      : 'Validation failed';
    const fullMessage =
      messages.length > 0 ? `${prefix}: ${messages.join(', ')}` : prefix;

    return new KitValidationError(fullMessage, errors, zodError);
  }
}

export class KitDuplicateKeyError extends KitDBError {
  public readonly keyPattern: Record<string, number>;
  public readonly keyValue: Record<string, unknown>;

  constructor(
    collection: string,
    fields: string[],
    values: Record<string, unknown>
  ) {
    const keyPattern: Record<string, number> = {};
    for (const f of fields) {
      keyPattern[f] = 1;
    }
    const kvStr = Object.entries(values)
      .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
      .join(', ');
    super(
      `E11000 duplicate key error collection: ${collection} dup key: { ${kvStr} }`,
      11000
    );
    this.name = 'KitDuplicateKeyError';
    this.keyPattern = keyPattern;
    this.keyValue = values;
  }
}

export class KitDocumentNotFoundError extends KitDBError {
  constructor(message = 'Document not found') {
    super(message, 'KITDB_DOCUMENT_NOT_FOUND');
    this.name = 'KitDocumentNotFoundError';
  }
}

export class KitCastError extends KitDBError {
  public readonly path: string;
  public readonly value: unknown;
  public readonly kind: string;

  constructor(kind: string, value: unknown, path: string, message?: string) {
    super(
      message ?? `Cast to ${kind} failed for value "${String(value)}" at path "${path}"`,
      'KITDB_CAST_ERROR'
    );
    this.name = 'KitCastError';
    this.kind = kind;
    this.value = value;
    this.path = path;
  }
}

export class KitTransactionError extends KitDBError {
  constructor(message: string, code = 'KITDB_TRANSACTION_ERROR') {
    super(message, code);
    this.name = 'KitTransactionError';
  }
}

export class KitTransactionConflictError extends KitTransactionError {
  public readonly conflictingKey?: string;

  constructor(message = 'Transaction write conflict detected', conflictingKey?: string) {
    super(message, 'KITDB_TX_CONFLICT');
    this.name = 'KitTransactionConflictError';
    this.conflictingKey = conflictingKey;
  }
}

export class KitTransactionTimeoutError extends KitTransactionError {
  constructor(txId: string, timeoutMs: number) {
    super(`Transaction ${txId} exceeded timeout of ${timeoutMs}ms`, 'KITDB_TX_TIMEOUT');
    this.name = 'KitTransactionTimeoutError';
  }
}

export class KitAccessDeniedError extends KitDBError {
  constructor(action: string, resource?: string) {
    super(
      `Access denied for action "${action}"${resource ? ` on "${resource}"` : ''}`,
      'KITDB_ACCESS_DENIED'
    );
    this.name = 'KitAccessDeniedError';
  }
}

export class KitBackupError extends KitDBError {
  constructor(message: string, code = 'KITDB_BACKUP_ERROR') {
    super(message, code);
    this.name = 'KitBackupError';
  }
}

export class KitSyncError extends KitDBError {
  constructor(message: string, code = 'KITDB_SYNC_ERROR') {
    super(message, code);
    this.name = 'KitSyncError';
  }
}

function getValueAtPath(obj: unknown, path: ZodIssue['path']): unknown {
  let curr: unknown = obj;
  for (const seg of path) {
    if (curr === null || curr === undefined || typeof curr !== 'object') {
      return undefined;
    }
    curr = (curr as Record<string | number, unknown>)[seg];
  }
  return curr;
}
