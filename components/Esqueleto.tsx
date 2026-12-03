// Carregando: mostra o formato da tela em cinza (parece bem mais rápido que "Carregando…")
export function Esqueleto({ tipo = "lista", linhas = 5, className = "" }: { tipo?: "lista" | "cartoes" | "ficha" | "inicio"; linhas?: number; className?: string }) {
  if (tipo === "inicio") {
    return (
      <div className={`space-y-4 ${className}`} aria-busy aria-label="Carregando">
        <div className="esqueleto h-10 w-2/3" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="esqueleto h-24 rounded-2xl" />)}</div>
        <div className="esqueleto h-20 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-2"><div className="esqueleto h-48 rounded-2xl" /><div className="esqueleto h-48 rounded-2xl" /></div>
      </div>
    );
  }
  if (tipo === "ficha") {
    return (
      <div className={`space-y-4 ${className}`} aria-busy aria-label="Carregando">
        <div className="flex items-center gap-4"><div className="esqueleto h-24 w-24 rounded-full" /><div className="flex-1 space-y-2"><div className="esqueleto h-8 w-1/2" /><div className="esqueleto h-4 w-1/3" /></div></div>
        <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <div key={i} className="esqueleto h-20 rounded-2xl" />)}</div>
        <div className="esqueleto h-40 rounded-2xl" />
      </div>
    );
  }
  if (tipo === "cartoes") {
    return (
      <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${className}`} aria-busy aria-label="Carregando">
        {Array.from({ length: linhas }).map((_, i) => <div key={i} className="esqueleto h-36 rounded-2xl" />)}
      </div>
    );
  }
  return (
    <div className={`space-y-2 ${className}`} aria-busy aria-label="Carregando">
      {Array.from({ length: linhas }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-painel p-3">
          <div className="esqueleto h-11 w-11 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2"><div className="esqueleto h-4" style={{ width: `${55 + ((i * 17) % 35)}%` }} /><div className="esqueleto h-3 w-1/3" /></div>
        </div>
      ))}
    </div>
  );
}
