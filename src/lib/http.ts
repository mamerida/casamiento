import { isIP } from 'node:net';

/** Error que se le puede mostrar tal cual a quien usa la web. */
export class ErrorUsuario extends Error {
  estado: number;
  constructor(mensaje: string, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

export const json = (datos: unknown, estado = 200) =>
  new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** Lee el cuerpo JSON y convierte los errores en respuestas. */
export async function atender(request: Request, fn: (d: Record<string, unknown>) => Promise<unknown>) {
  try {
    // Exigir JSON impide que otro sitio mande formularios en nombre del usuario.
    if (!request.headers.get('content-type')?.startsWith('application/json')) {
      throw new ErrorUsuario('Formato inválido', 415);
    }
    // Si el pedido pasa el tope de astro.config.mjs, la lectura se corta sola.
    const crudo = await request.text().catch(() => { throw new ErrorUsuario('Es demasiado texto', 413); });
    if (crudo.length > 100_000) throw new ErrorUsuario('Es demasiado texto', 413);
    let datos: unknown;
    try { datos = JSON.parse(crudo); } catch { throw new ErrorUsuario('Formato inválido'); }
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new ErrorUsuario('Formato inválido');
    return json(await fn(datos as Record<string, unknown>));
  } catch (e) {
    if (e instanceof ErrorUsuario) return json({ error: e.message }, e.estado);
    console.error(e);
    return json({ error: 'Algo falló de nuestro lado. Probá de nuevo en un rato.' }, 500);
  }
}

export function texto(v: unknown, campo: string, max: number, obligatorio = false): string {
  const t = typeof v === 'string' ? v.trim() : '';
  if (obligatorio && !t) throw new ErrorUsuario(`Falta completar: ${campo}`);
  if (t.length > max) throw new ErrorUsuario(`Es muy largo: ${campo} (máximo ${max} letras)`);
  return t;
}

export function entero(v: unknown, campo: string, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ErrorUsuario(`${campo}: tiene que ser un número entre ${min} y ${max.toLocaleString('es-AR')}`);
  }
  return n;
}

/**
 * Quién manda el pedido, para contarle los intentos a cada uno por separado.
 * Detrás de un servicio como Cloudflare todos llegan desde la misma dirección y la verdadera
 * viene en la cabecera que dice CABECERA_IP. Sin ese dato no se le cree a ninguna: cualquiera puede inventarla.
 */
export function visitante(request: Request, directa: string): string {
  const cabecera = process.env.CABECERA_IP;
  if (!cabecera && process.env.SITE_URL?.startsWith('https://')) {
    throw new Error('Falta CABECERA_IP en .env: sin eso, un bot puede bloquearles la entrada a todos. Ver .env.example');
  }
  // Si trae varias, la última es la que agregó el servicio; las anteriores las pudo escribir el visitante.
  const avisada = (cabecera && request.headers.get(cabecera)?.split(',').at(-1)?.trim()) || '';
  const ip = (isIP(avisada) ? avisada : directa).replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIP(ip) !== 6) return ip;
  // En IPv6 una sola casa tiene millones de direcciones: la conexión es la primera mitad.
  const [inicio, fin] = ip.split('::').map((mitad) => mitad.split(':').filter(Boolean));
  const partes = [...inicio!];
  if (fin) partes.push(...Array<string>(8 - partes.length - fin.length).fill('0'), ...fin);
  return partes.slice(0, 4).map((p) => parseInt(p, 16).toString(16)).join(':');
}

const golpes = new Map<string, number[]>(); // cuándo deja de contar cada intento
let limpieza = 0;
/** Freno simple en memoria contra abusos. */
export function limitar(clave: string, maximo: number, segundos: number, aviso = 'Demasiados intentos. Esperá un ratito y probá de nuevo.') {
  const ahora = Date.now();
  if (ahora > limpieza) {
    limpieza = ahora + 60_000;
    for (const [k, vencen] of golpes) if (vencen.at(-1)! <= ahora) golpes.delete(k);
  }
  const recientes = (golpes.get(clave) ?? []).filter((vence) => vence > ahora);
  if (recientes.length >= maximo) throw new ErrorUsuario(aviso, 429);
  recientes.push(ahora + segundos * 1000);
  golpes.set(clave, recientes);
}
