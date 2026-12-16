const DECIMAL_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

/**
 * Exact base-10 Decimal128 value for monetary/financial precision (no IEEE-754 float drift).
 * Stores value as an arbitrary-precision BigInt unscaled integer + scale.
 */
export class Decimal128 {
  private readonly unscaled: bigint;
  private readonly scale: number;

  constructor(value: string | number | bigint | Decimal128) {
    if (value instanceof Decimal128) {
      this.unscaled = value.unscaled;
      this.scale = value.scale;
      return;
    }

    const raw =
      typeof value === 'bigint'
        ? value.toString()
        : typeof value === 'number'
          ? Number.isFinite(value)
            ? value.toString()
            : ''
          : String(value).trim();

    if (!DECIMAL_RE.test(raw)) {
      throw new Error(`Invalid Decimal128 value: "${String(value)}"`);
    }

    const negative = raw.startsWith('-');
    const unsigned = raw.replace(/^[+-]/, '');
    const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
    const intPart = intPartRaw || '0';
    const fracPart = fracPartRaw;
    const digits = (intPart + fracPart).replace(/^0+(?=\d)/, '') || '0';
    const bi = BigInt(digits);

    this.unscaled = negative && bi !== 0n ? -bi : bi;
    this.scale = fracPart.length;
  }

  static fromString(str: string): Decimal128 {
    return new Decimal128(str);
  }

  static fromNumber(num: number): Decimal128 {
    return new Decimal128(num);
  }

  static isValid(val: unknown): boolean {
    if (val instanceof Decimal128) return true;
    if (typeof val === 'number') return Number.isFinite(val);
    if (typeof val === 'bigint') return true;
    if (typeof val === 'string') return DECIMAL_RE.test(val.trim());
    return false;
  }

  private static align(
    a: Decimal128,
    b: Decimal128
  ): { aVal: bigint; bVal: bigint; scale: number } {
    const scale = Math.max(a.scale, b.scale);
    const aMul = 10n ** BigInt(scale - a.scale);
    const bMul = 10n ** BigInt(scale - b.scale);
    return { aVal: a.unscaled * aMul, bVal: b.unscaled * bMul, scale };
  }

  private static fromUnscaled(unscaled: bigint, scale: number): Decimal128 {
    const neg = unscaled < 0n;
    const abs = neg ? -unscaled : unscaled;
    let s = abs.toString();
    if (scale === 0) {
      return new Decimal128((neg && abs !== 0n ? '-' : '') + s);
    }
    if (s.length <= scale) {
      s = '0'.repeat(scale - s.length + 1) + s;
    }
    const intPart = s.slice(0, s.length - scale);
    const fracPart = s.slice(s.length - scale);
    return new Decimal128(`${neg && abs !== 0n ? '-' : ''}${intPart}.${fracPart}`);
  }

  add(other: Decimal128 | string | number): Decimal128 {
    const b = other instanceof Decimal128 ? other : new Decimal128(other);
    const { aVal, bVal, scale } = Decimal128.align(this, b);
    return Decimal128.fromUnscaled(aVal + bVal, scale);
  }

  sub(other: Decimal128 | string | number): Decimal128 {
    const b = other instanceof Decimal128 ? other : new Decimal128(other);
    const { aVal, bVal, scale } = Decimal128.align(this, b);
    return Decimal128.fromUnscaled(aVal - bVal, scale);
  }

  mul(other: Decimal128 | string | number): Decimal128 {
    const b = other instanceof Decimal128 ? other : new Decimal128(other);
    return Decimal128.fromUnscaled(
      this.unscaled * b.unscaled,
      this.scale + b.scale
    );
  }

  div(other: Decimal128 | string | number, precision = 6): Decimal128 {
    const b = other instanceof Decimal128 ? other : new Decimal128(other);
    if (b.unscaled === 0n) {
      throw new Error('Decimal128 division by zero');
    }
    const factor = 10n ** BigInt(precision + b.scale);
    const scaled = (this.unscaled * factor) / b.unscaled;
    return Decimal128.fromUnscaled(scaled, this.scale + precision);
  }

  cmp(other: Decimal128 | string | number): -1 | 0 | 1 {
    const b = other instanceof Decimal128 ? other : new Decimal128(other);
    const { aVal, bVal } = Decimal128.align(this, b);
    if (aVal < bVal) return -1;
    if (aVal > bVal) return 1;
    return 0;
  }

  equals(other: unknown): boolean {
    if (!Decimal128.isValid(other)) return false;
    return this.cmp(other as Decimal128 | string | number) === 0;
  }

  toFixed(dp: number): string {
    const neg = this.unscaled < 0n;
    const abs = neg ? -this.unscaled : this.unscaled;
    let rounded: bigint;
    if (dp >= this.scale) {
      rounded = abs * 10n ** BigInt(dp - this.scale);
    } else {
      const diff = this.scale - dp;
      const div = 10n ** BigInt(diff);
      const half = div / 2n;
      rounded = (abs + half) / div;
    }
    let s = rounded.toString();
    if (dp === 0) return (neg && rounded !== 0n ? '-' : '') + s;
    if (s.length <= dp) s = '0'.repeat(dp - s.length + 1) + s;
    return `${neg && rounded !== 0n ? '-' : ''}${s.slice(0, s.length - dp)}.${s.slice(s.length - dp)}`;
  }

  toString(): string {
    const neg = this.unscaled < 0n;
    const abs = neg ? -this.unscaled : this.unscaled;
    let s = abs.toString();
    if (this.scale === 0) {
      return (neg && abs !== 0n ? '-' : '') + s;
    }
    if (s.length <= this.scale) {
      s = '0'.repeat(this.scale - s.length + 1) + s;
    }
    return `${neg && abs !== 0n ? '-' : ''}${s.slice(0, s.length - this.scale)}.${s.slice(s.length - this.scale)}`;
  }

  toNumber(): number {
    return Number(this.toString());
  }

  toJSON(): string {
    return this.toString();
  }

  valueOf(): number {
    return this.toNumber();
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `Decimal128("${this.toString()}")`;
  }
}
