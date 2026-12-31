import test from 'node:test';
import assert from 'node:assert/strict';
import { valorEn, tarjetas, totalDelGrupo, pendiente } from '../src/lib/precio.ts';
import { sugerir } from '../src/lib/match.ts';
import { juntar } from '../src/lib/combinar.ts';
import { limpiarDni, verDni } from '../src/lib/dni.ts';
import { armarLista } from '../src/lib/lista.ts';
import { robar } from '../src/lib/mazo.ts';
import { visitante } from '../src/lib/http.ts';
import { transferencia } from '../src/lib/boda.ts';

const ipc = [{ mes: '2027-02-01', porcentaje: 2.5 }, { mes: '2027-03-01', porcentaje: 2 }];

test('el valor sube desde el primer día de cada mes', () => {
  assert.equal(valorEn('2027-01-31', 120000, ipc), 120000);
  assert.equal(valorEn('2027-02-01', 120000, ipc), 123000);
  assert.equal(valorEn('2027-03-15', 120000, ipc), 125500);
});

test('menores de 12 pagan la mitad y bebés no pagan', () => {
  assert.equal(tarjetas([{ tipo: 'adulto' }, { tipo: 'adulto' }, { tipo: 'menor' }, { tipo: 'bebe' }]), 2.5);
});

test('quien ya pagó no vuelve a deber cuando sube el IPC', () => {
  assert.equal(pendiente(2, [{ monto: 240000, valorTarjeta: 120000 }], 150000), 0);
});

test('un pago parcial deja el resto al valor de hoy', () => {
  assert.equal(pendiente(2, [{ monto: 120000, valorTarjeta: 120000 }], 150000), 150000);
});

const lista = [
  { id: 1, nombre: 'Familia Pérez', integrantes: 'Juan Pérez, Laura Gómez', telefono: '11 5555-0101' },
  { id: 2, nombre: 'Sofi', integrantes: 'Sofía González', telefono: '' },
  { id: 3, nombre: 'Tía Marta', integrantes: 'Marta Ruiz', telefono: '' },
];

test('matchea por teléfono aunque esté escrito distinto', () => {
  assert.equal(sugerir('Otro Nombre', '+54 9 11 5555 0101', lista)[0]?.id, 1);
});
test('matchea sin tildes, con apodo y con errores', () => {
  assert.equal(sugerir('laura gomez', '', lista)[0]?.id, 1);
  assert.equal(sugerir('Sofi Gonzales', '', lista)[0]?.id, 2);
});
test('no sugiere a nadie si no se parece', () => {
  assert.deepEqual(sugerir('Ramiro Quintana', '', lista), []);
});

test('el mazo no repite fotos hasta mostrarlas todas, ni de una visita a la otra', () => {
  const todas = Array.from({ length: 24 }, (_, i) => `f${i}`);
  let vistas: string[] = [];
  let anterior: string[] = [];
  const primeras = new Set<string>();
  for (let visita = 0; visita < 60; visita++) {
    const r = robar(todas, vistas, 5);
    assert.equal(new Set(r.mano).size, 5);
    assert.ok(r.mano.every((f) => todas.includes(f) && !anterior.includes(f)));
    if (visita < 5) r.mano.forEach((f) => primeras.add(f));
    ({ mano: anterior, vistas } = r);
  }
  assert.equal(primeras.size, 24);
});

test('el mazo aguanta una cookie vieja y un mazo chico', () => {
  assert.equal(robar(['a', 'b', 'c', 'd', 'e', 'f'], ['', 'borrada', 'a'], 5).mano.length, 5);
  assert.deepEqual(robar(['a', 'b'], [], 5).mano.sort(), ['a', 'b']);
});

test('el pago total cuenta menores, pagos anteriores y a quien no contestó', () => {
  const p = (tipo: 'adulto' | 'menor' | 'bebe') => ({ nombre: 'x', tipo, dni: '', celular: '', restriccion: '', preferencia: '' });
  const familia = { lugares: 4, pagos: [], respuestas: [{ asiste: true, personas: [p('adulto'), p('adulto'), p('menor'), p('bebe')] }] };
  assert.equal(totalDelGrupo(familia, '2027-01-10', 120000, ipc).total, 300000);
  assert.equal(totalDelGrupo({ ...familia, pagos: [{ monto: 120000, valorTarjeta: 120000 }] }, '2027-01-10', 120000, ipc).total, 180000);
  assert.equal(totalDelGrupo(familia, '2027-02-10', 120000, ipc).total, 307500);
  assert.equal(totalDelGrupo({ lugares: 3, pagos: [], respuestas: [] }, '2027-01-10', 120000, ipc).total, 360000);
  assert.equal(totalDelGrupo({ lugares: 3, pagos: [], respuestas: [{ asiste: false, personas: [] }] }, '2027-01-10', 120000, ipc).total, 0);
});

