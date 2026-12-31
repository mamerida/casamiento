/**
 * Prueba la web entera: levanta el sitio armado contra una base aparte
 * (boda_test, que se crea y se borra sola) y le habla como un navegador.
 * Nunca se conecta a la base "boda", donde están los invitados de verdad.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request as pedir } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import postgres from 'postgres';
import type { Estado, Grupo } from '../src/lib/estado.ts';
import { hoy, VALOR_TARJETA } from '../src/lib/precio.ts';

const BASE = 'boda_test';
const PUERTO = 4398;
const WEB = `http://localhost:${PUERTO}`;
const CLAVE = 'clave-de-los-tests';
const servidorDb = `postgres://boda:${parseEnv(readFileSync('.env', 'utf8')).DB_PASSWORD}@127.0.0.1:5544`;

let sql: postgres.Sql;
let web: ChildProcess;
let sesion = '';
let registro = '';

const enPostgres = async (...ordenes: string[]) => {
  const pg = postgres(`${servidorDb}/postgres`, { max: 1, onnotice: () => {} });
  try { for (const o of ordenes) await pg.unsafe(o); } finally { await pg.end(); }
};

/** Lo que corre el contenedor al arrancar. */
const prepararBase = () => execFileSync(process.execPath, ['scripts/base.mjs'],
  { encoding: 'utf8', env: { PATH: process.env.PATH, DATABASE_URL: `${servidorDb}/${BASE}` } });

before(async () => {
  try {
    await enPostgres(`DROP DATABASE IF EXISTS ${BASE} WITH (FORCE)`, `CREATE DATABASE ${BASE}`);
  } catch (e) {
    throw new Error('No pude usar Postgres. ¿Está levantado? Probá con: docker compose up -d db', { cause: e });
  }
  sql = postgres(`${servidorDb}/${BASE}`, { max: 1, onnotice: () => {} });
  prepararBase();

  web = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: {
      PATH: process.env.PATH, HOST: '127.0.0.1', PORT: String(PUERTO), SITE_URL: WEB, CABECERA_IP: 'cf-connecting-ip',
      DATABASE_URL: `${servidorDb}/${BASE}`, ADMIN_PASSWORD: CLAVE, SESSION_SECRET: 'secreto-de-los-tests',
    },
  });
  for (const salida of [web.stdout!, web.stderr!]) salida.on('data', (d) => { registro += d; });
  for (let i = 0; i < 100; i++) {
    if (web.exitCode !== null) break;
    if (await fetch(`${WEB}/robots.txt`).then((r) => r.ok, () => false)) {
      const r = await enviar('/api/admin/entrar', { clave: CLAVE }, '');
      assert.equal(r.status, 200);
      sesion = r.headers.get('set-cookie')!.split(';')[0]!;
      return;
    }
    await new Promise((listo) => setTimeout(listo, 100));
  }
  throw new Error(`El sitio no arrancó:\n${registro}`);
});

after(async () => {
  web?.kill();
  await sql?.end();
  await enPostgres(`DROP DATABASE IF EXISTS ${BASE} WITH (FORCE)`);
});

/** `desde` simula a otro visitante, como lo informaría Cloudflare. */
const enviar = (ruta: string, datos: unknown, cookie = sesion, desde = '') =>
  fetch(WEB + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie, ...(desde && { 'cf-connecting-ip': desde }) }, body: JSON.stringify(datos), redirect: 'manual' });
const ver = (ruta: string, cookie = '') => fetch(WEB + ruta, { headers: { cookie }, redirect: 'manual' });

/** Hace algo en el panel y devuelve cómo quedó. */
async function panel(accion: string, datos: Record<string, unknown> = {}): Promise<Estado> {
  const r = await enviar(`/api/admin/${accion}`, datos);
  const cuerpo = await r.json();
  assert.equal(r.status, 200, `${accion}: ${cuerpo.error}`);
  return cuerpo;
}
/** Lo mismo, pero esperando que lo rechace. Devuelve el mensaje. */
async function rechaza(ruta: string, datos: unknown): Promise<string> {
  const r = await enviar(ruta, datos);
  assert.equal(r.status, 400, `${ruta} tendría que rechazar ${JSON.stringify(datos)}`);
  return (await r.json()).error;
}
const buscar = (e: Estado, nombre: string) => e.grupos.find((g) => g.nombre === nombre);
async function nuevoGrupo(nombre: string, lugares = 2, telefono = ''): Promise<Grupo> {
  return buscar(await panel('grupo-guardar', { nombre, lugares: String(lugares), telefono, integrantes: '', notas: '' }), nombre)!;
}
let dniLibre = 20_000_000;
const persona = (nombre: string, tipo = 'adulto', restriccion = '', preferencia = '') =>
  ({ nombre, tipo, dni: String(dniLibre++), celular: tipo === 'adulto' ? '261 555 9999' : '', restriccion, preferencia });
