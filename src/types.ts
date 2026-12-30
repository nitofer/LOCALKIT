export type StudioTab = 'imagenes' | 'pdf' | 'recetas' | 'privacidad' | 'metadatos';

export type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';

export type ResizeMode = 'original' | 'max-1920' | 'max-1280' | 'max-800' | 'custom';

export type RenameMode = 'original' | 'prefix-index' | 'clean-privacy';

export interface MetadataEntry {
  key: string;
  label: string;
  value: string;
  sensitive: boolean;
}

export interface MetadataReport {
  hasExif: boolean;
  hasGps: boolean;
  hasTextChunks: boolean;
  formatDetected: 'JPEG' | 'PNG' | 'WEBP' | 'OTHER';
  entries: MetadataEntry[];
  summary: string;
}

export interface ConversionSettings {
  format: OutputFormat;
  quality: number; // 0.1 to 1.0
  resizeMode: ResizeMode;
  customMaxWidth: number;
  stripMetadata: boolean;
  renameMode: RenameMode;
  renamePrefix: string;
}

export interface ManagedImage {
  id: string;
  name: string;
  originalSize: number;
  originalType: string;
  width: number;
  height: number;
  originalUrl: string;
  fileBytes: ArrayBuffer;
  metadata: MetadataReport;
  outputUrl: string | null;
  outputBlob: Blob | null;
  outputSize: number | null;
  outputWidth: number | null;
  outputHeight: number | null;
  outputName: string;
  isProcessing: boolean;
  error: string | null;
}

export interface ManagedPdfItem {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  size: number;
  pageCount: number;
  rotation: number; // 0 | 90 | 180 | 270
  pageRangeInput: string;
  fileBytes: ArrayBuffer;
  mimeType: string;
  titleMeta: string;
  authorMeta: string;
  creatorMeta: string;
  hasMetadata: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  tagline: string;
  useCase: string;
  settings: ConversionSettings;
  isCustom?: boolean;
}

export interface RedactionBox {
  id: string;
  x: number; // normalized 0..1 relative to image natural width
  y: number; // normalized 0..1 relative to image natural height
  w: number;
  h: number;
  mode: 'pixelate' | 'blackout';
}
