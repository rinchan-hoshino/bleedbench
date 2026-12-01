import { PT_PER_IN, type RectIn } from './specs';

/**
 * 2D affine transformation matrix [a, b, c, d, e, f] in PDF user-space coordinates.
 * Point (x, y) maps to:
 *   x' = a*x + c*y + e
 *   y' = b*x + d*y + f
 */
export type Matrix2D = [number, number, number, number, number, number];

export const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];

/**
 * Right-multiply two PDF CTM matrices: result = m1 * m2.
 * In PDF, `cm` operator updates CTM = CTM * M_new.
 */
export function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export interface ImagePlacementMetrics {
  /** Drawn physical width in inches */
  drawnWidthIn: number;
  /** Drawn physical height in inches */
  drawnHeightIn: number;
  /** Effective horizontal DPI */
  dpiX: number;
  /** Effective vertical DPI */
  dpiY: number;
  /** Minimum effective DPI (governing print sharpness) */
  effectiveDpi: number;
  /** Bounding box in top-left-origin inches on the page */
  bboxIn: RectIn;
}

/**
 * Compute effective print DPI and page bounding box for a PDF image painted
 * into the unit square [0,1] x [0,1] under the current CTM.
 *
 * @param ctm Current transformation matrix [a, b, c, d, e, f] in PDF points (72 pt/in)
 * @param pixelWidth Native image width in pixels
 * @param pixelHeight Native image height in pixels
 * @param pageHeightPt Page height in PDF points (for Y-flip to top-left origin)
 * @param pageOriginXPt Page MediaBox/CropBox left X in points (usually 0)
 * @param pageOriginYPt Page MediaBox/CropBox bottom Y in points (usually 0)
 */
export function computeImagePlacement(
  ctm: Matrix2D,
  pixelWidth: number,
  pixelHeight: number,
  pageHeightPt: number,
  pageOriginXPt = 0,
  pageOriginYPt = 0
): ImagePlacementMetrics {
  const [a, b, c, d] = ctm;
  const drawnWidthPt = Math.hypot(a, b);
  const drawnHeightPt = Math.hypot(c, d);
  const drawnWidthIn = drawnWidthPt / PT_PER_IN;
  const drawnHeightIn = drawnHeightPt / PT_PER_IN;

  const dpiX = drawnWidthIn > 0 ? pixelWidth / drawnWidthIn : 0;
  const dpiY = drawnHeightIn > 0 ? pixelHeight / drawnHeightIn : 0;
  const effectiveDpi = Math.min(dpiX, dpiY);

  // Transform all 4 corners of unit square [0,1]x[0,1] to get exact axis-aligned bbox even under rotation
  const corners: [number, number][] = [
    applyMatrix(ctm, 0, 0),
    applyMatrix(ctm, 1, 0),
    applyMatrix(ctm, 0, 1),
    applyMatrix(ctm, 1, 1),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [cx, cy] of corners) {
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
  }

  // Convert PDF bottom-left origin to top-left origin in inches
  const leftIn = (minX - pageOriginXPt) / PT_PER_IN;
  const rightIn = (maxX - pageOriginXPt) / PT_PER_IN;
  const topIn = (pageHeightPt - (maxY - pageOriginYPt)) / PT_PER_IN;
  const bottomIn = (pageHeightPt - (minY - pageOriginYPt)) / PT_PER_IN;

  return {
    drawnWidthIn,
    drawnHeightIn,
    dpiX,
    dpiY,
    effectiveDpi,
    bboxIn: {
      x: leftIn,
      y: topIn,
      w: Math.max(0, rightIn - leftIn),
      h: Math.max(0, bottomIn - topIn),
    },
  };
}

export interface PdfOperatorListLike {
  fnArray: number[];
  argsArray: unknown[][];
}

export interface PdfOpsConstants {
  save: number;
  restore: number;
  transform: number;
  paintImageXObject: number;
  paintInlineImageXObject: number;
  paintImageXObjectRepeat?: number;
}

export interface RawImageDrawEvent {
  kind: 'xobject' | 'inline';
  name: string;
  ctm: Matrix2D;
  inlineWidth?: number;
  inlineHeight?: number;
  hintWidth?: number;
  hintHeight?: number;
}

/**
 * Walk a PDF.js operator list, maintain the CTM stack, and collect all image draw events.
 */
export function extractImageDrawEvents(
  opList: PdfOperatorListLike,
  ops: PdfOpsConstants
): RawImageDrawEvent[] {
  const stack: Matrix2D[] = [];
  let ctm: Matrix2D = [...IDENTITY_MATRIX];
  const events: RawImageDrawEvent[] = [];

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] || [];

    if (fn === ops.save) {
      stack.push([...ctm]);
    } else if (fn === ops.restore) {
      const popped = stack.pop();
      ctm = popped ? popped : [...IDENTITY_MATRIX];
    } else if (fn === ops.transform) {
      if (args.length >= 6) {
        const m: Matrix2D = [
          Number(args[0]),
          Number(args[1]),
          Number(args[2]),
          Number(args[3]),
          Number(args[4]),
          Number(args[5]),
        ];
        ctm = multiplyMatrix(ctm, m);
      }
    } else if (fn === ops.paintImageXObject || (ops.paintImageXObjectRepeat && fn === ops.paintImageXObjectRepeat)) {
      const name = typeof args[0] === 'string' ? args[0] : `img_${i}`;
      const hw = typeof args[1] === 'number' && args[1] > 0 ? args[1] : undefined;
      const hh = typeof args[2] === 'number' && args[2] > 0 ? args[2] : undefined;
      events.push({
        kind: 'xobject',
        name,
        ctm: [...ctm],
        hintWidth: hw,
        hintHeight: hh,
      });
    } else if (fn === ops.paintInlineImageXObject) {
      const imgData = args[0] as { width?: number; height?: number } | undefined;
      events.push({
        kind: 'inline',
        name: `inline_${i}`,
        ctm: [...ctm],
        inlineWidth: imgData?.width,
        inlineHeight: imgData?.height,
      });
    }
  }

  return events;
}
