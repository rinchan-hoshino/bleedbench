import { describe, expect, it } from 'vitest';
import {
  computeLayout,
  computeSpineWidthIn,
  inToMm,
  mmToIn,
  buildPageCountTable,
} from '../src/lib/specs';
import {
  computeImagePlacement,
  extractImageDrawEvents,
  multiplyMatrix,
  type Matrix2D,
} from '../src/lib/ctm';
import {
  generateDefectiveSamplePdf,
  inspectPdfFontsAndColor,
  inspectPdfGeometry,
  scanEdgeWhiteSlivers,
  evaluateStandaloneImageDpi,
} from '../src/lib/preflight';
import {
  buildMirrorExtendedPdfFromPng,
  generateBlankTemplatePdf,
  injectPdfBoxesLossless,
  mirrorPadRgba,
} from '../src/lib/fixer';
import { encodeRgbaToPng } from '../src/lib/png-util';

describe('specs.ts — KDP, IngramSpark, and Flat Print math', () => {
  it('computes exact KDP paperback spine widths for all four paper stocks', () => {
    expect(computeSpineWidthIn('kdp-paperback', 200, 'white')).toBeCloseTo(200 * 0.002252, 4);
    expect(computeSpineWidthIn('kdp-paperback', 200, 'cream')).toBeCloseTo(0.5, 4);
    expect(computeSpineWidthIn('kdp-paperback', 200, 'standard-color')).toBeCloseTo(200 * 0.002252, 4);
    expect(computeSpineWidthIn('kdp-paperback', 200, 'premium-color')).toBeCloseTo(200 * 0.002347, 4);
  });

  it('computes 6x9" 200-page Cream KDP Paperback full spread with exact bleed and barcode zone', () => {
    const layout = computeLayout({
      mode: 'book-cover',
      binding: 'kdp-paperback',
      trimWidthIn: 6,
      trimHeightIn: 9,
      pageCount: 200,
      paperStock: 'cream',
    });

    // 2 * 6 + 0.5 + 0.25 = 12.75"
    expect(layout.spineWidthIn).toBeCloseTo(0.5, 4);
    expect(layout.totalWidthIn).toBeCloseTo(12.75, 4);
    expect(layout.totalHeightIn).toBeCloseTo(9.25, 4);
    expect(layout.noBleedWidthIn).toBeCloseTo(12.5, 4);
    expect(layout.noBleedHeightIn).toBeCloseTo(9.0, 4);
    expect(layout.spineTextAllowed).toBe(true);

    // Barcode zone: 2.0" x 1.2", 0.25" from bottom trim and 0.25" from spine fold
    expect(layout.barcodeRect).not.toBeNull();
    expect(layout.barcodeRect!.w).toBeCloseTo(2.0, 4);
    expect(layout.barcodeRect!.h).toBeCloseTo(1.2, 4);
    expect(layout.barcodeRect!.x).toBeCloseTo(0.125 + 6 - 0.25 - 2.0, 4);
    expect(layout.barcodeRect!.y).toBeCloseTo(0.125 + 9 - 0.25 - 1.2, 4);
  });

  it('computes KDP Hardcover (Case Laminate) wrap, hinges, and board overhang', () => {
    const layout = computeLayout({
      mode: 'book-cover',
      binding: 'kdp-hardcover',
      trimWidthIn: 6,
      trimHeightIn: 9,
      pageCount: 200,
      paperStock: 'white',
    });

    expect(layout.bleedIn).toBeCloseTo(0.591, 3);
    expect(layout.hingeWidthIn).toBeCloseTo(0.197, 3);
    expect(layout.hingeRects).toHaveLength(2);
    expect(layout.spineWidthIn).toBeCloseTo(200 * 0.002252 + 0.236, 3);
    expect(layout.totalWidthIn).toBeCloseTo(
      2 * 0.591 + 2 * 6 + 2 * 0.197 + layout.spineWidthIn,
      3
    );
    expect(layout.totalHeightIn).toBeCloseTo(2 * 0.591 + 9 + 2 * 0.118, 3);
  });

  it('computes Flat Print dimensions and unit conversions', () => {
    const layout = computeLayout({
      mode: 'flat-print',
      binding: 'flat',
      trimWidthIn: 3.5,
      trimHeightIn: 2,
      pageCount: 1,
      paperStock: 'white',
      bleedIn: 0.125,
    });
    expect(layout.totalWidthIn).toBeCloseTo(3.75, 4);
    expect(layout.totalHeightIn).toBeCloseTo(2.25, 4);
    expect(layout.spineRect).toBeNull();
    expect(layout.barcodeRect).toBeNull();
    expect(inToMm(1)).toBeCloseTo(25.4, 4);
    expect(mmToIn(25.4)).toBeCloseTo(1, 4);

    const rows = buildPageCountTable('kdp-paperback', 6, 9, [100, 200]);
    expect(rows).toHaveLength(2);
    expect(rows[1].creamTotalWIn).toBeCloseTo(12.75, 3);
  });
});

