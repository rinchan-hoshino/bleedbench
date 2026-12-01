import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  formatDim,
  formatPair,
  inToPt,
  type ComputedLayout,
  type UnitSystem,
} from './specs';

/**
 * Pure pixel-level mirror padding for RGBA buffers.
 * Places the source image centered and reflects border pixels outward to fill padX / padY.
 */
export function mirrorPadRgba(
  src: Uint8ClampedArray | Uint8Array,
  srcW: number,
  srcH: number,
  padX: number,
  padY: number
): { data: Uint8ClampedArray; width: number; height: number } {
  const dstW = srcW + padX * 2;
  const dstH = srcH + padY * 2;
  const dst = new Uint8ClampedArray(dstW * dstH * 4);

  const reflect = (coord: number, limit: number): number => {
    if (limit <= 1) return 0;
    let c = coord;
    while (c < 0 || c >= limit) {
      if (c < 0) c = -c - 1;
      if (c >= limit) c = 2 * limit - c - 1;
    }
    return c;
  };

  for (let y = 0; y < dstH; y++) {
    const sy = reflect(y - padY, srcH);
    const srcRow = sy * srcW;
    const dstRow = y * dstW;
    for (let x = 0; x < dstW; x++) {
      const sx = reflect(x - padX, srcW);
      const sIdx = (srcRow + sx) * 4;
      const dIdx = (dstRow + x) * 4;
      dst[dIdx] = src[sIdx];
      dst[dIdx + 1] = src[sIdx + 1];
      dst[dIdx + 2] = src[sIdx + 2];
      dst[dIdx + 3] = src[sIdx + 3];
    }
  }

  return { data: dst, width: dstW, height: dstH };
}

/**
 * Apply exact MediaBox, BleedBox, and TrimBox coordinates to a pdf-lib page
 * using top-left ComputedLayout coordinates converted to PDF bottom-left origin.
 */
function applyLayoutBoxesToPdfPage(
  page: ReturnType<PDFDocument['getPage']>,
  layout: ComputedLayout
) {
  const totalW = inToPt(layout.totalWidthIn);
  const totalH = inToPt(layout.totalHeightIn);
  const bleedPt = inToPt(layout.bleedIn);
  const trimW = inToPt(layout.trimRect.w);
  const trimH = inToPt(layout.trimRect.h);

  page.setMediaBox(0, 0, totalW, totalH);
  page.setBleedBox(0, 0, totalW, totalH);
  page.setTrimBox(bleedPt, bleedPt, trimW, trimH);
}

/**
 * Fix 1 (core): Wrap a mirror-padded PNG into a print-ready PDF with exact MediaBox, BleedBox, and TrimBox.
 */
export async function buildMirrorExtendedPdfFromPng(
  paddedPngBytes: Uint8Array,
  layout: ComputedLayout
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const totalW = inToPt(layout.totalWidthIn);
  const totalH = inToPt(layout.totalHeightIn);
  const page = doc.addPage([totalW, totalH]);
  const png = await doc.embedPng(paddedPngBytes);
  page.drawImage(png, {
    x: 0,
    y: 0,
    width: totalW,
    height: totalH,
  });
  applyLayoutBoxesToPdfPage(page, layout);
  doc.setTitle(`BleedBench Mirror-Extended (${layout.totalWidthIn.toFixed(3)}x${layout.totalHeightIn.toFixed(3)} in)`);
  doc.setCreator('BleedBench · Ration Workshop');
  return doc.save();
}

/**
 * Fix 2: Vector-lossless injection of exact TrimBox and BleedBox metadata into an existing PDF.
 * Preserves all original vector fonts, paths, and embedded images untouched.
 */
