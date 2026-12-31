import { sql } from './db.ts';
import { sugerir, type Sugerencia } from './match.ts';
import { hoy, pendiente, tarjetas, valorEn, VALOR_TARJETA, type Ipc, type Persona } from './precio.ts';

export type Respuesta = {
  id: number; grupoId: number | null; nombre: string; telefono: string; asiste: boolean;
  personas: Persona[]; mensaje: string; aMano: boolean; creado: string; sugerencias: Sugerencia[];
};
export type PagoFila = { id: number; grupoId: number; monto: number; valorTarjeta: number; fecha: string };
export type Situacion = 'sin responder' | 'no va' | 'debe' | 'parcial' | 'pagó';
export type Grupo = {
  id: number; nombre: string; integrantes: string; lugares: number; telefono: string; notas: string;
  esEjemplo: boolean; respuestas: Respuesta[]; pagos: PagoFila[];
  confirmados: number; pagado: number; pendiente: number; situacion: Situacion;
};
export type Estado = {
  valorBase: number; valorHoy: number; ipc: Ipc[];
  grupos: Grupo[]; sinMatchear: Respuesta[]; hayEjemplos: boolean;
};

/** El valor inicial es fijo (precio.ts); los aumentos por IPC salen del panel. */
export async function leerPrecio() {
  const base = VALOR_TARJETA;
  const ipc = [...await sql<Ipc[]>`SELECT to_char(mes, 'YYYY-MM-DD') AS mes, porcentaje::float AS porcentaje FROM ipc ORDER BY mes`];
  return { base, ipc, valorHoy: valorEn(hoy(), base, ipc) };
}

export async function leerEstado(): Promise<Estado> {
  const [precio, filas, resp, pagos, [ej]] = await Promise.all([
    leerPrecio(),
    sql`SELECT id, nombre, integrantes, lugares, telefono, notas, es_ejemplo AS "esEjemplo" FROM grupos ORDER BY lower(nombre)`,
    sql`SELECT id, grupo_id AS "grupoId", nombre, telefono, asiste, personas, mensaje, a_mano AS "aMano", creado
        FROM respuestas WHERE NOT descartada ORDER BY creado DESC, id DESC`,
    sql`SELECT id, grupo_id AS "grupoId", monto, valor_tarjeta AS "valorTarjeta", to_char(fecha, 'YYYY-MM-DD') AS fecha
        FROM pagos ORDER BY fecha, id`,
    sql`SELECT (EXISTS (SELECT 1 FROM grupos WHERE es_ejemplo) OR EXISTS (SELECT 1 FROM respuestas WHERE es_ejemplo)) AS hay`,
  ]);
  const respuestas = resp.map((r) => ({ ...r, sugerencias: [] })) as unknown as Respuesta[];
  const todosPagos = [...pagos] as unknown as PagoFila[];

  const grupos = filas.map((g) => {
    const suyas = respuestas.filter((r) => r.grupoId === g.id);
    const suyosPagos = todosPagos.filter((p) => p.grupoId === g.id);
    const personas = suyas.flatMap((r) => (r.asiste ? r.personas : []));
    const falta = pendiente(tarjetas(personas), suyosPagos, precio.valorHoy);
    const situacion: Situacion = !suyas.length ? 'sin responder'
      : !personas.length ? 'no va'
      : falta === 0 ? 'pagó'
      : suyosPagos.length ? 'parcial' : 'debe';
    return {
      ...g, respuestas: suyas, pagos: suyosPagos, confirmados: personas.length,
      pagado: suyosPagos.reduce((n, p) => n + p.monto, 0), pendiente: falta, situacion,
    } as Grupo;
  });

  return {
    valorBase: precio.base, valorHoy: precio.valorHoy, ipc: precio.ipc, grupos, hayEjemplos: ej!.hay,
    sinMatchear: respuestas.filter((r) => r.grupoId === null)
      .map((r) => ({ ...r, sugerencias: sugerir(r.nombre, r.telefono, grupos) })),
  };
}
