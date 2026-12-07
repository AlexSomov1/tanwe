import { ApiError } from "./errors.js";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1600;
const invalid = () => new ApiError(400, "INVALID_PHOTO", "Не удалось прочитать фото. Выбери изображение ещё раз");

/**
 * Accept the baseline/progressive JPEG structure produced by browser canvas.
 * Remove APP/COM metadata (including EXIF) before persistence. This checks
 * container structure, not entropy decoding; a decoder is still required to
 * prove that every compressed pixel is valid.
 */
export function sanitizeJpeg(body: unknown): Buffer {
  if (!Buffer.isBuffer(body) || body.length < 4 || body.length > MAX_BYTES ||
      body[0] !== 0xff || body[1] !== 0xd8) throw invalid();

  const kept: Buffer[] = [body.subarray(0, 2)];
  let offset = 2;
  let hasFrame = false;
  let hasScan = false;
  let hasQuantization = false;
  let hasHuffman = false;
  let inScan = false;

  while (offset < body.length) {
    if (inScan) {
      const start = offset;
      while (offset < body.length) {
        if (body[offset++] !== 0xff) continue;
        if (offset >= body.length) throw invalid();
        const next = body[offset];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) { offset++; continue; }
        offset--;
        break;
      }
      if (offset === start) throw invalid();
      kept.push(body.subarray(start, offset));
      inScan = false;
    }

    if (offset + 1 >= body.length || body[offset++] !== 0xff) throw invalid();
    while (offset < body.length && body[offset] === 0xff) offset++;
    if (offset >= body.length) throw invalid();
    const marker = body[offset++];

    if (marker === 0xd9) {
      if (!hasFrame || !hasScan || !hasQuantization || !hasHuffman || offset !== body.length) throw invalid();
      kept.push(Buffer.from([0xff, 0xd9]));
      return Buffer.concat(kept);
    }
    if (marker === 0xd8 || marker === 0x00 || marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7) || offset + 2 > body.length) throw invalid();

    const length = body.readUInt16BE(offset);
    if (length < 2 || offset + length > body.length) throw invalid();
    const data = offset + 2;
    const end = offset + length;
    const isMetadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    const isFrame = marker === 0xc0 || marker === 0xc2;
    const isScan = marker === 0xda;
    const isTable = marker === 0xdb || marker === 0xc4 || marker === 0xdd;
    if (!isMetadata && !isFrame && !isScan && !isTable) throw invalid();

    if (isFrame) {
      if (hasFrame || length < 11 || body[data] !== 8) throw invalid();
      const height = body.readUInt16BE(data + 1);
      const width = body.readUInt16BE(data + 3);
      const components = body[data + 5];
      if (!width || !height || width > MAX_SIDE || height > MAX_SIDE ||
          ![1, 3].includes(components) || length !== 8 + 3 * components) throw invalid();
      hasFrame = true;
    }
    if (marker === 0xdb) hasQuantization = true;
    if (marker === 0xc4) hasHuffman = true;
    if (isScan) {
      if (!hasFrame || length < 6) throw invalid();
      hasScan = true;
      inScan = true;
    }
    if (!isMetadata) kept.push(body.subarray(offset - 2, end));
    offset = end;
  }
  throw invalid();
}