export async function injectPdfBoxesLossless(
  pdfBytes: Uint8Array | ArrayBuffer,
  layout: ComputedLayout
): Promise<Uint8Array> {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const bleedPt = inToPt(layout.bleedIn);

  for (const page of doc.getPages()) {
    const { width, height } = page.getMediaBox();
    page.setBleedBox(0, 0, width, height);
    const trimW = Math.max(1, width - bleedPt * 2);
    const trimH = Math.max(1, height - bleedPt * 2);
    page.setTrimBox(bleedPt, bleedPt, trimW, trimH);
  }

  return doc.save();
}

/**
 * Generate a vector blank print guide template PDF with bleed, trim, safe, spine,
 * hinge, and KDP barcode exclusion overlays + exact dimensions.
 */
export async function generateBlankTemplatePdf(
  layout: ComputedLayout,
  unit: UnitSystem = 'in'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const totalW = inToPt(layout.totalWidthIn);
  const totalH = inToPt(layout.totalHeightIn);
  const page = doc.addPage([totalW, totalH]);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const toPdfY = (topIn: number, heightIn = 0) => totalH - inToPt(topIn + heightIn);

  // Clean white sheet
  page.drawRectangle({
    x: 0,
    y: 0,
    width: totalW,
    height: totalH,
    color: rgb(1, 1, 1),
  });

  // Bleed band subtle red tint
  const bleedPt = inToPt(layout.bleedIn);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: totalW,
    height: totalH,
    borderColor: rgb(0.851, 0.176, 0.125), // #D92D20
    borderWidth: 1.5,
  });

  // Trim line (#0891B2)
  page.drawRectangle({
    x: inToPt(layout.trimRect.x),
    y: toPdfY(layout.trimRect.y, layout.trimRect.h),
    width: inToPt(layout.trimRect.w),
    height: inToPt(layout.trimRect.h),
    borderColor: rgb(0.031, 0.569, 0.698),
    borderWidth: 1,
  });

  // Safe rects (#16A34A)
  for (const safe of layout.safeRects) {
    page.drawRectangle({
      x: inToPt(safe.x),
      y: toPdfY(safe.y, safe.h),
      width: inToPt(safe.w),
      height: inToPt(safe.h),
      borderColor: rgb(0.086, 0.639, 0.29),
      borderWidth: 0.75,
      borderDashArray: [4, 3],
    });
  }

  // Spine & hinges (#7C3AED)
  if (layout.spineRect) {
    page.drawRectangle({
      x: inToPt(layout.spineRect.x),
      y: toPdfY(layout.spineRect.y, layout.spineRect.h),
      width: inToPt(layout.spineRect.w),
      height: inToPt(layout.spineRect.h),
      color: rgb(0.95, 0.93, 0.99),
      borderColor: rgb(0.486, 0.227, 0.929),
      borderWidth: 0.85,
    });
  }

  for (const hinge of layout.hingeRects) {
    page.drawRectangle({
      x: inToPt(hinge.x),
      y: toPdfY(hinge.y, hinge.h),
      width: inToPt(hinge.w),
      height: inToPt(hinge.h),
      borderColor: rgb(0.486, 0.227, 0.929),
      borderWidth: 0.5,
      borderDashArray: [2, 2],
    });
  }

  // Barcode exclusion zone (#B45309)
  if (layout.barcodeRect) {
    const bc = layout.barcodeRect;
    page.drawRectangle({
      x: inToPt(bc.x),
      y: toPdfY(bc.y, bc.h),
      width: inToPt(bc.w),
      height: inToPt(bc.h),
      color: rgb(0.99, 0.95, 0.86),
      borderColor: rgb(0.706, 0.325, 0.035),
      borderWidth: 0.9,
    });
    page.drawText('ISBN BARCODE ZONE', {
      x: inToPt(bc.x) + 12,
      y: toPdfY(bc.y, bc.h) + inToPt(bc.h) * 0.54,
      size: 9,
      font: fontBold,
      color: rgb(0.57, 0.25, 0.05),
    });
    page.drawText('2.0 x 1.2 in (keep clear)', {
      x: inToPt(bc.x) + 12,
      y: toPdfY(bc.y, bc.h) + inToPt(bc.h) * 0.34,
      size: 8,
      font: fontReg,
      color: rgb(0.57, 0.25, 0.05),
    });
  }

  // Spec annotations
  const labelX = bleedPt + inToPt(layout.safeMarginIn) + 12;
  const labelY = totalH - bleedPt - inToPt(layout.safeMarginIn) - 24;
  page.drawText('BleedBench Print Guide Template', {
    x: labelX,
    y: labelY,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.09, 0.12),
  });
  page.drawText(
    `Full page (with bleed): ${formatPair(layout.totalWidthIn, layout.totalHeightIn, unit)}`,
    {
      x: labelX,
      y: labelY - 18,
      size: 9.5,
      font: fontReg,
      color: rgb(0.31, 0.35, 0.4),
    }
  );
  page.drawText(
    `Trim size: ${formatPair(layout.trimWidthIn, layout.trimHeightIn, unit)} | Bleed: ${formatDim(layout.bleedIn, unit)}`,
    {
      x: labelX,
      y: labelY - 33,
      size: 9.5,
      font: fontReg,
      color: rgb(0.31, 0.35, 0.4),
    }
  );
  if (layout.spineWidthIn > 0) {
    page.drawText(
      `Spine width: ${formatDim(layout.spineWidthIn, unit)} (${layout.pageCount} pages, ${layout.paperStock})`,
      {
        x: labelX,
        y: labelY - 48,
        size: 9.5,
        font: fontReg,
        color: rgb(0.486, 0.227, 0.929),
      }
    );
  }

  applyLayoutBoxesToPdfPage(page, layout);
  doc.setTitle(`BleedBench Template (${formatPair(layout.totalWidthIn, layout.totalHeightIn, unit)})`);
  doc.setCreator('BleedBench · Ration Workshop');
  return doc.save();
}

