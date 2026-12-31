// Prepara las fotos para la web: npm run fotos
// Recorta, le da a cada una el tono gastado de una foto instantánea, y guarda sin
// metadata (sin ubicación, fecha ni datos del celular). Los originales no se tocan.
// Las .HEIC del iPhone se abren con sips, que viene con macOS.
import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGEN = 'fotos mario ana';
const DESTINO = 'public/fotos';
/**
 * archivo: parte del nombre del original. x, y: hacia dónde se corre el recorte
 * (0 = izquierda o arriba, 1 = derecha o abajo). zoom: cuánto se acerca.
 * ancha: para cuando las caras no entran en un cuadrado.
 */
const FOTOS = {
  cordillera: { archivo: '133ef91f', x: 1, y: 0.19, zoom: 1.15 },
  narices: { archivo: '9CA927FD', x: 0.5, y: 0, ancha: true },
  siesta: { archivo: 'IMG_0015', y: 0.55 },
  barra: { archivo: 'IMG_0108', x: 0.19, y: 0.87, zoom: 1.2 },
  espejo: { archivo: 'IMG_1004', y: 0.46 },
  abrazo: { archivo: 'IMG_1329', y: 0.77 },
  show: { archivo: 'IMG_1948', x: 0.36, y: 0.26, zoom: 1.25 },
  combo: { archivo: 'IMG_2338', y: 0.65 },
  cine: { archivo: 'IMG_2426', x: 0.44, y: 0.5 },
  drama: { archivo: 'IMG_2480', x: 0.44, y: 0.5 },
  mesa: { archivo: 'IMG_3328', y: 0.3 },
  fiesta: { archivo: 'IMG_4279', y: 0.77 },
  cerca: { archivo: 'IMG_4429', x: 0.5, y: 0.35, ancha: true },
  elegantes: { archivo: 'IMG_6062', y: 0.15 },
  mejilla: { archivo: 'IMG_6382', y: 0.3 },
  vinedo: { archivo: 'IMG_6494', x: 0.88, y: 0.22, zoom: 1.15 },
  mirada: { archivo: '1.27.55', y: 0.51 },
  serios: { archivo: '1.29.03', y: 0.3 },
  montana: { archivo: '1.32.41', x: 0.5, y: 0.6, ancha: true },
  banco: { archivo: '1.33.37', x: 0.77, y: 0.34, zoom: 1.5 },
  canon: { archivo: '1.34.09', x: 0.6, y: 1 },
  lengua: { archivo: '1.35.40', y: 0.3 },
  manada: { archivo: '1.37.58', x: 0.5, y: 0.2, ancha: true },
  brindis: { archivo: '1.41.21', x: 0.49, y: 0.5 },
  'kuka-carta': { archivo: 'kuka/4.webp', x: 0.58, y: 0.21, zoom: 1.9 },
  /** La del final, a pantalla completa: va entera y sin envejecer. */
  noche: { archivo: '1.31.01', entera: true },
};

const abrirHeic = promisify(execFile);
const temporal = await mkdtemp(join(tmpdir(), 'fotos-'));
await mkdir(DESTINO, { recursive: true });
const archivos = [...await readdir(ORIGEN), ...(await readdir(`${ORIGEN}/kuka`)).map((a) => `kuka/${a}`)];

/** Negros lavados, tono cálido y esquinas apenas más oscuras. */
const envejecer = (img, w, h) => img
  .modulate({ saturation: 0.86, brightness: 1.03 })
  .linear([0.89, 0.88, 0.82], [22, 19, 25])
  .composite([{
    blend: 'multiply',
    input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><radialGradient id="v" r=".75"><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#b9aeb4"/></radialGradient><rect width="100%" height="100%" fill="url(#v)"/></svg>`),
  }]);

async function preparar([nombre, f]) {
  const archivo = archivos.find((a) => a.includes(f.archivo));
  if (!archivo) return console.warn(`No encontré la foto ${f.archivo} (${nombre})`);
  let ruta = `${ORIGEN}/${archivo}`;
  if (/\.heic$/i.test(archivo)) {
    const jpg = join(temporal, `${nombre}.jpg`);
    await abrirHeic('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', ruta, '--out', jpg]);
    ruta = jpg;
  }
  const { data: derecha, info: o } = await sharp(ruta).autoOrient().toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  // Las capturas de pantalla traen un borde negro finito.
  const borde = /screenshot/i.test(archivo) ? 6 : 0;
  const [W, H] = [o.width - borde * 2, o.height - borde * 2];
  let img;
  if (f.entera) {
    img = sharp(derecha).extract({ left: borde, top: borde, width: W, height: H }).resize({ width: 1000, withoutEnlargement: true });
  } else {
    const proporcion = f.ancha ? 1.6 : 1;
    const ancho = Math.min(W, H * proporcion) / (f.zoom ?? 1);
    const alto = ancho / proporcion;
    const [w, h] = f.ancha ? [1120, 700] : [900, 900];
    img = envejecer(sharp(derecha).extract({
      left: Math.round(borde + (W - ancho) * (f.x ?? 0.5)), top: Math.round(borde + (H - alto) * (f.y ?? 0.5)),
      width: Math.floor(ancho), height: Math.floor(alto),
    }).resize(w, h, { kernel: 'lanczos3' }), w, h);
  }
  const info = await img.webp({ quality: 80 }).toFile(`${DESTINO}/${nombre}.webp`);
  const m = await sharp(`${DESTINO}/${nombre}.webp`).metadata();
  console.log(nombre, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`,
    m.exif || m.xmp || m.iptc ? 'CON metadata' : 'sin metadata');
}

const pendientes = Object.entries(FOTOS);
try {
  await Promise.all(Array.from({ length: 4 }, async () => { while (pendientes.length) await preparar(pendientes.shift()); }));
} finally {
  await rm(temporal, { recursive: true, force: true });
}
