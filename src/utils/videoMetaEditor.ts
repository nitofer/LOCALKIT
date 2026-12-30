// QuickTime/MP4 epoch starts at 1904-01-01T00:00:00Z.
const MP4_EPOCH_OFFSET_SEC = 2082844800;

export interface VideoMetadataReport {
  isMp4Family: boolean;
  brand: string;
  creationTimeIso: string | null;
  modificationTimeIso: string | null;
  durationSeconds: number | null;
  patchedBoxesFound: number;
  containerNote: string;
}

function readFourCc(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function mp4SecondsToDate(sec: number): Date | null {
  if (!Number.isFinite(sec) || sec <= 0) return null;
  const unixMs = (sec - MP4_EPOCH_OFFSET_SEC) * 1000;
  const date = new Date(unixMs);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function dateToMp4Seconds(isoLocal: string): number {
  const parsed = new Date(isoLocal);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Fecha de video no válida.');
  }
  const unixSec = Math.floor(parsed.getTime() / 1000);
  return Math.max(0, unixSec + MP4_EPOCH_OFFSET_SEC);
}

const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'udta']);
const TIMED_HEADER_BOXES = new Set(['mvhd', 'tkhd', 'mdhd']);

interface BoxVisit {
  type: string;
  payloadOffset: number;
  payloadEnd: number;
}

function walkBoxes(
  view: DataView,
  start: number,
  end: number,
  onVisit: (box: BoxVisit) => void
): void {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset, false);
    const type = readFourCc(view, offset + 4);
    let headerSize = 8;

    if (size === 1) {
      if (offset + 16 > end) break;
      const high = view.getUint32(offset + 8, false);
      const low = view.getUint32(offset + 12, false);
      size = high * 2 ** 32 + low;
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    if (size < headerSize || offset + size > end) break;

    const payloadOffset = offset + headerSize;
    const payloadEnd = offset + size;

    onVisit({ type, payloadOffset, payloadEnd });

    if (CONTAINER_BOXES.has(type)) {
      walkBoxes(view, payloadOffset, payloadEnd, onVisit);
    }

    offset += size;
  }
}