/**
 * Browser helper: Mirror-extend a rendered canvas to add missing bleed and export as PDF bytes.
 * Caps raster dimension to maxEdgePx (default 6000) to prevent browser canvas OOM on large posters.
 */
export async function fixCanvasWithMirrorBleed(
  sourceCanvas: HTMLCanvasElement,
  layout: ComputedLayout,
  maxEdgePx = 6000
): Promise<Uint8Array> {
  const targetDpi = Math.min(
    300,
    Math.floor(maxEdgePx / Math.max(layout.totalWidthIn, layout.totalHeightIn))
  );
  const fullW = Math.round(layout.totalWidthIn * targetDpi);
  const fullH = Math.round(layout.totalHeightIn * targetDpi);
  const padX = Math.round(layout.bleedIn * targetDpi);
  const padY = Math.round(layout.bleedIn * targetDpi);
  const innerW = Math.max(1, fullW - padX * 2);
  const innerH = Math.max(1, fullH - padY * 2);

  const innerCanvas = document.createElement('canvas');
  innerCanvas.width = innerW;
  innerCanvas.height = innerH;
  const innerCtx = innerCanvas.getContext('2d');
  if (!innerCtx) throw new Error('Unable to acquire 2D context for mirror bleed.');
  innerCtx.fillStyle = '#FFFFFF';
  innerCtx.fillRect(0, 0, innerW, innerH);
  innerCtx.drawImage(sourceCanvas, 0, 0, innerW, innerH);

  const srcData = innerCtx.getImageData(0, 0, innerW, innerH);
  const padded = mirrorPadRgba(srcData.data, innerW, innerH, padX, padY);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = padded.width;
  outCanvas.height = padded.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Unable to acquire 2D context for padded output.');
  outCtx.putImageData(new ImageData(padded.data, padded.width, padded.height), 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png');
  });
  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  return buildMirrorExtendedPdfFromPng(pngBytes, layout);
}

/**
 * Browser helper: Render a 300 DPI (memory-guarded) blank template PNG blob.
 */
