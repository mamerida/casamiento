import type { APIRoute } from 'astro';
import { atender, ErrorUsuario, limitar, visitante } from '../../../lib/http.ts';
import { abrirSesion, claveCorrecta } from '../../../lib/sesion.ts';

export const POST: APIRoute = ({ request, cookies, clientAddress }) =>
  atender(request, async (d) => {
    limitar(`entrar:${visitante(request, clientAddress)}`, 10, 300);
    if (typeof d.clave !== 'string' || !claveCorrecta(d.clave)) throw new ErrorUsuario('Esa contraseña no es', 401);
    abrirSesion(cookies);
    return { ok: true };
  });
