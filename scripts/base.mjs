// Arma las tablas si la base está vacía. Corre solo cada vez que arranca el
// contenedor (ver Dockerfile). Si las tablas ya están, no toca nada.
import { readFileSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL: es la dirección de la base de datos.');
  process.exit(1);
}
const INTENTOS = 10;
const esquema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const sql = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });

for (let intento = 1; ; intento++) {
  try {
    const creadas = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(4380)`; // por si arrancan dos a la vez
      const [{ hay }] = await tx`SELECT to_regclass('public.grupos') IS NOT NULL AS hay`;
      if (!hay) await tx.unsafe(esquema);
      return !hay;
    });
    console.log(creadas ? 'Base nueva: tablas creadas.' : 'La base ya tiene sus tablas.');
    break;
  } catch (e) {
    // Al publicar por primera vez, la base puede tardar un poco en estar lista.
    if (intento === INTENTOS) {
      console.error('No pude preparar la base:', e.code ?? '', e.message);
      process.exit(1);
    }
    console.log(`La base todavía no responde (${e.code ?? e.message}). Pruebo de nuevo…`);
    await esperar(3000);
  }
}
await sql.end();
