import type { APIRoute } from 'astro';
import { descargar } from '../../../lib/descarga.ts';
import { hacerPdf } from '../../../lib/pdf.ts';

export const GET: APIRoute = (c) => descargar(c, 'pdf', 'application/pdf', hacerPdf);
