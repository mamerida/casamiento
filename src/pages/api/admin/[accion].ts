import type { APIRoute } from 'astro';
import type { TransactionSql } from 'postgres';
import { sql } from '../../../lib/db.ts';
import { leerEstado, leerPrecio } from '../../../lib/estado.ts';
import { atender, entero, ErrorUsuario, json, texto } from '../../../lib/http.ts';
import { hoy, valorEn, type Persona } from '../../../lib/precio.ts';
import { cerrarSesion, haySesion } from '../../../lib/sesion.ts';

type Datos = Record<string, unknown>;
const id = (v: unknown) => entero(v, 'Identificador', 1, 2_000_000_000);

const leerGrupo = (d: Datos) => ({
  nombre: texto(d.nombre, 'nombre', 120, true),
  integrantes: texto(d.integrantes, 'integrantes', 500),
  lugares: entero(d.lugares, 'Invitados', 1, 30),
  telefono: texto(d.telefono, 'teléfono', 30),
  notas: texto(d.notas, 'notas', 500),
});

/** Una línea por grupo: "Familia Pérez; 4; 11 5555 5555; Juan Pérez, Laura Pérez" */
function leerLista(v: unknown) {
  const lineas = texto(v, 'lista', 60_000, true).split('\n').map((l) => l.trim()).filter(Boolean);
  return lineas.map((linea, i) => {
    const [nombre, lugares, telefono, integrantes] = linea.split(/[;\t]/).map((c) => c.trim());
    try {
      return leerGrupo({ nombre, lugares: lugares || '1', telefono, integrantes });
    } catch (e) {
      throw new ErrorUsuario(`Línea ${i + 1} ("${linea.slice(0, 40)}"): ${(e as Error).message}`);
    }
  });
}

/**
 * El tilde "No viene a la fiesta": deja al grupo igual que si hubiera avisado por el formulario.
 * Si ya había confirmado, su respuesta deja de contar pero conserva a las personas, así al sacar
 * el tilde vuelve como estaba. Un "no" del formulario nunca trae personas.
 */
async function marcarSiViene(tx: TransactionSql, grupo: number, noViene: boolean) {
  const suyas = await tx`SELECT asiste, personas <> '[]' AS con_personas FROM respuestas WHERE grupo_id = ${grupo} AND NOT descartada`;
  if (noViene) {
    if (suyas.length) await tx`UPDATE respuestas SET asiste = false WHERE grupo_id = ${grupo} AND NOT descartada`;
    else await tx`INSERT INTO respuestas (grupo_id, nombre, telefono, asiste, a_mano, es_ejemplo)
                  SELECT id, nombre, telefono, false, true, es_ejemplo FROM grupos WHERE id = ${grupo}`;
  } else if (!suyas.some((r) => r.asiste)) {
    if (suyas.some((r) => r.con_personas)) await tx`UPDATE respuestas SET asiste = true WHERE grupo_id = ${grupo} AND NOT descartada AND personas <> '[]'`;
    else await tx`UPDATE respuestas SET descartada = true WHERE grupo_id = ${grupo}`;
  }
}

