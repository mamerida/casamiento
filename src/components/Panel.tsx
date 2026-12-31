import { useEffect, useId, useMemo, useRef, useState, type SubmitEvent, type ReactNode } from 'react';
import type { Estado, Grupo, Respuesta, Situacion } from '../lib/estado.ts';
import { juntar } from '../lib/combinar.ts';
import { verDni } from '../lib/dni.ts';
import { hoy, pesos, totalDelGrupo, type Tipo } from '../lib/precio.ts';

type Llamar = (accion: string, datos?: Record<string, unknown>) => Promise<boolean>;
type Ventana =
  | { tipo: 'grupo'; grupo?: Grupo } | { tipo: 'lista' } | { tipo: 'pago'; grupo: Grupo }
  | { tipo: 'combinar'; grupos: Grupo[] } | { tipo: 'anotar'; grupo: Grupo } | { tipo: 'precio' } | null;

const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FILTROS: ['todos' | Situacion, string][] = [
  ['todos', 'Todos'], ['sin responder', 'Sin responder'], ['debe', 'Deben'], ['parcial', 'Pagaron una parte'], ['pagó', 'Al día'], ['no va', 'No vienen'],
];
const CARTEL: Record<Situacion, string> = { 'sin responder': 'Sin responder', debe: 'Debe', parcial: 'Pagó una parte', 'pagó': 'Al día', 'no va': 'No viene' };
const EDAD: Record<Tipo, string> = { adulto: '', menor: 'menor', bebe: 'bebé' };
const dia = (f: string) => f.split('-').reverse().join('/');
const nombreMes = (m: string) => new Date(`${m.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const plural = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`;

const campos = (e: SubmitEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

function Entrar({ alEntrar }: { alEntrar: () => void }) {
  const [error, setError] = useState('');
  return (
    <main className="entrar">
      <form onSubmit={async (e) => {
        e.preventDefault();
        const datos = campos(e);
        try {
          const r = await fetch('/api/admin/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
          if (r.ok) alEntrar(); else setError((await r.json()).error);
        } catch { setError('No hay conexión con el servidor'); }
      }}>
        <h1>Panel del casamiento</h1>
        <label>Contraseña<input name="clave" type="password" autoComplete="current-password" required autoFocus /></label>
        {error && <p className="mal" role="alert">{error}</p>}
        <button className="boton">Entrar</button>
      </form>
    </main>
  );
}

function Dialogo({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector<HTMLElement>('[data-primero]')?.focus();
  }, []);
  return (
    <dialog ref={ref} onClose={cerrar} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="dialogo">
        <header><h2>{titulo}</h2><button type="button" className="suave" onClick={() => ref.current?.close()}>Cerrar</button></header>
        {children}
      </div>
    </dialog>
  );
}

function Personas({ r }: { r: Respuesta }) {
  if (!r.asiste) return <p>No viene.{r.personas.length > 0 && ` Antes había confirmado ${plural(r.personas.length, 'persona', 'personas')}.`}</p>;
  return (
    <ul className="personas">
      {r.personas.map((p, i) => <li key={i}>{p.nombre}{EDAD[p.tipo] && <em> {EDAD[p.tipo]}</em>}{p.restriccion && <strong className="cuidado">{p.restriccion}</strong>}{p.preferencia && <strong>{p.preferencia}</strong>}
        {(p.dni || p.celular) && <small>{[p.dni && `DNI ${verDni(p.dni)}`, p.celular].filter(Boolean).join(', ')}</small>}</li>)}
    </ul>
  );
}

function PorMatchear({ r, grupos, llamar }: { r: Respuesta; grupos: Grupo[]; llamar: Llamar }) {
  return (
    <li className="llegada">
      <div>
        <h3>{r.nombre}</h3>
        <p className="gris">{[r.telefono, r.asiste ? plural(r.personas.length, 'persona', 'personas') : 'No viene'].filter(Boolean).join(', ')}</p>
        {r.asiste && <Personas r={r} />}
        {r.mensaje && <blockquote>{r.mensaje}</blockquote>}
      </div>
      <div className="elegir">
        <p>{r.sugerencias.length ? '¿Es alguno de estos?' : 'No encontré a nadie parecido en la lista.'}</p>
        {r.sugerencias.map((s) => (
          <button key={s.id} className="sugerencia" onClick={() => llamar('respuesta-vincular', { id: r.id, grupoId: s.id })}>
            <strong>{s.nombre}</strong><span>{s.motivo}</span>
          </button>
        ))}
        <select aria-label={`Buscar grupo para ${r.nombre}`} value="" onChange={(e) => llamar('respuesta-vincular', { id: r.id, grupoId: Number(e.target.value) })}>
          <option value="" disabled>Elegir otro de la lista…</option>
          {grupos.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select>
        <div className="fila">
          <button className="suave" onClick={() => llamar('respuesta-sumar', { id: r.id })}>Sumar a la lista</button>
          <button className="suave" onClick={() => confirm(`¿Descartar la respuesta de ${r.nombre}? No se va a ver más en el panel.`) && llamar('respuesta-descartar', { id: r.id })}>Descartar</button>
        </div>
      </div>
    </li>
  );
}

function CamposGrupo({ g }: { g?: Pick<Grupo, 'nombre' | 'integrantes' | 'lugares' | 'telefono' | 'notas'> }) {
  const id = useId();
  const cantidad = useRef<HTMLInputElement>(null);
  return (
    <>
      <label>Nombre del grupo<input data-primero name="nombre" defaultValue={g?.nombre} placeholder="Familia Pérez" maxLength={120} required /></label>
      <label>Integrantes, separados por coma<input name="integrantes" defaultValue={g?.integrantes} placeholder="Juan Pérez, Laura Gómez" maxLength={500} /></label>
      <div className="dos">
        <div className="cantidad">
          <label htmlFor={id}>Invitados</label>
          <div>
            <button type="button" aria-label="Uno menos" onClick={() => cantidad.current!.stepDown()}>−</button>
            <input ref={cantidad} id={id} name="lugares" type="number" inputMode="numeric" min={1} max={30} defaultValue={g?.lugares ?? 2} required />
            <button type="button" aria-label="Uno más" onClick={() => cantidad.current!.stepUp()}>+</button>
          </div>
        </div>
        <label>WhatsApp<input name="telefono" type="tel" defaultValue={g?.telefono} maxLength={30} /></label>
      </div>
      <label>Notas<textarea name="notas" rows={2} defaultValue={g?.notas} maxLength={500} /></label>
    </>
  );
}

function FilaGrupo({ g, elegido, elegir, llamar, abrir }: { g: Grupo; elegido: boolean; elegir: () => void; llamar: Llamar; abrir: (v: Ventana) => void }) {
  const [abierto, setAbierto] = useState(false);
  const pasados = g.confirmados > g.lugares;
  return (
    <>
      <tr className={elegido ? 'elegido' : ''}>
        <td><div className="quien">
          <label className="tilde"><input type="checkbox" checked={elegido} onChange={elegir} aria-label={`Elegir ${g.nombre} para combinar`} /></label>
          <div><button className="nombre" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{g.nombre}</button>{g.integrantes && <small>{g.integrantes}</small>}</div>
        </div></td>
        <td className="num" data-de="Invitados">{g.lugares}</td>
        <td className="num" data-de="Confirmados"><span className={pasados ? 'mal' : ''}>{g.confirmados || '-'}</span>{pasados && <small className="mal">Son más que los invitados</small>}</td>
        <td className="num" data-de="Pagado">{g.pagado ? pesos(g.pagado) : '-'}</td>
        <td className="num" data-de="Falta">{g.pendiente ? pesos(g.pendiente) : '-'}</td>
        <td><span className={`estado e-${normal(g.situacion).replace(' ', '-')}`}>{CARTEL[g.situacion]}</span></td>
        <td><div className="acciones">
          <button className="suave" aria-label={`Editar ${g.nombre}`} onClick={() => abrir({ tipo: 'grupo', grupo: g })}>Editar</button>
          <button className="suave" aria-label={`Anotar pago de ${g.nombre}`} onClick={() => abrir({ tipo: 'pago', grupo: g })}>Anotar pago</button>
        </div></td>
      </tr>
      {abierto && (
        <tr className="detalle"><td colSpan={7}>
          <div className="detalle-cols">
            <section><h4>Respuestas</h4>
              {!g.respuestas.length && <p className="gris">Todavía no contestaron.</p>}
              {g.respuestas.map((r) => (
                <div key={r.id} className="bloque">
                  <p><strong>{r.nombre}</strong> <span className="gris">{r.aMano ? 'anotado a mano' : 'desde la web'}</span></p>
                  <Personas r={r} />
                  {r.mensaje && <blockquote>{r.mensaje}</blockquote>}
                  {r.aMano
                    ? <button className="suave" onClick={() => confirm('¿Borrar esta respuesta anotada a mano?') && llamar('respuesta-descartar', { id: r.id })}>Borrar respuesta</button>
                    : <button className="suave" onClick={() => llamar('respuesta-vincular', { id: r.id, grupoId: null })}>No es de este grupo</button>}
                </div>
              ))}
              <button className="suave" onClick={() => abrir({ tipo: 'anotar', grupo: g })}>Anotar respuesta a mano</button>
            </section>
            <section><h4>Pagos</h4>
              {!g.pagos.length && <p className="gris">Sin pagos.</p>}
              {g.pagos.map((p) => (
                <p key={p.id} className="fila">{dia(p.fecha)}: <strong>{pesos(p.monto)}</strong> <span className="gris">tarjeta a {pesos(p.valorTarjeta)}</span>
                  <button className="suave" onClick={() => confirm(`¿Borrar el pago de ${pesos(p.monto)}?`) && llamar('pago-borrar', { id: p.id })}>Borrar</button></p>
              ))}
            </section>
            <section><h4>Datos</h4>
              <p>{g.telefono || <span className="gris">Sin teléfono</span>}</p>
              {g.notas && <p>{g.notas}</p>}
            </section>
          </div>
        </td></tr>
      )}
    </>
  );
}

/** Pago total con la cuenta hecha, u otro monto escrito a mano. */
function AnotarPago({ g, estado, error, guardar }: { g: Grupo; estado: Estado; error: ReactNode; guardar: (datos: Record<string, unknown>) => void }) {
  const [fecha, setFecha] = useState(hoy());
  const { contesto, personas, tarjetas, valor, total } = totalDelGrupo(g, fecha || hoy(), estado.valorBase, estado.ipc);
  const [elegido, setElegido] = useState<'total' | 'otro'>(total ? 'total' : 'otro');
  const modo = total ? elegido : 'otro';
  const cuantos = (t: Tipo) => personas.filter((p) => p.tipo === t).length;
  const quienes = !contesto
    ? `Todavía no contestaron, así que cuenta ${g.lugares === 1 ? '1 adulto' : `${g.lugares} adultos, uno por lugar`}.`
    : [
        cuantos('adulto') && plural(cuantos('adulto'), 'adulto', 'adultos'),
        cuantos('menor') && `${plural(cuantos('menor'), 'menor', 'menores')} a mitad de precio`,
        cuantos('bebe') && `${plural(cuantos('bebe'), 'bebé', 'bebés')} sin cargo`,
      ].filter(Boolean).join(', ') + '.';
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar({ grupoId: g.id, fecha, monto: modo === 'total' ? total : campos(e).monto }); }}>
      <label>Fecha<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} max={hoy()} required /></label>
      <fieldset className="opciones">
        <legend className="solo-lector">Cuánto pagó</legend>
        {total > 0 && (
          <label className="opcion">
            <input type="radio" name="modo" checked={modo === 'total'} onChange={() => setElegido('total')} />
            <span>Pago total</span><strong>{pesos(total)}</strong>
            <small>
              {quienes} {plural(tarjetas, 'tarjeta', 'tarjetas').replace('.', ',')} a {pesos(valor)}.
              {g.pagado > 0 && ` Ya descontado lo que pagaron: ${pesos(g.pagado)}.`}
            </small>
          </label>
        )}
        <label className="opcion">
          <input type="radio" name="modo" checked={modo === 'otro'} onChange={() => setElegido('otro')} />
          <span>Otro monto</span>
          {!total && <small>{personas.length ? 'Ya tienen todo pago.' : 'No hay nadie confirmado para cobrar.'}</small>}
        </label>
        {modo === 'otro' && <label>Monto en pesos<input name="monto" type="number" inputMode="numeric" min={1} step={1} required autoFocus /></label>}
      </fieldset>
      <p className="gris">Lo que quede pagado no vuelve a subir.</p>
      {error}<button className="boton">{modo === 'total' ? `Anotar ${pesos(total)}` : 'Anotar pago'}</button>
    </form>
  );
}

