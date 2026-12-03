"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { dataBR } from "@/lib/util";
import { vibrar } from "@/lib/toast";

// "Parabéns!" no próximo login: grau novo, faixa nova, medalha no campeonato, 50/100 treinos.
// Quem cria é o banco (ATUALIZAR-36), na hora em que o professor lança. Aparece uma vez para cada pessoa.
export function Comemoracao({ academia, cor, perfilId }: { academia: any; cor: string; perfilId?: string | null }) {
  const [lista, setLista] = useState<any[]>([]);
  const [i, setI] = useState(0);
  const cartao = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!perfilId) return;
    const t = setTimeout(async () => {
      const { data, error } = await supabaseNavegador().from("comemoracoes").select("*")
        .eq("perfil_id", perfilId).eq("academia_id", academia.id).is("vista_em", null).order("criada_em").limit(6);
      if (!error && data?.length) { setLista(data); vibrar([20, 60, 20, 60, 40]); }
    }, 1200);
    return () => clearTimeout(t);
  }, [perfilId, academia.id]);

  const c = lista[i];
  const pecas = useMemo(() => Array.from({ length: 70 }, (_, k) => ({
    left: Math.random() * 100, atraso: Math.random() * 0.9, t: 2.4 + Math.random() * 1.8, dx: (Math.random() - 0.5) * 160,
    giro: 360 + Math.random() * 720, cor: [cor, "#facc15", "#ffffff", c?.dados?.cor || "#22c55e", "#f472b6", "#38bdf8"][k % 6], larg: 6 + Math.random() * 6,
  })), [c?.id]); // eslint-disable-line

  if (!c) return null;

  async function proxima() {
    await supabaseNavegador().from("comemoracoes").update({ vista_em: new Date().toISOString() }).eq("id", c.id);
    if (i + 1 < lista.length) { setI(i + 1); vibrar(30); } else setLista([]);
  }
  async function compartilhar() {
    if (!cartao.current) return;
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(cartao.current, { pixelRatio: 2, cacheBust: true, backgroundColor: "#0b1020" });
      const blob = await (await fetch(url)).blob();
      const arq = new File([blob], "conquista.png", { type: "image/png" });
      if ((navigator as any).canShare?.({ files: [arq] })) await (navigator as any).share({ files: [arq], title: c.titulo });
      else { const a = document.createElement("a"); a.href = url; a.download = "conquista.png"; a.click(); }
    } catch { /* cancelou */ }
  }
  const d = c.dados || {};
  const medalha = d.resultado === "ouro" ? "🥇" : d.resultado === "prata" ? "🥈" : "🥉";

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal aria-label={c.titulo}>
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {pecas.map((p, k) => (
          <span key={`${c.id}-${k}`} className="ma-confete" style={{ left: `${p.left}%`, width: p.larg, background: p.cor, animationDelay: `${p.atraso}s`,
            ["--t" as any]: `${p.t}s`, ["--dx" as any]: `${p.dx}px`, ["--giro" as any]: `${p.giro}deg` }} />
        ))}
      </div>
      <div className="ma-entra relative w-full max-w-sm">
        <div ref={cartao} className="overflow-hidden rounded-3xl p-6 text-center text-white shadow-2xl"
          style={{ background: `radial-gradient(120% 90% at 50% 0%, ${cor} 0%, #121a36 72%)` }}>
          <div className="flex items-center justify-center gap-2 text-sm opacity-90">
            {academia.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={academia.logo_url} alt="" className="h-7 w-7 rounded-lg bg-white/10 object-contain" />}
            <span className="font-semibold">{academia.nome}</span>
          </div>
          <div className="my-5 flex justify-center">
            {c.tipo === "medalha" ? <span className="ma-medalha text-8xl drop-shadow-lg">{medalha}</span>
              : c.tipo === "marco" ? <span className="flex h-32 w-32 flex-col items-center justify-center rounded-full bg-white/10 text-5xl font-extrabold">🔥<span className="numero text-4xl">{d.treinos}</span></span>
              : <div className="rounded-2xl bg-white/95 p-3 shadow-inner"><FaixaDesenho cor={d.cor} cor2={d.cor2 || ""} padrao={d.padrao || undefined} faixa={d.faixa} modalidade={d.modalidade} graus={c.tipo === "grau" && d.unidade !== "dan" ? d.grau : 0} largura={220} /></div>}
          </div>
          <h2 className="text-3xl font-extrabold leading-tight">{c.titulo}</h2>
          {c.texto && <p className="mt-2 text-white/85">{c.texto}</p>}
          {c.tipo === "medalha" && d.categoria && <p className="mt-1 text-sm text-white/70">{d.categoria}</p>}
          <p className="mt-3 text-xs text-white/60">{dataBR(String(d.data || c.criada_em).slice(0, 10))}</p>
        </div>
        <div className="mt-3 flex gap-2">
          <button className="btn-sec flex-1 bg-painel" onClick={compartilhar}>📸 Compartilhar</button>
          <button className="btn flex-1" style={{ background: cor }} onClick={proxima}>{i + 1 < lista.length ? `Valeu! (${i + 1}/${lista.length})` : "Valeu! 🙌"}</button>
        </div>
      </div>
    </div>
  );
}
