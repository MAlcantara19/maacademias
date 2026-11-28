"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Acad = { slug: string; nome: string; logo?: string | null; logo_url?: string | null; cor?: string | null };

function Logo({ a, tam = 28 }: { a: Acad; tam?: number }) {
  const src = a.logo || a.logo_url;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="shrink-0 rounded-lg object-contain" style={{ width: tam, height: tam }} />
    : <span className="flex shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ width: tam, height: tam, background: a.cor || "var(--cor)" }}>{a.nome.slice(0, 1)}</span>;
}

// Topo do app: a academia aberta com a logo; quem é de mais de uma troca num toque
export function TrocarAcademia({ atual, outras, base, className = "" }: { atual: Acad; outras: Acad[]; base: string; className?: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  if (!outras.length) {
    return (
      <Link href={base} className={`flex min-w-0 items-center gap-2 ${className}`}>
        <Logo a={atual} /><span className="titulo truncate text-xl font-extrabold">{atual.nome}</span>
      </Link>
    );
  }
  return (
    <div ref={caixa} className={`relative min-w-0 ${className}`}>
      <button onClick={() => setAberto(!aberto)} aria-expanded={aberto} aria-label="Trocar de academia"
        className="flex w-full min-w-0 items-center gap-2 rounded-xl py-1 pr-2 text-left hover:bg-painel2">
        <Logo a={atual} /><span className="titulo truncate text-xl font-extrabold">{atual.nome}</span>
        <span className="ml-auto shrink-0 rounded-full bg-painel2 px-1.5 text-xs text-suave">{outras.length + 1} ▾</span>
      </button>
      {aberto && (
        <div className="absolute left-0 top-full z-50 mt-1 w-72 max-w-[85vw] overflow-hidden rounded-2xl border border-linha bg-painel text-texto shadow-2xl">
          <p className="px-3 pt-2 text-xs font-bold uppercase tracking-wider text-suave">Suas academias</p>
          <div className="flex items-center gap-2 px-3 py-2 font-semibold"><Logo a={atual} /> <span className="truncate">{atual.nome}</span><span className="ml-auto text-xs" style={{ color: "var(--color-ok)" }}>aberta</span></div>
          {outras.map((o) => (
            <button key={o.slug} onClick={() => { setAberto(false); router.push(`/${o.slug}/app`); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-painel2">
              <Logo a={o} /><span className="truncate">{o.nome}</span>
            </button>
          ))}
          <Link href="/" onClick={() => setAberto(false)} className="block border-t border-linha px-3 py-2 text-sm text-suave hover:bg-painel2">🏠 Todas as academias</Link>
        </div>
      )}
    </div>
  );
}
