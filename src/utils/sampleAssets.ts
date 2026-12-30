import type { ManagedImage } from '../types';
import { parseImageMetadata } from './exifParser';

function drawSampleScene(
  width: number,
  height: number,
  palette: [string, string, string],
  title: string,
  subtitle: string
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas no disponible.'));
      return;
    }

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(0.55, palette[1]);
    grad.addColorStop(1, palette[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle geometric architectural stripes
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let x = 0; x < width; x += Math.round(width / 12)) {
      ctx.fillRect(x, 0, 2, height);
    }

    // Card overlay resembling a real document/photo
    const pad = Math.round(width * 0.08);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(pad, height - Math.round(height * 0.34), width - pad * 2, Math.round(height * 0.24));

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(width * 0.048)}px system-ui, sans-serif`;
    ctx.fillText(title, pad + 32, height - Math.round(height * 0.21));

    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.font = `400 ${Math.round(width * 0.024)}px monospace`;
    ctx.fillText(subtitle, pad + 32, height - Math.round(height * 0.14));

    // Add deterministic fine texture so compression savings are realistic
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let i = 0; i < 450; i += 1) {
      const rx = (i * 97) % width;
      const ry = (i * 53) % height;
      ctx.fillRect(rx, ry, 18, 18);
    }

    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo crear imagen de ejemplo.'))),
      'image/png'
    );
  });
}

// Injects a small real JPEG APP1 Exif header into a JPEG ArrayBuffer (safe demo for testing the privacy inspector).
function appendPngTextChunk(pngBuffer: ArrayBuffer, keyword: string, value: string): ArrayBuffer {
  const bytes = new Uint8Array(pngBuffer);
  // Insert right before IEND (last 12 bytes of a standard PNG)
  const insertPos = Math.max(8, bytes.length - 12);
  const payloadStr = `${keyword}\0${value}`;
  const payloadLen = payloadStr.length;

  const chunk = new Uint8Array(12 + payloadLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, payloadLen, false);
  chunk[4] = 0x74; // t
  chunk[5] = 0x45; // E
  chunk[6] = 0x58; // X
  chunk[7] = 0x74; // t
  for (let i = 0; i < payloadLen; i += 1) {
    chunk[8 + i] = payloadStr.charCodeAt(i);
  }
  // CRC placeholder bytes (parsers ignore CRC when reading metadata preview)
  view.setUint32(8 + payloadLen, 0, false);

  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.slice(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(bytes.slice(insertPos), insertPos + chunk.length);
  return out.buffer;
}

export async function createSampleImages(): Promise<ManagedImage[]> {
  const defs = [
    {
      name: 'captura-factura-2026.png',
      width: 1920,
      height: 1200,
      palette: ['#0f766e', '#134e4a', '#0f172a'] as [string, string, string],
      title: 'Factura #2049 — Cliente Demo',
      subtitle: 'ID: 4410-9981 · Total: $1,240.00 · email@ejemplo.com',
      pngMeta: ['Author', 'Estudio Contable Norte — Exportado desde macOS'],
    },
    {
      name: 'paisaje-archivo-pesado.png',
      width: 2048,
      height: 1365,
      palette: ['#1d4ed8', '#0284c7', '#0f172a'] as [string, string, string],
      title: 'Banner Principal 2048px',
      subtitle: 'Ideal para probar WebP + redimensionamiento en lote',
      pngMeta: ['Software', 'Editor Grafico Desktop v4.2'],
    },
    {
      name: 'foto-producto-web.png',
      width: 1600,
      height: 1066,
      palette: ['#334155', '#475569', '#0f766e'] as [string, string, string],
      title: 'Catalogo Producto #08',
      subtitle: 'Original PNG listo para optimizar y renombrar',
      pngMeta: null as null,
    },
  ];

  const results: ManagedImage[] = [];
  for (let i = 0; i < defs.length; i += 1) {
    const d = defs[i];
    const blob = await drawSampleScene(d.width, d.height, d.palette, d.title, d.subtitle);
    let buffer = await blob.arrayBuffer();
    if (d.pngMeta) {
      buffer = appendPngTextChunk(buffer, d.pngMeta[0], d.pngMeta[1]);
    }
    const finalBlob = new Blob([buffer], { type: 'image/png' });
    const url = URL.createObjectURL(finalBlob);
    const metadata = parseImageMetadata(buffer);

    results.push({
      id: `sample-${Date.now()}-${i}`,
      name: d.name,
      originalSize: finalBlob.size,
      originalType: 'image/png',
      width: d.width,
      height: d.height,
      originalUrl: url,
      fileBytes: buffer,
      metadata,
      outputUrl: null,
      outputBlob: null,
      outputSize: null,
      outputWidth: null,
      outputHeight: null,
      outputName: d.name,
      isProcessing: false,
      error: null,
    });
  }
  return results;
}
