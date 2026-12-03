"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { toast } from "@/lib/toast";

// Cartão de atleta no estilo figurinha: foto, faixa, treinos, medalhas e categoria.
// Baixa como imagem (para postar) ou como figurinha quadrada 512×512 de fundo transparente (WhatsApp).
export function FigurinhaAtleta({ membroId, academia, cor, dadosProntos }: { membroId: string; academia: any; cor: string; dadosProntos?: any }) {
  const [d, setD] = useState<any>(dadosProntos || null);
  const [erro, setErro] = useState("");
  const cartao = useRef<HTMLDivElement>(null);
  const quadrado = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (dadosProntos) return;
    supabaseNavegador().rpc("retrospectiva", { p_membro: membroId, p_ano: null }).then(({ data, error }) => {
      if (error) setErro(/function|retrospectiva/.test(error.message) ? "Para ver o cartão de atleta, rode o ATUALIZAR-36.sql." : error.message);
      else setD(data);
    });
  }, [membroId, dadosProntos]);

  if (erro) return <p className="text-sm text-suave">{erro}</p>;
  if (!d) return <div className="esqueleto mx-auto aspect-[3/4] w-64 rounded-3xl" />;

  const nome = d.apelido || String(d.nome || "").split(" ").filter(Boolean).slice(0, 2).join(" ");
  const fx = d.faixa_atual;
  const corMoldura = fx?.cor && fx.cor.toLowerCase() !== "#f5f5f5" ? fx.cor : cor;
  const med = d.medalhas || {};
  const totalMed = (med.ouro || 0) + (med.prata || 0) + (med.bronze || 0);
  const desde = d.desde ? String(d.desde).slice(0, 4) : null;

  async function gerar(el: HTMLElement | null, nomeArq: string, op: any = {}) {
    if (!el) return;
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(el, { pixelRatio: 3, cacheBust: true, ...op });
      const blob = await (await fetch(url)).blob();
      const arq = new File([blob], nomeArq, { type: "image/png" });
      if (op.compartilhar && (navigator as any).canShare?.({ files: [arq] })) await (navigator as any).share({ files: [arq], title: `Cartão de atleta de ${nome}` });
      else { const a = document.createElement("a"); a.href = url; a.download = nomeArq; a.click(); toast("Imagem baixada.", { tipo: "ok" }); }
    } catch { toast("Não deu para gerar a imagem neste aparelho.", { tipo: "erro" }); }
  }

  const Cartao = ({ fino = false }: { fino?: boolean }) => (
    <div className="relative mx-auto w-64 select-none overflow-hidden rounded-[22px] p-[6px] shadow-2xl" style={{ background: `linear-gradient(145deg, ${corMoldura}, #f5d061 45%, ${corMoldura})` }}>
      <div className="relative overflow-hidden rounded-[17px] bg-[#0f1630] text-white">
        <div className="absolute inset-0 opacity-25" style={{ background: `repeating-linear-gradient(135deg, ${cor} 0 10px, transparent 10px 22px)` }} />
        <div className="relative flex items-center justify-between px-3 pt-2.5 text-[11px] font-bold uppercase tracking-wider">
          <span className="flex items-center gap-1.5 truncate">
            {academia?.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={academia.logo_url} alt="" className="h-5 w-5 rounded bg-white/10 object-contain" />}
            <span className="truncate">{academia?.nome}</span>
          </span>
          {fx?.modalidade && <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5">{fx.modalidade}</span>}
        </div>
        <div className="relative mx-3 mt-2 aspect-square overflow-hidden rounded-2xl" style={{ boxShadow: `0 0 0 3px ${corMoldura}`, background: `radial-gradient(circle at 50% 30%, ${cor}, #0f1630 75%)` }}>
          {d.foto_url
            ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.foto_url} alt="" crossOrigin="anonymous" className="h-full w-full object-cover" />
            : <span className="flex h-full items-center justify-center text-7xl">🥋</span>}
          {d.categoria?.categoria && <span className="absolute left-2 top-2 rounded-lg bg-black/60 px-2 py-0.5 text-[11px] font-bold">{d.categoria.categoria}</span>}
          {desde && <span className="absolute right-2 top-2 rounded-lg bg-black/60 px-2 py-0.5 text-[11px] font-bold">desde {desde}</span>}
        </div>
        <div className="relative px-3 pt-2 text-center">
          <p className="truncate text-2xl font-extrabold uppercase leading-none tracking-wide" style={{ fontFamily: "var(--font-titulo)" }}>{nome}</p>
          {fx && <div className="mx-auto mt-1 flex w-40 justify-center rounded-xl bg-white/90 px-2 py-0.5"><FaixaDesenho cor={fx.cor} faixa={fx.faixa} modalidade={fx.modalidade} graus={fx.grau} largura={130} /></div>}
          {fx && <p className="mt-0.5 text-[11px] text-white/75">Faixa {String(fx.faixa).toLowerCase()}{fx.grau ? ` · ${fx.grau}º grau` : ""}</p>}
        </div>
        <div className="relative mx-3 mb-3 mt-2 grid grid-cols-3 gap-1 rounded-xl bg-black/35 py-1.5 text-center">
          <div><p className="numero text-xl font-bold leading-none">{d.treinos ?? 0}</p><p className="text-[10px] uppercase text-white/70">treinos</p></div>
          <div><p className="numero text-xl font-bold leading-none">{totalMed}</p><p className="text-[10px] uppercase text-white/70">{totalMed ? `🥇${med.ouro || 0} 🥈${med.prata || 0} 🥉${med.bronze || 0}` : "medalhas"}</p></div>
          <div><p className="numero text-xl font-bold leading-none">{med.campeonatos || 0}</p><p className="text-[10px] uppercase text-white/70">campeonatos</p></div>
        </div>
        {!fino && <span className="holo holo-auto" aria-hidden />}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div ref={cartao} className="w-fit mx-auto p-1"><Cartao /></div>
      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn-sec text-sm" onClick={() => gerar(cartao.current, `cartao-${nome}.png`, { compartilhar: true })}>📤 Compartilhar</button>
        <button className="btn-sec text-sm" onClick={() => gerar(cartao.current, `cartao-${nome}.png`)}>⬇️ Baixar</button>
        <button className="btn-sec text-sm" onClick={() => gerar(quadrado.current, `figurinha-${nome}.png`, { pixelRatio: 1, width: 512, height: 512 })}>😀 Figurinha (WhatsApp)</button>
      </div>
      <p className="text-center text-xs text-suave">Figurinha: no WhatsApp, abra as figurinhas → “Criar” e escolha a imagem baixada.</p>
      {/* versão quadrada e transparente para virar figurinha (fora da tela) */}
      <div className="pointer-events-none fixed -left-[9999px] top-0" aria-hidden>
        <div ref={quadrado} style={{ width: 512, height: 512, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent" }}>
          <div style={{ transform: "scale(1.1)", filter: "drop-shadow(0 0 0 #fff) drop-shadow(0 0 6px #fff)" }}><Cartao fino /></div>
        </div>
      </div>
    </div>
  );
}