async function confirma(nombre: string, telefono: string, personas = [persona(nombre)]) {
  const r = await enviar('/api/confirmar', { nombre, telefono, asiste: true, personas, mensaje: '', demora: 9000 }, '');
  assert.equal(r.status, 200, await r.clone().text());
  const e = await panel('respuesta-vincular', { id: 1_999_999_999, grupoId: null }); // no cambia nada: trae el estado
  return { ...(await r.json()), respuesta: e.sinMatchear.find((x) => x.nombre === nombre)! };
}

test('al volver a publicar, la base conserva todo lo que tenía', async () => {
  const g = await nuevoGrupo('Sigue Acá', 4);
  assert.match(prepararBase(), /ya tiene sus tablas/);
  assert.equal((await sql`SELECT lugares FROM grupos WHERE id = ${g.id}`)[0]?.lugares, 4);
  assert.throws(() => execFileSync(process.execPath, ['scripts/base.mjs'], { env: { PATH: process.env.PATH }, stdio: 'pipe' }), /Falta DATABASE_URL/);
});

// ---------- Lo que ven los invitados ----------

test('la invitación abre con los nombres, el nombre de la pestaña y Kuka al final', async () => {
  const r = await ver('/');
  const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(html, /<title>Ana y Marito casamiento<\/title>/);
  assert.match(html, /rel="icon" href="\/kuka\.svg"/);
  assert.match(html, /<h1[^>]*>.*Marito.*Anabella.*<\/h1>/s);
  assert.match(html, /href="\/confirmar"/);
  assert.match(html, /<a class="bajar" href="#fotos"/); // la señal para que bajen
  assert.match(html, /id="fotos"/);
  assert.match(html, /id="mapa"/); // a donde lleva "Ver el mapa" después de confirmar
  const fotos = [...html.matchAll(/<img[^>]+src="\/fotos\/([\w-]+)\.webp"/g)].map((m) => m[1]!);
  const mazo = fotos.slice(0, fotos.indexOf('kuka-carta') + 1);
  assert.equal(mazo.length, 6);
  assert.equal(new Set(mazo).size, 6);
});

test('las demás páginas públicas y los archivos que usan responden', async () => {
  for (const ruta of ['/confirmar', '/admin', '/casamiento.ics', '/sitemap.xml', '/vista-previa.jpg', '/kuka.svg']) {
    assert.equal((await ver(ruta)).status, 200, ruta);
  }
});

test('el formulario primero pregunta si vienen, y nada más', async () => {
  const html = await (await ver('/confirmar')).text();
  const formulario = html.slice(html.indexOf('<form'), html.indexOf('</form>'));
  assert.match(formulario, /Sí, voy.*No puedo/s);
  assert.doesNotMatch(formulario, /nombre y apellido|WhatsApp|DNI|<textarea|<button/);
});

test('al confirmar se guarda la respuesta y se muestra cuánto pagar', async () => {
  const { total, transferencia, respuesta } = await confirma('Olga Prueba', '261 555 0001', [
    persona('Olga Prueba', 'adulto', 'Celiaquía (sin TACC)'), persona('Raúl Prueba', 'adulto', '', 'Vegano'),
    persona('Nene Prueba', 'menor'), persona('Beba Prueba', 'bebe'),
  ]);
  assert.equal(total, VALOR_TARJETA * 2.5);
  assert.ok(transferencia);
  assert.equal(respuesta.personas.length, 4);
  assert.equal(respuesta.personas[0]!.restriccion, 'Celiaquía (sin TACC)');
  assert.equal(respuesta.personas[1]!.preferencia, 'Vegano');
});

test('quien no puede venir también queda anotado', async () => {
  const r = await enviar('/api/confirmar', { nombre: 'Hugo Ausente', telefono: '261 555 0002', asiste: false, mensaje: 'Los quiero', demora: 9000 }, '');
  assert.deepEqual(await r.json(), { asiste: false });
  const [fila] = await sql`SELECT asiste, mensaje FROM respuestas WHERE nombre = 'Hugo Ausente'`;
  assert.deepEqual({ ...fila }, { asiste: false, mensaje: 'Los quiero' });
});

