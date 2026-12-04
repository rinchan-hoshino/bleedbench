import path from 'node:path';
import { chromium } from 'playwright-core';

const OUT_PATH = path.resolve(process.cwd(), 'public/og-card.png');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    background: #F6F7F8;
    color: #14181F;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 46px 54px;
    overflow: hidden;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid #D5DAE0;
    padding-bottom: 18px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .url {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 16px;
    color: #4E5865;
  }
  .main {
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 44px;
    align-items: center;
  }
  h1 {
    font-size: 46px;
    line-height: 1.16;
    font-weight: 700;
    letter-spacing: -0.025em;
    margin-bottom: 18px;
  }
  .desc {
    font-size: 20px;
    line-height: 1.5;
    color: #4E5865;
    margin-bottom: 24px;
  }
  .legend {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 18px;
    font-size: 15px;
    color: #14181F;
  }
  .legend-item {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .swatch {
    width: 16px;
    height: 4px;
    display: inline-block;
  }
  .stage {
    background: #EAECEF;
    border: 1px solid #B8C0CC;
    padding: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .sheet {
    width: 440px;
    height: 300px;
    background: #FFFFFF;
    border: 3px solid #D92D20;
    position: relative;
  }
  .trim {
    position: absolute;
    inset: 14px;
    border: 2px solid #0891B2;
  }
  .spine {
    position: absolute;
    top: 14px;
    bottom: 14px;
    left: 206px;
    width: 28px;
    background: rgba(124, 58, 237, 0.12);
    border-left: 2px solid #7C3AED;
    border-right: 2px solid #7C3AED;
  }
  .safe-l, .safe-r {
    position: absolute;
    top: 28px;
    bottom: 28px;
    border: 1.5px dashed #16A34A;
  }
  .safe-l { left: 28px; width: 164px; }
  .safe-r { right: 28px; width: 164px; }
  .barcode {
    position: absolute;
    left: 112px;
    bottom: 34px;
    width: 72px;
    height: 44px;
    background: rgba(217, 119, 6, 0.22);
    border: 1.5px solid #B45309;
    font-size: 10px;
    font-weight: 700;
    color: #92400E;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dpi-flag {
    position: absolute;
    right: 44px;
    top: 52px;
    width: 132px;
    height: 82px;
    background: rgba(217, 45, 32, 0.14);
    border: 2px solid #D92D20;
  }
  .dpi-tag {
    position: absolute;
    top: -22px;
    left: -2px;
    background: #D92D20;
    color: #FFFFFF;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    font-weight: 700;
    padding: 2px 7px;
  }
  .bottom {
    border-top: 1px solid #D5DAE0;
    padding-top: 16px;
    display: flex;
    justify-content: space-between;
    font-size: 16px;
    color: #4E5865;
  }
</style>
</head>
<body>
  <div class="top">
    <div class="brand">
      <svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M 10 10 L 68 10 L 68 26 L 90 26 L 90 90 Q 52 78 10 90 Q 22 52 10 10 Z" fill="#DC2626" />
        <g fill="#FFFFFF">
          <rect x="36" y="32" width="4" height="4" /><rect x="32" y="36" width="4" height="4" /><rect x="36" y="36" width="4" height="4" />
          <rect x="60" y="32" width="4" height="4" /><rect x="60" y="36" width="4" height="4" /><rect x="64" y="36" width="4" height="4" />
          <rect x="44" y="44" width="4" height="4" /><rect x="52" y="44" width="4" height="4" /><rect x="48" y="48" width="4" height="4" /><rect x="44" y="52" width="4" height="4" /><rect x="52" y="52" width="4" height="4" />
          <rect x="32" y="60" width="4" height="4" /><rect x="36" y="60" width="4" height="4" /><rect x="36" y="64" width="4" height="4" />
          <rect x="60" y="60" width="4" height="4" /><rect x="64" y="60" width="4" height="4" /><rect x="60" y="64" width="4" height="4" />
        </g>
      </svg>
      <span>BleedBench</span>
    </div>
    <span class="url">bleedbench.pages.dev</span>
  </div>

  <div class="main">
    <div>
      <h1>Print bleed, KDP spine &amp; 300 DPI PDF preflight</h1>
      <p class="desc">
        Inspect Amazon KDP, IngramSpark, and flat print PDFs locally in your browser. Mirror-extend missing bleed or inject TrimBox &amp; BleedBox with zero uploads.
      </p>
      <div class="legend">
        <div class="legend-item"><span class="swatch" style="background:#D92D20"></span>Bleed &amp; Low-DPI radar</div>
        <div class="legend-item"><span class="swatch" style="background:#0891B2"></span>Trim &amp; PDF boxes</div>
        <div class="legend-item"><span class="swatch" style="background:#16A34A"></span>Safe content margin</div>
        <div class="legend-item"><span class="swatch" style="background:#7C3AED"></span>Dynamic spine &amp; hinge</div>
      </div>
    </div>

    <div class="stage">
      <div class="sheet">
        <div class="trim"></div>
        <div class="spine"></div>
        <div class="safe-l"></div>
        <div class="safe-r"></div>
        <div class="barcode">ISBN</div>
        <div class="dpi-flag"><div class="dpi-tag">60 DPI</div></div>
      </div>
    </div>
  </div>

  <div class="bottom">
    <span>100% client-side prepress workbench &middot; Zero server uploads</span>
    <span>Ration Workshop</span>
  </div>
</body>
</html>`;

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: OUT_PATH, type: 'png' });
    console.log(`Generated ${OUT_PATH}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
