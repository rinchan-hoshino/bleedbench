# BleedBench

Local browser prepress workbench for Amazon KDP covers, IngramSpark wraps, and commercial print files. Inspect bleed margins, spine width, white edge slivers, and true CTM effective image DPI with zero file uploads.

Live site: https://rinchan-hoshino.github.io/bleedbench/

## Capabilities

- **KDP & IngramSpark cover math**: Live spine and full-spread calculations for paperback and Case Laminate hardcover bindings across white, cream, standard color, and premium color stocks.
- **Four-part PDF & image preflight**: MediaBox/CropBox/BleedBox/TrimBox geometry check, outer bleed white-sliver scanner, CTM matrix effective 300 DPI radar, and font/color hints.
- **Local repair & templates**: One-click mirror-extend bleed PDF export, vector-lossless TrimBox/BleedBox metadata injection, and blank vector PDF / 300 DPI PNG guide templates.

## Local development

```bash
npm install
npm test
npm run build
npm run audit
```
