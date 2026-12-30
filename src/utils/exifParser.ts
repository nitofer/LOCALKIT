import type { MetadataEntry, MetadataReport } from '../types';

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset + 8 > view.byteLength) return 0;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return 0;
  return num / den;
}

const TIFF_TAGS: Record<number, { key: string; label: string; sensitive: boolean }> = {
  0x010e: { key: 'description', label: 'Descripción', sensitive: false },
  0x010f: { key: 'make', label: 'Fabricante / Marca', sensitive: true },
  0x0110: { key: 'model', label: 'Modelo / Dispositivo', sensitive: true },
  0x0131: { key: 'software', label: 'Software / Editor', sensitive: true },
  0x0132: { key: 'datetime', label: 'Fecha modificación', sensitive: true },
  0x013b: { key: 'artist', label: 'Autor registrado', sensitive: true },
  0x9003: { key: 'dateOriginal', label: 'Fecha de captura', sensitive: true },
  0x9004: { key: 'dateDigitized', label: 'Fecha digitalización', sensitive: true },
  0x0112: { key: 'orientation', label: 'Orientación EXIF', sensitive: false },
};

function parseGpsIfd(
  view: DataView,
  tiffStart: number,
  gpsOffset: number,
  littleEndian: boolean
): { lat: number | null; lng: number | null; alt: number | null } {
  const ifdStart = tiffStart + gpsOffset;
  if (ifdStart + 2 > view.byteLength) return { lat: null, lng: null, alt: null };
  const count = Math.min(view.getUint16(ifdStart, littleEndian), 32);

  let latRef = 'N';
  let lngRef = 'E';
  let latVal: number | null = null;
  let lngVal: number | null = null;
  let altVal: number | null = null;
  let altRef = 0;

  for (let i = 0; i < count; i += 1) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    const valOffset = tiffStart + view.getUint32(entryOffset + 8, littleEndian);

    if (tag === 0x0001) {
      const ch = String.fromCharCode(view.getUint8(entryOffset + 8));
      if (ch === 'S' || ch === 'N') latRef = ch;
    } else if (tag === 0x0003) {
      const ch = String.fromCharCode(view.getUint8(entryOffset + 8));
      if (ch === 'W' || ch === 'E') lngRef = ch;
    } else if (tag === 0x0002 && valOffset + 24 <= view.byteLength) {
      const d = readRational(view, valOffset, littleEndian);
      const m = readRational(view, valOffset + 8, littleEndian);
      const s = readRational(view, valOffset + 16, littleEndian);
      latVal = d + m / 60 + s / 3600;
    } else if (tag === 0x0004 && valOffset + 24 <= view.byteLength) {
      const d = readRational(view, valOffset, littleEndian);
      const m = readRational(view, valOffset + 8, littleEndian);
      const s = readRational(view, valOffset + 16, littleEndian);
      lngVal = d + m / 60 + s / 3600;
    } else if (tag === 0x0005) {
      altRef = view.getUint8(entryOffset + 8);
    } else if (tag === 0x0006 && valOffset + 8 <= view.byteLength) {
      altVal = readRational(view, valOffset, littleEndian);
    }
  }

  return {
    lat: latVal !== null ? Number(((latRef === 'S' ? -1 : 1) * latVal).toFixed(6)) : null,
    lng: lngVal !== null ? Number(((lngRef === 'W' ? -1 : 1) * lngVal).toFixed(6)) : null,
    alt: altVal !== null ? Number(((altRef === 1 ? -1 : 1) * altVal).toFixed(1)) : null,
  };
}

function parseIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean,
  seen: Set<string>,
  outEntries: MetadataEntry[],
  pointers: { exif?: number; gps?: number }
): void {
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart + 2 > view.byteLength) return;
  const count = Math.min(view.getUint16(ifdStart, littleEndian), 64);

  for (let i = 0; i < count; i += 1) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);

    if (tag === 0x8769) {
      pointers.exif = view.getUint32(entryOffset + 8, littleEndian);
      continue;
    }
    if (tag === 0x8825) {
      pointers.gps = view.getUint32(entryOffset + 8, littleEndian);
      continue;
    }

    const metaDef = TIFF_TAGS[tag];
    if (!metaDef || seen.has(metaDef.key)) continue;

    const type = view.getUint16(entryOffset + 2, littleEndian);
    const valueCount = view.getUint32(entryOffset + 4, littleEndian);

    if (type === 2 && valueCount > 0) {
      const valueOffset =
        valueCount <= 4
          ? entryOffset + 8
          : tiffStart + view.getUint32(entryOffset + 8, littleEndian);
      const text = readAscii(view, valueOffset, Math.min(valueCount, 256));
      if (text) {
        seen.add(metaDef.key);
        outEntries.push({
          key: metaDef.key,
          label: metaDef.label,
          value: text,
          sensitive: metaDef.sensitive,
        });
      }
    } else if (tag === 0x0112) {
      const orient = view.getUint16(entryOffset + 8, littleEndian);
      seen.add(metaDef.key);
      outEntries.push({
        key: metaDef.key,
        label: metaDef.label,
        value: String(orient),
        sensitive: false,
      });
    }
  }
}

export interface ParsedExifFields {
  dateTime: string;
  make: string;
  model: string;
  artist: string;
  software: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
}

export function extractEditableExifFields(report: MetadataReport): ParsedExifFields {
  const byKey = new Map(report.entries.map((e) => [e.key, e.value]));
  const rawLat = byKey.get('gpsLat');
  const rawLng = byKey.get('gpsLng');
  const rawAlt = byKey.get('gpsAlt');

  return {
    dateTime: byKey.get('dateOriginal') || byKey.get('datetime') || '',
    make: byKey.get('make') || '',
    model: byKey.get('model') || '',
    artist: byKey.get('artist') || '',
    software: byKey.get('software') || '',
    description: byKey.get('description') || '',
    latitude: rawLat !== undefined && Number.isFinite(Number(rawLat)) ? Number(rawLat) : null,
    longitude: rawLng !== undefined && Number.isFinite(Number(rawLng)) ? Number(rawLng) : null,
    altitude: rawAlt !== undefined && Number.isFinite(Number(rawAlt)) ? Number(rawAlt) : null,
  };
}

function parseTiffBlock(view: DataView, tiffStart: number): { entries: MetadataEntry[]; hasGps: boolean } {
  const entries: MetadataEntry[] = [];
  let hasGps = false;

  if (tiffStart + 8 > view.byteLength) return { entries, hasGps };
  const endianMarker = view.getUint16(tiffStart, false);
  const littleEndian = endianMarker === 0x4949;
  if (!littleEndian && endianMarker !== 0x4d4d) {
    return { entries, hasGps };
  }

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const seen = new Set<string>();
  const pointers: { exif?: number; gps?: number } = {};

  parseIfdEntries(view, tiffStart, ifd0Offset, littleEndian, seen, entries, pointers);

  if (pointers.exif !== undefined) {
    parseIfdEntries(view, tiffStart, pointers.exif, littleEndian, seen, entries, {});
  }

  if (pointers.gps !== undefined) {
    hasGps = true;
    const gps = parseGpsIfd(view, tiffStart, pointers.gps, littleEndian);
    if (gps.lat !== null && gps.lng !== null) {
      entries.push({
        key: 'gps',
        label: 'Coordenadas GPS',
        value: `${gps.lat}, ${gps.lng}${gps.alt !== null ? ` (${gps.alt} m)` : ''}`,
        sensitive: true,
      });
      entries.push({
        key: 'gpsLat',
        label: 'Latitud GPS',
        value: String(gps.lat),
        sensitive: true,
      });
      entries.push({
        key: 'gpsLng',
        label: 'Longitud GPS',
        value: String(gps.lng),
        sensitive: true,
      });
      if (gps.alt !== null) {
        entries.push({
          key: 'gpsAlt',
          label: 'Altitud GPS',
          value: String(gps.alt),
          sensitive: false,
        });
      }
    } else {
      entries.push({
        key: 'gps',
        label: 'Coordenadas GPS',
        value: 'Presente (se eliminará al exportar)',
        sensitive: true,
      });
    }
  }

  return { entries, hasGps };
}