export default function Panel({ inicial }: { inicial: Estado | null }) {
  const [estado, setEstado] = useState(inicial);
  const [aviso, setAviso] = useState('');
  const [ventana, setVentana] = useState<Ventana>(null);
  const [filtro, setFiltro] = useState<'todos' | Situacion>('todos');
  const [busca, setBusca] = useState('');
  const [tildados, setTildados] = useState<number[]>([]);

  const traer = async () => {
    try {
      const r = await fetch('/api/admin/estado');
      if (r.ok) setEstado(await r.json());
      else if (r.status === 401) setEstado(null);
    } catch { /* se reintenta solo */ }
  };
  const adentro = estado !== null;
  // Las respuestas nuevas aparecen sin recargar.
  useEffect(() => {
    if (!adentro) return;
    const t = setInterval(() => { if (!document.hidden) void traer(); }, 20_000);
    return () => clearInterval(t);
  }, [adentro]);

  const llamar: Llamar = async (accion, datos = {}) => {
    setAviso('');
    try {
      const r = await fetch(`/api/admin/${accion}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
      const d = await r.json();
      if (r.status === 401) { setEstado(null); return false; }
      if (!r.ok) { setAviso(d.error); return false; }
      setEstado(d);
      return true;
    } catch {
      setAviso('No hay conexión con el servidor. No se guardó.');
      return false;
    }
  };
  const abrir = (v: Ventana) => { setAviso(''); setVentana(v); };
  const guardarGrupo = (g?: Grupo) => (e: SubmitEvent<HTMLFormElement>) => {
    const datos = campos(e);
    const lugares = Number(datos.lugares);
    const noViene = 'noViene' in datos;
    const cambio = g !== undefined && noViene !== (g.situacion === 'no va');
    const preguntas = [
      g && lugares !== g.lugares && `¿Cambiar los invitados de ${g.nombre} de ${g.lugares} a ${lugares}?`,
      cambio && noViene && g.confirmados > 0 && `${g.nombre} ya tenía ${plural(g.confirmados, 'persona confirmada', 'personas confirmadas')}. ¿Marcar que no viene?${g.pagado ? ` Los ${pesos(g.pagado)} que pagó quedan anotados.` : ''}`,
      cambio && !noViene && g.respuestas.some((r) => !r.aMano) && !g.respuestas.some((r) => r.personas.length)
        && `${g.nombre} avisó desde la web que no viene. ¿Sacar esa respuesta? El grupo vuelve a "Sin responder".`,
    ];
    if (!preguntas.every((p) => !p || confirm(p))) return e.preventDefault();
    void guardar('grupo-guardar', { id: g?.id, noViene: cambio ? noViene : undefined })(e);
  };
  /** Guarda y cierra la ventana solo si salió bien. */
  const guardar = (accion: string, extra: Record<string, unknown> = {}) => async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await llamar(accion, { ...campos(e), ...extra })) setVentana(null);
  };

  const eliminar = async (g: Grupo) => {
    const pagos = g.pagos.length ? ' También se borran sus pagos.' : '';
    const respuestas = g.respuestas.length ? ' Sus respuestas vuelven a "Respuestas para vincular".' : '';
    if (!confirm(`¿Eliminar a ${g.nombre} de la lista?${pagos}${respuestas} No se puede deshacer.`)) return;
    if (await llamar('grupo-borrar', { id: g.id })) setVentana(null);
  };

  const resumen = useMemo(() => {
    const grupos = estado?.grupos ?? [];
    const gente = grupos.flatMap((g) => g.respuestas.flatMap((r) => (r.asiste ? r.personas : [])));
    const contar = (campo: 'restriccion' | 'preferencia') => {
      const n = new Map<string, number>();
      for (const p of gente) if (p[campo]) n.set(p[campo], (n.get(p[campo]) ?? 0) + 1);
      return [...n].sort((a, b) => b[1] - a[1]).map(([que, cuantas]) => `${que} (${cuantas})`).join(', ');
    };
    const cuantos = (t: Tipo) => gente.filter((p) => p.tipo === t).length;
    const callados = grupos.filter((g) => g.situacion === 'sin responder');
    return {
      total: gente.length, adultos: cuantos('adulto'), menores: cuantos('menor'), bebes: cuantos('bebe'),
      lugares: grupos.reduce((n, g) => n + g.lugares, 0),
      cobrado: grupos.reduce((n, g) => n + g.pagado, 0), falta: grupos.reduce((n, g) => n + g.pendiente, 0),
      callados: callados.reduce((n, g) => n + g.lugares, 0), gruposCallados: callados.length,
      restricciones: contar('restriccion'), preferencias: contar('preferencia'),
    };
  }, [estado]);

  if (!estado) return <Entrar alEntrar={traer} />;

  const visibles = estado.grupos.filter((g) =>
    (filtro === 'todos' || g.situacion === filtro) && normal(`${g.nombre} ${g.integrantes} ${g.telefono}`).includes(normal(busca.trim())));
  // En el orden en que se tildaron: el primero es el que queda.
  const elegidos = tildados.flatMap((id) => estado.grupos.find((g) => g.id === id) ?? []);
  const mal = aviso && <p className="mal aviso" role="alert">{aviso}</p>;

  return (
    <main className="panel">
      <header className="tope">
        <h1>Panel del casamiento</h1>
        <div className="fila">
          <a href="/" target="_blank">Ver invitación</a>
          <button className="suave" onClick={async () => { await fetch('/api/admin/salir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); setEstado(null); }}>Salir</button>
        </div>
      </header>

      <dl className="resumen">
        <div><dt>Invitados</dt><dd>{resumen.lugares}</dd><dd className="gris">en {plural(estado.grupos.length, 'grupo', 'grupos')}</dd></div>
        <div><dt>Confirmados</dt><dd>{resumen.total}</dd><dd className="gris">{plural(resumen.adultos, 'adulto', 'adultos')}, {plural(resumen.menores, 'menor', 'menores')}, {plural(resumen.bebes, 'bebé', 'bebés')}</dd></div>
        <div><dt>Cobrado</dt><dd>{pesos(resumen.cobrado)}</dd><dd className="gris">Faltan {pesos(resumen.falta)}</dd></div>
        <div><dt>Sin responder</dt><dd>{resumen.callados}</dd><dd className="gris">{resumen.callados === 1 ? 'invitado' : 'invitados'}, en {plural(resumen.gruposCallados, 'grupo', 'grupos')}</dd></div>
        <div><dt>Tarjeta hoy</dt><dd>{pesos(estado.valorHoy)}</dd><dd><button className="suave" onClick={() => abrir({ tipo: 'precio' })}>Actualizar por IPC</button></dd></div>
      </dl>
      {(resumen.restricciones || resumen.preferencias) && (
        <div className="menus">
          {resumen.restricciones && <p><strong>Restricciones:</strong> {resumen.restricciones}</p>}
          {resumen.preferencias && <p><strong>Preferencias:</strong> {resumen.preferencias}</p>}
        </div>
      )}
      {!ventana && mal}

      {estado.hayEjemplos && (
        <p className="ejemplos">Hay gente inventada para probar el panel.
          <button className="suave" onClick={() => confirm('¿Borrar a la gente de ejemplo, con sus respuestas y pagos?') && llamar('ejemplos-borrar')}>Borrar ejemplos</button></p>
      )}

      <section>
        <h2>Respuestas para vincular <span className="gris">{estado.sinMatchear.length || ''}</span></h2>
        {estado.sinMatchear.length
          ? <ul className="llegadas">{estado.sinMatchear.map((r) => <PorMatchear key={r.id} r={r} grupos={estado.grupos} llamar={llamar} />)}</ul>
          : <p className="gris">Está todo vinculado. Las respuestas nuevas aparecen acá.</p>}
      </section>

      <section>
        <div className="tope">
          <h2>Lista de invitados <span className="gris cuenta" aria-live="polite">{plural(visibles.reduce((n, g) => n + g.lugares, 0), 'persona', 'personas')} en {plural(visibles.length, 'grupo', 'grupos')}</span></h2>
          <div className="fila">
            <button className="boton" onClick={() => abrir({ tipo: 'grupo' })}>Agregar grupo</button>
            <button className="boton claro" onClick={() => abrir({ tipo: 'lista' })}>Pegar una lista</button>
            <a className="boton claro" href="/api/admin/lista.xlsx" download>Descargar Excel</a>
            <a className="boton claro" href="/api/admin/lista.pdf" download>Descargar PDF</a>
          </div>
        </div>
        <div className="filtros">
          <input type="search" placeholder="Buscar" aria-label="Buscar en la lista" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {FILTROS.map(([f, cartel]) => (
            <button key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {cartel} {f === 'todos' ? estado.grupos.length : estado.grupos.filter((g) => g.situacion === f).length}
            </button>
          ))}
        </div>
        {visibles.length ? (
          <table>
            <thead><tr><th>Grupo</th><th className="num">Invitados</th><th className="num">Confirmados</th><th className="num">Pagado</th><th className="num">Falta</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>{visibles.map((g) => (
              <FilaGrupo key={g.id} g={g} llamar={llamar} abrir={abrir} elegido={tildados.includes(g.id)}
                elegir={() => setTildados((t) => (t.includes(g.id) ? t.filter((x) => x !== g.id) : [...t, g.id]))} />
            ))}</tbody>
          </table>
        ) : <p className="gris vacio">{estado.grupos.length ? 'Nadie coincide con ese filtro.' : 'La lista está vacía. Agregá un grupo o pegá una lista entera.'}</p>}
        {elegidos.length > 0 && (
          <div className="barra" role="status">
            <p><strong>{plural(elegidos.length, 'elegido', 'elegidos')}:</strong> {elegidos.map((g) => g.nombre).join(', ')}{elegidos.length < 2 && '. Tildá otro para combinarlos.'}</p>
            <div className="fila">
              <button className="boton" disabled={elegidos.length < 2} onClick={() => abrir({ tipo: 'combinar', grupos: elegidos })}>Combinar</button>
              <button className="suave" onClick={() => setTildados([])}>Cancelar</button>
            </div>
          </div>
        )}
      </section>

      {ventana?.tipo === 'grupo' && (
        <Dialogo titulo={ventana.grupo ? 'Editar grupo' : 'Agregar grupo'} cerrar={() => setVentana(null)}>
          <form onSubmit={guardarGrupo(ventana.grupo)}>
            <CamposGrupo g={ventana.grupo} />
            {ventana.grupo && (
              <label className="opcion">
                <input type="checkbox" name="noViene" defaultChecked={ventana.grupo.situacion === 'no va'} />
                <span>No viene a la fiesta</span>
                <small>Queda igual que si lo hubiera avisado en el formulario.</small>
              </label>
            )}
            {mal}
            <div className="pie">
              <button className="boton">Guardar</button>
              {ventana.grupo && <button type="button" className="suave mal" onClick={() => eliminar(ventana.grupo!)}>Eliminar grupo</button>}
            </div>
          </form>
        </Dialogo>
      )}
      {ventana?.tipo === 'combinar' && (
        <Dialogo titulo={`Combinar ${ventana.grupos.length} grupos`} cerrar={() => setVentana(null)}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (await llamar('grupos-combinar', { ...campos(e), ids: ventana.grupos.map((g) => g.id) })) { setTildados([]); setVentana(null); }
          }}>
            <ul className="juntos">{ventana.grupos.map((g) => <li key={g.id}>{g.nombre}: {plural(g.lugares, 'persona', 'personas')}</li>)}</ul>
            <p>Así queda el grupo nuevo. Fijate que <strong>Invitados</strong> esté bien, por si alguien estaba en dos grupos. Las respuestas y los pagos de todos pasan a este.</p>
            <CamposGrupo g={juntar(ventana.grupos)} />
            {mal}<button className="boton">Combinar</button>
          </form>
        </Dialogo>
      )}
      {ventana?.tipo === 'lista' && (
        <Dialogo titulo="Pegar una lista" cerrar={() => setVentana(null)}>
          <form onSubmit={guardar('grupo-lista')}>
            <p>Un grupo por línea, con este orden: <strong>nombre; lugares; WhatsApp; integrantes</strong>. Solo el nombre es obligatorio. También podés copiar esas columnas de Excel o Google Sheets.</p>
            <label>Lista<textarea name="lista" rows={9} required placeholder={'Familia Pérez; 4; 11 5555 5555; Juan Pérez, Laura Gómez\nTía Marta\nNico y Vale; 2'} /></label>
            {mal}<button className="boton">Cargar lista</button>
          </form>
        </Dialogo>
      )}
      {ventana?.tipo === 'pago' && (
        <Dialogo titulo={`Pago de ${ventana.grupo.nombre}`} cerrar={() => setVentana(null)}>
          <AnotarPago g={ventana.grupo} estado={estado} error={mal} guardar={async (datos) => { if (await llamar('pago-registrar', datos)) setVentana(null); }} />
        </Dialogo>
      )}
      {ventana?.tipo === 'anotar' && (
        <Dialogo titulo={`Respuesta de ${ventana.grupo.nombre}`} cerrar={() => setVentana(null)}>
          <form onSubmit={guardar('respuesta-anotar', { grupoId: ventana.grupo.id })}>
            <p>Para quien te avisó por teléfono o en persona. Si no vienen, dejá todo en 0.</p>
            <div className="tres">
              <label>12 o más<input name="adultos" type="number" min={0} max={30} defaultValue={ventana.grupo.lugares} required /></label>
              <label>De 1 a 11<input name="menores" type="number" min={0} max={30} defaultValue={0} required /></label>
              <label>Menos de 1<input name="bebes" type="number" min={0} max={30} defaultValue={0} required /></label>
            </div>
            {mal}<button className="boton">Guardar respuesta</button>
          </form>
        </Dialogo>
      )}
      {ventana?.tipo === 'precio' && (
        <Dialogo titulo="Valor de la tarjeta" cerrar={() => setVentana(null)}>
          <p className="grande">{pesos(estado.valorHoy)} <span className="gris">hoy</span></p>
          <form className="en-linea" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; if (await llamar('ipc-guardar', campos(e))) f.reset(); }}>
            <label>Rige desde el 1 de<input name="mes" type="month" defaultValue={hoy().slice(0, 7)} required /></label>
            <label>IPC (%)<input name="porcentaje" inputMode="decimal" placeholder="2,4" required /></label>
            <button className="boton">Sumar</button>
          </form>
          {estado.ipc.length > 0 && (
            <ul className="ipc">{estado.ipc.map((i) => (
              <li key={i.mes}>{nombreMes(i.mes)}: <strong>{i.porcentaje.toLocaleString('es-AR')}%</strong>
                <button className="suave" onClick={() => llamar('ipc-borrar', { mes: i.mes })}>Quitar</button></li>
            ))}</ul>
          )}
          <p>El valor inicial es <strong>{pesos(estado.valorBase)}</strong>. Cada aumento se suma sobre el anterior.</p>
          {mal}
          <p className="gris">Los pagos ya anotados no cambian.</p>
        </Dialogo>
      )}
    </main>
  );
}
