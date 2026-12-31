import type { Estado, Grupo, Situacion } from './estado.ts';
import type { Persona, Tipo } from './precio.ts';

export const EDADES: Record<Tipo, string> = { adulto: 'Adulto', menor: 'Menor (1 a 11)', bebe: 'Bebé' };
export const SITUACIONES: Record<Situacion, string> = {
  'sin responder': 'Sin responder', debe: 'Debe', parcial: 'Pagó una parte', 'pagó': 'Al día', 'no va': 'No viene',
};

export type Confirmado = Persona & { grupo: string; pago: string };

/** Los datos del panel ordenados para imprimir o exportar. */
export function armarLista(estado: Estado) {
  // A los adultos anotados a mano les queda el teléfono del grupo.
  const conCelular = (p: Persona, contacto: string) => ({ ...p, celular: p.celular || (p.tipo === 'adulto' ? contacto : '') });
  const confirmados: Confirmado[] = estado.grupos.flatMap((g) => g.respuestas.filter((r) => r.asiste).flatMap((r) =>
    r.personas.map((p) => ({ ...conCelular(p, r.telefono || g.telefono), grupo: g.nombre, pago: SITUACIONES[g.situacion] }))));
  // Confirmaron por la web pero todavía nadie los vinculó: también vienen, así que tienen que estar.
  for (const r of estado.sinMatchear) {
    if (r.asiste) confirmados.push(...r.personas.map((p) => ({ ...conCelular(p, r.telefono), grupo: r.nombre, pago: 'Sin vincular' })));
  }

  const comida = (campo: 'restriccion' | 'preferencia') => {
    const quienes = new Map<string, string[]>();
    for (const p of confirmados) if (p[campo]) quienes.set(p[campo], [...(quienes.get(p[campo]) ?? []), p.nombre]);
    return [...quienes].map(([que, nombres]) => ({ que, nombres })).sort((a, b) => b.nombres.length - a.nombres.length);
  };
  const cuantos = (t: Tipo) => confirmados.filter((p) => p.tipo === t).length;
  const con = (...s: Situacion[]) => estado.grupos.filter((g) => s.includes(g.situacion));
  const sumar = (campo: 'pagado' | 'pendiente') => estado.grupos.reduce((n, g) => n + g[campo], 0);

  return {
    confirmados,
    restricciones: comida('restriccion'), preferencias: comida('preferencia'),
    gruposQueVienen: con('debe', 'parcial', 'pagó'), sinResponder: con('sin responder'), noVienen: con('no va'),
    adultos: cuantos('adulto'), menores: cuantos('menor'), bebes: cuantos('bebe'),
    sinVincular: confirmados.filter((p) => p.pago === 'Sin vincular').length,
    cobrado: sumar('pagado'), falta: sumar('pendiente'),
  };
}

export const contarTipo = (g: Grupo, t: Tipo) =>
  g.respuestas.reduce((n, r) => n + (r.asiste ? r.personas.filter((p) => p.tipo === t).length : 0), 0);

/** Fecha y hora de Argentina, para saber de cuándo es la copia. */
export const ahora = () => new Date().toLocaleString('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
}).replace(',', ' a las');
