// Menu lateral (e barra de baixo no celular) de cada academia.
// O admin escolhe a ordem e o que aparece em Personalizar academia → Menu.
// Guardado em academias.menu = { equipe: { ordem, ocultos }, aluno: { ordem, ocultos } }.
// O que fica escondido continua abrindo pela busca (🔎) e pelos atalhos das telas.
import { liberado } from "@/lib/planos";

export type ItemMenu = { id: string; href: string; rotulo: string; icone: string; m?: string; g?: string; fixo?: boolean };
export type ConfigMenu = { ordem?: string[]; ocultos?: string[] };
export const GRUPOS = ["Tatame", "Alunos", "Dinheiro", "Competição", "Academia"];

// Pouco usados: começam escondidos (dá para mostrar no editor do menu)
export const OCULTOS_PADRAO: Record<"equipe" | "aluno", string[]> = {
  equipe: ["qrcodes", "lista-presenca", "telao", "totem", "cronometro", "recordes", "exame-lote", "retrospectiva", "perfil"],
  aluno: ["perfil"],
};

export function itensBase(ctx: any, base: string): ItemMenu[] {
  const repasses = ctx.academia?.mensalidade_por_professor;
  return ctx.equipe
    ? [
        { id: "inicio", href: base, rotulo: "Início", icone: "🏠", fixo: true },
        { id: "chamada", href: `${base}/chamada`, rotulo: "Chamada", icone: "✅", g: "Tatame" },
        { id: "calendario", href: `${base}/calendario`, rotulo: "Calendário", icone: "📅", g: "Tatame" },
        { id: "planos", href: `${base}/planos`, rotulo: "Planos de aula", icone: "📝", g: "Tatame" },
        { id: "tecnicas", href: `${base}/tecnicas`, rotulo: "Técnicas e exames", icone: "🥋", g: "Tatame" },
        { id: "estudar", href: `${base}/estudar`, rotulo: "Estudar", icone: "🧠", g: "Tatame" },
        { id: "programa", href: `${base}/programa`, rotulo: "Programa por faixa", icone: "🎯", g: "Tatame" },
        { id: "particulares", href: `${base}/particulares`, rotulo: "Aulas particulares", icone: "🗓️", g: "Tatame" },
        { id: "exame-lote", href: `${base}/exame-lote`, rotulo: "Exame de faixa em lote", icone: "🎓", g: "Tatame" },
        { id: "lista-presenca", href: `${base}/lista-presenca`, rotulo: "Lista de presença", icone: "🧾", g: "Tatame" },
        { id: "qrcodes", href: `${base}/qrcodes`, rotulo: "QR Codes", icone: "📱", g: "Tatame" },
        { id: "cronometro", href: `${base}/cronometro`, rotulo: "Cronômetro", icone: "⏱️", g: "Tatame" },
        { id: "telao", href: `${base}/telao`, rotulo: "Telão (modo TV)", icone: "📺", g: "Tatame" },
        { id: "alunos", href: `${base}/alunos`, rotulo: "Alunos", icone: "👥", g: "Alunos" },
        { id: "experimentais", href: `${base}/experimentais`, rotulo: "Aulas experimentais", icone: "🙋", m: "aula_experimental", g: "Alunos" },
        { id: "pendencias", href: `${base}/pendencias`, rotulo: "Pendências", icone: "📌", g: "Alunos" },
        { id: "avisos", href: `${base}/avisos`, rotulo: "Avisos", icone: "📣", g: "Alunos" },
        { id: "notificacoes", href: `${base}/notificacoes`, rotulo: "Notificações", icone: "🔔", g: "Alunos" },
        { id: "lembretes", href: `${base}/lembretes`, rotulo: "Lembretes automáticos", icone: "⏰", g: "Alunos" },
        { id: "aniversarios", href: `${base}/aniversarios`, rotulo: "Aniversariantes", icone: "🎂", g: "Alunos" },
        { id: "retrospectiva", href: `${base}/retrospectiva`, rotulo: "Retrospectiva do ano", icone: "🎉", g: "Alunos" },
        { id: "mensalidades", href: `${base}/mensalidades`, rotulo: "Mensalidades", icone: "💳", m: "mensalidades", g: "Dinheiro" },
        ...(repasses ? [{ id: "repasses", href: `${base}/mensalidades?aba=repasses`, rotulo: "Repasses", icone: "💸", m: "mensalidades", g: "Dinheiro" }] : []),
        { id: "relatorio", href: `${base}/relatorio`, rotulo: "Relatório do mês", icone: "📊", g: "Dinheiro" },
        { id: "painel", href: `${base}/painel`, rotulo: "Painel do dono", icone: "📈", g: "Dinheiro" },
        { id: "campeonatos", href: `${base}/campeonatos`, rotulo: "Campeonatos", icone: "🥇", m: "campeonatos", g: "Competição" },
        { id: "ranking", href: `${base}/ranking`, rotulo: "Ranking", icone: "📊", m: "ranking", g: "Competição" },
        { id: "recordes", href: `${base}/recordes`, rotulo: "Recordes", icone: "🏆", g: "Competição" },
        { id: "feed", href: `${base}/feed`, rotulo: "Feed", icone: "📸", m: "feed", g: "Academia" },
        { id: "gestao", href: `${base}/gestao`, rotulo: "Turmas e equipe", icone: "🗂️", g: "Academia" },
        { id: "cadastros", href: `${base}/cadastros`, rotulo: "Cadastro geral", icone: "🗃️", g: "Academia" },
        { id: "loja", href: `${base}/loja`, rotulo: "Lojinha", icone: "🛍️", m: "loja", g: "Academia" },
        { id: "perfil", href: `${base}/perfil`, rotulo: "Minha conta", icone: "👤", g: "Academia" },
        { id: "config", href: `${base}/config`, rotulo: "Personalizar academia", icone: "🎨", g: "Academia", fixo: true },
        { id: "master", href: `${base}/master`, rotulo: "Master da academia", icone: "👑", g: "Academia" },
        { id: "novidades", href: "/novidades", rotulo: "Novidades do app", icone: "🆕", g: "Academia" },
        { id: "guia", href: `${base}/guia`, rotulo: "Como fazer", icone: "❓", g: "Academia" },
      ]
    : [
        { id: "inicio", href: base, rotulo: "Início", icone: "🏠", fixo: true },
        { id: "turmas", href: `${base}/turmas`, rotulo: "Turmas", icone: "👥" },
        { id: "carteirinha", href: `${base}/carteirinha`, rotulo: "Carteirinha", icone: "💳", m: "carteirinha" },
        { id: "retrospectiva", href: `${base}/retrospectiva`, rotulo: "Meu ano no tatame", icone: "🎉" },
        { id: "meu", href: `${base}/meu`, rotulo: ctx.meusAlunos?.length > 1 || !ctx.meusAlunos?.[0]?.eu ? "Meus atletas" : "Meu perfil", icone: "🥋" },
        { id: "feed", href: `${base}/feed`, rotulo: "Feed", icone: "📸", m: "feed" },
        { id: "ranking", href: `${base}/ranking`, rotulo: "Ranking", icone: "🏆", m: "ranking" },
        { id: "calendario", href: `${base}/calendario`, rotulo: "Calendário", icone: "📅" },
        { id: "tecnicas", href: `${base}/tecnicas`, rotulo: "Matéria da faixa", icone: "📚" },
        { id: "programa", href: `${base}/programa`, rotulo: "Meu programa", icone: "🎯" },
        { id: "estudar", href: `${base}/estudar`, rotulo: "Estudar", icone: "🧠" },
        { id: "particulares", href: `${base}/particulares`, rotulo: "Aula particular", icone: "🗓️" },
        { id: "mensalidades", href: `${base}/mensalidades`, rotulo: "Mensalidades", icone: "💳", m: "mensalidades" },
        { id: "pendencias", href: `${base}/pendencias`, rotulo: "Pendências", icone: "📌" },
        { id: "notificacoes", href: `${base}/notificacoes`, rotulo: "Notificações", icone: "🔔" },
        { id: "loja", href: `${base}/loja`, rotulo: "Lojinha", icone: "🛍️", m: "loja" },
        { id: "perfil", href: `${base}/perfil`, rotulo: "Minha conta", icone: "👤" },
        { id: "guia", href: `${base}/guia`, rotulo: "Como fazer", icone: "❓" },
      ];
}

