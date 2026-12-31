import type { APIRoute } from 'astro';
import { sitio } from '../lib/boda.ts';

// /confirmar y /admin llevan "noindex" en la propia página.
export const GET: APIRoute = ({ url }) =>
  new Response(`User-agent: *\nDisallow: /api/\n\nSitemap: ${sitio(url)}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain' } });