test('el formulario rechaza lo incompleto y no guarda nada', async () => {
  const bien = { nombre: 'Falla Prueba', telefono: '261 555 0003', asiste: true, personas: [persona('Falla Prueba')], mensaje: '', demora: 9000 };
  assert.match(await rechaza('/api/confirmar', { ...bien, nombre: ' ' }), /nombre/);
  assert.match(await rechaza('/api/confirmar', { ...bien, telefono: '123' }), /celular/);
  assert.match(await rechaza('/api/confirmar', { ...bien, asiste: undefined }), /venís/);
  await rechaza('/api/confirmar', { ...bien, personas: [] });
  await rechaza('/api/confirmar', { ...bien, personas: [persona('Falla Prueba', 'gratis')] });
  await enviar('/api/confirmar', { ...bien, sitio: 'soy un bot' }, '');
  const deOtroSitio = await fetch(`${WEB}/api/confirmar`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(bien) });
  assert.equal(deOtroSitio.ok, false);
  assert.equal((await sql`SELECT 1 FROM respuestas WHERE nombre = 'Falla Prueba'`).length, 0);
});

test('cada persona se anota con su DNI y su celular', async () => {
  const { respuesta } = await confirma('Delia Documento', '261 555 0013', [
    { ...persona('Delia Documento'), dni: '30.123.456', celular: '261 555 0013' },
    { ...persona('Omar Documento'), dni: 'aaf 123456', celular: '+54 9 261 555-0014' },
    { ...persona('Nene Documento', 'menor'), dni: '55123456' },
    { ...persona('Beba Documento', 'bebe'), dni: '60123456' },
  ]);
  assert.deepEqual(respuesta.personas.map((p) => [p.dni, p.celular]),
    [['30123456', '261 555 0013'], ['AAF123456', '+54 9 261 555-0014'], ['55123456', ''], ['60123456', '']]);

  const base = persona('Falla Documento');
  const mandar = (...personas: object[]) => rechaza('/api/confirmar', { nombre: 'Falla Documento', telefono: '261 555 0015', asiste: true, personas, mensaje: '', demora: 9000 });
  assert.match(await mandar({ ...base, dni: '' }), /DNI de Falla/);
  assert.match(await mandar({ ...base, dni: '123' }), /DNI de Falla/);
  assert.match(await mandar(base, { ...persona('Bebé Sin DNI', 'bebe'), dni: undefined }), /DNI de Bebé/);
  assert.match(await mandar({ ...base, celular: '' }), /celular de Falla/);
  assert.match(await mandar(base, { ...persona('Nene Mal', 'menor'), celular: '12' }), /celular de Nene/);
  assert.match(await mandar({ ...base, dni: '30.123.456' }, { ...persona('Repetido'), dni: '30123456' }), /Repetido es igual/);
  assert.equal((await sql`SELECT 1 FROM respuestas WHERE nombre = 'Falla Documento'`).length, 0);
});

// ---------- Que el panel sea privado ----------

test('sin entrar no se ve ni se cambia nada del panel', async () => {
  const g = await nuevoGrupo('Grupo Secreto');
  const vencida = `boda_panel=${Date.now() + 1e9}.${'a'.repeat(64)}`;
  for (const cookie of ['', vencida]) {
    assert.equal((await ver('/api/admin/estado', cookie)).status, 401);
    assert.equal((await enviar('/api/admin/grupo-borrar', { id: g.id }, cookie)).status, 401);
    for (const archivo of ['lista.xlsx', 'lista.pdf']) {
      const r = await ver(`/api/admin/${archivo}`, cookie);
      assert.equal(r.status, 302, archivo);
      assert.equal(r.headers.get('location'), '/admin');
    }
    assert.doesNotMatch(await (await ver('/admin', cookie)).text(), /Grupo Secreto/);
  }
  assert.equal((await sql`SELECT 1 FROM grupos WHERE id = ${g.id}`).length, 1);
});

// ---------- La lista de invitados ----------

test('se puede agregar, corregir y borrar un grupo', async () => {
  const g = await nuevoGrupo('Andea Tipeo', 3);
  let e = await panel('grupo-guardar', { id: g.id, nombre: "Andrea D'Tipeo", lugares: '4', telefono: '261 555 0004', integrantes: 'Andrea, Ñoqui', notas: 'Mesa 2' });
  assert.equal(buscar(e, 'Andea Tipeo'), undefined);
  const corregido = buscar(e, "Andrea D'Tipeo")!;
  assert.deepEqual(
    [corregido.id, corregido.lugares, corregido.telefono, corregido.integrantes, corregido.notas],
    [g.id, 4, '261 555 0004', 'Andrea, Ñoqui', 'Mesa 2'],
  );
  assert.match(await rechaza('/api/admin/grupo-guardar', { id: g.id, nombre: '  ', lugares: '4' }), /nombre/);
  e = await panel('grupo-borrar', { id: g.id });
  assert.equal(buscar(e, "Andrea D'Tipeo"), undefined);
});

