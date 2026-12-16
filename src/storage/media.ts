import { KitDBError } from '../errors.js';

export type MediaCategory = 'image' | 'video' | 'pdf' | 'binary';

export interface DetectedFileSignature {
  mimeType: string;
  extension: string;
  category: MediaCategory;
}

export interface ImageProcessingConfig {
  /** Target format (default: 'webp'). */
  format?: 'webp' | 'original';
  /** Output quality 1-100 (default: 82). */
  quality?: number;
  /** Minimum acceptable quality when maxSizeBytes is enforced (default: 40). */
  minQuality?: number;
  /** Lossless WebP conversion (default: false). */
  lossless?: boolean;
  /** Optional dimension limits (null/undefined preserves original dimensions). */
  maxWidth?: number;
  maxHeight?: number;
  /** Optional max output size in bytes; fails cleanly rather than degrading below minQuality. */
  maxSizeBytes?: number;
  /** Strip EXIF/GPS/XMP metadata (default: true). */
  stripMetadata?: boolean;
  /** Thumbnail generation (disabled by default per spec). */
  generateThumbnail?: boolean;
  thumbnailWidth?: number;
  /**
   * Optional custom image processor hook (e.g., Rust WebP encoder or custom Sharp wrapper).
   */
  processor?: ImageProcessorFn;
}

export interface ProcessedImageResult {
  data: Buffer;
  mimeType: string;
  extension: string;
  strippedMetadata: boolean;
  converted: boolean;
  thumbnail?: { data: Buffer; mimeType: string; extension: string };
}

export type ImageProcessorFn = (
  input: Buffer,
  detected: DetectedFileSignature,
  config: Required<
    Pick<
      ImageProcessingConfig,
      'format' | 'quality' | 'lossless' | 'stripMetadata' | 'generateThumbnail'
    >
  > &
    ImageProcessingConfig
) => Promise<ProcessedImageResult>;

/**
 * Inspect magic-byte file headers to validate real file formats (prevents MIME/extension spoofing).
 */
export function detectFileSignature(buf: Buffer): DetectedFileSignature {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg', category: 'image' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png', category: 'image' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: '.webp', category: 'image' };
  }
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return { mimeType: 'image/gif', extension: '.gif', category: 'image' };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', extension: '.pdf', category: 'pdf' };
  }
  if (
    buf.length >= 4 &&
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  ) {
    return { mimeType: 'video/webm', extension: '.webm', category: 'video' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand === 'qt  ') {
      return { mimeType: 'video/quicktime', extension: '.mov', category: 'video' };
    }
    return { mimeType: 'video/mp4', extension: '.mp4', category: 'video' };
  }
  return {
    mimeType: 'application/octet-stream',
    extension: '.bin',
    category: 'binary',
  };
}

/**
 * Strip sensitive EXIF/APP1/APP13/COM metadata segments from JPEG buffers without external deps.
 */
export function stripJpegMetadata(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const chunks: Buffer[] = [buf.subarray(0, 2)];
  let pos = 2;
  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) break;
    const marker = buf[pos + 1];
    // Start of Scan (SOS) — remainder is compressed image entropy stream
    if (marker === 0xda) {
      chunks.push(buf.subarray(pos));
      return Buffer.concat(chunks);
    }
    // End of Image (EOI)
    if (marker === 0xd9) {
      chunks.push(buf.subarray(pos, pos + 2));
      return Buffer.concat(chunks);
    }
    if (pos + 4 > buf.length) break;
    const segLen = buf.readUInt16BE(pos + 2);
    const segEnd = pos + 2 + segLen;
    if (segEnd > buf.length || segLen < 2) break;
    // Drop APP1 (EXIF/XMP/GPS = 0xE1), APP13 (IPTC = 0xED), COM (0xFE)
    const isSensitiveMeta =
      marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!isSensitiveMeta) {
      chunks.push(buf.subarray(pos, segEnd));
    }
    pos = segEnd;
  }
  return Buffer.concat(chunks);
}

/**
 * Strip textual & EXIF metadata chunks (tEXt, iTXt, zTXt, eXIf) from PNG buffers.
 */
