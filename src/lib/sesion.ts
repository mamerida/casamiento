import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';

const COOKIE = 'boda_panel';
const DIAS = 14;

const secreto = () => {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error('Falta SESSION_SECRET');
  return s;
};
const firma = (t: string) => createHmac('sha256', secreto()).update(t).digest('hex');
const iguales = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export function claveCorrecta(clave: string) {
  const real = process.env.ADMIN_PASSWORD;
  if (!real) throw new Error('Falta ADMIN_PASSWORD');
  return iguales(clave, real);
}

export function abrirSesion(cookies: AstroCookies) {
  const vence = String(Date.now() + DIAS * 864e5);
  cookies.set(COOKIE, `${vence}.${firma(vence)}`, {
    path: '/', httpOnly: true, sameSite: 'lax', maxAge: DIAS * 86400,
    secure: (process.env.SITE_URL ?? '').startsWith('https://'),
  });
}

export const cerrarSesion = (cookies: AstroCookies) => cookies.delete(COOKIE, { path: '/' });

export function haySesion(cookies: AstroCookies) {
  const [vence, sello] = (cookies.get(COOKIE)?.value ?? '').split('.');
  return !!vence && !!sello && iguales(sello, firma(vence)) && Number(vence) > Date.now();
}
