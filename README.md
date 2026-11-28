# MA Academias

Sistema para academias de luta: página pública, chamada (manual e QR na parede),
alunos, ranking, calendário, campeonatos (pesagem, checklist e ficha em PDF),
pendências, ausências, carteirinha digital e notificações.

Feito com Next.js + Supabase. Um sistema só para várias academias, cada uma
com seu link (`/slug`) ou domínio próprio.

## Rodar no computador

1. Copie `.env.example` para `.env.local` e preencha com os dados do Supabase.
2. `npm install`
3. `npm run dev` e abra http://localhost:3000

## Banco de dados

Os arquivos ficam em `supabase/`:
- `INSTALAR-TUDO.sql` — **use este**: recomeça o banco, cria tudo, coloca a
  Academia Piloto e liga os logins. Pode rodar de novo quando quiser
  (não apaga os usuários do Authentication).
- `banco-academias.sql`, `piloto-academias.sql`, `pos-instalacao.sql`,
  `recomecar.sql` — as partes separadas, caso precise.
- `consertos.sql` — consultas úteis para conferir logins.

## Publicar na Vercel

Importe o repositório na Vercel e cadastre as variáveis:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e
`NEXT_PUBLIC_DOMINIOS_PRINCIPAIS`.

## Domínio próprio de uma academia

1. Na Vercel: Settings → Domains → adicione o domínio (ex.: clubedeluta.com.br).
2. No registro do domínio, aponte o DNS como a Vercel mostrar.
3. No Supabase, na tabela `academias`, preencha a coluna `dominio` dessa academia.

## Notificações no celular (push) — opcional

1. No PC, rode `npx web-push generate-vapid-keys` e guarde as duas chaves.
2. Na Vercel (Environment Variables), cadastre:
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = Public Key
   - `VAPID_PRIVATE_KEY` = Private Key
   - `VAPID_EMAIL` = `mailto:seu-email@gmail.com`
   - `SUPABASE_SECRET_KEY` = chave **secret** do Supabase (Project Settings → API Keys)
   - `PUSH_WEBHOOK_SECRET` = uma senha que você inventar
   e faça Redeploy.
3. No Supabase: Database → Webhooks → Create a new hook
   - Tabela `notificacoes`, evento **Insert**, tipo **HTTP Request**, método POST
   - URL: `https://SEU-SITE.vercel.app/api/push`
   - HTTP Header: `x-segredo` = a mesma senha do `PUSH_WEBHOOK_SECRET`
4. No app, em Notificações, toque em “Ativar notificações”.

## Página de vendas

`/conheca` apresenta o sistema. `/demo` entra direto na Academia Piloto se
`NEXT_PUBLIC_DEMO_EMAIL` e `NEXT_PUBLIC_DEMO_SENHA` estiverem preenchidos
(use um login só de teste — a senha fica visível no navegador).

## Galeria pelo Google Drive — opcional

1. Acesse https://console.cloud.google.com → crie um projeto (pode ser o mesmo do Dojô).
2. Em "APIs e serviços → Biblioteca", ative a **Google Drive API**.
3. Em "APIs e serviços → Credenciais", crie uma **Chave de API** e restrinja à Google Drive API.
4. Cadastre na Vercel e no `.env.local`: `GOOGLE_API_KEY=...`
5. No Drive, compartilhe a pasta como "Qualquer pessoa com o link (leitor)" e cole o link em Feed → Galeria.

## ⚠️ Sobre o INSTALAR-TUDO.sql

Ele APAGA todos os dados do app e recria do zero. Use enquanto for teste.
Quando tiver alunos de verdade, as próximas atualizações virão como
arquivos `ATUALIZAR-xx.sql`, que só acrescentam coisas sem apagar nada.

## Como atualizar daqui pra frente (sem apagar nada)

1. **Banco:** rode no SQL Editor só os `supabase/ATUALIZAR-xx.sql` que você ainda não rodou,
   em ordem. Eles podem ser rodados duas vezes sem problema. Anote o último que rodou.
2. **Código:** extraia o zip novo **por cima** da pasta (substituir tudo). Não precisa apagar
   nada, só se a mensagem da versão pedir.
3. `npm install` (só se o package.json mudou) e `npm run dev` para testar.
4. `git add .` → `git commit -m "..."` → `git push`. A Vercel publica sozinha.

Atualizações do banco: 01 (vocabulário, quiz, Judô Clube Denis), 02 (meta de estudo,
placar, lembrete de sexta e pronúncia) e 03 (desafio do dia, flashcards, simulado, títulos,
combinações/contragolpes, contrato, despesas, indicações, painel master e backup) 04 (permissões
por papel, temporadas, tema minimalista e logins de teste por modalidade) e 05 (planos comerciais:
Essencial, Profissional, Completo, Fundador, Social e Exclusivo). Preços e o que cada plano inclui: `lib/planos.ts`.
O `piloto-academias.sql` pode ser rodado de novo a qualquer momento: ele recria só a Academia Piloto.


## Atualização 06 (planos Base, Intermediário e Completo)

- Planos e preços: `lib/planos.ts` (o que cada plano libera e quanto custa).
- Três academias piloto com os mesmos alunos: `/piloto-base`, `/piloto-intermediario`, `/piloto-completo`.
  Recrie quando quiser rodando `supabase/piloto-academias.sql` (não mexe nas outras academias).
