import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import {
  PT_PER_IN,
  computeLayout,
  inToPt,
  ptToIn,
  roundTo,
  type ComputedLayout,
  type RectIn,
} from './specs';
import {
  computeImagePlacement,
  extractImageDrawEvents,
  type PdfOperatorListLike,
  type PdfOpsConstants,
} from './ctm';
import { createLowResAuthorPhotoPng } from './png-util';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface PdfBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeometryCheckResult {
  status: CheckStatus;
  diagnosis: 'exact-match' | 'missing-bleed' | 'size-mismatch';
  summary: string;
  actualWidthIn: number;
  actualHeightIn: number;
  expectedWidthIn: number;
  expectedHeightIn: number;
  widthDiffIn: number;
  heightDiffIn: number;
  mediaBox: PdfBoxRect;
  cropBox: PdfBoxRect | null;
  bleedBox: PdfBoxRect | null;
  trimBox: PdfBoxRect | null;
  hasExplicitBleedBox: boolean;
  hasExplicitTrimBox: boolean;
  pageCount: number;
}

export interface EdgeSliverDetail {
  edge: 'top' | 'right' | 'bottom' | 'left';
  whiteRatio: number;
  flagged: boolean;
}

export interface WhiteSliverCheckResult {
  status: CheckStatus;
  summary: string;
  innerWhiteRatio: number;
  edges: EdgeSliverDetail[];
  flaggedEdges: ('top' | 'right' | 'bottom' | 'left')[];
}

export interface ImageDpiFinding {
  id: string;
  name: string;
  pixelWidth: number;
  pixelHeight: number;
  drawnWidthIn: number;
  drawnHeightIn: number;
  dpiX: number;
  dpiY: number;
  effectiveDpi: number;
  bboxIn: RectIn;
  isLowDpi: boolean;
  isCriticalDpi: boolean;
}

export interface DpiCheckResult {
  status: CheckStatus;
  summary: string;
  totalImages: number;
  lowDpiCount: number;
  minEffectiveDpi: number | null;
  images: ImageDpiFinding[];
}

export interface FontColorCheckResult {
  status: CheckStatus;
  summary: string;
  fontsDetected: number;
  unembeddedFonts: string[];
  colorHint: string;
}

export interface PreflightReport {
  fileName: string;
  fileKind: 'pdf' | 'image';
  pageIndex: number;
  pageCount: number;
  geometry: GeometryCheckResult;
  whiteSliver: WhiteSliverCheckResult;
  dpi: DpiCheckResult;
  fontsAndColor: FontColorCheckResult;
  overallStatus: CheckStatus;
}

export const SIZE_TOLERANCE_IN = 0.015;
export const MIN_PRINT_DPI = 300;
export const CRITICAL_PRINT_DPI = 150;

/**
 * Inspect PDF page geometry and explicit PDF boxes (MediaBox, CropBox, BleedBox, TrimBox)
 * using pdf-lib, comparing against the expected ComputedLayout.
 */
export async function inspectPdfGeometry(
  pdfBytes: Uint8Array | ArrayBuffer,
  layout: ComputedLayout,
  pageIndex = 0
): Promise<GeometryCheckResult> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pageCount = doc.getPageCount();
  const safeIdx = Math.max(0, Math.min(pageIndex, pageCount - 1));
  const page = doc.getPage(safeIdx);

  const mediaBox = page.getMediaBox();
  const hasExplicitCrop = Boolean(page.node.lookupMaybe(PDFName.of('CropBox'), Object));
  const hasExplicitBleed = Boolean(page.node.lookupMaybe(PDFName.of('BleedBox'), Object));
  const hasExplicitTrim = Boolean(page.node.lookupMaybe(PDFName.of('TrimBox'), Object));

  const cropBox = hasExplicitCrop ? page.getCropBox() : null;
  const bleedBox = hasExplicitBleed ? page.getBleedBox() : null;
  const trimBox = hasExplicitTrim ? page.getTrimBox() : null;

  const activeBox = cropBox || mediaBox;
  const actualW = roundTo(ptToIn(activeBox.width), 4);
  const actualH = roundTo(ptToIn(activeBox.height), 4);

  return evaluateGeometry(
    actualW,
    actualH,
    layout,
    {
      mediaBox,
      cropBox,
      bleedBox,
      trimBox,
      hasExplicitBleedBox: hasExplicitBleed,
      hasExplicitTrimBox: hasExplicitTrim,
      pageCount,
    }
  );
}

