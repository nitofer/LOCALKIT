import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { Menu, X } from 'lucide-react';
import type {
  ConversionSettings,
  ManagedImage,
  ManagedPdfItem,
  Recipe,
  StudioTab,
} from './types';
import { loadImageElement, processImageWithCanvas } from './utils/imageEngine';
import { parseImageMetadata } from './utils/exifParser';
import {
  DEFAULT_RECIPES,
  loadCustomRecipes,
  saveCustomRecipes,
} from './utils/recipes';
import { createSampleImages } from './utils/sampleAssets';
import { downloadBlob } from './utils/storage';
import { ImageStudioView } from './components/ImageStudioView';
import { PdfStudioView } from './components/PdfStudioView';
import { RecipesView } from './components/RecipesView';
import { PrivacyRedactorView } from './components/PrivacyRedactorView';
import { MetadataEditorView } from './components/MetadataEditorView';

const NAV_TABS: Array<{ id: StudioTab; label: string }> = [
  { id: 'imagenes', label: 'Imágenes' },
  { id: 'metadatos', label: 'Metadatos' },
  { id: 'pdf', label: 'Estudio PDF' },
  { id: 'recetas', label: 'Recetas' },
  { id: 'privacidad', label: 'Privacidad' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('imagenes');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [images, setImages] = useState<ManagedImage[]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [settings, setSettings] = useState<ConversionSettings>(DEFAULT_RECIPES[0].settings);
  const [isZipping, setIsZipping] = useState(false);

  const [pdfItems, setPdfItems] = useState<ManagedPdfItem[]>([]);
  const [customRecipes, setCustomRecipes] = useState<Recipe[]>(() => loadCustomRecipes());

  const allRecipes = [...DEFAULT_RECIPES, ...customRecipes];

  useEffect(() => {
    saveCustomRecipes(customRecipes);
  }, [customRecipes]);

  // Reprocess images whenever settings change or new images arrive.
  useEffect(() => {
    if (images.length === 0) return;
    let cancelled = false;

    const runBatch = async () => {
      const updated = await Promise.all(
        images.map(async (img, idx) => {
          try {
            const el = await loadImageElement(img.originalUrl);
            const result = await processImageWithCanvas(el, settings, img.name, idx);
            const nextUrl = URL.createObjectURL(result.blob);
            return {
              ...img,
              outputUrl: nextUrl,
              outputBlob: result.blob,
              outputSize: result.blob.size,
              outputWidth: result.width,
              outputHeight: result.height,
              outputName: result.outputName,
              isProcessing: false,
              error: null,
            };
          } catch (err) {
            return {
              ...img,
              isProcessing: false,
              error: err instanceof Error ? err.message : 'Error al procesar',
            };
          }
        })
      );

      if (cancelled) {
        for (const item of updated) {
          if (item.outputUrl && !images.some((old) => old.outputUrl === item.outputUrl)) {
            URL.revokeObjectURL(item.outputUrl);
          }
        }
        return;
      }

      setImages(updated);
    };

    void runBatch();

    return () => {
      cancelled = true;
    };
  }, [settings, images.length]);

  const handleAddImageFiles = async (files: File[]) => {
    const added: ManagedImage[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      try {
        const buffer = await file.arrayBuffer();
        const url = URL.createObjectURL(file);
        const imgEl = await loadImageElement(url);
        const metadata = parseImageMetadata(buffer);
        added.push({
          id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          originalSize: file.size,
          originalType: file.type || 'image/png',
          width: imgEl.naturalWidth,
          height: imgEl.naturalHeight,
          originalUrl: url,
          fileBytes: buffer,
          metadata,
          outputUrl: null,
          outputBlob: null,
          outputSize: null,
          outputWidth: null,
          outputHeight: null,
          outputName: file.name,
          isProcessing: true,
          error: null,
        });
      } catch {
        // Skip unreadable files cleanly.
      }
    }

    if (added.length > 0) {
      setImages((prev) => [...prev, ...added]);
      setSelectedImageId((prev) => prev ?? added[0].id);
    }
  };

  const handleLoadSamples = async () => {
    const samples = await createSampleImages();
    setImages((prev) => [...prev, ...samples]);
    setSelectedImageId((prev) => prev ?? samples[0].id);
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.outputUrl) URL.revokeObjectURL(target.outputUrl);
      }
      const next = prev.filter((i) => i.id !== id);
      if (selectedImageId === id) {
        setSelectedImageId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearAllImages = () => {
    for (const img of images) {
      URL.revokeObjectURL(img.originalUrl);
      if (img.outputUrl) URL.revokeObjectURL(img.outputUrl);
    }
    setImages([]);
    setSelectedImageId(null);
  };

  const handleApplyRecipe = (recipe: Recipe) => {
    setSettings({ ...recipe.settings });
    setActiveTab('imagenes');
  };

  const handleDownloadOne = (img: ManagedImage) => {
    if (!img.outputBlob) return;
    downloadBlob(img.outputName, img.outputBlob);
  };

  const handleDownloadZip = async () => {
    if (images.length === 0) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      for (const img of images) {
        if (img.outputBlob) {
          zip.file(img.outputName, img.outputBlob);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob('localkit-imagenes.zip', blob);
    } finally {
      setIsZipping(false);
    }
  };

  const handleHeaderAction = () => {
    if (activeTab === 'imagenes' && images.length > 0) {
      void handleDownloadZip();
    } else if (activeTab !== 'imagenes') {
      setActiveTab('imagenes');
    } else {
      void handleLoadSamples();
    }
  };

  const headerActionLabel =
    activeTab === 'imagenes'
      ? images.length > 0
        ? `Descargar ZIP (${images.length})`
        : 'Probar muestras'
      : 'Ir al conversor';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#imagenes"
            aria-label="LocalKit — Inicio"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('imagenes');
            }}
            className="inline-flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <img
              src="/assets/aistudio/image_c9d6f898.png"
              alt="LocalKit"
              className="h-9 w-auto object-contain sm:h-11"
            />
          </a>

          <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-6">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 ${
                    active
                      ? 'border-teal-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleHeaderAction}
              className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {headerActionLabel}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Navegación móvil"
            className="border-t border-slate-200 bg-white px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`rounded-md px-3 py-2.5 text-left text-sm font-medium ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'imagenes' && (
          <ImageStudioView
            images={images}
            selectedImageId={selectedImageId}
            settings={settings}
            recipes={allRecipes}
            onSelectImage={setSelectedImageId}
            onAddFiles={(files) => void handleAddImageFiles(files)}
            onLoadSamples={() => void handleLoadSamples()}
            onRemoveImage={handleRemoveImage}
            onClearAll={handleClearAllImages}
            onUpdateSettings={setSettings}
            onApplyRecipe={handleApplyRecipe}
            onDownloadOne={handleDownloadOne}
            onDownloadZip={() => void handleDownloadZip()}
            isZipping={isZipping}
          />
        )}

        {activeTab === 'pdf' && (
          <PdfStudioView items={pdfItems} onSetItems={setPdfItems} />
        )}

        {activeTab === 'recetas' && (
          <RecipesView
            recipes={allRecipes}
            imageCount={images.length}
            onApplyRecipe={handleApplyRecipe}
            onAddRecipe={(recipe) => setCustomRecipes((prev) => [recipe, ...prev])}
            onDeleteRecipe={(id) =>
              setCustomRecipes((prev) => prev.filter((r) => r.id !== id))
            }
            onImportRecipes={(imported) =>
              setCustomRecipes((prev) => [...imported, ...prev])
            }
          />
        )}

        {activeTab === 'privacidad' && (
          <PrivacyRedactorView
            images={images}
            selectedImageId={selectedImageId}
            onSelectImage={setSelectedImageId}
            onAddFiles={(files) => void handleAddImageFiles(files)}
            onLoadSamples={() => void handleLoadSamples()}
          />
        )}

        {activeTab === 'metadatos' && (
          <MetadataEditorView studioImages={images} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-3 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/image_c9d6f898.png"
              alt="LocalKit"
              className="h-7 w-auto object-contain"
            />
            <p>Procesamiento 100% local en tu navegador.</p>
          </div>
          <p>Tus archivos nunca abandonan tu dispositivo · Sin API keys · Open source</p>
        </div>
      </footer>
    </div>
  );
}
