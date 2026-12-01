import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const BASE_PATH = '/bleedbench';
const OUT_DIR = '/tmp/bleedbench-audit';

fs.mkdirSync(OUT_DIR, { recursive: true });

const ROUTES_TO_CHECK = [
  `${BASE_PATH}/`,
  `${BASE_PATH}/kdp-cover-calculator/`,
  `${BASE_PATH}/pdf-dpi-checker/`,
  `${BASE_PATH}/canva-kdp-bleed-fix/`,
  `${BASE_PATH}/pdf-trimbox-bleedbox-fixer/`,
  `${BASE_PATH}/sticker-bleed-checker/`,
  `${BASE_PATH}/kdp/6x9-paperback/`,
  `${BASE_PATH}/kdp/6x9-hardcover/`,
  `${BASE_PATH}/ingramspark/6x9-paperback/`,
  `${BASE_PATH}/print/us-business-card-3.5x2/`,
  `${BASE_PATH}/print/a4-flyer-bleed/`,
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (!urlPath.startsWith(BASE_PATH)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const rel = urlPath.slice(BASE_PATH.length) || '/';
      let filePath = path.join(DIST_DIR, rel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end(`Not found: ${urlPath}`);
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function main() {
  const { server, port } = await startStaticServer();
  const origin = `http://127.0.0.1:${port}`;
  const errors = [];

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    // 1. Desktop 1440x900
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await desktopCtx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[desktop console.error] ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`[desktop pageerror] ${err.message}`);
    });

    // Check sampled routes
    for (const route of ROUTES_TO_CHECK) {
      const resp = await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' });
      if (!resp || resp.status() !== 200) {
        errors.push(`Route ${route} returned ${resp?.status()}`);
        continue;
      }
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      if (overflow.scrollW > overflow.clientW) {
        errors.push(`Desktop horizontal overflow on ${route}: ${overflow.scrollW} > ${overflow.clientW}`);
      }
    }

    // Home default state screenshot
    await page.goto(`${origin}${BASE_PATH}/`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-default.png'), fullPage: false });

    // Click "Load defective sample PDF"
    await page.click('#loadSampleBtn');
    await page.waitForSelector('#reportBar:not(.hidden)', { timeout: 15000 });
    await page.waitForTimeout(400);

    const diagnostics = await page.evaluate(() => ({
      overall: document.getElementById('overallBadge')?.textContent?.trim(),
      geom: document.getElementById('checkGeomBody')?.textContent?.trim(),
      sliver: document.getElementById('checkSliverBody')?.textContent?.trim(),
      dpi: document.getElementById('checkDpiBody')?.textContent?.trim(),
      dpiRows: document.querySelectorAll('#dpiTableBody tr').length,
    }));
    console.log('Sample PDF diagnostics:', JSON.stringify(diagnostics, null, 2));

    if (!diagnostics.geom?.includes('Trim-only export detected')) {
      errors.push(`Expected missing-bleed diagnosis, got: ${diagnostics.geom}`);
    }
    if (!diagnostics.dpi?.includes('60 DPI')) {
      errors.push(`Expected 60 DPI low-res finding, got: ${diagnostics.dpi}`);
    }
    if (!diagnostics.dpiRows || diagnostics.dpiRows < 1) {
      errors.push('Expected at least 1 row in DPI detail table');
    }

    // Desktop expanded state screenshot (scroll to top so sticky header sits cleanly at top)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-sample-loaded.png'), fullPage: true });

    // Click "Mirror-extend bleed & download PDF" and verify real PDF download + recheck passes
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.click('#fixMirrorBtn');
    const download = await downloadPromise;
    const dlPath = await download.path();
    const stat = dlPath ? fs.statSync(dlPath) : null;
    console.log(`Mirror-extended PDF downloaded: ${download.suggestedFilename()} (${stat?.size || 0} bytes)`);
    if (!stat || stat.size < 4000) {
      errors.push(`Mirror-extended PDF download too small or missing: ${stat?.size}`);
    }

    await page.waitForTimeout(500);
    const afterFixGeom = await page.evaluate(() => ({
      badge: document.getElementById('checkGeomBadge')?.textContent?.trim(),
      body: document.getElementById('checkGeomBody')?.textContent?.trim(),
    }));
    console.log('Post-fix geometry recheck:', JSON.stringify(afterFixGeom));
    if (afterFixGeom.badge !== 'Pass') {
      errors.push(`Expected post-fix geometry to Pass, got: ${JSON.stringify(afterFixGeom)}`);
    }

    await desktopCtx.close();

    // 2. Mobile 390x844
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[mobile console.error] ${msg.text()}`);
    });
    mPage.on('pageerror', (err) => {
      errors.push(`[mobile pageerror] ${err.message}`);
    });

    await mPage.goto(`${origin}${BASE_PATH}/`, { waitUntil: 'networkidle' });
    const mOverflow = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    if (mOverflow.scrollW > mOverflow.clientW) {
      errors.push(`Mobile horizontal overflow on home: ${mOverflow.scrollW} > ${mOverflow.clientW}`);
    }
    await mPage.screenshot({ path: path.join(OUT_DIR, 'mobile-default.png'), fullPage: false });

    await mPage.click('#loadSampleBtn');
    await mPage.waitForSelector('#reportBar:not(.hidden)', { timeout: 15000 });
    await mPage.waitForTimeout(400);
    const mOverflowAfter = await mPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    if (mOverflowAfter.scrollW > mOverflowAfter.clientW) {
      errors.push(`Mobile horizontal overflow after sample load: ${mOverflowAfter.scrollW} > ${mOverflowAfter.clientW}`);
    }
    await mPage.evaluate(() => window.scrollTo(0, 0));
    await mPage.waitForTimeout(150);
    await mPage.screenshot({ path: path.join(OUT_DIR, 'mobile-sample-loaded.png'), fullPage: true });
    await mobileCtx.close();
  } finally {
    await browser.close();
    server.close();
  }

  if (errors.length > 0) {
    console.error('AUDIT FAILED:\n' + errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }
  console.log(`AUDIT PASSED! Screenshots saved to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
