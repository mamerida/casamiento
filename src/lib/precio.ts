export type Tipo = 'adulto' | 'menor' | 'bebe';
/** dni y celular quedan vacíos si la respuesta se anotó a mano desde el panel. */
export type Persona = { nombre: string; tipo: Tipo; dni: string; celular: string; restriccion: string; preferencia: string };
export type Ipc = { mes: string; porcentaje: number };
export type Pago = { monto: number; valorTarjeta: number };

/** Cuánto de una tarjeta paga cada uno: 12 o más, de 1 a 11, menos de 1 año. */
export const PARTE: Record<Tipo, number> = { adulto: 1, menor: 0.5, bebe: 0 };

/** Valor inicial de la tarjeta, en pesos. Los aumentos por IPC se cargan en el panel. */
export const VALOR_TARJETA = 120_000;

/** Valor de la tarjeta en una fecha (AAAA-MM-DD), redondeado a $100. */
export function valorEn(fecha: string, base: number, ipc: Ipc[]): number {
  const factor = ipc
    .filter((i) => i.mes <= fecha)
    .reduce((f, i) => f * (1 + i.porcentaje / 100), 1);
  return Math.round((base * factor) / 100) * 100;
}

/** Tarjetas enteras que suma un grupo: 2 adultos + 1 menor = 2,5. */
export const tarjetas = (personas: Pick<Persona, 'tipo'>[]) =>
  personas.reduce((n, p) => n + PARTE[p.tipo], 0);

/**
 * Cuánto falta pagar hoy. Cada pago cubre la parte de tarjeta que compraba
 * el día que se hizo; solo lo que queda sin cubrir se cobra al valor actual.
 */
export function pendiente(debe: number, pagos: Pago[], valorHoy: number): number {
  const cubiertas = pagos.reduce((n, p) => n + p.monto / p.valorTarjeta, 0);
  const falta = Math.round((debe - cubiertas) * valorHoy);
  return falta > 0 ? falta : 0;
}

/**
 * Todo lo que le falta pagar a un grupo si paga en esa fecha. Si todavía no
 * contestó, cuenta sus lugares como adultos.
 */
export function totalDelGrupo(
  g: { lugares: number; pagos: Pago[]; respuestas: { asiste: boolean; personas: Persona[] }[] },
  fecha: string, base: number, ipc: Ipc[],
) {
  const personas = g.respuestas.flatMap((r) => (r.asiste ? r.personas : []));
  const contesto = g.respuestas.length > 0;
  const valor = valorEn(fecha, base, ipc);
  const debe = contesto ? tarjetas(personas) : g.lugares;
  return { contesto, personas, tarjetas: debe, valor, total: pendiente(debe, g.pagos, valor) };
}

export const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-AR');

/** Fecha de hoy en Argentina, como AAAA-MM-DD. */
export const hoy = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