- Demonstração por plano: `/demo?plano=base` (usa NEXT_PUBLIC_DEMO_EMAIL e NEXT_PUBLIC_DEMO_SENHA;
  sugestão: prof.piloto@example.com, que está nas 3 pilotos).
- Termos de Uso (`/termos`) e Política de Privacidade (`/privacidade`): texto-base para revisar.
  Ao mudar o texto, troque `VERSAO_TERMOS` em `lib/termos.ts` e todos aceitam de novo.
  Troque também o e-mail de contato em `lib/termos.ts`.
- Painel master: `/master/calendario` (todas as datas) e `/master/atividade` (o que foi feito + erros).
- Limpeza diária das fotos do feed: `vercel.json` chama `/api/limpar-feed`.
  Precisa das variáveis `SUPABASE_SECRET_KEY` e `CRON_SECRET` (qualquer senha longa) na Vercel.

## Atualização 07

- Página "Minhas turmas" (`/turmas`) e página de cada turma (horários, professor, próxima aula com "vou nessa aula" e colegas).
- Feed: Base e Intermediário só fotos (até 4 por post); Completo aceita vídeo de até 30 segundos (máx. 25 MB).
- Demonstração (`/demo?plano=...`) mostra o motivo exato quando não abre.

## Atualização 08 (velocidade)

- Índices no banco para as buscas mais usadas.
- O app abre com uma consulta só (`contexto_app`) em vez de nove.
- O proxy só confere o login nas páginas que precisam (as públicas abrem direto).
- `vercel.json` coloca o servidor em São Paulo (`gru1`), perto do Supabase.
- Telas de carregamento instantâneas e páginas visitadas guardadas por alguns segundos.
- Link do grupo de WhatsApp em cada turma (Turmas e equipe → editar turma).

## Atualização 09

- Feed com miniaturas (a foto grande só abre ao tocar).
- Pilotos sem técnicas, exames e estudo (conteúdo exclusivo de cada academia).
- Chamada por voz sem repetir nomes; chamada funciona sem internet (envia quando voltar).
- Botão de modo claro/escuro para cada pessoa (no menu).
- Demonstração com escolha de perfil: admin, professor (4 lutas), aluno (4 lutas) e responsável.
  Todos usam a mesma senha (NEXT_PUBLIC_DEMO_SENHA). Para igualar as senhas, use `supabase/senhas-demo.sql`.

## Atualização 10

- O que o plano não inclui some para todo mundo (aluno, professor e admin) e fica desligado também no banco
  (lembrete de peso, mensalidades automáticas, aviso de débito no check-in, QR no Base, facial fora do Completo).
- Piloto Base sem dados de mensalidade.
- Tablet (a partir de 768 px) já usa o menu lateral completo.
- Demonstração em dois aparelhos: o QR em `/demo` abre o celular já como o perfil escolhido.

## Atualização 11

- Menu novo "QR Codes" (check-in da parede, cadastro e página da academia); Personalizar academia só para o admin.
- Professores: o admin escolhe se podem VER e se podem MEXER nas mensalidades dos alunos deles.
- Técnicas progressivas e meta de estudo só aparecem quando o estudo está ligado.
- Cronômetro com 4 estilos (Placar, Anel, Painel LED, Minimalista), na tela normal com botão de tela cheia.
- Cabeçalhos de segurança (next.config.ts), só no site publicado.

## Atualização 12

- Carteirinha personalizável (Carteirinha → 🎨 Personalizar modelo, só admin):
  Base = clássica com logo e frase; Intermediário = 4 modelos, cor e campos; Completo = foto de fundo e verso.
- QR Codes: plaquinha do Pix (Intermediário em diante), download em SVG e guia da placa 3D.
- Cronômetro: som bipe, apito, gongo ou mudo, com volume, e voz opcional.

## Atualização 13 (correção)

- Corrige "infinite recursion detected in policy for relation perfis" ao cadastrar aluno/professor.
- Menu "Mais" do celular com rolagem e botão de fechar.

## Atualização 14

- Equipe: editar dados, permissões (admin/professor) e modalidades de cada pessoa (Turmas e equipe).
- Cronômetro → "Luta com placar": yuko, waza-ari, ippon, shido, osaekomi e Golden Score (regras IJF 2025),
  azul à esquerda e branco à direita (visão do árbitro), tela de vitória.
- Botão "Instalar aplicativo" (PWA). O app instalado abre direto na última academia usada (/abrir).

## Atualização 14 (banco) / pacote 15

- Cadastro de aluno: só o nome é obrigatório; ficha pelo WhatsApp (mandar modelo e colar a resposta);
  endereço; faixa + graus (ou dan) no cadastro; login com senha provisória (troca no 1º acesso).
- "Cadastro incompleto" na ficha e filtro na lista de alunos.
- Graduação do professor por listas (faixa + graus / 1º a 10º dan). Graus por faixa (0 a 6) na modalidade.
- Graus na faixa: ponteira preta (jiu-jitsu), brancos ou na cor da próxima faixa (judô) — Personalizar academia.
- Ficha: "Campeonatos" do aluno (resultado, adversários, até 3 fotos).
- Ícone e nome do app = logo e nome da academia quando instalado dentro dela.
- Placar de judô: escolher o que a voz fala; modo "Olímpico (telão)".
- Aviso "Hoje tem aniversário!" com parabéns no WhatsApp; recibo no WhatsApp depois de dar baixa.

