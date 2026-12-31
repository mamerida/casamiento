/** Todo lo que se lee en la invitación. Para cambiar un texto o una foto, es acá. */
export const boda = {
  ella: 'Anabella',
  el: 'Marito',
  nombresCompletos: 'Marito Merida y Anabella Ciullini',
  /** 13 h de Argentina */
  inicio: '2027-08-15T13:00:00-03:00',
  fin: '2027-08-16T00:00:00-03:00',
  fechaLarga: 'domingo 15 de agosto de 2027',
  lugar: 'Finca Martínez',
  zona: 'Mendoza',
  direccion: 'Castro Barros 1747, Coquimbito',
  mapa: 'https://maps.app.goo.gl/dr5K3Dh8RNeveHSd6',
  /** Vista previa: el mismo lugar del link, incrustado. */
  mapaIncrustado: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d13370!2d-68.7295655!3d-32.9614255!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x967e0d6fb6e74fdd%3A0x7cd33a5a42ecaa56!2sFinca%20Mart%C3%ADnez!5e0!3m2!1ses!2sar',
  coordenadas: { lat: -32.9614255, lon: -68.7295655 },
};

export type Foto = { foto: string; alt: string; frase: string; ancha?: boolean };

/**
 * El mazo: en cada visita salen algunas al azar. Para que una foto no aparezca
 * más, alcanza con borrar su renglón. En las frases, \n corta la línea.
 */
export const fotos: Foto[] = [
  { foto: 'cordillera', frase: 'La cordillera ya confirmó.\n¿Y vos?', alt: 'Marito y Anabella abrazados frente a la cordillera nevada' },
  { foto: 'montana', ancha: true, frase: 'Nos casamos y queremos que estés.', alt: 'Marito y Anabella sonriendo en la montaña' },
  { foto: 'canon', frase: 'Apuntá: 15 de agosto,\n13 horas.', alt: 'Marito y Anabella al sol, con un cañón detrás' },
  { foto: 'banco', frase: 'En el banco entramos dos.\nEn la finca, todos.', alt: 'Marito y Anabella sentados en un banco de troncos' },
  { foto: 'manada', ancha: true, frase: 'Subite atrás, al lado del perro.', alt: 'Marito y Anabella en el auto, con un perro en el asiento de atrás' },
  { foto: 'brindis', frase: 'Con copa o con lata, brindamos con vos.', alt: 'Marito y Anabella abrazados, con una lata en primer plano' },
  { foto: 'cine', frase: 'Próximo estreno:\n15 de agosto.', alt: 'Marito y Anabella en las butacas del cine' },
  { foto: 'drama', frase: 'Nuestra cara si no venís.', alt: 'Marito y Anabella haciendo trompita, muy dramáticos' },
  { foto: 'fiesta', frase: 'Esto fue el ensayo.\nEl 15 va en serio.', alt: 'Anabella con una vincha de corazones y Marito con anteojos de fuego' },
  { foto: 'mejilla', frase: 'En la foto entró media cara.\nEn la fiesta entran todos.', alt: 'Anabella tirando un beso y media cara de Marito' },
  { foto: 'lengua', frase: 'Prometemos portarnos bien.\nCasi.', alt: 'Anabella sacando la lengua y Marito poniendo cara de susto' },
  { foto: 'espejo', frase: 'Así, sí.\nEn pastel, no.', alt: 'Marito y Anabella frente al espejo, de negro y con anteojos de sol' },
  { foto: 'narices', ancha: true, frase: 'La nariz roja es opcional.\nVenir, no.', alt: 'Marito y Anabella con la nariz pintada' },
  { foto: 'vinedo', frase: 'Viñas, una copa y vos.\nEse es el plan.', alt: 'Marito y Anabella de fiesta entre las viñas, con una copa' },
  { foto: 'elegantes', frase: 'El look ya lo teníamos.\nFaltaba la fecha.', alt: 'Anabella de vestido bordó y Marito de traje gris' },
  { foto: 'combo', frase: 'El combo ya está armado.\nFaltás vos.', alt: 'Anabella abrazando a Marito desde atrás' },
  { foto: 'barra', frase: 'Te guardamos un lugar en la barra.', alt: 'Marito y Anabella en la barra de un bar' },
  { foto: 'show', frase: 'Tenés entrada en primera fila.', alt: 'Marito y Anabella en un show, con luces violetas' },
  { foto: 'mesa', frase: 'Ella ya está en la mesa.\nTe espera.', alt: 'Anabella sentada a la mesa de un restaurante' },
  { foto: 'abrazo', frase: 'Ella dijo que sí.\nKuka lo está pensando.', alt: 'Anabella abrazando a la perra Kuka' },
  { foto: 'serios', frase: 'Esta invitación va muy en serio.', alt: 'Marito y Anabella muy serios, con luz violeta' },
  { foto: 'mirada', frase: 'Pusimos la mejor cara.\nTraé la tuya.', alt: 'Anabella sonriendo y Marito levantando las cejas' },
  { foto: 'siesta', frase: 'Ese domingo no hay siesta.', alt: 'Marito y Anabella recién despiertos' },
  { foto: 'cerca', ancha: true, frase: 'Hacemos lugar para uno más.', alt: 'Marito y Anabella con las cabezas juntas' },
];

/** Cuántas salen por visita, sin contar la de Kuka. */
export const POR_VISITA = 5;

/** La última de todas, siempre. */
export const fotoKuka: Foto = {
  foto: 'kuka-carta', frase: 'Kuka.\nNo te fíes de esa carita.', alt: 'Kuka, con collar azul, mirando fijo a la cámara',
};

export const sitio = (url: URL) => (process.env.SITE_URL || url.origin).replace(/\/$/, '');

export function transferencia() {
  const { CBU, CBU_ALIAS, CBU_TITULAR } = process.env;
  return {
    cbu: CBU || '0000000000000000000000',
    alias: CBU_ALIAS || 'ALIAS.DE.EJEMPLO',
    titular: CBU_TITULAR || 'Titular de ejemplo',
    // Con que falte uno solo, la web avisa que todavía no transfieran.
    ejemplo: !(CBU && CBU_ALIAS && CBU_TITULAR),
  };
}
