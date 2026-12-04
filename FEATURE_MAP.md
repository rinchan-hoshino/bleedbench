# BleedBench · Feature Map

BleedBench is a 100% browser-local print prepress workbench by Ration Workshop (`rinchan-hoshino`), deployed to Cloudflare Pages at `https://bleedbench.pages.dev/`. Every geometry check, CTM DPI calculation, white-sliver edge scan, and PDF repair executes locally inside the browser with zero server uploads.

## Architecture

- `src/lib/specs.ts`: Book cover spread and flat print geometry engine. Supports Amazon KDP Paperback (white, cream, standard color, premium color), KDP Hardcover (Case Laminate with 0.591 in wrap, 0.197 in hinges, and board overhang), IngramSpark Paperback/Hardcover, and Flat Print sheets with live inches/mm conversion and ISBN barcode exclusion zone (`2.0 × 1.2 in`).
- `src/lib/ctm.ts`: Pure PDF 2D transformation matrix (`CTM`) stack evaluator (`save`, `restore`, `transform`) that computes exact drawn physical dimensions, bounding boxes under rotation, and effective print DPI for embedded raster images.
- `src/lib/preflight.ts`: Four-part preflight engine:
  1. Page geometry and explicit PDF boxes (`MediaBox`, `CropBox`, `BleedBox`, `TrimBox`) via `pdf-lib`.
  2. Bleed-ring white-sliver pixel scanner on rendered bitmaps.
  3. Real CTM effective DPI radar via `pdfjs-dist` operator lists.
  4. Unembedded font and color space hints, plus in-memory defective sample PDF generator.
- `src/lib/fixer.ts`:
  1. Mirror-extend missing bleed on all four edges (pixel reflection) and export a print-ready PDF with exact `MediaBox`, `BleedBox`, and `TrimBox`.
  2. Vector-lossless `TrimBox` and `BleedBox` metadata injection via `pdf-lib`.
  3. Vector PDF and 300 DPI PNG blank print guide template exporters.
- `src/lib/workbench-client.ts`: Interactive D50 lightbox canvas with toggleable guide layers (`Bleed`, `Trim`, `Safe`, `Spine & hinge`, `KDP barcode`, `Low-DPI radar`), zoom (`Fit`, `100%`, `200%`), multi-page PDF pagination, and trim-relative cursor coordinates.
- `src/data/presets.ts`: Single source of truth for all 36 static SEO landing routes:
  - 6 core tool pages (`/`, `/kdp-cover-calculator/`, `/pdf-dpi-checker/`, `/canva-kdp-bleed-fix/`, `/pdf-trimbox-bleedbox-fixer/`, `/sticker-bleed-checker/`)
  - 16 Amazon KDP paperback and hardcover presets (`/kdp/<slug>/`)
  - 2 IngramSpark presets (`/ingramspark/<slug>/`)
  - 12 commercial print and POD presets (`/print/<slug>/`)

## Verification

- `npm test`: Vitest unit suite (`tests/engine.test.ts`) validating spine formulas, CTM DPI under rotation, white-sliver detection, mirror-pad repair, and lossless box injection.
- `npm run audit`: Playwright dual-viewport (`1440×900` and `390×844`) end-to-end audit verifying sample PDF detection, mirror-extend PDF download, zero console errors, and zero horizontal overflow.
