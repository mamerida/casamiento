import type { APIContext } from 'astro';
import { leerEstado, type Estado } from './estado.ts';
import { hoy } from './precio.ts';
import { haySesion } from './sesion.ts';

/** Archivo para bajar desde el panel. Sin sesión, manda a la pantalla de entrada. */
export async function descargar({ cookies, redirect }: APIContext, extension: string, tipo: string, hacer: (e: Estado) => Promise<Buffer>) {
  if (!haySesion(cookies)) return redirect('/admin');
  const archivo = await hacer(await leerEstado());
  return new Response(new Uint8Array(archivo), {
    headers: {
      'Content-Type': tipo,
      'Content-Disposition': `attachment; filename="invitados-${hoy()}.${extension}"`,
      'Cache-Control': 'no-store',
    },
  });
}