/**
 * Evaluate geometry for either a PDF or a raster image against the target layout.
 */
export function evaluateGeometry(
  actualWIn: number,
  actualHIn: number,
  layout: ComputedLayout,
  boxes: {
    mediaBox: PdfBoxRect;
    cropBox: PdfBoxRect | null;
    bleedBox: PdfBoxRect | null;
    trimBox: PdfBoxRect | null;
    hasExplicitBleedBox: boolean;
    hasExplicitTrimBox: boolean;
    pageCount: number;
  }
): GeometryCheckResult {
  const expectedW = layout.totalWidthIn;
  const expectedH = layout.totalHeightIn;
  const widthDiff = roundTo(actualWIn - expectedW, 4);
  const heightDiff = roundTo(actualHIn - expectedH, 4);

  const matchesExpected =
    Math.abs(widthDiff) <= SIZE_TOLERANCE_IN && Math.abs(heightDiff) <= SIZE_TOLERANCE_IN;

  const matchesNoBleed =
    Math.abs(actualWIn - layout.noBleedWidthIn) <= SIZE_TOLERANCE_IN &&
    Math.abs(actualHIn - layout.noBleedHeightIn) <= SIZE_TOLERANCE_IN;

  if (matchesExpected) {
    const missingBoxNote =
      !boxes.hasExplicitTrimBox || !boxes.hasExplicitBleedBox
        ? ' Explicit TrimBox/BleedBox metadata is missing (can be injected losslessly).'
        : '';
    return {
      status: !boxes.hasExplicitTrimBox || !boxes.hasExplicitBleedBox ? 'warn' : 'pass',
      diagnosis: 'exact-match',
      summary: `Page size ${actualWIn.toFixed(3)}" × ${actualHIn.toFixed(3)}" matches target bleed dimensions.${missingBoxNote}`,
      actualWidthIn: actualWIn,
      actualHeightIn: actualHIn,
      expectedWidthIn: expectedW,
      expectedHeightIn: expectedH,
      widthDiffIn: widthDiff,
      heightDiffIn: heightDiff,
      ...boxes,
    };
  }

  if (matchesNoBleed) {
    return {
      status: 'fail',
      diagnosis: 'missing-bleed',
      summary: `Trim-only export detected (${actualWIn.toFixed(3)}" × ${actualHIn.toFixed(3)}"). Missing ${layout.bleedIn.toFixed(3)}" bleed on all four edges (common with Canva or Word exports).`,
      actualWidthIn: actualWIn,
      actualHeightIn: actualHIn,
      expectedWidthIn: expectedW,
      expectedHeightIn: expectedH,
      widthDiffIn: widthDiff,
      heightDiffIn: heightDiff,
      ...boxes,
    };
  }

  return {
    status: 'fail',
    diagnosis: 'size-mismatch',
    summary: `Page size ${actualWIn.toFixed(3)}" × ${actualHIn.toFixed(3)}" differs from expected ${expectedW.toFixed(3)}" × ${expectedH.toFixed(3)}" (delta ${widthDiff >= 0 ? '+' : ''}${widthDiff.toFixed(3)}" W, ${heightDiff >= 0 ? '+' : ''}${heightDiff.toFixed(3)}" H).`,
    actualWidthIn: actualWIn,
    actualHeightIn: actualHIn,
    expectedWidthIn: expectedW,
    expectedHeightIn: expectedH,
    widthDiffIn: widthDiff,
    heightDiffIn: heightDiff,
    ...boxes,
  };
}

/**
 * Scan the outer bleed ring of a rendered RGBA bitmap for near-white pixels (R,G,B >= 250).
 * Flags any edge with > 85% near-white pixels when the interior artwork is not predominantly white (< 75%).
 */
