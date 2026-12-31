/** Deja el DNI sin puntos ni espacios, o vacío si no parece un DNI (7 u 8 números) ni un pasaporte. */
export function limpiarDni(escrito: string): string {
  const t = escrito.replace(/[\s.-]/g, '').toUpperCase();
  return /^\d{7,8}$/.test(t) || /^[A-Z](?=(.*\d){3})[A-Z\d]{5,11}$/.test(t) ? t : '';
}

/** 30123456 → 30.123.456. Los pasaportes quedan igual. */
export const verDni = (dni: string) => (/^\d+$/.test(dni) ? dni.replace(/\B(?=(\d{3})+$)/g, '.') : dni);
