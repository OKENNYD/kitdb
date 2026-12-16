import crypto from 'node:crypto';

const HEX_24_RE = /^[0-9a-fA-F]{24}$/;
const PROCESS_RANDOM = crypto.randomBytes(5);
let counter = crypto.randomBytes(3).readUIntBE(0, 3);

/**
 * MongoDB/Mongoose-compatible 12-byte (24 hex chars) sortable ObjectId.
 * Layout: 4-byte unix timestamp (big-endian) + 5-byte random + 3-byte counter.
 */
export class ObjectId {
  private readonly hex: string;

  constructor(id?: string | ObjectId | Buffer | Uint8Array) {
    if (id === undefined || id === null) {
      this.hex = ObjectId.generateHex();
    } else if (id instanceof ObjectId) {
      this.hex = id.hex;
    } else if (typeof id === 'string') {
      if (!HEX_24_RE.test(id)) {
        throw new Error(`Invalid ObjectId string: "${id}"`);
      }
      this.hex = id.toLowerCase();
    } else if (id instanceof Uint8Array || Buffer.isBuffer(id)) {
      if (id.length !== 12) {
        throw new Error(`ObjectId buffer must be 12 bytes, got ${id.length}`);
      }
      this.hex = Buffer.from(id).toString('hex').toLowerCase();
    } else {
      throw new Error(`Unsupported ObjectId input: ${String(id)}`);
    }
  }

  private static generateHex(): string {
    const buf = Buffer.allocUnsafe(12);
    const seconds = Math.floor(Date.now() / 1000) >>> 0;
    buf.writeUInt32BE(seconds, 0);
    PROCESS_RANDOM.copy(buf, 4);
    counter = (counter + 1) & 0xffffff;
    buf.writeUIntBE(counter, 9, 3);
    return buf.toString('hex');
  }

  static isValid(value: unknown): boolean {
    if (value instanceof ObjectId) return true;
    if (typeof value === 'string') return HEX_24_RE.test(value);
    if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
      return value.length === 12;
    }
    return false;
  }

  static createFromTime(timeSeconds: number): ObjectId {
    const buf = Buffer.alloc(12, 0);
    buf.writeUInt32BE(timeSeconds >>> 0, 0);
    return new ObjectId(buf);
  }

  toHexString(): string {
    return this.hex;
  }

  toString(): string {
    return this.hex;
  }

  toJSON(): string {
    return this.hex;
  }

  valueOf(): string {
    return this.hex;
  }

  getTimestamp(): Date {
    const seconds = parseInt(this.hex.slice(0, 8), 16);
    return new Date(seconds * 1000);
  }

  equals(other: unknown): boolean {
    if (other instanceof ObjectId) return this.hex === other.hex;
    if (typeof other === 'string') return this.hex === other.toLowerCase();
    return false;
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `new ObjectId("${this.hex}")`;
  }
}
