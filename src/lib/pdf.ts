import PDFDocument from 'pdfkit';
import comun from '../fuentes/alegreya-sans-400.ttf?inline';
import gruesa from '../fuentes/alegreya-sans-700.ttf?inline';
import { boda } from './boda.ts';
import { verDni } from './dni.ts';
import type { Estado } from './estado.ts';
import { ahora, armarLista, SITUACIONES, type Confirmado } from './lista.ts';
import { pesos, type Tipo } from './precio.ts';

const TINTA = '#43264f';
const GRIS = '#6b4c78';
const LINEA = '#ddd0e6';
const FONDO = '#f0e8f5';
const MARGEN = 42;
const EDAD: Record<Tipo, string> = { adulto: 'Adulto', menor: 'Menor', bebe: 'Bebé' };
/** Números a la misma altura que las mayúsculas, más fáciles de leer en una lista. */
const CIFRAS: PDFKit.Mixins.TextOptions = { features: ['lnum'] };
const fuente = (dato: string) => Buffer.from(dato.slice(dato.indexOf(',') + 1), 'base64');

/** La letra no trae emojis ni otros alfabetos: saca lo que saldría como un cuadradito. */
const imprimible = (t: string) => [...t].map((l) => {
  const entra = (x: string) => /^[\u0020-\u007e\u00a0-\u00ff‘’“”–—…•]+$/.test(x);
  if (entra(l)) return l;
  const pelada = l.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return pelada && entra(pelada) ? pelada : '';
}).join('').trim();

type Columna = { titulo: string; ancho: number; derecha?: boolean };

