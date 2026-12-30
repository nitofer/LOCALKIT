import { PDFDocument, PageSizes, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { ManagedPdfItem } from '../types';
import { parsePageRange } from './imageEngine';

export async function inspectPdfItem(
  name: string,
  buffer: ArrayBuffer,
  id: string
): Promise<ManagedPdfItem> {
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  const titleMeta = doc.getTitle() ?? '';
  const authorMeta = doc.getAuthor() ?? '';
  const creatorMeta = doc.getCreator() ?? '';
  const hasMetadata = Boolean(titleMeta || authorMeta || creatorMeta || doc.getProducer());

  return {
    id,
    name,
    kind: 'pdf',
    size: buffer.byteLength,
    pageCount: doc.getPageCount(),
    rotation: 0,
    pageRangeInput: '',
    fileBytes: buffer,
    mimeType: 'application/pdf',
    titleMeta,
    authorMeta,
    creatorMeta,
    hasMetadata,
  };
}

export async function assemblePdfFromItems(
  items: ManagedPdfItem[],
  options: {
    stripMetadata: boolean;
    imagePageSize: 'a4' | 'letter' | 'fit';
  }
): Promise<{ blob: Blob; pageCount: number; size: number }> {
  const output = await PDFDocument.create();

  for (const item of items) {
    if (item.kind === 'pdf') {
      const src = await PDFDocument.load(item.fileBytes, { ignoreEncryption: false });
      const { pages, error } = parsePageRange(item.pageRangeInput, src.getPageCount());
      if (error) {
        throw new Error(`${item.name}: ${error}`);
      }
      const copied = await output.copyPages(src, pages);
      for (const page of copied) {
        if (item.rotation !== 0) {
          const current = page.getRotation().angle;
          page.setRotation(degrees((current + item.rotation) % 360));
        }
        output.addPage(page);
      }
    } else {
      // Convert image to JPEG/PNG bytes via canvas if WebP (pdf-lib supports PNG & JPEG natively)
      let embedded;
      if (item.mimeType === 'image/png') {
        embedded = await output.embedPng(item.fileBytes);
      } else if (item.mimeType === 'image/jpeg') {
        embedded = await output.embedJpg(item.fileBytes);
      } else {
        const blob = new Blob([item.fileBytes], { type: item.mimeType });
        const url = URL.createObjectURL(blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error(`No se pudo decodificar ${item.name}`));
            el.src = url;
          });
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Error de canvas al convertir imagen a PDF.');
          ctx.drawImage(img, 0, 0);
          const pngBlob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo convertir a PNG'))), 'image/png');
          });
          const pngBuf = await pngBlob.arrayBuffer();
          embedded = await output.embedPng(pngBuf);
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      const { width: iw, height: ih } = embedded;
      let pageW = iw;
      let pageH = ih;
      let drawW = iw;
      let drawH = ih;
      let drawX = 0;
      let drawY = 0;

      if (options.imagePageSize !== 'fit') {
        const base = options.imagePageSize === 'a4' ? PageSizes.A4 : PageSizes.Letter;
        pageW = base[0];
        pageH = base[1];
        const margin = 36;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;
        const scale = Math.min(maxW / iw, maxH / ih, 1);
        drawW = iw * scale;
        drawH = ih * scale;
        drawX = (pageW - drawW) / 2;
        drawY = (pageH - drawH) / 2;
      }

      const page = output.addPage([pageW, pageH]);
      if (item.rotation !== 0) {
        page.setRotation(degrees(item.rotation));
      }
      page.drawImage(embedded, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });
    }
  }

  if (options.stripMetadata) {
    output.setTitle('');
    output.setAuthor('');
    output.setSubject('');
    output.setKeywords([]);
    output.setCreator('');
    output.setProducer('');
  } else {
    output.setProducer('LocalKit (Browser Only)');
  }

  const bytes = await output.save();
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  return {
    blob,
    pageCount: output.getPageCount(),
    size: blob.size,
  };
}

export async function generateSamplePdf(
  title: string,
  subtitle: string,
  pages: number,
  author: string
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontBody = await doc.embedFont(StandardFonts.Helvetica);

  doc.setTitle(title);
  doc.setAuthor(author);
  doc.setCreator('Ejemplo con metadatos');
  doc.setProducer('LocalKit Demo Generator');

  for (let i = 1; i <= pages; i += 1) {
    const page = doc.addPage(PageSizes.A4);
    const { width, height } = page.getSize();

    page.drawRectangle({
      x: 48,
      y: height - 130,
      width: width - 96,
      height: 82,
      color: rgb(0.94, 0.96, 0.98),
    });

    page.drawText(title, {
      x: 68,
      y: height - 86,
      size: 20,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });

    page.drawText(`${subtitle} — Página ${i} de ${pages}`, {
      x: 68,
      y: height - 110,
      size: 11,
      font: fontBody,
      color: rgb(0.32, 0.38, 0.46),
    });

    page.drawText('Este documento fue generado localmente en tu navegador.', {
      x: 48,
      y: height - 178,
      size: 12,
      font: fontBody,
      color: rgb(0.15, 0.2, 0.29),
    });

    page.drawText('Puedes reordenarlo, rotarlo, extraer páginas o limpiar sus metadatos aquí mismo.', {
      x: 48,
      y: height - 200,
      size: 11,
      font: fontBody,
      color: rgb(0.35, 0.42, 0.5),
    });
  }

  const saved = await doc.save();
  return saved.buffer.slice(saved.byteOffset, saved.byteOffset + saved.byteLength) as ArrayBuffer;
}
