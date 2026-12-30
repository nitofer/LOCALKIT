<p align="center">
  <img src="./public/assets/aistudio/image_c9d6f898.png" alt="LocalKit" width="320" />
</p>

<p align="center">
  <strong>Estudio open source 100% en el navegador para optimizar imágenes, editar metadatos de fotos y videos, gestionar PDFs y proteger tu privacidad.</strong><br />
  Sin servidores · Sin registros · Sin API keys
</p>

<p align="center">
  <a href="https://localkit-godt.netlify.app/"><strong>Probar demo en vivo → localkit-godt.netlify.app</strong></a>
</p>

---

**LocalKit** está pensado para trabajar con archivos sensibles directamente en tu dispositivo. Todo el procesamiento ocurre en local mediante APIs del navegador (Canvas, `DataView`, `pdf-lib`, `JSZip`), por lo que tus fotos, videos y documentos nunca salen de tu ordenador ni se envían a ningún servidor externo.

## Herramientas incluidas

1. **Conversor y compresor de imágenes en lote**
   - Convierte entre **WebP**, **JPEG** y **PNG** con ajuste de calidad, redimensionado y renombrado en lote.
   - Incluye comparador visual antes/después, detección de ahorro real y descarga individual o agrupada en **ZIP**.
   - Sugerencias locales automáticas según peso, formato y presencia de metadatos sensibles.

2. **Editor de metadatos de fotos y videos**
   - **Fotos JPEG (y conversión automática desde PNG/WebP):** escribe o limpia etiquetas binarias **EXIF y GPS** reales (`DateTime`, `DateTimeOriginal`, `DateTimeDigitized`, fabricante, modelo, autor, software, descripción, latitud, longitud y altitud) directamente en el archivo.
   - Incluye accesos rápidos de fecha (*Hoy*, *Hace 1 mes*, *Hace 1 año*, *Hace 5 años*), presets de ciudades y tabla de **verificación binaria antes/después**.
   - **Videos MP4/MOV/M4V:** edita en el sitio las cabeceras de fecha (`mvhd`, `tkhd`, `mdhd`) sin recodificar ni mover offsets del contenedor.
   - Para añadir GPS, autor o título en videos (o en formatos como WebM), genera un comando exacto de `exiftool` listo para copiar y un archivo sidecar `.metadata.json`.

3. **Estudio PDF**
   - Une varios PDFs e imágenes en un solo documento, rota páginas, selecciona rangos personalizados y limpia metadatos del PDF antes de descargar.

4. **Recetas en 1 clic (JSON)**
   - Flujos de conversión reutilizables, exportables e importables en JSON para compartir configuraciones y recibir contribuciones de la comunidad.

5. **Inspector de privacidad + redactor**
   - Lee metadatos reales **EXIF/GPS** en JPEG y bloques de texto (`tEXt` / `iTXt` / `zTXt` / `eXIf`) en PNG.
   - Permite dibujar zonas de **pixelado irreversible** o **tachado sólido** directamente sobre la imagen antes de exportarla limpia en PNG.

> Todas las vistas principales incluyen botones de **muestras** para probar cada herramienta al instante sin subir archivos propios.

## Ejecutar en local

Requisitos: [Node.js](https://nodejs.org/) (v18 o superior).

```bash
npm install
npm run dev
```

Abre `http://localhost:3000` en tu navegador.

### Verificación y build de producción

```bash
npm run lint        # Comprobación de tipos con TypeScript
npm run build       # Compila la app en dist/
npx tsx --test src/utils/*.test.ts   # Ejecuta los tests unitarios
```

## Despliegue rápido

Al ser una aplicación estática construida con Vite, puedes publicarla gratis en **Vercel**, **Netlify** o **Cloudflare Pages**:

- **Build command:** `npm run build`
- **Output directory:** `dist`

## Estado y contribuciones

Proyecto en fase inicial y en mejora continua. Son bienvenidas las contribuciones mediante **Issues** y **Pull Requests**, especialmente:

- Nuevas **recetas JSON** para flujos frecuentes (web, correo, redes, archivo).
- Mejoras en el análisis/edición de metadatos EXIF, PNG e ISO BMFF (MP4/MOV).
- Traducciones, accesibilidad y mejoras de interfaz.

## Privacidad

LocalKit no usa analíticas, cuentas de usuario, bases de datos remotas ni API keys. Todo se procesa localmente en la memoria de tu navegador y solo las recetas personalizadas se guardan en `localStorage`.