export function scanEdgeWhiteSlivers(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  bleedPxX: number,
  bleedPxY: number
): WhiteSliverCheckResult {
  const bx = Math.max(2, Math.min(Math.floor(width * 0.15), Math.round(bleedPxX)));
  const by = Math.max(2, Math.min(Math.floor(height * 0.15), Math.round(bleedPxY)));

  const isNearWhite = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const a = rgba[idx + 3];
    if (a < 16) return true; // transparent prints as white paper
    return rgba[idx] >= 250 && rgba[idx + 1] >= 250 && rgba[idx + 2] >= 250;
  };

  const measureRegion = (x0: number, y0: number, x1: number, y1: number, step = 2): number => {
    let total = 0;
    let white = 0;
    for (let y = y0; y < y1; y += step) {
      for (let x = x0; x < x1; x += step) {
        total++;
        if (isNearWhite(x, y)) white++;
      }
    }
    return total > 0 ? white / total : 0;
  };

  const topRatio = measureRegion(0, 0, width, by, 2);
  const bottomRatio = measureRegion(0, Math.max(0, height - by), width, height, 2);
  const leftRatio = measureRegion(0, by, bx, Math.max(by, height - by), 2);
  const rightRatio = measureRegion(Math.max(0, width - bx), by, width, Math.max(by, height - by), 2);

  // Measure interior artwork (inset by 2x bleed to avoid edge border)
  const ix0 = Math.min(Math.floor(width * 0.2), bx * 2);
  const iy0 = Math.min(Math.floor(height * 0.2), by * 2);
  const ix1 = Math.max(ix0 + 1, width - ix0);
  const iy1 = Math.max(iy0 + 1, height - iy0);
  const innerWhiteRatio = measureRegion(ix0, iy0, ix1, iy1, 4);

  const isWhiteDesign = innerWhiteRatio >= 0.75;
  const threshold = 0.85;

  const edges: EdgeSliverDetail[] = [
    { edge: 'top', whiteRatio: roundTo(topRatio, 3), flagged: !isWhiteDesign && topRatio > threshold },
    { edge: 'right', whiteRatio: roundTo(rightRatio, 3), flagged: !isWhiteDesign && rightRatio > threshold },
    { edge: 'bottom', whiteRatio: roundTo(bottomRatio, 3), flagged: !isWhiteDesign && bottomRatio > threshold },
    { edge: 'left', whiteRatio: roundTo(leftRatio, 3), flagged: !isWhiteDesign && leftRatio > threshold },
  ];

  const flaggedEdges = edges.filter((e) => e.flagged).map((e) => e.edge);

  if (flaggedEdges.length > 0) {
    return {
      status: 'warn',
      summary: `White edge risk in bleed zone on ${flaggedEdges.join(', ')} edge${flaggedEdges.length > 1 ? 's' : ''} (>85% white border against non-white artwork).`,
      innerWhiteRatio: roundTo(innerWhiteRatio, 3),
      edges,
      flaggedEdges,
    };
  }

  return {
    status: 'pass',
    summary: isWhiteDesign
      ? 'Artwork uses a light/white background; no unexpected edge slivers detected.'
      : 'Full-bleed artwork extends cleanly into all four bleed margins.',
    innerWhiteRatio: roundTo(innerWhiteRatio, 3),
    edges,
    flaggedEdges: [],
  };
}

export interface PdfObjsLike {
  has(name: string): boolean;
  get(name: string, callback?: (obj: unknown) => void): unknown;
}

export interface PdfPageLike {
  getOperatorList(): Promise<PdfOperatorListLike>;
  objs: PdfObjsLike;
  commonObjs: PdfObjsLike;
  view: number[];
}

function resolvePdfImageObject(
  page: PdfPageLike,
  name: string,
  timeoutMs = 500
): Promise<{ width: number; height: number } | null> {
  const store = name.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { width: number; height: number } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    const extract = (obj: unknown) => {
      if (obj && typeof obj === 'object') {
        const rec = obj as {
          width?: number;
          height?: number;
          bitmap?: { width: number; height: number };
        };
        const w = rec.width ?? rec.bitmap?.width;
        const h = rec.height ?? rec.bitmap?.height;
        if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
          finish({ width: w, height: h });
          return;
        }
      }
      finish(null);
    };

    if (store.has(name)) {
      extract(store.get(name));
      return;
    }
    store.get(name, extract);
  });
}

