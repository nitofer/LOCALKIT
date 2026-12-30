import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  Download,
  Eraser,
  FileJson,
  Film,
  Image as ImageIcon,
  ImagePlus,
  MapPin,
  Upload,
} from 'lucide-react';
import type { ManagedImage, MetadataReport } from '../types';
import {
  extractEditableExifFields,
  parseImageMetadata,
  type ParsedExifFields,
} from '../utils/exifParser';
import {
  exifDateToInputValue,
  writeExifToJpeg,
  type EditablePhotoMetadata,
} from '../utils/exifWriter';
import {
  buildVideoExifToolCommand,
  createSampleMp4Buffer,
  inspectVideoMetadata,
  patchMp4Timestamps,
  type VideoMetadataReport,
} from '../utils/videoMetaEditor';
import { formatBytes, loadImageElement } from '../utils/imageEngine';
import { downloadBlob } from '../utils/storage';

interface MetadataEditorViewProps {
  studioImages: ManagedImage[];
}

interface PhotoMediaItem {
  id: string;
  kind: 'photo';
  name: string;
  size: number;
  mimeType: string;
  previewUrl: string;
  buffer: ArrayBuffer;
  metadata: MetadataReport;
  fromStudio?: boolean;
}

interface VideoMediaItem {
  id: string;
  kind: 'video';
  name: string;
  size: number;
  mimeType: string;
  buffer: ArrayBuffer;
  report: VideoMetadataReport;
}

type MediaItem = PhotoMediaItem | VideoMediaItem;

const CITY_PRESETS = [
  { label: 'Madrid', lat: 40.41678, lng: -3.70379, alt: 667 },
  { label: 'CDMX', lat: 19.43261, lng: -99.13321, alt: 2240 },
  { label: 'Buenos Aires', lat: -34.60372, lng: -58.38159, alt: 25 },
  { label: 'Bogotá', lat: 4.71099, lng: -74.07209, alt: 2640 },
  { label: 'Miami', lat: 25.76168, lng: -80.19179, alt: 2 },
  { label: 'Tokio', lat: 35.6762, lng: 139.65032, alt: 40 },
] as const;

function toDateTimeLocalString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatIsoForDisplay(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('es-ES', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatExifDisplay(exifDate: string): string {
  return exifDate || '—';
}

function stemName(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

async function createSampleJpegBytes(): Promise<{ buffer: ArrayBuffer; blob: Blob }> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo generar la foto de muestra.');
  }

  const sky = ctx.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.55, '#0f766e');
  sky.addColorStop(1, '#f59e0b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 800);

  // Warm sun disc
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(880, 310, 88, 0, Math.PI * 2);
  ctx.fill();

  // Layered hills
  ctx.fillStyle = '#134e4a';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  ctx.quadraticCurveTo(320, 420, 660, 540);
  ctx.quadraticCurveTo(960, 620, 1200, 480);
  ctx.lineTo(1200, 800);
  ctx.lineTo(0, 800);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, 640);
  ctx.quadraticCurveTo(420, 540, 840, 650);
  ctx.quadraticCurveTo(1060, 700, 1200, 600);
  ctx.lineTo(1200, 800);
  ctx.lineTo(0, 800);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('Muestra de viaje · LocalKit', 72, 110);
  ctx.fillStyle = 'rgba(226,232,240,0.9)';
  ctx.font = '24px monospace';
  ctx.fillText('JPEG con EXIF y GPS reales para probar en local', 72, 152);

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo codificar la muestra JPEG.'))),
      'image/jpeg',
      0.9
    );
  });

  const rawBuffer = await rawBlob.arrayBuffer();
  const withExif = writeExifToJpeg(rawBuffer, {
    dateTimeLocal: '2026-01-12T17:40',
    make: 'Apple',
    model: 'iPhone 15 Pro',
    artist: 'Camara Viaje',
    software: 'iOS 19.2',
    description: 'Atardecer de muestra',
    includeGps: true,
    latitude: 41.3874,
    longitude: 2.1686,
    altitude: 12,
  });

  return {
    buffer: withExif,
    blob: new Blob([withExif], { type: 'image/jpeg' }),
  };
}

