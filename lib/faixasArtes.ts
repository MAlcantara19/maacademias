// Faixas prontas de cada arte + as cores padrão.
// Cada modalidade guarda: graduacoes (nomes, em ordem), cores_graduacoes (cor principal)
// e faixas_info (o resto, na mesma ordem): 2ª cor, desenho, dan e se é opcional.

export type Padrao = "meio" | "ponta" | "blocos" | "metade";
export type InfoFaixa = {
  cor2?: string;            // segunda cor (listra, ponta, blocos da coral...)
  padrao?: Padrao;          // como a segunda cor aparece
  dan?: [number, number];   // esta faixa conta dan (ex.: preta 1º ao 5º)
  palavra?: "dan" | "grau"; // jiu-jitsu fala "7º grau" na coral
  graus?: number;           // graus desta faixa (se for diferente do resto)
  opcional?: boolean;       // ex.: cinza do judô (algumas academias usam)
};
export type FaixaModelo = { nome: string; cor: string } & InfoFaixa;
// Como os graus aparecem: barra = ponteira preta (jiu-jitsu); branco = listras na ponta (judô);
// colorido = listras na cor da próxima faixa; prajied = braçadeira (muay thai); nenhum = sem graus
export type EstiloGrau = "barra" | "branco" | "colorido" | "prajied" | "nenhum";

export const COR = {
  branca: "#f5f5f5", cinza: "#9ca3af", azul: "#1d4ed8", azulClaro: "#38bdf8", azulEscuro: "#1e3a8a",
  amarela: "#facc15", laranja: "#f97316", verde: "#16a34a", verdeEscuro: "#166534", roxa: "#7c3aed",
  marrom: "#78350f", preta: "#111111", vermelha: "#dc2626", vermelhoEscuro: "#991b1b", coral: "#e02424",
};

// Paleta para escolher sem precisar acertar o tom (dá para usar outra cor no seletor)
export const PALETA: { nome: string; cor: string }[] = [
  { nome: "Branca", cor: COR.branca }, { nome: "Cinza", cor: COR.cinza }, { nome: "Amarela", cor: COR.amarela },
  { nome: "Laranja", cor: COR.laranja }, { nome: "Verde", cor: COR.verde }, { nome: "Verde-escura", cor: COR.verdeEscuro },
  { nome: "Azul", cor: COR.azul }, { nome: "Azul-clara", cor: COR.azulClaro }, { nome: "Azul-escura", cor: COR.azulEscuro },
  { nome: "Roxa", cor: COR.roxa }, { nome: "Marrom", cor: COR.marrom }, { nome: "Preta", cor: COR.preta },
  { nome: "Vermelha", cor: COR.vermelha }, { nome: "Vermelha-escura", cor: COR.vermelhoEscuro }, { nome: "Coral", cor: COR.coral },
];

// Digitou o nome da faixa → já vem a cor certa
export const CORES_PADRAO: Record<string, string> = {
  branca: COR.branca, branco: COR.branca, cinza: COR.cinza, amarela: COR.amarela, amarelo: COR.amarela, laranja: COR.laranja,
  verde: COR.verde, azul: COR.azul, "azul-clara": COR.azulClaro, "azul claro": COR.azulClaro, "azul-claro": COR.azulClaro,
  "azul-escura": COR.azulEscuro, "azul escuro": COR.azulEscuro, "azul-escuro": COR.azulEscuro,
  roxa: COR.roxa, roxo: COR.roxa, marrom: COR.marrom, preta: COR.preta, preto: COR.preta,
  vermelha: COR.vermelha, vermelho: COR.vermelha, coral: COR.coral,
};
export function corPeloNome(nome: string): string | undefined {
  const n = nome.trim().toLowerCase();
  if (CORES_PADRAO[n]) return CORES_PADRAO[n];
  const primeira = n.split(/\s|,/)[0];
  return CORES_PADRAO[primeira];
}