test('cambiar los invitados de un grupo no toca a los demás', async () => {
  const datos = { nombre: 'Grupo Cantidad', telefono: '261 555 0005', integrantes: '', notas: '' };
  const g = await nuevoGrupo('Grupo Cantidad', 2, '261 555 0005');
  const vecino = await nuevoGrupo('Grupo Vecino', 3);
  const e = await panel('grupo-guardar', { ...datos, id: g.id, lugares: '5' });
  assert.deepEqual(buscar(e, 'Grupo Cantidad'), { ...g, lugares: 5 });
  assert.deepEqual(buscar(e, 'Grupo Vecino'), vecino);
  for (const lugares of [0, 31, 2.5, 'dos', null]) await rechaza('/api/admin/grupo-guardar', { ...datos, id: g.id, lugares });
  assert.equal((await sql`SELECT lugares FROM grupos WHERE id = ${g.id}`)[0]!.lugares, 5);
});

test('pegar una lista carga todos los renglones, o ninguno si hay un error', async () => {
  const e = await panel('grupo-lista', { lista: 'Pegada Uno; 4; 261 555 0006; Ana, Luis\n\nPegada Dos\nPegada Tres\t3' });
  assert.deepEqual(['Pegada Uno', 'Pegada Dos', 'Pegada Tres'].map((n) => buscar(e, n)?.lugares), [4, 1, 3]);
  assert.match(await rechaza('/api/admin/grupo-lista', { lista: 'Pegada Cuatro; 2\nPegada Cinco; muchos' }), /Línea 2/);
  assert.equal((await sql`SELECT 1 FROM grupos WHERE nombre = 'Pegada Cuatro'`).length, 0);
});

test('"npm run lista" guarda la lista y se puede cargar dos veces sin repetir a nadie', async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'lista-'));
  try {
    await panel('grupo-guardar', { nombre: "Ñata O'Prueba", lugares: '2', telefono: '261 555 0007', integrantes: 'Ñata; "Pepe"', notas: 'Dos\nrenglones' });
    const archivo = join(carpeta, 'invitados.sql');
    execFileSync(process.execPath, ['scripts/lista.mjs', archivo], { env: { ...process.env, BASE } });
    const leer = async () => [...await sql`SELECT nombre, lugares, integrantes, telefono, notas FROM grupos ORDER BY nombre`].map((f) => ({ ...f }));
    const original = await leer();
    // Se carga en una lista vacía, como en un servidor nuevo, y se deja todo como estaba.
    await sql.unsafe('BEGIN; CREATE TEMP TABLE grupos (LIKE public.grupos INCLUDING ALL); COMMIT;');
    assert.deepEqual(await leer(), []);
    const carga = readFileSync(archivo, 'utf8');
    await sql.unsafe(carga);
    assert.deepEqual(await leer(), original);
    await sql.unsafe(carga);
    assert.deepEqual(await leer(), original);

    // La versión para pegar en el panel trae lo mismo, menos las notas.
    await sql.unsafe('DROP TABLE pg_temp.grupos; CREATE TEMP TABLE antes AS SELECT max(id) AS id FROM public.grupos');
    await panel('grupo-lista', { lista: readFileSync(join(carpeta, 'invitados.txt'), 'utf8') });
    const pegados = await sql`SELECT nombre, lugares, integrantes, telefono FROM grupos WHERE id > (SELECT id FROM antes) ORDER BY nombre`;
    assert.deepEqual(pegados.map((f) => ({ ...f })),
      original.map(({ notas: _, ...g }) => ({ ...g, integrantes: g.integrantes.replaceAll(';', ',') })));
    await sql`DELETE FROM grupos WHERE id > (SELECT id FROM antes)`;
  } finally {
    await sql.unsafe('DROP TABLE IF EXISTS pg_temp.antes');
    await sql.unsafe('DROP TABLE IF EXISTS pg_temp.grupos');
    rmSync(carpeta, { recursive: true });
  }
});

// ---------- Vincular respuestas ----------