test('la lista incluye a quien confirmó aunque falte vincularlo, y no a quien no viene', () => {
  const persona = (nombre: string, restriccion = '', dni = '', celular = '') => ({ nombre, tipo: 'adulto' as const, dni, celular, restriccion, preferencia: '' });
  const r = (nombre: string, asiste: boolean, personas: ReturnType<typeof persona>[]) =>
    ({ id: 1, grupoId: null, nombre, telefono: '1', asiste, personas, mensaje: '', aMano: false, creado: '', sugerencias: [] });
  const g = { id: 1, nombre: 'Grupo', integrantes: '', lugares: 2, telefono: '', notas: '', esEjemplo: false, pagos: [], confirmados: 1, pagado: 0, pendiente: 120000, situacion: 'debe' as const };
  const l = armarLista({
    valorBase: 120000, valorHoy: 120000, ipc: [], hayEjemplos: false,
    grupos: [{ ...g, respuestas: [r('Ana', true, [persona('Ana', 'Diabetes')])] }],
    sinMatchear: [r('Beto', true, [persona('Beto', 'Diabetes', '30123456', '2')]), r('Caro', false, [])],
  });
  assert.deepEqual(l.confirmados.map((c) => [c.nombre, c.pago]), [['Ana', 'Debe'], ['Beto', 'Sin vincular']]);
  // Ana se anotó a mano: no tiene DNI y le queda el teléfono de contacto.
  assert.deepEqual(l.confirmados.map((c) => [c.dni, c.celular]), [['', '1'], ['30123456', '2']]);
  assert.deepEqual(l.restricciones, [{ que: 'Diabetes', nombres: ['Ana', 'Beto'] }]);
});

test('al combinar grupos no cuenta dos veces a quien estaba repetido', () => {
  const g = (nombre: string, lugares: number, integrantes = '', telefono = '', notas = '') => ({ nombre, lugares, integrantes, telefono, notas });
  const pareja = g('Raúl Prueba', 2, 'Raúl Prueba, Nora Demo', '261 555 0001', 'Mesa 1');
  assert.deepEqual(juntar([pareja, g('raul prueba ', 1)]), pareja);
  assert.deepEqual(juntar([g('Raúl Prueba', 1), pareja]), pareja);
  assert.deepEqual(juntar([g('Raúl Prueba', 1), g('Nora Demo', 1)]), g('Raúl Prueba', 2, 'Raúl Prueba, Nora Demo'));
  assert.equal(juntar([g('Los Demo', 2), g('Los Demo', 2)]).lugares, 2);
  assert.deepEqual(juntar([pareja, g('Tito Demo', 3, '', '261 555 0002', 'Llega tarde')]),
    g('Raúl Prueba', 5, 'Raúl Prueba, Nora Demo, Tito Demo', '261 555 0001', 'Mesa 1\nLlega tarde\nOtro WhatsApp: 261 555 0002'));
});

test('el DNI se entiende con o sin puntos, y el pasaporte también sirve', () => {
  for (const t of ['30123456', '30.123.456', ' 30 123 456 ', '30-123-456']) assert.equal(limpiarDni(t), '30123456');
  assert.equal(limpiarDni('5.123.456'), '5123456');
  assert.equal(limpiarDni('aaf 123456'), 'AAF123456');
  for (const t of ['', '123', '301234567', 'no tengo', '30123456 y 7']) assert.equal(limpiarDni(t), '', t);
  assert.deepEqual(['30123456', '5123456', 'AAF123456', ''].map(verDni), ['30.123.456', '5.123.456', 'AAF123456', '']);
});

test('a cada visitante se lo reconoce por su conexión, sin creerle direcciones inventadas', () => {
  const { CABECERA_IP, SITE_URL } = process.env;
  const quien = (directa: string, cabeceras = {}) => visitante(new Request('http://x', { headers: cabeceras }), directa);
  const inventadas = { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '1.1.1.1' };
  try {
    delete process.env.CABECERA_IP;
    process.env.SITE_URL = 'http://localhost:4380';
    assert.equal(quien('192.168.0.5', inventadas), '192.168.0.5');
    assert.equal(quien('::ffff:192.168.0.5'), '192.168.0.5');

    // Publicada con https y sin configurar, avisa en vez de tratar a todos como uno solo.
    process.env.SITE_URL = 'https://boda.example';
    assert.throws(() => quien('10.0.0.1'), /Falta CABECERA_IP/);

    process.env.CABECERA_IP = 'x-forwarded-for';
    assert.equal(quien('10.0.0.1', { 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }), '203.0.113.7');
    assert.equal(quien('10.0.0.1', { 'x-forwarded-for': 'cualquier cosa' }), '10.0.0.1');
    assert.equal(quien('10.0.0.1'), '10.0.0.1');

    // La misma casa con dos direcciones IPv6, y otra casa.
    assert.equal(quien('2001:db8:1:2:aaaa::1'), quien('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'));
    assert.notEqual(quien('2001:db8:1:2::1'), quien('2001:db8:1:3::1'));
    assert.equal(quien('2001::3:4:5:6:7:8'), quien('2001:0:3:4:5:6:7:8'));
    assert.equal(quien('::1'), '0:0:0:0');
  } finally {
    for (const [k, v] of Object.entries({ CABECERA_IP, SITE_URL })) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test('hasta que no estén CBU, alias y titular, avisa que no transfieran', () => {
  const datos = { CBU: '0'.repeat(22), CBU_ALIAS: 'UN.ALIAS', CBU_TITULAR: 'Alguien' };
  const antes = Object.keys(datos).map((k) => [k, process.env[k]] as const);
  try {
    Object.assign(process.env, datos);
    assert.deepEqual(transferencia(), { cbu: datos.CBU, alias: 'UN.ALIAS', titular: 'Alguien', ejemplo: false });
    for (const k of Object.keys(datos)) {
      process.env[k] = '';
      assert.equal(transferencia().ejemplo, true, k);
      Object.assign(process.env, datos);
    }
  } finally {
    for (const [k, v] of antes) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});