const F = (nome: string, cor: string, x: InfoFaixa = {}): FaixaModelo => ({ nome, cor, ...x });
const C = COR;

export type ModeloFaixas = { id: string; nome: string; arte: string; icone: string; estilo: EstiloGrau; graus: number; nota: string; faixas: FaixaModelo[] };

const KIDS_BJJ: FaixaModelo[] = [
  F("Cinza e branca", C.cinza, { cor2: C.branca, padrao: "meio" }), F("Cinza", C.cinza), F("Cinza e preta", C.cinza, { cor2: C.preta, padrao: "meio" }),
  F("Amarela e branca", C.amarela, { cor2: C.branca, padrao: "meio" }), F("Amarela", C.amarela), F("Amarela e preta", C.amarela, { cor2: C.preta, padrao: "meio" }),
  F("Laranja e branca", C.laranja, { cor2: C.branca, padrao: "meio" }), F("Laranja", C.laranja), F("Laranja e preta", C.laranja, { cor2: C.preta, padrao: "meio" }),
  F("Verde e branca", C.verde, { cor2: C.branca, padrao: "meio" }), F("Verde", C.verde), F("Verde e preta", C.verde, { cor2: C.preta, padrao: "meio" }),
];
const ADULTO_BJJ: FaixaModelo[] = [
  F("Azul", C.azul), F("Roxa", C.roxa), F("Marrom", C.marrom),
  F("Preta", C.preta, { graus: 6, palavra: "grau" }),
  F("Coral vermelha e preta", C.coral, { cor2: C.preta, padrao: "blocos", dan: [7, 7], palavra: "grau" }),
  F("Coral vermelha e branca", C.coral, { cor2: C.branca, padrao: "blocos", dan: [8, 8], palavra: "grau" }),
  F("Vermelha", C.vermelha, { dan: [9, 10], palavra: "grau" }),
];

