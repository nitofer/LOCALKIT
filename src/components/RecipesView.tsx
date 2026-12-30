import { useState, type FormEvent } from 'react';
import { ArrowRight, Download, Plus, Trash2, Upload } from 'lucide-react';
import type { OutputFormat, Recipe, RenameMode, ResizeMode } from '../types';
import { getFormatLabel } from '../utils/imageEngine';
import { parseImportedRecipesJson } from '../utils/recipes';
import { downloadTextFile } from '../utils/storage';

interface RecipesViewProps {
  recipes: Recipe[];
  imageCount: number;
  onApplyRecipe: (recipe: Recipe) => void;
  onAddRecipe: (recipe: Recipe) => void;
  onDeleteRecipe: (id: string) => void;
  onImportRecipes: (imported: Recipe[]) => void;
}

export function RecipesView({
  recipes,
  imageCount,
  onApplyRecipe,
  onAddRecipe,
  onDeleteRecipe,
  onImportRecipes,
}: RecipesViewProps) {
  const [name, setName] = useState('');
  const [useCase, setUseCase] = useState('');
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState(0.8);
  const [resizeMode, setResizeMode] = useState<ResizeMode>('max-1280');
  const [renameMode, setRenameMode] = useState<RenameMode>('prefix-index');
  const [prefix, setPrefix] = useState('lote');
  const [stripMetadata, setStripMetadata] = useState(true);
  const [formError, setFormError] = useState('');
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setFormError('Escribe un nombre para la receta (mínimo 3 caracteres).');
      return;
    }
    setFormError('');
    const resizeText =
      resizeMode === 'original'
        ? 'tamaño original'
        : resizeMode === 'max-1920'
        ? 'máx. 1920px'
        : resizeMode === 'max-1280'
        ? 'máx. 1280px'
        : 'máx. 800px';
    const pctText = format === 'image/png' ? 'sin pérdida' : `al ${Math.round(quality * 100)}%`;

    onAddRecipe({
      id: `custom-${Date.now()}`,
      name: name.trim(),
      tagline: `${getFormatLabel(format)} ${pctText} · ${resizeText}${stripMetadata ? ' · sin EXIF' : ''}`,
      useCase: useCase.trim() || 'Flujo guardado localmente para reutilizar con un clic.',
      isCustom: true,
      settings: {
        format,
        quality,
        resizeMode,
        customMaxWidth: 1600,
        stripMetadata,
        renameMode,
        renamePrefix: prefix.trim() || 'lote',
      },
    });
    setName('');
    setUseCase('');
  };

  const handleExportJson = () => {
    const customOnly = recipes.filter((r) => r.isCustom);
    const payload = customOnly.length > 0 ? customOnly : recipes;
    downloadTextFile(
      'localkit-recetas.json',
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleImportFile = async (file: File) => {
    setImportError('');
    setImportSuccess('');
    const text = await file.text();
    const { recipes: parsed, error } = parseImportedRecipesJson(text);
    if (error) {
      setImportError(error);
      return;
    }
    onImportRecipes(parsed);
    setImportSuccess(`Se importaron ${parsed.length} receta(s) correctamente.`);
  };

  return (
    <div className="space-y-10">
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Recetas en lote de 1 clic
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Encadena formato, compresión, redimensionamiento, limpieza EXIF y renombrado automático en un solo paso. Ideal para compartir recetas en JSON como aportes a un proyecto open source.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" />
            Importar JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </button>
        </div>
      </section>

      {importError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {importError}
        </p>
      )}
      {importSuccess && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {importSuccess}
        </p>
      )}

      <section className="grid gap-5 md:grid-cols-2">
        {recipes.map((recipe) => (
          <article
            key={recipe.id}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6"
          >
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                <span>{recipe.isCustom ? 'Personalizada' : 'Predefinida'}</span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{recipe.tagline}</span>
              </p>
              <h2 className="text-lg font-bold text-slate-900">{recipe.name}</h2>
              <p className="text-sm leading-relaxed text-slate-600">{recipe.useCase}</p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              {recipe.isCustom ? (
                <button
                  type="button"
                  onClick={() => onDeleteRecipe(recipe.id)}
                  aria-label={`Eliminar receta '${recipe.name}'`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </button>
              ) : (
                <span className="text-xs text-slate-500">
                  {imageCount > 0 ? `Aplicar a ${imageCount} archivo(s)` : 'Te lleva al conversor'}
                </span>
              )}

              <button
                type="button"
                onClick={() => onApplyRecipe(recipe)}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-teal-800"
              >
                Aplicar receta
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </article>
        ))}
      </section>

      <section aria-labelledby="new-recipe-heading" className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 id="new-recipe-heading" className="text-lg font-bold text-slate-900">
          Crear receta personalizada
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Se guarda en tu navegador y puedes exportarla a JSON cuando quieras.
        </p>

        <form onSubmit={handleCreate} className="mt-5 grid gap-4 md:grid-cols-12">
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="rec-name" className="block text-xs font-medium text-slate-700">
              Nombre
            </label>
            <input
              id="rec-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Catálogo tienda"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="md:col-span-5 space-y-1">
            <label htmlFor="rec-use" className="block text-xs font-medium text-slate-700">
              Descripción breve
            </label>
            <input
              id="rec-use"
              type="text"
              value={useCase}
              onChange={(e) => setUseCase(e.target.value)}
              placeholder="Para qué sirve este flujo"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="rec-format" className="block text-xs font-medium text-slate-700">
              Formato
            </label>
            <select
              id="rec-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as OutputFormat)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="image/webp">WebP</option>
              <option value="image/jpeg">JPEG</option>
              <option value="image/png">PNG</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="rec-resize" className="block text-xs font-medium text-slate-700">
              Ancho máximo
            </label>
            <select
              id="rec-resize"
              value={resizeMode}
              onChange={(e) => setResizeMode(e.target.value as ResizeMode)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="original">Original</option>
              <option value="max-1920">1920 px</option>
              <option value="max-1280">1280 px</option>
              <option value="max-800">800 px</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="rec-quality" className="block text-xs font-medium text-slate-700">
              Calidad ({Math.round(quality * 100)}%)
            </label>
            <input
              id="rec-quality"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              disabled={format === 'image/png'}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-teal-700 mt-2"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="rec-rename" className="block text-xs font-medium text-slate-700">
              Renombrado
            </label>
            <select
              id="rec-rename"
              value={renameMode}
              onChange={(e) => setRenameMode(e.target.value as RenameMode)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="prefix-index">Prefijo + 01</option>
              <option value="original">Original limpio</option>
              <option value="clean-privacy">Neutro (limpio-01)</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="rec-prefix" className="block text-xs font-medium text-slate-700">
              Prefijo
            </label>
            <input
              id="rec-prefix"
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 md:col-span-12 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={stripMetadata}
                onChange={(e) => setStripMetadata(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-teal-700"
              />
              Borrar metadatos EXIF y GPS automáticamente
            </label>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Guardar receta
            </button>
          </div>
          {formError && (
            <p className="md:col-span-12 text-xs text-red-700">{formError}</p>
          )}
        </form>
      </section>
    </div>
  );
}
