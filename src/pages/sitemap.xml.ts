import type { APIRoute } from 'astro';
import { sitio } from '../lib/boda.ts';

export const GET: APIRoute = ({ url }) =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${sitio(url)}/</loc></url></urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
