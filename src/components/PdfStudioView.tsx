import { useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FilePlus2,
  FileText,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ManagedPdfItem } from '../types';
import { formatBytes } from '../utils/imageEngine';
import { assemblePdfFromItems, generateSamplePdf, inspectPdfItem } from '../utils/pdfEngine';
import { downloadBlob } from '../utils/storage';

interface PdfStudioViewProps {
  items: ManagedPdfItem[];
  onSetItems: (next: ManagedPdfItem[]) => void;
}

export function PdfStudioView({ items, onSetItems }: PdfStudioViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [imagePageSize, setImagePageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [outputName, setOutputName] = useState('documento-local.pdf');
  const [isDragging, setIsDragging] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    name: string;
    pageCount: number;
    size: number;
    metadataCleaned: boolean;
  } | null>(null);

  const addFiles = async (files: File[]) => {
    setErrorMsg(null);
    const added: ManagedPdfItem[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const id = `pdf-item-${Date.now()}-${i}`;
      try {
        const buffer = await file.arrayBuffer();
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          added.push(await inspectPdfItem(file.name, buffer, id));
        } else if (file.type.startsWith('image/')) {
          added.push({
            id,
            name: file.name,
            kind: 'image',
            size: file.size,
            pageCount: 1,
            rotation: 0,
            pageRangeInput: '',
            fileBytes: buffer,
            mimeType: file.type,
            titleMeta: '',
            authorMeta: '',
            creatorMeta: '',
            hasMetadata: false,
          });
        }
      } catch {
        setErrorMsg(`No se pudo leer "${file.name}". Comprueba que no esté dañado ni protegido con contraseña.`);
      }
    }

    if (added.length > 0) {
      onSetItems([...items, ...added]);
    }
  };

  const handleLoadSamples = async () => {
    setErrorMsg(null);
    try {
      const buf1 = await generateSamplePdf(
        'Contrato Demo 2026',
        'Archivo A',
        2,
        'Usuario Interno'
      );
      const buf2 = await generateSamplePdf(
        'Anexo Tecnico',
        'Archivo B',
        2,
        'Departamento Legal'
      );
      const item1 = await inspectPdfItem('contrato-demo.pdf', buf1, `sample-pdf-${Date.now()}-1`);
      const item2 = await inspectPdfItem('anexo-tecnico.pdf', buf2, `sample-pdf-${Date.now()}-2`);
      onSetItems([...items, item1, item2]);
    } catch {
      setErrorMsg('No se pudieron generar los PDFs de ejemplo.');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) void addFiles(files);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onSetItems(copy);
  };

  const rotateItem = (id: string) => {
    onSetItems(
      items.map((item) =>
        item.id === id ? { ...item, rotation: (item.rotation + 90) % 360 } : item
      )
    );
  };

  const updateRange = (id: string, pageRangeInput: string) => {
    onSetItems(
      items.map((item) => (item.id === id ? { ...item, pageRangeInput } : item))
    );
  };

  const removeItem = (id: string) => {
    onSetItems(items.filter((item) => item.id !== id));
  };

  const handleBuildPdf = async () => {
    if (items.length === 0) return;
    setErrorMsg(null);
    setIsBuilding(true);
    try {
      const result = await assemblePdfFromItems(items, {
        stripMetadata,
        imagePageSize,
      });
      const safeName = outputName.trim().endsWith('.pdf')
        ? outputName.trim()
        : `${outputName.trim() || 'documento-local'}.pdf`;
      downloadBlob(safeName, result.blob);
      setLastResult({
        name: safeName,
        pageCount: result.pageCount,
        size: result.size,
        metadataCleaned: stripMetadata,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al ensamblar el PDF.');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Estudio PDF privado
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Une PDFs, extrae páginas específicas, rota documentos, convierte imágenes a PDF y borra autor/metadatos ocultos directamente en tu navegador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) void addFiles(files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap hover:bg-teal-800"
          >
            <Upload className="h-4 w-4" />
            Añadir PDFs o imágenes
          </button>
          <button
            type="button"
            onClick={handleLoadSamples}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
          >
            <FilePlus2 className="h-4 w-4" />
            Crear PDF de ejemplo
          </button>
        </div>
      </section>

      {errorMsg && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </p>
      )}

      {lastResult && (
        <div
          data-testid="pdf-build-result"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <p className="inline-flex items-center gap-2 font-medium">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Generado <strong>{lastResult.name}</strong> · {lastResult.pageCount} páginas ·{' '}
              {formatBytes(lastResult.size)}
              {lastResult.metadataCleaned ? ' · metadatos borrados' : ''}
            </span>
          </p>
        </div>
      )}

      {items.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-20 text-center transition-colors ${
            isDragging ? 'border-teal-700 bg-teal-50/50' : 'border-slate-300 bg-white'
          }`}
        >
          <FileText className="h-9 w-9 text-slate-400" />
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Arrastra PDFs o imágenes para combinar
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-600">
            Todo se procesa con <code className="font-mono text-xs text-slate-900">pdf-lib</code> localmente. Ningún documento sale de tu computadora.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Seleccionar archivos
            </button>
            <button
              type="button"
              onClick={handleLoadSamples}
              className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cargar 2 PDFs de muestra
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {items.map((item, idx) => (
                <div key={item.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {idx + 1}. {item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        <span>{item.kind === 'pdf' ? 'PDF' : 'Imagen'}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{item.pageCount} pág.</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{formatBytes(item.size)}</span>
                        {item.rotation > 0 && (
                          <>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span>{item.rotation}°</span>
                          </>
                        )}
                        {item.hasMetadata && (
                          <>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span className="text-amber-700">Metadatos: {item.authorMeta || item.creatorMeta}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Subir ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === items.length - 1}
                        aria-label={`Bajar ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => rotateItem(item.id)}
                        aria-label={`Rotar 90 grados ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <RotateCw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Eliminar ${item.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {item.kind === 'pdf' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor={`range-${item.id}`}
                        className="text-xs text-slate-600"
                      >
                        Extraer páginas (opcional):
                      </label>
                      <input
                        id={`range-${item.id}`}
                        type="text"
                        value={item.pageRangeInput}
                        onChange={(e) => updateRange(item.id, e.target.value)}
                        placeholder={`Ej. 1-${item.pageCount} o 1, 2`}
                        className="w-44 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-900"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Exportar PDF final</h2>

              <div className="space-y-1">
                <label htmlFor="pdf-output-name" className="block text-xs font-medium text-slate-700">
                  Nombre del archivo
                </label>
                <input
                  id="pdf-output-name"
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="img-page-size" className="block text-xs font-medium text-slate-700">
                  Tamaño de página para imágenes
                </label>
                <select
                  id="img-page-size"
                  value={imagePageSize}
                  onChange={(e) => setImagePageSize(e.target.value as 'a4' | 'letter' | 'fit')}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="a4">A4 (estándar)</option>
                  <option value="letter">Carta (US Letter)</option>
                  <option value="fit">Ajustar a la imagen</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border-t border-slate-100 pt-3">
                <input
                  type="checkbox"
                  checked={stripMetadata}
                  onChange={(e) => setStripMetadata(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-teal-700"
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Limpiar metadatos del PDF
                  </p>
                  <p className="text-xs text-slate-500">
                    Borra título, autor, software creador y palabras clave ocultas.
                  </p>
                </div>
              </label>

              <button
                type="button"
                onClick={handleBuildPdf}
                disabled={isBuilding}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:bg-slate-400"
              >
                <Download className="h-4 w-4" />
                {isBuilding ? 'Generando PDF…' : 'Generar y descargar PDF'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