export async function renderBlankTemplatePngBlob(
  layout: ComputedLayout,
  unit: UnitSystem = 'in',
  maxEdgePx = 6000
): Promise<Blob> {
  const dpi = Math.min(
    300,
    Math.floor(maxEdgePx / Math.max(layout.totalWidthIn, layout.totalHeightIn))
  );
  const px = (inches: number) => inches * dpi;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(px(layout.totalWidthIn));
  canvas.height = Math.round(px(layout.totalHeightIn));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire 2D context for template PNG.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer bleed border
  ctx.strokeStyle = '#D92D20';
  ctx.lineWidth = Math.max(2, dpi * 0.015);
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

  // Trim line
  ctx.strokeStyle = '#0891B2';
  ctx.lineWidth = Math.max(2, dpi * 0.012);
  ctx.strokeRect(
    px(layout.trimRect.x),
    px(layout.trimRect.y),
    px(layout.trimRect.w),
    px(layout.trimRect.h)
  );

  // Safe boxes
  ctx.save();
  ctx.strokeStyle = '#16A34A';
  ctx.lineWidth = Math.max(1.5, dpi * 0.01);
  ctx.setLineDash([dpi * 0.06, dpi * 0.04]);
  for (const s of layout.safeRects) {
    ctx.strokeRect(px(s.x), px(s.y), px(s.w), px(s.h));
  }
  ctx.restore();

  // Spine & hinges
  if (layout.spineRect) {
    const sp = layout.spineRect;
    ctx.fillStyle = 'rgba(124, 58, 237, 0.08)';
    ctx.fillRect(px(sp.x), px(sp.y), px(sp.w), px(sp.h));
    ctx.strokeStyle = '#7C3AED';
    ctx.lineWidth = Math.max(1.5, dpi * 0.01);
    ctx.strokeRect(px(sp.x), px(sp.y), px(sp.w), px(sp.h));
  }
  for (const h of layout.hingeRects) {
    ctx.save();
    ctx.strokeStyle = '#7C3AED';
    ctx.setLineDash([dpi * 0.03, dpi * 0.03]);
    ctx.strokeRect(px(h.x), px(h.y), px(h.w), px(h.h));
    ctx.restore();
  }

  // Barcode box
  if (layout.barcodeRect) {
    const bc = layout.barcodeRect;
    ctx.fillStyle = 'rgba(217, 119, 6, 0.18)';
    ctx.fillRect(px(bc.x), px(bc.y), px(bc.w), px(bc.h));
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = Math.max(1.5, dpi * 0.01);
    ctx.strokeRect(px(bc.x), px(bc.y), px(bc.w), px(bc.h));
    ctx.fillStyle = '#92400E';
    ctx.font = `700 ${Math.round(dpi * 0.12)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText('ISBN BARCODE ZONE', px(bc.x + 0.12), px(bc.y + 0.55));
    ctx.font = `400 ${Math.round(dpi * 0.1)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText('2.0 x 1.2 in (keep clear)', px(bc.x + 0.12), px(bc.y + 0.78));
  }

  // Spec label
  const lx = px(layout.bleedIn + layout.safeMarginIn + 0.18);
  const ly = px(layout.bleedIn + layout.safeMarginIn + 0.36);
  ctx.fillStyle = '#14181F';
  ctx.font = `700 ${Math.round(dpi * 0.18)}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillText('BleedBench Print Guide Template', lx, ly);
  ctx.fillStyle = '#4E5865';
  ctx.font = `400 ${Math.round(dpi * 0.12)}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillText(
    `Full size: ${formatPair(layout.totalWidthIn, layout.totalHeightIn, unit)} | Trim: ${formatPair(layout.trimWidthIn, layout.trimHeightIn, unit)}`,
    lx,
    ly + px(0.24)
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Template PNG export failed'))), 'image/png');
  });
}