export const MODELOS_FAIXAS: ModeloFaixas[] = [
  {
    id: "judo", nome: "Judô (CBJ)", arte: "Judô", icone: "🥋", estilo: "branco", graus: 4,
    nota: "Graus em listras na ponta da faixa, sem ponteira preta. Preta do 1º ao 5º dan, coral do 6º ao 8º e vermelha no 9º e 10º. A cinza é opcional.",
    faixas: [
      F("Branca", C.branca), F("Cinza", C.cinza, { opcional: true }), F("Azul", C.azul), F("Amarela", C.amarela), F("Laranja", C.laranja),
      F("Verde", C.verde), F("Roxa", C.roxa), F("Marrom", C.marrom),
      F("Preta", C.preta, { dan: [1, 5] }),
      F("Coral", C.coral, { cor2: C.branca, padrao: "blocos", dan: [6, 8] }),
      F("Vermelha", C.vermelha, { dan: [9, 10] }),
    ],
  },
  {
    id: "bjj", nome: "Jiu-jitsu adulto (IBJJF)", arte: "Jiu-jitsu", icone: "🥋", estilo: "barra", graus: 4,
    nota: "Ponteira preta com até 4 graus brancos. A preta tem ponteira vermelha e vai até o 6º grau. Coral no 7º e 8º, vermelha no 9º e 10º.",
    faixas: [F("Branca", C.branca), ...ADULTO_BJJ],
  },
  {
    id: "bjj_kids", nome: "Jiu-jitsu infantil (até 15 anos)", arte: "Jiu-jitsu", icone: "🧒", estilo: "barra", graus: 4,
    nota: "Faixas infantis da IBJJF: cinza, amarela, laranja e verde, cada uma com a versão de listra branca e de listra preta.",
    faixas: [F("Branca", C.branca), ...KIDS_BJJ],
  },
  {
    id: "bjj_todas", nome: "Jiu-jitsu infantil + adulto", arte: "Jiu-jitsu", icone: "🥋", estilo: "barra", graus: 4,
    nota: "Todas as faixas numa modalidade só: as infantis (opcionais) e depois as de adulto.",
    faixas: [F("Branca", C.branca), ...KIDS_BJJ.map((f) => ({ ...f, opcional: true })), ...ADULTO_BJJ],
  },
  {
    id: "taekwondo", nome: "Taekwondo (gubs)", arte: "Taekwondo", icone: "🦶", estilo: "nenhum", graus: 0,
    nota: "Do 10º gub (branca) ao 1º gub (vermelha ponta preta), depois a preta com dan. A faixa Poom (meio vermelha, meio preta) é a preta de quem tem menos de 15 anos.",
    faixas: [
      F("Branca", C.branca), F("Branca ponta amarela", C.branca, { cor2: C.amarela, padrao: "ponta" }),
      F("Amarela", C.amarela), F("Amarela ponta verde", C.amarela, { cor2: C.verde, padrao: "ponta" }),
      F("Verde", C.verde), F("Verde ponta azul", C.verde, { cor2: C.azul, padrao: "ponta" }),
      F("Azul", C.azul), F("Azul ponta vermelha", C.azul, { cor2: C.vermelha, padrao: "ponta" }),
      F("Vermelha", C.vermelha), F("Vermelha ponta preta", C.vermelha, { cor2: C.preta, padrao: "ponta" }),
      F("Poom", C.vermelha, { cor2: C.preta, padrao: "metade", dan: [1, 4], opcional: true }),
      F("Preta", C.preta, { dan: [1, 9] }),
    ],
  },
  {
    id: "karate", nome: "Karatê", arte: "Karatê", icone: "🥋", estilo: "nenhum", graus: 0,
    nota: "Sequência mais usada no Brasil (kyu): branca, amarela, vermelha, laranja, verde, roxa, marrom e preta com dan. Alguns estilos usam cinza no começo.",
    faixas: [
      F("Branca", C.branca), F("Cinza", C.cinza, { opcional: true }), F("Amarela", C.amarela), F("Vermelha", C.vermelha),
      F("Laranja", C.laranja), F("Verde", C.verde), F("Roxa", C.roxa), F("Marrom", C.marrom), F("Preta", C.preta, { dan: [1, 10] }),
    ],
  },
  {
    id: "muaythai", nome: "Muay Thai (prajied)", arte: "Muay Thai", icone: "🥊", estilo: "prajied", graus: 0,
    nota: "No Muay Thai a graduação é o prajied, uma braçadeira no braço (não é faixa). Do branco ao azul-escuro (instrutor), depois preto (professor), preto e branco (mestre) e preto e vermelho (grão-mestre). As cores mudam um pouco entre as federações: ajuste se precisar.",
    faixas: [
      F("Branco", C.branca), F("Branco ponta vermelha", C.branca, { cor2: C.vermelha, padrao: "ponta" }),
      F("Vermelho", C.vermelha), F("Vermelho ponta azul-clara", C.vermelha, { cor2: C.azulClaro, padrao: "ponta" }),
      F("Azul-claro", C.azulClaro), F("Azul-claro ponta azul-escura", C.azulClaro, { cor2: C.azulEscuro, padrao: "ponta" }),
      F("Azul-escuro", C.azulEscuro), F("Azul-escuro ponta preta", C.azulEscuro, { cor2: C.preta, padrao: "ponta" }),
      F("Preto", C.preta), F("Preto e branco", C.preta, { cor2: C.branca, padrao: "blocos" }),
      F("Preto e vermelho", C.preta, { cor2: C.vermelha, padrao: "blocos" }),
    ],
  },
  {
    id: "simples", nome: "Outra arte (faixas simples)", arte: "", icone: "🥋", estilo: "barra", graus: 4,
    nota: "Branca, azul, roxa, marrom e preta. Mude à vontade.",
    faixas: [F("Branca", C.branca), F("Azul", C.azul), F("Roxa", C.roxa), F("Marrom", C.marrom), F("Preta", C.preta, { dan: [1, 10] })],
  },
];