// O que esta pessoa pode ver, pelo plano, pelas funções ligadas e pelo papel
export function permitidos(ctx: any, base: string): ItemMenu[] {
  const a = ctx.academia;
  const mod = (n: string) => a.modulos?.[n] !== false && liberado(a, n);
  return itensBase(ctx, base)
    .filter((i) => !i.m || mod(i.m) || (i.m === "feed" && a.modulos?.galeria === true))
    .filter((i) => !["tecnicas", "estudar"].includes(i.id) || a.modulos?.tecnicas === true)
    .filter((i) => i.id !== "programa" || (a.modulos?.tecnicas === true && a.modulos?.programa !== false))
    .filter((i) => i.id !== "lembretes" || ctx.admin)
    .filter((i) => i.id !== "master" || ctx.master)
    .filter((i) => i.id !== "feed" || liberado(a, "feed") || liberado(a, "galeria"))
    .filter((i) => i.id !== "relatorio" || (ctx.admin && liberado(a, "relatorio")))
    .filter((i) => i.id !== "config" || ctx.admin)
    .filter((i) => i.id !== "painel" || ctx.admin)
    .filter((i) => !(ctx.equipe && !ctx.admin && ["mensalidades", "repasses"].includes(i.id) && !a.professor_ve_mensalidades && !a.mensalidade_por_professor))
    .map((i) => (ctx.equipe && !ctx.admin && i.id === "gestao" ? { ...i, rotulo: "Minhas turmas" } : i))
    .map((i) => (i.id === "feed" && a.modulos?.feed === false ? { ...i, rotulo: "Galeria", icone: "📁" } : i));
}