## Atualização 15 (banco) / pacote 16

- Placar transmitido em tempo real: o celular comanda e o tablet/TV mostra (Cronômetro → Luta → 📡 Transmitir; a tela abre /placar/SALA).
- Personalização: 5 letras para os títulos, efeitos de tela (neve, confete, estrelas, folhas, logo, temporadas)
  e abertura com a logo; cada pessoa pode desligar os efeitos no menu.
- Importar alunos de planilha (.xlsx, .csv ou colar do Excel/Google Planilhas), com modelo.
- Ficha de saúde (anamnese) na ficha do aluno.
- Mural de recordes com exercícios criados pela academia (tempo, quantidade, pontos).
- Turma: recado para a próxima aula + aviso na véspera (18h) + gráfico de presença.
- Carteirinha como papel de parede da tela de bloqueio; atalhos ao segurar o ícone do app.
- Master: liberar/desligar o conteúdo de judô do Dojô (técnicas, palavras, roletas, quiz) por academia.
- Curiosidades do judô nas roletas do Dojô.

## Atualização 16 (cadastro completo + placar olímpico)
- Rode `supabase/ATUALIZAR-16.sql` (pode rodar de novo sem problema; não apaga nada — a saúde que já existia é copiada para a nova tabela protegida).
- Ficha do aluno → **📋 Completar cadastro**: dados pessoais (CPF, CEP que preenche sozinho), responsável legal (obrigatório para menor), ficha de saúde (acesso restrito, vence em 1 ano), termos com assinatura no dedo (uso de imagem separado e opcional), documentos, ocorrências.
- O banco calcula as pendências e só deixa **concluir** o cadastro quando tudo que é obrigatório estiver pronto. Toda segunda o sistema reabre os cadastros com ficha de saúde vencida.
- Placar: pontos em 3 dígitos (I W Y), cartões amarelo/vermelho, relógio verde/vermelho/amarelo, categoria e fase, menu **✏️ Corrigir pontos**, voz fala "Ippon" e voz **grave**. Trocar de aba no cronômetro com o relógio correndo pergunta o que fazer.

## Atualização 17 (pré-matrícula, pendências, PDF e lutas)
- Rode `supabase/ATUALIZAR-17.sql`. Os logins de demonstração passam a ser `...@example.com` (ex.: `prof.piloto@example.com`, mesma senha). Se na Vercel existir `NEXT_PUBLIC_DEMO_EMAIL`, troque o final para `@example.com`.
- **Pré-matrícula:** o link `/<academia>/cadastro` agora é a ficha completa (dados, responsável, saúde, termos com assinatura e documentos). Em Alunos → Cadastrar aluno → **📲 Mandar link de pré-matrícula**. A aprovação cria o aluno com tudo pronto.
- **Pendências:** a lista de alunos mostra o que falta em cada um, tem o filtro **📋 Cadastro pendente** e o botão **📲 Avisar** (WhatsApp). O aluno/responsável vê o aviso na tela inicial.
- **PDF da ficha completa:** no cadastro do aluno, “Gerar e guardar na ficha” (fica em Documentos).
- **Lutas:** no placar, escolha os atletas da lista; ao terminar, a luta vai para a ficha de cada um (🥋 Lutas no placar).
- **Efeitos novos:** logo passeando pela tela, chuva de logos, logos em órbita e logo que explode ao tocar (Personalizar academia → Efeitos).

## Atualização 18 (chamada e colar imagem)
- Chamada: ✅ Marcar todos / ↩️ Desmarcar todos, busca, filtro Faltando/Presentes, % de presença, 🧒 aviso de menor, 🚨 cadastro pendente URGENTE (com botão Resolver), ⚕️ alerta de saúde, 📄 Baixar PDF e 🖨️ Imprimir.
- 📋 Colar imagem: foto do aluno, carteirinha, rosto, logo, capa e banners aceitam imagem copiada (ex.: foto de perfil do WhatsApp Web → Copiar imagem). Não precisa rodar SQL novo.

## Atualização 19 (recorte de foto e chamada rápida)
- Fotos (aluno, carteirinha 3x4, logo): escolher, colar ou **arrastar** → tela **✂️ Ajustar a foto** (arrastar, zoom, girar). Logo com fundo transparente continua transparente.
- Chamada: **⚡ Chamada rápida** (um aluno por vez: ✅ Veio / ❌ Não veio) e **📉 Faltando seguido** (quem faltou as últimas aulas, com botão de mensagem).

