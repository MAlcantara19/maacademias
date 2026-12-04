// "Como fazer": passo a passo ilustrado de cada tarefa do app, com telas de exemplo
// (desenhadas, não são dados reais). Abre pelo menu ou pelo fim do tour do início.

export type TelaGuia =
  | { t: "botao"; tela: string; rotulo: string; linhas?: string[] }
  | { t: "lista"; tela: string; itens: [string, string, string?][]; destaque?: number; botao?: string }
  | { t: "campos"; tela: string; campos: [string, string][]; botao: string }
  | { t: "pix"; valor: string }
  | { t: "comprovante"; nome: string; valor: string; data: string }
  | { t: "aviso"; titulo: string; texto: string }
  | { t: "recibo"; nome: string; valor: string };

export type Passo = { titulo: string; texto: string; tela: TelaGuia };
export type Guia = {
  id: string; titulo: string; icone: string; cor: string; resumo: string;
  para: "admin" | "equipe" | "aluno" | "todos"; modulo?: string; href: string; passos: Passo[];
};

export const GUIAS: Guia[] = [
  {
    id: "comecar", titulo: "Primeiros passos da academia", icone: "🚀", cor: "#7c3aed", para: "admin", href: "/config",
    resumo: "O que arrumar no primeiro dia, na ordem.",
    passos: [
      { titulo: "1. A cara da academia", texto: "Em Personalizar academia: logo, cores, fonte e capa. O app e a página pública mudam na hora.", tela: { t: "lista", tela: "Personalizar academia", itens: [["🖼️", "Logo e capa"], ["🎨", "Cores dos botões, menu e fundo"], ["🔤", "Fonte dos títulos"], ["🧩", "Funções ligadas"]], destaque: 1 } },
      { titulo: "2. Modalidades e faixas", texto: "Turmas e equipe → Modalidades. Escolha as faixas prontas da arte (judô, jiu-jitsu, muay thai…) ou “Sem faixa” para boxe e MMA.", tela: { t: "lista", tela: "Modalidades", itens: [["🥋", "Judô", "graus brancos"], ["🥋", "Jiu-jitsu", "ponteira preta"], ["🥊", "Boxe", "sem faixa"]], botao: "Nova modalidade" } },
      { titulo: "3. Turmas e horários", texto: "Crie a turma, marque os dias (Seg e Qua de uma vez), o horário pronto e o local com o Maps.", tela: { t: "campos", tela: "Nova turma", campos: [["Modalidade", "Jiu-jitsu"], ["Público", "Kids"], ["Dias", "Seg · Qua"], ["Horário", "18:00 · 1h"]], botao: "Salvar turma" } },
      { titulo: "4. Equipe", texto: "Em Professores, cadastre quem dá aula. Se você também dá aula, toque em “🙋 Eu dou aula aqui”.", tela: { t: "botao", tela: "Professores", rotulo: "🙋 Eu dou aula aqui", linhas: ["Fulano · Jiu-jitsu", "Ciclano · Judô"] } },
      { titulo: "5. Chame os alunos", texto: "Mande o link de pré-matrícula no grupo da academia: o aluno se cadastra sozinho e você só aprova.", tela: { t: "aviso", titulo: "📝 Novo cadastro", texto: "Maria Souza preencheu a pré-matrícula. Toque para aprovar." } },
    ],
  },
  {
    id: "aluno-novo", titulo: "Cadastrar um aluno", icone: "🙋", cor: "#0ea5e9", para: "equipe", href: "/alunos",
    resumo: "À mão, pelo link de pré-matrícula ou por planilha.",
    passos: [
      { titulo: "Jeito mais rápido: o link", texto: "Em Alunos, copie o link de pré-matrícula e mande no WhatsApp. O aluno preenche (o CEP completa o endereço) e assina os termos.", tela: { t: "botao", tela: "Alunos", rotulo: "🔗 Copiar link", linhas: ["Pré-matrícula da academia", "O aluno preenche sozinho"] } },
      { titulo: "Aprovar", texto: "O cadastro chega para a equipe. Confira e toque em Aprovar: o aluno entra na turma.", tela: { t: "lista", tela: "Cadastros novos", itens: [["🙂", "Maria Souza", "Aprovar"], ["🙂", "João Lima", "Aprovar"]], destaque: 0 } },
      { titulo: "Ou à mão", texto: "Alunos → Novo aluno. Só o nome é obrigatório; a turma e a faixa atual você já escolhe ali.", tela: { t: "campos", tela: "Novo aluno", campos: [["Nome", "Pedro Alves"], ["Turma", "Jiu-jitsu Kids"], ["Faixa", "Cinza · 2 graus"]], botao: "Cadastrar aluno" } },
      { titulo: "Muitos de uma vez", texto: "Tem uma lista no Excel? “📥 Importar planilha”: baixe o modelo, cole os alunos e envie.", tela: { t: "botao", tela: "Alunos", rotulo: "📥 Importar planilha", linhas: ["⬇️ Baixar modelo", "Nome · WhatsApp · Turma"] } },
    ],
  },
  {
    id: "chamada", titulo: "Fazer a chamada", icone: "✅", cor: "#16a34a", para: "equipe", href: "/chamada",
    resumo: "Presença em segundos, no celular, na beira do tatame.",
    passos: [
      { titulo: "Escolha a aula", texto: "Abra Chamada: as aulas de hoje já aparecem. Toque na que está acontecendo.", tela: { t: "lista", tela: "Chamada · hoje", itens: [["🕕", "Jiu-jitsu Kids", "18:00"], ["🕖", "Judô Adulto", "19:00"]], destaque: 0 } },
      { titulo: "Marque quem veio", texto: "Toque no nome ou use “✅ Marcar todos” e tire quem faltou.", tela: { t: "lista", tela: "Jiu-jitsu Kids", itens: [["✅", "Ana", "veio"], ["✅", "Bruno", "veio"], ["❌", "Caio", "não veio"]], botao: "✅ Marcar todos" } },
      { titulo: "Confirme", texto: "“Confirmar presenças” salva tudo, conta a sequência de treinos e mostra quem está pronto para o exame.", tela: { t: "botao", tela: "Jiu-jitsu Kids", rotulo: "Confirmar presenças", linhas: ["12 presentes · 2 faltas"] } },
      { titulo: "Cronômetro na mão", texto: "Logo abaixo tem o ⏱️ Cronômetro: rounds para todos, placar de judô e de jiu-jitsu para quem dá aula dessas artes.", tela: { t: "botao", tela: "Chamada", rotulo: "⏱️ Cronômetro", linhas: ["Rounds · Placar de judô · Placar de jiu-jitsu"] } },
    ],
  },
  {
    id: "mensalidades", titulo: "Mensalidades e Pix", icone: "💳", cor: "#f97316", para: "equipe", modulo: "mensalidades", href: "/mensalidades",
    resumo: "Do plano ao recibo: o aluno paga no Pix e manda o comprovante pelo app.",
    passos: [
      { titulo: "1. Plano do aluno", texto: "Em Mensalidades → Pix e planos, crie os planos (ex.: Mensal R$ 120). Depois diga o plano e o dia do vencimento de cada aluno.", tela: { t: "lista", tela: "Pix e planos", itens: [["💠", "Mensal", "R$ 120"], ["💠", "Kids 2x", "R$ 100"]], botao: "Novo plano" } },
      { titulo: "2. Gera sozinho no dia 1º", texto: "Todo dia 1º o app cria as mensalidades do mês. O botão “⚡ Gerar agora” é só para criar antes, ou para quem ganhou plano depois. Não duplica.", tela: { t: "botao", tela: "Mensalidades · dezembro", rotulo: "⚡ Gerar agora", linhas: ["🤖 Criadas sozinhas no dia 1º"] } },
      { titulo: "3. O aluno paga no Pix", texto: "No app dele aparece o valor e o Pix copia e cola da academia (ou do professor). Ele paga no banco.", tela: { t: "pix", valor: "R$ 120,00" } },
      { titulo: "4. Manda o comprovante", texto: "Ele toca em “Já paguei”, junta a foto do comprovante e avisa. Você recebe a notificação.", tela: { t: "comprovante", nome: "Maria Souza", valor: "R$ 120,00", data: "05/12/2026 · 19:42" } },
      { titulo: "5. Você confere", texto: "Na lista do mês, quem avisou aparece com “ver comprovante”. Bateu? Toque em “Dar baixa”.", tela: { t: "lista", tela: "Mensalidades · dezembro", itens: [["🧾", "Maria Souza", "ver comprovante"], ["⏳", "João Lima", "em aberto"], ["✅", "Ana Costa", "paga"]], destaque: 0, botao: "Dar baixa" } },
      { titulo: "6. Recibo no WhatsApp", texto: "Ao dar baixa sai o recibo com a logo da academia, pronto para mandar no WhatsApp do aluno.", tela: { t: "recibo", nome: "Maria Souza", valor: "R$ 120,00" } },
    ],
  },
  {
    id: "campeonato", titulo: "Campeonato: criar e inscrever", icone: "🥇", cor: "#e11d48", para: "equipe", modulo: "campeonatos", href: "/calendario",
    resumo: "Do evento no calendário às medalhas na ficha do atleta.",
    passos: [
      { titulo: "1. Crie no Calendário", texto: "Calendário → Novo evento → tipo 🥇 Campeonato. Coloque data, local e o link do edital.", tela: { t: "campos", tela: "Novo evento", campos: [["Tipo", "🥇 Campeonato"], ["Nome", "Copa Regional"], ["Data", "14/03/2027"], ["Local", "Ginásio Municipal"]], botao: "Salvar" } },
      { titulo: "2. Abra o campeonato", texto: "No evento, toque em “abrir campeonato”. É a página de inscrições, cronograma e resultados.", tela: { t: "botao", tela: "Calendário", rotulo: "abrir campeonato", linhas: ["🥇 Copa Regional · 14/03"] } },
      { titulo: "3. Inscreva os atletas", texto: "Em “Inscrever atleta…” escolha o aluno e a categoria. Os alunos também pedem pelo app e você toca em ✅ Aprovar.", tela: { t: "lista", tela: "Copa Regional · inscritos", itens: [["🥋", "Ana · Infantil -30kg", "✅"], ["🥋", "Bruno · Juvenil -50kg", "✅"], ["🙋", "Caio pediu para lutar", "Aprovar"]], destaque: 2 } },
      { titulo: "4. Recado e peso", texto: "“Mandar recado aos inscritos” avisa todo mundo (horário, pesagem). Toda segunda o app lembra quem vai lutar de registrar o peso.", tela: { t: "aviso", titulo: "⚖️ Segunda é dia de pesar", texto: "Registre seu peso no app para acompanhar a categoria no Copa Regional." } },
      { titulo: "5. Resultados", texto: "Depois da luta, escolha o “Resultado…” de cada atleta: a medalha vai para a ficha dele e para o ranking.", tela: { t: "lista", tela: "Copa Regional · resultados", itens: [["🥇", "Ana", "ouro"], ["🥈", "Bruno", "prata"], ["🥉", "Caio", "bronze"]] } },
    ],
  },
  {
    id: "exame", titulo: "Exame de faixa", icone: "🎓", cor: "#ca8a04", para: "equipe", href: "/exame-lote",
    resumo: "Quem está apto, graduar vários de uma vez e certificados.",
    passos: [
      { titulo: "Veja quem está apto", texto: "Alunos → 🎓 Exame em lote. O app conta aulas e tempo na faixa (as regras ficam em Modalidades).", tela: { t: "lista", tela: "Exame em lote", itens: [["✅", "Ana · Cinza → Amarela", "apta"], ["✅", "Bruno · Azul 4 graus", "apto"], ["⏳", "Caio · faltam 8 aulas"]], botao: "Só os aptos" } },
      { titulo: "Gradue e imprima", texto: "Marque os aprovados e toque em “🎓 Graduar”: a faixa nova aparece na foto do aluno, e os certificados saem prontos.", tela: { t: "botao", tela: "Exame em lote", rotulo: "🎓 Graduar 2 e gerar certificados", linhas: ["Ana e Bruno selecionados"] } },
    ],
  },
  {
    id: "aula", titulo: "Recado e cancelar aula", icone: "📣", cor: "#0891b2", para: "equipe", href: "/gestao",
    resumo: "Avisar a turma ou cancelar uma aula sem mandar mensagem um por um.",
    passos: [
      { titulo: "Abra a turma", texto: "Turmas e equipe → 📊 Abrir turma. Em “Próximas aulas” estão as datas.", tela: { t: "lista", tela: "Jiu-jitsu Kids", itens: [["📆", "Seg 08/12 · 18:00", "Cancelar"], ["📆", "Qua 10/12 · 18:00", "Cancelar"]], destaque: 0 } },
      { titulo: "Cancelou? Todos sabem", texto: "Ao cancelar, a turma e os responsáveis recebem o aviso no celular na hora. Mudou de ideia? “desfazer”.", tela: { t: "aviso", titulo: "🚫 Aula cancelada", texto: "Jiu-jitsu Kids de segunda (08/12) não vai ter aula." } },
      { titulo: "Recado da turma", texto: "Na mesma tela, escreva um recado (ex.: “tragam o kimono azul”). Ele fica fixo para a turma.", tela: { t: "campos", tela: "Recado da turma", campos: [["Recado", "Sábado tem treino aberto às 10h!"]], botao: "Salvar recado" } },
    ],
  },
  {
    id: "avisos", titulo: "Avisos e enquetes", icone: "🔔", cor: "#6366f1", para: "equipe", href: "/avisos",
    resumo: "Um aviso para todos, uma turma ou uma modalidade.",
    passos: [
      { titulo: "Escreva o aviso", texto: "Avisos → Novo aviso. Escolha para quem e, se quiser, adicione opções e vira uma enquete.", tela: { t: "campos", tela: "Novo aviso", campos: [["Para", "Todos os alunos"], ["Título", "Recesso de fim de ano"], ["Enquete", "Vou · Não vou"]], botao: "Publicar" } },
      { titulo: "Cobre quem não leu", texto: "Você vê quem leu. “🔔 Lembrar quem ainda não leu” manda de novo só para quem falta.", tela: { t: "botao", tela: "Recesso de fim de ano", rotulo: "🔔 Lembrar quem ainda não leu", linhas: ["Leram: 38 de 52"] } },
    ],
  },
  {
    id: "pagar", titulo: "Pagar a mensalidade", icone: "💠", cor: "#f97316", para: "aluno", modulo: "mensalidades", href: "/mensalidades",
    resumo: "Pix, comprovante e recibo sem sair do app.",
    passos: [
      { titulo: "1. Abra Mensalidades", texto: "Aparece o valor do mês e o vencimento. Toque em “Pagar / já paguei”.", tela: { t: "botao", tela: "Mensalidades", rotulo: "Pagar / já paguei", linhas: ["Dezembro · R$ 120,00", "vence 10/12"] } },
      { titulo: "2. Copie o Pix", texto: "Toque em “📋 Copiar Pix copia e cola” e cole no app do seu banco.", tela: { t: "pix", valor: "R$ 120,00" } },
      { titulo: "3. Junte o comprovante", texto: "Depois de pagar, tire um print do comprovante, junte e toque em “Avisar que paguei”.", tela: { t: "comprovante", nome: "Você", valor: "R$ 120,00", data: "05/12/2026 · 19:42" } },
      { titulo: "4. Recibo", texto: "Quando a academia confere, a mensalidade fica ✓ Paga e o recibo fica guardado no app.", tela: { t: "recibo", nome: "Você", valor: "R$ 120,00" } },
    ],
  },
  {
    id: "treinar", titulo: "Minha aula e minha evolução", icone: "🥋", cor: "#16a34a", para: "aluno", href: "/turmas",
    resumo: "Avisar que vai, carteirinha e quanto falta para a próxima faixa.",
    passos: [
      { titulo: "Vou nessa aula", texto: "Em Turmas, toque na sua turma e em “✋ Vou nessa aula”: o professor já sabe quem vem.", tela: { t: "botao", tela: "Jiu-jitsu Kids", rotulo: "✋ Vou nessa aula", linhas: ["Seg 08/12 · 18:00", "6 já confirmaram"] } },
      { titulo: "Carteirinha", texto: "Na Carteirinha está o seu QR. Mostre na chamada para marcar presença rapidinho.", tela: { t: "lista", tela: "Carteirinha", itens: [["🪪", "Seu nome e foto"], ["🔳", "QR do dia"], ["🥋", "Faixa e academia"]], destaque: 1 } },
      { titulo: "Minha evolução", texto: "Em Meu perfil: faixa, presenças, sequência de treinos 🔥 e o histórico de graduações e campeonatos.", tela: { t: "lista", tela: "Meu perfil", itens: [["🥋", "Faixa azul · 2 graus"], ["🔥", "Sequência de 5 semanas"], ["🥇", "2 medalhas no ano"]] } },
    ],
  },
  {
    id: "celular", titulo: "Instalar o app no celular", icone: "📱", cor: "#64748b", para: "todos", href: "",
    resumo: "Um ícone na tela inicial, sem loja de aplicativos.",
    passos: [
      { titulo: "Android (Chrome)", texto: "Abra o app no Chrome, toque nos três pontinhos ⋮ e em “Instalar app” (ou “Adicionar à tela inicial”).", tela: { t: "lista", tela: "Chrome ⋮", itens: [["➕", "Nova guia"], ["📲", "Instalar app"], ["⭐", "Favoritos"]], destaque: 1 } },
      { titulo: "iPhone (Safari)", texto: "No Safari, toque em Compartilhar ⬆️ e depois em “Adicionar à Tela de Início”.", tela: { t: "lista", tela: "Safari · Compartilhar", itens: [["📋", "Copiar"], ["➕", "Adicionar à Tela de Início"], ["🔖", "Favoritos"]], destaque: 1 } },
      { titulo: "Ligue os avisos", texto: "Ao abrir, aceite as notificações: aula cancelada, mensalidade e avisos chegam na hora.", tela: { t: "aviso", titulo: "🔔 Ativar notificações?", texto: "Para saber na hora quando a aula for cancelada ou tiver aviso novo." } },
    ],
  },
];

export function guiasPara(ctx: any): Guia[] {
  const a = ctx.academia || {};
  return GUIAS.filter((g) => {
    if (g.modulo && a.modulos?.[g.modulo] === false) return false;
    if (g.para === "todos") return true;
    if (g.para === "admin") return !!ctx.admin;
    if (g.para === "equipe") return !!ctx.equipe;
    return !ctx.equipe;
  });
}