const acciones: Record<string, (d: Datos) => Promise<unknown>> = {
  'grupo-guardar': (d) => sql.begin(async (tx) => {
    const g = leerGrupo(d);
    if (!d.id) return tx`INSERT INTO grupos ${tx(g)}`;
    await tx`UPDATE grupos SET ${tx(g)} WHERE id = ${id(d.id)}`;
    // Solo llega si cambiaron el tilde.
    if (typeof d.noViene === 'boolean') await marcarSiViene(tx, id(d.id), d.noViene);
  }),
  'grupo-lista': async (d) => {
    await sql`INSERT INTO grupos ${sql(leerLista(d.lista))}`;
  },
  // Queda el primero, con los datos ya revisados, y se lleva las respuestas y los pagos de los demás.
  'grupos-combinar': (d) => sql.begin(async (tx) => {
    const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map(id))];
    if (ids.length < 2) throw new ErrorUsuario('Elegí al menos dos grupos para combinar');
    const datos = leerGrupo(d);
    const viejos = await tx`SELECT es_ejemplo FROM grupos WHERE id IN ${tx(ids)} FOR UPDATE`;
    if (viejos.length < ids.length) throw new ErrorUsuario('Alguno de esos grupos ya no está. Volvé a elegirlos.');
    const [queda, ...resto] = ids as [number, ...number[]];
    await tx`UPDATE respuestas SET grupo_id = ${queda} WHERE grupo_id IN ${tx(resto)}`;
    await tx`UPDATE pagos SET grupo_id = ${queda} WHERE grupo_id IN ${tx(resto)}`;
    await tx`DELETE FROM grupos WHERE id IN ${tx(resto)}`;
    await tx`UPDATE grupos SET ${tx({ ...datos, es_ejemplo: viejos.every((g) => g.es_ejemplo) })} WHERE id = ${queda}`;
  }),
  // Sus respuestas no se borran: vuelven a la bandeja de "sin matchear".
  'grupo-borrar': (d) => sql`DELETE FROM grupos WHERE id = ${id(d.id)}`,

  // Al sacarla de un grupo marcado como que no viene, vuelve a decir lo que había contestado la persona.
  'respuesta-vincular': (d) => (d.grupoId === null
    ? sql`UPDATE respuestas SET grupo_id = NULL, asiste = asiste OR personas <> '[]' WHERE id = ${id(d.id)}`
    : sql`UPDATE respuestas SET grupo_id = ${id(d.grupoId)} WHERE id = ${id(d.id)}`),
  'respuesta-descartar': (d) => sql`UPDATE respuestas SET descartada = true WHERE id = ${id(d.id)}`,
  // Alguien que confirmó y no estaba en la lista: lo suma con los datos del formulario.
  'respuesta-sumar': (d) => sql.begin(async (tx) => {
    const [r] = await tx`SELECT * FROM respuestas WHERE id = ${id(d.id)} AND grupo_id IS NULL FOR UPDATE`;
    if (!r) throw new ErrorUsuario('Esa respuesta ya estaba vinculada');
    const personas = r.personas as Persona[];
    const [g] = await tx`INSERT INTO grupos ${tx({
      nombre: r.nombre, telefono: r.telefono, lugares: Math.max(1, personas.length),
      integrantes: personas.map((p) => p.nombre).join(', ').slice(0, 500), es_ejemplo: r.es_ejemplo,
    })} RETURNING id`;
    await tx`UPDATE respuestas SET grupo_id = ${g!.id} WHERE id = ${r.id}`;
  }),
  // Para quien contesta por teléfono y no usa la web.
  'respuesta-anotar': async (d) => {
    const cantidades = [
      ['adulto', entero(d.adultos, 'Adultos', 0, 30)],
      ['menor', entero(d.menores, 'Menores', 0, 30)],
      ['bebe', entero(d.bebes, 'Bebés', 0, 30)],
    ] as const;
    const personas = cantidades.flatMap(([tipo, n]) =>
      Array.from({ length: n }, (_, i) => ({ nombre: `${tipo === 'bebe' ? 'bebé' : tipo} ${i + 1}`, tipo, dni: '', celular: '', restriccion: '', preferencia: '' })));
    const [g] = await sql`SELECT nombre, telefono, es_ejemplo FROM grupos WHERE id = ${id(d.grupoId)}`;
    if (!g) throw new ErrorUsuario('Ese grupo ya no está');
    await sql`INSERT INTO respuestas (grupo_id, nombre, telefono, asiste, personas, a_mano, es_ejemplo)
      VALUES (${id(d.grupoId)}, ${g.nombre}, ${g.telefono}, ${personas.length > 0}, ${sql.json(personas)}, true, ${g.es_ejemplo})`;
  },

  'pago-registrar': async (d) => {
    const fecha = texto(d.fecha, 'fecha', 10) || hoy();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) throw new ErrorUsuario('Revisá la fecha');
    if (fecha > hoy()) throw new ErrorUsuario('La fecha del pago no puede ser futura');
    const { base, ipc } = await leerPrecio();
    await sql`INSERT INTO pagos (grupo_id, monto, valor_tarjeta, fecha)
      VALUES (${id(d.grupoId)}, ${entero(d.monto, 'Monto', 1, 100_000_000)}, ${valorEn(fecha, base, ipc)}, ${fecha})`;
  },
  'pago-borrar': (d) => sql`DELETE FROM pagos WHERE id = ${id(d.id)}`,

  'ipc-guardar': async (d) => {
    const mes = texto(d.mes, 'mes', 7, true);
    const pct = Number(String(d.porcentaje).replace(',', '.'));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErrorUsuario('Revisá el mes');
    if (String(d.porcentaje ?? '').trim() === '' || !(pct >= -50 && pct <= 100)) throw new ErrorUsuario('Revisá el porcentaje');
    await sql`INSERT INTO ipc (mes, porcentaje) VALUES (${mes + '-01'}, ${pct})
      ON CONFLICT (mes) DO UPDATE SET porcentaje = excluded.porcentaje`;
  },
  'ipc-borrar': (d) => sql`DELETE FROM ipc WHERE mes = ${texto(d.mes, 'mes', 10, true)}`,

  'ejemplos-borrar': () => sql.begin(async (tx) => {
    await tx`DELETE FROM respuestas WHERE es_ejemplo`;
    await tx`DELETE FROM grupos WHERE es_ejemplo`;
  }),
};

export const GET: APIRoute = async ({ params, cookies }) => {
  if (!haySesion(cookies)) return json({ error: 'Entrá de nuevo' }, 401);
  if (params.accion !== 'estado') return json({ error: 'No existe' }, 404);
  return json(await leerEstado());
};

export const POST: APIRoute = ({ params, request, cookies }) =>
  atender(request, async (d) => {
    if (!haySesion(cookies)) throw new ErrorUsuario('La sesión venció. Entrá de nuevo.', 401);
    if (params.accion === 'salir') { cerrarSesion(cookies); return { ok: true }; }
    const nombre = params.accion ?? '';
    if (!Object.hasOwn(acciones, nombre)) throw new ErrorUsuario('No existe', 404);
    await acciones[nombre]!(d);
    return leerEstado();
  });