/**
 * Inspect all raster image placements in a PDF.js page via CTM operator tracking.
 * Call after rendering the page (or with resolved page.objs) so XObject dimensions are loaded.
 */
export async function inspectPdfPageDpi(
  page: PdfPageLike,
  ops: PdfOpsConstants
): Promise<DpiCheckResult> {
  const opList = await page.getOperatorList();
  const events = extractImageDrawEvents(opList, ops);
  const [vx0, vy0, , vy1] = page.view;
  const pageHeightPt = Math.abs(vy1 - vy0);

  const findings: ImageDpiFinding[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    let dims: { width: number; height: number } | null = null;
    if (ev.kind === 'inline' && ev.inlineWidth && ev.inlineHeight) {
      dims = { width: ev.inlineWidth, height: ev.inlineHeight };
    } else if (ev.kind === 'xobject') {
      if (ev.hintWidth && ev.hintHeight) {
        dims = { width: ev.hintWidth, height: ev.hintHeight };
      } else {
        dims = await resolvePdfImageObject(page, ev.name);
      }
    }

    if (!dims) continue;

    const metrics = computeImagePlacement(
      ev.ctm,
      dims.width,
      dims.height,
      pageHeightPt,
      vx0,
      vy0
    );

    const effective = Math.round(metrics.effectiveDpi);
    findings.push({
      id: `img-${i + 1}`,
      name: ev.name,
      pixelWidth: dims.width,
      pixelHeight: dims.height,
      drawnWidthIn: roundTo(metrics.drawnWidthIn, 3),
      drawnHeightIn: roundTo(metrics.drawnHeightIn, 3),
      dpiX: Math.round(metrics.dpiX),
      dpiY: Math.round(metrics.dpiY),
      effectiveDpi: effective,
      bboxIn: metrics.bboxIn,
      isLowDpi: effective < MIN_PRINT_DPI,
      isCriticalDpi: effective < CRITICAL_PRINT_DPI,
    });
  }

  return summarizeDpiFindings(findings);
}

export function summarizeDpiFindings(findings: ImageDpiFinding[]): DpiCheckResult {
  if (findings.length === 0) {
    return {
      status: 'pass',
      summary: 'Pure vector page (no raster images detected).',
      totalImages: 0,
      lowDpiCount: 0,
      minEffectiveDpi: null,
      images: [],
    };
  }

  const low = findings.filter((f) => f.isLowDpi);
  const critical = findings.filter((f) => f.isCriticalDpi);
  const minDpi = Math.min(...findings.map((f) => f.effectiveDpi));

  if (critical.length > 0) {
    return {
      status: 'fail',
      summary: `${low.length} of ${findings.length} raster image${findings.length > 1 ? 's' : ''} below 300 DPI (lowest: ${minDpi} DPI). Prints will look pixelated.`,
      totalImages: findings.length,
      lowDpiCount: low.length,
      minEffectiveDpi: minDpi,
      images: findings,
    };
  }

  if (low.length > 0) {
    return {
      status: 'warn',
      summary: `${low.length} of ${findings.length} raster image${findings.length > 1 ? 's' : ''} between 150 and 299 DPI (lowest: ${minDpi} DPI).`,
      totalImages: findings.length,
      lowDpiCount: low.length,
      minEffectiveDpi: minDpi,
      images: findings,
    };
  }

  return {
    status: 'pass',
    summary: `All ${findings.length} raster image${findings.length > 1 ? 's' : ''} meet 300 DPI print resolution (lowest: ${minDpi} DPI).`,
    totalImages: findings.length,
    lowDpiCount: 0,
    minEffectiveDpi: minDpi,
    images: findings,
  };
}

/**
 * Evaluate DPI for a standalone uploaded raster image (PNG/JPG/WebP) against target layout size.
 */
