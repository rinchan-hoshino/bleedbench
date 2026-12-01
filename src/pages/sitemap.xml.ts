import type { APIRoute } from 'astro';
import { ALL_PRESETS, SITE_ORIGIN, withBase } from '../data/presets';

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${ALL_PRESETS.map(
  (p) => `  <url>
    <loc>${SITE_ORIGIN}${withBase(p.route)}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`
).join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
