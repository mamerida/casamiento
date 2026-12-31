import writeExcelFile from 'write-excel-file/node';
import type { Estado } from './estado.ts';
import { ahora, armarLista, contarTipo, EDADES, SITUACIONES } from './lista.ts';

const PLATA = '"$"#,##0';
const titulos = (...t: string[]) => t.map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#e9dff2', height: 20, alignVertical: 'center' as const }));
const texto = (value: string) => (value ? { value, type: String, wrap: true, alignVertical: 'top' as const } : null);
const numero = (value: number) => ({ value, type: Number, alignVertical: 'top' as const });
const plata = (value: number) => ({ value, type: Number, format: PLATA, alignVertical: 'top' as const });
const fecha = (value: string) => ({ value: new Date(`${value}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy', alignVertical: 'top' as const });
const anchos = (...a: number[]) => a.map((width) => ({ width }));

export function hacerExcel(estado: Estado): Promise<Buffer> {
  const l = armarLista(estado);
  const grupos = [...l.gruposQueVienen, ...l.sinResponder, ...l.noVienen];
  const resumen: [string, ReturnType<typeof texto> | ReturnType<typeof numero>][] = [
    ['Lista actualizada', texto(ahora())],
    ['Vienen', numero(l.confirmados.length)],
    ['Adultos', numero(l.adultos)], ['Menores de 1 a 11', numero(l.menores)], ['Bebés', numero(l.bebes)],
    ['Confirmados sin vincular a la lista', numero(l.sinVincular)],
    ['Grupos sin responder', numero(l.sinResponder.length)], ['Grupos que no vienen', numero(l.noVienen.length)],
    ['Valor de la tarjeta hoy', plata(estado.valorHoy)], ['Cobrado', plata(l.cobrado)], ['Falta cobrar', plata(l.falta)],
    ...(estado.hayEjemplos ? [['Atención', texto('Incluye gente de ejemplo')] as [string, ReturnType<typeof texto>]] : []),
  ];

  return writeExcelFile([
    {
      sheet: 'Confirmados', stickyRowsCount: 1, orientation: 'landscape', columns: anchos(30, 13, 16, 20, 28, 28, 22, 16),
      data: [
        titulos('Nombre', 'DNI', 'Edad', 'Celular', 'Grupo', 'Restricción', 'Preferencia', 'Pago'),
        ...l.confirmados.map((p) => [p.nombre, p.dni, EDADES[p.tipo], p.celular, p.grupo, p.restriccion, p.preferencia, p.pago].map(texto)),
      ],
    },
    {
      sheet: 'Grupos y pagos', stickyRowsCount: 1, stickyColumnsCount: 1, orientation: 'landscape',
      columns: anchos(28, 16, 9, 9, 9, 9, 9, 14, 14, 20, 40, 40, 30),
      data: [
        titulos('Grupo', 'Estado', 'Lugares', 'Vienen', 'Adultos', 'Menores', 'Bebés', 'Pagado', 'Falta', 'WhatsApp', 'Integrantes', 'Mensaje', 'Notas'),
        ...grupos.map((g) => [
          texto(g.nombre), texto(SITUACIONES[g.situacion]), numero(g.lugares), numero(g.confirmados),
          numero(contarTipo(g, 'adulto')), numero(contarTipo(g, 'menor')), numero(contarTipo(g, 'bebe')),
          plata(g.pagado), plata(g.pendiente), texto(g.telefono || (g.respuestas[0]?.telefono ?? '')), texto(g.integrantes),
          texto(g.respuestas.map((r) => r.mensaje).filter(Boolean).join(' / ')), texto(g.notas),
        ]),
      ],
    },
    {
      sheet: 'Cocina', stickyRowsCount: 1, columns: anchos(16, 30, 10, 70),
      data: [
        titulos('Tipo', 'Qué', 'Cuántos', 'Quiénes'),
        ...l.restricciones.map((c) => [texto('Restricción'), texto(c.que), numero(c.nombres.length), texto(c.nombres.join(', '))]),
        ...l.preferencias.map((c) => [texto('Preferencia'), texto(c.que), numero(c.nombres.length), texto(c.nombres.join(', '))]),
      ],
    },
    {
      sheet: 'Pagos', stickyRowsCount: 1, columns: anchos(14, 30, 16, 22),
      data: [
        titulos('Fecha', 'Grupo', 'Monto', 'Tarjeta ese día'),
        ...estado.grupos.flatMap((g) => g.pagos.map((p) => ({ ...p, grupo: g.nombre })))
          .sort((a, b) => a.fecha.localeCompare(b.fecha))
          .map((p) => [fecha(p.fecha), texto(p.grupo), plata(p.monto), plata(p.valorTarjeta)]),
      ],
    },
    { sheet: 'Resumen', columns: anchos(36, 30), data: resumen.map(([que, valor]) => [{ value: que, fontWeight: 'bold' as const }, valor && { ...valor, align: 'left' as const }]) },
  ], { fontFamily: 'Calibri', fontSize: 11 }).toBuffer();
}