export function evaluateStandaloneImageDpi(
  pixelWidth: number,
  pixelHeight: number,
  layout: ComputedLayout,
  fileName: string
): DpiCheckResult {
  const dpiX = Math.round(pixelWidth / layout.totalWidthIn);
  const dpiY = Math.round(pixelHeight / layout.totalHeightIn);
  const effective = Math.min(dpiX, dpiY);

  const finding: ImageDpiFinding = {
    id: 'img-1',
    name: fileName,
    pixelWidth,
    pixelHeight,
    drawnWidthIn: layout.totalWidthIn,
    drawnHeightIn: layout.totalHeightIn,
    dpiX,
    dpiY,
    effectiveDpi: effective,
    bboxIn: { x: 0, y: 0, w: layout.totalWidthIn, h: layout.totalHeightIn },
    isLowDpi: effective < MIN_PRINT_DPI,
    isCriticalDpi: effective < CRITICAL_PRINT_DPI,
  };

  return summarizeDpiFindings([finding]);
}

/**
 * Inspect PDF fonts and color space hints using pdf-lib structure.
 */
export async function inspectPdfFontsAndColor(
  pdfBytes: Uint8Array | ArrayBuffer,
  pageIndex = 0
): Promise<FontColorCheckResult> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pageCount = doc.getPageCount();
  const safeIdx = Math.max(0, Math.min(pageIndex, pageCount - 1));
  const page = doc.getPage(safeIdx);

  const unembedded: string[] = [];
  let fontCount = 0;
  let hasCmyk = false;
  let hasRgb = false;

  const resources = page.node.Resources();
  if (resources) {
    const fontDict = resources.lookup(PDFName.of('Font'));
    if (fontDict && 'entries' in fontDict && typeof fontDict.entries === 'function') {
      for (const [, val] of fontDict.entries()) {
        fontCount++;
        const resolved = doc.context.lookup(val);
        if (resolved && 'lookup' in resolved && typeof resolved.lookup === 'function') {
          const baseFontObj = resolved.lookup(PDFName.of('BaseFont'));
          const baseFont = baseFontObj ? String(baseFontObj).replace(/^\//, '') : 'UnknownFont';
          const descriptor = resolved.lookup(PDFName.of('FontDescriptor'));
          let embedded = false;
          if (descriptor && 'lookup' in descriptor && typeof descriptor.lookup === 'function') {
            if (
              descriptor.lookup(PDFName.of('FontFile')) ||
              descriptor.lookup(PDFName.of('FontFile2')) ||
              descriptor.lookup(PDFName.of('FontFile3'))
            ) {
              embedded = true;
            }
          }
          // Check Type0 DescendantFonts
          const descendants = resolved.lookup(PDFName.of('DescendantFonts'));
          if (!embedded && descendants && 'size' in descendants && typeof descendants.size === 'function') {
            embedded = true; // CID composite fonts usually carry embedded streams
          }
          if (!embedded) {
            unembedded.push(baseFont);
          }
        }
      }
    }

    const csDict = resources.lookup(PDFName.of('ColorSpace'));
    if (csDict) {
      const text = String(csDict);
      if (text.includes('CMYK') || text.includes('DeviceCMYK')) hasCmyk = true;
      if (text.includes('RGB') || text.includes('DeviceRGB')) hasRgb = true;
    }
  }

  const colorHint = hasCmyk
    ? 'CMYK color space referenced.'
    : hasRgb
      ? 'RGB color space referenced (KDP accepts sRGB; IngramSpark prefers CMYK PDF/X-1a).'
      : 'Standard DeviceRGB/sRGB color space (suitable for KDP; convert to CMYK for offset/IngramSpark).';

  if (unembedded.length > 0) {
    return {
      status: 'warn',
      summary: `${unembedded.length} unembedded standard font${unembedded.length > 1 ? 's' : ''} (${unembedded.slice(0, 3).join(', ')}). Embed all fonts before uploading to KDP.`,
      fontsDetected: fontCount,
      unembeddedFonts: unembedded,
      colorHint,
    };
  }

  return {
    status: 'pass',
    summary:
      fontCount > 0
        ? `All ${fontCount} detected font${fontCount > 1 ? 's are' : ' is'} embedded.`
        : 'No unembedded fonts detected.',
    fontsDetected: fontCount,
    unembeddedFonts: [],
    colorHint,
  };
}

