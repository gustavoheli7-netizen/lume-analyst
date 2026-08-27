// Marca Lume — recriação em SVG do mon (大) com coroa de folhas.
export function Logo({ size = 40, withWordmark = true }: { size?: number; withWordmark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Lume"
      >
        {/* coroa de folhas (semicírculo) */}
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          {Array.from({ length: 11 }).map((_, i) => {
            const a = Math.PI * (0.08 + (i / 10) * 0.84);
            const r1 = 38;
            const r2 = 46;
            const cx = 50,
              cy = 52;
            const round = (n: number) => Math.round(n * 100) / 100;
            const x1 = round(cx - Math.cos(a) * r1);
            const y1 = round(cy - Math.sin(a) * r1);
            const x2 = round(cx - Math.cos(a) * r2);
            const y2 = round(cy - Math.sin(a) * r2);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
        </g>
        {/* caractere 大 estilizado */}
        <g stroke="currentColor" strokeWidth="6" strokeLinecap="round" fill="none">
          <line x1="28" y1="48" x2="72" y2="48" />
          <line x1="50" y1="40" x2="50" y2="78" />
          <line x1="50" y1="58" x2="30" y2="80" />
          <line x1="50" y1="58" x2="70" y2="80" />
        </g>
      </svg>
      {withWordmark && (
        <div className="leading-none">
          <div className="font-serif text-xl tracking-tight text-grafite">
            Lume
          </div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-gold">
            Lume Analyst
          </div>
        </div>
      )}
    </div>
  );
}
