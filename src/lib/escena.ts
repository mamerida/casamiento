/** Mueve la invitación con el scroll: color de fondo, fotos, firuletes y final. */
type RGB = [number, number, number];
const COLORES: Record<string, RGB> = {
  rosa: [251, 211, 223],
  durazno: [255, 217, 194],
  manteca: [253, 238, 181],
  menta: [201, 239, 220],
  celeste: [197, 227, 251],
  lila: [217, 204, 248],
  tormenta: [181, 167, 209],
  anochecer: [112, 84, 158],
  negro: [0, 0, 0],
};

const limitar = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = (x: number) => x * x * (3 - 2 * x);
const frenar = (x: number) => 1 - (1 - x) ** 3;
const mezcla = (a: RGB, b: RGB, t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(' ')})`;
const tramo = (x: number, a: number, b: number) => limitar((x - a) / (b - a));

/** Cuándo aparece la cuenta regresiva, en milisegundos desde que empieza el final. */
const FIN_ESCENA = 7200;
/** Cuánto se queda quieta cada foto, ya revelada, antes de poder robar la siguiente. */
const PAUSA_FOTO = 650;
/** La de Kuka dura más: le tienen que brillar los ojos. */
const PAUSA_KUKA = 1700;
const VISTAS = 'boda-fotos-vistas';

/** Al volver del formulario no hace falta repartir todo de nuevo. */
function vieneDeConfirmar() {
  try {
    if (!sessionStorage.getItem(VISTAS)) return false;
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return nav?.type === 'back_forward' || (nav?.type === 'navigate' && document.referrer.endsWith('/confirmar'));
  } catch { return false; }
}

export function iniciar() {
  const raiz = document.documentElement;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const mazo = document.querySelector<HTMLElement>('[data-mazo]')!;
  const fotos = [...mazo.querySelectorAll<HTMLElement>('.foto')];
  const final = document.querySelector<HTMLElement>('[data-final]')!;
  const trazos = [...document.querySelectorAll<SVGElement>('[data-dibujar]')];
  const main = document.querySelector('main')!;
  const seguir = mazo.querySelector<HTMLButtonElement>('.seguir')!;
  const bajar = document.querySelector<HTMLElement>('.bajar')!;
  const tema = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;

  let claves: { y: number; color: string }[] = [];
  let alto = innerHeight;
  let medidasTrazo: number[] = [];
  let ultimoY = scrollY;
  let velocidad = 0;
  let mazoSuave = 0;
  /** Milisegundos que lleva la escena final, o -1 si todavía no arrancó. */
  let reloj = -1;
  let pedido = 0;
  let previo = 0;
  let enFinal = false;
  /** Última foto que ya se mostró quieta. Hasta que estén todas, la página termina ahí. */
  let mostrada = -1;
  let quietaDesde = 0;
  const alMapa = location.hash === '#mapa';
  let trabado = CSS.supports('overflow', 'clip') && !quieto.matches && !alMapa && !vieneDeConfirmar();

  /**
   * No frena el scroll: acorta la página. Así el envión se corta solo en cada
   * foto, igual con rueda, trackpad o dedo, y no hay forma de saltearlas.
   */
  const ajustarLargo = () => {
    if (!trabado) { main.style.height = main.style.overflow = ''; return; }
    const hasta = (mostrada + 1.15) / fotos.length;
    main.style.overflow = 'clip';
    main.style.height = `${Math.round(mazo.offsetTop + alto + (mazo.offsetHeight - alto) * hasta)}px`;
  };
  const destrabar = () => {
    trabado = false;
    ajustarLargo();
    try { sessionStorage.setItem(VISTAS, '1'); } catch { /* sin memoria, se vuelven a ver */ }
  };

  /** Habilita la foto siguiente cuando la actual ya se pudo ver. */
  const revisarFoto = (ahora: number, r: DOMRect) => {
    const pos = mazoSuave * (fotos.length - 0.1);
    const k = Math.floor(pos);
    const quieta = r.top <= 1 && r.bottom > alto * 0.8 && pos - k >= 0.2 && pos - k <= 0.74;
    if (!quieta) quietaDesde = 0;
    else if (!quietaDesde) quietaDesde = ahora;
    const ultima = k >= fotos.length - 1;
    const vista = quieta && ahora - quietaDesde > (ultima ? PAUSA_KUKA : PAUSA_FOTO);
    fotos.at(-1)!.classList.toggle('mira', quieta && ultima);
    if (vista && trabado && k > mostrada) {
      mostrada = k;
      if (ultima) destrabar(); else ajustarLargo();
    }
    seguir.classList.toggle('visible', vista);
    seguir.textContent = ultima ? 'Seguí bajando' : 'Robá la siguiente';
    return quieta && !vista;
  };

  const medir = () => {
    alto = innerHeight;
    claves = [...document.querySelectorAll<HTMLElement>('[data-fondo]')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      // "0.2:rosa 0.8:lila" = a qué altura de la sección le toca cada color
      return el.dataset.fondo!.split(' ').map((c) => {
        const [parte, color] = c.split(':') as [string, string];
        return { y: r.top + scrollY + r.height * Number(parte), color };
      });
    });
    ajustarLargo();
    medidasTrazo = trazos.map((t) => t.getBoundingClientRect().top + scrollY);
    pedir();
  };

  const pintarFondo = (y: number) => {
    let i = claves.findIndex((c) => c.y > y);
    if (i < 0) i = claves.length;
    const a = claves[Math.max(0, i - 1)]!;
    const b = claves[Math.min(claves.length - 1, i)]!;
    const t = a === b ? 0 : suave(limitar((y - a.y) / (b.y - a.y)));
    const fondo = mezcla(COLORES[a.color]!, COLORES[b.color]!, t);
    raiz.style.backgroundColor = fondo;
    if (tema.content !== fondo) tema.content = fondo;
  };

  /** Reparte: cada foto entra desde abajo y corre a la anterior a su lugar. */
  const repartir = (avance: number, aLaVista: boolean) => {
    const n = fotos.length;
    const ancho = innerWidth;
    const angosta = ancho < 820;
    const lugares = angosta
      ? [[-5, -2, -7], [5, 1, 6], [-3, 2, -3], [4, -1, 4], [-4, 1, -5], [0, 0, 0]]
      : [[-36, 4, -10], [36, 4, 10], [-23.5, 0, -6], [21, 0, 5], [-11, -2, -2.5], [0, 0, 0]];
    const pos = avance * (n - 0.1);
    fotos.forEach((foto, i) => {
      const entra = i === 0 ? 1 : frenar(limitar((pos - i + 0.22) / 0.42));
      const corre = i === n - 1 ? 0 : suave(limitar((pos - i - 0.74) / 0.42));
      const [lx, ly, lr] = lugares[i]! as [number, number, number];
      const giro = i % 2 ? 5 : -5;
      const x = lx * corre;
      const y = (1 - entra) * 105 + ly * corre;
      const r = (1 - entra) * giro * 5 + lr * corre + (i === 0 ? -2 * (1 - corre) : 0);
      const e = 1 - (angosta ? 0.05 : foto.classList.contains('ancha') ? 0.36 : 0.22) * corre;
      foto.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}svh, 0) rotate(${r.toFixed(2)}deg) scale(${e.toFixed(3)})`;
      foto.style.visibility = entra > 0 ? 'visible' : 'hidden';
      // Se revela mientras llega, como una instantánea.
      if (entra > 0.4 && aLaVista) foto.classList.add('revelada');
    });
  };

  /**
   * El scroll solo decide qué foto toca; el movimiento se hace solo y siempre
   * termina con la foto quieta en el centro.
   */
  const fotoQueToca = (r: DOMRect) => {
    const n = fotos.length;
    const k = Math.min(n - 1, Math.floor(limitar(-r.top / (r.height - alto)) * n));
    return (k + 0.5) / (n - 0.1);
  };
  const perseguir = (actual: number, meta: number, dt: number, r: DOMRect) => {
    if (r.bottom < 0 || r.top > alto) return meta;
    const tope = dt / (1000 * fotos.length); // una foto por segundo, como mucho
    const nuevo = actual + limitar((meta - actual) * (1 - Math.exp(-dt / 110)), -tope * 2, tope);
    return Math.abs(meta - nuevo) < 0.0004 ? meta : nuevo;
  };

  const cuadro = (ahora: number) => {
    pedido = 0;
    const dt = Math.min(100, ahora - previo || 16);
    previo = ahora;
    const y = scrollY;
    // Sin rebote al llegar al borde: en el mazo se sentía como un saltito antes de
    // cada foto. Arriba de todo se deja, para poder recargar tirando hacia abajo.
    raiz.classList.toggle('sin-rebote', y > 10);
    const instante = Math.abs(y - ultimoY) / dt / 1.6;
    ultimoY = y;
    velocidad += (Math.min(1.2, instante) - velocidad) * (instante > velocidad ? 0.25 : 0.04);

    pintarFondo(y + alto / 2);

    let esperando = false;
    const rm = mazo.getBoundingClientRect();
    const meta = fotoQueToca(rm);
    if (!quieto.matches) {
      mazoSuave = perseguir(mazoSuave, meta, dt, rm);
      repartir(mazoSuave, rm.top < alto * 0.45);
      esperando = revisarFoto(ahora, rm);
    }

    trazos.forEach((t, i) => t.style.setProperty('--d', limitar((y + alto * 0.92 - medidasTrazo[i]!) / (alto * 0.62)).toFixed(3)));

    const rf = final.getBoundingClientRect();
    // El final se cuenta solo: arranca apenas la pantalla negra ocupa casi todo.
    if (rf.top > alto * 0.6) reloj = -1;
    else if (reloj >= 0) reloj += dt;
    else if (rf.top < alto * 0.2) reloj = 0;
    const t = quieto.matches && reloj >= 0 ? FIN_ESCENA : reloj;
    const variar = (nombre: string, v: number) => final.style.setProperty(nombre, v.toFixed(3));
    // Foto y frase quietas → la cuerda se tensa y se corta → negro → cuenta regresiva.
    variar('--foto', tramo(t, 200, 1300) * (1 - tramo(t, 4700, 5400)));
    variar('--frase', tramo(t, 1500, 2100) * (1 - tramo(t, 4500, 5000)));
    variar('--acerca', limitar(t / 5400));
    variar('--cuerda', tramo(t, 5500, 6600));
    final.classList.toggle('tensa', t > 5500 && t < 6700);
    const cuenta = t >= FIN_ESCENA;
    final.classList.toggle('cuenta-visible', cuenta);
    enFinal = t >= 1200;

    const avance = limitar(y / Math.max(1, rf.top + y));
    // "Deslizá" acompaña hasta la cuenta regresiva. En el mazo ya está "Robá la siguiente".
    const enMazo = !quieto.matches && rm.top < alto * 0.05 && rm.bottom > alto * 0.8;
    bajar.classList.toggle('chica', avance > 0.015); // a la vez que se corre la música
    bajar.classList.toggle('oculta', enMazo || rf.top < alto * 0.2);

    dispatchEvent(new CustomEvent('boda:escena', {
      detail: { avance, velocidad, final: enFinal, cuenta },
    }));
    // Sigue solo mientras algo se esté acomodando.
    if (esperando || velocidad > 0.01 || (reloj >= 0 && !cuenta) || (mazoSuave !== meta && !quieto.matches)) pedir();
    else velocidad = 0;
  };
  const pedir = () => { if (!pedido) pedido = requestAnimationFrame(cuadro); };

  seguir.addEventListener('click', () =>
    scrollBy({ top: (mazo.offsetHeight - alto) / fotos.length, behavior: 'smooth' }));
  bajar.addEventListener('click', (e) => {
    e.preventDefault(); // así el link que compartan no queda con #fotos
    const behavior = quieto.matches ? 'instant' : 'smooth';
    if (bajar.classList.contains('chica')) scrollBy({ top: alto * 0.8, behavior });
    else document.getElementById('fotos')!.scrollIntoView({ behavior });
  });
  // Quien navega con teclado o lector de pantalla no queda encerrado.
  main.addEventListener('focusin', (e) => {
    if (trabado && !mazo.contains(e.target as Node)) destrabar();
  });
  addEventListener('scroll', pedir, { passive: true });
  addEventListener('resize', medir);
  addEventListener('load', medir);
  addEventListener('boda:pedir-escena', pedir);
  quieto.addEventListener('change', () => { fotos.forEach((c) => c.removeAttribute('style')); medir(); });
  void document.fonts?.ready.then(medir);
  if (alMapa) {
    addEventListener('load', async () => {
      await document.fonts?.ready;
      document.getElementById('mapa')!.scrollIntoView({ behavior: 'instant' });
      // Si después comparten el link, que la invitación empiece por el principio.
      history.replaceState(null, '', '/');
    });
  }
  medir();
}
