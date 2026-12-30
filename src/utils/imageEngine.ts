import type {
  ConversionSettings,
  OutputFormat,
  RenameMode,
  ResizeMode,
} from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function computeSavingsPercent(originalBytes: number, outputBytes: number): number {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0) return 0;
  if (!Number.isFinite(outputBytes) || outputBytes < 0) return 0;
  return Math.round(((originalBytes - outputBytes) / originalBytes) * 100);
}

export function getExtensionForFormat(format: OutputFormat): string {
  switch (format) {
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
  }
}

export function getFormatLabel(format: OutputFormat): string {
  switch (format) {
    case 'image/webp':
      return 'WebP';
    case 'image/jpeg':
      return 'JPEG';
    case 'image/png':
      return 'PNG';
  }
}

export function getMaxWidthForMode(mode: ResizeMode, customMaxWidth: number): number | null {
  switch (mode) {
    case 'original':
      return null;
    case 'max-1920':
      return 1920;
    case 'max-1280':
      return 1280;
    case 'max-800':
      return 800;
    case 'custom': {
      const clamped = Number.isFinite(customMaxWidth)
        ? Math.max(64, Math.min(8000, Math.round(customMaxWidth)))
        : 1280;
      return clamped;
    }
  }
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number | null
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  if (!maxWidth || safeW <= maxWidth) {
    return { width: safeW, height: safeH };
  }
  const scale = maxWidth / safeW;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function sanitizeStem(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'archivo'
  );
}

export function buildBatchFilename(
  originalName: string,
  format: OutputFormat,
  renameMode: RenameMode,
  prefix: string,
  index: number
): string {
  const ext = getExtensionForFormat(format);
  const dotIdx = originalName.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const num = String(index + 1).padStart(2, '0');

  if (renameMode === 'prefix-index') {
    const cleanPrefix = sanitizeStem(prefix || 'img');
    return `${cleanPrefix}-${num}.${ext}`;
  }

  if (renameMode === 'clean-privacy') {
    return `limpio-${num}.${ext}`;
  }

  return `${sanitizeStem(rawStem)}.${ext}`;
}

export interface SmartRecommendation {
  title: string;
  reason: string;
  suggestedRecipeId: string;
  estimatedSavingsPct: number;
}

export function recommendRecipeForImage(params: {
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
  hasExif: boolean;
  hasGps: boolean;
}): SmartRecommendation {
  if (params.hasGps) {
    return {
      title: 'Se detectaron coordenadas GPS',
      reason: 'Usa Privacidad total para eliminar ubicación y metadatos antes de compartir.',
      suggestedRecipeId: 'privacy-shield',
      estimatedSavingsPct: params.mimeType === 'image/png' ? 20 : 12,
    };
  }

  if (params.mimeType === 'image/png' && params.sizeBytes >= 250 * 1024) {
    return {
      title: 'PNG pesado detectado',
      reason: 'Convertir a WebP (82%) suele reducir entre 60% y 82% sin pérdida visual notable.',
      suggestedRecipeId: 'web-seo',
      estimatedSavingsPct: 72,
    };
  }

  if (params.width > 1600) {
    return {
      title: `Ancho grande (${params.width}px)`,
      reason: 'Redimensionar a máx. 1280px y comprimir en JPEG/WebP acelera la carga y cabe en chat/email.',
      suggestedRecipeId: 'chat-email',
      estimatedSavingsPct: 65,
    };
  }

  if (params.hasExif) {
    return {
      title: 'Metadatos EXIF encontrados',
      reason: 'Limpia datos de cámara/software con un solo clic manteniendo la nitidez original.',
      suggestedRecipeId: 'privacy-shield',
      estimatedSavingsPct: 8,
    };
  }

  return {
    title: 'Archivo listo para optimizar en lote',
    reason: 'Aplica Listo para Web (WebP 82%) para aligerar aún más tus imágenes en segundos.',
    suggestedRecipeId: 'web-seo',
    estimatedSavingsPct: 38,
  };
}

export function parsePageRange(input: string, maxPages: number): { pages: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      pages: Array.from({ length: maxPages }, (_, idx) => idx),
      error: null,
    };
  }

  if (maxPages <= 0) {
    return { pages: [], error: 'El documento no contiene páginas válidas.' };
  }

  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  const selected: number[] = [];

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > maxPages) {
        return { pages: [], error: `La página ${pageNum} está fuera del rango (1–${maxPages}).` };
      }
      if (!selected.includes(pageNum - 1)) selected.push(pageNum - 1);
    } else if (/^(\d+)\s*-\s*(\d+)$/.test(part)) {
      const match = part.match(/^(\d+)\s*-\s*(\d+)$/)!;
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages || start > end) {
        return { pages: [], error: `Rango inválido "${part}". Usa valores entre 1 y ${maxPages}.` };
      }
      for (let i = start; i <= end; i += 1) {
        if (!selected.includes(i - 1)) selected.push(i - 1);
      }
    } else {
      return { pages: [], error: `Formato no válido "${part}". Ejemplo: 1-2, 4.` };
    }
  }

  if (selected.length === 0) {
    return { pages: [], error: 'Selecciona al menos una página.' };
  }

  return { pages: selected, error: null };
}

export async function processImageWithCanvas(
  imgEl: HTMLImageElement,
  settings: ConversionSettings,
  originalName: string,
  index: number
): Promise<{ blob: Blob; width: number; height: number; outputName: string }> {
  const maxWidth = getMaxWidthForMode(settings.resizeMode, settings.customMaxWidth);
  const { width, height } = computeTargetDimensions(
    imgEl.naturalWidth || imgEl.width,
    imgEl.naturalHeight || imgEl.height,
    maxWidth
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el motor gráfico local del navegador.');
  }

  if (settings.format === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imgEl, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    const qualityArg =
      settings.format === 'image/png'
        ? undefined
        : Math.max(0.1, Math.min(1, settings.quality));
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('El navegador no pudo codificar la imagen en este formato.'));
      },
      settings.format,
      qualityArg
    );
  });

  const outputName = buildBatchFilename(
    originalName,
    settings.format,
    settings.renameMode,
    settings.renamePrefix,
    index
  );

  return { blob, width, height, outputName };
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = url;
  });
}