describe('ctm.ts — CTM matrix stack and effective print DPI radar', () => {
  it('computes exact effective DPI for axis-aligned and 90-degree rotated images', () => {
    // 90x60 px drawn into 1.5" x 1.0" (108 pt x 72 pt) => 60 DPI
    const ctmAligned: Matrix2D = [108, 0, 0, 72, 72, 144];
    const m1 = computeImagePlacement(ctmAligned, 90, 60, 648);
    expect(m1.drawnWidthIn).toBeCloseTo(1.5, 4);
    expect(m1.drawnHeightIn).toBeCloseTo(1.0, 4);
    expect(m1.dpiX).toBeCloseTo(60, 2);
    expect(m1.dpiY).toBeCloseTo(60, 2);
    expect(m1.effectiveDpi).toBeCloseTo(60, 2);
    expect(m1.bboxIn.x).toBeCloseTo(1.0, 4);
    expect(m1.bboxIn.w).toBeCloseTo(1.5, 4);
    expect(m1.bboxIn.h).toBeCloseTo(1.0, 4);

    // 90-degree rotation of a 600x300 px image drawn at 2" x 1" (144 pt x 72 pt) => 300 DPI
    const ctmRot90: Matrix2D = [0, 144, -72, 0, 200, 100];
    const m2 = computeImagePlacement(ctmRot90, 600, 300, 648);
    expect(m2.drawnWidthIn).toBeCloseTo(2.0, 4);
    expect(m2.drawnHeightIn).toBeCloseTo(1.0, 4);
    expect(m2.effectiveDpi).toBeCloseTo(300, 2);
  });

  it('tracks nested save/restore/transform operators cleanly', () => {
    const ops = {
      save: 10,
      restore: 11,
      transform: 12,
      paintImageXObject: 85,
      paintInlineImageXObject: 86,
    };
    const opList = {
      fnArray: [10, 12, 10, 12, 85, 11, 85, 11],
      argsArray: [
        [],
        [2, 0, 0, 2, 10, 20], // outer 2x scale
        [],
        [72, 0, 0, 72, 0, 0], // inner 1" x 1" -> combined 2" x 2"
        ['ImLow'],
        [],
        ['ImAfterRestore'],
        [],
      ],
    };

    const events = extractImageDrawEvents(opList, ops);
    expect(events).toHaveLength(2);
    expect(events[0].name).toBe('ImLow');
    expect(events[0].ctm).toEqual(multiplyMatrix([2, 0, 0, 2, 10, 20], [72, 0, 0, 72, 0, 0]));
    expect(events[1].name).toBe('ImAfterRestore');
    expect(events[1].ctm).toEqual([2, 0, 0, 2, 10, 20]);
  });
});