test('una respuesta se vincula al grupo sugerido, se desvincula y se descarta', async () => {
  const g = await nuevoGrupo('Familia Zapallo', 2, '261 555 0008');
  const { respuesta } = await confirma('Mirta Zapallo', '2615550008', [persona('Mirta Zapallo'), persona('Tito Zapallo', 'menor')]);
  assert.equal(respuesta.sugerencias[0]?.id, g.id);

  let e = await panel('respuesta-vincular', { id: respuesta.id, grupoId: g.id });
  let grupo = buscar(e, 'Familia Zapallo')!;
  assert.deepEqual([grupo.confirmados, grupo.pendiente, grupo.situacion], [2, VALOR_TARJETA * 1.5, 'debe']);
  assert.ok(!e.sinMatchear.some((r) => r.id === respuesta.id));

  e = await panel('respuesta-vincular', { id: respuesta.id, grupoId: null });
  grupo = buscar(e, 'Familia Zapallo')!;
  assert.deepEqual([grupo.confirmados, grupo.situacion], [0, 'sin responder']);
  assert.ok(e.sinMatchear.some((r) => r.id === respuesta.id));

  e = await panel('respuesta-descartar', { id: respuesta.id });
  assert.ok(!e.sinMatchear.some((r) => r.id === respuesta.id));
});

test('quien confirmó sin estar en la lista se suma una sola vez', async () => {
  const { respuesta } = await confirma('Colado Prueba', '261 555 0009', [persona('Colado Prueba'), persona('Otro Colado')]);
  const g = buscar(await panel('respuesta-sumar', { id: respuesta.id }), 'Colado Prueba')!;
  assert.deepEqual([g.lugares, g.confirmados, g.telefono], [2, 2, '261 555 0009']);
  await rechaza('/api/admin/respuesta-sumar', { id: respuesta.id });
});

test('una respuesta anotada a mano cuenta igual que una de la web', async () => {
  const g = await nuevoGrupo('Grupo Teléfono', 4);
  let e = await panel('respuesta-anotar', { grupoId: g.id, adultos: '2', menores: '1', bebes: '1' });
  assert.deepEqual([buscar(e, 'Grupo Teléfono')!.confirmados, buscar(e, 'Grupo Teléfono')!.pendiente], [4, VALOR_TARJETA * 2.5]);
  const otro = await nuevoGrupo('Grupo Que No Va');
  e = await panel('respuesta-anotar', { grupoId: otro.id, adultos: '0', menores: '0', bebes: '0' });
  assert.equal(buscar(e, 'Grupo Que No Va')!.situacion, 'no va');
});

/** Lo que manda "Editar" al guardar. `noViene` va solo si cambiaron el tilde. */
const editar = async (g: Grupo, cambios: Record<string, unknown> = {}) =>
  buscar(await panel('grupo-guardar', { id: g.id, nombre: g.nombre, lugares: String(g.lugares), telefono: g.telefono, integrantes: g.integrantes, notas: g.notas, ...cambios }), g.nombre)!;
const cuenta = (g: Grupo) => [g.situacion, g.confirmados, g.pendiente, g.pagado, g.lugares, g.respuestas.length];

test('el tilde "No viene" deja al grupo igual que si hubiera avisado por la web', async () => {
  const web = await nuevoGrupo('Ausente Web', 3, '261 555 0017');
  await enviar('/api/confirmar', { nombre: 'Ausente Web', telefono: '261 555 0017', asiste: false, mensaje: '', demora: 9000 }, '');
  const aviso = (await panel('respuesta-vincular', { id: 1_999_999_999, grupoId: null })).sinMatchear.find((r) => r.nombre === 'Ausente Web')!;
  const porWeb = buscar(await panel('respuesta-vincular', { id: aviso.id, grupoId: web.id }), 'Ausente Web')!;

  const mano = await nuevoGrupo('Ausente Tilde', 3, '261 555 0018');
  const porTilde = await editar(mano, { noViene: true });
  assert.deepEqual(cuenta(porTilde), ['no va', 0, 0, 0, 3, 1]);
  assert.deepEqual(cuenta(porTilde), cuenta(porWeb));
  const { nombre, telefono, asiste, personas } = porTilde.respuestas[0]!;
  assert.deepEqual({ nombre, telefono, asiste, personas }, { nombre: 'Ausente Tilde', telefono: '261 555 0018', asiste: false, personas: [] });

  // Guardar de nuevo no repite la respuesta, y sacar el tilde lo deja sin responder.
  assert.deepEqual(cuenta(await editar(mano, { noViene: true })), cuenta(porTilde));
  for (const g of [mano, web]) assert.deepEqual(cuenta(await editar(g, { noViene: false })), ['sin responder', 0, 0, 0, 3, 0]);
});

