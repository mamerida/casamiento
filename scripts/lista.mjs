// Pasa la lista de la base local, con lo que hayan corregido en el panel, a dos
// archivos: npm run lista
//   db/invitados.txt  para copiar en el panel publicado, con "Pegar una lista"
//   db/invitados.sql  para cargarla directo en la base
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const consulta = `SELECT coalesce(json_agg(json_build_array(nombre, lugares, integrantes, telefono, notas) ORDER BY id), '[]')
  FROM grupos WHERE NOT es_ejemplo`;
const base = process.env.BASE ?? 'boda';
const salida = process.argv[2] ?? 'db/invitados.sql';
const lista = JSON.parse(execFileSync('docker',
  ['compose', 'exec', '-T', 'db', 'psql', '-U', 'boda', '-d', base, '-tAc', consulta], { encoding: 'utf8' }));
if (!lista.length) {
  console.error('La lista está vacía. No toqué el archivo.');
  process.exit(1);
}

const t = (s) => `'${s.replaceAll("'", "''")}'`;
const personas = lista.reduce((n, g) => n + g[1], 0);
const filas = lista.map(([nombre, lugares, ...resto]) => `    (${[t(nombre), lugares, ...resto.map(t)].join(', ')})`);

writeFileSync(salida, `-- Lista de invitados: ${lista.length} invitaciones, ${personas} personas esperadas.
-- La arma "npm run lista" con lo que hay en la base local. No la editen a mano.
--
-- Cargarla en el servidor, desde la carpeta del proyecto:
--   docker compose exec -T db psql -U boda -d boda -v ON_ERROR_STOP=1 < db/invitados.sql
--
-- Solo agrega a quien falta: no borra, no cambia lugares ni toca respuestas o pagos.
-- Busca por nombre: si a alguien ya cargado le cambian el nombre, entraría de nuevo.
BEGIN;

WITH lista (nombre, lugares, integrantes, telefono, notas) AS (
  VALUES
${filas.join(',\n')}
), nuevos AS (
  INSERT INTO grupos (nombre, lugares, integrantes, telefono, notas)
  SELECT * FROM lista l
  WHERE NOT EXISTS (SELECT 1 FROM grupos g WHERE lower(trim(g.nombre)) = lower(trim(l.nombre)))
  RETURNING lugares
)
SELECT count(*) AS invitaciones_agregadas, coalesce(sum(lugares), 0) AS personas_agregadas FROM nuevos;

COMMIT;
`);

// El mismo formato que lee "Pegar una lista": nombre; lugares; teléfono; integrantes
const limpio = (s) => s.replace(/[;\s]+/g, (x) => (x.includes(';') ? ', ' : ' ')).trim();
const texto = salida.replace(/\.sql$/, '.txt');
writeFileSync(texto, lista.map(([nombre, lugares, integrantes, telefono]) =>
  [limpio(nombre), lugares, limpio(telefono), limpio(integrantes)].join('; ').replace(/[; ]+$/, '')).join('\n') + '\n');

console.log(`${salida} y ${texto}: ${lista.length} invitaciones, ${personas} personas.`);
const conNotas = lista.filter((g) => g[4]).length;
if (conNotas) console.log(`Ojo: ${conNotas} tienen notas, y esas van solo en el .sql.`);
