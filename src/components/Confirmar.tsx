import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { PREFERENCIAS, RESTRICCIONES } from '../lib/comida.ts';
import { pesos, tarjetas, type Persona, type Tipo } from '../lib/precio.ts';

type Transferencia = { cbu: string; alias: string; titular: string; ejemplo: boolean };
/** Se guarda en el navegador para mostrar el CBU al volver: por eso va sin nombres ni DNI. */
type Listo = { asiste: boolean; personas: Pick<Persona, 'tipo'>[]; transferencia?: Transferencia };
type Fila = Persona & { clave: number };

const EDADES: [Tipo, string][] = [['adulto', '12 o más'], ['menor', '1 a 11'], ['bebe', 'Menos de 1']];
const SIN_COMIDA = { restriccion: '', preferencia: '' };
const GUARDADO = 'boda-confirmacion';

async function copiar(valor: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(valor);
  // Sin https (por ejemplo, probando desde el celu en la red de casa) no existe clipboard.
  const t = document.createElement('textarea');
  t.value = valor;
  t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  if (!ok) throw new Error('No se pudo copiar');
}

function Copiar({ que, valor }: { que: string; valor: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="copiar" onClick={async () => {
      try { await copiar(valor); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* queda a la vista para copiar a mano */ }
    }}>
      {ok ? 'Copiado' : `Copiar ${que}`}
    </button>
  );
}

type OpcionProps = { titulo: string; nada: string; opciones: string[]; ayuda: string; de: string; valor: string; cambiar: (v: string) => void };
function Opcion({ titulo, nada, opciones, ayuda, de, valor, cambiar }: OpcionProps) {
  const [otra, setOtra] = useState(false);
  return (
    <div className="campo">
      <label>{titulo}
        <select aria-label={`${titulo} de ${de}`} value={otra ? 'otra' : valor} onChange={(e) => {
          const v = e.target.value;
          setOtra(v === 'otra');
          cambiar(v === 'otra' ? '' : v);
        }}>
          <option value="">{nada}</option>
          {opciones.map((o) => <option key={o}>{o}</option>)}
          <option value="otra">Otra, o más de una</option>
        </select>
      </label>
      {otra && <input autoFocus required aria-label={`${ayuda} (${de})`} placeholder={ayuda} maxLength={120} value={valor} onChange={(e) => cambiar(e.target.value)} />}
    </div>
  );
}

type Comida = Pick<Persona, 'restriccion' | 'preferencia'>;
function Comidas({ comida, cambiar, de }: { comida: Comida; cambiar: (c: Partial<Comida>) => void; de: string }) {
  return (
    <div className="comidas">
      <Opcion titulo="Restricciones alimentarias" nada="Ninguna" opciones={RESTRICCIONES} ayuda="Contanos cuáles" de={de} valor={comida.restriccion} cambiar={(restriccion) => cambiar({ restriccion })} />
      <Opcion titulo="Preferencias" nada="Como de todo" opciones={PREFERENCIAS} ayuda="Contanos cuáles" de={de} valor={comida.preferencia} cambiar={(preferencia) => cambiar({ preferencia })} />
    </div>
  );
}