export function inspectVideoMetadata(buffer: ArrayBuffer): VideoMetadataReport {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12) {
    return {
      isMp4Family: false,
      brand: 'Desconocido',
      creationTimeIso: null,
      modificationTimeIso: null,
      durationSeconds: null,
      patchedBoxesFound: 0,
      containerNote: 'Archivo demasiado pequeño para ser un contenedor MP4/MOV.',
    };
  }

  const firstType = readFourCc(view, 4);
  if (firstType !== 'ftyp') {
    return {
      isMp4Family: false,
      brand: firstType === 'matr' || firstType === 'webm' ? 'WebM' : 'Otro formato',
      creationTimeIso: null,
      modificationTimeIso: null,
      durationSeconds: null,
      patchedBoxesFound: 0,
      containerNote:
        'La edición binaria directa de fechas está disponible para MP4/MOV/M4V. Para este formato puedes exportar el comando exacto de exiftool/ffmpeg.',
    };
  }

  const brand = readFourCc(view, 8).trim();
  let creationTimeIso: string | null = null;
  let modificationTimeIso: string | null = null;
  let durationSeconds: number | null = null;
  let patchedBoxesFound = 0;

  walkBoxes(view, 0, buffer.byteLength, (box) => {
    if (!TIMED_HEADER_BOXES.has(box.type)) return;
    if (box.payloadOffset + 20 > box.payloadEnd) return;

    const version = view.getUint8(box.payloadOffset);
    patchedBoxesFound += 1;

    if (box.type === 'mvhd') {
      if (version === 0 && box.payloadOffset + 20 <= box.payloadEnd) {
        const cSec = view.getUint32(box.payloadOffset + 4, false);
        const mSec = view.getUint32(box.payloadOffset + 8, false);
        const timescale = view.getUint32(box.payloadOffset + 12, false);
        const duration = view.getUint32(box.payloadOffset + 16, false);
        const cDate = mp4SecondsToDate(cSec);
        const mDate = mp4SecondsToDate(mSec);
        creationTimeIso = cDate ? cDate.toISOString() : null;
        modificationTimeIso = mDate ? mDate.toISOString() : null;
        durationSeconds = timescale > 0 ? Number((duration / timescale).toFixed(1)) : null;
      } else if (version === 1 && box.payloadOffset + 32 <= box.payloadEnd) {
        const cHigh = view.getUint32(box.payloadOffset + 4, false);
        const cLow = view.getUint32(box.payloadOffset + 8, false);
        const mHigh = view.getUint32(box.payloadOffset + 12, false);
        const mLow = view.getUint32(box.payloadOffset + 16, false);
        const timescale = view.getUint32(box.payloadOffset + 20, false);
        const dHigh = view.getUint32(box.payloadOffset + 24, false);
        const dLow = view.getUint32(box.payloadOffset + 28, false);
        const cDate = mp4SecondsToDate(cHigh * 2 ** 32 + cLow);
        const mDate = mp4SecondsToDate(mHigh * 2 ** 32 + mLow);
        creationTimeIso = cDate ? cDate.toISOString() : null;
        modificationTimeIso = mDate ? mDate.toISOString() : null;
        durationSeconds =
          timescale > 0 ? Number(((dHigh * 2 ** 32 + dLow) / timescale).toFixed(1)) : null;
      }
    }
  });

  return {
    isMp4Family: true,
    brand: brand || 'mp4',
    creationTimeIso,
    modificationTimeIso,
    durationSeconds,
    patchedBoxesFound,
    containerNote:
      patchedBoxesFound > 0
        ? `Contenedor ${brand} compatible: se editarán ${patchedBoxesFound} cabecera(s) de fecha (mvhd/tkhd/mdhd) sin recodificar el video.`
        : 'Contenedor MP4 sin cabeceras mvhd editables.',
  };
}

export function patchMp4Timestamps(
  buffer: ArrayBuffer,
  newIsoLocal: string
): { buffer: ArrayBuffer; patchedCount: number } {
  const copy = new Uint8Array(buffer).slice();
  const view = new DataView(copy.buffer);
  const mp4Sec = dateToMp4Seconds(newIsoLocal);
  let patchedCount = 0;

  walkBoxes(view, 0, copy.byteLength, (box) => {
    if (!TIMED_HEADER_BOXES.has(box.type)) return;
    if (box.payloadOffset + 16 > box.payloadEnd) return;

    const version = view.getUint8(box.payloadOffset);
    if (version === 0) {
      const val32 = Math.min(0xffffffff, mp4Sec);
      view.setUint32(box.payloadOffset + 4, val32, false); // creation_time
      view.setUint32(box.payloadOffset + 8, val32, false); // modification_time
      patchedCount += 1;
    } else if (version === 1 && box.payloadOffset + 20 <= box.payloadEnd) {
      const high = Math.floor(mp4Sec / 2 ** 32);
      const low = mp4Sec >>> 0;
      view.setUint32(box.payloadOffset + 4, high, false);
      view.setUint32(box.payloadOffset + 8, low, false);
      view.setUint32(box.payloadOffset + 12, high, false);
      view.setUint32(box.payloadOffset + 16, low, false);
      patchedCount += 1;
    }
  });

  if (patchedCount === 0) {
    throw new Error('No se encontraron átomos mvhd/tkhd/mdhd para actualizar en este archivo.');
  }

  return { buffer: copy.buffer, patchedCount };
}