async function convertPhotoBufferToJpeg(previewUrl: string): Promise<ArrayBuffer> {
  const img = await loadImageElement(previewUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear el lienzo de conversión.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Error al convertir a JPEG.'))),
      'image/jpeg',
      0.92
    );
  });
  return blob.arrayBuffer();
}

export function MetadataEditorView({ studioImages }: MetadataEditorViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localItems, setLocalItems] = useState<MediaItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable form state
  const [dateTimeLocal, setDateTimeLocal] = useState(() => toDateTimeLocalString(new Date()));
  const [includeGps, setIncludeGps] = useState(false);
  const [latInput, setLatInput] = useState('40.41678');
  const [lngInput, setLngInput] = useState('-3.70379');
  const [altInput, setAltInput] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [artist, setArtist] = useState('');
  const [software, setSoftware] = useState('');
  const [description, setDescription] = useState('');

  // After-apply verification snapshots keyed by item id
  const [afterPhotoReports, setAfterPhotoReports] = useState<Record<string, MetadataReport>>({});
  const [afterVideoReports, setAfterVideoReports] = useState<Record<string, VideoMetadataReport>>(
    {}
  );

  // Track object URLs created inside this component so we revoke them on unmount.
  const createdUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    return () => {
      for (const url of createdUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const allItems = useMemo<MediaItem[]>(() => {
    const mappedStudio: PhotoMediaItem[] = studioImages.map((img) => ({
      id: `studio-${img.id}`,
      kind: 'photo',
      name: img.name,
      size: img.originalSize,
      mimeType: img.originalType,
      previewUrl: img.originalUrl,
      buffer: img.fileBytes,
      metadata: img.metadata,
      fromStudio: true,
    }));
    return [...localItems, ...mappedStudio];
  }, [localItems, studioImages]);

  const selected = useMemo<MediaItem | null>(() => {
    if (allItems.length === 0) return null;
    return allItems.find((i) => i.id === selectedId) ?? allItems[0];
  }, [allItems, selectedId]);

  // Populate editor form whenever the selected item changes.
  useEffect(() => {
    setFeedback(null);
    setErrorMsg(null);
    setCopiedCmd(false);
    if (!selected) return;

    if (selected.kind === 'photo') {
      const fields: ParsedExifFields = extractEditableExifFields(selected.metadata);
      setDateTimeLocal(exifDateToInputValue(fields.dateTime) || toDateTimeLocalString(new Date()));
      setMake(fields.make);
      setModel(fields.model);
      setArtist(fields.artist);
      setSoftware(fields.software);
      setDescription(fields.description);
      if (fields.latitude !== null && fields.longitude !== null) {
        setIncludeGps(true);
        setLatInput(String(fields.latitude));
        setLngInput(String(fields.longitude));
        setAltInput(fields.altitude !== null ? String(fields.altitude) : '');
      } else {
        setIncludeGps(false);
        setAltInput('');
      }
    } else {
      const sourceIso = selected.report.creationTimeIso || selected.report.modificationTimeIso;
      if (sourceIso) {
        const d = new Date(sourceIso);
        if (!Number.isNaN(d.getTime())) {
          setDateTimeLocal(toDateTimeLocalString(d));
        }
      } else {
        setDateTimeLocal(toDateTimeLocalString(new Date()));
      }
      setMake('');
      setModel('');
      setArtist('');
      setSoftware('');
      setDescription('');
      setIncludeGps(false);
      setAltInput('');
    }
  }, [selected?.id]);

  const parsedLat = Number(latInput);
  const parsedLng = Number(lngInput);
  const parsedAlt = altInput.trim() === '' ? null : Number(altInput);
  const gpsValid =
    !includeGps ||
    (latInput.trim() !== '' &&
      lngInput.trim() !== '' &&
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180 &&
      (parsedAlt === null || Number.isFinite(parsedAlt)));

  const handleUploadFiles = async (files: File[]) => {
    setErrorMsg(null);
    setFeedback(null);
    const added: MediaItem[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      try {
        const buffer = await file.arrayBuffer();
        const isVideo =
          file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name);

        if (isVideo) {
          const report = inspectVideoMetadata(buffer);
          added.push({
            id: `vid-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'video',
            name: file.name,
            size: file.size,
            mimeType: file.type || 'video/mp4',
            buffer,
            report,
          });
        } else {
          const previewUrl = URL.createObjectURL(file);
          createdUrlsRef.current.push(previewUrl);
          const metadata = parseImageMetadata(buffer);
          added.push({
            id: `pho-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'photo',
            name: file.name,
            size: file.size,
            mimeType: file.type || 'image/jpeg',
            previewUrl,
            buffer,
            metadata,
          });
        }
      } catch {
        setErrorMsg('No se pudo leer uno de los archivos seleccionados.');
      }
    }

    if (added.length > 0) {
      setLocalItems((prev) => [...added, ...prev]);
      setSelectedId(added[0].id);
    }
  };

  const handleLoadSamples = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const samplePhoto = await createSampleJpegBytes();
      const photoUrl = URL.createObjectURL(samplePhoto.blob);
      createdUrlsRef.current.push(photoUrl);

      const sampleVideoBuffer = createSampleMp4Buffer('2026-01-15T10:30:00Z');
      const stamp = Date.now();

      const photoItem: PhotoMediaItem = {
        id: `sample-photo-${stamp}`,
        kind: 'photo',
        name: 'foto-muestra-viaje.jpg',
        size: samplePhoto.blob.size,
        mimeType: 'image/jpeg',
        previewUrl: photoUrl,
        buffer: samplePhoto.buffer,
        metadata: parseImageMetadata(samplePhoto.buffer),
      };

      const videoItem: VideoMediaItem = {
        id: `sample-video-${stamp}`,
        kind: 'video',
        name: 'clip-muestra-viaje.mp4',
        size: sampleVideoBuffer.byteLength,
        mimeType: 'video/mp4',
        buffer: sampleVideoBuffer,
        report: inspectVideoMetadata(sampleVideoBuffer),
      };

      setLocalItems((prev) => [photoItem, videoItem, ...prev]);
      setSelectedId(photoItem.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron crear las muestras.');
    }
  };

  const applyDateOffset = (monthsDelta: number, yearsDelta = 0) => {
    const d = new Date();
    if (yearsDelta !== 0) d.setFullYear(d.getFullYear() - yearsDelta);
    if (monthsDelta !== 0) d.setMonth(d.getMonth() - monthsDelta);
    setDateTimeLocal(toDateTimeLocalString(d));
  };

  const handleApplyPhotoMetadata = async (clearAll = false) => {
    if (!selected || selected.kind !== 'photo') return;
    setErrorMsg(null);
    setFeedback(null);

    if (!clearAll && !gpsValid) {
      setErrorMsg('Revisa las coordenadas GPS: latitud entre -90 y 90, longitud entre -180 y 180.');
      return;
    }

    try {
      const isJpeg = selected.metadata.formatDetected === 'JPEG';
      const sourceJpegBuffer = isJpeg
        ? selected.buffer
        : await convertPhotoBufferToJpeg(selected.previewUrl);

      const metaPayload: EditablePhotoMetadata = {
        dateTimeLocal,
        make,
        model,
        artist,
        software,
        description,
        includeGps,
        latitude: gpsValid ? parsedLat : 0,
        longitude: gpsValid ? parsedLng : 0,
        altitude: gpsValid ? parsedAlt : null,
      };

      const outputBuffer = writeExifToJpeg(sourceJpegBuffer, metaPayload, clearAll);
      const verifiedReport = parseImageMetadata(outputBuffer);
      setAfterPhotoReports((prev) => ({ ...prev, [selected.id]: verifiedReport }));

      const suffix = clearAll ? 'sin-metadatos' : 'editado';
      const outName = `${stemName(selected.name)}-${suffix}.jpg`;
      downloadBlob(outName, new Blob([outputBuffer], { type: 'image/jpeg' }));
      setFeedback(
        clearAll
          ? `Metadatos eliminados y descargado como ${outName}.`
          : `Metadatos escritos y descargado como ${outName}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron actualizar los metadatos.');
    }
  };

  const handleApplyVideoDate = () => {
    if (!selected || selected.kind !== 'video') return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const patched = patchMp4Timestamps(selected.buffer, dateTimeLocal);
      const verified = inspectVideoMetadata(patched.buffer);
      setAfterVideoReports((prev) => ({ ...prev, [selected.id]: verified }));

      const dot = selected.name.lastIndexOf('.');
      const ext = dot > 0 ? selected.name.slice(dot) : '.mp4';
      const outName = `${stemName(selected.name)}-fecha-editada${ext}`;
      downloadBlob(outName, new Blob([patched.buffer], { type: selected.mimeType || 'video/mp4' }));
      setFeedback(
        `Se actualizaron ${patched.patchedCount} cabecera(s) de fecha sin recodificar y se descargó ${outName}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar la fecha del video.');
    }
  };

  const videoExifToolCommand =
    selected && selected.kind === 'video'
      ? buildVideoExifToolCommand({
          filename: selected.name,
          dateTimeLocal,
          artist,
          description,
          includeGps: includeGps && gpsValid,
          latitude: parsedLat,
          longitude: parsedLng,
        })
      : '';

  const handleCopyCommand = async () => {
    if (!videoExifToolCommand) return;
    try {
      await navigator.clipboard.writeText(videoExifToolCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setErrorMsg('No se pudo copiar automáticamente; selecciona el comando manualmente.');
    }
  };

  const handleDownloadSidecar = () => {
    if (!selected) return;
    const payload = {
      file: selected.name,
      editedAt: new Date().toISOString(),
      dateTimeLocal,
      camera: { make: make.trim() || null, model: model.trim() || null },
      artist: artist.trim() || null,
      software: software.trim() || null,
      description: description.trim() || null,
      gps:
        includeGps && gpsValid
          ? { latitude: parsedLat, longitude: parsedLng, altitude: parsedAlt }
          : null,
    };
    downloadBlob(
      `${stemName(selected.name)}.metadata.json`,
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
  };

  const beforePhotoFields =
    selected?.kind === 'photo' ? extractEditableExifFields(selected.metadata) : null;
  const afterPhotoFields =
    selected?.kind === 'photo' && afterPhotoReports[selected.id]
      ? extractEditableExifFields(afterPhotoReports[selected.id])
      : null;

  const afterVideoReport =
    selected?.kind === 'video' ? afterVideoReports[selected.id] ?? null : null;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Editor de metadatos de fotos y videos
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Cambia la fecha o antigüedad, ubicación GPS, cámara, autor y descripción directamente en el archivo sin subirlo a ningún servidor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) void handleUploadFiles(files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap hover:bg-teal-800"
          >
            <Upload className="h-4 w-4" />
            Subir foto o video
          </button>
          <button
            type="button"
            onClick={() => void handleLoadSamples()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
          >
            <ImagePlus className="h-4 w-4" />
            Cargar foto y video de muestra
          </button>
        </div>
      </section>

      {!selected ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <CalendarClock className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Elige una foto o video para editar sus datos
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            Edita etiquetas EXIF/GPS reales en fotos JPEG (o convierte PNG/WebP automáticamente) y ajusta la fecha de creación en videos MP4/MOV sin recodificar.
          </p>
          <button
            type="button"
            onClick={() => void handleLoadSamples()}
            className="mt-6 rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Probar con foto y video de muestra
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* File selector bar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
            {allItems.map((item) => {
              const active = item.id === selected.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.kind === 'video' ? (
                    <Film className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="max-w-[180px] truncate">{item.name}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {formatBytes(item.size)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Editor Form */}
            <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
              {/* Fecha */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-teal-700" />
                  <h2 className="text-sm font-bold text-slate-900">Fecha y antigüedad</h2>
                </div>
                <label htmlFor="meta-datetime" className="sr-only">
                  Fecha y hora
                </label>
                <input
                  id="meta-datetime"
                  type="datetime-local"
                  value={dateTimeLocal}
                  onChange={(e) => setDateTimeLocal(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => applyDateOffset(0, 0)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDateOffset(1, 0)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Hace 1 mes
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDateOffset(0, 1)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Hace 1 año
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDateOffset(0, 5)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Hace 5 años
                  </button>
                </div>
              </div>

              {/* Ubicación / GPS */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-teal-700" />
                    <h2 className="text-sm font-bold text-slate-900">Ubicación y GPS</h2>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeGps}
                      onChange={(e) => setIncludeGps(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                    />
                    Incluir GPS
                  </label>
                </div>

                {includeGps && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-1.5">
                      {CITY_PRESETS.map((city) => (
                        <button
                          key={city.label}
                          type="button"
                          onClick={() => {
                            setLatInput(String(city.lat));
                            setLngInput(String(city.lng));
                            setAltInput(String(city.alt));
                          }}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800"
                        >
                          {city.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label htmlFor="meta-lat" className="block text-xs font-medium text-slate-600">
                          Latitud
                        </label>
                        <input
                          id="meta-lat"
                          type="number"
                          step="any"
                          value={latInput}
                          onChange={(e) => setLatInput(e.target.value)}
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="meta-lng" className="block text-xs font-medium text-slate-600">
                          Longitud
                        </label>
                        <input
                          id="meta-lng"
                          type="number"
                          step="any"
                          value={lngInput}
                          onChange={(e) => setLngInput(e.target.value)}
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="meta-alt" className="block text-xs font-medium text-slate-600">
                          Altitud (m)
                        </label>
                        <input
                          id="meta-alt"
                          type="number"
                          step="any"
                          placeholder="Opcional"
                          value={altInput}
                          onChange={(e) => setAltInput(e.target.value)}
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    {!gpsValid && (
                      <p className="text-xs font-medium text-rose-700">
                        Introduce una latitud entre -90 y 90 y longitud entre -180 y 180.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Cámara / Autor / Descripción */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-bold text-slate-900">Dispositivo y autoría</h2>
                  {selected.kind === 'video' && (
                    <p className="text-xs text-slate-500">
                      En videos, el autor, título y GPS se añaden al comando de <code className="font-mono">exiftool</code> y al JSON de respaldo.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="meta-make" className="block text-xs font-medium text-slate-600">
                      Fabricante / Marca
                    </label>
                    <input
                      id="meta-make"
                      type="text"
                      placeholder="Ej. Sony, Apple"
                      value={make}
                      onChange={(e) => setMake(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="meta-model" className="block text-xs font-medium text-slate-600">
                      Modelo / Dispositivo
                    </label>
                    <input
                      id="meta-model"
                      type="text"
                      placeholder="Ej. iPhone 15 Pro"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="meta-artist" className="block text-xs font-medium text-slate-600">
                      Autor
                    </label>
                    <input
                      id="meta-artist"
                      type="text"
                      placeholder="Tu nombre"
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="meta-software" className="block text-xs font-medium text-slate-600">
                      Software
                    </label>
                    <input
                      id="meta-software"
                      type="text"
                      placeholder="Ej. LocalKit"
                      value={software}
                      onChange={(e) => setSoftware(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="meta-desc" className="block text-xs font-medium text-slate-600">
                    Descripción / Título
                  </label>
                  <input
                    id="meta-desc"
                    type="text"
                    placeholder="Breve nota de la foto o clip"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                {selected.kind === 'photo' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleApplyPhotoMetadata(false)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
                    >
                      <Download className="h-4 w-4" />
                      Aplicar metadatos y descargar JPEG
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApplyPhotoMetadata(true)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      Borrar todos los metadatos
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleApplyVideoDate}
                      disabled={!selected.report.isMp4Family || selected.report.patchedBoxesFound === 0}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Download className="h-4 w-4" />
                      Aplicar fecha y descargar video
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyCommand()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {copiedCmd ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedCmd ? 'Copiado' : 'Copiar comando exiftool'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadSidecar}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FileJson className="h-3.5 w-3.5" />
                        Descargar sidecar JSON
                      </button>
                    </div>
                  </>
                )}

                {errorMsg && (
                  <p className="rounded-md bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                    {errorMsg}
                  </p>
                )}
                {feedback && (
                  <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    {feedback}
                  </p>
                )}
              </div>
            </section>

            {/* Preview & Live Verification Panel */}
            <div className="space-y-4 lg:col-span-7">
              {selected.kind === 'photo' ? (
                <>
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                      <span className="font-semibold text-slate-900">{selected.name}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {selected.metadata.formatDetected} · {formatBytes(selected.size)}
                      </span>
                    </div>
                    <div className="flex items-center justify-center bg-slate-900 p-3">
                      <img
                        src={selected.previewUrl}
                        alt={selected.name}
                        className="max-h-60 w-auto max-w-full rounded object-contain"
                      />
                    </div>
                    {selected.metadata.formatDetected !== 'JPEG' && (
                      <p className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
                        Este archivo es {selected.metadata.formatDetected}. Al aplicar cambios se convertirá a JPEG para guardar etiquetas EXIF y GPS compatibles con cualquier galería.
                      </p>
                    )}
                  </section>

                  <section className="rounded-lg border border-slate-200 bg-white p-5">
                    <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                      <h2 className="text-base font-bold text-slate-900">
                        Verificación binaria: antes y después
                      </h2>
                      <span className="text-xs text-slate-500">
                        {afterPhotoFields ? 'Actualizado al aplicar' : 'Pulsa aplicar para verificar'}
                      </span>
                    </div>

                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-semibold">Campo</th>
                            <th className="py-2 pr-4 font-semibold">Antes</th>
                            <th className="py-2 font-semibold">Después de aplicar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {[
                            {
                              label: 'Fecha',
                              before: formatExifDisplay(beforePhotoFields?.dateTime ?? ''),
                              after: afterPhotoFields
                                ? formatExifDisplay(afterPhotoFields.dateTime)
                                : '—',
                            },
                            {
                              label: 'GPS',
                              before:
                                beforePhotoFields &&
                                beforePhotoFields.latitude !== null &&
                                beforePhotoFields.longitude !== null
                                  ? `${beforePhotoFields.latitude}, ${beforePhotoFields.longitude}`
                                  : 'Sin GPS',
                              after: afterPhotoFields
                                ? afterPhotoFields.latitude !== null &&
                                  afterPhotoFields.longitude !== null
                                  ? `${afterPhotoFields.latitude}, ${afterPhotoFields.longitude}`
                                  : 'Sin GPS'
                                : '—',
                            },
                            {
                              label: 'Altitud',
                              before:
                                beforePhotoFields?.altitude !== null &&
                                beforePhotoFields?.altitude !== undefined
                                  ? `${beforePhotoFields.altitude} m`
                                  : '—',
                              after: afterPhotoFields
                                ? afterPhotoFields.altitude !== null
                                  ? `${afterPhotoFields.altitude} m`
                                  : '—'
                                : '—',
                            },
                            {
                              label: 'Fabricante',
                              before: beforePhotoFields?.make || '—',
                              after: afterPhotoFields ? afterPhotoFields.make || '—' : '—',
                            },
                            {
                              label: 'Modelo',
                              before: beforePhotoFields?.model || '—',
                              after: afterPhotoFields ? afterPhotoFields.model || '—' : '—',
                            },
                            {
                              label: 'Autor',
                              before: beforePhotoFields?.artist || '—',
                              after: afterPhotoFields ? afterPhotoFields.artist || '—' : '—',
                            },
                            {
                              label: 'Software',
                              before: beforePhotoFields?.software || '—',
                              after: afterPhotoFields ? afterPhotoFields.software || '—' : '—',
                            },
                            {
                              label: 'Descripción',
                              before: beforePhotoFields?.description || '—',
                              after: afterPhotoFields ? afterPhotoFields.description || '—' : '—',
                            },
                          ].map((row) => (
                            <tr key={row.label}>
                              <td className="py-2 pr-4 font-sans font-medium text-slate-700">
                                {row.label}
                              </td>
                              <td className="py-2 pr-4 text-slate-500">{row.before}</td>
                              <td
                                className={`py-2 ${
                                  afterPhotoFields ? 'font-medium text-teal-800' : 'text-slate-300'
                                }`}
                              >
                                {row.after}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <Film className="h-5 w-5 text-teal-700" />
                        <div>
                          <h2 className="text-base font-bold text-slate-900">{selected.name}</h2>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            Contenedor {selected.report.brand} · {formatBytes(selected.size)}
                            {selected.report.durationSeconds !== null
                              ? ` · ${selected.report.durationSeconds} s`
                              : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600">
                      {selected.report.containerNote}
                    </p>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-semibold">Cabecera del video</th>
                            <th className="py-2 pr-4 font-semibold">Antes</th>
                            <th className="py-2 font-semibold">Después de aplicar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          <tr>
                            <td className="py-2 pr-4 font-sans font-medium text-slate-700">
                              Fecha de creación
                            </td>
                            <td className="py-2 pr-4 text-slate-500">
                              {formatIsoForDisplay(selected.report.creationTimeIso)}
                            </td>
                            <td
                              className={`py-2 ${
                                afterVideoReport ? 'font-medium text-teal-800' : 'text-slate-300'
                              }`}
                            >
                              {afterVideoReport
                                ? formatIsoForDisplay(afterVideoReport.creationTimeIso)
                                : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-4 font-sans font-medium text-slate-700">
                              Fecha modificación
                            </td>
                            <td className="py-2 pr-4 text-slate-500">
                              {formatIsoForDisplay(selected.report.modificationTimeIso)}
                            </td>
                            <td
                              className={`py-2 ${
                                afterVideoReport ? 'font-medium text-teal-800' : 'text-slate-300'
                              }`}
                            >
                              {afterVideoReport
                                ? formatIsoForDisplay(afterVideoReport.modificationTimeIso)
                                : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-4 font-sans font-medium text-slate-700">
                              Bloques de fecha
                            </td>
                            <td className="py-2 pr-4 text-slate-500">
                              {selected.report.patchedBoxesFound} (mvhd/tkhd/mdhd)
                            </td>
                            <td
                              className={`py-2 ${
                                afterVideoReport ? 'font-medium text-teal-800' : 'text-slate-300'
                              }`}
                            >
                              {afterVideoReport
                                ? `${afterVideoReport.patchedBoxesFound} actualizados`
                                : '—'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        GPS, autor y título en video (comando local opcional)
                      </h2>
                      <button
                        type="button"
                        onClick={() => void handleCopyCommand()}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {copiedCmd ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedCmd ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Las fechas se editan en el sitio sin mover bytes para no romper la reproducción. Para insertar nuevas etiquetas de ubicación GPS, autor o título en un MP4/MOV o WebM, ejecuta este comando con <code className="font-mono">exiftool</code> en tu ordenador:
                    </p>
                    <pre className="whitespace-pre-wrap break-words rounded-md bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
                      {videoExifToolCommand}
                    </pre>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
