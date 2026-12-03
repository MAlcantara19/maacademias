// Planos comerciais do MA Academias. Preços e o que cada um libera ficam AQUI.
// São 2 planos: Básico e Completo. Por cima do plano, o master liga/desliga
// recursos de cada academia (as "chavinhas", coluna academias.recursos).

export type PlanoId = "base" | "completo" | "fundador" | "social" | "exclusivo";

// Nível de cada plano: libera tudo dos níveis abaixo.
// Os nomes antigos continuam valendo: Intermediário/Profissional viraram Completo.
const NIVEL: Record<string, number> = {
  base: 1, essencial: 1, social: 1,
  intermediario: 2, profissional: 2, completo: 2, fundador: 2,
  exclusivo: 9,
};
const SO_CHAVINHA = 99; // não vem em plano nenhum: só o master liga na academia

// Plano mínimo de cada função
export const MINIMO: Record<string, number> = {
  // Básico (1): o dia a dia do tatame
  sobre: 1, calendario: 1, avisos: 1, carteirinha: 1, aula_experimental: 1, cadastro_online: 1, feedback: 1,
  feed: 1, galeria: 1, notificacoes: 1, pre_checkin: 1, pendencias: 1, ausencias: 1, materiais: 1, chamada_voz: 1, uniformes: 1,
  // Completo (2): dinheiro, evolução e competição
  chamada_qr: 2, mensalidades: 2, recibo: 2, despesas: 2, peso: 2, aviso_falta: 2,
  ranking: 2, relatorio: 2, campeonatos: 2, historico_graduacao: 2, backup: 2, contrato: 2, propaganda: 2,
  certificado: 2, carteirinha_modelos: 2, qr_pix: 2,
  totem: 2, feed_video: 2, carteirinha_completa: 2, campeonatos_completo: 2, titulos: 2, indicacoes: 2, pix_automatico: 2,
  // Só pela chavinha (precisa de autorização de imagem de cada aluno/responsável)
  chamada_facial: SO_CHAVINHA,
  // Novidades em teste: o master liga por academia (quem não quer, nem vê)
  fila_graduacao: SO_CHAVINHA, passaporte: SO_CHAVINHA,
  // Lojinha (protótipo): link para a loja da equipe, itens novos e usados
  loja: SO_CHAVINHA,
};

// Nome de cada recurso, para as chavinhas do master
export const RECURSOS: { id: string; nome: string }[] = [
  { id: "chamada_voz", nome: "Chamada por voz" },
  { id: "chamada_qr", nome: "Check-in por QR Code" },
  { id: "totem", nome: "Modo totem (tablet na recepção)" },
  { id: "chamada_facial", nome: "Chamada por foto (facial)" },
  { id: "mensalidades", nome: "Mensalidades com Pix" },
  { id: "recibo", nome: "Recibo" },
  { id: "despesas", nome: "Despesas" },
  { id: "qr_pix", nome: "Plaquinha do Pix" },
  { id: "contrato", nome: "Contrato" },
  { id: "ranking", nome: "Ranking de presença" },
  { id: "titulos", nome: "Títulos e temporadas" },
  { id: "relatorio", nome: "Relatório do mês" },
  { id: "backup", nome: "Backup em planilha" },
  { id: "campeonatos", nome: "Campeonatos" },
  { id: "campeonatos_completo", nome: "Campeonatos: pesagem e ficha em PDF" },
  { id: "historico_graduacao", nome: "Histórico de faixas" },
  { id: "certificado", nome: "Certificado de graduação" },
  { id: "peso", nome: "Peso, altura e categoria de peso" },
  { id: "uniformes", nome: "Judogi e faixa (tamanhos e pedidos)" },
  { id: "aviso_falta", nome: "Aviso de falta" },
  { id: "carteirinha_modelos", nome: "Carteirinha: modelos e cores" },
  { id: "carteirinha_completa", nome: "Carteirinha: foto de fundo e verso" },
  { id: "feed_video", nome: "Vídeos no feed" },
  { id: "indicacoes", nome: "Indique um amigo" },
  { id: "propaganda", nome: "Propagandas" },
  { id: "fila_graduacao", nome: "🧪 Fila de graduação (quanto falta para a próxima faixa)" },
  { id: "passaporte", nome: "🧪 Passaporte do atleta (histórico para levar a outro professor)" },
  { id: "loja", nome: "🛍️ Lojinha (protótipo: novos e usados, link da loja)" },
];

type Alvo = string | null | undefined | { plano?: string | null; recursos?: Record<string, boolean> | null };

// O que o plano libera, sem as chavinhas
export function doPlano(plano: string | undefined | null, funcao: string) {
  const n = NIVEL[plano || "base"] ?? 1;
  return n >= (MINIMO[funcao] ?? 1);
}

