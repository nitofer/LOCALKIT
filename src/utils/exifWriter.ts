export interface EditablePhotoMetadata {
  /** ISO-like local datetime string: YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss */
  dateTimeLocal: string;
  make: string;
  model: string;
  artist: string;
  software: string;
  description: string;
  includeGps: boolean;
  latitude: number;
  longitude: number;
  altitude: number | null;
}

export function formatExifDate(isoLocal: string): string | null {
  const trimmed = isoLocal.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;
  const [, y, m, d, hh = '12', mm = '00', ss = '00'] = match;
  return `${y}:${m}:${d} ${hh}:${mm}:${ss}`;
}

export function exifDateToInputValue(exifDate: string): string {
  const match = exifDate.trim().match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return '';
  const [, y, m, d, hh, mm] = match;
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function toAsciiBytes(value: string): Uint8Array {
  const clean = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .trim();
  const out = new Uint8Array(clean.length + 1);
  for (let i = 0; i < clean.length; i += 1) {
    out[i] = clean.charCodeAt(i);
  }
  out[clean.length] = 0;
  return out;
}

function decimalToDmsRationals(decimal: number): [number, number, number, number, number, number] {
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const secScaled = Math.round((minFloat - min) * 60 * 10000);
  return [deg, 1, min, 1, secScaled, 10000];
}

interface RawIfdEntry {
  tag: number;
  type: number; // 1=BYTE, 2=ASCII, 3=SHORT, 4=LONG, 5=RATIONAL
  count: number;
  inlineValue?: number; // for <= 4 bytes
  data?: Uint8Array;
}

function writeIfdBlock(
  entries: RawIfdEntry[],
  baseOffset: number,
  extraChunks: Uint8Array[],
  nextIfdOffset = 0
): Uint8Array {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const blockSize = 2 + sorted.length * 12 + 4;
  let dataCursor = baseOffset + blockSize;
  const buf = new Uint8Array(blockSize);
  const view = new DataView(buf.buffer);

  view.setUint16(0, sorted.length, true);

  for (let i = 0; i < sorted.length; i += 1) {
    const e = sorted[i];
    const entryPos = 2 + i * 12;
    view.setUint16(entryPos, e.tag, true);
    view.setUint16(entryPos + 2, e.type, true);
    view.setUint32(entryPos + 4, e.count, true);

    if (e.data) {
      if (e.data.length <= 4) {
        for (let b = 0; b < e.data.length; b += 1) {
          buf[entryPos + 8 + b] = e.data[b];
        }
      } else {
        view.setUint32(entryPos + 8, dataCursor, true);
        extraChunks.push(e.data);
        dataCursor += e.data.length;
      }
    } else {
      view.setUint32(entryPos + 8, e.inlineValue ?? 0, true);
    }
  }

  view.setUint32(2 + sorted.length * 12, nextIfdOffset, true);
  return buf;
}

function buildDmsBytes(decimal: number): Uint8Array {
  const parts = decimalToDmsRationals(decimal);
  const buf = new Uint8Array(24);
  const view = new DataView(buf.buffer);
  for (let i = 0; i < 6; i += 1) {
    view.setUint32(i * 4, parts[i], true);
  }
  return buf;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function buildExifApp1Segment(meta: EditablePhotoMetadata): Uint8Array {
  const exifDate = formatExifDate(meta.dateTimeLocal);

  const ifd0: RawIfdEntry[] = [];
  const exifIfd: RawIfdEntry[] = [];
  const gpsIfd: RawIfdEntry[] = [];

  if (meta.description.trim()) {
    const b = toAsciiBytes(meta.description);
    ifd0.push({ tag: 0x010e, type: 2, count: b.length, data: b });
  }
  if (meta.make.trim()) {
    const b = toAsciiBytes(meta.make);
    ifd0.push({ tag: 0x010f, type: 2, count: b.length, data: b });
  }
  if (meta.model.trim()) {
    const b = toAsciiBytes(meta.model);
    ifd0.push({ tag: 0x0110, type: 2, count: b.length, data: b });
  }
  if (meta.software.trim()) {
    const b = toAsciiBytes(meta.software);
    ifd0.push({ tag: 0x0131, type: 2, count: b.length, data: b });
  }
  if (exifDate) {
    const b = toAsciiBytes(exifDate);
    ifd0.push({ tag: 0x0132, type: 2, count: b.length, data: b });
    exifIfd.push({ tag: 0x9003, type: 2, count: b.length, data: b });
    exifIfd.push({ tag: 0x9004, type: 2, count: b.length, data: b });
  }
  if (meta.artist.trim()) {
    const b = toAsciiBytes(meta.artist);
    ifd0.push({ tag: 0x013b, type: 2, count: b.length, data: b });
  }

  if (
    meta.includeGps &&
    Number.isFinite(meta.latitude) &&
    Number.isFinite(meta.longitude)
  ) {
    const lat = Math.max(-90, Math.min(90, meta.latitude));
    const lng = Math.max(-180, Math.min(180, meta.longitude));

    gpsIfd.push({
      tag: 0x0000,
      type: 1,
      count: 4,
      data: new Uint8Array([2, 3, 0, 0]),
    });
    gpsIfd.push({
      tag: 0x0001,
      type: 2,
      count: 2,
      data: new Uint8Array([lat < 0 ? 83 : 78, 0]), // 'S' or 'N'
    });
    gpsIfd.push({
      tag: 0x0002,
      type: 5,
      count: 3,
      data: buildDmsBytes(lat),
    });
    gpsIfd.push({
      tag: 0x0003,
      type: 2,
      count: 2,
      data: new Uint8Array([lng < 0 ? 87 : 69, 0]), // 'W' or 'E'
    });
    gpsIfd.push({
      tag: 0x0004,
      type: 5,
      count: 3,
      data: buildDmsBytes(lng),
    });

    if (meta.altitude !== null && Number.isFinite(meta.altitude)) {
      const altBuf = new Uint8Array(8);
      const av = new DataView(altBuf.buffer);
      av.setUint32(0, Math.round(Math.abs(meta.altitude) * 100), true);
      av.setUint32(4, 100, true);
      gpsIfd.push({
        tag: 0x0005,
        type: 1,
        count: 1,
        data: new Uint8Array([meta.altitude < 0 ? 1 : 0]),
      });
      gpsIfd.push({
        tag: 0x0006,
        type: 5,
        count: 1,
        data: altBuf,
      });
    }
  }

  // Reserve pointer entries before computing sizes.
  const hasExifIfd = exifIfd.length > 0;
  const hasGpsIfd = gpsIfd.length > 0;
  if (hasExifIfd) {
    ifd0.push({ tag: 0x8769, type: 4, count: 1, inlineValue: 0 });
  }
  if (hasGpsIfd) {
    ifd0.push({ tag: 0x8825, type: 4, count: 1, inlineValue: 0 });
  }

  // First pass: measure IFD0 + its extra data to know exact offsets for ExifIFD & GPSIFD.
  const ifd0Offset = 8;
  const ifd0ExtraDummy: Uint8Array[] = [];
  const ifd0Probe = writeIfdBlock(ifd0, ifd0Offset, ifd0ExtraDummy);
  const ifd0TotalSize =
    ifd0Probe.length + ifd0ExtraDummy.reduce((s, c) => s + c.length, 0);

  let nextSubOffset = ifd0Offset + ifd0TotalSize;
  let exifSubOffset = 0;
  let gpsSubOffset = 0;
  let exifBytes: Uint8Array = new Uint8Array(0);
  let gpsBytes: Uint8Array = new Uint8Array(0);

  if (hasExifIfd) {
    exifSubOffset = nextSubOffset;
    const exifExtra: Uint8Array[] = [];
    const exifBlock = writeIfdBlock(exifIfd, exifSubOffset, exifExtra);
    exifBytes = concatBytes([exifBlock, ...exifExtra]);
    nextSubOffset += exifBytes.length;
  }

  if (hasGpsIfd) {
    gpsSubOffset = nextSubOffset;
    const gpsExtra: Uint8Array[] = [];
    const gpsBlock = writeIfdBlock(gpsIfd, gpsSubOffset, gpsExtra);
    gpsBytes = concatBytes([gpsBlock, ...gpsExtra]);
    nextSubOffset += gpsBytes.length;
  }

  // Patch pointer values in IFD0.
  for (const entry of ifd0) {
    if (entry.tag === 0x8769) entry.inlineValue = exifSubOffset;
    if (entry.tag === 0x8825) entry.inlineValue = gpsSubOffset;
  }

  const ifd0Extra: Uint8Array[] = [];
  const ifd0Block = writeIfdBlock(ifd0, ifd0Offset, ifd0Extra);

  const tiffHeader = new Uint8Array(8);
  const thv = new DataView(tiffHeader.buffer);
  thv.setUint16(0, 0x4949, false); // "II" little endian
  thv.setUint16(2, 0x002a, true);
  thv.setUint32(4, 8, true);

  const exifMagic = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const tiffPayload = concatBytes([tiffHeader, ifd0Block, ...ifd0Extra, exifBytes, gpsBytes]);
  const segmentLength = 2 + exifMagic.length + tiffPayload.length;

  const marker = new Uint8Array(4);
  const mv = new DataView(marker.buffer);
  mv.setUint16(0, 0xffe1, false);
  mv.setUint16(2, segmentLength, false);

  return concatBytes([marker, exifMagic, tiffPayload]);
}

export function stripJpegExifSegments(jpegBuffer: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(jpegBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes.length < 4 || view.getUint16(0, false) !== 0xffd8) {
    throw new Error('El archivo no es un JPEG válido.');
  }

  const chunks: Uint8Array[] = [bytes.slice(0, 2)]; // SOI
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda || marker === 0xffd9) {
      chunks.push(bytes.slice(offset));
      break;
    }
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2 || offset + 2 + segLen > bytes.length) {
      chunks.push(bytes.slice(offset));
      break;
    }

    // Drop existing Exif APP1 segments so rewritten metadata cleanly replaces old tags.
    const isExifApp1 =
      marker === 0xffe1 &&
      segLen >= 8 &&
      bytes[offset + 4] === 0x45 &&
      bytes[offset + 5] === 0x78 &&
      bytes[offset + 6] === 0x69 &&
      bytes[offset + 7] === 0x66;

    if (!isExifApp1) {
      chunks.push(bytes.slice(offset, offset + 2 + segLen));
    }

    offset += 2 + segLen;
  }

  return concatBytes(chunks);
}

export function writeExifToJpeg(
  jpegBuffer: ArrayBuffer,
  meta: EditablePhotoMetadata,
  clearAll = false
): ArrayBuffer {
  const cleanJpeg = stripJpegExifSegments(jpegBuffer);
  if (clearAll) {
    return cleanJpeg.buffer.slice(cleanJpeg.byteOffset, cleanJpeg.byteOffset + cleanJpeg.byteLength) as ArrayBuffer;
  }

  const app1 = buildExifApp1Segment(meta);
  const merged = concatBytes([cleanJpeg.slice(0, 2), app1, cleanJpeg.slice(2)]);
  return merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength) as ArrayBuffer;
}
