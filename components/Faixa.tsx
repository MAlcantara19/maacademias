"use client";
import { fundoFaixa, resolverFaixa, useEstiloFaixa, type Estilo } from "@/lib/estiloFaixa";

// Faixa pequena (embaixo da foto, listas): faixa reta com o nó no meio e os graus na ponta.
// O jeito dos graus segue a arte: jiu-jitsu = ponteira preta (vermelha na faixa preta) com graus brancos;
// judô = listras direto na faixa, sem ponteira (preta, coral e vermelha ficam lisas).
// Para o desenho grande (faixa amarrada), use <FaixaDesenho />.
export function Faixa({
  cor, graus = 0, altura = 10, className = "", estilo, faixa, modalidade, no = true,
}: { cor?: string | null; graus?: number | null; altura?: number; className?: string; estilo?: Estilo; faixa?: string | null; modalidade?: string | null; no?: boolean }) {
  const ctx = useEstiloFaixa();
  const r = resolverFaixa(ctx, { cor, faixa, modalidade, estilo });
  const n = Math.max(0, Math.min(10, graus || 0));
  const fundo = fundoFaixa(r.cor, r.cor2, r.padrao, Math.max(4, Math.round(altura * 1.2)));
  const listra = Math.max(2, Math.round(altura / 3.2));

  let graus_: React.ReactNode = null;
  if (r.estilo === "barra") {
    const corPonteira = r.preta ? "#c81e1e" : "#0a0a0a"; // faixa preta tem ponteira vermelha
    graus_ = (
      <div className="absolute inset-y-0 flex items-stretch justify-center" style={{ right: "6%", width: `${Math.max(16, 8 + n * 6)}%`, background: corPonteira, gap: listra }}>
        {Array.from({ length: n }).map((_, i) => <span key={i} className="block bg-white/90" style={{ width: listra }} />)}
      </div>
    );
  } else if ((r.estilo === "branco" || r.estilo === "colorido") && !r.dan && n > 0) {
    const corGrau = r.estilo === "colorido" ? r.proxima : "#ffffff";
    graus_ = (
      <div className="absolute inset-y-0 flex items-stretch" style={{ right: "8%", gap: listra }}>
        {Array.from({ length: n }).map((_, i) => <span key={i} className="block" style={{ width: listra + 1, background: corGrau, boxShadow: "0 0 0 1px rgba(0,0,0,.35)" }} />)}
      </div>
    );
  }
  const tamNo = Math.round(altura * 1.45);
  return (
    <div className={`relative w-full ${className}`} style={{ height: altura }} aria-hidden>
      <div className="absolute inset-0 overflow-hidden rounded-[2px]" style={{ background: fundo, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.28)" }}>
        {graus_}
      </div>
      {no && altura >= 4 && (
        <span className="absolute left-1/2 top-1/2 block -translate-x-1/2 -translate-y-1/2 rounded-[2px]"
          style={{ width: tamNo, height: tamNo, background: r.padrao === "blocos" || r.padrao === "ponta" ? r.cor : fundo,
            boxShadow: "0 1px 2px rgba(0,0,0,.45), inset 0 0 0 1px rgba(0,0,0,.3), inset 2px 2px 0 rgba(255,255,255,.18)" }} />
      )}
    </div>
  );
}