// Ordem padrão: o que mais se usa primeiro (os 3 primeiros vão para a barra de baixo do celular)
export const ORDEM_PADRAO: Record<"equipe" | "aluno", string[]> = {
  equipe: ["chamada", "alunos", "mensalidades", "calendario"],
  aluno: ["turmas", "meu", "carteirinha"],
};

export function configDoMenu(academia: any, quem: "equipe" | "aluno"): Required<ConfigMenu> {
  const c = academia?.menu?.[quem] || {};
  return { ordem: Array.isArray(c.ordem) && c.ordem.length ? c.ordem : ORDEM_PADRAO[quem], ocultos: Array.isArray(c.ocultos) ? c.ocultos : OCULTOS_PADRAO[quem] };
}

// Aplica a ordem e o que aparece. Início fica sempre em primeiro.
export function ordenar(itens: ItemMenu[], cfg: Required<ConfigMenu>): ItemMenu[] {
  const pos = (id: string) => { const i = cfg.ordem.indexOf(id); return i < 0 ? 1000 : i; };
  const original = new Map(itens.map((x, i) => [x.id, i]));
  return [...itens].sort((a, b) => (a.id === "inicio" ? -1 : b.id === "inicio" ? 1 : pos(a.id) - pos(b.id) || original.get(a.id)! - original.get(b.id)!));
}
export function montarMenu(ctx: any, base: string) {
  const quem = ctx.equipe ? "equipe" : "aluno";
  const cfg = configDoMenu(ctx.academia, quem);
  const todos = ordenar(permitidos(ctx, base), cfg);
  const visiveis = todos.filter((i) => i.fixo || !cfg.ocultos.includes(i.id));
  return { visiveis, todos };
}

export function emGrupos<T extends { g?: string }>(l: T[]) {
  const soltos = l.filter((i) => !i.g || !GRUPOS.includes(i.g));
  return [{ nome: "", itens: soltos }, ...GRUPOS.map((nome) => ({ nome, itens: l.filter((i) => i.g === nome) }))].filter((x) => x.itens.length);
}
