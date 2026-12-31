import type { APIRoute } from 'astro';
import { descargar } from '../../../lib/descarga.ts';
import { hacerExcel } from '../../../lib/excel.ts';

export const GET: APIRoute = (c) => descargar(c, 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hacerExcel);
