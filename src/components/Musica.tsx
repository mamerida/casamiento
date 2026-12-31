import { useEffect, useRef, useState } from 'react';

/** Vivaldi, El invierno (Largo), por John Harrison. Para cambiar la música, reemplazar este archivo. */
const TEMA = '/audio/vivaldi-invierno-largo.m4a';

export type Escena = { avance: number; velocidad: number; final: boolean; cuenta: boolean };

/** Lo mínimo para que suene algo: el clack no espera a que baje la música. */
type Sala = { ctx: AudioContext; eco: ConvolverNode; clacks: AudioBuffer[] };
type Motor = {
  ctx: AudioContext;
  salida: GainNode;
  filtro: BiquadFilterNode;
};

/** Eco de salón: ruido que se apaga. Deja una cola cuando la música se corta. */
function salon(ctx: AudioContext) {
  const seg = 2.6;
  const buf = ctx.createBuffer(2, ctx.sampleRate * seg, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let previo = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      previo += (Math.random() * 2 - 1 - previo) * (0.75 - 0.6 * t);
      d[i] = previo * (1 - t) ** 3.2;
    }
  }
  const eco = ctx.createConvolver();
  eco.buffer = buf;
  return eco;
}

/**
 * Clack de reloj mecánico: un golpe de metal, el cuerpo grave de la caja y,
 * 34 ms después, la pieza que traba. Se arma una vez y se repite.
 */
function hacerClack(ctx: AudioContext, tono: number) {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.round(sr * 0.32), sr);
  const d = buf.getChannelData(0);
  // [frecuencia, segundos que resuena, fuerza]
  const modos = [[3350, 0.007, 0.45], [2140, 0.012, 0.6], [1290, 0.02, 0.55], [640, 0.03, 0.5], [236, 0.045, 0.6], [98, 0.085, 1]] as const;
  for (const [demora, fuerza, afinado] of [[0, 1, 1], [0.034, 0.6, 1.13]] as const) {
    const ini = Math.round(demora * sr);
    for (let i = ini; i < d.length; i++) {
      const t = (i - ini) / sr;
      let x = (Math.random() * 2 - 1) * Math.exp(-t / 0.0028) * 0.9;
      for (const [f, dura, a] of modos) x += a * Math.exp(-t / dura) * Math.sin(6.2832 * f * tono * afinado * t);
      d[i]! += x * fuerza;
    }
  }
  const pico = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < d.length; i++) d[i] = (d[i]! / pico) * 0.95;
  return buf;
}

/**
 * El iPhone en modo silencio calla el sonido de las páginas, salvo que se declare
 * como reproducción (igual que un video). Los Safari sin esa opción se convencen
 * con un audio mudo sonando en bucle, que es lo que devuelve.
 */
function sonarEnModoSilencio(): HTMLAudioElement | null {
  const sesion = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (sesion) { sesion.type = 'playback'; return null; }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return null;
  // Un WAV de medio segundo de nada: 8000 muestras por segundo, 8 bits, un canal.
  const n = 4000;
  const wav = new DataView(new ArrayBuffer(44 + n));
  const letras = (i: number, t: string) => [...t].forEach((l, j) => wav.setUint8(i + j, l.charCodeAt(0)));
  letras(0, 'RIFF'); wav.setUint32(4, 36 + n, true); letras(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, 8000, true); wav.setUint32(28, 8000, true);
  wav.setUint16(32, 1, true); wav.setUint16(34, 8, true); letras(36, 'data'); wav.setUint32(40, n, true);
  for (let i = 0; i < n; i++) wav.setUint8(44 + i, 128);
  const mudo = new Audio(URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' })));
  mudo.loop = true;
  return mudo;
}

function abrirSala(): Sala {
  const ctx = new AudioContext(); // tiene que nacer dentro del toque, si no iPhone lo bloquea
  void ctx.resume();
  const eco = salon(ctx);
  eco.connect(ctx.destination);
  return { ctx, eco, clacks: [hacerClack(ctx, 1), hacerClack(ctx, 0.93)] };
}

function clack({ ctx, eco, clacks }: Sala, impar: boolean) {
  const fuente = ctx.createBufferSource();
  fuente.buffer = clacks[impar ? 1 : 0]!;
  const seco = ctx.createGain();
  seco.gain.value = 0.75;
  const lejos = ctx.createGain();
  lejos.gain.value = 0.3;
  fuente.connect(seco).connect(ctx.destination);
  fuente.connect(lejos).connect(eco);
  fuente.start();
}

async function armar({ ctx, eco }: Sala): Promise<Motor> {
  const r = await fetch(TEMA);
  if (!r.ok) throw new Error('No se pudo bajar la música');
  const tema = await ctx.decodeAudioData(await r.arrayBuffer());
  const salida = ctx.createGain();
  salida.gain.value = 0;
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = 5000;
  filtro.Q.value = 0.3;
  const nivelEco = ctx.createGain();
  nivelEco.gain.value = 0.18; // la grabación ya trae el eco de su sala
  // Levanta los pasajes suaves para que se oiga en el parlante de un celular, sin saturar los fuertes.
  const parejo = ctx.createDynamicsCompressor();
  parejo.threshold.value = -16;
  parejo.ratio.value = 8;
  parejo.attack.value = 0.005;
  parejo.release.value = 0.3;
  salida.connect(filtro);
  filtro.connect(parejo).connect(ctx.destination);
  filtro.connect(nivelEco).connect(eco);

  const fuente = ctx.createBufferSource();
  fuente.buffer = tema;
  fuente.loop = true;
  fuente.connect(salida);
  fuente.start();
  return { ctx, salida, filtro };
}

/** El golpe grave que abre la cuenta regresiva. */
function golpe({ ctx }: Sala) {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.frequency.setValueAtTime(82, t);
  osc.frequency.exponentialRampToValueAtTime(31, t + 1.1);
  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(0.85, t + 0.02);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
  osc.connect(vol).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 3);
}