export function stripPngMetadata(buf: Buffer): Buffer {
  if (buf.length < 8) return buf;
  const out: Buffer[] = [buf.subarray(0, 8)];
  let pos = 8;
  const dropTypes = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf']);
  while (pos + 12 <= buf.length) {
    const dataLen = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const totalLen = 12 + dataLen;
    if (pos + totalLen > buf.length) break;
    if (!dropTypes.has(type)) {
      out.push(buf.subarray(pos, pos + totalLen));
    }
    pos += totalLen;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

/**
 * Strip EXIF/XMP chunks from RIFF WebP containers.
 */
export function stripWebpMetadata(buf: Buffer): Buffer {
  if (buf.length < 12) return buf;
  const chunks: Buffer[] = [];
  let pos = 12;
  const dropFourCC = new Set(['EXIF', 'XMP ']);
  while (pos + 8 <= buf.length) {
    const fourCC = buf.subarray(pos, pos + 4).toString('ascii');
    const size = buf.readUInt32LE(pos + 4);
    const padded = size + (size % 2);
    const end = Math.min(buf.length, pos + 8 + padded);
    if (!dropFourCC.has(fourCC)) {
      chunks.push(buf.subarray(pos, end));
    }
    pos = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

async function trySharpConvert(
  input: Buffer,
  opts: Required<
    Pick<
      ImageProcessingConfig,
      'format' | 'quality' | 'lossless' | 'stripMetadata' | 'generateThumbnail'
    >
  > &
    ImageProcessingConfig
): Promise<ProcessedImageResult | null> {
  try {
    const modName = 'sharp';
    const sharpMod = (await import(modName)) as {
      default?: (buf: Buffer) => unknown;
    };
    const sharpFn = (sharpMod.default ?? sharpMod) as (buf: Buffer) => {
      resize(w?: number, h?: number, o?: Record<string, unknown>): unknown;
      webp(o: Record<string, unknown>): { toBuffer(): Promise<Buffer> };
      toBuffer(): Promise<Buffer>;
    };
    if (typeof sharpFn !== 'function') return null;

    const minQuality = opts.minQuality ?? 40;
    let currentQuality = opts.quality;

    while (true) {
      let pipeline = sharpFn(input);
      if (opts.maxWidth || opts.maxHeight) {
        pipeline = pipeline.resize(opts.maxWidth, opts.maxHeight, {
          fit: 'inside',
          withoutEnlargement: true,
        }) as typeof pipeline;
      }

      const outBuf =
        opts.format === 'webp'
          ? await pipeline
              .webp({ quality: currentQuality, lossless: opts.lossless })
              .toBuffer()
          : await pipeline.toBuffer();

      if (opts.maxSizeBytes && outBuf.length > opts.maxSizeBytes) {
        if (currentQuality - 10 >= minQuality && opts.format === 'webp' && !opts.lossless) {
          currentQuality -= 10;
          continue;
        }
        throw new KitDBError(
          `Image output size (${outBuf.length} bytes) exceeds maxSizeBytes (${opts.maxSizeBytes}) even at minimum acceptable quality (${minQuality})`,
          'KITDB_IMAGE_SIZE_EXCEEDED'
        );
      }

      let thumbnail: ProcessedImageResult['thumbnail'];
      if (opts.generateThumbnail) {
        const thumbPipe = sharpFn(input).resize(
          opts.thumbnailWidth ?? 320,
          undefined,
          { fit: 'inside', withoutEnlargement: true }
        ) as typeof pipeline;
        const thumbBuf = await thumbPipe.webp({ quality: 75 }).toBuffer();
        thumbnail = {
          data: thumbBuf,
          mimeType: 'image/webp',
          extension: '.webp',
        };
      }

      return {
        data: outBuf,
        mimeType: opts.format === 'webp' ? 'image/webp' : detectFileSignature(outBuf).mimeType,
        extension: opts.format === 'webp' ? '.webp' : detectFileSignature(outBuf).extension,
        strippedMetadata: true,
        converted: opts.format === 'webp',
        thumbnail,
      };
    }
  } catch (err) {
    if (err instanceof KitDBError) throw err;
    return null;
  }
}

/**
 * Process an uploaded image according to KitDB image configuration:
 * - Validates magic-byte signature
 * - Uses custom processor or optional `sharp` for WebP conversion (default quality 82, no thumbnails)
 * - Falls back to built-in zero-dependency EXIF/GPS metadata stripping when native image codec is not installed
 * - Enforces maxSizeBytes without silently degrading quality below acceptable threshold
 */
export async function processImageBuffer(
  input: Buffer,
  config: ImageProcessingConfig = {}
): Promise<ProcessedImageResult> {
  const detected = detectFileSignature(input);
  if (detected.category !== 'image') {
    throw new KitDBError(
      `Expected valid image signature, got ${detected.mimeType}`,
      'KITDB_INVALID_IMAGE'
    );
  }

  const normalized = {
    ...config,
    format: config.format ?? 'webp',
    quality: config.quality ?? 82,
    lossless: config.lossless ?? false,
    stripMetadata: config.stripMetadata ?? true,
    generateThumbnail: config.generateThumbnail ?? false,
  };

  if (normalized.processor) {
    return normalized.processor(input, detected, normalized);
  }

  // Try optional Sharp backend if installed
  const sharpResult = await trySharpConvert(input, normalized);
  if (sharpResult) {
    return sharpResult;
  }

  // Zero-dependency fallback: strip sensitive EXIF/GPS/XMP metadata cleanly
  let cleaned = input;
  let stripped = false;
  if (normalized.stripMetadata) {
    if (detected.mimeType === 'image/jpeg') {
      cleaned = stripJpegMetadata(input);
      stripped = true;
    } else if (detected.mimeType === 'image/png') {
      cleaned = stripPngMetadata(input);
      stripped = true;
    } else if (detected.mimeType === 'image/webp') {
      cleaned = stripWebpMetadata(input);
      stripped = true;
    }
  }

  if (normalized.maxSizeBytes && cleaned.length > normalized.maxSizeBytes) {
    throw new KitDBError(
      `Image size (${cleaned.length} bytes) exceeds maxSizeBytes (${normalized.maxSizeBytes}) at acceptable quality`,
      'KITDB_IMAGE_SIZE_EXCEEDED'
    );
  }

  return {
    data: cleaned,
    mimeType: detected.mimeType,
    extension: detected.extension,
    strippedMetadata: stripped,
    converted: detected.mimeType === 'image/webp',
  };
}