export function parseImageMetadata(buffer: ArrayBuffer): MetadataReport {
  const view = new DataView(buffer);
  const len = view.byteLength;

  if (len >= 2 && view.getUint16(0, false) === 0xffd8) {
    let offset = 2;
    let hasExif = false;
    let hasGps = false;
    const entries: MetadataEntry[] = [];

    while (offset + 4 <= len) {
      const marker = view.getUint16(offset, false);
      if (marker === 0xffda || marker === 0xffd9) break;
      const segLen = view.getUint16(offset + 2, false);
      if (segLen < 2 || offset + 2 + segLen > len) break;

      if (marker === 0xffe1 && segLen >= 8) {
        const header = readAscii(view, offset + 4, 6);
        if (header === 'Exif') {
          hasExif = true;
          const parsed = parseTiffBlock(view, offset + 10);
          if (parsed.hasGps) hasGps = true;
          entries.push(...parsed.entries);
        }
      }
      offset += 2 + segLen;
    }

    const visibleCount = entries.filter((e) => !['gpsLat', 'gpsLng', 'gpsAlt'].includes(e.key)).length;
    return {
      hasExif,
      hasGps,
      hasTextChunks: false,
      formatDetected: 'JPEG',
      entries,
      summary: hasGps
        ? 'Contiene datos EXIF y coordenadas GPS.'
        : hasExif
        ? `Contiene ${visibleCount} etiqueta(s) EXIF.`
        : 'Sin metadatos EXIF detectados.',
    };
  }

  if (
    len >= 8 &&
    view.getUint32(0, false) === 0x89504e47 &&
    view.getUint32(4, false) === 0x0d0a1a0a
  ) {
    let offset = 8;
    let hasTextChunks = false;
    let hasExif = false;
    const entries: MetadataEntry[] = [];

    while (offset + 12 <= len) {
      const chunkLen = view.getUint32(offset, false);
      const chunkType = readAscii(view, offset + 4, 4);
      if (chunkType === 'IEND' || offset + 12 + chunkLen > len) break;

      if (chunkType === 'tEXt' || chunkType === 'iTXt' || chunkType === 'zTXt') {
        hasTextChunks = true;
        const start = offset + 8;
        const end = Math.min(view.byteLength, start + Math.min(chunkLen, 128));
        let rawText = '';
        for (let i = start; i < end; i += 1) {
          const code = view.getUint8(i);
          if (code === 0) {
            rawText += rawText.includes(': ') ? ' ' : ': ';
          } else if (code >= 32 && code <= 126) {
            rawText += String.fromCharCode(code);
          }
        }
        const preview = rawText.replace(/^:\s*/, '').replace(/:\s*$/, '').trim();
        entries.push({
          key: `png-${entries.length}`,
          label: `Bloque ${chunkType}`,
          value: preview || 'Metadato de texto incrustado',
          sensitive: true,
        });
      } else if (chunkType === 'eXIf') {
        hasExif = true;
        entries.push({
          key: 'png-exif',
          label: 'Bloque eXIf',
          value: 'Metadatos EXIF presentes en PNG',
          sensitive: true,
        });
      }

      offset += 12 + chunkLen;
    }

    return {
      hasExif,
      hasGps: false,
      hasTextChunks,
      formatDetected: 'PNG',
      entries,
      summary:
        hasExif || hasTextChunks
          ? `Contiene ${entries.length} bloque(s) de metadatos en PNG.`
          : 'Sin bloques de metadatos sensibles detectados.',
    };
  }

  if (len >= 12 && readAscii(view, 0, 4) === 'RIFF' && readAscii(view, 8, 4) === 'WEBP') {
    return {
      hasExif: false,
      hasGps: false,
      hasTextChunks: false,
      formatDetected: 'WEBP',
      entries: [],
      summary: 'Formato WebP detectado.',
    };
  }

  return {
    hasExif: false,
    hasGps: false,
    hasTextChunks: false,
    formatDetected: 'OTHER',
    entries: [],
    summary: 'Sin etiquetas EXIF detectadas en este contenedor.',
  };
}
