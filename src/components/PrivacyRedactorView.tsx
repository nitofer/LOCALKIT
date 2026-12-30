import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Download,
  ImagePlus,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { ManagedImage, RedactionBox } from '../types';
import { loadImageElement } from '../utils/imageEngine';
import { downloadBlob } from '../utils/storage';

interface PrivacyRedactorViewProps {
  images: ManagedImage[];
  selectedImageId: string | null;
  onSelectImage: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  onLoadSamples: () => void;
}

export function PrivacyRedactorView({
  images,
  selectedImageId,
  onSelectImage,
  onAddFiles,
  onLoadSamples,
}: PrivacyRedactorViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [drawMode, setDrawMode] = useState<'pixelate' | 'blackout'>('pixelate');
  const [pixelBlock, setPixelBlock] = useState(14);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const selected =
    images.find((i) => i.id === selectedImageId) ?? images[0] ?? null;

  useEffect(() => {
    setBoxes([]);
  }, [selected?.id]);

  const drawScene = () => {
    const canvas = canvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.drawImage(img, 0, 0, w, h);

    const applyBox = (box: Omit<RedactionBox, 'id'>) => {
      const rx = Math.round(box.x * w);
      const ry = Math.round(box.y * h);
      const rw = Math.max(1, Math.round(box.w * w));
      const rh = Math.max(1, Math.round(box.h * h));

      if (box.mode === 'blackout') {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(rx, ry, rw, rh);
        return;
      }

      // True irreversible pixelation using offscreen downscale/upscale
      const step = Math.max(4, pixelBlock);
      const smallW = Math.max(1, Math.round(rw / step));
      const smallH = Math.max(1, Math.round(rh / step));
      const off = document.createElement('canvas');
      off.width = smallW;
      off.height = smallH;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      offCtx.imageSmoothingEnabled = false;
      offCtx.drawImage(img, rx, ry, rw, rh, 0, 0, smallW, smallH);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, smallW, smallH, rx, ry, rw, rh);
      ctx.restore();
    };

    for (const box of boxes) {
      applyBox(box);
    }

    if (dragStart && dragCurrent) {
      const x = Math.min(dragStart.x, dragCurrent.x);
      const y = Math.min(dragStart.y, dragCurrent.y);
      const bw = Math.abs(dragCurrent.x - dragStart.x);
      const bh = Math.abs(dragCurrent.y - dragStart.y);
      ctx.save();
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = Math.max(2, Math.round(w / 320));
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(x * w, y * h, bw * w, bh * h);
      ctx.fillStyle = 'rgba(15, 118, 110, 0.16)';
      ctx.fillRect(x * w, y * h, bw * w, bh * h);
      ctx.restore();
    }
  };

  useEffect(() => {
    if (!selected) {
      loadedImgRef.current = null;
      return;
    }
    let cancelled = false;
    void loadImageElement(selected.originalUrl).then((el) => {
      if (cancelled) return;
      loadedImgRef.current = el;
      drawScene();
    });
    return () => {
      cancelled = true;
    };
  }, [selected?.originalUrl]);

  useEffect(() => {
    drawScene();
  }, [boxes, dragStart, dragCurrent, pixelBlock]);

  const toNormalized = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toNormalized(e);
    setDragStart(p);
    setDragCurrent(p);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart) return;
    setDragCurrent(toNormalized(e));
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) return;
    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const w = Math.abs(dragCurrent.x - dragStart.x);
    const h = Math.abs(dragCurrent.y - dragStart.y);
    if (w >= 0.015 && h >= 0.015) {
      setBoxes((prev) => [
        ...prev,
        { id: `redact-${Date.now()}`, x, y, w, h, mode: drawMode },
      ]);
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  const handleExportClean = () => {
    const canvas = canvasRef.current;
    if (!canvas || !selected) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const dot = selected.name.lastIndexOf('.');
      const stem = dot > 0 ? selected.name.slice(0, dot) : selected.name;
      downloadBlob(`${stem}-censurado-limpio.png`, blob);
    }, 'image/png');
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Inspector de privacidad y redactor
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Inspecciona metadatos EXIF/PNG reales incrustados en tus fotos y arrastra sobre la imagen para pixelar o tachar correos, direcciones, rostros o matrículas de forma permanente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) onAddFiles(files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap hover:bg-teal-800"
          >
            <Upload className="h-4 w-4" />
            Elegir imagen
          </button>
          {images.length === 0 && (
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ImagePlus className="h-4 w-4" />
              Cargar muestras
            </button>
          )}
        </div>
      </section>

      {!selected ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <ShieldCheck className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Sube una imagen para auditar sus metadatos
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Puedes probar al instante con las imágenes de ejemplo (incluyen metadatos PNG reales para ver cómo los detecta y elimina).
          </p>
          <button
            type="button"
            onClick={onLoadSamples}
            className="mt-6 rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Cargar imágenes de muestra
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">Metadatos detectados</h2>
                <p className="text-xs text-slate-600">{selected.metadata.summary}</p>
              </div>

              {images.length > 1 && (
                <div className="space-y-1">
                  <label htmlFor="privacy-file-select" className="block text-xs font-medium text-slate-700">
                    Archivo activo
                  </label>
                  <select
                    id="privacy-file-select"
                    value={selected.id}
                    onChange={(e) => onSelectImage(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {images.map((img) => (
                      <option key={img.id} value={img.id}>
                        {img.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selected.metadata.entries.length === 0 ? (
                <p className="rounded-md bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                  No se encontraron etiquetas EXIF, GPS ni bloques de texto sensibles.
                </p>
              ) : (
                <dl className="divide-y divide-slate-100 text-xs">
                  {selected.metadata.entries.map((entry) => (
                    <div key={entry.key} className="py-2 space-y-0.5">
                      <dt className="font-semibold text-slate-800">{entry.label}</dt>
                      <dd className="break-words font-mono text-slate-600">{entry.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Herramienta de censura</h2>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setDrawMode('pixelate')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    drawMode === 'pixelate'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pixelar
                </button>
                <button
                  type="button"
                  onClick={() => setDrawMode('blackout')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    drawMode === 'blackout'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Negro sólido
                </button>
              </div>

              {drawMode === 'pixelate' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="pixel-intensity" className="font-medium text-slate-700">
                      Intensidad de pixelado
                    </label>
                    <span className="font-mono text-slate-900 tabular-nums">{pixelBlock}px</span>
                  </div>
                  <input
                    id="pixel-intensity"
                    type="range"
                    min={6}
                    max={36}
                    step={2}
                    value={pixelBlock}
                    onChange={(e) => setPixelBlock(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBoxes((prev) => prev.slice(0, -1))}
                  disabled={boxes.length === 0}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Deshacer
                </button>
                <button
                  type="button"
                  onClick={() => setBoxes([])}
                  disabled={boxes.length === 0}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpiar
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportClean}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
              >
                <Download className="h-4 w-4" />
                Descargar PNG limpio
              </button>
              <p className="text-xs text-slate-500 tabular-nums">
                {boxes.length} {boxes.length === 1 ? 'zona censurada' : 'zonas censuradas'} · metadatos eliminados al exportar
              </p>
            </section>
          </div>

          <section className="self-start overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-8">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <span className="font-medium text-slate-900">
                Arrastra sobre la imagen para ocultar datos sensibles
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                {selected.width}×{selected.height}px
              </span>
            </div>
            <div className="flex items-center justify-center bg-slate-900 p-4">
              <canvas
                ref={canvasRef}
                data-testid="redactor-canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="max-h-[540px] w-auto max-w-full cursor-crosshair touch-none rounded bg-slate-800"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