function Documento({ de, valor, cambiar }: { de: string; valor: string; cambiar: (v: string) => void }) {
  return (
    <div className="campo"><label>DNI
      <input aria-label={`DNI de ${de}`} value={valor} onChange={(e) => cambiar(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="30.123.456" maxLength={20} required />
    </label></div>
  );
}

function Final({ listo, valor, otraVez }: { listo: Listo; valor: number; otraVez: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus(); titulo.current?.scrollIntoView({ block: 'center' }); }, []);
  const t = listo.transferencia;
  const total = Math.round(tarjetas(listo.personas) * valor);
  return (
    <div className="hoja listo">
      <h2 ref={titulo} tabIndex={-1}>{listo.asiste ? '¡Nos vemos ahí!' : 'Te vamos a extrañar'}</h2>
      {!listo.asiste && <p>Gracias por avisarnos. Si cambia algo, mandanos otra respuesta.</p>}
      {listo.asiste && t && (
        <>
          <p>Ya quedó anotado para {listo.personas.length === 1 ? 'una persona' : `${listo.personas.length} personas`}.</p>
          {total > 0 && (
            <>
              <p className="total-grande"><span>Total a transferir hoy</span>{pesos(total)}</p>
              {t.ejemplo && <p className="ojo">Estos datos son de ejemplo. Todavía no transfieras.</p>}
              <dl className="datos">
                <div><dt>Alias</dt><dd>{t.alias}</dd><Copiar que="alias" valor={t.alias} /></div>
                <div><dt>CBU</dt><dd>{t.cbu}</dd><Copiar que="CBU" valor={t.cbu} /></div>
                <div><dt>Titular</dt><dd>{t.titular}</dd></div>
              </dl>
              <p className="chica">El valor de la tarjeta se actualiza por IPC. Vale el del día en que transferís.</p>
            </>
          )}
        </>
      )}
      <div className="acciones">
        {listo.asiste && <>
          <a className="boton" href="/casamiento.ics">Agendar</a>
          <a className="boton claro" href="/#mapa">Ver el mapa</a>
        </>}
        <button type="button" className="boton claro" onClick={otraVez}>Mandar otra respuesta</button>
      </div>
    </div>
  );
}

export default function Confirmar({ valor }: { valor: number }) {
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [asiste, setAsiste] = useState<boolean | null>(null);
  const [dni, setDni] = useState('');
  const [comida, setComida] = useState<Comida>(SIN_COMIDA);
  const [otros, setOtros] = useState<Fila[]>([]);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<Listo | null>(null);
  const clave = useRef(0);

  useEffect(() => {
    try {
      const g = localStorage.getItem(GUARDADO);
      if (g) setListo(JSON.parse(g) as Listo);
    } catch { /* sin memoria del navegador, se empieza de cero */ }
  }, []);

  const elegir = (viene: boolean) => { setAsiste(viene); setError(''); };
  const personas: Persona[] = [{ nombre, tipo: 'adulto', dni, celular: telefono, ...comida }, ...otros.map(({ clave: _, ...p }) => p)];
  const cambiar = (k: number, c: Partial<Persona>) => setOtros((o) => o.map((p) => (p.clave === k ? { ...p, ...c } : p)));

  const enviar = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    if (asiste === null) { setError('Falta elegir si venís o no'); return; }
    setError('');
    setEnviando(true);
    const sitio = new FormData(e.currentTarget).get('sitio');
    try {
      const r = await fetch('/api/confirmar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, telefono, asiste, personas: asiste ? personas : [], mensaje, sitio, demora: Math.round(performance.now()) }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const nuevo: Listo = { asiste, personas: asiste ? personas.map(({ tipo }) => ({ tipo })) : [], transferencia: d.transferencia };
      setListo(nuevo);
      try { if (!d.transferencia?.ejemplo) localStorage.setItem(GUARDADO, JSON.stringify(nuevo)); } catch { /* no es grave */ }
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) && !(err instanceof SyntaxError) ? err.message : 'No pudimos mandar tu respuesta. Revisá la conexión y probá de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    return <Final listo={listo} valor={valor} otraVez={() => {
      try { localStorage.removeItem(GUARDADO); } catch { /* nada */ }
      setAsiste(null);
      setListo(null);
    }} />;
  }

  return (
    <form className="hoja" onSubmit={enviar}>
      <fieldset className="opciones">
        <legend className="solo-lector">¿Vas a venir?</legend>
        <label className={asiste === true ? 'elegida' : ''}><input type="radio" name="asiste" checked={asiste === true} onChange={() => elegir(true)} />Sí, voy</label>
        <label className={asiste === false ? 'elegida' : ''}><input type="radio" name="asiste" checked={asiste === false} onChange={() => elegir(false)} />No puedo</label>
      </fieldset>
      <div className="trampa" aria-hidden="true"><label>Sitio web<input name="sitio" tabIndex={-1} autoComplete="off" /></label></div>

      {asiste === false && (
        <div className="campo">
          <h2>Más torta para Kuka</h2>
          <p>Decinos quién sos, así no te guardamos el plato.</p>
        </div>
      )}

      {/* El resto se pide recién cuando contestan. */}
      {asiste !== null && <>
        <div className="campo"><label>Tu nombre y apellido
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={80} required />
        </label></div>
        <div className="campo"><label>Tu numero de WhatsApp
          <input value={telefono} onChange={(e) => setTelefono(e.target.value)} type="tel" autoComplete="tel" maxLength={30} required aria-describedby="ayuda-tel" />
        </label><p id="ayuda-tel" className="chica">Nos sirve para encontrarte en la lista.</p></div>
      </>}

      {asiste && (
        <section className="quienes" aria-label="Quiénes vienen">
          <div className="campo">
            <h2>¿Quiénes vienen?</h2>
            <p className="chica">Los DNI y los celulares no se muestran en la página.</p>
          </div>
          <ul>
            <li>
              <p className="persona-nombre">{nombre.trim() || 'Vos'}</p>
              <Documento de="vos" valor={dni} cambiar={setDni} />
              <Comidas comida={comida} cambiar={(c) => setComida((x) => ({ ...x, ...c }))} de="vos" />
            </li>
            {otros.map((p, i) => (
              <li key={p.clave}>
                <div className="campo"><label>Nombre y apellido
                  <input autoFocus value={p.nombre} onChange={(e) => cambiar(p.clave, { nombre: e.target.value })} maxLength={80} required />
                </label></div>
                <fieldset className="edades">
                  <legend>Edad en años</legend>
                  {EDADES.map(([tipo, cartel]) => (
                    <label key={tipo} className={p.tipo === tipo ? 'elegida' : ''}>
                      <input type="radio" name={`edad-${p.clave}`} checked={p.tipo === tipo} onChange={() => cambiar(p.clave, tipo === 'bebe' ? { tipo, celular: '', ...SIN_COMIDA } : { tipo })} />{cartel}
                    </label>
                  ))}
                </fieldset>
                <div className="comidas">
                  <Documento de={p.nombre || `la persona ${i + 2}`} valor={p.dni} cambiar={(dni) => cambiar(p.clave, { dni })} />
                  {p.tipo !== 'bebe' && (
                    <div className="campo"><label>{p.tipo === 'adulto' ? 'Celular' : 'Celular (si tiene)'}
                      <input aria-label={`Celular de ${p.nombre || `la persona ${i + 2}`}`} value={p.celular} onChange={(e) => cambiar(p.clave, { celular: e.target.value })} type="tel" autoComplete="off" maxLength={30} required={p.tipo === 'adulto'} />
                    </label></div>
                  )}
                </div>
                {p.tipo !== 'bebe' && <Comidas comida={p} cambiar={(c) => cambiar(p.clave, c)} de={p.nombre || `la persona ${i + 2}`} />}
                <button type="button" className="quitar" onClick={() => setOtros((o) => o.filter((x) => x.clave !== p.clave))}>Quitar{p.nombre ? ` a ${p.nombre}` : ''}</button>
              </li>
            ))}
          </ul>
          {personas.length < 12 && (
            <button type="button" className="boton claro" onClick={() => setOtros((o) => [...o, { clave: ++clave.current, nombre: '', tipo: 'adulto', dni: '', celular: '', ...SIN_COMIDA }])}>Sumar a alguien</button>
          )}
          <div className="total" aria-live="polite">
            <p><span>Total de las tarjetas</span><strong>{pesos(tarjetas(personas) * valor)}</strong></p>
            <p className="chica">Tarjeta: {pesos(valor)}. Los menores de 12 pagan la mitad y los menores de 1 año no pagan.</p>
          </div>
        </section>
      )}

      {asiste !== null && (
        <div className="campo"><label>¿Nos querés decir algo? (opcional)
          <textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={3} maxLength={600} />
        </label></div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {asiste !== null && <button className="boton grande" disabled={enviando}>{enviando ? 'Enviando…' : asiste ? 'Confirmar' : 'Avisar que no voy'}</button>}
    </form>
  );
}
