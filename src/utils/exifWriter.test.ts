import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatExifDate,
  exifDateToInputValue,
  writeExifToJpeg,
  type EditablePhotoMetadata,
} from './exifWriter';
import { parseImageMetadata, extractEditableExifFields } from './exifParser';

function createMinimalJpeg(): ArrayBuffer {
  // Minimal valid JPEG SOI + APP0 (JFIF) + SOS + EOI structure for header segment testing.
  const bytes = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0xd2, 0xcf, 0x20,
    0xff, 0xd9, // EOI
  ]);
  return bytes.buffer;
}

test('formatExifDate and exifDateToInputValue convert cleanly', () => {
  assert.equal(formatExifDate('2023-08-19T14:35'), '2023:08:19 14:35:00');
  assert.equal(formatExifDate('2023-08-19T14:35:42'), '2023:08:19 14:35:42');
  assert.equal(formatExifDate('2023-08-19'), '2023:08:19 12:00:00');
  assert.equal(formatExifDate('invalid-date'), null);
  assert.equal(exifDateToInputValue('2023:08:19 14:35:42'), '2023-08-19T14:35');
  assert.equal(exifDateToInputValue('nope'), '');
});

test('writeExifToJpeg writes tags + positive/negative GPS and round-trips through parseImageMetadata', () => {
  const base = createMinimalJpeg();
  const meta: EditablePhotoMetadata = {
    dateTimeLocal: '2021-06-15T18:45',
    make: 'Sony',
    model: 'Alpha 7 III',
    artist: 'María López',
    software: 'LocalKit Test',
    description: 'Atardecer en Madrid',
    includeGps: true,
    latitude: 40.41678,
    longitude: -3.70379,
    altitude: 667.5,
  };

  const written = writeExifToJpeg(base, meta);
  const report = parseImageMetadata(written);

  assert.equal(report.formatDetected, 'JPEG');
  assert.equal(report.hasExif, true);
  assert.equal(report.hasGps, true);

  const fields = extractEditableExifFields(report);
  assert.equal(fields.dateTime, '2021:06:15 18:45:00');
  assert.equal(fields.make, 'Sony');
  assert.equal(fields.model, 'Alpha 7 III');
  // Accents are normalized to ASCII per EXIF ASCII tag spec.
  assert.equal(fields.artist, 'Maria Lopez');
  assert.equal(fields.software, 'LocalKit Test');
  assert.equal(fields.description, 'Atardecer en Madrid');
  assert.ok(fields.latitude !== null && Math.abs(fields.latitude - 40.41678) < 0.001);
  assert.ok(fields.longitude !== null && Math.abs(fields.longitude - -3.70379) < 0.001);
  assert.ok(fields.altitude !== null && Math.abs(fields.altitude - 667.5) < 0.1);
});

test('writeExifToJpeg encodes southern/western GPS hemisphere refs and replaces existing APP1', () => {
  const base = createMinimalJpeg();

  const firstPass = writeExifToJpeg(base, {
    dateTimeLocal: '2020-01-01T09:00',
    make: 'OldCam',
    model: 'OldModel',
    artist: 'OldAuthor',
    software: '',
    description: 'Old',
    includeGps: true,
    latitude: 40.0,
    longitude: 10.0,
    altitude: null,
  });

  const secondPass = writeExifToJpeg(firstPass, {
    dateTimeLocal: '2019-11-05T21:15',
    make: 'Fujifilm',
    model: 'X-T4',
    artist: 'Lucas',
    software: 'LocalKit',
    description: 'Buenos Aires night',
    includeGps: true,
    latitude: -34.60372,
    longitude: -58.38159,
    altitude: null,
  });

  const report = parseImageMetadata(secondPass);
  const fields = extractEditableExifFields(report);

  assert.equal(fields.make, 'Fujifilm');
  assert.equal(fields.model, 'X-T4');
  assert.equal(fields.artist, 'Lucas');
  assert.equal(fields.dateTime, '2019:11:05 21:15:00');
  assert.ok(fields.latitude !== null && Math.abs(fields.latitude - -34.60372) < 0.001);
  assert.ok(fields.longitude !== null && Math.abs(fields.longitude - -58.38159) < 0.001);
  assert.equal(fields.altitude, null);

  // Ensure only one Exif APP1 segment exists after replacement.
  const bytes = new Uint8Array(secondPass);
  let exifSegments = 0;
  let offset = 2;
  const view = new DataView(secondPass);
  while (offset + 4 <= bytes.length) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda || marker === 0xffd9) break;
    const segLen = view.getUint16(offset + 2, false);
    if (
      marker === 0xffe1 &&
      bytes[offset + 4] === 0x45 &&
      bytes[offset + 5] === 0x78
    ) {
      exifSegments += 1;
    }
    offset += 2 + segLen;
  }
  assert.equal(exifSegments, 1);
});

test('writeExifToJpeg with clearAll strips all EXIF metadata', () => {
  const base = createMinimalJpeg();
  const withExif = writeExifToJpeg(base, {
    dateTimeLocal: '2022-03-10T10:00',
    make: 'Apple',
    model: 'iPhone 15',
    artist: 'Test',
    software: '',
    description: '',
    includeGps: true,
    latitude: 19.4326,
    longitude: -99.1332,
    altitude: 2240,
  });

  const cleared = writeExifToJpeg(
    withExif,
    {
      dateTimeLocal: '',
      make: '',
      model: '',
      artist: '',
      software: '',
      description: '',
      includeGps: false,
      latitude: 0,
      longitude: 0,
      altitude: null,
    },
    true
  );

  const report = parseImageMetadata(cleared);
  assert.equal(report.formatDetected, 'JPEG');
  assert.equal(report.hasExif, false);
  assert.equal(report.hasGps, false);
  assert.equal(report.entries.length, 0);
});

test('writeExifToJpeg rejects non-JPEG input', () => {
  const invalid = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).buffer;
  assert.throws(() =>
    writeExifToJpeg(
      invalid,
      {
        dateTimeLocal: '2022-01-01T00:00',
        make: '',
        model: '',
        artist: '',
        software: '',
        description: '',
        includeGps: false,
        latitude: 0,
        longitude: 0,
        altitude: null,
      },
      false
    )
  );
});
