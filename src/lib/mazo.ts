/** Baraja sin tocar la lista original. */
function mezclar<T>(lista: T[], azar: () => number): T[] {
  const m = [...lista];
  for (let i = m.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [m[i], m[j]] = [m[j]!, m[i]!];
  }
  return m;
}

/**
 * Roba n fotos al azar. Primero salen las que esa persona todavía no vio; cuando
 * se termina el mazo se vuelve a mezclar, sin repetir las de la última visita.
 */
export function robar(todas: string[], yaVistas: string[], n: number, azar = Math.random) {
  const vistas = yaVistas.filter((v) => todas.includes(v));
  const nuevas = mezclar(todas.filter((f) => !vistas.includes(f)), azar);
  if (nuevas.length >= n) {
    const mano = nuevas.slice(0, n);
    return { mano, vistas: [...vistas, ...mano] };
  }
  const ultimas = vistas.slice(-n);
  const resto = mezclar(vistas.filter((f) => !ultimas.includes(f)), azar);
  const mano = mezclar([...nuevas, ...resto.slice(0, n - nuevas.length)], azar);
  return { mano, vistas: mano };
}