test('si ya había confirmado, el tilde lo saca de la cuenta y al sacarlo vuelve todo', async () => {
  const g = await nuevoGrupo('Se Arrepiente', 2, '261 555 0019');
  const { respuesta } = await confirma('Se Arrepiente', '261 555 0019', [persona('Sara Arrepiente', 'adulto', 'Celiaquía (sin TACC)'), persona('Nene Arrepiente', 'menor')]);
  await panel('respuesta-vincular', { id: respuesta.id, grupoId: g.id });
  const antes = buscar(await panel('pago-registrar', { grupoId: g.id, monto: 1000, fecha: hoy() }), 'Se Arrepiente')!;
  assert.equal(antes.confirmados, 2);

  assert.deepEqual(cuenta(await editar(g, { noViene: true })), ['no va', 0, 0, 1000, 2, 1]);
  assert.deepEqual(await editar(g, { noViene: false }), antes);

  // Si la respuesta era de otro grupo, al sacarla vuelve a decir que sí.
  await editar(g, { noViene: true });
  const e = await panel('respuesta-vincular', { id: respuesta.id, grupoId: null });
  assert.deepEqual(e.sinMatchear.find((r) => r.id === respuesta.id)!.personas, respuesta.personas);
  assert.equal(e.sinMatchear.find((r) => r.id === respuesta.id)!.asiste, true);
});

test('editar otra cosa no toca las respuestas, aunque uno venga y el otro no', async () => {
  const g = await nuevoGrupo('Pareja Mixta', 2);
  await panel('respuesta-anotar', { grupoId: g.id, adultos: '1', menores: '0', bebes: '0' });
  const antes = buscar(await panel('respuesta-anotar', { grupoId: g.id, adultos: '0', menores: '0', bebes: '0' }), 'Pareja Mixta')!;
  assert.deepEqual(cuenta(antes), ['debe', 1, VALOR_TARJETA, 0, 2, 2]);
  assert.deepEqual(await editar(g, { notas: 'Mesa 4' }), { ...antes, notas: 'Mesa 4' });
  assert.deepEqual(cuenta(await editar(g, { noViene: false })), cuenta(antes));
});

test('borrar un grupo no pierde la respuesta: vuelve a la bandeja', async () => {
  const g = await nuevoGrupo('Grupo Borrado');
  const { respuesta } = await confirma('Vuelve Prueba', '261 555 0010');
  await panel('respuesta-vincular', { id: respuesta.id, grupoId: g.id });
  const e = await panel('grupo-borrar', { id: g.id });
  assert.ok(e.sinMatchear.some((r) => r.id === respuesta.id));
});

test('combinar grupos junta personas, respuestas y pagos en el primero', async () => {
  const uno = await nuevoGrupo('Combina Uno', 2);
  const dos = await nuevoGrupo('Combina Dos', 1);
  const tres = await nuevoGrupo('Combina Tres', 1);
  const vecino = await nuevoGrupo('Combina Vecino', 3);
  for (const g of [uno, dos]) await panel('respuesta-anotar', { grupoId: g.id, adultos: '1', menores: '0', bebes: '0' });
  await panel('pago-registrar', { grupoId: uno.id, monto: 1000, fecha: hoy() });
  await panel('pago-registrar', { grupoId: dos.id, monto: 2000, fecha: hoy() });

  const datos = { nombre: 'Combinados', lugares: '3', integrantes: 'Uno, Dos, Tres', telefono: '261 555 0012', notas: '' };
  assert.match(await rechaza('/api/admin/grupos-combinar', { ...datos, ids: [uno.id] }), /dos grupos/);
  assert.match(await rechaza('/api/admin/grupos-combinar', { ...datos, ids: [uno.id, uno.id] }), /dos grupos/);
  assert.match(await rechaza('/api/admin/grupos-combinar', { ...datos, ids: [uno.id, dos.id, 1_999_999_999] }), /ya no está/);
  assert.match(await rechaza('/api/admin/grupos-combinar', { ...datos, nombre: '', ids: [uno.id, dos.id] }), /nombre/);

  const e = await panel('grupos-combinar', { ...datos, ids: [uno.id, dos.id, tres.id] });
  const junto = buscar(e, 'Combinados')!;
  assert.deepEqual([junto.id, junto.lugares, junto.integrantes, junto.telefono], [uno.id, 3, 'Uno, Dos, Tres', '261 555 0012']);
  assert.deepEqual([junto.confirmados, junto.pagado, junto.pagos.length, junto.respuestas.length], [2, 3000, 2, 2]);
  for (const nombre of ['Combina Uno', 'Combina Dos', 'Combina Tres']) assert.equal(buscar(e, nombre), undefined, nombre);
  assert.deepEqual(buscar(e, 'Combina Vecino'), vecino);
});

