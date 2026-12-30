import { useRef, useState, type DragEvent } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  ImagePlus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ConversionSettings,
  ManagedImage,
  OutputFormat,
  Recipe,
  RenameMode,
  ResizeMode,
} from '../types';
import {
  computeSavingsPercent,
  formatBytes,
  getFormatLabel,
  recommendRecipeForImage,
} from '../utils/imageEngine';

interface ImageStudioViewProps {
  images: ManagedImage[];
  selectedImageId: string | null;
  settings: ConversionSettings;
  recipes: Recipe[];
  onSelectImage: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  onLoadSamples: () => void;
  onRemoveImage: (id: string) => void;
  onClearAll: () => void;
  onUpdateSettings: (next: ConversionSettings) => void;
  onApplyRecipe: (recipe: Recipe) => void;
  onDownloadOne: (img: ManagedImage) => void;
  onDownloadZip: () => void;
  isZipping: boolean;
}

const FORMAT_OPTIONS: Array<{ id: OutputFormat; label: string }> = [
  { id: 'image/webp', label: 'WebP' },
  { id: 'image/jpeg', label: 'JPEG' },
  { id: 'image/png', label: 'PNG' },
];

const RESIZE_OPTIONS: Array<{ id: ResizeMode; label: string }> = [
  { id: 'original', label: 'Orig.' },
  { id: 'max-1920', label: '1920' },
  { id: 'max-1280', label: '1280' },
  { id: 'custom', label: 'Otro' },
];

