import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBatchFilename,
  computeSavingsPercent,
  computeTargetDimensions,
  formatBytes,
  parsePageRange,
  recommendRecipeForImage,
} from './imageEngine';

test('formatBytes formats bytes, KB, and MB accurately', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(2.5 * 1024 * 1024), '2.50 MB');
});

test('computeSavingsPercent returns rounded reduction percentage', () => {
  assert.equal(computeSavingsPercent(1000, 250), 75);
  assert.equal(computeSavingsPercent(1000, 1200), -20);
  assert.equal(computeSavingsPercent(0, 100), 0);
});

test('computeTargetDimensions preserves aspect ratio and never upscales', () => {
  assert.deepEqual(computeTargetDimensions(1000, 500, 1600), { width: 1000, height: 500 });
  assert.deepEqual(computeTargetDimensions(4000, 2000, 1000), { width: 1000, height: 500 });
  assert.deepEqual(computeTargetDimensions(3000, 2000, null), { width: 3000, height: 2000 });
});

test('buildBatchFilename sanitizes accents and supports all rename modes', () => {
  assert.equal(
    buildBatchFilename('Foto Año Nuevo.PNG', 'image/webp', 'original', '', 0),
    'foto-ano-nuevo.webp'
  );
  assert.equal(
    buildBatchFilename('raw.png', 'image/jpeg', 'prefix-index', 'Factura Web', 2),
    'factura-web-03.jpg'
  );
  assert.equal(
    buildBatchFilename('secreto.png', 'image/png', 'clean-privacy', '', 0),
    'limpio-01.png'
  );
});

test('recommendRecipeForImage prioritizes GPS privacy over compression', () => {
  const rec = recommendRecipeForImage({
    sizeBytes: 3 * 1024 * 1024,
    width: 4000,
    height: 3000,
    mimeType: 'image/png',
    hasExif: true,
    hasGps: true,
  });
  assert.equal(rec.suggestedRecipeId, 'privacy-shield');
});

test('parsePageRange validates ranges and returns zero-based unique pages', () => {
  assert.deepEqual(parsePageRange('', 3), { pages: [0, 1, 2], error: null });
  assert.deepEqual(parsePageRange('1-2, 4, 2', 5), { pages: [0, 1, 3], error: null });
  assert.ok(parsePageRange('0-2', 5).error);
  assert.ok(parsePageRange('3-1', 5).error);
  assert.ok(parsePageRange('abc', 5).error);
  assert.ok(parsePageRange('8', 5).error);
});
