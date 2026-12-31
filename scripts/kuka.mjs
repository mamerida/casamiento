// Prepara a la Kuka para el final: node scripts/kuka.mjs
// Parte de los recortes sin fondo y les funde los bordes, para que salga de la oscuridad.
import sharp from 'sharp';

const ORIGEN = 'fotos mario ana/kuka';
/** Difumina: lo blanco del dibujo se ve, lo negro desaparece. */
const FOTOS = [
  { archivo: 'recorte-2.png', nombre: 'kuka-mira', alto: 760, suave: 15, caja: { left: 0, top: 398, width: 1500, height: 1460 },
    funde: (w, h) => `<linearGradient id="a" x2="0" y2="1"><stop offset=".5" stop-color="#fff"/><stop offset=".98" stop-color="#000"/></linearGradient>
      <linearGradient id="b"><stop offset="0" stop-color="#000"/><stop offset=".2" stop-color="#fff"/><stop offset=".78" stop-color="#fff"/><stop offset=".98" stop-color="#000"/></linearGradient>` },
  // Corta antes de la mano que la sostiene.
  { archivo: 'recorte-3.png', nombre: 'kuka-sonrie', alto: 760, suave: 17, caja: { left: 190, top: 256, width: 1230, height: 1190 },
    funde: () => `<linearGradient id="a" x2="0" y2="1"><stop offset=".66" stop-color="#fff"/><stop offset=".98" stop-color="#000"/></linearGradient>
      <linearGradient id="b" x1="0" y1=".86" x2=".34" y2=".52"><stop offset=".3" stop-color="#000"/><stop offset=".72" stop-color="#fff"/></linearGradient>` },
  { archivo: 'recorte-1.png', nombre: 'kuka-corre', alto: 272, suave: 4, caja: { left: 125, top: 76, width: 133, height: 136 } },
];

for (const f of FOTOS) {
  const base = await sharp(`${ORIGEN}/${f.archivo}`).extract(f.caja).png().toBuffer();
  const { data, info } = await sharp(base).resize({ height: f.alto, kernel: 'lanczos3' }).png().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  // Borde suave: se come el contorno duro del recorte y lo desvanece hacia adentro.
  const px = await sharp(data).ensureAlpha().raw().toBuffer();
  const aire = Math.round(f.suave * 3);
  const silueta = await sharp(data).ensureAlpha().extractChannel(3).png().toBuffer();
  const amplia = await sharp(silueta).extend({ top: aire, bottom: aire, left: aire, right: aire, background: '#000' }).png().toBuffer();
  const difusa = await sharp(amplia).blur(f.suave).png().toBuffer();
  const borde = await sharp(difusa).extract({ left: aire, top: aire, width: w, height: h }).greyscale().raw().toBuffer();
  const cb = borde.length / (w * h);
  for (let i = 0; i < w * h; i++) {
    const t = Math.min(1, Math.max(0, (borde[i * cb] / 255 - 0.42) / 0.5));
    px[i * 4 + 3] = Math.round(px[i * 4 + 3] * t * t * (3 - 2 * t));
  }
  if (f.funde) {
    // Dos fundidos multiplicados: uno vertical y otro lateral.
    const capa = (id) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>${f.funde(w, h)}</defs><rect width="100%" height="100%" fill="url(#${id})"/></svg>`)).greyscale().raw().toBuffer();
    const [a, b] = await Promise.all([capa('a'), capa('b')]);
    const canales = a.length / (w * h);
    for (let i = 0; i < w * h; i++) px[i * 4 + 3] = Math.round((px[i * 4 + 3] * a[i * canales] * b[i * canales]) / 65025);
  }
  const r = await sharp(px, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 80, alphaQuality: 85 }).toFile(`public/fotos/${f.nombre}.webp`);
  console.log(f.nombre, `${r.width}x${r.height}`, `${Math.round(r.size / 1024)} KB`);
}
