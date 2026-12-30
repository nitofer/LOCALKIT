import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImageMetadata } from './exifParser';

function buildMinimalPngWithText(keyword: string, value: string): ArrayBuffer {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const payload = `${keyword}\0${value}`;
  const chunkLen = payload.length;

  const textChunk = new Uint8Array(12 + chunkLen);
  const dv = new DataView(textChunk.buffer);
  dv.setUint32(0, chunkLen, false);
  textChunk[4] = 0x74; // t
  textChunk[5] = 0x45; // E
  textChunk[6] = 0x58; // X
  textChunk[7] = 0x74; // t
  for (let i = 0; i < chunkLen; i += 1) {
    textChunk[8 + i] = payload.charCodeAt(i);
  }

  const iend = new Uint8Array([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  const full = new Uint8Array(sig.length + textChunk.length + iend.length);
  full.set(sig, 0);
  full.set(textChunk, sig.length);
  full.set(iend, sig.length + textChunk.length);
  return full.buffer;
}

function buildMinimalJpegWithExifMake(make: string): ArrayBuffer {
  // TIFF header (little endian) + 1 IFD entry (Make 0x010F, ASCII)
  const makeBytes = [...make].map((c) => c.charCodeAt(0)).concat([0]);
  const valueOffset = 8 + 2 + 12 + 4; // TIFF header + count + 1 entry + next IFD ptr
  const tiff = new Uint8Array(valueOffset + makeBytes.length);
  const tv = new DataView(tiff.buffer);
  tv.setUint16(0, 0x4949, false); // little-endian "II"
  tv.setUint16(2, 0x002a, true);
  tv.setUint32(4, 8, true);
  tv.setUint16(8, 1, true); // 1 tag
  tv.setUint16(10, 0x010f, true); // Make tag
  tv.setUint16(12, 2, true); // ASCII
  tv.setUint32(14, makeBytes.length, true);
  tv.setUint32(18, valueOffset, true);
  tv.setUint32(22, 0, true); // end IFD
  tiff.set(makeBytes, valueOffset);

  const exifHeader = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  const segLen = 2 + exifHeader.length + tiff.length;
  const out = new Uint8Array(2 + 2 + segLen + 2);
  const ov = new DataView(out.buffer);
  ov.setUint16(0, 0xffd8, false); // SOI
  ov.setUint16(2, 0xffe1, false); // APP1
  ov.setUint16(4, segLen, false);
  out.set(exifHeader, 6);
  out.set(tiff, 6 + exifHeader.length);
  ov.setUint16(out.length - 2, 0xffd9, false); // EOI
  return out.buffer;
}

test('parseImageMetadata detects PNG tEXt metadata chunk', () => {
  const report = parseImageMetadata(buildMinimalPngWithText('Author', 'StudioLocal'));
  assert.equal(report.formatDetected, 'PNG');
  assert.equal(report.hasTextChunks, true);
  assert.equal(report.entries.length, 1);
  assert.match(report.entries[0].value, /Author/);
});

test('parseImageMetadata detects JPEG Exif Make tag', () => {
  const report = parseImageMetadata(buildMinimalJpegWithExifMake('CanonCamera'));
  assert.equal(report.formatDetected, 'JPEG');
  assert.equal(report.hasExif, true);
  assert.equal(report.entries[0]?.key, 'make');
  assert.equal(report.entries[0]?.value, 'CanonCamera');
});

test('parseImageMetadata returns clean report for empty unknown buffer', () => {
  const report = parseImageMetadata(new Uint8Array([1, 2, 3, 4]).buffer);
  assert.equal(report.formatDetected, 'OTHER');
  assert.equal(report.hasExif, false);
  assert.equal(report.entries.length, 0);
});
