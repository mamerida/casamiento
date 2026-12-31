export type Candidato = { id: number; nombre: string; integrantes: string; telefono: string };
export type Sugerencia = { id: number; nombre: string; puntaje: number; motivo: string };

const RELLENO = new Set(['familia', 'flia', 'los', 'las', 'de', 'del', 'la', 'el', 'y', 'e', 'tia', 'tio', 'prima', 'primo']);

export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const palabras = (s: string) => normalizar(s).split(' ').filter((p) => p && !RELLENO.has(p));

/** Últimos 8 dígitos: ignora 0, 15, +54 9 y códigos de área escritos distinto. */
const finTel = (s: string) => {
  const d = s.replace(/\D/g, '');
  return d.length >= 8 ? d.slice(-8) : '';
};

function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j]! + 1, nueva[j - 1]! + 1, fila[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length]!;
}

/** 1 = iguales. "sofi" y "sofia" valen casi lo mismo; "gonzales" y "gonzalez" también. */
function parecido(a: string, b: string): number {
  if (a === b) return 1;
  const [corta, larga] = a.length < b.length ? [a, b] : [b, a];
  if (corta.length >= 3 && larga.startsWith(corta)) return 0.9;
  const r = 1 - distancia(a, b) / larga.length;
  return r >= 0.7 ? r : 0;
}

/** Qué parte del nombre buscado aparece en el texto, de 0 a 1. */
function cobertura(nombre: string, texto: string): number {
  const buscadas = palabras(nombre);
  const donde = palabras(texto);
  if (!buscadas.length || !donde.length) return 0;
  return buscadas.reduce((s, p) => s + Math.max(...donde.map((q) => parecido(p, q))), 0) / buscadas.length;
}

/** Propone a qué grupo de la lista corresponde una respuesta. Nunca vincula solo: elegís vos. */
export function sugerir(nombre: string, telefono: string, grupos: Candidato[]): Sugerencia[] {
  const tel = finTel(telefono);
  return grupos
    .map((g) => {
      if (tel && tel === finTel(g.telefono)) {
        return { id: g.id, nombre: g.nombre, puntaje: 1, motivo: 'mismo teléfono' };
      }
      const porPersona = g.integrantes.split(',').map((i) => cobertura(nombre, i));
      const puntaje = Math.max(cobertura(nombre, g.nombre), ...porPersona);
      return { id: g.id, nombre: g.nombre, puntaje, motivo: puntaje >= 0.85 ? 'mismo nombre' : 'nombre parecido' };
    })
    .filter((s) => s.puntaje >= 0.45)
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, 3);
}
