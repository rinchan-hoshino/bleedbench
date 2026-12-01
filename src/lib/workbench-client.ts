import * as pdfjsLib from 'pdfjs-dist';
import {
  BASE_PATH,
  type PresetConfig,
} from '../data/presets';
import {
  computeLayout,
  formatDim,
  formatPair,
  inToMm,
  mmToIn,
  ptToIn,
  type BindingType,
  type ComputedLayout,
  type PaperStock,
  type PrintMode,
  type UnitSystem,
} from './specs';
import {
  evaluateGeometry,
  evaluateStandaloneImageDpi,
  generateDefectiveSamplePdf,
  inspectPdfFontsAndColor,
  inspectPdfGeometry,
  inspectPdfPageDpi,
  scanEdgeWhiteSlivers,
  type CheckStatus,
  type PreflightReport,
} from './preflight';
import {
  fixCanvasWithMirrorBleed,
  generateBlankTemplatePdf,
  injectPdfBoxesLossless,
  renderBlankTemplatePngBlob,
} from './fixer';

// Configure local self-hosted PDF.js worker (zero external CDN)
pdfjsLib.GlobalWorkerOptions.workerSrc = `${BASE_PATH}/pdf.worker.min.mjs`;

type ZoomMode = 'fit' | '100' | '200';

interface LayerVisibility {
  bleed: boolean;
  trim: boolean;
  safe: boolean;
  spine: boolean;
  barcode: boolean;
  lowDpi: boolean;
}

