import { useEffect, useState } from 'react';

const partir = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [
    ['días', Math.floor(s / 86400), 3],
    ['horas', Math.floor(s / 3600) % 24, 2],
    ['minutos', Math.floor(s / 60) % 60, 2],
    ['segundos', s % 60, 2],
  ] as const;
};

export default function CuentaRegresiva({ hasta }: { hasta: string }) {
  const [falta, setFalta] = useState<number | null>(null);
  useEffect(() => {
    const fin = Date.parse(hasta);
    let reloj: ReturnType<typeof setTimeout>;
    const tic = () => {
      const f = fin - Date.now();
      setFalta(f);
      dispatchEvent(new Event('boda:segundo')); // Musica.tsx hace sonar el clack
      // Se alinea con el cambio de segundo real, para que no se saltee ninguno.
      if (f > 0) reloj = setTimeout(tic, (f % 1000) + 5);
    };
    tic();
    return () => clearTimeout(reloj);
  }, [hasta]);

  if (falta !== null && falta <= 0) return <p className="cuenta-llego">Llegó el día</p>;
  const partes = partir(falta ?? 0);
  return (
    <div className="cuenta" role="timer" aria-live="off">
      {partes.map(([nombre, valor, cifras]) => (
        <div key={nombre} className={`cuenta-parte ${nombre === 'días' ? 'dias' : ''}`}>
          <span className="cuenta-numero" key={nombre === 'segundos' ? valor : undefined}>
            {(falta === null ? '-'.repeat(cifras) : String(valor).padStart(cifras, '0')).split('').map((c, i) => <span key={i}>{c}</span>)}
          </span>
          <span className="cuenta-nombre">{nombre}</span>
        </div>
      ))}
    </div>
  );
}
