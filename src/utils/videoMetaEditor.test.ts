import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSampleMp4Buffer,
  inspectVideoMetadata,
  patchMp4Timestamps,
  buildVideoExifToolCommand,
} from './videoMetaEditor';

test('inspectVideoMetadata reads initial sample MP4 timestamps and duration', () => {
  const mp4 = createSampleMp4Buffer('2026-01-15T10:30:00Z');
  const report = inspectVideoMetadata(mp4);

  assert.equal(report.isMp4Family, true);
  assert.equal(report.brand, 'isom');
  assert.equal(report.patchedBoxesFound, 2); // mvhd + tkhd
  assert.equal(report.creationTimeIso, '2026-01-15T10:30:00.000Z');
  assert.equal(report.modificationTimeIso, '2026-01-15T10:30:00.000Z');
  assert.equal(report.durationSeconds, 15);
});

test('patchMp4Timestamps updates mvhd and tkhd timestamps in place without changing file size', () => {
  const mp4 = createSampleMp4Buffer('2026-01-15T10:30:00Z');
  const targetIso = '2021-06-15T14:30:00Z';
  const result = patchMp4Timestamps(mp4, targetIso);

  assert.equal(result.patchedCount, 2);
  assert.equal(result.buffer.byteLength, mp4.byteLength);

  const after = inspectVideoMetadata(result.buffer);
  assert.equal(after.creationTimeIso, '2021-06-15T14:30:00.000Z');
  assert.equal(after.modificationTimeIso, '2021-06-15T14:30:00.000Z');
  assert.equal(after.durationSeconds, 15);
});

test('inspectVideoMetadata returns clear fallback report for non-MP4 buffers', () => {
  const unknown = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x6d, 0x61, 0x74, 0x72, 0x00, 0x00, 0x00, 0x00]).buffer;
  const report = inspectVideoMetadata(unknown);

  assert.equal(report.isMp4Family, false);
  assert.equal(report.brand, 'WebM');
  assert.equal(report.patchedBoxesFound, 0);
  assert.match(report.containerNote, /exiftool/i);

  assert.throws(() => patchMp4Timestamps(unknown, '2022-05-01T12:00:00Z'));
});

test('buildVideoExifToolCommand formats dates, GPS coordinates and escaped quotes', () => {
  const cmd = buildVideoExifToolCommand({
    filename: 'mi "video" viaje.mp4',
    dateTimeLocal: '2021-06-15T14:30',
    artist: 'Ana "Foto"',
    description: 'Paseo en Roma',
    includeGps: true,
    latitude: 41.90278,
    longitude: 12.49637,
  });

  assert.match(cmd, /^exiftool -overwrite_original /);
  assert.match(cmd, /-CreateDate="2021:06:15 14:30:00"/);
  assert.match(cmd, /-Author="Ana \\"Foto\\""/);
  assert.match(cmd, /-Title="Paseo en Roma"/);
  assert.match(cmd, /-Keys:GPSCoordinates="41\.90278, 12\.49637"/);
  assert.ok(cmd.endsWith('"mi \\"video\\" viaje.mp4"'));
});
