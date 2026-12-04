"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { guiasPara, type Guia } from "@/lib/guias";
import { TelaGuia } from "@/components/TelaGuia";

const SEGUNDOS = 7;

// Como fazer: passo a passo com telas de exemplo. Dá para ver um guia, passar sozinho
// ou assistir tudo em sequência (bom para quem está começando ou para mostrar a alguém).
export default function ComoFazer() {
  const ctx = useCtx();
  const base = `/${ctx.academia.slug}/app`;
  const guias = useMemo(() => guiasPara(ctx), [ctx]);
  const q = useSearchParams();
  const [aberto, setAberto] = useState<Guia | null>(() => guias.find((g) => g.id === q.get("g")) || null);
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(false);
  const [tudo, setTudo] = useState(false);
  const [busca, setBusca] = useState("");

  const lista = guias.filter((g) => !busca.trim() || `${g.titulo} ${g.resumo} ${g.passos.map((p) => p.titulo + " " + p.texto).join(" ")}`.toLowerCase().includes(busca.trim().toLowerCase()));

  function abrir(g: Guia, sozinho = false) { setAberto(g); setI(0); setAuto(sozinho); window.scrollTo({ top: 0 }); }
  function proximo() {
    if (!aberto) return;
    if (i < aberto.passos.length - 1) return setI(i + 1);
    if (tudo) {
      const k = guias.findIndex((g) => g.id === aberto.id);
      if (k < guias.length - 1) { setAberto(guias[k + 1]); setI(0); return; }
      setTudo(false);
    }
    setAuto(false);
  }

  // passa sozinho
  useEffect(() => {
    if (!auto || !aberto) return;
    const t = setTimeout(proximo, SEGUNDOS * 1000);
    return () => clearTimeout(t);
  }, [auto, aberto, i, tudo]); // eslint-disable-line

  // setas do teclado
  useEffect(() => {
    if (!aberto) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") { setAuto(false); proximo(); }
      if (e.key === "ArrowLeft") { setAuto(false); setI((x) => Math.max(0, x - 1)); }
      if (e.key === "Escape") { setAberto(null); setAuto(false); setTudo(false); }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }); // eslint-disable-line

  if (aberto) {
    const p = aberto.passos[i];
    const ultimo = i === aberto.passos.length - 1;
    const k = guias.findIndex((g) => g.id === aberto.id);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className="text-sm text-suave" onClick={() => { setAberto(null); setAuto(false); setTudo(false); }}>← Como fazer</button>
          {tudo && <span className="chip text-xs">▶ Tour completo · {k + 1} de {guias.length}</span>}
        </div>
        <div className="overflow-hidden rounded-3xl bg-painel shadow-sm">
          <header className="flex items-center gap-3 p-4 text-white" style={{ background: `linear-gradient(135deg, ${aberto.cor}, color-mix(in srgb, ${aberto.cor} 45%, #0b1020))` }}>
            <span className="text-4xl" aria-hidden>{aberto.icone}</span>
            <div className="min-w-0"><h1 className="text-2xl font-extrabold leading-tight">{aberto.titulo}</h1><p className="text-sm opacity-90">{aberto.resumo}</p></div>
          </header>
          <div className="flex gap-1 px-4 pt-3" aria-hidden>
            {aberto.passos.map((_, k2) => (
              <button key={k2} className="h-1.5 flex-1 overflow-hidden rounded-full bg-linha" onClick={() => { setAuto(false); setI(k2); }} tabIndex={-1}>
                <span className="block h-full rounded-full" style={{ background: aberto.cor, width: k2 <= i ? "100%" : "0%", animation: k2 === i && auto ? `guiaBarra ${SEGUNDOS}s linear` : undefined }} key={`${aberto.id}-${i}-${auto}`} />
              </button>
            ))}
          </div>
          <div className="grid items-center gap-5 p-4 md:grid-cols-[1fr_18rem]">
            <div className="order-2 space-y-3 md:order-1">
              <p className="text-sm font-semibold text-suave">Passo {i + 1} de {aberto.passos.length}</p>
              <h2 className="text-3xl font-extrabold leading-tight" aria-live="polite">{p.titulo}</h2>
              <p className="text-lg leading-snug">{p.texto}</p>
              <div className="flex flex-wrap gap-2 pt-2">
                <button className="btn-sec" disabled={i === 0} onClick={() => { setAuto(false); setI(i - 1); }}>← Voltar</button>
                {!ultimo || tudo ? <button className="btn" onClick={() => { setAuto(false); proximo(); }}>Próximo →</button>
                  : aberto.href ? <Link className="btn" href={base + aberto.href}>Fazer agora →</Link> : <button className="btn" onClick={() => setAberto(null)}>Entendi</button>}
                <button className="btn-sec" onClick={() => setAuto(!auto)}>{auto ? "⏸ Pausar" : "▶ Passar sozinho"}</button>
              </div>
              {aberto.href && !ultimo && <Link className="inline-block text-sm underline" href={base + aberto.href}>Ir para a tela agora</Link>}
            </div>
            <div className="order-1 md:order-2"><TelaGuia key={`${aberto.id}-${i}`} tela={p.tela} cor={aberto.cor} /></div>
          </div>
          <p className="px-4 pb-3 text-center text-[11px] text-suave">Telas de exemplo: os nomes e valores são ilustrativos.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-4xl font-extrabold">❓ Como fazer</h1>
        <p className="text-suave">Passo a passo com telas de exemplo. Escolha um assunto ou assista tudo em sequência.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => { setTudo(true); abrir(guias[0], true); }}>▶ Tour completo ({guias.length} assuntos)</button>
        <input className="campo min-w-0 flex-1 sm:max-w-xs" type="search" placeholder="🔎 Pix, chamada, faixa…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no guia" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {lista.map((g) => (
          <button key={g.id} onClick={() => abrir(g)} className="flex items-center gap-4 rounded-2xl bg-painel p-4 text-left shadow-sm transition hover:-translate-y-0.5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl" style={{ background: `color-mix(in srgb, ${g.cor} 22%, transparent)` }} aria-hidden>{g.icone}</span>
            <span className="min-w-0">
              <span className="block text-lg font-bold leading-tight">{g.titulo}</span>
              <span className="block text-sm text-suave">{g.resumo}</span>
              <span className="mt-1 block text-xs font-semibold" style={{ color: g.cor }}>{g.passos.length} passos →</span>
            </span>
          </button>
        ))}
        {!lista.length && <p className="text-suave">Nada com “{busca}”. Tente outra palavra.</p>}
      </div>
    </div>
  );
}