test('combinar a alguien real con un ejemplo no lo convierte en ejemplo', async () => {
  const [ejemplo] = await sql`INSERT INTO grupos (nombre, es_ejemplo) VALUES ('Ejemplo Suelto', true) RETURNING id`;
  const real = await nuevoGrupo('Persona Real');
  await panel('grupos-combinar', { ids: [ejemplo!.id, real.id], nombre: 'Persona Real', lugares: '2' });
  assert.ok(buscar(await panel('ejemplos-borrar'), 'Persona Real'));
});

// ---------- Plata ----------

test('pagos: total, parcial, borrado y fechas imposibles', async () => {
  const g = await nuevoGrupo('Grupo Pagador');
  await panel('respuesta-anotar', { grupoId: g.id, adultos: '2', menores: '0', bebes: '0' });
  const como = (e: Estado) => { const x = buscar(e, 'Grupo Pagador')!; return [x.situacion, x.pagado, x.pendiente]; };

  let e = await panel('pago-registrar', { grupoId: g.id, monto: VALOR_TARJETA, fecha: hoy() });
  assert.deepEqual(como(e), ['parcial', VALOR_TARJETA, VALOR_TARJETA]);
  e = await panel('pago-registrar', { grupoId: g.id, monto: VALOR_TARJETA, fecha: hoy() });
  assert.deepEqual(como(e), ['pagó', VALOR_TARJETA * 2, 0]);
  e = await panel('pago-borrar', { id: buscar(e, 'Grupo Pagador')!.pagos[0]!.id });
  assert.deepEqual(como(e), ['parcial', VALOR_TARJETA, VALOR_TARJETA]);

  assert.match(await rechaza('/api/admin/pago-registrar', { grupoId: g.id, monto: 1000, fecha: '2999-01-01' }), /futura/);
  for (const monto of [0, -5, 'mucho']) await rechaza('/api/admin/pago-registrar', { grupoId: g.id, monto, fecha: hoy() });
});

test('un aumento por IPC sube lo que falta, no lo que ya está pago', async () => {
  const pago = await nuevoGrupo('IPC Pagó');
  const debe = await nuevoGrupo('IPC Debe');
  for (const g of [pago, debe]) await panel('respuesta-anotar', { grupoId: g.id, adultos: '1', menores: '0', bebes: '0' });
  await panel('pago-registrar', { grupoId: pago.id, monto: VALOR_TARJETA, fecha: hoy() });
  const mes = hoy().slice(0, 7);
  try {
    let e = await panel('ipc-guardar', { mes, porcentaje: '10' });
    assert.equal(e.valorHoy, VALOR_TARJETA * 1.1);
    assert.equal(buscar(e, 'IPC Pagó')!.situacion, 'pagó');
    assert.equal(buscar(e, 'IPC Debe')!.pendiente, VALOR_TARJETA * 1.1);
    assert.equal((await confirma('Paga Aumento', '261 555 0011')).total, VALOR_TARJETA * 1.1);
    e = await panel('ipc-guardar', { mes, porcentaje: '5' });
    assert.deepEqual([e.ipc.length, e.valorHoy], [1, VALOR_TARJETA * 1.05]);
    await rechaza('/api/admin/ipc-guardar', { mes, porcentaje: 'mucho' });
  } finally {
    assert.equal((await panel('ipc-borrar', { mes: `${mes}-01` })).valorHoy, VALOR_TARJETA);
  }
});

// ---------- Descargas y seguridad ----------

test('el Excel y el PDF se descargan con contenido', async () => {
  for (const [archivo, firma] of [['lista.xlsx', 'PK'], ['lista.pdf', '%PDF']] as const) {
    const r = await ver(`/api/admin/${archivo}`, sesion);
    const contenido = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, 200, archivo);
    assert.match(r.headers.get('content-disposition') ?? '', /invitados-\d{4}-\d{2}-\d{2}/);
    assert.equal(contenido.subarray(0, firma.length).toString(), firma);
    assert.ok(contenido.length > 5000, archivo);
  }
});

// ---------- Bots ----------

const deBot = (nombre: string) => ({ nombre, telefono: '261 555 0016', asiste: false, mensaje: '', demora: 9000 });
const guardadas = async (nombre: string) => (await sql`SELECT 1 FROM respuestas WHERE nombre = ${nombre}`).length;

