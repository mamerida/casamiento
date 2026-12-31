import type { APIRoute } from 'astro';
import { sql } from '../../lib/db.ts';
import { transferencia } from '../../lib/boda.ts';
import { leerPrecio } from '../../lib/estado.ts';
import { atender, ErrorUsuario, limitar, texto, visitante } from '../../lib/http.ts';
import { leerPersonas, leerTelefono } from '../../lib/personas.ts';
import { tarjetas } from '../../lib/precio.ts';

// Son unas 150 invitaciones: nadie de verdad llega a estos topes.
const POR_CONEXION = 15; // por hora
const POR_DIA = 400; // entre todos
const DEMORA_MINIMA = 2000; // milisegundos desde que se abre la página

export const POST: APIRoute = ({ request, clientAddress }) =>
  atender(request, async (d) => {
    // Campo invisible: solo lo completan los bots.
    if (d.sitio) return { asiste: false };
    if (typeof d.demora !== 'number' || d.demora < DEMORA_MINIMA) {
      throw new ErrorUsuario('Eso fue demasiado rápido. Esperá unos segundos y probá de nuevo.');
    }

    const nombre = texto(d.nombre, 'nombre y apellido', 80, true);
    const telefono = leerTelefono(d.telefono, 'celular');
    if (typeof d.asiste !== 'boolean') throw new ErrorUsuario('Falta elegir si venís o no');
    const mensaje = texto(d.mensaje, 'mensaje', 600);
    const personas = d.asiste ? leerPersonas(d.personas) : [];

    // Se cuenta recién acá para que un dato mal escrito no gaste intentos.
    limitar(`confirmar:${visitante(request, clientAddress)}`, POR_CONEXION, 3600,
      'Llegaron muchas respuestas desde esta conexión. Probá con los datos del celular o en una hora.');
    const [hoy] = await sql`SELECT count(*)::int AS cuantas FROM respuestas
                            WHERE NOT a_mano AND NOT es_ejemplo AND creado > now() - interval '1 day'`;
    if (hoy!.cuantas >= POR_DIA) {
      throw new ErrorUsuario('Hoy recibimos demasiadas respuestas juntas. Probá mañana o avisanos por mensaje.', 429);
    }

    await sql`INSERT INTO respuestas (nombre, telefono, asiste, personas, mensaje)
              VALUES (${nombre}, ${telefono}, ${d.asiste}, ${sql.json(personas)}, ${mensaje})`;

    if (!d.asiste) return { asiste: false };
    const { valorHoy } = await leerPrecio();
    return { asiste: true, total: Math.round(tarjetas(personas) * valorHoy), transferencia: transferencia() };
  });
