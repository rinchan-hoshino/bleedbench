import type { BindingType, PaperStock, PrintMode, UnitSystem } from '../lib/specs';

export const SITE_ORIGIN = 'https://rinchan-hoshino.github.io';
export const BASE_PATH = '/bleedbench';

export function withBase(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${clean}`;
}

export interface PresetConfig {
  id: string;
  route: string;
  category: 'core' | 'kdp' | 'ingramspark' | 'print';
  slug: string;
  navLabel?: string;
  shortLabel: string;
  h1: string;
  subtitle: string;
  title: string;
  description: string;
  mode: PrintMode;
  binding: BindingType;
  trimWidthIn: number;
  trimHeightIn: number;
  pageCount: number;
  paperStock: PaperStock;
  bleedIn: number;
  safeMarginIn: number;
  defaultUnit: UnitSystem;
  exportTip: string;
  faqs: { q: string; a: string }[];
}

const KDP_COMMON_FAQ = (sizeLabel: string, isHardcover: boolean) => [
  {
    q: `Does Amazon KDP require bleed on a ${sizeLabel} ${isHardcover ? 'hardcover' : 'paperback'} cover?`,
    a: isHardcover
      ? `Yes. KDP Case Laminate hardcovers require a 0.591 in (15 mm) wrap margin around all four outer edges, plus hinge and board overhang allowances built into the full cover spread.`
      : `Yes. Every KDP paperback cover requires 0.125 in (3.175 mm) of bleed past the top, bottom, and outside trim edges so minor guillotine shifts never leave a white sliver.`,
  },
  {
    q: 'Why does KDP reject covers exported from Canva or Word?',
    a: 'Canva and Word often export the net trim spread without the extra 0.125 in outer bleed or without explicit PDF TrimBox and BleedBox metadata. Use BleedBench to mirror-extend missing bleed or inject boxes locally in your browser.',
  },
  {
    q: 'Are my book cover PDFs uploaded to a server?',
    a: 'No. Every geometry check, CTM effective DPI scan, white-edge scan, and PDF repair runs locally inside your browser tab with zero file uploads.',
  },
];

const FLAT_PRINT_FAQ = (label: string, bleedLabel: string) => [
  {
    q: `How much bleed should I add for a ${label}?`,
    a: `Standard commercial printers expect ${bleedLabel} of bleed on every edge, with text and logos kept inside the green safe margin.`,
  },
  {
    q: 'How does BleedBench check real image DPI inside a PDF?',
    a: 'It walks the PDF operator stream, tracks the transformation matrix stack (CTM), and divides each embedded image native pixel size by its actual drawn inches on the page. Anything under 300 DPI is flagged directly on the canvas.',
  },
  {
    q: 'Does my artwork leave my device?',
    a: 'Never. All rendering, pixel scanning, and PDF export happen in memory inside your browser.',
  },
];

export const CORE_PRESETS: PresetConfig[] = [
  {
    id: 'home',
    route: '/',
    category: 'core',
    slug: '',
    navLabel: 'Workbench',
    shortLabel: '6 × 9 in KDP Paperback',
    h1: 'Local print bleed, spine, and 300 DPI PDF preflight',
    subtitle:
      'Inspect KDP covers, IngramSpark wraps, and flat print PDFs directly in your browser. Detect missing bleed, white edges, and low-DPI images, then mirror-extend or inject PDF boxes with zero uploads.',
    title: 'BleedBench | Local Print Bleed, KDP Spine & 300 DPI PDF Preflight',
    description:
      'Free browser-based prepress workbench for Amazon KDP, IngramSpark, and commercial print. Check bleed, spine width, real CTM image DPI, and fix missing bleed locally.',
    mode: 'book-cover',
    binding: 'kdp-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'cream',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'In Canva, enable Print Bleed before exporting PDF Print. In InDesign, set 0.125 in bleed on all sides and enable Use Document Bleed Settings in the PDF export dialog.',
    faqs: KDP_COMMON_FAQ('6 × 9 in', false),
  },
  {
    id: 'kdp-cover-calculator',
    route: '/kdp-cover-calculator/',
    category: 'core',
    slug: 'kdp-cover-calculator',
    navLabel: 'KDP Cover',
    shortLabel: 'KDP Cover Calculator',
    h1: 'Amazon KDP cover & spine size calculator',
    subtitle:
      'Calculate exact KDP paperback and hardcover full-wrap dimensions by trim size, page count, and paper stock, then verify your PDF cover or download a blank guide template.',
    title: 'KDP Cover Calculator & Spine Width Generator | BleedBench',
    description:
      'Calculate exact Amazon KDP paperback and hardcover cover dimensions, spine width, barcode zone, and download 300 DPI PNG or vector PDF guide templates.',
    mode: 'book-cover',
    binding: 'kdp-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'white',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'KDP requires at least 79 pages for spine text on paperbacks and 75 pages on hardcovers. Leave 0.0625 in clearance on both sides of spine lettering.',
    faqs: KDP_COMMON_FAQ('KDP', false),
  },
  {
    id: 'pdf-dpi-checker',
    route: '/pdf-dpi-checker/',
    category: 'core',
    slug: 'pdf-dpi-checker',
    navLabel: 'PDF DPI',
    shortLabel: 'PDF DPI Checker',
    h1: 'PDF effective print DPI checker (300 DPI radar)',
    subtitle:
      'Measure the true print resolution of every raster image embedded inside a PDF using its CTM placement matrix. Highlight any image under 300 DPI directly on the page.',
    title: 'PDF DPI Checker · Real CTM Effective Image Resolution Radar | BleedBench',
    description:
      'Check the true print DPI of every image inside a PDF locally in your browser. Uses PDF transformation matrix tracking to catch upscaled low-res graphics under 300 DPI.',
    mode: 'flat-print',
    binding: 'flat',
    trimWidthIn: 8.5,
    trimHeightIn: 11,
    pageCount: 1,
    paperStock: 'white',
    bleedIn: 0.125,
    safeMarginIn: 0.25,
    defaultUnit: 'in',
    exportTip:
      'A 1200 px photo looks sharp on screen, but stretched across an 8 in cover it drops to 150 DPI. Always check effective DPI at the final placed print dimensions.',
    faqs: FLAT_PRINT_FAQ('print PDF', '0.125 in (3.175 mm)'),
  },
  {
    id: 'canva-kdp-bleed-fix',
    route: '/canva-kdp-bleed-fix/',
    category: 'core',
    slug: 'canva-kdp-bleed-fix',
    navLabel: 'Canva Bleed Fix',
    shortLabel: 'Canva KDP Bleed Fix',
    h1: 'Fix Canva PDF missing bleed for Amazon KDP',
    subtitle:
      'Did KDP reject your Canva cover for missing 0.125 in bleed or white edges? Drop your PDF here to mirror-extend all four outer margins and write exact TrimBox and BleedBox metadata.',
    title: 'Fix Canva PDF Missing Bleed for KDP · Local Mirror-Extend Tool | BleedBench',
    description:
      'Fix Amazon KDP bleed rejections on Canva and Word PDFs in one click. Mirror-extend outer artwork by 0.125 in and write exact PDF TrimBox and BleedBox locally.',
    mode: 'book-cover',
    binding: 'kdp-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'cream',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'Canva free exports often output the net trim width without outer bleed. BleedBench mirrors your outermost edge pixels outward so dark backgrounds never leave white trim slivers.',
    faqs: KDP_COMMON_FAQ('Canva KDP', false),
  },
  {
    id: 'pdf-trimbox-bleedbox-fixer',
    route: '/pdf-trimbox-bleedbox-fixer/',
    category: 'core',
    slug: 'pdf-trimbox-bleedbox-fixer',
    navLabel: 'PDF Boxes',
    shortLabel: 'TrimBox & BleedBox Fixer',
    h1: 'Lossless PDF TrimBox and BleedBox metadata fixer',
    subtitle:
      'When your PDF already has the right outer dimensions but your printer flags missing TrimBox or BleedBox definitions, inject exact PDF boxes without rasterizing vector fonts or paths.',
    title: 'PDF TrimBox & BleedBox Fixer · Vector-Lossless Local Tool | BleedBench',
    description:
      'Inspect and losslessly inject PDF TrimBox and BleedBox metadata in your browser. Keeps vector text, curves, and embedded images untouched.',
    mode: 'flat-print',
    binding: 'flat',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 1,
    paperStock: 'white',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'Preflight engines at IngramSpark and offset print shops read TrimBox for guillotine coordinates and BleedBox for artwork extent. MediaBox alone can trigger automated warnings.',
    faqs: FLAT_PRINT_FAQ('PDF with bleed', '0.125 in (3.175 mm)'),
  },
  {
    id: 'sticker-bleed-checker',
    route: '/sticker-bleed-checker/',
    category: 'core',
    slug: 'sticker-bleed-checker',
    navLabel: 'Stickers',
    shortLabel: '3 × 3 in Sticker',
    h1: 'Sticker and die-cut bleed & 300 DPI checker',
    subtitle:
      'Check Etsy, Printify, and Sticker Mule artwork for 0.125 in bleed, safe cut margins, white edge slivers, and true 300 DPI print sharpness directly in your browser.',
    title: 'Sticker Bleed & 300 DPI Checker · Printify & Etsy Prepress | BleedBench',
    description:
      'Verify sticker and die-cut artwork for 0.125 in bleed, safe margin clearance, and 300 DPI resolution locally in your browser.',
    mode: 'flat-print',
    binding: 'flat',
    trimWidthIn: 3,
    trimHeightIn: 3,
    pageCount: 1,
    paperStock: 'white',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'For 3 × 3 in kiss-cut or die-cut stickers, supply at least 975 × 975 px (3.25 × 3.25 in at 300 DPI) with background art running all the way to the red bleed border.',
    faqs: FLAT_PRINT_FAQ('3 × 3 in sticker', '0.125 in (3.175 mm)'),
  },
];

interface KdpSpecSeed {
  slug: string;
  label: string;
  w: number;
  h: number;
  binding: 'kdp-paperback' | 'kdp-hardcover';
  defaultPages: number;
  defaultPaper: PaperStock;
}

const KDP_SEEDS: KdpSpecSeed[] = [
  { slug: '5x8-paperback', label: '5 × 8 in Paperback', w: 5, h: 8, binding: 'kdp-paperback', defaultPages: 220, defaultPaper: 'cream' },
  { slug: '5.25x8-paperback', label: '5.25 × 8 in Paperback', w: 5.25, h: 8, binding: 'kdp-paperback', defaultPages: 240, defaultPaper: 'cream' },
  { slug: '5.5x8.5-paperback', label: '5.5 × 8.5 in Paperback', w: 5.5, h: 8.5, binding: 'kdp-paperback', defaultPages: 200, defaultPaper: 'cream' },
  { slug: '6x9-paperback', label: '6 × 9 in Paperback', w: 6, h: 9, binding: 'kdp-paperback', defaultPages: 200, defaultPaper: 'cream' },
  { slug: '6.14x9.21-paperback', label: '6.14 × 9.21 in Paperback', w: 6.14, h: 9.21, binding: 'kdp-paperback', defaultPages: 220, defaultPaper: 'white' },
  { slug: '6.69x9.61-paperback', label: '6.69 × 9.61 in Paperback', w: 6.69, h: 9.61, binding: 'kdp-paperback', defaultPages: 200, defaultPaper: 'white' },
  { slug: '7x10-paperback', label: '7 × 10 in Paperback', w: 7, h: 10, binding: 'kdp-paperback', defaultPages: 180, defaultPaper: 'white' },
  { slug: '7.5x9.25-paperback', label: '7.5 × 9.25 in Paperback', w: 7.5, h: 9.25, binding: 'kdp-paperback', defaultPages: 180, defaultPaper: 'white' },
  { slug: '8x10-paperback', label: '8 × 10 in Paperback', w: 8, h: 10, binding: 'kdp-paperback', defaultPages: 140, defaultPaper: 'white' },
  { slug: '8.25x6-landscape', label: '8.25 × 6 in Landscape Paperback', w: 8.25, h: 6, binding: 'kdp-paperback', defaultPages: 100, defaultPaper: 'premium-color' },
  { slug: '8.25x8.25-square', label: '8.25 × 8.25 in Square Paperback', w: 8.25, h: 8.25, binding: 'kdp-paperback', defaultPages: 100, defaultPaper: 'premium-color' },
  { slug: '8.5x8.5-paperback', label: '8.5 × 8.5 in Square Paperback', w: 8.5, h: 8.5, binding: 'kdp-paperback', defaultPages: 100, defaultPaper: 'premium-color' },
  { slug: '8.5x11-paperback', label: '8.5 × 11 in Paperback', w: 8.5, h: 11, binding: 'kdp-paperback', defaultPages: 150, defaultPaper: 'white' },
  { slug: '6x9-hardcover', label: '6 × 9 in Hardcover', w: 6, h: 9, binding: 'kdp-hardcover', defaultPages: 200, defaultPaper: 'cream' },
  { slug: '5.5x8.5-hardcover', label: '5.5 × 8.5 in Hardcover', w: 5.5, h: 8.5, binding: 'kdp-hardcover', defaultPages: 200, defaultPaper: 'cream' },
  { slug: '8.5x11-hardcover', label: '8.5 × 11 in Hardcover', w: 8.5, h: 11, binding: 'kdp-hardcover', defaultPages: 160, defaultPaper: 'white' },
];

export const KDP_PRESETS: PresetConfig[] = KDP_SEEDS.map((s) => {
  const isHc = s.binding === 'kdp-hardcover';
  return {
    id: `kdp-${s.slug}`,
    route: `/kdp/${s.slug}/`,
    category: 'kdp',
    slug: s.slug,
    shortLabel: `KDP ${s.label}`,
    h1: `KDP ${s.label} cover bleed & spine checker`,
    subtitle: `Preset for Amazon KDP ${s.label}. Adjust page count and paper stock, inspect your PDF cover for ${isHc ? '0.591 in wrap' : '0.125 in bleed'} and 300 DPI images, or export a blank guide template.`,
    title: `KDP ${s.label} Cover Size, Bleed & Spine Checker | BleedBench`,
    description: `Check Amazon KDP ${s.label} cover bleed, exact spine width, barcode zone, and 300 DPI image resolution locally in your browser.`,
    mode: 'book-cover',
    binding: s.binding,
    trimWidthIn: s.w,
    trimHeightIn: s.h,
    pageCount: s.defaultPages,
    paperStock: s.defaultPaper,
    bleedIn: isHc ? 0.591 : 0.125,
    safeMarginIn: isHc ? 0.394 : 0.125,
    defaultUnit: 'in',
    exportTip: isHc
      ? `KDP ${s.label} Case Laminate wraps require 0.591 in (15 mm) fold-over wrap on all four sides plus 0.197 in hinges flanking the spine. Keep titles well inside the green safe boxes.`
      : `For KDP ${s.label}, export a single full-spread PDF (back cover + spine + front cover) with 0.125 in outer bleed and keep the 2.0 × 1.2 in back-cover ISBN zone clear.`,
    faqs: KDP_COMMON_FAQ(`${s.w} × ${s.h} in`, isHc),
  };
});

export const INGRAMSPARK_PRESETS: PresetConfig[] = [
  {
    id: 'ingramspark-6x9-paperback',
    route: '/ingramspark/6x9-paperback/',
    category: 'ingramspark',
    slug: '6x9-paperback',
    shortLabel: 'IngramSpark 6 × 9 Paperback',
    h1: 'IngramSpark 6 × 9 in paperback cover bleed checker',
    subtitle:
      'Verify IngramSpark 6 × 9 in paperback covers for 0.125 in outer bleed, spine width, barcode clearance, PDF TrimBox/BleedBox metadata, and 300 DPI raster resolution.',
    title: 'IngramSpark 6 × 9 Paperback Cover Bleed & DPI Checker | BleedBench',
    description:
      'Local prepress checker for IngramSpark 6 × 9 in paperback covers. Check bleed, spine width, explicit PDF boxes, and 300 DPI image resolution.',
    mode: 'book-cover',
    binding: 'ingramspark-paperback',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 200,
    paperStock: 'cream',
    bleedIn: 0.125,
    safeMarginIn: 0.125,
    defaultUnit: 'in',
    exportTip:
      'IngramSpark requires explicit PDF/X-1a or CMYK output with 0.125 in bleed and embedded fonts. Avoid total ink coverage above 240% on rich black areas.',
    faqs: KDP_COMMON_FAQ('IngramSpark 6 × 9 in', false),
  },
  {
    id: 'ingramspark-6x9-hardcover',
    route: '/ingramspark/6x9-hardcover/',
    category: 'ingramspark',
    slug: '6x9-hardcover',
    shortLabel: 'IngramSpark 6 × 9 Hardcover',
    h1: 'IngramSpark 6 × 9 in hardcover casewrap bleed checker',
    subtitle:
      'Check IngramSpark 6 × 9 in Case Laminate wraps with 0.625 in wrap margin, 0.25 in hinge channels, spine clearance, and 300 DPI image radar locally in your browser.',
    title: 'IngramSpark 6 × 9 Hardcover Casewrap Bleed Checker | BleedBench',
    description:
      'Verify IngramSpark 6 × 9 in hardcover casewrap dimensions, 0.625 in wrap bleed, hinge channels, and 300 DPI image resolution locally.',
    mode: 'book-cover',
    binding: 'ingramspark-hardcover',
    trimWidthIn: 6,
    trimHeightIn: 9,
    pageCount: 220,
    paperStock: 'cream',
    bleedIn: 0.625,
    safeMarginIn: 0.5,
    defaultUnit: 'in',
    exportTip:
      'IngramSpark Case Laminate hardcovers wrap 0.625 in around the board edges. Keep all cover text at least 0.5 in inside the trim edge and clear of the 0.25 in hinge grooves.',
    faqs: KDP_COMMON_FAQ('IngramSpark 6 × 9 in', true),
  },
];

interface FlatSeed {
  slug: string;
  label: string;
  w: number;
  h: number;
  bleed: number;
  safe: number;
  unit: UnitSystem;
  bleedLabel: string;
  tip: string;
}

const FLAT_SEEDS: FlatSeed[] = [
  {
    slug: 'us-business-card-3.5x2',
    label: 'US Business Card (3.5 × 2 in)',
    w: 3.5,
    h: 2,
    bleed: 0.125,
    safe: 0.125,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Standard US business cards trim to 3.5 × 2 in and require a 3.75 × 2.25 in file with 0.125 in bleed on all four edges.',
  },
  {
    slug: 'eu-business-card-85x55mm',
    label: 'EU Business Card (85 × 55 mm)',
    w: 85 / 25.4,
    h: 55 / 25.4,
    bleed: 3 / 25.4,
    safe: 3 / 25.4,
    unit: 'mm',
    bleedLabel: '3 mm',
    tip: 'European 85 × 55 mm business cards require 3 mm bleed on all sides (91 × 61 mm full print file) and 3 mm inner safe margins.',
  },
  {
    slug: 'postcard-4x6',
    label: '4 × 6 in Postcard',
    w: 6,
    h: 4,
    bleed: 0.125,
    safe: 0.125,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Export 4 × 6 in postcards at 6.25 × 4.25 in (1875 × 1275 px at 300 DPI) so full-bleed photos extend past the guillotine cut.',
  },
  {
    slug: 'postcard-5x7',
    label: '5 × 7 in Postcard',
    w: 7,
    h: 5,
    bleed: 0.125,
    safe: 0.125,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Export 5 × 7 in postcards at 7.25 × 5.25 in (2175 × 1575 px at 300 DPI) with borders and captions kept inside the green safe margin.',
  },
  {
    slug: 'us-letter-flyer-8.5x11',
    label: 'US Letter Flyer (8.5 × 11 in)',
    w: 8.5,
    h: 11,
    bleed: 0.125,
    safe: 0.25,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'US Letter flyers with edge-to-edge color must be exported at 8.75 × 11.25 in with 0.125 in bleed and 0.25 in text safe margin.',
  },
  {
    slug: 'a4-flyer-bleed',
    label: 'A4 Flyer (210 × 297 mm)',
    w: 210 / 25.4,
    h: 297 / 25.4,
    bleed: 3 / 25.4,
    safe: 5 / 25.4,
    unit: 'mm',
    bleedLabel: '3 mm',
    tip: 'Standard ISO A4 flyers trim to 210 × 297 mm. Supply 216 × 303 mm with 3 mm bleed on all edges and keep body copy 5 mm inside trim.',
  },
  {
    slug: 'a5-booklet-bleed',
    label: 'A5 Booklet Page (148 × 210 mm)',
    w: 148 / 25.4,
    h: 210 / 25.4,
    bleed: 3 / 25.4,
    safe: 5 / 25.4,
    unit: 'mm',
    bleedLabel: '3 mm',
    tip: 'A5 booklet pages trim to 148 × 210 mm and require 3 mm bleed (154 × 216 mm full page) with 5 mm safe clearance.',
  },
  {
    slug: 'poster-18x24',
    label: '18 × 24 in Poster',
    w: 18,
    h: 24,
    bleed: 0.125,
    safe: 0.25,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: '18 × 24 in posters require 18.25 × 24.25 in with bleed. Viewing distance is larger than books, so 200–300 DPI is recommended for sharp photography.',
  },
  {
    slug: 'poster-24x36',
    label: '24 × 36 in Poster',
    w: 24,
    h: 36,
    bleed: 0.125,
    safe: 0.25,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Large 24 × 36 in posters export at 24.25 × 36.25 in with 0.125 in bleed. Keep typography vector so headlines stay razor sharp at any size.',
  },
  {
    slug: 'comic-book-6.625x10.25',
    label: 'Standard Comic Book (6.625 × 10.25 in)',
    w: 6.625,
    h: 10.25,
    bleed: 0.125,
    safe: 0.25,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Modern US comic book pages trim to 6.625 × 10.25 in and print at 6.875 × 10.5 in with 0.125 in bleed and 0.25 in live-art safe zone.',
  },
  {
    slug: 'tarot-card-2.75x4.75',
    label: 'Tarot Card (2.75 × 4.75 in)',
    w: 2.75,
    h: 4.75,
    bleed: 0.125,
    safe: 0.125,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Standard tarot cards (70 × 120 mm / 2.75 × 4.75 in) require 0.125 in bleed around rounded corners and symmetrical borders kept inside the safe frame.',
  },
  {
    slug: 'bookmark-2x6',
    label: '2 × 6 in Bookmark',
    w: 2,
    h: 6,
    bleed: 0.125,
    safe: 0.125,
    unit: 'in',
    bleedLabel: '0.125 in',
    tip: 'Export 2 × 6 in bookmarks at 2.25 × 6.25 in (675 × 1875 px at 300 DPI) so edge-to-edge patterns trim cleanly.',
  },
];

export const PRINT_PRESETS: PresetConfig[] = FLAT_SEEDS.map((s) => ({
  id: `print-${s.slug}`,
  route: `/print/${s.slug}/`,
  category: 'print',
  slug: s.slug,
  shortLabel: s.label,
  h1: `${s.label} bleed & 300 DPI preflight`,
  subtitle: `Inspect ${s.label} print PDFs or images for ${s.bleedLabel} outer bleed, safe margins, white edge slivers, and 300 DPI image sharpness locally in your browser.`,
  title: `${s.label} Bleed Size & 300 DPI PDF Checker | BleedBench`,
  description: `Check ${s.label} bleed margins, TrimBox/BleedBox metadata, and 300 DPI print resolution locally in your browser.`,
  mode: 'flat-print',
  binding: 'flat',
  trimWidthIn: s.w,
  trimHeightIn: s.h,
  pageCount: 1,
  paperStock: 'white',
  bleedIn: s.bleed,
  safeMarginIn: s.safe,
  defaultUnit: s.unit,
  exportTip: s.tip,
  faqs: FLAT_PRINT_FAQ(s.label, s.bleedLabel),
}));

export const ALL_PRESETS: PresetConfig[] = [
  ...CORE_PRESETS,
  ...KDP_PRESETS,
  ...INGRAMSPARK_PRESETS,
  ...PRINT_PRESETS,
];

export function getPresetById(id: string): PresetConfig {
  return ALL_PRESETS.find((p) => p.id === id) || CORE_PRESETS[0];
}
