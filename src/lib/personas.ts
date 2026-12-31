import { limpiarDni } from './dni.ts';
import { ErrorUsuario, texto } from './http.ts';
import type { Persona, Tipo } from './precio.ts';

const TIPOS: Tipo[] = ['adulto', 'menor', 'bebe'];

export function leerTelefono(v: unknown, campo: string, obligatorio = true): string {
  const t = texto(v, campo, 30, obligatorio);
  if (t && t.replace(/\D/g, '').length < 8) throw new ErrorUsuario(`Revisá el ${campo}: faltan números`);
  return t;
}

export function leerPersonas(v: unknown): Persona[] {
  if (!Array.isArray(v) || !v.length) throw new ErrorUsuario('Falta anotar quiénes vienen');
  if (v.length > 12) throw new ErrorUsuario('Hasta 12 personas por formulario');
  const personas = v.map((p, i) => {
    const tipo = p?.tipo as Tipo;
    if (!TIPOS.includes(tipo)) throw new ErrorUsuario(`Falta la edad de la persona ${i + 1}`);
    const nombre = texto(p?.nombre, `nombre de la persona ${i + 1}`, 80, true);
    const dni = limpiarDni(texto(p?.dni, `DNI de ${nombre}`, 20, true));
    if (!dni) throw new ErrorUsuario(`Revisá el DNI de ${nombre}: son 7 u 8 números. Si no tiene, sirve el pasaporte.`);
    return {
      nombre, tipo, dni,
      // Los chicos pueden no tener.
      celular: leerTelefono(p?.celular, `celular de ${nombre}`, tipo === 'adulto'),
      restriccion: texto(p?.restriccion, 'restricción alimentaria', 120),
      preferencia: texto(p?.preferencia, 'preferencia', 120),
    };
  });
  const repetido = personas.find((p, i) => personas.findIndex((x) => x.dni === p.dni) < i);
  if (repetido) throw new ErrorUsuario(`El DNI de ${repetido.nombre} es igual al de otra persona`);
  return personas;
}
