/**
 * Firuletes de caligrafía. Cada trazo se describe por cómo dobla (curvatura) a
 * lo largo del recorrido, igual que se mueve la mano, y se dibuja con una
 * "pluma" inclinada: más gruesa al bajar, finita al cruzar.
 */
type Tramo = [largo: number, k0: number, k1: number];
export type Trazo = { x: number; y: number; angulo: number; tramos: Tramo[]; grosor?: number };
type Punto = { x: number; y: number; a: number };

const PASO = 3;

function recorrer({ x, y, angulo, tramos }: Trazo): Punto[] {
  let a = (angulo * Math.PI) / 180;
  const pts: Punto[] = [{ x, y, a }];
  for (const [largo, k0, k1] of tramos) {
    const n = Math.max(1, Math.round(largo / PASO));
    for (let i = 0; i < n; i++) {
      a += ((k0 + (k1 - k0) * ((i + 0.5) / n)) / 1000) * (largo / n);
      x += Math.cos(a) * (largo / n);
      y += Math.sin(a) * (largo / n);
      pts.push({ x, y, a });
    }
  }
  return pts;
}

const f = (n: number) => n.toFixed(1);

export function dibujar(trazo: Trazo) {
  const pts = recorrer(trazo);
  const max = trazo.grosor ?? 7;
  const pluma = (-38 * Math.PI) / 180;
  const izq: string[] = [];
  const der: string[] = [];
  pts.forEach((p, i) => {
    const punta = Math.min(1, i / 14, (pts.length - 1 - i) / 14);
    const w = ((0.9 + (max - 0.9) * Math.abs(Math.sin(p.a - pluma)) ** 1.6) * (0.25 + 0.75 * punta)) / 2;
    const nx = -Math.sin(p.a) * w;
    const ny = Math.cos(p.a) * w;
    izq.push(`${f(p.x + nx)} ${f(p.y + ny)}`);
    der.push(`${f(p.x - nx)} ${f(p.y - ny)}`);
  });
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return {
    relleno: `M${izq.join('L')}L${der.reverse().join('L')}Z`,
    centro: `M${pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1).map((p) => `${f(p.x)} ${f(p.y)}`).join('L')}`,
    ancho: max + 6,
    caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const,
  };
}

/** Los modelos se dibujan hacia la derecha desde el centro; `espejo` los repite a la izquierda. */
export const MODELOS: Record<string, { espejo: boolean; trazos: Trazo[] }> = {
  // Separador ancho: ola que termina en caracol, con un rulo que nace del medio.
  corona: {
    espejo: true,
    trazos: [
      { x: 0, y: 0, angulo: 38, grosor: 8, tramos: [[150, -9, 0], [150, 0, 9], [150, -10, -18], [170, -20, -48], [90, -50, -95]] },
      { x: 60, y: 34, angulo: -20, grosor: 5, tramos: [[120, -4, -18], [130, -20, -52], [70, -55, -110]] },
      { x: 236, y: 30, angulo: 40, grosor: 5, tramos: [[100, 6, 16], [120, 18, 52], [60, 55, 120]] },
    ],
  },
  // Lazo: dos vueltas grandes cruzadas.
  lazo: {
    espejo: true,
    trazos: [
      { x: 0, y: 0, angulo: -35, grosor: 8, tramos: [[170, 0, 12], [260, 14, 20], [200, 12, -8], [180, -12, -40], [80, -45, -100]] },
      { x: 0, y: 0, angulo: 30, grosor: 5, tramos: [[140, 0, -10], [160, -14, -40], [70, -45, -110]] },
    ],
  },
  // Trazo de esquina para la portada.
  esquina: {
    espejo: false,
    trazos: [
      { x: 0, y: 0, angulo: 12, grosor: 9, tramos: [[200, 2, -4], [180, -6, 16], [220, 18, 22], [200, 20, 46], [90, 50, 110]] },
      { x: 0, y: 0, angulo: 78, grosor: 9, tramos: [[180, -2, 4], [160, 6, -16], [200, -18, -24], [180, -22, -48], [80, -52, -115]] },
      { x: 60, y: 60, angulo: 45, grosor: 5, tramos: [[90, 0, 14], [120, 18, 60], [50, 65, 130]] },
    ],
  },
  // Rúbrica corta, para debajo de un título.
  rubrica: {
    espejo: false,
    trazos: [
      { x: 0, y: 0, angulo: 24, grosor: 7, tramos: [[130, -8, -4], [120, -10, 30], [108, 48, 48], [180, 12, -8], [150, -8, 4], [100, 10, 50], [50, 55, 120]] },
    ],
  },
};