interface LoadedDocument {
  kind: 'pdf' | 'image';
  fileName: string;
  pdfBytes?: Uint8Array;
  pdfDoc?: pdfjsLib.PDFDocumentProxy;
  imageEl?: HTMLImageElement;
  pageCount: number;
  pageIndex: number;
  /** High-res offscreen canvas of current page used for white-sliver scanning & mirror fix */
  sourceCanvas: HTMLCanvasElement;
  actualWidthIn: number;
  actualHeightIn: number;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function statusLabel(s: CheckStatus): string {
  if (s === 'pass') return 'Pass';
  if (s === 'warn') return 'Warning';
  return 'Issue detected';
}

function setBadge(el: HTMLElement | null, status: CheckStatus, text?: string) {
  if (!el) return;
  el.className = `status-badge status-${status}`;
  el.textContent = text || statusLabel(status);
}

export function initWorkbench(initialPreset: PresetConfig) {
  // State
  let mode: PrintMode = initialPreset.mode;
  let binding: BindingType = initialPreset.binding;
  let trimWidthIn = initialPreset.trimWidthIn;
  let trimHeightIn = initialPreset.trimHeightIn;
  let pageCount = initialPreset.pageCount;
  let paperStock: PaperStock = initialPreset.paperStock;
  let bleedIn = initialPreset.bleedIn;
  let safeMarginIn = initialPreset.safeMarginIn;
  let unit: UnitSystem = initialPreset.defaultUnit;
  let zoom: ZoomMode = 'fit';

  const layers: LayerVisibility = {
    bleed: true,
    trim: true,
    safe: true,
    spine: true,
    barcode: true,
    lowDpi: true,
  };

  let loaded: LoadedDocument | null = null;
  let currentReport: PreflightReport | null = null;
  let currentLayout: ComputedLayout = computeLayout({
    mode,
    binding,
    trimWidthIn,
    trimHeightIn,
    pageCount,
    paperStock,
    bleedIn,
    safeMarginIn,
  });

  // DOM refs
  const modeBookBtn = document.getElementById('modeBookBtn') as HTMLButtonElement | null;
  const modeFlatBtn = document.getElementById('modeFlatBtn') as HTMLButtonElement | null;
  const unitInBtn = document.getElementById('unitInBtn') as HTMLButtonElement | null;
  const unitMmBtn = document.getElementById('unitMmBtn') as HTMLButtonElement | null;

  const bindingWrap = document.getElementById('bindingWrap');
  const bindingSelect = document.getElementById('bindingSelect') as HTMLSelectElement | null;
  const bookFields = document.getElementById('bookFields');
  const trimWInput = document.getElementById('trimWInput') as HTMLInputElement | null;
  const trimHInput = document.getElementById('trimHInput') as HTMLInputElement | null;
  const trimWLabel = document.getElementById('trimWLabel');
  const trimHLabel = document.getElementById('trimHLabel');
  const bleedLabel = document.getElementById('bleedLabel');
  const bleedInput = document.getElementById('bleedInput') as HTMLInputElement | null;
  const pageCountInput = document.getElementById('pageCountInput') as HTMLInputElement | null;
  const paperStockSelect = document.getElementById('paperStockSelect') as HTMLSelectElement | null;

  const readoutFull = document.getElementById('readoutFull');
  const readoutTrim = document.getElementById('readoutTrim');
  const readoutSpineRow = document.getElementById('readoutSpineRow');
  const readoutSpine = document.getElementById('readoutSpine');
  const readoutBleed = document.getElementById('readoutBleed');

  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('fileInput') as HTMLInputElement | null;
  const loadSampleBtn = document.getElementById('loadSampleBtn') as HTMLButtonElement | null;

  const dlTemplatePdfBtn = document.getElementById('dlTemplatePdfBtn') as HTMLButtonElement | null;
  const dlTemplatePngBtn = document.getElementById('dlTemplatePngBtn') as HTMLButtonElement | null;

  const layerBleed = document.getElementById('layerBleed') as HTMLInputElement | null;
  const layerTrim = document.getElementById('layerTrim') as HTMLInputElement | null;
  const layerSafe = document.getElementById('layerSafe') as HTMLInputElement | null;
  const layerSpine = document.getElementById('layerSpine') as HTMLInputElement | null;
  const layerBarcode = document.getElementById('layerBarcode') as HTMLInputElement | null;
  const layerLowDpi = document.getElementById('layerLowDpi') as HTMLInputElement | null;

  const zoomFitBtn = document.getElementById('zoomFitBtn') as HTMLButtonElement | null;
  const zoom100Btn = document.getElementById('zoom100Btn') as HTMLButtonElement | null;
  const zoom200Btn = document.getElementById('zoom200Btn') as HTMLButtonElement | null;

  const pagePager = document.getElementById('pagePager');
  const prevPageBtn = document.getElementById('prevPageBtn') as HTMLButtonElement | null;
  const nextPageBtn = document.getElementById('nextPageBtn') as HTMLButtonElement | null;
  const pageIndicator = document.getElementById('pageIndicator');

  const stageViewport = document.getElementById('stageViewport');
  const artCanvas = document.getElementById('artCanvas') as HTMLCanvasElement | null;
  const overlayCanvas = document.getElementById('overlayCanvas') as HTMLCanvasElement | null;
  const stageFileLabel = document.getElementById('stageFileLabel');
  const coordReadout = document.getElementById('coordReadout');

  const reportBar = document.getElementById('reportBar');
  const overallBadge = document.getElementById('overallBadge');
  const checkGeomBadge = document.getElementById('checkGeomBadge');
  const checkGeomBody = document.getElementById('checkGeomBody');
  const checkSliverBadge = document.getElementById('checkSliverBadge');
  const checkSliverBody = document.getElementById('checkSliverBody');
  const checkDpiBadge = document.getElementById('checkDpiBadge');
  const checkDpiBody = document.getElementById('checkDpiBody');
  const checkFontBadge = document.getElementById('checkFontBadge');
  const checkFontBody = document.getElementById('checkFontBody');
  const dpiTableWrap = document.getElementById('dpiTableWrap');
  const dpiTableBody = document.getElementById('dpiTableBody');

  const fixMirrorBtn = document.getElementById('fixMirrorBtn') as HTMLButtonElement | null;
  const fixBoxesBtn = document.getElementById('fixBoxesBtn') as HTMLButtonElement | null;
  const fixStatus = document.getElementById('fixStatus');

  // Helper to sync form fields from state
  function syncInputsFromState() {
    modeBookBtn?.setAttribute('aria-pressed', String(mode === 'book-cover'));
    modeFlatBtn?.setAttribute('aria-pressed', String(mode === 'flat-print'));
    unitInBtn?.setAttribute('aria-pressed', String(unit === 'in'));
    unitMmBtn?.setAttribute('aria-pressed', String(unit === 'mm'));

    bindingWrap?.classList.toggle('hidden', mode === 'flat-print');
    bookFields?.classList.toggle('hidden', mode === 'flat-print');
    readoutSpineRow?.classList.toggle('hidden', mode === 'flat-print');

    if (bindingSelect && mode === 'book-cover') {
      bindingSelect.value = binding;
    }
    if (paperStockSelect) {
      paperStockSelect.value = paperStock;
    }
    if (pageCountInput) {
      pageCountInput.value = String(pageCount);
    }

    const uSuffix = unit === 'mm' ? 'mm' : 'in';
    if (trimWLabel) trimWLabel.textContent = `Trim width (${uSuffix})`;
    if (trimHLabel) trimHLabel.textContent = `Trim height (${uSuffix})`;
    if (bleedLabel) bleedLabel.textContent = `Bleed / wrap (${uSuffix})`;

    if (trimWInput) {
      trimWInput.value = unit === 'mm' ? inToMm(trimWidthIn).toFixed(1) : trimWidthIn.toFixed(3).replace(/\.?0+$/, '');
    }
    if (trimHInput) {
      trimHInput.value = unit === 'mm' ? inToMm(trimHeightIn).toFixed(1) : trimHeightIn.toFixed(3).replace(/\.?0+$/, '');
    }
    if (bleedInput) {
      bleedInput.value = unit === 'mm' ? inToMm(bleedIn).toFixed(2) : bleedIn.toFixed(3).replace(/\.?0+$/, '');
    }
  }

  function recomputeLayout() {
    currentLayout = computeLayout({
      mode,
      binding: mode === 'flat-print' ? 'flat' : binding,
      trimWidthIn,
      trimHeightIn,
      pageCount,
      paperStock,
      bleedIn,
      safeMarginIn,
    });

    if (readoutFull) {
      readoutFull.textContent = formatPair(currentLayout.totalWidthIn, currentLayout.totalHeightIn, unit);
    }
    if (readoutTrim) {
      readoutTrim.textContent = formatPair(currentLayout.trimWidthIn, currentLayout.trimHeightIn, unit);
    }
    if (readoutSpine) {
      readoutSpine.textContent = formatDim(currentLayout.spineWidthIn, unit);
    }
    if (readoutBleed) {
      readoutBleed.textContent = formatDim(currentLayout.bleedIn, unit);
    }
  }

  function computeDisplayScale(): number {
    const viewW = Math.max(280, (stageViewport?.clientWidth || 720) - 44);
    const viewH = Math.max(260, (stageViewport?.clientHeight || 480) - 44);
    const fitPxPerIn = Math.min(
      viewW / currentLayout.totalWidthIn,
      viewH / currentLayout.totalHeightIn
    );
    if (zoom === 'fit') return Math.max(16, Math.min(180, fitPxPerIn));
    if (zoom === '100') return 96;
    return 192;
  }

  function renderStage() {
    if (!artCanvas || !overlayCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxPerIn = computeDisplayScale();
    const cssW = Math.max(120, Math.round(currentLayout.totalWidthIn * pxPerIn));
    const cssH = Math.max(100, Math.round(currentLayout.totalHeightIn * pxPerIn));

    artCanvas.style.width = `${cssW}px`;
    artCanvas.style.height = `${cssH}px`;
    artCanvas.width = Math.round(cssW * dpr);
    artCanvas.height = Math.round(cssH * dpr);

    overlayCanvas.style.width = `${cssW}px`;
    overlayCanvas.style.height = `${cssH}px`;
    overlayCanvas.width = Math.round(cssW * dpr);
    overlayCanvas.height = Math.round(cssH * dpr);

    const aCtx = artCanvas.getContext('2d');
    if (aCtx) {
      aCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      aCtx.fillStyle = '#FFFFFF';
      aCtx.fillRect(0, 0, cssW, cssH);

      if (loaded) {
        // Draw artwork centered at its actual physical size relative to the target bleed sheet
        const artW = loaded.actualWidthIn * pxPerIn;
        const artH = loaded.actualHeightIn * pxPerIn;
        const offsetX = (cssW - artW) / 2;
        const offsetY = (cssH - artH) / 2;

        // Subtle hatch outside actual artwork if undersized (visualizes missing bleed clearly)
        if (offsetX > 1 || offsetY > 1) {
          aCtx.fillStyle = '#FEF2F2';
          aCtx.fillRect(0, 0, cssW, cssH);
        }
        aCtx.drawImage(loaded.sourceCanvas, offsetX, offsetY, artW, artH);
      } else {
        // Blank guide sheet preview (centered on front cover if book spread, else page center)
        aCtx.fillStyle = '#FFFFFF';
        aCtx.fillRect(0, 0, cssW, cssH);
        const cx = currentLayout.spineRect
          ? (currentLayout.spineRect.x + currentLayout.spineRect.w + currentLayout.trimWidthIn / 2) * pxPerIn
          : cssW / 2;
        const cy = cssH / 2;
        aCtx.fillStyle = '#14181F';
        aCtx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
        aCtx.textAlign = 'center';
        aCtx.fillText(
          `${formatPair(currentLayout.totalWidthIn, currentLayout.totalHeightIn, unit)}`,
          cx,
          cy - 6
        );
        aCtx.fillStyle = '#4E5865';
        aCtx.font = '400 12px -apple-system, BlinkMacSystemFont, sans-serif';
        aCtx.fillText('Drop a PDF or image to inspect', cx, cy + 14);
      }
    }

    drawOverlay(pxPerIn, dpr, cssW, cssH);
  }

  function drawOverlay(pxPerIn: number, dpr: number, cssW: number, cssH: number) {
    if (!overlayCanvas) return;
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const p = (inches: number) => inches * pxPerIn;

    // 1. Bleed outer edge (#D92D20)
    if (layers.bleed) {
      ctx.strokeStyle = '#D92D20';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, cssW - 2, cssH - 2);
    }

    // 2. Trim line (#0891B2)
    if (layers.trim) {
      const t = currentLayout.trimRect;
      ctx.strokeStyle = '#0891B2';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p(t.x), p(t.y), p(t.w), p(t.h));
    }

    // 3. Safe margin (#16A34A)
    if (layers.safe) {
      ctx.save();
      ctx.strokeStyle = '#16A34A';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      for (const s of currentLayout.safeRects) {
        ctx.strokeRect(p(s.x), p(s.y), p(s.w), p(s.h));
      }
      if (currentLayout.spineSafeRect) {
        const ss = currentLayout.spineSafeRect;
        ctx.strokeRect(p(ss.x), p(ss.y), p(ss.w), p(ss.h));
      }
      ctx.restore();
    }

    // 4. Spine & hinge bands (#7C3AED)
    if (layers.spine && currentLayout.spineRect) {
      const sp = currentLayout.spineRect;
      ctx.fillStyle = 'rgba(124, 58, 237, 0.10)';
      ctx.fillRect(p(sp.x), p(sp.y), p(sp.w), p(sp.h));
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(p(sp.x), p(sp.y), p(sp.w), p(sp.h));

      for (const h of currentLayout.hingeRects) {
        ctx.save();
        ctx.strokeStyle = '#7C3AED';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(p(h.x), p(h.y), p(h.w), p(h.h));
        ctx.restore();
      }
    }

    // 5. KDP Barcode exclusion zone
    if (layers.barcode && currentLayout.barcodeRect) {
      const bc = currentLayout.barcodeRect;
      ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
      ctx.fillRect(p(bc.x), p(bc.y), p(bc.w), p(bc.h));
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(p(bc.x), p(bc.y), p(bc.w), p(bc.h));
      if (p(bc.w) >= 68) {
        ctx.fillStyle = '#92400E';
        ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ISBN zone', p(bc.x + bc.w / 2), p(bc.y + bc.h / 2 + 4));
      }
    }

    // 6. White-edge sliver highlights
    if (currentReport && currentReport.whiteSliver.flaggedEdges.length > 0 && loaded) {
      const bPx = Math.max(4, p(currentLayout.bleedIn));
      ctx.fillStyle = 'rgba(217, 45, 32, 0.22)';
      for (const edge of currentReport.whiteSliver.flaggedEdges) {
        if (edge === 'top') ctx.fillRect(0, 0, cssW, bPx);
        if (edge === 'bottom') ctx.fillRect(0, cssH - bPx, cssW, bPx);
        if (edge === 'left') ctx.fillRect(0, 0, bPx, cssH);
        if (edge === 'right') ctx.fillRect(cssW - bPx, 0, bPx, cssH);
      }
    }

    // 7. Low-DPI image bounding boxes
    if (layers.lowDpi && currentReport && loaded) {
      const artW = loaded.actualWidthIn * pxPerIn;
      const artH = loaded.actualHeightIn * pxPerIn;
      const offsetX = (cssW - artW) / 2;
      const offsetY = (cssH - artH) / 2;

      for (const img of currentReport.dpi.images) {
        if (!img.isLowDpi) continue;
        const rx = offsetX + p(img.bboxIn.x);
        const ry = offsetY + p(img.bboxIn.y);
        const rw = Math.max(8, p(img.bboxIn.w));
        const rh = Math.max(8, p(img.bboxIn.h));

        ctx.fillStyle = 'rgba(217, 45, 32, 0.16)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#D92D20';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);

        const tag = `${img.effectiveDpi} DPI`;
        ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
        const tw = ctx.measureText(tag).width + 10;
        const th = 18;
        ctx.fillStyle = '#D92D20';
        ctx.fillRect(rx, Math.max(0, ry - th), tw, th);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.fillText(tag, rx + 5, Math.max(13, ry - 5));
      }
    }
  }

  function renderReportUI(report: PreflightReport | null) {
    if (!reportBar) return;
    if (!report) {
      reportBar.classList.add('hidden');
      return;
    }
    reportBar.classList.remove('hidden');

    setBadge(overallBadge, report.overallStatus);
    setBadge(checkGeomBadge, report.geometry.status);
    if (checkGeomBody) checkGeomBody.textContent = report.geometry.summary;

    setBadge(checkSliverBadge, report.whiteSliver.status);
    if (checkSliverBody) checkSliverBody.textContent = report.whiteSliver.summary;

    setBadge(checkDpiBadge, report.dpi.status);
    if (checkDpiBody) checkDpiBody.textContent = report.dpi.summary;

    setBadge(checkFontBadge, report.fontsAndColor.status);
    if (checkFontBody) {
      checkFontBody.textContent = `${report.fontsAndColor.summary} ${report.fontsAndColor.colorHint}`;
    }

    // DPI detail table
    if (dpiTableWrap && dpiTableBody) {
      if (report.dpi.images.length > 0) {
        dpiTableWrap.classList.remove('hidden');
        dpiTableBody.innerHTML = report.dpi.images
          .map((img) => {
            const cls = img.isCriticalDpi
              ? 'status-fail'
              : img.isLowDpi
                ? 'status-warn'
                : 'status-pass';
            const label = img.isLowDpi ? `${img.effectiveDpi} DPI (Low)` : `${img.effectiveDpi} DPI`;
            return `<tr>
              <td>${img.name}</td>
              <td class="num">${img.pixelWidth} × ${img.pixelHeight} px</td>
              <td class="num">${formatPair(img.drawnWidthIn, img.drawnHeightIn, unit)}</td>
              <td class="num"><span class="status-badge ${cls}">${label}</span></td>
            </tr>`;
          })
          .join('');
      } else {
        dpiTableWrap.classList.add('hidden');
        dpiTableBody.innerHTML = '';
      }
    }

    // Enable/disable fix buttons appropriately
    if (fixMirrorBtn) {
      fixMirrorBtn.disabled = !loaded;
    }
    if (fixBoxesBtn) {
      fixBoxesBtn.disabled = !loaded || loaded.kind !== 'pdf';
    }
  }

  async function runPreflightOnLoaded() {
    if (!loaded) {
      currentReport = null;
      renderReportUI(null);
      renderStage();
      return;
    }

    const srcW = loaded.sourceCanvas.width;
    const srcH = loaded.sourceCanvas.height;
    const ctx = loaded.sourceCanvas.getContext('2d');
    const imgData = ctx ? ctx.getImageData(0, 0, srcW, srcH) : null;

    const pxPerInX = srcW / Math.max(0.1, loaded.actualWidthIn);
    const pxPerInY = srcH / Math.max(0.1, loaded.actualHeightIn);
    const bleedPxX = currentLayout.bleedIn * pxPerInX;
    const bleedPxY = currentLayout.bleedIn * pxPerInY;

    const whiteSliver = imgData
      ? scanEdgeWhiteSlivers(imgData.data, srcW, srcH, bleedPxX, bleedPxY)
      : {
          status: 'pass' as CheckStatus,
          summary: 'Edge scan unavailable.',
          innerWhiteRatio: 0,
          edges: [],
          flaggedEdges: [],
        };

    let geometry;
    let dpi;
    let fontsAndColor;

    if (loaded.kind === 'pdf' && loaded.pdfBytes && loaded.pdfDoc) {
      geometry = await inspectPdfGeometry(loaded.pdfBytes, currentLayout, loaded.pageIndex);
      const pdfPage = await loaded.pdfDoc.getPage(loaded.pageIndex + 1);
      dpi = await inspectPdfPageDpi(pdfPage as unknown as Parameters<typeof inspectPdfPageDpi>[0], {
        save: pdfjsLib.OPS.save,
        restore: pdfjsLib.OPS.restore,
        transform: pdfjsLib.OPS.transform,
        paintImageXObject: pdfjsLib.OPS.paintImageXObject,
        paintInlineImageXObject: pdfjsLib.OPS.paintInlineImageXObject,
        paintImageXObjectRepeat: pdfjsLib.OPS.paintImageXObjectRepeat,
      });
      fontsAndColor = await inspectPdfFontsAndColor(loaded.pdfBytes, loaded.pageIndex);
    } else {
      geometry = evaluateGeometry(loaded.actualWidthIn, loaded.actualHeightIn, currentLayout, {
        mediaBox: { x: 0, y: 0, width: loaded.actualWidthIn * 72, height: loaded.actualHeightIn * 72 },
        cropBox: null,
        bleedBox: null,
        trimBox: null,
        hasExplicitBleedBox: false,
        hasExplicitTrimBox: false,
        pageCount: 1,
      });
      dpi = evaluateStandaloneImageDpi(srcW, srcH, currentLayout, loaded.fileName);
      fontsAndColor = {
        status: 'pass' as CheckStatus,
        summary: 'Raster image file (no unembedded PDF fonts).',
        fontsDetected: 0,
        unembeddedFonts: [],
        colorHint: 'Browser-decoded sRGB bitmap.',
      };
    }

    const statuses = [geometry.status, whiteSliver.status, dpi.status, fontsAndColor.status];
    const overallStatus: CheckStatus = statuses.includes('fail')
      ? 'fail'
      : statuses.includes('warn')
        ? 'warn'
        : 'pass';

    currentReport = {
      fileName: loaded.fileName,
      fileKind: loaded.kind,
      pageIndex: loaded.pageIndex,
      pageCount: loaded.pageCount,
      geometry,
      whiteSliver,
      dpi,
      fontsAndColor,
      overallStatus,
    };

    if (stageFileLabel) {
      stageFileLabel.textContent = `${loaded.fileName} (${formatPair(loaded.actualWidthIn, loaded.actualHeightIn, unit)})`;
    }
    if (pagePager && pageIndicator) {
      pagePager.classList.toggle('hidden', loaded.pageCount <= 1);
      pageIndicator.textContent = `Page ${loaded.pageIndex + 1} / ${loaded.pageCount}`;
    }

    renderReportUI(currentReport);
    renderStage();
  }

  async function renderPdfPageToSourceCanvas(pdfDoc: pdfjsLib.PDFDocumentProxy, pageIndex: number) {
    const page = await pdfDoc.getPage(pageIndex + 1);
    const vp1 = page.getViewport({ scale: 1 });
    const actualWidthIn = ptToIn(vp1.width);
    const actualHeightIn = ptToIn(vp1.height);

    // Render at ~200 DPI (capped at 3600 px) for crisp display, accurate white-edge scan, and resolved XObjects
    const maxDim = Math.max(vp1.width, vp1.height);
    const renderScale = Math.min(200 / 72, 3600 / Math.max(1, maxDim));
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create 2D canvas context');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return { canvas, actualWidthIn, actualHeightIn };
  }

  async function loadPdfBytes(bytes: Uint8Array, fileName: string) {
    if (fixStatus) fixStatus.textContent = '';
    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    const pdfDoc = await loadingTask.promise;
    const { canvas, actualWidthIn, actualHeightIn } = await renderPdfPageToSourceCanvas(pdfDoc, 0);

    loaded = {
      kind: 'pdf',
      fileName,
      pdfBytes: bytes,
      pdfDoc,
      pageCount: pdfDoc.numPages,
      pageIndex: 0,
      sourceCanvas: canvas,
      actualWidthIn,
      actualHeightIn,
    };

    await runPreflightOnLoaded();
  }

  async function loadImageFile(file: File) {
    if (fixStatus) fixStatus.textContent = '';
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create 2D canvas context');
      ctx.drawImage(img, 0, 0);

      // Assume 300 DPI physical size for standalone raster images
      const actualWidthIn = img.naturalWidth / 300;
      const actualHeightIn = img.naturalHeight / 300;

      loaded = {
        kind: 'image',
        fileName: file.name,
        imageEl: img,
        pageCount: 1,
        pageIndex: 0,
        sourceCanvas: canvas,
        actualWidthIn,
        actualHeightIn,
      };
      await runPreflightOnLoaded();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function handleFile(file: File) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
      const buf = await file.arrayBuffer();
      await loadPdfBytes(new Uint8Array(buf), file.name);
    } else if (
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp)$/i.test(lower)
    ) {
      await loadImageFile(file);
    }
  }

  // Event bindings
  modeBookBtn?.addEventListener('click', () => {
    mode = 'book-cover';
    if (binding === 'flat') binding = 'kdp-paperback';
    bleedIn = binding === 'kdp-hardcover' ? 0.591 : binding === 'ingramspark-hardcover' ? 0.625 : 0.125;
    syncInputsFromState();
    recomputeLayout();
    void runPreflightOnLoaded();
  });

  modeFlatBtn?.addEventListener('click', () => {
    mode = 'flat-print';
    bleedIn = 0.125;
    syncInputsFromState();
    recomputeLayout();
    void runPreflightOnLoaded();
  });

  unitInBtn?.addEventListener('click', () => {
    unit = 'in';
    syncInputsFromState();
    recomputeLayout();
    renderReportUI(currentReport);
    renderStage();
  });

  unitMmBtn?.addEventListener('click', () => {
    unit = 'mm';
    syncInputsFromState();
    recomputeLayout();
    renderReportUI(currentReport);
    renderStage();
  });

  bindingSelect?.addEventListener('change', () => {
    binding = bindingSelect.value as BindingType;
    bleedIn = binding === 'kdp-hardcover' ? 0.591 : binding === 'ingramspark-hardcover' ? 0.625 : 0.125;
    safeMarginIn = binding === 'kdp-hardcover' ? 0.394 : binding === 'ingramspark-hardcover' ? 0.5 : 0.125;
    syncInputsFromState();
    recomputeLayout();
    void runPreflightOnLoaded();
  });

  const onSpecNumberChange = () => {
    const wRaw = parseFloat(trimWInput?.value || '6');
    const hRaw = parseFloat(trimHInput?.value || '9');
    const bRaw = parseFloat(bleedInput?.value || '0.125');
    const pRaw = parseInt(pageCountInput?.value || '200', 10);

    if (Number.isFinite(wRaw) && wRaw > 0) {
      trimWidthIn = unit === 'mm' ? mmToIn(wRaw) : wRaw;
    }
    if (Number.isFinite(hRaw) && hRaw > 0) {
      trimHeightIn = unit === 'mm' ? mmToIn(hRaw) : hRaw;
    }
    if (Number.isFinite(bRaw) && bRaw >= 0) {
      bleedIn = unit === 'mm' ? mmToIn(bRaw) : bRaw;
    }
    if (Number.isFinite(pRaw) && pRaw >= 24) {
      pageCount = Math.min(828, pRaw);
    }
    recomputeLayout();
    void runPreflightOnLoaded();
  };

  trimWInput?.addEventListener('input', onSpecNumberChange);
  trimHInput?.addEventListener('input', onSpecNumberChange);
  bleedInput?.addEventListener('input', onSpecNumberChange);
  pageCountInput?.addEventListener('input', onSpecNumberChange);

  paperStockSelect?.addEventListener('change', () => {
    paperStock = paperStockSelect.value as PaperStock;
    recomputeLayout();
    void runPreflightOnLoaded();
  });

  // Dropzone & file input
  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) void handleFile(f);
  });
  fileInput?.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    if (f) void handleFile(f);
  });

  // One-click defective sample PDF
  loadSampleBtn?.addEventListener('click', async () => {
    if (!loadSampleBtn) return;
    loadSampleBtn.disabled = true;
    const prevText = loadSampleBtn.textContent;
    loadSampleBtn.textContent = 'Generating sample PDF...';
    try {
      // Align spec to the sample cover (6x9" 200-page Cream KDP Paperback)
      mode = 'book-cover';
      binding = 'kdp-paperback';
      trimWidthIn = 6;
      trimHeightIn = 9;
      pageCount = 200;
      paperStock = 'cream';
      bleedIn = 0.125;
      safeMarginIn = 0.125;
      syncInputsFromState();
      recomputeLayout();

      const bytes = await generateDefectiveSamplePdf();
      await loadPdfBytes(bytes, 'sample-defective-kdp-6x9-200p-cream.pdf');
    } finally {
      loadSampleBtn.disabled = false;
      loadSampleBtn.textContent = prevText;
    }
  });

  // Layer toggles
  const bindLayer = (el: HTMLInputElement | null, key: keyof LayerVisibility) => {
    el?.addEventListener('change', () => {
      layers[key] = el.checked;
      renderStage();
    });
  };
  bindLayer(layerBleed, 'bleed');
  bindLayer(layerTrim, 'trim');
  bindLayer(layerSafe, 'safe');
  bindLayer(layerSpine, 'spine');
  bindLayer(layerBarcode, 'barcode');
  bindLayer(layerLowDpi, 'lowDpi');

  // Zoom segmented controls
  const setZoom = (z: ZoomMode) => {
    zoom = z;
    zoomFitBtn?.setAttribute('aria-pressed', String(z === 'fit'));
    zoom100Btn?.setAttribute('aria-pressed', String(z === '100'));
    zoom200Btn?.setAttribute('aria-pressed', String(z === '200'));
    renderStage();
  };
  zoomFitBtn?.addEventListener('click', () => setZoom('fit'));
  zoom100Btn?.addEventListener('click', () => setZoom('100'));
  zoom200Btn?.addEventListener('click', () => setZoom('200'));

  // Multi-page PDF navigation
  const switchPdfPage = async (delta: number) => {
    if (!loaded || loaded.kind !== 'pdf' || !loaded.pdfDoc) return;
    const next = Math.max(0, Math.min(loaded.pageCount - 1, loaded.pageIndex + delta));
    if (next === loaded.pageIndex) return;
    loaded.pageIndex = next;
    const rendered = await renderPdfPageToSourceCanvas(loaded.pdfDoc, next);
    loaded.sourceCanvas = rendered.canvas;
    loaded.actualWidthIn = rendered.actualWidthIn;
    loaded.actualHeightIn = rendered.actualHeightIn;
    await runPreflightOnLoaded();
  };
  prevPageBtn?.addEventListener('click', () => void switchPdfPage(-1));
  nextPageBtn?.addEventListener('click', () => void switchPdfPage(1));

  // Cursor coordinate readout relative to Trim Line
  artCanvas?.addEventListener('mousemove', (e) => {
    if (!coordReadout || !artCanvas) return;
    const rect = artCanvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const xFromTrimIn = relX * currentLayout.totalWidthIn - currentLayout.trimRect.x;
    const yFromTrimIn = relY * currentLayout.totalHeightIn - currentLayout.trimRect.y;
    const xStr = unit === 'mm' ? `${inToMm(xFromTrimIn).toFixed(1)} mm` : `${xFromTrimIn.toFixed(3)} in`;
    const yStr = unit === 'mm' ? `${inToMm(yFromTrimIn).toFixed(1)} mm` : `${yFromTrimIn.toFixed(3)} in`;
    coordReadout.textContent = `Trim offset: X ${xStr}, Y ${yStr}`;
  });
  artCanvas?.addEventListener('mouseleave', () => {
    if (coordReadout) coordReadout.textContent = 'Hover canvas for trim-relative coordinates';
  });

  // Fix 1: Mirror-extend missing bleed & set PDF boxes
  fixMirrorBtn?.addEventListener('click', async () => {
    if (!loaded || !fixMirrorBtn) return;
    fixMirrorBtn.disabled = true;
    if (fixStatus) fixStatus.textContent = 'Building mirror-extended 300 DPI PDF...';
    try {
      const fixedBytes = await fixCanvasWithMirrorBleed(loaded.sourceCanvas, currentLayout);
      const outName = loaded.fileName.replace(/\.(pdf|png|jpe?g|webp)$/i, '') + '-bleed-fixed.pdf';
      downloadBlob(new Blob([fixedBytes], { type: 'application/pdf' }), outName);
      if (fixStatus) {
        fixStatus.textContent = `Downloaded ${outName} with exact MediaBox, BleedBox, and TrimBox.`;
      }
      // Also reload the fixed PDF right into the workbench so the user immediately sees it pass!
      await loadPdfBytes(fixedBytes, outName);
    } catch (err) {
      if (fixStatus) {
        fixStatus.textContent = `Export failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    } finally {
      fixMirrorBtn.disabled = false;
    }
  });

  // Fix 2: Vector-lossless TrimBox & BleedBox injection
  fixBoxesBtn?.addEventListener('click', async () => {
    if (!loaded || loaded.kind !== 'pdf' || !loaded.pdfBytes || !fixBoxesBtn) return;
    fixBoxesBtn.disabled = true;
    if (fixStatus) fixStatus.textContent = 'Injecting TrimBox & BleedBox losslessly...';
    try {
      const fixedBytes = await injectPdfBoxesLossless(loaded.pdfBytes, currentLayout);
      const outName = loaded.fileName.replace(/\.pdf$/i, '') + '-boxes-fixed.pdf';
      downloadBlob(new Blob([fixedBytes], { type: 'application/pdf' }), outName);
      if (fixStatus) {
        fixStatus.textContent = `Downloaded lossless ${outName} with exact TrimBox and BleedBox.`;
      }
      await loadPdfBytes(fixedBytes, outName);
    } catch (err) {
      if (fixStatus) {
        fixStatus.textContent = `Box injection failed: ${err instanceof Error ? err.message : String(err)}`;
      }
    } finally {
      fixBoxesBtn.disabled = false;
    }
  });

  // Blank Guide Template downloads
  dlTemplatePdfBtn?.addEventListener('click', async () => {
    const bytes = await generateBlankTemplatePdf(currentLayout, unit);
    const slug = `${currentLayout.trimWidthIn}x${currentLayout.trimHeightIn}`.replace(/\./g, '_');
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `bleedbench-template-${slug}.pdf`);
  });

  dlTemplatePngBtn?.addEventListener('click', async () => {
    const blob = await renderBlankTemplatePngBlob(currentLayout, unit);
    const slug = `${currentLayout.trimWidthIn}x${currentLayout.trimHeightIn}`.replace(/\./g, '_');
    downloadBlob(blob, `bleedbench-template-${slug}-300dpi.png`);
  });

  // Resize listener for Fit zoom
  window.addEventListener('resize', () => {
    if (zoom === 'fit') renderStage();
  });

  // Initial render
  syncInputsFromState();
  recomputeLayout();
  renderStage();
}