export function hacerPdf(estado: Estado): Promise<Buffer> {
  const l = armarLista(estado);
  const doc = new PDFDocument({
    size: 'A4', layout: 'landscape', margin: MARGEN, bufferPages: true, font: fuente(comun) as unknown as string,
    info: { Title: 'Invitados confirmados', Author: boda.nombresCompletos },
  });
  const partes: Buffer[] = [];
  const listo = new Promise<Buffer>((bien, mal) => {
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => bien(Buffer.concat(partes)));
    doc.on('error', mal);
  });
  doc.registerFont('comun', fuente(comun)).registerFont('gruesa', fuente(gruesa));
  const ancho = doc.page.width - MARGEN * 2;
  const fondo = doc.page.height - MARGEN - 18; // deja lugar para el número de página

  const escribir = (t: string, tamano: number, { negrita = false, color = TINTA, aire = 0 } = {}) => {
    doc.font(negrita ? 'gruesa' : 'comun').fontSize(tamano).fillColor(color).text(imprimible(t), MARGEN, doc.y, { ...CIFRAS, width: ancho });
    doc.y += aire;
  };
  const seccion = (t: string, minimo = 80) => {
    if (doc.y + 24 + minimo > fondo) doc.addPage();
    else doc.y += 20;
    escribir(t, 15, { negrita: true, aire: 5 });
  };

  const tabla = (columnas: Columna[], filas: string[][]) => {
    const total = columnas.reduce((n, c) => n + c.ancho, 0);
    const cols = columnas.map((c) => ({ ...c, ancho: (c.ancho / total) * ancho }));
    const fila = (celdas: string[], cabeza: boolean) => {
      doc.font(cabeza ? 'gruesa' : 'comun').fontSize(10);
      const textos = celdas.map(imprimible);
      const alto = Math.max(...textos.map((t, i) => doc.heightOfString(t || ' ', { width: cols[i]!.ancho - 12 }))) + 8;
      if (doc.y + alto > fondo) {
        doc.addPage();
        if (!cabeza) { fila(columnas.map((c) => c.titulo), true); doc.font('comun').fontSize(10); }
      }
      const y = doc.y;
      if (cabeza) doc.rect(MARGEN, y, ancho, alto).fill(FONDO);
      let x = MARGEN;
      textos.forEach((t, i) => {
        doc.fillColor(TINTA).text(t, x + 6, y + 4, { ...CIFRAS, width: cols[i]!.ancho - 12, align: cols[i]!.derecha ? 'right' : 'left' });
        x += cols[i]!.ancho;
      });
      doc.moveTo(MARGEN, y + alto).lineTo(MARGEN + ancho, y + alto).lineWidth(0.5).stroke(LINEA);
      doc.y = y + alto;
    };
    fila(columnas.map((c) => c.titulo), true);
    filas.forEach((f) => fila(f, false));
  };

  escribir('Invitados confirmados', 25, { negrita: true });
  escribir(`Casamiento de ${boda.nombresCompletos}`, 13);
  escribir(`${boda.fechaLarga[0]!.toUpperCase()}${boda.fechaLarga.slice(1)}, 13 hs. ${boda.lugar}, ${boda.direccion}, ${boda.zona}.`, 11, { color: GRIS });
  escribir(`Lista del ${ahora()} h.${estado.hayEjemplos ? ' Incluye gente de ejemplo.' : ''}`, 11, { color: GRIS, aire: 12 });

  const numeros: [string, string, string][] = [
    ['Vienen', String(l.confirmados.length), `${l.adultos} adultos, ${l.menores} menores, ${l.bebes} bebés`],
    ['Cobrado', pesos(l.cobrado), `Tarjeta hoy: ${pesos(estado.valorHoy)}`],
    ['Falta cobrar', pesos(l.falta), 'De quienes ya confirmaron'],
    ['Sin responder', String(l.sinResponder.length), `de ${estado.grupos.length} grupos`],
  ];
  const y0 = doc.y;
  const paso = ancho / numeros.length;
  numeros.forEach(([que, cuanto, detalle], i) => {
    const caja = { ...CIFRAS, width: paso - 10 };
    doc.font('comun').fontSize(10).fillColor(GRIS).text(que, MARGEN + paso * i, y0, caja);
    doc.font('gruesa').fontSize(19).fillColor(TINTA).text(cuanto, MARGEN + paso * i, y0 + 12, caja);
    doc.font('comun').fontSize(9).fillColor(GRIS).text(detalle, MARGEN + paso * i, y0 + 36, caja);
  });
  doc.y = y0 + 58;

  seccion('Quiénes vienen');
  if (l.confirmados.length) {
    const comida = (p: Confirmado) => [p.restriccion, p.preferencia].filter(Boolean).join(', ');
    tabla(
      [{ titulo: '', ancho: 5, derecha: true }, { titulo: 'Nombre', ancho: 24 }, { titulo: 'DNI', ancho: 11 }, { titulo: 'Edad', ancho: 8 }, { titulo: 'Celular', ancho: 16 }, { titulo: 'Grupo', ancho: 21 }, { titulo: 'Comida', ancho: 24 }, { titulo: 'Pago', ancho: 13 }],
      l.confirmados.map((p, i) => [String(i + 1), p.nombre, verDni(p.dni), EDAD[p.tipo], p.celular, p.grupo, comida(p), p.pago]),
    );
  } else escribir('Todavía no confirmó nadie.', 11, { color: GRIS });
  if (l.sinVincular) { doc.y += 6; escribir(`“Sin vincular” (${l.sinVincular}): confirmaron por la web y falta asignarlos a un grupo. El panel los suma recién cuando los vinculan.`, 10, { color: GRIS }); }

  if (l.restricciones.length + l.preferencias.length) {
    seccion('Para la cocina');
    tabla(
      [{ titulo: 'Qué', ancho: 30 }, { titulo: 'Cuántos', ancho: 12, derecha: true }, { titulo: 'Quiénes', ancho: 58 }],
      [...l.restricciones, ...l.preferencias].map((c) => [c.que, String(c.nombres.length), c.nombres.join(', ')]),
    );
  }
  if (l.gruposQueVienen.length) {
    seccion('Pagos por grupo');
    tabla(
      [{ titulo: 'Grupo', ancho: 36 }, { titulo: 'Vienen', ancho: 12, derecha: true }, { titulo: 'Pagado', ancho: 18, derecha: true }, { titulo: 'Falta', ancho: 18, derecha: true }, { titulo: 'Estado', ancho: 18 }],
      l.gruposQueVienen.map((g) => [g.nombre, `${g.confirmados} de ${g.lugares}`, pesos(g.pagado), pesos(g.pendiente), SITUACIONES[g.situacion]]),
    );
  }
  for (const [titulo, grupos] of [['Sin responder', l.sinResponder], ['No vienen', l.noVienen]] as const) {
    if (!grupos.length) continue;
    seccion(titulo, 20);
    escribir(grupos.map((g) => g.nombre).join(', ') + '.', 11);
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // si no, escribir tan abajo agrega una hoja
    doc.font('comun').fontSize(9).fillColor(GRIS).text(`${i + 1} de ${count}`, MARGEN, doc.page.height - MARGEN, { ...CIFRAS, width: ancho, align: 'right' });
  }
  doc.end();
  return listo;
}