export default function Musica() {
  const [estado, setEstado] = useState<'apagada' | 'cargando' | 'sonando' | 'error'>('apagada');
  const [final, setFinal] = useState(false);
  const [corrida, setCorrida] = useState(false);
  const [cuenta, setCuenta] = useState(false);
  const sala = useRef<Sala | null>(null);
  const motor = useRef<Motor | null>(null);
  const mudo = useRef<HTMLAudioElement | null>(null);
  const prendida = useRef(false);
  const escena = useRef<Escena>({ avance: 0, velocidad: 0, final: false, cuenta: false });

  const aplicar = () => {
    const m = motor.current;
    if (!m) return;
    const { avance, velocidad, final } = escena.current;
    const t = m.ctx.currentTime;
    const va = prendida.current && !final;
    // Quieto suena bajito; al deslizar, crece.
    m.salida.gain.setTargetAtTime(va ? 1.6 + 0.6 * Math.min(1, velocidad) : 0, t, final ? 0.35 : 0.5);
    m.filtro.frequency.setTargetAtTime(5000 + 13000 * avance, t, 0.4);
  };

  useEffect(() => {
    const alMover = (e: Event) => {
      const nueva = (e as CustomEvent<Escena>).detail;
      const llega = nueva.cuenta && !escena.current.cuenta;
      escena.current = nueva;
      setFinal(nueva.final);
      setCorrida(nueva.avance > 0.015);
      setCuenta(nueva.cuenta);
      aplicar();
      if (llega && prendida.current && sala.current) golpe(sala.current);
    };
    let impar = false;
    const alSegundo = () => {
      const s = sala.current;
      // Con la pestaña tapada el audio está en pausa: no hay que juntar clacks.
      if (!s || !prendida.current || !escena.current.cuenta || document.hidden || s.ctx.state !== 'running') return;
      clack(s, (impar = !impar));
    };
    const alOcultar = () => {
      const ctx = sala.current?.ctx;
      if (!ctx) return;
      if (document.hidden) { void ctx.suspend(); mudo.current?.pause(); }
      else revivir();
    };
    // Una llamada o cambiar de app puede dejar el sonido en pausa: vuelve solo o con el próximo toque.
    const revivir = () => {
      const ctx = sala.current?.ctx;
      if (!ctx || !prendida.current || ctx.state === 'running') return;
      void ctx.resume();
      void mudo.current?.play().catch(() => {});
    };
    addEventListener('boda:escena', alMover);
    addEventListener('boda:segundo', alSegundo);
    document.addEventListener('visibilitychange', alOcultar);
    document.addEventListener('touchend', revivir, { passive: true });
    dispatchEvent(new Event('boda:pedir-escena'));
    return () => {
      removeEventListener('boda:escena', alMover);
      removeEventListener('boda:segundo', alSegundo);
      document.removeEventListener('visibilitychange', alOcultar);
      document.removeEventListener('touchend', revivir);
      mudo.current?.pause();
      void sala.current?.ctx.close();
      sala.current = null;
      motor.current = null;
    };
  }, []);

  const alternar = async () => {
    if (estado === 'cargando') return;
    if (prendida.current) {
      prendida.current = false;
      mudo.current?.pause();
      aplicar();
      setEstado('apagada');
      return;
    }
    prendida.current = true;
    try {
      if (sala.current) void sala.current.ctx.resume();
      else {
        mudo.current = sonarEnModoSilencio(); // antes que nada, así el resto nace con ese permiso
        sala.current = abrirSala();
      }
      void mudo.current?.play().catch(() => {});
      if (!motor.current) {
        setEstado('cargando');
        motor.current = await armar(sala.current);
      }
      aplicar();
      setEstado('sonando');
    } catch (e) {
      console.error(e);
      prendida.current = false;
      setEstado('error');
    }
  };

  const suena = estado === 'sonando';
  const cartel = cuenta && estado !== 'error'
    ? (estado === 'apagada' ? 'Activar sonido' : 'Silenciar')
    : { apagada: 'Poner música', cargando: 'Afinando…', sonando: 'Apagar música', error: 'No cargó, tocá de nuevo' }[estado];
  return (
    <button type="button" className={`musica${suena ? ' suena' : ''}${corrida ? ' corrida' : ''}${final ? ' en-final' : ''}${cuenta ? ' en-cuenta' : ''}`} aria-pressed={suena} onClick={alternar}>
      <svg viewBox="0 0 34 20" aria-hidden="true">
        {[4, 8, 12, 16].map((y, i) => <path key={y} className="cuerda" style={{ animationDelay: `${i * -0.13}s` }} d={`M1 ${y}Q17 ${y} 33 ${y}`} />)}
      </svg>
      <span>{cartel}</span>
    </button>
  );
}
