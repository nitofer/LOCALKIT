import type { Recipe } from '../types';

export const DEFAULT_RECIPES: Recipe[] = [
  {
    id: 'web-seo',
    name: 'Listo para Web (SEO)',
    tagline: 'WebP al 82% · máx. 1600px · sin EXIF',
    useCase: 'Ideal para blogs, portafolios, landing pages y tiendas online con carga ultrarrápida.',
    settings: {
      format: 'image/webp',
      quality: 0.82,
      resizeMode: 'custom',
      customMaxWidth: 1600,
      stripMetadata: true,
      renameMode: 'original',
      renamePrefix: 'web',
    },
  },
  {
    id: 'chat-email',
    name: 'Para Discord y WhatsApp',
    tagline: 'JPEG al 74% · máx. 1280px · peso ligero',
    useCase: 'Reduce fotos pesadas del móvil para enviarlas rápido sin alcanzar límites de tamaño.',
    settings: {
      format: 'image/jpeg',
      quality: 0.74,
      resizeMode: 'max-1280',
      customMaxWidth: 1280,
      stripMetadata: true,
      renameMode: 'prefix-index',
      renamePrefix: 'compartir',
    },
  },
  {
    id: 'privacy-shield',
    name: 'Privacidad total',
    tagline: 'PNG limpio · borra EXIF y GPS · nombre neutro',
    useCase: 'Antes de subir fotos a foros o redes sociales, elimina cámara, fecha, GPS y nombre original.',
    settings: {
      format: 'image/png',
      quality: 1,
      resizeMode: 'original',
      customMaxWidth: 1920,
      stripMetadata: true,
      renameMode: 'clean-privacy',
      renamePrefix: 'limpio',
    },
  },
  {
    id: 'docs-compact',
    name: 'Kit de documentos',
    tagline: 'JPEG al 85% · máx. 1920px · serie doc-01',
    useCase: 'Ordena capturas y comprobantes en lotes numerados legibles para trámites o correo.',
    settings: {
      format: 'image/jpeg',
      quality: 0.85,
      resizeMode: 'max-1920',
      customMaxWidth: 1920,
      stripMetadata: true,
      renameMode: 'prefix-index',
      renamePrefix: 'doc',
    },
  },
];

const CUSTOM_RECIPES_KEY = 'localkit-custom-recipes-v1';

export function loadCustomRecipes(): Recipe[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_RECIPES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is Recipe =>
        Boolean(r && typeof r.id === 'string' && typeof r.name === 'string' && r.settings)
    );
  } catch {
    return [];
  }
}

export function saveCustomRecipes(recipes: Recipe[]): void {
  try {
    window.localStorage.setItem(CUSTOM_RECIPES_KEY, JSON.stringify(recipes));
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

export function parseImportedRecipesJson(rawJson: string): { recipes: Recipe[]; error: string | null } {
  try {
    const parsed = JSON.parse(rawJson);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const valid: Recipe[] = [];

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || !item.settings) {
        return { recipes: [], error: 'El JSON debe contener objetos con "name" y "settings".' };
      }
      const fmt = item.settings.format;
      if (fmt !== 'image/webp' && fmt !== 'image/jpeg' && fmt !== 'image/png') {
        return { recipes: [], error: `Formato no soportado: ${String(fmt)}.` };
      }
      valid.push({
        id: `custom-${Date.now()}-${valid.length}`,
        name: item.name.trim().slice(0, 60),
        tagline: typeof item.tagline === 'string' ? item.tagline.slice(0, 120) : 'Receta importada',
        useCase: typeof item.useCase === 'string' ? item.useCase.slice(0, 200) : 'Flujo personalizado en lote.',
        isCustom: true,
        settings: {
          format: fmt,
          quality:
            typeof item.settings.quality === 'number'
              ? Math.max(0.1, Math.min(1, item.settings.quality))
              : 0.82,
          resizeMode: item.settings.resizeMode ?? 'original',
          customMaxWidth:
            typeof item.settings.customMaxWidth === 'number'
              ? Math.max(64, Math.min(8000, item.settings.customMaxWidth))
              : 1600,
          stripMetadata: Boolean(item.settings.stripMetadata ?? true),
          renameMode: item.settings.renameMode ?? 'original',
          renamePrefix:
            typeof item.settings.renamePrefix === 'string' ? item.settings.renamePrefix : 'img',
        },
      });
    }

    return { recipes: valid, error: null };
  } catch {
    return { recipes: [], error: 'JSON inválido. Revisa la sintaxis antes de importar.' };
  }
}