describe('preflight.ts & fixer.ts — Defective sample detection, mirror bleed fix, and lossless box injection', () => {
  const layout6x9 = computeLayout({
    mode: 'book-cover',
    binding: 'kdp-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'cream',
  });

  it('detects missing bleed and unembedded fonts on the generated defective sample PDF', async () => {
    const defectiveBytes = await generateDefectiveSamplePdf();
    const geom = await inspectPdfGeometry(defectiveBytes, layout6x9);

    expect(geom.status).toBe('fail');
    expect(geom.diagnosis).toBe('missing-bleed');
    expect(geom.actualWidthIn).toBeCloseTo(12.5, 3);
    expect(geom.actualHeightIn).toBeCloseTo(9.0, 3);
    expect(geom.expectedWidthIn).toBeCloseTo(12.75, 3);
    expect(geom.expectedHeightIn).toBeCloseTo(9.25, 3);

    const fonts = await inspectPdfFontsAndColor(defectiveBytes);
    expect(fonts.fontsDetected).toBeGreaterThanOrEqual(2);
    expect(fonts.unembeddedFonts.length).toBeGreaterThan(0);
  });

  it('detects white edge slivers on dark artwork with white borders, and passes full-bleed dark artwork', () => {
    const w = 100;
    const h = 100;
    const bordered = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const isEdge = x < 10 || y < 10 || x >= 90 || y >= 90;
        bordered[i] = isEdge ? 255 : 20;
        bordered[i + 1] = isEdge ? 255 : 35;
        bordered[i + 2] = isEdge ? 255 : 60;
        bordered[i + 3] = 255;
      }
    }
    const warnRes = scanEdgeWhiteSlivers(bordered, w, h, 8, 8);
    expect(warnRes.status).toBe('warn');
    expect(warnRes.flaggedEdges).toEqual(['top', 'right', 'bottom', 'left']);

    // Full-bleed dark artwork passes
    const fullBleed = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < fullBleed.length; i += 4) {
      fullBleed[i] = 20;
      fullBleed[i + 1] = 35;
      fullBleed[i + 2] = 60;
      fullBleed[i + 3] = 255;
    }
    const passRes = scanEdgeWhiteSlivers(fullBleed, w, h, 8, 8);
    expect(passRes.status).toBe('pass');
    expect(passRes.flaggedEdges).toHaveLength(0);
  });

  it('Fix 1: mirror-pads missing bleed and produces a PDF that passes preflight geometry with explicit boxes', async () => {
    const srcW = 60;
    const srcH = 40;
    const src = new Uint8ClampedArray(srcW * srcH * 4);
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const idx = (y * srcW + x) * 4;
        src[idx] = 24;
        src[idx + 1] = 48;
        src[idx + 2] = 92;
        src[idx + 3] = 255;
      }
    }

    const padded = mirrorPadRgba(src, srcW, srcH, 6, 6);
    expect(padded.width).toBe(72);
    expect(padded.height).toBe(52);
    // Corner pixel reflects dark blue, not white
    expect(padded.data[0]).toBe(24);
    expect(padded.data[1]).toBe(48);
    expect(padded.data[2]).toBe(92);

    const pngBytes = encodeRgbaToPng(padded.data, padded.width, padded.height);
    const fixedPdf = await buildMirrorExtendedPdfFromPng(pngBytes, layout6x9);
    const recheck = await inspectPdfGeometry(fixedPdf, layout6x9);

    expect(recheck.status).toBe('pass');
    expect(recheck.diagnosis).toBe('exact-match');
    expect(recheck.hasExplicitBleedBox).toBe(true);
    expect(recheck.hasExplicitTrimBox).toBe(true);
    expect(recheck.actualWidthIn).toBeCloseTo(12.75, 3);
    expect(recheck.actualHeightIn).toBeCloseTo(9.25, 3);
  });

  it('Fix 2: injects exact TrimBox & BleedBox losslessly and passes geometry check', async () => {
    // Start with a correctly sized PDF that lacks explicit TrimBox/BleedBox
    const templateBytes = await generateBlankTemplatePdf(layout6x9, 'in');
    const injected = await injectPdfBoxesLossless(templateBytes, layout6x9);
    const recheck = await inspectPdfGeometry(injected, layout6x9);

    expect(recheck.status).toBe('pass');
    expect(recheck.hasExplicitBleedBox).toBe(true);
    expect(recheck.hasExplicitTrimBox).toBe(true);
    expect(recheck.trimBox!.width).toBeCloseTo(layout6x9.noBleedWidthIn * 72, 1);
    expect(recheck.trimBox!.height).toBeCloseTo(layout6x9.noBleedHeightIn * 72, 1);
  });

  it('evaluates standalone raster image DPI accurately', () => {
    const lowRes = evaluateStandaloneImageDpi(1200, 900, layout6x9, 'cover.png');
    expect(lowRes.status).toBe('fail');
    expect(lowRes.minEffectiveDpi).toBeLessThan(150);

    const hiRes = evaluateStandaloneImageDpi(3825, 2775, layout6x9, 'cover-300dpi.png');
    expect(hiRes.status).toBe('pass');
    expect(hiRes.minEffectiveDpi).toBe(300);
  });
});