## Atualização 20 (ver como, carteirinha em lote, faltas, selos)
- Rode `supabase/ATUALIZAR-18.sql` (faltas seguidas e documentos com validade).
- Menu **👁️ Visualizar como…**: escolha qualquer aluno, professor ou responsável e veja o app como ele vê.
- **Login:** a academia cria o acesso (botão Criar login) e manda e-mail + senha provisória; no 1º acesso a pessoa troca a senha. O "criar minha senha" saiu da tela de entrar.
- **Link do Google Maps** (até o curto maps.app.goo.gl) preenche latitude, longitude, endereço e cidade.
- Responsável com mais de um filho: próxima aula e "Vou nessa aula" de cada criança; Minhas turmas separadas por criança.
- Carteirinha: fundo com a logo (padrão), capa ou imagem escolhida; **PDF em lote** da turma no tamanho de cartão; **📷 Ler carteirinha** na chamada.
- Chamada: 🎂 aniversariantes com parabéns, 👋 visitante (aula experimental), 📉 faltando seguido também na tela inicial.
- Ranking por turma (assiduidade), legenda dos selos, 🪄 tirar o fundo da foto, validade de documentos, tabela e planilha de pendências.

## Atualização 22 (correção da página + 12 novidades)
- Rode `supabase/ATUALIZAR-19.sql` (meta semanal, QR do dia, lembrete de backup).
- Página da academia volta a abrir com o efeito de temporada ligado.
- 🎲 Chaveamento no placar · 🎓 Exame de faixa em lote com certificados · 🧾 Recibo com a logo de fundo · 👨‍👧 Painel do responsável na tela inicial · 🥇 Ficha de saúde/documentos na inscrição do campeonato · 🎟️ Lista de espera com aviso · 📺 Telão (modo TV) · 🎯 Meta de treinos por semana · 📝 Visitante → pré-matrícula já preenchida · 📱 Carteirinha digital com QR do dia · 📄 Relatório de impacto em PDF · 📦 Backup em planilha (lembrete todo dia 1º).

## Atualização 23 (12 melhorias)
- Rode `supabase/ATUALIZAR-20.sql`.
- **Backup por e-mail (Resend):** crie a conta em resend.com, gere uma API Key e coloque na Vercel: `RESEND_API_KEY` (e `BACKUP_REMETENTE`, ex.: `MA Academias <backup@seudominio.com.br>`, depois de verificar o domínio no Resend; sem domínio, use `onboarding@resend.dev`, que só envia para o e-mail da própria conta do Resend). Todo dia 1º às 9h a planilha vai para o e-mail dos admins; tem também o botão "Mandar agora por e-mail" em Relatório e backup.
- Chaveamento com resultado rápido (vai para a ficha), cerimônia de graduação (`/<academia>/graduacao`), título 📆 Constância, QR de check-in e mural no telão, Pix na mensagem de cobrança, aluno pede inscrição no campeonato, relatório por trimestre, aulas particulares, mural da turma, modo competição (`/placar/areas`) e resultados públicos (`/<academia>/resultados`).

## Atualização 24 (nova senha)

1. Rode `supabase/ATUALIZAR-21.sql` no SQL Editor (pode rodar de novo sem problema).
2. Na tela de entrar, **Esqueci a senha** aceita e-mail **ou** WhatsApp do cadastro: com e-mail chega o link do Supabase e, em todo caso, a academia recebe o pedido.
3. Professor, admin e master veem o aviso 🔑 e o card **Pediram nova senha** na tela inicial → **Gerar nova senha** → mandam por WhatsApp, e-mail ou copiam.
4. O botão **🔑 Nova senha** também fica na ficha do aluno e no cadastro (para o responsável). A pessoa troca a senha no primeiro acesso.
5. Precisa da variável `SUPABASE_SECRET_KEY` na Vercel (a mesma do "Criar login").

## Atualização 25 (GPS, contas no aparelho, família, calendário)

