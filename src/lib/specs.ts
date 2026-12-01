export type PrintMode = 'book-cover' | 'flat-print';

export type BindingType =
  | 'kdp-paperback'
  | 'kdp-hardcover'
  | 'ingramspark-paperback'
  | 'ingramspark-hardcover'
  | 'flat';

export type PaperStock =
  | 'white'
  | 'cream'
  | 'standard-color'
  | 'premium-color';

export type UnitSystem = 'in' | 'mm';

export interface RectIn {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpecInput {
  mode: PrintMode;
  binding: BindingType;
  trimWidthIn: number;
  trimHeightIn: number;
  pageCount: number;
  paperStock: PaperStock;
  bleedIn?: number;
  safeMarginIn?: number;
  showBarcode?: boolean;
}

export interface ComputedLayout {
  mode: PrintMode;
  binding: BindingType;
  paperStock: PaperStock;
  pageCount: number;
  trimWidthIn: number;
  trimHeightIn: number;
  bleedIn: number;
  safeMarginIn: number;
  spineWidthIn: number;
  hingeWidthIn: number;
  boardOverhangIn: number;
  totalWidthIn: number;
  totalHeightIn: number;
  /** Trim-only spread width/height without outer bleed/wrap (useful to detect Canva no-bleed exports). */
  noBleedWidthIn: number;
  noBleedHeightIn: number;
  spineTextAllowed: boolean;
  /** Outer full-page rect (0, 0, totalWidthIn, totalHeightIn) */
  bleedRect: RectIn;
  /** Trim line rect inset by bleedIn on all four sides */
  trimRect: RectIn;
  /** Safe content rects (back + front for covers, single rect for flat print) */
  safeRects: RectIn[];
  /** Spine rect (null for flat print) */
  spineRect: RectIn | null;
  /** Spine text safe rect (null if flat print or spine too narrow) */
  spineSafeRect: RectIn | null;
  /** Hinge fold bands flanking the spine (for hardcover or paperback fold marks) */
  hingeRects: RectIn[];
  /** KDP/IngramSpark back-cover barcode exclusion zone (2.0" x 1.2") */
  barcodeRect: RectIn | null;
}

export const PT_PER_IN = 72;
export const MM_PER_IN = 25.4;

/** Official Amazon KDP paper caliper (inches per page). */
export const KDP_PAPER_THICKNESS_IN: Record<PaperStock, number> = {
  white: 0.002252,
  cream: 0.0025,
  'standard-color': 0.002252,
  'premium-color': 0.002347,
};

export const PAPER_STOCK_LABELS: Record<PaperStock, string> = {
  white: 'White paper (0.002252 in/pg)',
  cream: 'Cream paper (0.0025 in/pg)',
  'standard-color': 'Standard color (0.002252 in/pg)',
  'premium-color': 'Premium color (0.002347 in/pg)',
};

export const BINDING_LABELS: Record<BindingType, string> = {
  'kdp-paperback': 'KDP Paperback',
  'kdp-hardcover': 'KDP Hardcover (Case Laminate)',
  'ingramspark-paperback': 'IngramSpark Paperback',
  'ingramspark-hardcover': 'IngramSpark Hardcover',
  flat: 'Flat Print / Single Page',
};

export function inToMm(inches: number): number {
  return inches * MM_PER_IN;
}

export function mmToIn(mm: number): number {
  return mm / MM_PER_IN;
}

export function inToPt(inches: number): number {
  return inches * PT_PER_IN;
}

export function ptToIn(pt: number): number {
  return pt / PT_PER_IN;
}

export function roundTo(val: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function formatDim(inches: number, unit: UnitSystem, decimals?: number): string {
  if (unit === 'mm') {
    const d = decimals ?? 2;
    return `${inToMm(inches).toFixed(d)} mm`;
  }
  const d = decimals ?? 3;
  return `${inches.toFixed(d)} in`;
}

export function formatPair(wIn: number, hIn: number, unit: UnitSystem): string {
  if (unit === 'mm') {
    return `${inToMm(wIn).toFixed(1)} × ${inToMm(hIn).toFixed(1)} mm`;
  }
  return `${wIn.toFixed(3)} × ${hIn.toFixed(3)} in`;
}

/**
 * Compute spine width in inches.
 * - KDP Paperback: pageCount * thickness
 * - KDP Hardcover (Case Laminate): pageCount * thickness + 0.236" (board thickness allowance)
 * - IngramSpark Paperback: pageCount * thickness
 * - IngramSpark Hardcover: pageCount * thickness + 0.25"
 */
export function computeSpineWidthIn(
  binding: BindingType,
  pageCount: number,
  paperStock: PaperStock
): number {
  if (binding === 'flat') return 0;
  const clampedPages = Math.max(24, Math.min(828, Math.round(pageCount)));
  const perPage = KDP_PAPER_THICKNESS_IN[paperStock];
  const blockThickness = clampedPages * perPage;
  if (binding === 'kdp-hardcover') {
    return roundTo(blockThickness + 0.236, 4);
  }
  if (binding === 'ingramspark-hardcover') {
    return roundTo(blockThickness + 0.25, 4);
  }
  return roundTo(blockThickness, 4);
}

/**
 * Full geometry engine for book cover spreads and flat print sheets.
 * All coordinates are in inches with origin (0, 0) at top-left of the full page.
 */
export function computeLayout(input: SpecInput): ComputedLayout {
  const mode = input.binding === 'flat' ? 'flat-print' : input.mode;
  const binding = mode === 'flat-print' ? 'flat' : input.binding;
  const trimW = Math.max(0.5, input.trimWidthIn);
  const trimH = Math.max(0.5, input.trimHeightIn);
  const pages = Math.max(24, Math.min(828, Math.round(input.pageCount || 200)));

  if (mode === 'flat-print') {
    const bleed = input.bleedIn ?? 0.125;
    const safe = input.safeMarginIn ?? 0.125;
    const totalW = roundTo(trimW + bleed * 2, 4);
    const totalH = roundTo(trimH + bleed * 2, 4);

    return {
      mode: 'flat-print',
      binding: 'flat',
      paperStock: input.paperStock,
      pageCount: 1,
      trimWidthIn: trimW,
      trimHeightIn: trimH,
      bleedIn: bleed,
      safeMarginIn: safe,
      spineWidthIn: 0,
      hingeWidthIn: 0,
      boardOverhangIn: 0,
      totalWidthIn: totalW,
      totalHeightIn: totalH,
      noBleedWidthIn: roundTo(trimW, 4),
      noBleedHeightIn: roundTo(trimH, 4),
      spineTextAllowed: false,
      bleedRect: { x: 0, y: 0, w: totalW, h: totalH },
      trimRect: { x: bleed, y: bleed, w: trimW, h: trimH },
      safeRects: [
        {
          x: bleed + safe,
          y: bleed + safe,
          w: Math.max(0.1, trimW - safe * 2),
          h: Math.max(0.1, trimH - safe * 2),
        },
      ],
      spineRect: null,
      spineSafeRect: null,
      hingeRects: [],
      barcodeRect: null,
    };
  }

  const isHardcover = binding === 'kdp-hardcover' || binding === 'ingramspark-hardcover';
  const bleed =
    input.bleedIn ??
    (binding === 'kdp-hardcover'
      ? 0.591 // KDP Case Laminate 15mm wrap
      : binding === 'ingramspark-hardcover'
        ? 0.625 // IngramSpark 15.875mm wrap
        : 0.125); // Standard 0.125" paperback bleed

  const hingeWidthIn =
    binding === 'kdp-hardcover'
      ? 0.197 // 5mm hinge per side
      : binding === 'ingramspark-hardcover'
        ? 0.25
        : 0;

  const boardOverhangIn =
    binding === 'kdp-hardcover'
      ? 0.118 // 3mm top/bottom overhang per side
      : binding === 'ingramspark-hardcover'
        ? 0.125
        : 0;

  const safe = input.safeMarginIn ?? (isHardcover ? 0.394 : 0.125);
  const spineW = computeSpineWidthIn(binding, pages, input.paperStock);

  const innerSpreadW = roundTo(trimW * 2 + spineW + hingeWidthIn * 2, 4);
  const innerSpreadH = roundTo(trimH + boardOverhangIn * 2, 4);

  const totalW = roundTo(innerSpreadW + bleed * 2, 4);
  const totalH = roundTo(innerSpreadH + bleed * 2, 4);

  const spineX = roundTo(bleed + trimW + hingeWidthIn, 4);
  const spineRect: RectIn = {
    x: spineX,
    y: bleed,
    w: spineW,
    h: innerSpreadH,
  };

  const spineTextAllowed = isHardcover ? pages >= 75 : pages >= 79;
  const spineMargin = 0.0625;
  const spineSafeRect: RectIn | null =
    spineTextAllowed && spineW > spineMargin * 2 + 0.05
      ? {
          x: roundTo(spineX + spineMargin, 4),
          y: roundTo(bleed + safe, 4),
          w: roundTo(spineW - spineMargin * 2, 4),
          h: roundTo(innerSpreadH - safe * 2, 4),
        }
      : null;

  const hingeRects: RectIn[] =
    hingeWidthIn > 0
      ? [
          {
            x: roundTo(bleed + trimW, 4),
            y: bleed,
            w: hingeWidthIn,
            h: innerSpreadH,
          },
          {
            x: roundTo(spineX + spineW, 4),
            y: bleed,
            w: hingeWidthIn,
            h: innerSpreadH,
          },
        ]
      : [];

  // Back cover safe rect (left panel) & Front cover safe rect (right panel)
  const backSafeRect: RectIn = {
    x: roundTo(bleed + safe, 4),
    y: roundTo(bleed + safe, 4),
    w: roundTo(Math.max(0.2, trimW - safe * 2), 4),
    h: roundTo(Math.max(0.2, innerSpreadH - safe * 2), 4),
  };

  const frontStart = roundTo(spineX + spineW + hingeWidthIn, 4);
  const frontSafeRect: RectIn = {
    x: roundTo(frontStart + safe, 4),
    y: roundTo(bleed + safe, 4),
    w: roundTo(Math.max(0.2, trimW - safe * 2), 4),
    h: roundTo(Math.max(0.2, innerSpreadH - safe * 2), 4),
  };

  // KDP / IngramSpark barcode exclusion zone: 2.0" x 1.2"
  // Bottom-right of back cover, 0.25" from bottom trim edge and 0.25" from spine fold
  const barcodeW = 2.0;
  const barcodeH = 1.2;
  const barcodeMargin = 0.25;
  const showBarcode = input.showBarcode ?? true;
  const barcodeRect: RectIn | null =
    showBarcode && trimW >= barcodeW + barcodeMargin * 2
      ? {
          x: roundTo(bleed + trimW - barcodeMargin - barcodeW, 4),
          y: roundTo(bleed + innerSpreadH - barcodeMargin - barcodeH, 4),
          w: barcodeW,
          h: barcodeH,
        }
      : null;

  return {
    mode: 'book-cover',
    binding,
    paperStock: input.paperStock,
    pageCount: pages,
    trimWidthIn: trimW,
    trimHeightIn: trimH,
    bleedIn: bleed,
    safeMarginIn: safe,
    spineWidthIn: spineW,
    hingeWidthIn,
    boardOverhangIn,
    totalWidthIn: totalW,
    totalHeightIn: totalH,
    noBleedWidthIn: innerSpreadW,
    noBleedHeightIn: innerSpreadH,
    spineTextAllowed,
    bleedRect: { x: 0, y: 0, w: totalW, h: totalH },
    trimRect: { x: bleed, y: bleed, w: innerSpreadW, h: innerSpreadH },
    safeRects: [backSafeRect, frontSafeRect],
    spineRect,
    spineSafeRect,
    hingeRects,
    barcodeRect,
  };
}

/** Generate reference table rows for common page counts on SEO pages. */
export function buildPageCountTable(
  binding: BindingType,
  trimWidthIn: number,
  trimHeightIn: number,
  pageCounts: number[] = [100, 150, 200, 250, 300, 400]
) {
  return pageCounts.map((pages) => {
    const white = computeLayout({
      mode: 'book-cover',
      binding,
      trimWidthIn,
      trimHeightIn,
      pageCount: pages,
      paperStock: 'white',
    });
    const cream = computeLayout({
      mode: 'book-cover',
      binding,
      trimWidthIn,
      trimHeightIn,
      pageCount: pages,
      paperStock: 'cream',
    });
    return {
      pages,
      whiteSpineIn: white.spineWidthIn,
      whiteTotalWIn: white.totalWidthIn,
      creamSpineIn: cream.spineWidthIn,
      creamTotalWIn: cream.totalWidthIn,
      totalHIn: white.totalHeightIn,
    };
  });
}