// Pelo nome da modalidade, qual modelo combina
export function modeloDaArte(nome?: string | null): ModeloFaixas | undefined {
  const n = (nome || "").toLowerCase();
  const id = /jud/.test(n) ? "judo" : /jiu|bjj/.test(n) ? (/kid|infan|crian/.test(n) ? "bjj_kids" : "bjj") : /taekw|tkd/.test(n) ? "taekwondo"
    : /karat/.test(n) ? "karate" : /muay|thai/.test(n) ? "muaythai" : "";
  return MODELOS_FAIXAS.find((m) => m.id === id);
}

// Estilo dos graus de uma modalidade: o escolhido nela, senão pela arte, senão o da academia
export function estiloDaModalidade(mod: { nome?: string | null; estilo_grau?: string | null } | null | undefined, daAcademia?: string | null): EstiloGrau {
  const e = mod?.estilo_grau as EstiloGrau | null | undefined;
  if (e) return e;
  const n = (mod?.nome || "").toLowerCase();
  if (/jiu|bjj/.test(n)) return "barra";
  if (/jud/.test(n)) return daAcademia === "colorido" ? "colorido" : "branco";
  if (/muay|thai/.test(n)) return "prajied";
  // taekwondo, karatê e outras de faixa: graus (se houver) em listras na ponta, nunca a ponteira do jiu-jitsu
  if (/taekw|tkd|karat|kung|hapki|aikid|kickbox|krav/.test(n)) return daAcademia === "colorido" ? "colorido" : "branco";
  return ((daAcademia as EstiloGrau) || "barra");
}

// Dan (ou graus) que cada faixa usa. Sem informação: a última faixa conta dan do 1º ao 10º (como era antes).
export function grausDaFaixa(faixas: string[], info: InfoFaixa[] | null | undefined, faixa: string, grausMax = 4):
  { tipo: "dan"; de: number; ate: number; palavra: "dan" | "grau" } | { tipo: "graus"; max: number } {
  const i = faixas.indexOf(faixa);
  const x = (info || [])[i] || {};
  if (x.dan) return { tipo: "dan", de: x.dan[0], ate: x.dan[1], palavra: x.palavra || "dan" };
  if (typeof x.graus === "number") return { tipo: "graus", max: x.graus };
  if (!(info || []).some((y) => y && (y.dan || y.graus != null)) && i === faixas.length - 1 && i >= 0) return { tipo: "dan", de: 1, ate: 10, palavra: "dan" };
  return { tipo: "graus", max: grausMax };
}

// Texto pronto: "Faixa preta 3º dan", "Faixa roxa 2 graus", "Faixa coral vermelha e preta 7º grau"
export function textoGraduacao(faixa: string, grau: number, g: ReturnType<typeof grausDaFaixa>) {
  if (!faixa) return "";
  if (g.tipo === "dan") return `Faixa ${faixa.toLowerCase()} ${Math.max(g.de, grau || g.de)}º ${g.palavra}`;
  return `Faixa ${faixa.toLowerCase()}${grau ? ` ${grau} grau${grau > 1 ? "s" : ""}` : ""}`;
}

// Limpa a info para guardar (só o que importa)
export function infoParaSalvar(f: FaixaModelo): InfoFaixa {
  const x: InfoFaixa = {};
  if (f.cor2 && f.padrao) { x.cor2 = f.cor2; x.padrao = f.padrao; }
  if (f.dan && f.dan[0] >= 0 && f.dan[1] >= f.dan[0]) x.dan = [Number(f.dan[0]), Number(f.dan[1])];
  if (f.palavra === "grau") x.palavra = "grau";
  if (typeof f.graus === "number" && !Number.isNaN(f.graus)) x.graus = f.graus;
  if (f.opcional) x.opcional = true;
  return x;
}