export function ImageStudioView({
  images,
  selectedImageId,
  settings,
  recipes,
  onSelectImage,
  onAddFiles,
  onLoadSamples,
  onRemoveImage,
  onClearAll,
  onUpdateSettings,
  onApplyRecipe,
  onDownloadOne,
  onDownloadZip,
  isZipping,
}: ImageStudioViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [splitPercent, setSplitPercent] = useState(50);

  const selected =
    images.find((img) => img.id === selectedImageId) ?? images[0] ?? null;

  const totalOriginal = images.reduce((acc, i) => acc + i.originalSize, 0);
  const totalOutput = images.reduce((acc, i) => acc + (i.outputSize ?? i.originalSize), 0);
  const totalSavingsPct = computeSavingsPercent(totalOriginal, totalOutput);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length > 0) onAddFiles(files);
  };

  const smartRec = selected
    ? recommendRecipeForImage({
        sizeBytes: selected.originalSize,
        width: selected.width,
        height: selected.height,
        mimeType: selected.originalType,
        hasExif: selected.metadata.hasExif || selected.metadata.hasTextChunks,
        hasGps: selected.metadata.hasGps,
      })
    : null;

  const recommendedRecipe = smartRec
    ? recipes.find((r) => r.id === smartRec.suggestedRecipeId) ?? recipes[0]
    : null;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Conversor visual en tu navegador
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Convierte, redimensiona, comprime y elimina metadatos ocultos de imágenes en lote sin subir un solo byte a servidores externos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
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
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <Upload className="h-4 w-4" />
            Elegir imágenes
          </button>
          <button
            type="button"
            onClick={onLoadSamples}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <ImagePlus className="h-4 w-4" />
            Cargar muestras
          </button>
        </div>
      </section>

      {images.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-20 text-center transition-colors ${
            isDragging
              ? 'border-teal-700 bg-teal-50/50'
              : 'border-slate-300 bg-white'
          }`}
        >
          <Upload className="h-9 w-9 text-slate-400" />
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Arrastra tus imágenes aquí
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-600">
            Soporta PNG, JPEG, WebP, GIF y BMP en lote. El procesamiento ocurre 100% en tu equipo y nunca se envía a la nube.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Seleccionar archivos
            </button>
            <button
              type="button"
              onClick={onLoadSamples}
              className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Probar con 3 imágenes de muestra
            </button>
          </div>
          <p className="mt-8 text-xs text-slate-500">
            <span>Sin cuentas</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>Sin límites de tamaño</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>Sin API keys</span>
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-4">
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Ajustes de salida</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {images.length} {images.length === 1 ? 'archivo' : 'archivos'}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Formato destino</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                  {FORMAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, format: opt.id })}
                      className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                        settings.format === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="quality-slider" className="font-medium text-slate-700">
                    Calidad de compresión
                  </label>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {settings.format === 'image/png'
                      ? 'Sin pérdida'
                      : `${Math.round(settings.quality * 100)}%`}
                  </span>
                </div>
                <input
                  id="quality-slider"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  disabled={settings.format === 'image/png'}
                  value={settings.quality}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, quality: Number(e.target.value) })
                  }
                  className="w-full accent-teal-700 disabled:opacity-40"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Ancho máximo (px)</p>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
                  {RESIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, resizeMode: opt.id })}
                      className={`rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        settings.resizeMode === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {settings.resizeMode === 'custom' && (
                  <div className="flex items-center gap-2 pt-1">
                    <label htmlFor="custom-width" className="text-xs text-slate-600">
                      Máximo (px)
                    </label>
                    <input
                      id="custom-width"
                      type="number"
                      min={64}
                      max={8000}
                      value={settings.customMaxWidth}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          customMaxWidth: Number(e.target.value) || 1280,
                        })
                      }
                      className="w-24 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="rename-mode" className="block text-xs font-medium text-slate-700">
                  Renombrado en lote
                </label>
                <select
                  id="rename-mode"
                  value={settings.renameMode}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, renameMode: e.target.value as RenameMode })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="original">Conservar nombre limpio</option>
                  <option value="prefix-index">Prefijo + numeración (ej. web-01)</option>
                  <option value="clean-privacy">Nombre neutro (limpio-01)</option>
                </select>
                {settings.renameMode === 'prefix-index' && (
                  <input
                    type="text"
                    aria-label="Prefijo para renombrado en lote"
                    value={settings.renamePrefix}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, renamePrefix: e.target.value })
                    }
                    placeholder="ej. producto"
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                  />
                )}
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border-t border-slate-100 pt-4">
                <input
                  type="checkbox"
                  checked={settings.stripMetadata}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, stripMetadata: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-teal-700"
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Eliminar metadatos EXIF y GPS
                  </p>
                  <p className="text-xs text-slate-500">
                    Reconstruye la imagen limpia sin cámara, fecha ni ubicación.
                  </p>
                </div>
              </label>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-medium text-slate-500">Resumen del lote</p>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  Vaciar lista
                </button>
              </div>
              <div className="flex items-baseline justify-between font-mono text-sm tabular-nums">
                <span className="text-slate-600">{formatBytes(totalOriginal)}</span>
                <span className="text-slate-400">→</span>
                <span className="font-semibold text-slate-900">{formatBytes(totalOutput)}</span>
              </div>
              <p
                className={`text-xs font-semibold tabular-nums ${
                  totalSavingsPct > 0 ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                {totalSavingsPct > 0
                  ? `Ahorro total: ${totalSavingsPct}% (${formatBytes(totalOriginal - totalOutput)})`
                  : totalSavingsPct < 0
                  ? `Aumento de peso: ${Math.abs(totalSavingsPct)}% (prueba WebP o menor calidad)`
                  : 'Mismo peso total'}
              </p>

              <button
                type="button"
                onClick={onDownloadZip}
                disabled={isZipping}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:bg-slate-400"
              >
                <Archive className="h-4 w-4" />
                {isZipping ? 'Preparando ZIP…' : `Descargar todo (${images.length}) en ZIP`}
              </button>
            </section>
          </div>

          <div className="space-y-5 lg:col-span-8">
            {smartRec && recommendedRecipe && (
              <section className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-teal-800">
                    Sugerencia local · {smartRec.title}
                  </p>
                  <p className="text-xs text-slate-600">{smartRec.reason}</p>
                </div>
                {settings.format === recommendedRecipe.settings.format &&
                settings.quality === recommendedRecipe.settings.quality &&
                settings.resizeMode === recommendedRecipe.settings.resizeMode &&
                settings.stripMetadata === recommendedRecipe.settings.stripMetadata ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Receta activa
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onApplyRecipe(recommendedRecipe)}
                    className="rounded-md border border-teal-700 px-3.5 py-2 text-xs font-medium text-teal-800 whitespace-nowrap hover:bg-teal-50 shrink-0"
                  >
                    Aplicar «{recommendedRecipe.name}»
                  </button>
                )}
              </section>
            )}

            {selected && (
              <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold text-slate-900">
                      {selected.outputName}
                    </h2>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      <span>{selected.width}×{selected.height}</span>
                      <span aria-hidden="true" className="mx-1.5">→</span>
                      <span>
                        {selected.outputWidth ?? selected.width}×{selected.outputHeight ?? selected.height}
                      </span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{getFormatLabel(settings.format)}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDownloadOne(selected)}
                    disabled={!selected.outputBlob}
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-teal-800 disabled:bg-slate-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar imagen
                  </button>
                </div>

                <div className="relative h-[340px] w-full overflow-hidden bg-slate-900 select-none">
                  <img
                    src={selected.outputUrl ?? selected.originalUrl}
                    alt={`Vista optimizada de ${selected.name}`}
                    className="h-full w-full object-contain"
                  />
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  >
                    <img
                      src={selected.originalUrl}
                      alt={`Vista original de ${selected.name}`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90"
                    style={{ left: `${splitPercent}%` }}
                  />
                  <div className="pointer-events-none absolute left-3 top-3 rounded bg-slate-950/75 px-2.5 py-1 font-mono text-xs text-white tabular-nums">
                    Original · {formatBytes(selected.originalSize)}
                  </div>
                  <div className="pointer-events-none absolute right-3 top-3 rounded bg-teal-900/85 px-2.5 py-1 font-mono text-xs text-white tabular-nums">
                    Salida · {formatBytes(selected.outputSize ?? selected.originalSize)}
                  </div>
                </div>

                <div className="flex items-center gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
                  <label htmlFor="compare-split" className="text-xs font-medium text-slate-700 whitespace-nowrap">
                    Comparar antes / después
                  </label>
                  <input
                    id="compare-split"
                    type="range"
                    min={0}
                    max={100}
                    value={splitPercent}
                    onChange={(e) => setSplitPercent(Number(e.target.value))}
                    className="flex-1 accent-teal-700"
                  />
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
                    {settings.stripMetadata ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Metadatos limpios
                      </>
                    ) : (
                      'Metadatos sin filtrar'
                    )}
                  </span>
                </div>
              </section>
            )}

            <section
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`divide-y divide-slate-200 rounded-lg border bg-white ${
                isDragging ? 'border-teal-700' : 'border-slate-200'
              }`}
            >
              {images.map((img) => {
                const isSelected = selected?.id === img.id;
                const savings =
                  img.outputSize !== null
                    ? computeSavingsPercent(img.originalSize, img.outputSize)
                    : 0;
                return (
                  <div
                    key={img.id}
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                      isSelected ? 'bg-teal-50/40' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectImage(img.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <img
                        src={img.originalUrl}
                        alt=""
                        className="h-11 w-11 rounded object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {img.outputName}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          <span>{formatBytes(img.originalSize)}</span>
                          <span aria-hidden="true" className="mx-1.5">→</span>
                          <span className="text-slate-900 font-medium">
                            {img.outputSize !== null ? formatBytes(img.outputSize) : 'Procesando…'}
                          </span>
                          {img.metadata.entries.length > 0 && (
                            <>
                              <span aria-hidden="true" className="mx-1.5">·</span>
                              <span className="text-amber-700">EXIF detectado</span>
                            </>
                          )}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {img.outputSize !== null && (
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                            savings > 0 ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {savings > 0 && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {savings > 0 ? `-${savings}%` : `${savings}%`}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onDownloadOne(img)}
                        disabled={!img.outputBlob}
                        aria-label={`Descargar ${img.outputName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveImage(img.id)}
                        aria-label={`Quitar ${img.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