test('un pedido gigante se corta antes de recibirlo entero', async () => {
  const megas = 200;
  let mandados = 0;
  const estado = await new Promise<number | undefined>((listo) => {
    const p = pedir(`${WEB}/api/confirmar`, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (r) => { r.resume(); listo(r.statusCode); });
    p.on('error', () => listo(undefined)); // le cerró la puerta sin contestar: también vale
    const seguir = () => {
      while (mandados < megas && !p.destroyed) {
        mandados++;
        if (!p.write(Buffer.alloc(1024 * 1024, 97))) return p.once('drain', seguir);
      }
      p.end();
    };
    seguir();
  });
  assert.ok(estado === undefined || estado === 413, `contestó ${estado}`);
  assert.ok(mandados < megas / 2, `recibió ${mandados} de ${megas} MB`);
  // Lo más largo que se puede escribir de verdad tiene que seguir entrando.
  assert.match(await rechaza('/api/admin/grupo-lista', { lista: 'ñ'.repeat(90_000) }), /muy largo/);
});

test('un formulario mandado al instante no se guarda', async () => {
  for (const demora of [undefined, 0, 1500, '9000']) {
    assert.match(await rechaza('/api/confirmar', { ...deBot('Bot Apurado'), demora }), /demasiado rápido/);
  }
  assert.equal(await guardadas('Bot Apurado'), 0);
  // El formulario de la página tiene que mandar ese dato: sin él, nadie podría confirmar.
  const [, archivo] = (await (await ver('/confirmar')).text()).match(/component-url="([^"]*Confirmar[^"]*)"/) ?? [];
  assert.match(await (await ver(archivo!)).text(), /demora:Math\.round\(performance\.now\(\)\)/);
});

test('una conexión no puede mandar respuestas sin parar, y las demás siguen confirmando', async () => {
  for (let i = 0; i < 20; i++) { // los datos mal escritos no gastan intentos
    assert.equal((await enviar('/api/confirmar', { ...deBot('Bot Insistente'), telefono: '1' }, '', '203.0.113.7')).status, 400);
  }
  const estados = await Promise.all(Array.from({ length: 40 }, () =>
    enviar('/api/confirmar', deBot('Bot Insistente'), '', '203.0.113.7').then((r) => r.status)));
  assert.equal(estados.filter((e) => e === 200).length, 15);
  assert.equal(estados.filter((e) => e === 429).length, 25);
  assert.equal(await guardadas('Bot Insistente'), 15);
  assert.equal((await enviar('/api/confirmar', deBot('Invitada Tranquila'), '', '203.0.113.8')).status, 200);
});

test('muchas conexiones juntas tampoco llenan la lista', async () => {
  const faltan = 400 - (await sql`SELECT count(*)::int AS n FROM respuestas WHERE NOT a_mano`)[0]!.n;
  await sql`INSERT INTO respuestas (nombre, asiste, a_mano) SELECT 'Relleno Bot', false, false FROM generate_series(1, ${faltan - 1})`;
  try {
    assert.equal((await enviar('/api/confirmar', deBot('Entra Justo'), '', '203.0.113.20')).status, 200);
    const r = await enviar('/api/confirmar', deBot('Ya No Entra'), '', '203.0.113.21');
    assert.equal(r.status, 429);
    assert.match((await r.json()).error, /mañana/);
    assert.equal(await guardadas('Ya No Entra'), 0);
    // Al otro día se puede de nuevo.
    await sql`UPDATE respuestas SET creado = now() - interval '25 hours' WHERE nombre = 'Relleno Bot'`;
    assert.equal((await enviar('/api/confirmar', deBot('Entra Mañana'), '', '203.0.113.21')).status, 200);
  } finally {
    await sql`DELETE FROM respuestas WHERE nombre = 'Relleno Bot'`;
  }
});

test('frena a quien prueba contraseñas sin dejar afuera a los novios', async () => {
  const probar = (clave: string, desde: string) => enviar('/api/admin/entrar', { clave }, '', desde).then((r) => r.status);
  const estados = await Promise.all(Array.from({ length: 12 }, () => probar('cualquiera', '203.0.113.9')));
  assert.deepEqual([estados.filter((e) => e === 401).length, estados.filter((e) => e === 429).length], [10, 2]);
  assert.equal(await probar(CLAVE, '203.0.113.9'), 429); // ni acertando
  assert.equal(await probar(CLAVE, '203.0.113.10'), 200);
  assert.equal((await ver('/api/admin/estado', sesion)).status, 200);
});
