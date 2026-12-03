"use client";
import { createContext, useContext } from "react";
import { estiloDaModalidade, type EstiloGrau, type InfoFaixa, type Padrao } from "@/lib/faixasArtes";

// Como os graus aparecem na faixa. Vale por modalidade (Turmas e equipe → Modalidades);
// sem escolha, segue a arte (jiu-jitsu = ponteira preta; judô = listras na ponta, sem ponteira)
// e, por último, o que a academia escolheu.
export type Estilo = EstiloGrau;
export type ModFaixa = { nome: string; estilo_grau?: string | null; graduacoes: string[]; cores: string[]; info: InfoFaixa[] };
export type EstiloFaixa = { estilo: Estilo; cores: string[][]; mods?: ModFaixa[] };

export const EstiloFaixaCtx = createContext<EstiloFaixa>({ estilo: "barra", cores: [], mods: [] });
export const useEstiloFaixa = () => useContext(EstiloFaixaCtx);

// cor da próxima faixa, procurando nas listas de cores das modalidades
export function corProxima(cor: string | null | undefined, cores: string[][]) {
  const c = (cor || "").toLowerCase();
  for (const lista of cores) {
    const i = (lista || []).findIndex((x) => (x || "").toLowerCase() === c);
    if (i >= 0 && i < lista.length - 1) return lista[i + 1];
  }
  return "#ffffff";
}

export type FaixaResolvida = { cor: string; cor2?: string; padrao?: Padrao; estilo: Estilo; preta: boolean; dan: boolean; proxima: string; nome?: string };

// Junta o que se sabe da faixa (cor, nome, modalidade) com o cadastro das modalidades
export function resolverFaixa(ctx: EstiloFaixa, p: { cor?: string | null; faixa?: string | null; modalidade?: string | null; estilo?: Estilo }): FaixaResolvida {
  const mods = ctx.mods || [];
  const low = (s?: string | null) => (s || "").trim().toLowerCase();
  const cor = low(p.cor);
  let m: ModFaixa | undefined = p.modalidade ? mods.find((x) => low(x.nome) === low(p.modalidade)) : undefined;
  let i = -1;
  const achar = (x: ModFaixa) => {
    if (p.faixa) { const k = x.graduacoes.findIndex((g) => low(g) === low(p.faixa)); if (k >= 0) return k; }
    return cor ? x.cores.findIndex((c) => low(c) === cor) : -1;
  };
  if (m) i = achar(m);
  if (!m || i < 0) {
    for (const x of mods) { const k = achar(x); if (k >= 0) { m = x; i = k; break; } }
  }
  const info = (m && i >= 0 ? m.info?.[i] : undefined) || {};
  const corFinal = p.cor || (m && i >= 0 ? m.cores[i] : "") || "var(--cor)";
  const estilo = p.estilo || (m ? estiloDaModalidade({ nome: m.nome, estilo_grau: m.estilo_grau }, ctx.estilo) : ctx.estilo);
  const nome = m && i >= 0 ? m.graduacoes[i] : p.faixa || undefined;
  const preta = low(corFinal) === "#111111" || /^pret/.test(low(nome));
  const proxima = (m && i >= 0 && m.cores[i + 1]) || corProxima(corFinal, ctx.cores);
  return { cor: corFinal, cor2: info.cor2, padrao: info.cor2 ? info.padrao : undefined, estilo, preta, dan: !!info.dan || preta, proxima, nome };
}

// Fundo (CSS) da faixa com a segunda cor: listra no meio, pontas, blocos (coral) ou metade
export function fundoFaixa(c1: string, c2: string | undefined, padrao: Padrao | undefined, bloco = 10) {
  if (!c2 || !padrao) return c1;
  if (padrao === "meio") return `linear-gradient(180deg, ${c1} 0 34%, ${c2} 34% 66%, ${c1} 66% 100%)`;
  if (padrao === "metade") return `linear-gradient(180deg, ${c1} 0 50%, ${c2} 50% 100%)`;
  if (padrao === "ponta") return `linear-gradient(90deg, ${c2} 0 7%, ${c1} 7% 93%, ${c2} 93% 100%)`;
  return `repeating-linear-gradient(90deg, ${c1} 0 ${bloco}px, ${c2} ${bloco}px ${bloco * 2}px)`;
}