1. Rode `supabase/ATUALIZAR-22.sql` no SQL Editor (pode rodar de novo sem problema).
2. **Calendário:** cada evento tem “✏️ editar / apagar”; no campeonato, botão “✏️ Editar / apagar” no topo.
3. **Check-in pelo GPS:** na próxima aula de hoje o aluno toca em “📍 Cheguei na academia”. Fica em “📍 Chegaram pelo GPS” na chamada para o professor aceitar. Ligar/desligar (e “marcar direto”) em Personalizar academia → Regras. Precisa da latitude/longitude da academia.
4. **Entrar:** aceita e-mail ou WhatsApp; “Lembrar de mim”; “Contas neste aparelho” para trocar sem senha.
5. **Família:** o responsável com mais de um filho escolhe “Vez de: Todos / Ana / João” no topo.
6. **Senhas:** provisória vale 48 h, histórico na ficha, “Contatos para arrumar” e “Nunca entraram” em Alunos.
7. **Opcional:** WhatsApp automático (Z-API: `ZAPI_INSTANCIA`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN`) e código por e-mail (Resend: `RESEND_API_KEY`) na Vercel. Com eles, o “Esqueci a senha” manda um código de 6 números e a pessoa cria a senha sozinha.
8. **Pilotos:** barra amarela 🧪 no topo para trocar de piloto e de perfil; “🏠 Todas as academias” no menu.

## Atualização 26 (notificações no celular, eventos e roteiro)

1. Rode `supabase/ATUALIZAR-23.sql` e depois rode de novo `supabase/piloto-academias.sql` (ele cria o botão “Reiniciar pilotos”).
2. **Notificações no celular** (precisa do push configurado — veja “Notificações no celular” acima: chaves VAPID, `PUSH_WEBHOOK_SECRET` e o Webhook do Supabase):
   - aviso novo para a turma/modalidade/academia; pendência marcada pela equipe (aluno e responsável);
   - eventos 1 semana e 1 dia antes; feriado na véspera; campeonato com pesagem e documentos para os inscritos;
   - ranking: “fulano te passou” e “falta 1 treino para alcançar fulano”;
   - fim do dia: check-ins pelo GPS que ficaram sem aceitar.
   Cada pessoa escolhe o que toca no celular em Notificações → “⚙️ O que avisar no celular”.
3. **Calendário:** “🔁 Repete todo ano”, “📄 Duplicar” (copia com o cronograma) e “📆 Google Agenda / .ics”.
4. **Telão:** “Bem-vindo, fulano! 🥋” quando alguém faz check-in pelo GPS ou QR.
5. **Pilotos:** “🎬 Roteiro” na barra amarela e “♻️ Reiniciar pilotos” no painel master.

## Atualização 27 (mais notificações e dia a dia)

1. Rode `supabase/ATUALIZAR-24.sql` no SQL Editor (pode rodar de novo sem problema).
2. Novas notificações: resumo da semana (domingo 18h), parabéns no aniversário (8h), graduação, pagamento recebido, 30 min antes da aula (professor: quantos confirmaram; aluno que tocou ✋: lembrete). Aula cancelada já avisava a turma.
3. Avisos: o aluno toca em “👍 Ciente”; a equipe vê “👍 12 de 30 deram ciente” e quem falta. A foto do aviso aparece na notificação (Android).
4. Calendário: “📲 Colocar os eventos na agenda do celular” (link `/SLUG/agenda.ics`, atualiza sozinho).
5. Aluno inscrito vê a contagem regressiva do campeonato com o checklist.
6. Equipe: 🔎 busca rápida (Ctrl+K no computador) e “▶️ Acontecendo agora” na tela inicial.
7. Master: “🔔 Entrega das notificações”. O roteiro dos pilotos pula o que o plano não tem.

## Atualização 28 (página principal, avisos inteligentes e dia a dia)

1. Rode `supabase/ATUALIZAR-25.sql` e depois rode de novo `supabase/piloto-academias.sql` (coloca as logos provisórias nos pilotos).
2. **Página principal:** Painel master → “Página principal”: nome, logo, cores, efeitos, abertura com a logo e quais academias são de demonstração. O diretório separa 🥋 Academias e 🧪 Pilotos, filtra por cidade e modalidade e mostra os km de você.
3. **Avisos:** mensagens prontas, agendar para outro dia/hora, enquete (👍/👎 com contagem) e “🔔 Lembrar quem não leu”.
4. **Botões na notificação (Android):** “🙋 Não vou hoje” (aluno) e “✅ Todos que confirmaram vieram” (professor). No iPhone, os mesmos botões aparecem em Notificações dentro do app.
5. **Campeonato:** na véspera e no dia, o card mostra o cronograma da categoria e quem da academia está junto.
6. **🩺 Ficha pelo QR:** lê a carteirinha e mostra alergias, saúde e o contato de emergência (toque para ligar).
7. **🎯 Meta pessoal** na tela inicial do aluno; **📲 Minhas aulas na agenda** em Minhas turmas; **📱 Engajamento** no Relatório do mês.

## Checklist depois de cada `git push`

1. **Vercel → Deployments:** o deploy novo ficou **Ready** (verde)? Se ficou vermelho, abra e copie o erro.
2. **Banco:** rodou no Supabase (SQL Editor) os `ATUALIZAR-xx.sql` novos? O painel master mostra o card “🗄️ Falta atualizar o banco” quando falta algum. Baixe o backup antes das atualizações grandes.
3. **Variáveis:** criou alguma variável nova na Vercel (Settings → Environment Variables)? Depois de criar ou mudar, faça **Redeploy**.
4. **Painel master → 🩺 Status das integrações:** tudo ✅? Toque em “Mandar notificação de teste” e veja se chega no celular.
5. **Abra no celular:** página principal, entrar, tela inicial de uma academia e a chamada. Se o app instalado mostrar a versão antiga, feche e abra de novo.
6. **Pilotos:** se mexeu nos dados de exemplo, use “♻️ Reiniciar pilotos” no master.
7. **Novidades:** acrescente o que mudou em `lib/novidades.ts` (aparece em `/novidades` para as academias).

## Atualização 29 (painel do master)

1. Rode `supabase/ATUALIZAR-26.sql`. A partir dele, cada atualização nova se registra sozinha.
2. **Painel master:** card da versão do banco (com lembrete de backup), 🩺 status das integrações com teste de notificação, data da última recriação dos pilotos e o link 🆕 Novidades.
3. **Alerta de erro:** quando alguma tela dá erro para alguém, o master recebe uma notificação (no máximo 1 por hora para o mesmo erro).

## Atualização 30 (ferramentas do master)

1. Rode `supabase/ATUALIZAR-27.sql` (não apaga nada).
2. **Painel master em abas:** 🏠 Resumo (saúde das academias, erros em aberto, uso do Supabase, pagamentos em aberto e agenda), 🥋 Academias (com busca e pilotos escondidos) e 🛠️ Sistema (manutenção, novidades, backup geral, integrações).
3. **🐞 Erros agrupados** em Atividade e erros: por tela, do mais frequente para o menos. “✅ Já corrigi” tira da lista; se o erro voltar, chega o alerta “🔁 Erro voltou”.
4. **💬 Teste do WhatsApp** em Status das integrações: manda uma mensagem pela Z-API para o seu número e mostra o motivo se falhar.
5. **📦 Backup geral:** uma planilha com todas as academias reais (coluna “Academia” em cada aba).
6. **💾 Uso do Supabase:** banco (500 MB) e fotos (1 GB) do plano grátis. Acima de 80% chega um alerta no celular (1 por semana, precisa do pg_cron).
7. **🆕 Novidades:** a equipe vê um aviso na tela inicial quando sai versão nova (some depois de lido). No master, “📣 Mandar para os admins” avisa todas as academias.
8. **🚧 Modo manutenção:** liga antes de uma atualização grande; as academias veem “voltamos em X minutos” e o app volta sozinho. Se esquecer ligado, some 2 horas depois do previsto.
9. **⚙️ Configurações** em Atividade e erros: quem mudou plano, módulos, preço, endereço ou ligou a manutenção.
10. **Dependabot:** o arquivo `.github/dependabot.yml` já está no projeto. No GitHub, ative em Settings → Code security: “Dependabot alerts” e “Dependabot security updates”.


## Atualização 38 (20 melhorias)

1. Rode `supabase/ATUALIZAR-35.sql` (precisa da 34).
2. **Acesso**: pré-matrícula com "Preencher com o Google" (`FormCadastro`); convite também para o **responsável** (`perfil_da_academia`, ficha do aluno → criança convida o responsável); **convites em massa** (Alunos → 🔗 Convites em massa); **trocar de academia** no topo com logo (`TrocarAcademia`, `contexto_app` traz logo/cor).
3. **Tatame**: atalho da aula de agora (até 60 min antes) e "próxima aula hoje" no Início; **plano de aula** com modelos prontos, ↑ para ordenar blocos e **📅 Repetir** nas próximas semanas; **banco de treinos e jogos** (`treinos_banco`, 31 prontos + os da academia; também dentro do plano: "Do banco"); exame de faixa em lote no menu; **lista de presença ✍️ com assinatura** (mês e por aula, com rodapé para professor e coordenação).
4. **Dinheiro**: **Pix automático** pelo Mercado Pago da academia (`pix_integracoes`, `/api/pix/criar|status|webhook`; Personalizar → Mensalidades → ⚡); **📣 Cobrar todos** os atrasados (pelo WhatsApp do sistema com a Z-API, ou um por um); aba **📊 Relatório** do professor (ano, repasses, quem deve).
5. **Famílias**: **📈 Linha do tempo** na ficha; avisos: modelo "Recado aos pais" e **💬 lembrar** quem não deu ciente (`leitura_aviso` traz o WhatsApp do responsável); **🎂 Aniversariantes** do mês (`/aniversarios`) com cartão para baixar ou postar no feed.
6. **Página e divulgação**: **galeria** (Feed → 🌐 pôr na página; `posts.publico`, links assinados no servidor), **depoimentos** (o aluno escreve no Início, o admin aprova em Personalizar → Perfil), **página do professor** (`/[slug]/professor/[id]`), **SEO** (título "Judô em Três Rios — Academia", imagem de prévia `opengraph-image`, dados estruturados, `sitemap.xml` e `robots.txt`).
7. **Velocidade e segurança**: gerar imagem só carrega a biblioteca na hora; **backup automático toda segunda** guardado no Supabase (espaço `backups`, 8 semanas; Personalizar → Contrato e backup) e por e-mail na 1ª semana do mês; **registro de quem abriu a ficha de saúde** (`acessos_sensiveis`).

## Atualização 37 (teste grátis de 14 dias)

1. Rode `supabase/ATUALIZAR-34.sql` (precisa da 33).
2. **/comecar**: a pessoa entra (Google ou e-mail) e cria a academia (`criar_minha_academia`): plano Completo, `status = teste`, `teste_ate = hoje + 14`, ela vira admin, já com a modalidade escolhida. O master recebe uma notificação. Uma academia em teste por pessoa.
3. **No app**: faixa "Teste grátis: faltam X dias" para a equipe (`components/AvisoTeste.tsx`), com o WhatsApp do suporte (`plataforma.whatsapp`).
4. **Depois do prazo** (ou pausada): a equipe só consulta (gatilho `bloquear_teste_vencido` em todas as tabelas da academia); alunos continuam usando; nada é apagado. Todo dia às 3h15 o pg_cron muda os testes vencidos para "aguardando" (`encerrar_testes`).
5. **Master**: "🆕 Academias no teste grátis" no início do painel e na página da academia: Aprovar (plano e valor), Mais 7 dias ou Pausar (`decidir_teste`). Só quem está liberado aparece no diretório.
6. Links "🎁 Teste grátis" na página inicial e em /planos.

## Atualização 36 (entrar com Google, convite por link, personalização em abas, cores e menu)

1. Rode `supabase/ATUALIZAR-33.sql` (precisa da 32).
2. **Entrar com Google** (`lib/google.tsx`, volta em `/auth/callback`). Precisa ligar no Supabase:
   - Google Cloud → APIs e serviços → Credenciais → Criar ID do cliente OAuth (Aplicativo da Web).
     URI de redirecionamento autorizado: `https://<projeto>.supabase.co/auth/v1/callback`.
   - Supabase → Authentication → Sign In / Providers → Google: cole o Client ID e o Client Secret e ligue.
   - Supabase → Authentication → URL Configuration: Site URL do app e, em Redirect URLs, `https://maacademias.vercel.app/**` (e `http://localhost:3000/**` para testar).
3. **Convite por link** (tabela `convites`, `criar_convite`, `ver_convite`, `aceitar_convite`, página `/convite/[codigo]`, `/api/convite-conta`):
   cadastra a pessoa só com o nome; a pessoa abre o link, confirma que é ela e entra com o Google ou cria e-mail e senha. Se ela já usa o app em outra academia, os vínculos passam para a conta dela.
   Aparece ao cadastrar professor/admin (Turmas e equipe), ao criar academia no master (admin) e na ficha do aluno ("🔗 Convite de acesso"), sempre com a mensagem pronta para copiar ou mandar no WhatsApp.
4. **Personalizar academia em abas** (`?aba=perfil|visual|cobranca|regras|menu|docs`) com o botão Salvar sempre à vista.
5. **Cores** (`tema.cores_app = { fundo, menu, botao }`, `lib/coresTema.ts`): paletas prontas e cores livres; os textos se ajustam ao fundo. Valem no app e na página pública.
   **Letras**: Esportiva, Impacto (Bebas Neue), Tecnológica (Russo One), Simples, Moderna, Clássica (Merriweather) e Arredondada (Nunito).
   **Faixa do topo** agora lisa, sem pontilhado.
6. **Menu** (`academias.menu`, `lib/menu.ts`, editor em Personalizar → Menu e funções): ordem e o que aparece, para a equipe e para os alunos.
   Começam escondidos: QR Codes, Lista de presença, Telão, Totem, Cronômetro e Recordes (abrem pela busca e pelos atalhos da Chamada).
7. **Busca** no topo da tela no computador (Ctrl+K), achando também as telas escondidas do menu.
8. **Chamada** com abas "Fazer chamada | Lista de presença" e atalhos para QR Codes, Telão, Totem e Cronômetro.
   **Lista de presença** colorida (verde veio, vermelho faltou, cinza sem aula), frequência por aluno e visão "por aula".

## Atualização 35 (Pix por modalidade, repasses do ano, página da academia e pilotos com histórico)

1. Rode `supabase/ATUALIZAR-32.sql` (precisa da 31) e depois o `supabase/piloto-academias.sql` inteiro (ele apaga e recria os pilotos).
2. **Mensalidades em abas** (`?aba=pix` e `?aba=repasses`):
   - **Pix e planos:** para cada modalidade, quem cobra (`modalidades.cobrador_id`, vazio = a academia) e o Pix dela (`pix_chave`, `pix_nome`).
     O Pix que o aluno vê segue a ordem: da modalidade → de quem cobra → da academia (`pix_das_cobrancas`). O professor salva o Pix das modalidades dele (`salvar_pix_modalidade`).
     Planos têm modalidade (`planos.modalidade_id`); trocar quem cobra a modalidade leva junto os planos e os planos dos alunos (gatilho `seguir_cobrador`).
   - **Repasses:** o ano inteiro, mês a mês (não precisa gerar nada): recebido, 40% (ou o que a academia definir), prazo (`academias.repasse_dia`, padrão dia 10 do mês seguinte), registro com comprovante, "Avisar no WhatsApp" para o professor e "Conferido ✓" / "Cobrar no WhatsApp" para o admin. Também está no menu (💸 Repasses).
3. **Mensalidade por modalidade:** `cobrancas.modalidade_id`; o aluno pode ter uma mensalidade por modalidade no mesmo mês.
4. **Página da academia:** botões de aula experimental, WhatsApp, "Como chegar" e Instagram no topo, endereço, "Sobre nós" antes, modalidades em cartões (públicos, aulas por semana e professores), horários (ou um convite para perguntar no WhatsApp enquanto não há grade) e rodapé.
5. **Faixa do topo** (`tema.faixa_topo` em Personalizar academia): faixa preta (padrão), cor da academia, linha fina ou sem faixa. A faixa com graus continua só onde é a faixa do aluno.
6. **Pilotos:** histórico desde jul/2025 (chamadas com férias e feriados, faixas, peso de 14 em 14 dias com padrões diferentes, campeonatos passados), fotos da equipe e de quase todos os alunos, dona só admin, turma "Judô Social" e judô/taekwondo cobrados pelos professores com repasses.

## Atualização 34 (mensalidade por professor, repasse e aviso de pagamento)

1. Rode `supabase/ATUALIZAR-31.sql` (precisa da 30 antes; usa Postgres 15+, que o Supabase já tem).
2. **Turma normal ou projeto social** (`turmas.tipo`): em Turmas e equipe → Editar. Aluno só de turma de projeto social não aparece em "Alunos sem plano".
3. **Mensalidade por professor** (Personalizar academia → Professores e as mensalidades):
   - liga `academias.mensalidade_por_professor` e define `repasse_pct` (ex.: 40%);
   - a turma dada por alguém com papel **professor** é cobrada por ele; turma de admin (os donos) é da academia;
   - o professor cadastra o Pix dele (`membros.pix_chave`), cria os planos dele (`planos.professor_id`), define o plano dos alunos e gera o mês só das dele;
   - cada mensalidade sabe quem recebe (`cobrancas.recebedor_id`); um aluno pode ter a da academia e a de um professor no mesmo mês;
   - **Repasses** (tabela `repasses`): o professor registra o que passou para a academia, com comprovante; o admin marca "Conferido".
4. **Aluno avisa que pagou:** Mensalidades → "Já paguei" com dia, forma, comprovante e recado (`informar_pagamento`). A equipe vê "💬 avisou que pagou" e toca em Confirmar.
5. **Recibo:** logo, valor por extenso, descrição do plano e quem recebeu. Botões para PDF, imagem e WhatsApp.
6. **Planos no master:** só Básico, Completo e Projeto social. Fundador e Exclusivo viraram Completo (tinham os mesmos recursos).
   As chavinhas aparecem em blocos (Básico, Completo, Extras) e o "📋 O que vem em cada plano" fica na criação e na aba Recursos.

## Atualização 33 (começo em 3 passos, menu em blocos, CPF opcional e novidades com chavinha)

1. Rode `supabase/ATUALIZAR-30.sql` (precisa da 29 antes).
2. **Preços:** Básico R$ 19,99 e Completo R$ 69,99 (`lib/planos.ts`; para mostrar, use `precoBR()`).
3. **Cadastro:** só o nome é obrigatório. CPF do aluno, do responsável e de quem assina viraram opcionais (se preencher, o app confere).
4. **Academia nova:** o início do admin mostra "Comece em 3 passos" (dados, modalidades com as faixas prontas e a primeira turma com horários).
5. **Menu da equipe em blocos:** Tatame, Alunos, Dinheiro, Competição e Academia (`Casca.tsx`, campo `g` de cada item).
6. **Master:** cada academia tem sua página (`/master/academias/[id]`) com as abas Resumo, Recursos, Cobrança e Dados. O calendário do master tem Lista e Mês.
7. **Chamada sem internet:** o service worker guarda os arquivos do app e a tela da chamada; a lista de turmas e alunos fica no aparelho.
   Sem sinal, a chamada abre com a última lista e as marcações vão para o sistema quando a internet voltar.
8. **Novidades em teste (só pela chavinha do master, desligadas por padrão):**
   - `fila_graduacao`: barra "faltam X aulas e Y meses" para aluno/responsável e "Quase prontos" para a equipe (usa as regras de Turmas e equipe).
   - `passaporte`: Ficha do aluno → 🛂 Passaporte, com faixas, campeonatos e academias, e PDF para levar a outro professor.
9. **Relatório de impacto** (projeto social): agora com os bairros atendidos.

## Atualização 32 (categorias do judô, judogi e faixa)

1. Rode `supabase/ATUALIZAR-29.sql` e depois, se quiser os exemplos, rode de novo `supabase/piloto-academias.sql`.
2. **Tabela de pesos do judô 2026** (CBJ): Sub-9, Sub-11, Sub-13, Sub-15, Sub-18, Sub-21, Sênior e Veteranos 1-3, masculino e feminino.
   Toda modalidade cujo nome começa com "Jud" ganha a tabela sozinha (também as criadas depois). Quem já tinha uma tabela própria não é tocado.
   Para trocar a de uma academia pela oficial: `select usar_tabela_judo_2026('<id da modalidade>');`.
3. **Ficha do aluno → Peso:** classe e categoria, quanto pode ganhar sem mudar, ⚠️ com menos de 2 kg de folga, e quanto perder para descer.
4. **Ficha do aluno → 🥋 Judogi e faixa:** tamanho, data e "ficou bom / grande / largo / curto". ⚠️ após 90 dias sem conferir
   ou quando não ficou bom. Aluno e responsável também podem avisar. Recurso `uniformes` (plano Básico, tem chavinha).
5. **Alunos → 📏 Tamanhos e pedidos:** tabela da academia ou de uma turma, colunas à escolha (judogi e faixa logo depois do nome),
   filtro "só quem precisa conferir", resumo por tamanho para o pedido e download em PDF ou imagem.

## Atualização 31 (chamada por voz e dois planos)

1. Rode `supabase/ATUALIZAR-28.sql` e depois rode de novo `supabase/piloto-academias.sql` (ficam só 2 pilotos: `/piloto-base` = Básico e `/piloto-completo`).
2. **Chamada por voz** (`lib/vozChamada.ts`): nomes em qualquer ordem e vários seguidos; primeiro nome sozinho só se for único na turma;
   primeiro nome + qualquer outro nome (João Pedro, João Silva); apelido; grafias parecidas (Kauã/Cauã, Thiago/Tiago, Luiz/Luís);
   números ("aluno 5, 2, 1"). Mostra "❓ Não achei ninguém em…" quando não reconhece. Trocar de turma desliga o microfone.
3. **Dois planos** (`lib/planos.ts`): Básico (R$ 29) e Completo (R$ 79). Quem estava no Intermediário virou Completo.
   A chamada por voz entrou no Básico. A chamada por foto (facial) saiu dos planos: só liga pela chavinha.
4. **Chavinhas:** Painel master → Academias → 🎛️ Recursos. Liga ou desliga cada recurso só naquela academia, por cima do plano.
   Só o master muda (o banco protege). Fica registrado em Atividade e erros → Configurações.
