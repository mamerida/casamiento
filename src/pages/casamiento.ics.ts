import type { APIRoute } from 'astro';
import { boda, sitio } from '../lib/boda.ts';

const utc = (f: string) => new Date(f).toISOString().replace(/[-:]|\.\d{3}/g, '');

export const GET: APIRoute = ({ url }) => {
  const base = sitio(url);
  const lineas = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Marito y Anabella//Casamiento//ES', 'BEGIN:VEVENT',
    'UID:casamiento-marito-anabella-2027', 'DTSTAMP:20270101T000000Z',
    `DTSTART:${utc(boda.inicio)}`, `DTEND:${utc(boda.fin)}`,
    'SUMMARY:Casamiento de Marito y Anabella',
    `LOCATION:${[boda.lugar, boda.direccion, boda.zona].join(', ').replaceAll(',', '\\,')}`,
    `GEO:${boda.coordenadas.lat};${boda.coordenadas.lon}`,
    `URL:${base}/`, 'END:VEVENT', 'END:VCALENDAR', '',
  ];
  return new Response(lineas.join('\r\n'), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="casamiento.ics"' },
  });
};
