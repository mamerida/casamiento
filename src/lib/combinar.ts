import type { Grupo } from './estado.ts';
import { normalizar } from './match.ts';

type Datos = Pick<Grupo, 'nombre' | 'integrantes' | 'lugares' | 'telefono' | 'notas'>;

/**
 * Propone cómo quedaría un solo grupo con todos estos, para revisar antes de
 * guardar. Si alguien figura en dos grupos, no lo cuenta dos veces.
 */
export function juntar(grupos: Datos[]): Datos {
  const gente = new Map<string, string>();
  let lugares = 0;
  for (const g of grupos) {
    const suyos = g.integrantes.split(',').map((s) => s.trim()).filter(Boolean);
    lugares = gente.has(normalizar(g.nombre)) ? Math.max(lugares, g.lugares) : lugares + g.lugares;
    for (const s of suyos.length ? suyos : [g.nombre]) if (!gente.has(normalizar(s))) gente.set(normalizar(s), s);
  }
  const telefonos = [...new Set(grupos.map((g) => g.telefono).filter(Boolean))];
  const notas = [...new Set(grupos.map((g) => g.notas).filter(Boolean))];
  if (telefonos.length > 1) notas.push(`Otro WhatsApp: ${telefonos.slice(1).join(', ')}`);
  return {
    nombre: grupos[0]!.nombre, integrantes: [...gente.values()].join(', '),
    lugares: Math.min(30, lugares), telefono: telefonos[0] ?? '', notas: notas.join('\n'),
  };
}