export function buildVideoExifToolCommand(params: {
  filename: string;
  dateTimeLocal: string;
  artist: string;
  description: string;
  includeGps: boolean;
  latitude: number;
  longitude: number;
}): string {
  const escapeArg = (val: string) => val.replace(/"/g, '\\"').trim();
  const parts: string[] = ['exiftool -overwrite_original'];

  if (params.dateTimeLocal) {
    const formatted = params.dateTimeLocal.replace('T', ' ').replace(/-/g, ':');
    const withSec = formatted.length === 16 ? `${formatted}:00` : formatted;
    parts.push(`-CreateDate="${withSec}" -ModifyDate="${withSec}" -MediaCreateDate="${withSec}"`);
  }
  if (params.artist.trim()) {
    parts.push(`-Author="${escapeArg(params.artist)}" -Artist="${escapeArg(params.artist)}"`);
  }
  if (params.description.trim()) {
    parts.push(`-Title="${escapeArg(params.description)}" -Description="${escapeArg(params.description)}"`);
  }
  if (params.includeGps && Number.isFinite(params.latitude) && Number.isFinite(params.longitude)) {
    const lat = params.latitude.toFixed(5);
    const lng = params.longitude.toFixed(5);
    parts.push(`-Keys:GPSCoordinates="${lat}, ${lng}"`);
  }

  parts.push(`"${escapeArg(params.filename)}"`);
  return parts.join(' ');
}

/** Creates a valid minimal MP4 (ftyp + moov/mvhd/trak/tkhd) purely in memory for demo testing. */
export function createSampleMp4Buffer(dateIso = '2026-01-15T10:30:00Z'): ArrayBuffer {
  const ftyp = new Uint8Array(20);
  const fv = new DataView(ftyp.buffer);
  fv.setUint32(0, 20, false);
  ftyp.set([0x66, 0x74, 0x79, 0x70], 4); // ftyp
  ftyp.set([0x69, 0x73, 0x6f, 0x6d], 8); // isom
  fv.setUint32(12, 0x200, false);
  ftyp.set([0x69, 0x73, 0x6f, 0x6d], 16);

  const mp4Sec = Math.floor(new Date(dateIso).getTime() / 1000) + MP4_EPOCH_OFFSET_SEC;

  // mvhd v0 = 108 bytes total (8 header + 100 payload)
  const mvhd = new Uint8Array(108);
  const mv = new DataView(mvhd.buffer);
  mv.setUint32(0, 108, false);
  mvhd.set([0x6d, 0x76, 0x68, 0x64], 4); // mvhd
  mv.setUint32(8, 0, false); // version 0 + flags
  mv.setUint32(12, mp4Sec, false); // creation_time
  mv.setUint32(16, mp4Sec, false); // modification_time
  mv.setUint32(20, 1000, false); // timescale
  mv.setUint32(24, 15000, false); // duration = 15s
  mv.setUint32(28, 0x00010000, false); // rate 1.0
  mv.setUint16(32, 0x0100, false); // volume 1.0
  mv.setUint32(104, 2, false); // next_track_ID

  // tkhd v0 = 92 bytes total (8 header + 84 payload)
  const tkhd = new Uint8Array(92);
  const tv = new DataView(tkhd.buffer);
  tv.setUint32(0, 92, false);
  tkhd.set([0x74, 0x6b, 0x68, 0x64], 4); // tkhd
  tv.setUint32(8, 0x00000003, false); // version 0 + enabled/in_movie flags
  tv.setUint32(12, mp4Sec, false);
  tv.setUint32(16, mp4Sec, false);
  tv.setUint32(20, 1, false); // track_ID
  tv.setUint32(28, 15000, false); // duration

  const trak = new Uint8Array(8 + tkhd.length);
  const trv = new DataView(trak.buffer);
  trv.setUint32(0, trak.length, false);
  trak.set([0x74, 0x72, 0x61, 0x6b], 4); // trak
  trak.set(tkhd, 8);

  const moov = new Uint8Array(8 + mvhd.length + trak.length);
  const mov = new DataView(moov.buffer);
  mov.setUint32(0, moov.length, false);
  moov.set([0x6d, 0x6f, 0x6f, 0x76], 4); // moov
  moov.set(mvhd, 8);
  moov.set(trak, 8 + mvhd.length);

  const out = new Uint8Array(ftyp.length + moov.length);
  out.set(ftyp, 0);
  out.set(moov, ftyp.length);
  return out.buffer;
}