// Passe a academia inteira (ctx.academia) para respeitar as chavinhas do master.
// Com só o nome do plano, vale o que o plano libera.
export function liberado(alvo: Alvo, funcao: string) {
  if (alvo && typeof alvo === "object") {
    const r = alvo.recursos?.[funcao];
    if (typeof r === "boolean") return r;
    return doPlano(alvo.plano, funcao);
  }
  return doPlano(typeof alvo === "string" ? alvo : null, funcao);
}

export function planoMinimoNome(funcao: string) {
  const m = MINIMO[funcao] ?? 1;
  return m === 1 ? "Básico" : m === 2 ? "Completo" : "liberado pelo suporte";
}

export const PLANOS = [
  {
    id: "base", nome: "Básico", preco: 19.99, slugDemo: "piloto-base", destaque: false,
    frase: "Para largar o caderno e organizar o tatame.",
    itens: ["Alunos, turmas, horários e calendário", "Chamada por toque, chamada rápida e por voz", "Ficha do aluno: tempo de academia e faixa atual",
      "Carteirinha digital", "Pendências e ausências", "Feed de fotos do treino", "Pré-check-in (“vou na aula”)",
      "Avisos e notificações no celular", "Página da academia com WhatsApp", "Judogi e faixa: tamanhos e tabela para pedidos"],
  },
  {
    id: "completo", nome: "Completo", preco: 69.99, slugDemo: "piloto-completo", destaque: true,
    frase: "Para cuidar do dinheiro, da evolução e das competições.",
    itens: ["Tudo do Básico", "Mensalidades com Pix (multa e juros automáticos)", "Comprovante pelo app, recibo e despesas",
      "Check-in por QR Code e modo totem", "Ranking, títulos e relatório do mês", "Campeonatos: inscritos, pesagem, lembretes e ficha em PDF",
      "Histórico de faixas e certificado", "Peso, altura e categoria de peso (judô 2026)", "Aviso de falta", "Contrato, backup e indique um amigo", "Vídeos curtos no feed (até 30 s)"],
  },
] as const;

export const EXTRAS = [
  { nome: "Fundadores (6 primeiras academias)", preco: "Grátis até fev/2027", obs: "Depois, R$ 29/mês com o Completo por 12 meses" },
  { nome: "Recursos extras", preco: "Sob consulta", obs: "Ex.: técnicas e fichas da sua pasta do Drive, ligadas só para a sua academia" },
  { nome: "Domínio próprio (suaacademia.com.br)", preco: "R$ 100 uma vez", obs: "+ o domínio no registro.br (cerca de R$ 40/ano), em nome da academia" },
  { nome: "Implantação", preco: "R$ 150 uma vez", obs: "A gente cadastra turmas, horários e alunos para você" },
  { nome: "Totem de check-in", preco: "Comodato R$ 20/mês", obs: "Aparelho configurado e travado no app, ou compre o seu" },
  { nome: "Projeto social", preco: "Grátis", obs: "Plano Básico sem custo" },
];

// Rótulos de todos os valores que existem no banco (os antigos aparecem como Completo)
export const ROTULO_PLANO: Record<string, string> = {
  base: "Básico", completo: "Completo", fundador: "Fundador", social: "Projeto social", exclusivo: "Exclusivo",
};
export const rotuloPlano = (p?: string | null) => ROTULO_PLANO[p || "base"] || (NIVEL[p || ""] === 2 ? "Completo" : "Básico");
export const PRECO_PLANO: Record<string, number> = { base: 19.99, completo: 69.99, fundador: 29, social: 0, exclusivo: 0 };
// 19.99 → "19,99"
export const precoBR = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

// Planos que o master escolhe ao criar/mudar uma academia. Fundador e Exclusivo saíram
// (tinham os mesmos recursos do Completo); o que é "a mais" fica nas chavinhas.
export const PLANOS_ESCOLHA = ["base", "completo", "social"] as const;

// Em que grupo cada chavinha aparece: Básico, Completo ou Extra (só o master liga)
export function grupoRecurso(id: string): "base" | "completo" | "extra" {
  const m = MINIMO[id] ?? 1;
  return m >= SO_CHAVINHA ? "extra" : m >= 2 ? "completo" : "base";
}
export const GRUPOS_RECURSO = [
  { id: "base", nome: "Básico" },
  { id: "completo", nome: "Completo" },
  { id: "extra", nome: "Extras (só você liga)" },
] as const;
// Extras que não são chavinha de recurso
export const EXTRAS_MASTER = [
  "Conteúdo do Dojô: técnicas com fichas, palavras, roleta e quiz (Recursos → Conteúdo de judô)",
  "Domínio próprio (Dados → Domínio)",
];