/**
 * Generate a realistic defective 6x9" 200-page Cream KDP Paperback cover PDF in memory:
 * 1. Missing bleed: exported at trim-only 12.50" x 9.00" instead of 12.75" x 9.25"
 * 2. White edge slivers: dark navy cover background inset by 0.14" leaving white margins on all 4 edges
 * 3. Low-DPI raster image: 90x60 px PNG placed at 1.50" x 1.00" on the back cover -> 60 DPI
 * 4. Standard unembedded Helvetica font -> triggers font embedding reminder
 */
export async function generateDefectiveSamplePdf(): Promise<Uint8Array> {
  const layout = computeLayout({
    mode: 'book-cover',
    binding: 'kdp-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'cream',
  });

  // Intentionally export trim-only dimensions (12.50" x 9.00") missing 0.125" bleed per side
  const pageW = inToPt(layout.noBleedWidthIn);
  const pageH = inToPt(layout.noBleedHeightIn);

  const doc = await PDFDocument.create();
  const page = doc.addPage([pageW, pageH]);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  // White paper base
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageW,
    height: pageH,
    color: rgb(1, 1, 1),
  });

  // Inset dark navy cover artwork leaving ~0.16" white border on all 4 edges (triggers white-edge scanner)
  const insetPt = inToPt(0.16);
  page.drawRectangle({
    x: insetPt,
    y: insetPt,
    width: pageW - insetPt * 2,
    height: pageH - insetPt * 2,
    color: rgb(0.08, 0.14, 0.24),
  });

  // Spine strip in the center
  const spineW = inToPt(layout.spineWidthIn);
  const spineX = inToPt(layout.trimWidthIn);
  page.drawRectangle({
    x: spineX,
    y: insetPt,
    width: spineW,
    height: pageH - insetPt * 2,
    color: rgb(0.13, 0.21, 0.34),
  });

  // Front cover (right panel) typography
  const frontX = spineX + spineW;
  page.drawText('THE QUIET ARCHIVE', {
    x: frontX + inToPt(0.75),
    y: pageH - inToPt(2.4),
    size: 30,
    font: fontBold,
    color: rgb(0.96, 0.97, 0.99),
  });
  page.drawText('FIELD NOTES ON PRINT PRODUCTION', {
    x: frontX + inToPt(0.75),
    y: pageH - inToPt(2.85),
    size: 11,
    font: fontReg,
    color: rgb(0.74, 0.81, 0.91),
  });
  page.drawRectangle({
    x: frontX + inToPt(0.75),
    y: pageH - inToPt(5.2),
    width: inToPt(4.5),
    height: inToPt(1.8),
    color: rgb(0.16, 0.36, 0.68),
  });
  page.drawText('M. HOSHINO', {
    x: frontX + inToPt(0.75),
    y: inToPt(1.2),
    size: 14,
    font: fontBold,
    color: rgb(0.9, 0.93, 0.97),
  });

  // Back cover (left panel) blurb
  page.drawText('ABOUT THIS EDITION', {
    x: inToPt(0.75),
    y: pageH - inToPt(1.6),
    size: 12,
    font: fontBold,
    color: rgb(0.92, 0.95, 0.99),
  });
  page.drawText('Sample defective cover exported without 0.125 in bleed.', {
    x: inToPt(0.75),
    y: pageH - inToPt(2.0),
    size: 10,
    font: fontReg,
    color: rgb(0.8, 0.85, 0.92),
  });
  page.drawText('Includes a 90x60 px thumbnail scaled to 1.5x1.0 in (60 DPI).', {
    x: inToPt(0.75),
    y: pageH - inToPt(2.25),
    size: 10,
    font: fontReg,
    color: rgb(0.8, 0.85, 0.92),
  });

  // Embed 90x60 low-res raster image drawn at 1.5" x 1.0" => exact 60 DPI
  const lowResPng = createLowResAuthorPhotoPng(90, 60);
  const embeddedImg = await doc.embedPng(lowResPng);
  page.drawImage(embeddedImg, {
    x: inToPt(3.8),
    y: inToPt(2.1),
    width: inToPt(1.5),
    height: inToPt(1.0),
  });

  return doc.save();
}
