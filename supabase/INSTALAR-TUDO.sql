-- #####################################################################
-- MA ACADEMIAS — INSTALAR TUDO (um arquivo só)
-- ATENÇÃO: apaga TODOS os dados do app e recria do zero (os logins do
-- Authentication continuam). Para atualizar SEM perder dados, rode só os
-- arquivos ATUALIZAR-xx.sql novos.
-- #####################################################################


-- #####################################################################
-- PARTE 1 — RECOMEÇAR DO ZERO
-- #####################################################################

-- =====================================================================
-- RECOMEÇAR DO ZERO: apaga todas as tabelas do app (NÃO apaga os logins)
-- =====================================================================
drop schema if exists public cascade;
create schema public;
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres, service_role;
alter default privileges in schema public grant all on tables    to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;
drop trigger if exists trg_vincula_login on auth.users;


-- #####################################################################
-- PARTE 2 — ESTRUTURA DO BANCO
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — BANCO COMPLETO (Supabase / Postgres)
-- Arquivo único: rode inteiro, uma vez só, num projeto Supabase novo.
--
-- Um sistema para várias academias. Quase tudo é separado por academia.
-- Papéis: master (você), admin da academia, professor, aluno e
-- responsável (pai/mãe que acessa no lugar da criança).
--
-- Índice
--   1. Academias e página pública
--   2. Pessoas, papéis e responsáveis
--   3. Modalidades, professores e turmas
--   4. Horários, aulas e calendário
--   5. Presença, check-in, atrasos e ranking
--   6. Acompanhamento do atleta (faixa, peso, categoria)
--   7. Campeonatos e inscrições
--   8. Carteirinhas (academia e federação) com histórico
--   9. Mensalidades e recibos
--  10. Avisos, aula experimental e feedback
--  11. Material de apoio
--  12. Feed
--  13. Consentimentos (LGPD) e reconhecimento facial
--  14. Notificações
--  15. Histórico de alterações (+ vínculo login ↔ perfil)
--  16. Funções de segurança
--  17. Check-in pelo QR fixo
--  18. Regras de acesso (RLS)
--  19. Armazenamento de arquivos
--  20. Agendamento dos lembretes (pg_cron)
-- =====================================================================

-- Gera um código aleatório (usado em QR e carteirinhas)
create or replace function novo_codigo() returns text
language sql volatile as $$
  select replace(gen_random_uuid()::text, '-', '');
$$;


-- =====================================================================
-- 1. ACADEMIAS E PÁGINA PÚBLICA
-- =====================================================================
create table academias (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique not null,          -- endereço: /clube-de-luta
  dominio        text unique,                   -- clubedeluta.com.br (opcional)
  nome           text not null,
  slogan         text,
  logo_url       text,
  capa_url       text,                          -- imagem/vídeo do topo
  cores          jsonb default '{}'::jsonb,     -- {"primaria":"#5b21b6","secundaria":"#0b0b0f"}
  tema           jsonb default '{}'::jsonb,     -- fontes, efeitos, fundo
  sobre          text,                          -- "Sobre nós" / história
  endereco       text,
  cidade         text,
  latitude       double precision,              -- mapa e check-in
  longitude      double precision,
  maps_url       text,
  whatsapp       text,
  instagram      text,
  email          text,
  cnpj           text,
  pix_chave      text,                          -- chave Pix para as mensalidades
  pix_nome       text,                          -- nome do recebedor (até 25 letras)
  pix_cidade     text,                          -- cidade do recebedor (até 15 letras)
  no_diretorio   boolean default false,         -- aparece na página geral/mapa?
  tipo           text not null default 'academia' check (tipo in ('academia','projeto_social')),
  tecnicas_progressivas boolean default true,   -- aluno vê a matéria até a próxima faixa
  ativa          boolean default true,

  -- Módulos que a academia liga/desliga ("modo analógico" x "modo tecnológico")
  modulos        jsonb default '{
    "sobre": true, "propaganda": false, "calendario": true, "avisos": true,
    "ranking": true, "feed": false, "materiais": true, "mensalidades": false,
    "carteirinha": true, "campeonatos": true, "aula_experimental": true,
    "feedback": true, "ia": false, "tecnicas": false, "galeria": false
  }'::jsonb,

  -- Chamada: manual, qr_fixo, facial (pode ter mais de um)
  modos_chamada  text[] default array['manual'],

  -- Check-in pelo QR fixo na parede
  qr_fixo_token          text unique default novo_codigo(),
  checkin_raio_m         int default 150,   -- distância máxima da academia
  checkin_antes_min      int default 30,    -- pode marcar até X min antes da aula
  tolerancia_atraso_min  int default 10,    -- depois disso conta como atraso

  -- Alertas automáticos
  alerta_faltas_seguidas int default 2,     -- avisa após X faltas seguidas
  alerta_dias_sem_vir    int default 7,     -- ou X dias sem aparecer
  aviso_aniversario_dias int default 7,     -- avisa X dias antes do aniversário
  aviso_vencimento_dias  int default 3,     -- lembra a mensalidade X dias antes
  -- Financeiro
  gerar_mensalidades_auto boolean default true,  -- cria as cobranças do mês sozinho
  multa_pct              numeric(5,2) default 2,    -- multa por atraso (% uma vez)
  juros_mes_pct          numeric(5,2) default 1,    -- juros ao mês (% pro rata dia)
  juros_dias_uteis       boolean default false,     -- conta só dias úteis no atraso
  cobrar_apos_dias       int default 5,             -- lembrete de atraso X dias depois
  pendencia_apos_dias    int default 10,            -- vira pendência "conversar" após X dias
  alerta_mensalidades_atrasadas int default 2,      -- aviso no check-in a partir de X atrasadas
  -- Engajamento
  reengajar_dias         int default 14,            -- "sentimos sua falta" após X dias
  lembrete_peso_semanal  boolean default true,      -- segunda-feira: lembrar competidores do peso

  criado_em      timestamptz default now()
);

-- Banners de propaganda (aparecem só com o módulo "propaganda" ligado)
create table propagandas (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  titulo       text,
  texto        text,
  imagem_url   text not null,
  link         text,
  ordem        int default 0,
  inicio       date,
  fim          date,
  ativa        boolean default true
);


-- =====================================================================
-- 2. PESSOAS, PAPÉIS E RESPONSÁVEIS
-- Uma pessoa (perfil) pode estar em várias academias com papéis diferentes.
-- user_id vazio = pessoa sem login (ex.: criança, que acessa pelo responsável).
-- =====================================================================
create table perfis (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid unique references auth.users(id) on delete set null,
  nome                  text not null,
  apelido               text,
  sexo                  text check (sexo in ('M','F')),   -- usado nas categorias de peso
  nascimento            date,           -- o ANO conta para a idade de campeonato
  telefone              text,
  email                 text,
  foto_url              text,           -- foto do perfil
  foto_carteirinha_url  text,           -- foto da carteirinha (se vazia, usa a do perfil)
  contato_emergencia_nome text,
  contato_emergencia_tel  text,
  trocar_senha          boolean default true,   -- senha provisória no 1º acesso
  ultimo_acesso         timestamptz,            -- atualizado pelo site a cada visita
  tours_vistos          text[] default '{}',    -- tours guiados já concluídos
  boas_vindas_em        timestamptz,            -- quando viu a tela de boas-vindas
  criado_em             timestamptz default now()
);

create table membros (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references academias(id) on delete cascade,
  perfil_id        uuid not null references perfis(id) on delete cascade,
  papel            text not null check (papel in ('admin','professor','aluno')),
  apelido_interno  text,                         -- só a equipe vê
  observacoes      text,                         -- anotações da equipe
  ativo            boolean default true,
  entrou_em        date default current_date,   -- "aluno desde"
  saiu_em          date,                        -- encerrou o vínculo
  motivo_saida     text,
  unique (academia_id, perfil_id, papel)         -- admin também pode ser professor
);

-- Master da plataforma (você). Cadastre seu user_id aqui pelo painel do Supabase.
create table masters (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Pai/mãe com login ligados aos filhos (sem login)
create table responsaveis (
  responsavel_id uuid not null references perfis(id) on delete cascade,
  dependente_id  uuid not null references perfis(id) on delete cascade,
  parentesco     text,
  principal      boolean default true,   -- recebe avisos e cobranças
  pode_buscar    boolean default true,   -- autorizado a buscar a criança
  primary key (responsavel_id, dependente_id),
  check (responsavel_id <> dependente_id)
);


-- =====================================================================
-- 3. MODALIDADES, PROFESSORES E TURMAS
-- =====================================================================
create table modalidades (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  nome         text not null,                 -- Jiu-jitsu, Muay Thai, Judô...
  descricao    text,
  cor          text,
  icone        text,
  graduacoes   text[],                        -- ordem das faixas da modalidade
  cores_graduacoes text[],                    -- cor de cada faixa (moldura da foto)
  graus_max    int default 4,                 -- graus por faixa
  ordem        int default 0,
  ativa        boolean default true
);

-- Professor por modalidade (com WhatsApp público na página da academia)
create table professores_modalidades (
  membro_id        uuid not null references membros(id) on delete cascade,
  modalidade_id    uuid not null references modalidades(id) on delete cascade,
  whatsapp_publico text,
  bio              text,
  graduacao        text,                      -- ex.: faixa preta 2º dan
  primary key (membro_id, modalidade_id)
);

create table turmas (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references academias(id) on delete cascade,
  modalidade_id uuid not null references modalidades(id) on delete cascade,
  professor_id  uuid references membros(id) on delete set null,
  nome          text not null,                -- "Jiu-jitsu Adulto", "Judô Kids"
  publico       text,                         -- infantil, adulto, feminino...
  vagas         int,                          -- lotação (vazio = sem limite)
  cor           text,
  ativa         boolean default true
);

create table matriculas (
  turma_id   uuid not null references turmas(id) on delete cascade,
  membro_id  uuid not null references membros(id) on delete cascade,
  status     text default 'ativa' check (status in ('ativa','trancada','encerrada')),
  desde      date default current_date,
  ate        date,                            -- preenchido ao encerrar
  primary key (turma_id, membro_id)
);


-- =====================================================================
-- 4. HORÁRIOS, AULAS E CALENDÁRIO
-- O professor cadastra a REGRA ("toda quinta 19h–20h, treino pesado")
-- e o calendário monta o mês sozinho. "aulas" guarda só o que aconteceu
-- de fato (chamada) ou exceções (cancelada, horário mudado).
-- Feriados nacionais vêm da BrasilAPI; municipais entram em "eventos".
-- =====================================================================
create table horarios (
  id           uuid primary key default gen_random_uuid(),
  turma_id     uuid not null references turmas(id) on delete cascade,
  dia_semana   int not null check (dia_semana between 0 and 6),  -- 0 = domingo
  hora_inicio  time not null,
  hora_fim     time not null,
  tipo_treino  text,                          -- leve, pesado, técnico...
  local        text,                          -- tatame 1, sala 2
  vale_de      date default current_date,
  vale_ate     date,
  check (hora_fim > hora_inicio)
);

create table aulas (
  id           uuid primary key default gen_random_uuid(),
  turma_id     uuid not null references turmas(id) on delete cascade,
  horario_id   uuid references horarios(id) on delete set null,
  data         date not null,
  hora_inicio  time not null,
  hora_fim     time,
  tipo_treino  text,
  status       text default 'normal' check (status in ('normal','cancelada','alterada')),
  observacao   text,                          -- anotação do professor sobre a aula
  unique (turma_id, data, hora_inicio)
);

-- Campeonatos, provas de faixa, eventos, feriados municipais
create table eventos (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references academias(id) on delete cascade,
  modalidade_id uuid references modalidades(id) on delete set null,  -- vazio = todas
  tipo          text not null check (tipo in ('campeonato','prova','evento','feriado','outro')),
  titulo        text not null,
  descricao     text,
  inicio        timestamptz not null,
  fim           timestamptz,
  local         text,
  maps_url      text,
  link          text,                          -- edital, inscrição oficial
  pesagem_em    timestamptz,                   -- campeonatos
  publico       boolean default true,          -- aparece na página pública?
  cancela_aulas boolean default false          -- feriado/evento que suspende as aulas
);


-- =====================================================================
-- 5. PRESENÇA, CHECK-IN, ATRASOS E RANKING
-- =====================================================================
create table presencas (
  aula_id        uuid not null references aulas(id) on delete cascade,
  membro_id      uuid not null references membros(id) on delete cascade,
  metodo         text not null check (metodo in ('manual','qr_fixo','carteirinha','facial')),
  chegou_em      timestamptz default now(),
  atraso_min     int default 0,               -- minutos após o início da aula
  confirmado_por uuid references membros(id) on delete set null,
  primary key (aula_id, membro_id)
);
create index on presencas (membro_id);

-- Ausências avisadas. O aluno/responsável só AVISA ("não vou, estou
-- viajando"); quem decide é o professor:
--   pendente        → aviso recebido, professor ainda não avaliou
--   justificada     → (lesão, doença...) não conta contra a porcentagem
--   nao_justificada → (passeio...) conta como falta normal
-- Em nenhum caso vira presença: o ranking por quantidade não muda.
create table ausencias (
  id             uuid primary key default gen_random_uuid(),
  membro_id      uuid not null references membros(id) on delete cascade,
  de             date not null,
  ate            date not null,
  motivo         text not null check (motivo in
                 ('lesao','doenca','viagem','passeio','trabalho','estudos','familia','trancamento','outro')),
  observacao     text,
  status         text not null default 'pendente'
                 check (status in ('pendente','justificada','nao_justificada')),
  avisada_por    uuid references perfis(id) on delete set null,   -- aluno ou responsável
  avaliada_por   uuid references membros(id) on delete set null,  -- professor
  avaliada_em    timestamptz,
  criada_em      timestamptz default now(),
  check (ate >= de)
);

-- Pendências e recados por aluno: "trazer documento", "conversar sobre
-- o campeonato", "renovar carteirinha"... Aparecem na tela da chamada
-- ao lado do nome e, se visível ao aluno, chegam como lembrete antes da aula.
create table pendencias (
  id                 uuid primary key default gen_random_uuid(),
  academia_id        uuid not null references academias(id) on delete cascade,
  membro_id          uuid not null references membros(id) on delete cascade,
  evento_id          uuid references eventos(id) on delete cascade,  -- ligada a um campeonato
  tipo               text not null default 'outro'
                     check (tipo in ('documento','carteirinha','pagamento','conversa','peso','outro')),
  titulo             text not null,
  descricao          text,
  visivel_aluno      boolean default true,    -- false = anotação só da equipe
  mostrar_na_chamada boolean default true,
  prazo              date,
  -- aberta → respondida (aluno marcou "já enviei"/anexou) → resolvida (professor confirmou)
  status             text not null default 'aberta' check (status in ('aberta','respondida','resolvida')),
  resposta           text,                    -- resposta do aluno
  anexo_url          text,                    -- foto do documento enviada pelo aluno
  respondida_em      timestamptz,
  grupo_id           uuid,                    -- mesmo recado criado para vários (em massa)
  automatica         boolean default false,   -- criada pelo sistema
  criada_por         uuid references membros(id) on delete set null,
  criada_em          timestamptz default now(),
  resolvida_por      uuid references membros(id) on delete set null,
  resolvida_em       timestamptz
);
create index on pendencias (membro_id, status);

-- Controle dos lembretes já enviados (evita notificação repetida)
create table lembretes_enviados (
  chave      text primary key,
  enviado_em timestamptz default now()
);


-- =====================================================================
-- 6. ACOMPANHAMENTO DO ATLETA
-- =====================================================================
create table graduacoes (
  id             uuid primary key default gen_random_uuid(),
  membro_id      uuid not null references membros(id) on delete cascade,
  modalidade_id  uuid not null references modalidades(id) on delete cascade,
  faixa          text not null,
  grau           int default 0,
  data           date default current_date,
  observacao     text,
  registrado_por uuid references membros(id) on delete set null
);

-- Peso e altura com histórico (gráficos). Aluno ou professor podem lançar.
create table medidas (
  id             uuid primary key default gen_random_uuid(),
  perfil_id      uuid not null references perfis(id) on delete cascade,
  data           date default current_date,
  peso_kg        numeric(5,2),
  altura_cm      numeric(5,1),
  registrado_por uuid references perfis(id) on delete set null,
  observacao     text
);
create index on medidas (perfil_id, data desc);

-- Classes de idade por modalidade (Sub-18, Sub-21, Sênior...)
-- Idade de campeonato = ano atual − ano de nascimento.
create table classes_idade (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  modalidade_id  uuid not null references modalidades(id) on delete cascade,
  nome           text not null,
  idade_min      int not null,
  idade_max      int,                         -- vazio = sem limite
  ordem          int default 0
);

-- Categorias de peso dentro de cada classe
create table categorias_peso (
  id         uuid primary key default gen_random_uuid(),
  classe_id  uuid not null references classes_idade(id) on delete cascade,
  sexo       text not null check (sexo in ('M','F','misto')),
  nome       text not null,                   -- "-73 kg", "+100 kg"
  limite_kg  numeric(5,2),                    -- vazio = categoria aberta ("+100")
  ordem      int default 0
);


-- =====================================================================
-- 7. CAMPEONATOS E INSCRIÇÕES
-- Lista pronta no dia da pesagem: atleta, categoria, peso e carteirinhas.
-- =====================================================================
create table inscricoes_evento (
  id             uuid primary key default gen_random_uuid(),
  evento_id      uuid not null references eventos(id) on delete cascade,
  membro_id      uuid not null references membros(id) on delete cascade,
  classe         text,                        -- copiada na inscrição (fica no histórico)
  categoria_peso text,
  faixa          text,
  peso_inscricao numeric(5,2),
  peso_pesagem   numeric(5,2),                -- anotado no dia
  area           text,                        -- tatame/área da luta
  horario_luta   timestamptz,
  pesagem_ok     boolean,
  resultado      text check (resultado in ('ouro','prata','bronze','participou','nao_compareceu')),
  observacao     text,
  unique (evento_id, membro_id, categoria_peso)
);


-- Cronograma do evento: pesagem por classe/categoria, lutas, premiação.
-- Cada item gera lembretes automáticos (ex.: 60 e 15 min antes) para os
-- inscritos daquela categoria, seus responsáveis e a equipe.
create table cronograma_evento (
  id               uuid primary key default gen_random_uuid(),
  evento_id        uuid not null references eventos(id) on delete cascade,
  tipo             text not null check (tipo in ('pesagem','luta','apresentacao','premiacao','outro')),
  titulo           text,
  classe           text,                      -- vazio = todas as classes
  sexo             text check (sexo in ('M','F','misto')),
  categorias       text[],                    -- vazio = todas as categorias
  inicio           timestamptz not null,
  fim              timestamptz,
  local            text,
  observacao       text,
  avisar_min_antes int[] default array[60, 15],
  so_equipe        boolean default false      -- lembrete só para professores
);


-- =====================================================================
-- 8. CARTEIRINHAS COM HISTÓRICO
-- tipo 'academia': gerada pelo site (modelo único com cores e logo
--   da academia, foto e QR). Uma por ano: 2026, 2027...
-- tipo 'federacao': foto/arquivo da carteirinha oficial (federação,
--   confederação), com número e validade.
-- Nada é apagado: as antigas ficam no histórico do aluno.
-- =====================================================================
create table carteirinhas (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  membro_id    uuid not null references membros(id) on delete cascade,
  tipo         text not null check (tipo in ('academia','federacao')),
  entidade     text,                          -- ex.: Federação de Judô do RJ
  numero       text,                          -- registro na federação
  ano          int not null default extract(year from current_date)::int,
  foto_url     text,                          -- foto usada nesta carteirinha
  imagem_url   text,                          -- imagem final (gerada ou enviada)
  codigo       text unique not null default novo_codigo(),  -- vai no QR
  valida_ate   date,
  ativa        boolean default true,
  criada_em    timestamptz default now()
);
create index on carteirinhas (membro_id, ano desc);

-- Ao criar uma carteirinha nova, a anterior do mesmo tipo/entidade fica inativa
create or replace function desativa_carteirinha_antiga() returns trigger
language plpgsql as $$
begin
  update carteirinhas
     set ativa = false
   where membro_id = new.membro_id
     and tipo = new.tipo
     and coalesce(entidade,'') = coalesce(new.entidade,'')
     and id <> new.id;
  return new;
end $$;

create trigger trg_carteirinha_nova
after insert on carteirinhas
for each row execute function desativa_carteirinha_antiga();


-- Ao inscrever no campeonato: se o atleta não tem carteirinha da
-- federação válida na data do evento, cria a pendência sozinho.
create or replace function pendencia_carteirinha_campeonato() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ev eventos%rowtype;
begin
  select * into v_ev from eventos where id = new.evento_id;
  if v_ev.tipo <> 'campeonato' or v_ev.inicio < now() then return new; end if;
  if not exists (
    select 1 from carteirinhas c
     where c.membro_id = new.membro_id and c.tipo = 'federacao' and c.ativa
       and (c.valida_ate is null or c.valida_ate >= v_ev.inicio::date)
  ) and not exists (
    select 1 from pendencias p
     where p.membro_id = new.membro_id and p.evento_id = new.evento_id
       and p.tipo = 'carteirinha' and p.status <> 'resolvida'
  ) then
    insert into pendencias (academia_id, membro_id, evento_id, tipo, titulo, descricao,
                            prazo, automatica)
    values (v_ev.academia_id, new.membro_id, new.evento_id, 'carteirinha',
            'Carteirinha da federação',
            'Envie a foto da carteirinha válida para o ' || v_ev.titulo || '.',
            greatest((v_ev.inicio - interval '3 days')::date, current_date), true);
  end if;
  return new;
end $$;

create trigger trg_inscricao_carteirinha
after insert on inscricoes_evento
for each row execute function pendencia_carteirinha_campeonato();

-- Ao enviar a carteirinha da federação, resolve a pendência automática
create or replace function resolve_pendencia_carteirinha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'federacao' then
    update pendencias p
       set status = 'resolvida', resolvida_em = now()
      from eventos e
     where p.membro_id = new.membro_id and p.tipo = 'carteirinha'
       and p.status <> 'resolvida' and p.automatica
       and e.id = p.evento_id
       and (new.valida_ate is null or new.valida_ate >= e.inicio::date);
  end if;
  return new;
end $$;

create trigger trg_carteirinha_resolve
after insert on carteirinhas
for each row execute function resolve_pendencia_carteirinha();


-- =====================================================================
-- 9. MENSALIDADES E RECIBOS
-- =====================================================================
create table planos (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  nome         text not null,                 -- "2x por semana", "Livre"
  valor        numeric(10,2) not null,
  descricao    text,
  ativo        boolean default true
);

create table assinaturas (
  id             uuid primary key default gen_random_uuid(),
  membro_id      uuid not null references membros(id) on delete cascade,
  plano_id       uuid references planos(id) on delete set null,
  valor          numeric(10,2) not null,      -- pode ter desconto próprio
  dia_vencimento int not null check (dia_vencimento between 1 and 31),
  inicio         date default current_date,
  ativa          boolean default true
);

create table cobrancas (
  id              uuid primary key default gen_random_uuid(),
  academia_id     uuid not null references academias(id) on delete cascade,
  membro_id       uuid not null references membros(id) on delete cascade,
  competencia     date not null,               -- mês de referência (dia 1)
  vencimento      date not null,
  valor           numeric(10,2) not null,
  status          text default 'aberta' check (status in ('aberta','paga','isenta','cancelada')),
  pago_em         date,
  valor_pago      numeric(10,2),
  forma           text check (forma in ('pix','cartao','dinheiro','outro')),
  recibo_numero   bigint generated always as identity,
  comprovante_url text,
  registrado_por  uuid references membros(id) on delete set null,
  unique (membro_id, competencia)
);
-- "Atrasada" não é guardado: é status 'aberta' com vencimento no passado.


-- =====================================================================
-- 10. AVISOS, AULA EXPERIMENTAL E FEEDBACK
-- =====================================================================
create table avisos (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  escopo       text not null check (escopo in ('geral','modalidade','turma','dia')),
  modalidade_id uuid references modalidades(id) on delete cascade,
  turma_id     uuid references turmas(id) on delete cascade,
  data         date,                           -- aviso "do dia"
  titulo       text not null,
  texto        text,
  imagem_url   text,
  fixado       boolean default false,
  publico      boolean default false,          -- aparece também na página pública
  expira_em    timestamptz,                    -- some sozinho
  autor_id     uuid references membros(id) on delete set null,
  criado_em    timestamptz default now()
);

-- Funil: nova → encaminhada → agendada → compareceu → matriculou
create table aulas_experimentais (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references academias(id) on delete cascade,
  modalidade_id    uuid references modalidades(id) on delete set null,
  professor_id     uuid references membros(id) on delete set null,   -- se a pessoa escolheu
  horario_id       uuid references horarios(id) on delete set null,
  data_desejada    date,
  nome             text not null,
  telefone         text not null,
  email            text,
  nascimento       date,
  mensagem         text,
  status           text default 'nova' check (status in
                   ('nova','encaminhada','agendada','compareceu','matriculou','desistiu')),
  encaminhada_para uuid references membros(id) on delete set null,
  agendada_para    timestamptz,
  perfil_id        uuid references perfis(id) on delete set null, -- quando vira aluno
  criado_em        timestamptz default now(),
  atualizada_em    timestamptz default now()
);

-- Cadastro feito pelo próprio aluno (link/QR da academia). A equipe aprova.
create table solicitacoes_cadastro (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references academias(id) on delete cascade,
  nome             text not null,
  email            text,
  telefone         text,
  nascimento       date,
  sexo             text check (sexo in ('M','F')),
  modalidade_id    uuid references modalidades(id) on delete set null,
  turma_id         uuid references turmas(id) on delete set null,
  responsavel_nome text,                       -- para menores de idade
  responsavel_email text,
  responsavel_tel  text,
  aceite_imagem    boolean default false,      -- autorização de uso de imagem
  mensagem         text,
  status           text not null default 'nova' check (status in ('nova','aprovada','recusada')),
  avaliada_por     uuid references membros(id) on delete set null,
  criada_em        timestamptz default now()
);

-- Lista de espera das turmas lotadas. Quando abre vaga, a equipe é avisada
-- com o nome do próximo da fila.
create table lista_espera (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  turma_id     uuid not null references turmas(id) on delete cascade,
  membro_id    uuid references membros(id) on delete set null,   -- se já é aluno
  nome         text not null,
  telefone     text,
  email        text,
  observacao   text,
  status       text not null default 'aguardando'
               check (status in ('aguardando','chamado','entrou','desistiu')),
  chamado_em   timestamptz,
  criado_em    timestamptz default now()
);
create index on lista_espera (turma_id, status, criado_em);

-- Sugestões, críticas e elogios (anônimo = autor vazio)
create table feedbacks (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  autor_id     uuid references membros(id) on delete set null,
  tipo         text check (tipo in ('sugestao','critica','elogio')),
  sobre        text,                           -- sistema, academia, aula, professor
  texto        text not null,
  status       text default 'novo' check (status in ('novo','lido','resolvido')),
  resposta     text,
  criado_em    timestamptz default now()
);


-- =====================================================================
-- 11. MATERIAL DE APOIO
-- Liberado para a academia, uma modalidade, uma turma ou alunos
-- específicos (ex.: só quem vai ao campeonato).
-- =====================================================================
create table materiais (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  autor_id     uuid references membros(id) on delete set null,
  titulo       text not null,
  descricao    text,
  tipo         text not null check (tipo in ('pdf','video','link','imagem','texto')),
  url          text,                           -- arquivo ou link (YouTube, Drive)
  conteudo     text,                           -- material em texto
  e_atividade  boolean default false,          -- tarefa para marcar como feita
  prazo        date,
  criado_em    timestamptz default now()
);

create table material_destinos (
  material_id  uuid not null references materiais(id) on delete cascade,
  alvo         text not null check (alvo in ('academia','modalidade','turma','aluno')),
  alvo_id      uuid not null,                  -- id da academia/modalidade/turma/membro
  primary key (material_id, alvo, alvo_id)
);

create table material_progresso (
  material_id  uuid not null references materiais(id) on delete cascade,
  membro_id    uuid not null references membros(id) on delete cascade,
  visto_em     timestamptz,
  concluido_em timestamptz,
  comentario   text,
  primary key (material_id, membro_id)
);


-- =====================================================================
-- 12. FEED (rede social interna da academia)
-- =====================================================================
create table posts (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  autor_id     uuid not null references membros(id) on delete cascade,
  aula_id      uuid references aulas(id) on delete set null,  -- post do treino
  legenda      text,
  oculto       boolean default false,          -- equipe pode esconder
  criado_em    timestamptz default now()
);

create table post_midias (
  id        uuid primary key default gen_random_uuid(),
  post_id   uuid not null references posts(id) on delete cascade,
  tipo      text check (tipo in ('foto','video','link')),
  url       text not null,
  ordem     int default 0
);

create table post_marcacoes (
  post_id   uuid not null references posts(id) on delete cascade,
  membro_id uuid not null references membros(id) on delete cascade,
  primary key (post_id, membro_id)
);

create table curtidas (
  post_id   uuid not null references posts(id) on delete cascade,
  membro_id uuid not null references membros(id) on delete cascade,
  primary key (post_id, membro_id)
);


-- =====================================================================
-- 13. CONSENTIMENTOS (LGPD) E RECONHECIMENTO FACIAL
-- Dois aceites separados: imagem (fotos/vídeos) e biometria (rosto).
-- Para menores, quem aceita é o responsável. Pode revogar quando quiser.
-- =====================================================================
create table consentimentos (
  id            uuid primary key default gen_random_uuid(),
  perfil_id     uuid not null references perfis(id) on delete cascade,
  academia_id   uuid not null references academias(id) on delete cascade,
  tipo          text not null check (tipo in ('imagem','biometria')),
  versao_termo  text not null,                 -- qual texto foi aceito
  aceito_por    text not null,                 -- nome de quem aceitou
  e_responsavel boolean default false,
  aceito_em     timestamptz default now(),
  revogado_em   timestamptz
);

-- Só o "código" numérico do rosto (128 números), nunca a foto.
create table rostos (
  perfil_id  uuid primary key references perfis(id) on delete cascade,
  descritor  real[] not null,
  criado_em  timestamptz default now()
);

-- Se a biometria for revogada, o código do rosto é apagado na hora
create or replace function apaga_rosto_revogado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'biometria' and new.revogado_em is not null then
    delete from rostos where perfil_id = new.perfil_id;
  end if;
  return new;
end $$;

create trigger trg_revoga_biometria
after update of revogado_em on consentimentos
for each row execute function apaga_rosto_revogado();


-- =====================================================================
-- 14. NOTIFICAÇÕES (sino do site + push no celular)
-- =====================================================================
create table notificacoes (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid references academias(id) on delete cascade,
  perfil_id    uuid not null references perfis(id) on delete cascade,
  tipo         text not null,  -- aniversario, falta, vencimento, aviso, experimental, material...
  titulo       text not null,
  texto        text,
  link         text,
  lida         boolean default false,
  criada_em    timestamptz default now()
);
create index on notificacoes (perfil_id, lida, criada_em desc);

create table push_inscricoes (
  id         uuid primary key default gen_random_uuid(),
  perfil_id  uuid not null references perfis(id) on delete cascade,
  endpoint   text unique not null,
  chaves     jsonb not null,
  aparelho   text,
  criada_em  timestamptz default now()
);

create table preferencias_notificacao (
  perfil_id        uuid primary key references perfis(id) on delete cascade,
  tipos_desligados text[] default '{}'
);


-- =====================================================================
-- 15. HISTÓRICO (quem fez o quê e quando)
-- =====================================================================
create table historico (
  id           bigint generated always as identity primary key,
  academia_id  uuid references academias(id) on delete cascade,
  user_id      uuid default auth.uid(),
  acao         text not null,                 -- criou, editou, apagou, deu baixa
  tabela       text,
  registro_id  text,
  detalhes     jsonb,
  quando       timestamptz default now()
);


-- =====================================================================
-- 15b. VÍNCULO AUTOMÁTICO LOGIN ↔ PERFIL PELO E-MAIL
-- O professor cadastra o aluno com e-mail. Quando a pessoa cria o login
-- (ou o admin cria pelo painel), o perfil é ligado sozinho.
-- Funciona nos dois sentidos: login criado antes ou depois do perfil.
-- =====================================================================
create or replace function vincula_login_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.perfis
     set user_id = new.id
   where user_id is null
     and email is not null
     and lower(email) = lower(new.email);
  return new;
end $$;

create trigger trg_vincula_login
after insert on auth.users
for each row execute function vincula_login_novo();

create or replace function vincula_perfil_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null and new.email is not null then
    select u.id into new.user_id
      from auth.users u
     where lower(u.email) = lower(new.email)
       and not exists (select 1 from perfis p where p.user_id = u.id)
     limit 1;
  end if;
  return new;
end $$;

create trigger trg_vincula_perfil
before insert or update of email on perfis
for each row execute function vincula_perfil_novo();

-- Conserto pelo próprio usuário: liga o login ao cadastro com o mesmo e-mail
-- (usado pela página /minha-conta, caso o vínculo automático não tenha acontecido)
create or replace function vincular_minha_conta() returns int
language plpgsql security definer set search_path = public as $$
declare v_email text; v_n int;
begin
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then return 0; end if;
  if exists (select 1 from perfis where user_id = auth.uid()) then return 0; end if;
  update perfis set user_id = auth.uid()
   where id = (select id from perfis
                where user_id is null and lower(email) = lower(v_email)
                order by criado_em limit 1);
  get diagnostics v_n = row_count;
  return v_n;
end $$;


-- =====================================================================
-- 15c. TÉCNICAS, PROGRAMA DE FAIXA, PLANOS DE AULA E EXAMES
-- =====================================================================

-- Banco de técnicas. "faixa" = faixa em que a técnica é cobrada no exame
-- (ex.: técnicas da faixa Azul são o que o faixa branca demonstra).
-- grupo: taiso, ukemi, nage-waza, osaekomi-waza, shime-waza, kansetsu-waza,
-- kata, defesa-pessoal, outro (texto livre)
create table tecnicas (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  modalidade_id  uuid not null references modalidades(id) on delete cascade,
  faixa          text,                        -- vazio = vale para todas as faixas
  grupo          text not null,
  nome           text not null,
  nome_original  text,                        -- ex.: nome em japonês
  descricao      text,
  video_url      text,
  imagem_url     text,                        -- ficha/panfleto da técnica
  classificacao  text,                        -- te-waza, koshi-waza, ashi-waza, ma-sutemi, yoko-sutemi...
  conjunto       text,                        -- ex.: 1º grupo, 6º grupo, Shinmeisho (cor na roleta)
  ordem          int default 0,
  criada_em      timestamptz default now()
);
create index on tecnicas (modalidade_id, faixa, grupo, ordem);

-- Galerias da academia ligadas a pastas do Google Drive
create table galerias (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  titulo       text not null,
  pasta_url    text not null,
  pasta_id     text not null,
  ordem        int default 0,
  criada_em    timestamptz default now()
);

-- Regras para sugerir graduação: tempo e aulas mínimas em cada faixa
create table regras_graduacao (
  id             uuid primary key default gen_random_uuid(),
  modalidade_id  uuid not null references modalidades(id) on delete cascade,
  faixa          text not null,               -- faixa ATUAL do aluno
  min_aulas      int not null default 40,
  min_meses      int not null default 6,
  idade_minima   int,
  unique (modalidade_id, faixa)
);

-- Plano de aula: blocos (aquecimento, técnica, rola...) e técnicas usadas
create table planos_aula (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  turma_id       uuid references turmas(id) on delete set null,
  data           date,                        -- vazio = modelo para reaproveitar
  titulo         text not null,
  blocos         jsonb default '[]'::jsonb,   -- [{"tipo":"Aquecimento","minutos":10,"texto":"..."}]
  tecnicas       uuid[] default '{}',
  visivel_alunos boolean default true,
  autor_id       uuid references membros(id) on delete set null,
  criado_em      timestamptz default now()
);
create index on planos_aula (turma_id, data);

-- Exame de faixa: notas por item, resultado e (se aprovado) graduação
create table exames_faixa (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  membro_id      uuid not null references membros(id) on delete cascade,
  modalidade_id  uuid not null references modalidades(id) on delete cascade,
  faixa_atual    text,
  faixa_alvo     text not null,
  data           date default current_date,
  itens          jsonb default '[]'::jsonb,   -- [{"grupo":"nage-waza","nome":"...","nota":8}]
  nota_final     numeric(4,1),
  resultado      text check (resultado in ('aprovado','reprovado','pendente')) default 'pendente',
  observacao     text,
  avaliador_id   uuid references membros(id) on delete set null,
  criado_em      timestamptz default now()
);


-- =====================================================================
-- 16. FUNÇÕES DE SEGURANÇA
-- =====================================================================
create or replace function sou_master() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from masters where user_id = auth.uid());
$$;

-- Meu perfil + perfis dos meus dependentes
create or replace function meus_perfis() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from perfis where user_id = auth.uid()
  union
  select r.dependente_id
    from responsaveis r
    join perfis p on p.id = r.responsavel_id
   where p.user_id = auth.uid();
$$;

-- Meus vínculos com academias (e dos meus dependentes)
create or replace function meus_membros() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from membros where perfil_id in (select meus_perfis()) and ativo;
$$;

-- Tenho algum destes papéis nesta academia?
create or replace function tenho_papel(acad uuid, papeis text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or exists (
    select 1 from membros m
    join perfis p on p.id = m.perfil_id
    where m.academia_id = acad
      and p.user_id = auth.uid()
      and m.ativo
      and m.papel = any(papeis)
  );
$$;

-- Atalhos
create or replace function sou_equipe(acad uuid) returns boolean
language sql stable as $$ select tenho_papel(acad, array['admin','professor']); $$;

create or replace function sou_admin(acad uuid) returns boolean
language sql stable as $$ select tenho_papel(acad, array['admin']); $$;

-- Faço parte da academia (eu ou meu dependente)?
create or replace function participo(acad uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_equipe(acad) or exists (
    select 1 from membros where academia_id = acad and id in (select meus_membros())
  );
$$;

-- Descobrir a academia a partir de outros registros
create or replace function acad_turma(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from turmas where id = t;
$$;
create or replace function acad_aula(a uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select t.academia_id from aulas au join turmas t on t.id = au.turma_id where au.id = a;
$$;
create or replace function acad_membro(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from membros where id = m;
$$;
create or replace function acad_evento(e uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from eventos where id = e;
$$;
create or replace function acad_post(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from posts where id = p;
$$;
create or replace function acad_material(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from materiais where id = m;
$$;
create or replace function acad_classe(c uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select academia_id from classes_idade where id = c;
$$;

-- A equipe de alguma academia em que esta pessoa treina?
create or replace function sou_equipe_do_perfil(pf uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or exists (
    select 1 from membros m where m.perfil_id = pf and sou_equipe(m.academia_id)
  );
$$;

-- Este material foi liberado para mim (ou meu dependente)?
create or replace function material_liberado(mat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from material_destinos d
      join materiais ma on ma.id = d.material_id
      join membros m    on m.academia_id = ma.academia_id
                       and m.id in (select meus_membros())
     where d.material_id = mat
       and (
            (d.alvo = 'academia'   and d.alvo_id = ma.academia_id)
         or (d.alvo = 'aluno'      and d.alvo_id = m.id)
         or (d.alvo = 'turma'      and exists (select 1 from matriculas mt
                                               where mt.membro_id = m.id and mt.turma_id = d.alvo_id
                                                 and mt.status = 'ativa'))
         or (d.alvo = 'modalidade' and exists (select 1 from matriculas mt
                                               join turmas t on t.id = mt.turma_id
                                               where mt.membro_id = m.id and t.modalidade_id = d.alvo_id
                                                 and mt.status = 'ativa'))
       )
  );
$$;


-- Técnica liberada para mim? Equipe vê tudo. Aluno vê as faixas até a
-- próxima da dele (se a academia usar o modo progressivo).
create or replace function tecnica_liberada(t_acad uuid, t_mod uuid, t_faixa text) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_equipe(t_acad) or (
    participo(t_acad) and (
      t_faixa is null
      or not coalesce((select tecnicas_progressivas from academias where id = t_acad), true)
      or exists (
        select 1
          from modalidades mo
          join lateral (
            select g.faixa from graduacoes g
              join membros m on m.id = g.membro_id
             where m.id in (select meus_membros()) and g.modalidade_id = t_mod
             order by g.data desc limit 1
          ) minha on true
         where mo.id = t_mod
           and array_position(mo.graduacoes, t_faixa) <= coalesce(array_position(mo.graduacoes, minha.faixa), 1) + 1
      )
      -- sem graduação registrada: vê a 1ª e a 2ª faixa
      or (not exists (select 1 from graduacoes g join membros m on m.id = g.membro_id
                       where m.id in (select meus_membros()) and g.modalidade_id = t_mod)
          and array_position((select graduacoes from modalidades where id = t_mod), t_faixa) <= 2)
    )
  );
$$;

-- Ranking de hierarquia: faixa e grau primeiro, depois o total de aulas.
-- Todo mundo da academia vê (disputa sadia), mas só nome, faixa e aulas.
create or replace function ranking_hierarquia(p_acad uuid, p_modalidade uuid)
returns table (membro_id uuid, nome text, apelido text, foto_url text, faixa text, grau int,
               cor_faixa text, total_aulas int, posicao bigint)
language sql stable security definer set search_path = public as $$
  with ult as (
    select distinct on (g.membro_id) g.membro_id, g.faixa, g.grau
      from graduacoes g where g.modalidade_id = p_modalidade
     order by g.membro_id, g.data desc
  ), base as (
    select m.id, pf.nome, pf.apelido, pf.foto_url, u.faixa, coalesce(u.grau, 0) as grau,
           mo.cores_graduacoes[array_position(mo.graduacoes, u.faixa)] as cor,
           coalesce(array_position(mo.graduacoes, u.faixa), 0) as nivel,
           (select count(*) from presencas p join aulas a on a.id = p.aula_id
              join turmas t on t.id = a.turma_id
             where p.membro_id = m.id and t.modalidade_id = p_modalidade)::int as aulas
      from membros m
      join perfis pf      on pf.id = m.perfil_id
      join modalidades mo on mo.id = p_modalidade
      left join ult u     on u.membro_id = m.id
     where m.academia_id = p_acad and m.ativo and m.papel = 'aluno'
       and participo(p_acad)
       and (u.faixa is not null or exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                            where mt.membro_id = m.id and t.modalidade_id = p_modalidade
                                              and mt.status = 'ativa'))
  )
  select id, nome, apelido, foto_url, faixa, grau, cor, aulas,
         row_number() over (order by nivel desc, grau desc, aulas desc, nome)
    from base
   order by 9;
$$;

-- Copiar técnicas de uma modalidade para outra (ex.: do Dojô para o projeto
-- social). Só funciona se você for admin das duas academias.
create or replace function copiar_tecnicas(p_origem uuid, p_destino uuid, p_substituir boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare v_ao uuid; v_ad uuid; v_n int;
begin
  select academia_id into v_ao from modalidades where id = p_origem;
  select academia_id into v_ad from modalidades where id = p_destino;
  if not (sou_admin(v_ao) and sou_admin(v_ad)) then raise exception 'Você precisa ser admin das duas academias.'; end if;
  if p_substituir then delete from tecnicas where modalidade_id = p_destino; end if;
  insert into tecnicas (academia_id, modalidade_id, faixa, grupo, nome, nome_original, descricao, video_url,
                        imagem_url, classificacao, conjunto, ordem)
  select v_ad, p_destino, faixa, grupo, nome, nome_original, descricao, video_url, imagem_url, classificacao, conjunto, ordem
    from tecnicas where modalidade_id = p_origem;
  get diagnostics v_n = row_count;
  return v_n;
end $$;


-- =====================================================================
-- VIEWS (consultas prontas)
-- security_invoker = respeitam as regras de acesso de quem consulta
-- =====================================================================

-- Faixa etária (para filtros, ranking e estatísticas)
create or replace function faixa_etaria(nasc date) returns text
language sql immutable as $$
  select case
    when nasc is null then 'Sem data'
    when extract(year from age(nasc)) <= 12 then 'Kids (até 12)'
    when extract(year from age(nasc)) <= 17 then 'Adolescentes (13–17)'
    when extract(year from age(nasc)) <= 29 then 'Adultos (18–29)'
    when extract(year from age(nasc)) <= 39 then 'Adultos (30–39)'
    else 'Master (40+)'
  end;
$$;

-- Base da frequência: uma linha por aluno x aula que ele DEVERIA ter feito
-- (aulas da turma dele, desde a matrícula, sem as canceladas).
create view frequencia_aulas with (security_invoker = true) as
select
  t.academia_id,
  t.modalidade_id,
  mt.turma_id,
  mt.membro_id,
  a.id   as aula_id,
  a.data,
  exists (select 1 from presencas p
           where p.aula_id = a.id and p.membro_id = mt.membro_id)          as presente,
  exists (select 1 from ausencias j
           where j.membro_id = mt.membro_id and j.status = 'justificada'
             and a.data between j.de and j.ate)                         as justificada
from matriculas mt
join turmas t on t.id = mt.turma_id
join aulas a  on a.turma_id = mt.turma_id
             and a.status <> 'cancelada'
             and a.data >= mt.desde
             and (mt.ate is null or a.data <= mt.ate)
             and a.data <= current_date;

-- Ranking de um período qualquer (semana, mês, ano, tudo), com filtros.
-- Traz três posições: por quantidade, por porcentagem e por faixa etária.
-- Ex.: select * from ranking_periodo('<academia>', '2026-11-01', '2026-11-30');
create or replace function ranking_periodo(
  p_acad uuid, p_de date, p_ate date,
  p_modalidade uuid default null, p_turma uuid default null
) returns table (
  membro_id uuid, nome text, apelido text, foto_url text, cor_faixa text, grau int,
  idade int, faixa_etaria text, sexo text,
  aulas_possiveis int, presencas int, faltas_justificadas int, pct numeric,
  posicao_quantidade bigint, posicao_percentual bigint, posicao_faixa_etaria bigint
)
-- security definer: todo aluno da academia vê o ranking completo
language sql stable security definer set search_path = public as $$
  with agg as (
    select f.membro_id,
           count(*) filter (where f.presente or not f.justificada)::int as possiveis,
           count(*) filter (where f.presente)::int                       as pres,
           count(*) filter (where f.justificada and not f.presente)::int as just
      from frequencia_aulas f
     where f.academia_id = p_acad
       and participo(p_acad)
       and f.data between p_de and p_ate
       and (p_modalidade is null or f.modalidade_id = p_modalidade)
       and (p_turma is null or f.turma_id = p_turma)
     group by f.membro_id
  ), calc as (
    select a.*, round(100.0 * a.pres / nullif(a.possiveis, 0), 1) as pct_calc,
           pf.nome, pf.apelido, pf.foto_url, pf.sexo,
           extract(year from age(pf.nascimento))::int as idade_calc,
           faixa_etaria(pf.nascimento) as faixa,
           g.cor_faixa, g.grau
      from agg a
      join membros m on m.id = a.membro_id
      join perfis pf on pf.id = m.perfil_id
      left join lateral (
        select gr.grau, mo.cores_graduacoes[array_position(mo.graduacoes, gr.faixa)] as cor_faixa
          from graduacoes gr join modalidades mo on mo.id = gr.modalidade_id
         where gr.membro_id = a.membro_id
           and (p_modalidade is null or gr.modalidade_id = p_modalidade)
         order by gr.data desc limit 1
      ) g on true
  )
  select c.membro_id, c.nome, c.apelido, c.foto_url, c.cor_faixa, c.grau,
         c.idade_calc, c.faixa, c.sexo,
         c.possiveis, c.pres, c.just, c.pct_calc,
         dense_rank() over (order by c.pres desc),
         dense_rank() over (order by c.pct_calc desc nulls last),
         dense_rank() over (partition by c.faixa order by c.pct_calc desc nulls last)
    from calc c
   order by c.pct_calc desc nulls last, c.pres desc, c.nome;
$$;

-- Estatística de frequência por faixa etária (quem mais falta?)
-- Ex.: select * from estatisticas_frequencia('<academia>', current_date - 30, current_date);
create or replace function estatisticas_frequencia(
  p_acad uuid, p_de date, p_ate date, p_modalidade uuid default null
) returns table (
  faixa_etaria text, alunos bigint, aulas_possiveis bigint, presencas bigint,
  faltas bigint, faltas_justificadas bigint, pct_presenca numeric
)
language sql stable as $$
  select faixa_etaria(pf.nascimento),
         count(distinct f.membro_id),
         count(*) filter (where f.presente or not f.justificada),
         count(*) filter (where f.presente),
         count(*) filter (where not f.presente and not f.justificada),
         count(*) filter (where not f.presente and f.justificada),
         round(100.0 * count(*) filter (where f.presente)
               / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1)
    from frequencia_aulas f
    join membros m on m.id = f.membro_id
    join perfis pf on pf.id = m.perfil_id
   where f.academia_id = p_acad
     and f.data between p_de and p_ate
     and (p_modalidade is null or f.modalidade_id = p_modalidade)
   group by 1
   order by 1;
$$;

-- Ranking mensal com empate: 1º, 1º, 2º, 3º...
create view ranking_mensal with (security_invoker = true) as
select
  t.academia_id,
  t.modalidade_id,
  date_trunc('month', a.data)::date as mes,
  p.membro_id,
  count(*) as aulas,
  dense_rank() over (
    partition by t.academia_id, t.modalidade_id, date_trunc('month', a.data)
    order by count(*) desc
  ) as posicao
from presencas p
join aulas a  on a.id = p.aula_id
join turmas t on t.id = a.turma_id
where a.status <> 'cancelada'
group by t.academia_id, t.modalidade_id, date_trunc('month', a.data), p.membro_id;

-- Ranking mensal por turma (separa kids de adultos)
create view ranking_turma with (security_invoker = true) as
select
  t.academia_id,
  a.turma_id,
  date_trunc('month', a.data)::date as mes,
  p.membro_id,
  count(*) as aulas,
  dense_rank() over (
    partition by a.turma_id, date_trunc('month', a.data)
    order by count(*) desc
  ) as posicao
from presencas p
join aulas a  on a.id = p.aula_id
join turmas t on t.id = a.turma_id
where a.status <> 'cancelada'
group by t.academia_id, a.turma_id, date_trunc('month', a.data), p.membro_id;

-- Pontualidade: quem chega atrasado com frequência
create view pontualidade with (security_invoker = true) as
select
  t.academia_id,
  p.membro_id,
  count(*) as presencas,
  count(*) filter (where p.atraso_min > ac.tolerancia_atraso_min) as atrasos,
  round(avg(p.atraso_min) filter (where p.atraso_min > 0), 1)     as atraso_medio_min
from presencas p
join aulas a      on a.id = p.aula_id
join turmas t     on t.id = a.turma_id
join academias ac on ac.id = t.academia_id
group by t.academia_id, p.membro_id;

-- Última presença de cada aluno (base do alerta "sumiu")
create view ultima_presenca with (security_invoker = true) as
select m.id as membro_id, m.academia_id, max(a.data) as ultima_aula
from membros m
left join presencas p on p.membro_id = m.id
left join aulas a     on a.id = p.aula_id
where m.papel = 'aluno' and m.ativo
group by m.id, m.academia_id;

-- Próximos aniversários por turma (hoje conta; 29/02 vira 28/02 em ano comum)
create view proximos_aniversarios with (security_invoker = true) as
select
  m.academia_id,
  mt.turma_id,
  m.id as membro_id,
  pf.nome,
  pf.apelido,
  pf.nascimento,
  (pf.nascimento + make_interval(
      years => extract(year from age(current_date - 1, pf.nascimento))::int + 1
  ))::date as proximo_aniversario,
  extract(year from age(current_date - 1, pf.nascimento))::int + 1 as vai_fazer
from perfis pf
join membros m     on m.perfil_id = pf.id and m.ativo
join matriculas mt on mt.membro_id = m.id and mt.status = 'ativa'
where pf.nascimento is not null;

-- Ficha de atleta: idade de campeonato, último peso, classe e categoria
create view atletas_categoria with (security_invoker = true) as
select
  m.id            as membro_id,
  m.academia_id,
  mm.modalidade_id,
  pf.nome,
  pf.sexo,
  pf.nascimento,
  extract(year from current_date)::int - extract(year from pf.nascimento)::int as idade_campeonato,
  ult.peso_kg,
  ult.data        as pesado_em,
  cl.nome         as classe,
  cp.nome         as categoria_peso
from membros m
join perfis pf on pf.id = m.perfil_id
join (select distinct mt.membro_id, t.modalidade_id
        from matriculas mt join turmas t on t.id = mt.turma_id
       where mt.status = 'ativa') mm on mm.membro_id = m.id
left join lateral (
  select md.peso_kg, md.data from medidas md
   where md.perfil_id = pf.id and md.peso_kg is not null
   order by md.data desc limit 1
) ult on true
left join lateral (
  select c.id, c.nome from classes_idade c
   where c.modalidade_id = mm.modalidade_id
     and extract(year from current_date)::int - extract(year from pf.nascimento)::int
         between c.idade_min and coalesce(c.idade_max, 999)
   order by c.idade_min desc limit 1
) cl on true
left join lateral (
  select k.nome from categorias_peso k
   where k.classe_id = cl.id
     and k.sexo in (pf.sexo, 'misto')
     and (k.limite_kg is null or ult.peso_kg <= k.limite_kg)
   order by k.limite_kg asc nulls last limit 1
) cp on true
where m.papel = 'aluno' and m.ativo;

-- Dias úteis (seg a sex) entre duas datas, sem contar a primeira
create or replace function dias_uteis_entre(d1 date, d2 date) returns int
language sql immutable as $$
  select count(*)::int from generate_series(d1 + 1, d2, interval '1 day') g
   where extract(dow from g) not in (0, 6);
$$;

-- Cobranças com atraso, multa e juros calculados até hoje
create view cobrancas_situacao with (security_invoker = true) as
select c.*,
       case when c.status = 'aberta' and c.vencimento < current_date then
         case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
              else current_date - c.vencimento end
       else 0 end                                                     as dias_atraso,
       (c.status = 'aberta' and c.vencimento < current_date)            as atrasada,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.multa_pct / 100, 2) else 0 end      as multa,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.juros_mes_pct / 100 / 30 *
                       case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
                            else current_date - c.vencimento end, 2)
            else 0 end                                                  as juros
  from cobrancas c join academias ac on ac.id = c.academia_id;

-- Valor total atualizado (valor + multa + juros) — calculado à parte para ficar legível
create view cobrancas_atualizadas with (security_invoker = true) as
select cs.*, cs.valor + cs.multa + cs.juros as total_atualizado
  from cobrancas_situacao cs;

-- Sugestão de graduação: quem já cumpriu tempo e aulas na faixa atual
create view sugestoes_graduacao with (security_invoker = true) as
with ultima as (
  select distinct on (g.membro_id, g.modalidade_id)
         g.membro_id, g.modalidade_id, g.faixa, g.grau, g.data
    from graduacoes g
   order by g.membro_id, g.modalidade_id, g.data desc
)
select m.academia_id, u.membro_id, u.modalidade_id, mo.nome as modalidade,
       pf.nome, pf.apelido, pf.foto_url, u.faixa, u.grau, u.data as desde,
       mo.graduacoes[array_position(mo.graduacoes, u.faixa) + 1] as proxima_faixa,
       r.min_aulas, r.min_meses,
       (select count(*) from presencas p join aulas a on a.id = p.aula_id
          join turmas t on t.id = a.turma_id
         where p.membro_id = u.membro_id and t.modalidade_id = u.modalidade_id
           and a.data >= u.data)::int as aulas_na_faixa,
       (extract(year from age(current_date, u.data)) * 12
        + extract(month from age(current_date, u.data)))::int as meses_na_faixa
  from ultima u
  join membros m      on m.id = u.membro_id and m.ativo
  join perfis pf      on pf.id = m.perfil_id
  join modalidades mo on mo.id = u.modalidade_id
  join regras_graduacao r on r.modalidade_id = u.modalidade_id and r.faixa = u.faixa
 where mo.graduacoes[array_position(mo.graduacoes, u.faixa) + 1] is not null
   and (r.idade_minima is null or extract(year from age(pf.nascimento)) >= r.idade_minima)
   and (select count(*) from presencas p join aulas a on a.id = p.aula_id
          join turmas t on t.id = a.turma_id
         where p.membro_id = u.membro_id and t.modalidade_id = u.modalidade_id
           and a.data >= u.data) >= r.min_aulas
   and age(current_date, u.data) >= make_interval(months => r.min_meses);

-- Painel geral de alunos: tudo numa tabela para filtrar, ordenar e
-- chamar no WhatsApp direto (whatsapp = do aluno ou do responsável).
create view painel_alunos with (security_invoker = true) as
select
  m.id                as membro_id,
  m.academia_id,
  pf.id               as perfil_id,
  pf.nome,
  pf.apelido,
  m.apelido_interno,
  pf.foto_url,
  pf.sexo,
  pf.nascimento,
  extract(year from age(pf.nascimento))::int as idade,
  extract(year from current_date)::int - extract(year from pf.nascimento)::int as idade_campeonato,
  faixa_etaria(pf.nascimento) as faixa_etaria,
  coalesce(pf.telefone, resp.telefone) as whatsapp,
  resp.nome           as responsavel,
  m.ativo,
  m.entrou_em         as aluno_desde,
  m.saiu_em,
  m.motivo_saida,
  tur.turmas,
  tur.modalidades,
  grad.faixa,
  grad.grau,
  grad.cor_faixa,                               -- cor da moldura da foto
  grad.modalidade     as faixa_modalidade,
  up.ultima_aula,
  current_date - up.ultima_aula as dias_sem_vir,
  fr.pct_30d          as frequencia_30d,
  exists (select 1 from ausencias j
           where j.membro_id = m.id and j.status <> 'nao_justificada'
             and current_date between j.de and j.ate)                   as afastado,
  (select count(*) from pendencias pe
    where pe.membro_id = m.id and pe.status <> 'resolvida')             as pendencias_abertas,
  pf.ultimo_acesso,
  (pf.user_id is not null) as tem_login,
  cob.em_aberto       as mensalidades_em_aberto,
  cob.atrasadas       as mensalidades_atrasadas,
  cob.debito          as debito_atualizado,             -- soma com multa e juros
  (pf.boas_vindas_em is null) as nunca_entrou,
  exists (select 1 from carteirinhas c
           where c.membro_id = m.id and c.tipo = 'academia' and c.ativa) as carteirinha_ok
from membros m
join perfis pf on pf.id = m.perfil_id
left join lateral (
  select p2.nome, p2.telefone
    from responsaveis r join perfis p2 on p2.id = r.responsavel_id
   where r.dependente_id = pf.id
   order by r.principal desc limit 1
) resp on true
left join lateral (
  select array_agg(t.nome order by t.nome)  as turmas,
         array_agg(distinct mo.nome)        as modalidades
    from matriculas mt
    join turmas t       on t.id = mt.turma_id
    join modalidades mo on mo.id = t.modalidade_id
   where mt.membro_id = m.id and mt.status = 'ativa'
) tur on true
left join lateral (
  select g.faixa, g.grau, mo.nome as modalidade,
         mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)] as cor_faixa
    from graduacoes g join modalidades mo on mo.id = g.modalidade_id
   where g.membro_id = m.id
   order by g.data desc limit 1
) grad on true
left join lateral (
  select max(a.data) as ultima_aula
    from presencas p join aulas a on a.id = p.aula_id
   where p.membro_id = m.id
) up on true
left join lateral (
  select round(100.0 * count(*) filter (where f.presente)
               / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1) as pct_30d
    from frequencia_aulas f
   where f.membro_id = m.id and f.data > current_date - 30
) fr on true
left join lateral (
  select count(*) filter (where c.status = 'aberta')                              as em_aberto,
         count(*) filter (where c.status = 'aberta' and c.vencimento < current_date) as atrasadas,
         coalesce(sum(c.total_atualizado) filter (where c.atrasada), 0)              as debito
    from cobrancas_atualizadas c where c.membro_id = m.id
) cob on true
where m.papel = 'aluno';

-- Números gerais da academia (cards do topo do painel)
create view resumo_academia with (security_invoker = true) as
select
  a.id as academia_id,
  count(m.id) filter (where m.ativo)                                   as alunos_ativos,
  count(m.id) filter (where not m.ativo)                               as alunos_inativos,
  count(m.id) filter (where m.ativo and m.entrou_em >= date_trunc('month', current_date)) as novos_no_mes,
  count(m.id) filter (where m.saiu_em >= date_trunc('month', current_date))               as saidas_no_mes,
  count(m.id) filter (where m.ativo and pf.sexo = 'M')                 as masculino,
  count(m.id) filter (where m.ativo and pf.sexo = 'F')                 as feminino,
  count(m.id) filter (where m.ativo and extract(year from age(pf.nascimento)) <= 17) as menores,
  round(avg(extract(year from age(pf.nascimento))) filter (where m.ativo), 1) as idade_media,
  count(m.id) filter (where m.ativo and pf.user_id is null
                      and not exists (select 1 from responsaveis r where r.dependente_id = pf.id)) as sem_login
from academias a
left join membros m on m.academia_id = a.id and m.papel = 'aluno'
left join perfis pf on pf.id = m.perfil_id
group by a.id;

-- Ficha do campeonato: tudo que o professor precisa na pesagem
-- (o site transforma em PDF/imagem para imprimir ou mandar no grupo)
create view ficha_campeonato with (security_invoker = true) as
select
  e.id            as evento_id,
  e.academia_id,
  e.titulo        as evento,
  e.inicio        as data_evento,
  i.id            as inscricao_id,
  m.id            as membro_id,
  pf.nome,
  pf.foto_url,
  pf.sexo,
  pf.nascimento,
  extract(year from e.inicio)::int - extract(year from pf.nascimento)::int as idade_campeonato,
  coalesce(pf.telefone, resp.telefone) as whatsapp,
  i.faixa,
  i.classe,
  i.categoria_peso,
  (select md.peso_kg from medidas md where md.perfil_id = pf.id and md.peso_kg is not null
    order by md.data desc limit 1)        as ultimo_peso,
  (select md.data from medidas md where md.perfil_id = pf.id and md.peso_kg is not null
    order by md.data desc limit 1)        as pesado_em,
  i.peso_inscricao,
  i.peso_pesagem,
  i.pesagem_ok,
  i.area,
  i.horario_luta,
  i.resultado,
  cf.entidade     as federacao,
  cf.numero       as numero_federacao,
  cf.valida_ate   as federacao_valida_ate,
  cf.imagem_url   as carteirinha_federacao_url,
  (cf.id is not null and (cf.valida_ate is null or cf.valida_ate >= e.inicio::date))
                  as carteirinha_ok,
  ca.imagem_url   as carteirinha_academia_url,
  pend.qtd        as pendencias_abertas,
  lim.limite_kg   as limite_categoria_kg,
  -- Checklist: o que falta para o atleta estar pronto
  array_remove(array[
    case when e.tipo = 'campeonato'
          and not (cf.id is not null and (cf.valida_ate is null or cf.valida_ate >= e.inicio::date))
         then 'carteirinha' end,
    case when i.pesagem_ok is not true
          and (ult.peso_kg is null or ult.data < least(e.inicio::date, current_date) - 30)
         then 'peso desatualizado' end,
    case when i.pesagem_ok is not true
          and lim.limite_kg is not null and ult.peso_kg > lim.limite_kg
         then 'acima do peso' end,
    case when pend.docs > 0 then 'documento' end,
    case when i.classe is null or i.categoria_peso is null then 'categoria' end
  ], null)        as faltando,
  i.observacao
from inscricoes_evento i
join eventos e  on e.id = i.evento_id
join membros m  on m.id = i.membro_id
join perfis pf  on pf.id = m.perfil_id
left join lateral (
  select p2.telefone from responsaveis r join perfis p2 on p2.id = r.responsavel_id
   where r.dependente_id = pf.id order by r.principal desc limit 1
) resp on true
left join lateral (
  select * from carteirinhas c
   where c.membro_id = m.id and c.tipo = 'federacao' and c.ativa
   order by c.ano desc limit 1
) cf on true
left join lateral (
  select * from carteirinhas c
   where c.membro_id = m.id and c.tipo = 'academia' and c.ativa
   order by c.ano desc limit 1
) ca on true
left join lateral (
  select md.peso_kg, md.data from medidas md
   where md.perfil_id = pf.id and md.peso_kg is not null
   order by md.data desc limit 1
) ult on true
left join lateral (
  select k.limite_kg
    from categorias_peso k join classes_idade c on c.id = k.classe_id
   where c.academia_id = e.academia_id
     and (e.modalidade_id is null or c.modalidade_id = e.modalidade_id)
     and c.nome = i.classe and k.nome = i.categoria_peso
   limit 1
) lim on true
left join lateral (
  select count(*) as qtd,
         count(*) filter (where pe.tipo in ('documento','carteirinha')) as docs
    from pendencias pe
   where pe.membro_id = m.id and pe.status <> 'resolvida'
     and (pe.evento_id is null or pe.evento_id = e.id)
) pend on true;

-- Checklist do campeonato: "4 de 5 atletas prontos"
create view checklist_campeonato with (security_invoker = true) as
select
  f.evento_id,
  f.academia_id,
  f.evento,
  f.data_evento,
  count(*)                                              as atletas,
  count(*) filter (where cardinality(f.faltando) = 0)   as prontos,
  round(100.0 * count(*) filter (where cardinality(f.faltando) = 0) / count(*)) as pct_prontos,
  count(*) filter (where 'carteirinha'        = any(f.faltando)) as sem_carteirinha,
  count(*) filter (where 'peso desatualizado' = any(f.faltando)) as peso_desatualizado,
  count(*) filter (where 'acima do peso'      = any(f.faltando)) as acima_do_peso,
  count(*) filter (where 'documento'          = any(f.faltando)) as com_documento_pendente
from ficha_campeonato f
group by f.evento_id, f.academia_id, f.evento, f.data_evento;

-- Histórico de ausências e faltas por ano (ajuda a avaliar graduação)
create view historico_ausencias with (security_invoker = true) as
with freq as (
  select f.membro_id, extract(year from f.data)::int as ano,
         count(*) filter (where f.presente)                        as presencas,
         count(*) filter (where not f.presente and f.justificada)  as faltas_justificadas,
         count(*) filter (where not f.presente and not f.justificada) as faltas,
         count(*) filter (where f.presente or not f.justificada)   as aulas_possiveis
    from frequencia_aulas f
   group by 1, 2
), avis as (
  select a.membro_id, extract(year from a.de)::int as ano,
         count(*) filter (where a.status = 'justificada')     as avisos_justificados,
         count(*) filter (where a.status = 'nao_justificada') as avisos_nao_justificados,
         count(*) filter (where a.status = 'pendente')        as avisos_pendentes
    from ausencias a
   group by 1, 2
)
select coalesce(fr.membro_id, av.membro_id) as membro_id,
       m.academia_id,
       coalesce(fr.ano, av.ano)             as ano,
       coalesce(fr.aulas_possiveis, 0)      as aulas_possiveis,
       coalesce(fr.presencas, 0)            as presencas,
       coalesce(fr.faltas, 0)               as faltas,
       coalesce(fr.faltas_justificadas, 0)  as faltas_justificadas,
       round(100.0 * fr.presencas / nullif(fr.aulas_possiveis, 0), 1) as pct_presenca,
       coalesce(av.avisos_justificados, 0)     as avisos_justificados,
       coalesce(av.avisos_nao_justificados, 0) as avisos_nao_justificados,
       coalesce(av.avisos_pendentes, 0)        as avisos_pendentes
  from freq fr
  full join avis av on av.membro_id = fr.membro_id and av.ano = fr.ano
  join membros m on m.id = coalesce(fr.membro_id, av.membro_id);

-- Tela da chamada: tudo que o professor precisa ver ao lado de cada nome
-- (pendências, ausência avisada, aniversário, mensalidade, carteirinha, peso)
-- Ex.: select * from alertas_chamada('<turma>');
create or replace function alertas_chamada(p_turma uuid, p_data date default current_date)
returns table (membro_id uuid, nome text, foto_url text, faixa text, grau int,
               cor_faixa text, alertas jsonb)
language sql stable as $$
  select pa.membro_id, coalesce(pa.apelido, pa.nome), pa.foto_url, pa.faixa, pa.grau,
         pa.cor_faixa,
         coalesce((
           select jsonb_agg(x.alerta) from (
             -- pendências abertas
             select jsonb_build_object('tipo', 'pendencia',
                      'icone', case when pe.status = 'respondida' then '📨' else '📌' end,
                      'texto', pe.titulo, 'prazo', pe.prazo, 'status', pe.status,
                      'so_equipe', not pe.visivel_aluno) as alerta
               from pendencias pe
              where pe.membro_id = pa.membro_id and pe.status <> 'resolvida'
                and pe.mostrar_na_chamada
             union all
             -- ausência avisada para hoje
             select jsonb_build_object('tipo', 'ausencia', 'icone', '🙋',
                      'texto', 'Avisou ausência: ' || au.motivo, 'status', au.status)
               from ausencias au
              where au.membro_id = pa.membro_id and p_data between au.de and au.ate
             union all
             -- aniversário hoje ou nos próximos 7 dias
             select jsonb_build_object('tipo', 'aniversario', 'icone', '🎂',
                      'texto', case when an.proximo_aniversario = p_data then 'Aniversário hoje!'
                                    else 'Aniversário em ' || to_char(an.proximo_aniversario, 'DD/MM') end)
               from proximos_aniversarios an
              where an.membro_id = pa.membro_id and an.turma_id = p_turma
                and an.proximo_aniversario between p_data and p_data + 7
             union all
             -- mensalidade atrasada
             select jsonb_build_object('tipo', 'mensalidade', 'icone', '💳',
                      'texto', pa.mensalidades_atrasadas || ' mensalidade(s) atrasada(s)', 'so_equipe', true)
              where pa.mensalidades_atrasadas > 0
             union all
             -- peso desatualizado (mais de 30 dias) para quem está inscrito em campeonato futuro
             select jsonb_build_object('tipo', 'peso', 'icone', '⚖️',
                      'texto', 'Atualizar peso para o ' || e.titulo)
               from inscricoes_evento i join eventos e on e.id = i.evento_id
              where i.membro_id = pa.membro_id and e.inicio > now()
                and not exists (select 1 from medidas md
                                 where md.perfil_id = pa.perfil_id and md.data > p_data - 30)
           ) x
         ), '[]'::jsonb)
    from painel_alunos pa
    join matriculas mt on mt.membro_id = pa.membro_id and mt.turma_id = p_turma
                      and mt.status = 'ativa'
   order by coalesce(pa.apelido, pa.nome);
$$;

-- Lotação das turmas (pública: mostra "turma cheia" no cadastro)
create view turmas_vagas as
select t.id as turma_id, t.academia_id, t.vagas,
       (select count(*) from matriculas mt where mt.turma_id = t.id and mt.status = 'ativa') as ocupadas,
       (select count(*) from lista_espera le where le.turma_id = t.id and le.status = 'aguardando') as na_espera,
       t.vagas is not null
         and (select count(*) from matriculas mt where mt.turma_id = t.id and mt.status = 'ativa') >= t.vagas as lotada
  from turmas t
 where t.ativa;

-- Feed pronto para mostrar (todo mundo da academia vê nomes e fotos dos posts)
create view feed_posts as
select p.id, p.academia_id, p.autor_id, p.legenda, p.oculto, p.criado_em,
       pf.nome as autor_nome, pf.apelido as autor_apelido, pf.foto_url as autor_foto,
       coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'url', m.url, 'ordem', m.ordem) order by m.ordem)
                   from post_midias m where m.post_id = p.id), '[]'::jsonb) as midias,
       coalesce((select array_agg(c.membro_id) from curtidas c where c.post_id = p.id), '{}') as curtidas,
       coalesce((select array_agg(coalesce(px.apelido, px.nome))
                   from post_marcacoes pm join membros mx on mx.id = pm.membro_id
                   join perfis px on px.id = mx.perfil_id
                  where pm.post_id = p.id), '{}') as marcados
  from posts p
  join membros am on am.id = p.autor_id
  join perfis pf on pf.id = am.perfil_id
 where participo(p.academia_id)
   and (not p.oculto or sou_equipe(p.academia_id));

-- Colegas de academia (nome e apelido) para marcar nas fotos
create view colegas as
select m.id as membro_id, m.academia_id, pf.nome, pf.apelido, pf.foto_url
  from membros m join perfis pf on pf.id = m.perfil_id
 where m.ativo and m.papel = 'aluno' and participo(m.academia_id);

-- Professores para a página pública (só dados públicos, sem login)
create view professores_publicos as
select
  pm.modalidade_id,
  mo.academia_id,
  m.id as membro_id,
  coalesce(pf.apelido, pf.nome) as nome,
  pf.foto_url,
  pm.whatsapp_publico,
  pm.bio,
  pm.graduacao
from professores_modalidades pm
join membros m      on m.id = pm.membro_id and m.ativo
join perfis pf      on pf.id = m.perfil_id
join modalidades mo on mo.id = pm.modalidade_id and mo.ativa;

-- Diretório/mapa da página geral (só academias que aceitaram aparecer)
create view diretorio_academias as
select id, slug, dominio, nome, slogan, logo_url, cores, cidade,
       latitude, longitude, maps_url, whatsapp, instagram,
       (select array_agg(nome order by ordem) from modalidades
         where academia_id = academias.id and ativa) as modalidades
from academias
where ativa and no_diretorio;


-- =====================================================================
-- 17. CHECK-IN PELO QR FIXO
-- O site lê o QR da parede e chama: select fazer_checkin(token, lat, lng)
-- Confere login, distância da academia e se há aula do aluno agora.
-- =====================================================================
create or replace function fazer_checkin(p_token text, p_lat double precision, p_lng double precision)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_acad    academias%rowtype;
  v_agora   timestamp := (now() at time zone 'America/Sao_Paulo');
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dist    double precision;
  v_membro  uuid;
  v_h       record;
  v_aula    uuid;
  v_status  text;
  v_atraso  int;
begin
  select * into v_acad from academias where qr_fixo_token = p_token and ativa;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'QR Code inválido.');
  end if;

  -- Distância até a academia (fórmula de Haversine, em metros)
  if v_acad.latitude is not null then
    if p_lat is null or p_lng is null then
      return jsonb_build_object('ok', false, 'erro', 'Ative a localização do celular.');
    end if;
    v_dist := 6371000 * 2 * asin(sqrt(
      power(sin(radians(p_lat - v_acad.latitude) / 2), 2) +
      cos(radians(v_acad.latitude)) * cos(radians(p_lat)) *
      power(sin(radians(p_lng - v_acad.longitude) / 2), 2)));
    if v_dist > v_acad.checkin_raio_m then
      return jsonb_build_object('ok', false, 'erro', 'Você precisa estar na academia.');
    end if;
  end if;

  select m.id into v_membro
    from membros m join perfis p on p.id = m.perfil_id
   where p.user_id = auth.uid() and m.academia_id = v_acad.id
     and m.papel = 'aluno' and m.ativo
   limit 1;
  if v_membro is null then
    return jsonb_build_object('ok', false, 'erro', 'Você não está cadastrado como aluno aqui.');
  end if;

  -- Aula da turma do aluno acontecendo agora (ou começando em breve)
  select h.id, h.turma_id, h.hora_inicio, h.hora_fim, h.tipo_treino, t.nome as turma
    into v_h
    from horarios h
    join matriculas mt on mt.turma_id = h.turma_id and mt.membro_id = v_membro
                      and mt.status = 'ativa'
    join turmas t on t.id = h.turma_id and t.ativa
   where h.dia_semana = extract(dow from v_hoje)::int
     and v_hoje >= h.vale_de
     and (h.vale_ate is null or v_hoje <= h.vale_ate)
     and v_agora::time between h.hora_inicio - make_interval(mins => v_acad.checkin_antes_min)
                           and h.hora_fim
   order by h.hora_inicio
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Nenhuma aula sua neste horário.');
  end if;

  -- Cria a aula do dia (se ainda não existe) e pega o id
  insert into aulas (turma_id, horario_id, data, hora_inicio, hora_fim, tipo_treino)
  values (v_h.turma_id, v_h.id, v_hoje, v_h.hora_inicio, v_h.hora_fim, v_h.tipo_treino)
  on conflict (turma_id, data, hora_inicio) do update set turma_id = excluded.turma_id
  returning id, status into v_aula, v_status;

  if v_status = 'cancelada' then
    return jsonb_build_object('ok', false, 'erro', 'Esta aula foi cancelada.');
  end if;

  v_atraso := greatest(0, floor(extract(epoch from (v_agora::time - v_h.hora_inicio)) / 60))::int;

  insert into presencas (aula_id, membro_id, metodo, chegou_em, atraso_min)
  values (v_aula, v_membro, 'qr_fixo', now(), v_atraso)
  on conflict (aula_id, membro_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'turma', v_h.turma,
    'atraso_min', v_atraso,
    'atrasado', v_atraso > v_acad.tolerancia_atraso_min,
    -- aviso suave: não bloqueia, só informa
    'mensalidades_atrasadas', (select count(*) from cobrancas c
                                where c.membro_id = v_membro and c.status = 'aberta'
                                  and c.vencimento < v_hoje),
    'aviso_financeiro', (select count(*) from cobrancas c
                          where c.membro_id = v_membro and c.status = 'aberta'
                            and c.vencimento < v_hoje) >= v_acad.alerta_mensalidades_atrasadas
  );
end $$;


-- =====================================================================
-- 17a. PENDÊNCIAS: EM MASSA, RESPOSTA DO ALUNO E CONFIRMAÇÃO
-- =====================================================================

-- Mesmo recado para vários alunos de uma vez.
-- p_alvo: 'turma' | 'modalidade' | 'academia' | 'evento' (inscritos)
-- Ex.: select criar_pendencias_em_massa('turma', '<id da turma>',
--        'Trazer kimono branco no sábado', 'Graduação às 10h', 'outro', '2026-11-21');
create or replace function criar_pendencias_em_massa(
  p_alvo text, p_alvo_id uuid, p_titulo text, p_descricao text default null,
  p_tipo text default 'outro', p_prazo date default null,
  p_visivel_aluno boolean default true, p_mostrar_na_chamada boolean default true
) returns int
language plpgsql as $$   -- roda com as permissões de quem chama (regras RLS valem)
declare
  v_acad   uuid;
  v_evento uuid;
  v_grupo  uuid := gen_random_uuid();
  v_autor  uuid;
  v_n      int;
begin
  v_acad := case p_alvo
    when 'turma'      then (select academia_id from turmas where id = p_alvo_id)
    when 'modalidade' then (select academia_id from modalidades where id = p_alvo_id)
    when 'academia'   then p_alvo_id
    when 'evento'     then (select academia_id from eventos where id = p_alvo_id)
  end;
  if v_acad is null then raise exception 'Alvo inválido: %', p_alvo; end if;
  if not sou_equipe(v_acad) then raise exception 'Só professor/admin pode criar pendências.'; end if;
  if p_alvo = 'evento' then v_evento := p_alvo_id; end if;

  select m.id into v_autor from membros m join perfis p on p.id = m.perfil_id
   where p.user_id = auth.uid() and m.academia_id = v_acad and m.papel in ('admin','professor')
   limit 1;

  insert into pendencias (academia_id, membro_id, evento_id, tipo, titulo, descricao,
                          visivel_aluno, mostrar_na_chamada, prazo, criada_por, grupo_id)
  select distinct v_acad, x.membro_id, v_evento, p_tipo, p_titulo, p_descricao,
         p_visivel_aluno, p_mostrar_na_chamada, p_prazo, v_autor, v_grupo
    from (
      select mt.membro_id from matriculas mt
       where p_alvo = 'turma' and mt.turma_id = p_alvo_id and mt.status = 'ativa'
      union
      select mt.membro_id from matriculas mt join turmas t on t.id = mt.turma_id
       where p_alvo = 'modalidade' and t.modalidade_id = p_alvo_id and mt.status = 'ativa'
      union
      select m.id from membros m
       where p_alvo = 'academia' and m.academia_id = p_alvo_id and m.papel = 'aluno' and m.ativo
      union
      select i.membro_id from inscricoes_evento i
       where p_alvo = 'evento' and i.evento_id = p_alvo_id
    ) x;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Aluno/responsável responde: "já enviei" e/ou anexa a foto.
-- A equipe recebe uma notificação para confirmar.
create or replace function responder_pendencia(p_id uuid, p_resposta text, p_anexo_url text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_p pendencias%rowtype;
begin
  select * into v_p from pendencias where id = p_id;
  if not found or not v_p.visivel_aluno or v_p.status = 'resolvida'
     or v_p.membro_id not in (select meus_membros()) then
    return false;
  end if;

  update pendencias
     set status = 'respondida', resposta = p_resposta,
         anexo_url = coalesce(p_anexo_url, anexo_url), respondida_em = now()
   where id = p_id;

  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_p.academia_id, m.perfil_id, 'pendencia',
         '📨 Pendência respondida',
         (select coalesce(pf.apelido, pf.nome) from membros mm join perfis pf on pf.id = mm.perfil_id
           where mm.id = v_p.membro_id) || ' respondeu: ' || v_p.titulo,
         '/pendencias/' || p_id
    from membros m
   where m.id = v_p.criada_por
      or (v_p.criada_por is null and m.academia_id = v_p.academia_id
          and m.papel = 'admin' and m.ativo);
  return true;
end $$;

-- Professor confirma (resolvida) ou devolve (volta a "aberta" com um recado)
create or replace function avaliar_pendencia(p_id uuid, p_aceitar boolean, p_recado text default null)
returns boolean
language plpgsql as $$   -- regras RLS valem: só a equipe consegue alterar
declare v_eu uuid; v_p pendencias%rowtype;
begin
  select * into v_p from pendencias where id = p_id;
  if not found or not sou_equipe(v_p.academia_id) then return false; end if;
  select m.id into v_eu from membros m join perfis p on p.id = m.perfil_id
   where p.user_id = auth.uid() and m.academia_id = v_p.academia_id
     and m.papel in ('admin','professor') limit 1;

  if p_aceitar then
    update pendencias set status = 'resolvida', resolvida_em = now(), resolvida_por = v_eu
     where id = p_id;
  else
    update pendencias set status = 'aberta',
           descricao = coalesce(descricao || E'\n', '') || '↩️ ' || coalesce(p_recado, 'Revisar e enviar de novo.')
     where id = p_id;
  end if;
  return true;
end $$;


-- Aluno/responsável envia o comprovante do Pix; a equipe recebe aviso
-- e só confere e dá baixa.
create or replace function enviar_comprovante(p_cobranca uuid, p_url text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_c cobrancas%rowtype; v_nome text;
begin
  select * into v_c from cobrancas where id = p_cobranca;
  if not found or v_c.membro_id not in (select meus_membros()) or v_c.status = 'paga' then
    return false;
  end if;
  update cobrancas set comprovante_url = p_url where id = p_cobranca;
  select coalesce(pf.apelido, pf.nome) into v_nome
    from membros m join perfis pf on pf.id = m.perfil_id where m.id = v_c.membro_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_c.academia_id, m.perfil_id, 'vencimento', '🧾 Comprovante enviado',
         v_nome || ' enviou o comprovante da mensalidade de ' || to_char(v_c.competencia, 'MM/YYYY') || '.',
         '/mensalidades'
    from membros m
   where m.academia_id = v_c.academia_id and m.ativo and m.papel = 'admin';
  return true;
end $$;


-- Abriu vaga numa turma com fila → avisa admins e o professor da turma
create or replace function avisa_vaga_aberta() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t turmas%rowtype; v_prox lista_espera%rowtype; v_ocup int;
begin
  if tg_op = 'UPDATE' and not (old.status = 'ativa' and new.status <> 'ativa') then return new; end if;
  select * into v_t from turmas where id = old.turma_id;
  if v_t.vagas is null then return coalesce(new, old); end if;
  select count(*) into v_ocup from matriculas where turma_id = v_t.id and status = 'ativa';
  if v_ocup >= v_t.vagas then return coalesce(new, old); end if;
  select * into v_prox from lista_espera
   where turma_id = v_t.id and status = 'aguardando' order by criado_em limit 1;
  if not found then return coalesce(new, old); end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select distinct v_t.academia_id, m.perfil_id, 'vaga', '🟢 Abriu vaga: ' || v_t.nome,
         'Próximo da lista de espera: ' || v_prox.nome || coalesce(' (' || v_prox.telefone || ')', '') || '.',
         '/gestao'
    from membros m
   where m.academia_id = v_t.academia_id and m.ativo
     and (m.papel = 'admin' or m.id = v_t.professor_id);
  return coalesce(new, old);
end $$;

create trigger trg_vaga_aberta_upd after update of status on matriculas
for each row execute function avisa_vaga_aberta();
create trigger trg_vaga_aberta_del after delete on matriculas
for each row execute function avisa_vaga_aberta();


-- Aula cancelada → avisa a turma inteira (e responsáveis) na hora
create or replace function avisa_aula_cancelada() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t turmas%rowtype;
begin
  if new.status <> 'cancelada' or coalesce(old.status, '') = 'cancelada' then return new; end if;
  if new.data < (now() at time zone 'America/Sao_Paulo')::date then return new; end if;
  select * into v_t from turmas where id = new.turma_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select distinct v_t.academia_id, d.pid, 'aula_cancelada', '🚫 Aula cancelada: ' || v_t.nome,
         'A aula de ' || to_char(new.data, 'DD/MM') || ' às ' || to_char(new.hora_inicio, 'HH24:MI') || ' não vai acontecer'
           || coalesce('. ' || new.observacao, '.'), '/calendario'
    from (select m.perfil_id as pid from matriculas mt join membros m on m.id = mt.membro_id
           where mt.turma_id = new.turma_id and mt.status = 'ativa' and m.ativo
          union
          select r.responsavel_id from matriculas mt join membros m on m.id = mt.membro_id
            join responsaveis r on r.dependente_id = m.perfil_id
           where mt.turma_id = new.turma_id and mt.status = 'ativa' and m.ativo) d;
  return new;
end $$;

create trigger trg_aula_cancelada after insert or update of status on aulas
for each row execute function avisa_aula_cancelada();

-- Boas-vindas: marca que a pessoa já viu (e já trocou a senha provisória)
create or replace function marcar_boas_vindas() returns void
language sql security definer set search_path = public as $$
  update perfis set boas_vindas_em = now(), trocar_senha = false where user_id = auth.uid();
$$;


-- =====================================================================
-- 17b. LEMBRETES AUTOMÁTICOS
-- Rode a cada 10 minutos (pg_cron, ver passo no fim do arquivo).
-- Gera notificações de: pesagem/cronograma de campeonato, aniversários,
-- vencimento de mensalidade, aluno sumido e pendências antes da aula. Nunca repete o mesmo aviso.
-- =====================================================================
create or replace function gerar_lembretes() returns int
language plpgsql security definer set search_path = public as $$
declare
  r       record;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_total int := 0;
  v_n     int;
begin
  -- 1) Cronograma de eventos (pesagem, lutas...)
  for r in
    select c.*, e.academia_id, e.titulo as evento, e.modalidade_id, x.mins
      from cronograma_evento c
      join eventos e on e.id = c.evento_id
      cross join unnest(c.avisar_min_antes) as x(mins)
     where now() >= c.inicio - make_interval(mins => x.mins)
       and now() <  c.inicio
  loop
    insert into lembretes_enviados (chave) values ('crono:' || r.id || ':' || r.mins)
    on conflict do nothing;
    if not found then continue; end if;

    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, d.perfil_id, r.tipo,
           case r.tipo when 'pesagem' then '⚖️ ' else '🏆 ' end
             || coalesce(r.titulo, initcap(r.tipo)) || ' em ' || r.mins || ' min',
           r.evento
             || coalesce(' — ' || r.classe, '')
             || coalesce(' ' || array_to_string(r.categorias, ', '), '')
             || ' às ' || to_char(r.inicio at time zone 'America/Sao_Paulo', 'HH24:MI')
             || coalesce(' · ' || r.local, ''),
           '/eventos/' || r.evento_id
      from (
        -- inscritos da classe/categoria (e seus responsáveis)
        select m.perfil_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join perfis pf on pf.id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
           and (r.sexo is null or r.sexo = 'misto' or pf.sexo = r.sexo)
        union
        select rs.responsavel_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join responsaveis rs on rs.dependente_id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
        union
        -- admins e professores da modalidade
        select m.perfil_id
          from membros m
         where m.academia_id = r.academia_id and m.ativo
           and (m.papel = 'admin'
                or (m.papel = 'professor' and (r.modalidade_id is null or exists (
                     select 1 from professores_modalidades pm
                      where pm.membro_id = m.id and pm.modalidade_id = r.modalidade_id))))
      ) d
      left join preferencias_notificacao pn on pn.perfil_id = d.perfil_id
     where not (r.tipo = any(coalesce(pn.tipos_desligados, '{}')));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 2) Aniversários: professor X dias antes; colegas da turma no dia
  for r in
    select pa.*, t.professor_id, ac.aviso_aniversario_dias as dias
      from proximos_aniversarios pa
      join turmas t     on t.id = pa.turma_id
      join academias ac on ac.id = pa.academia_id
     where pa.proximo_aniversario in (v_hoje, v_hoje + ac.aviso_aniversario_dias)
  loop
    insert into lembretes_enviados (chave)
    values ('aniv:' || r.membro_id || ':' || r.turma_id || ':' || r.proximo_aniversario
            || ':' || (r.proximo_aniversario = v_hoje))
    on conflict do nothing;
    if not found then continue; end if;

    if r.proximo_aniversario = v_hoje then
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select distinct r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Dá os parabéns no treino! Vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from matriculas mt join membros m on m.id = mt.membro_id
       where mt.turma_id = r.turma_id and mt.status = 'ativa' and m.id <> r.membro_id
      union
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Turma: vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from membros m where m.id = r.professor_id;
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Aniversário em ' || r.dias || ' dias',
             coalesce(r.apelido, r.nome) || ' faz ' || r.vai_fazer || ' anos em '
               || to_char(r.proximo_aniversario, 'DD/MM') || '. Bora preparar algo?',
             '/aniversarios'
        from membros m where m.id = r.professor_id;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 3) Mensalidades: cobrança escalonada (antes, no dia, depois) e pendência
  for r in
    select c.*, ac.aviso_vencimento_dias, ac.cobrar_apos_dias, ac.pendencia_apos_dias,
           m.perfil_id, coalesce(pf.apelido, pf.nome) as nome_aluno,
           v_hoje - c.vencimento as atraso,
           case when v_hoje = c.vencimento - ac.aviso_vencimento_dias then 'antes'
                when v_hoje = c.vencimento then 'hoje'
                when v_hoje = c.vencimento + ac.cobrar_apos_dias then 'atraso'
                when v_hoje >= c.vencimento + ac.pendencia_apos_dias then 'pendencia' end as etapa
      from cobrancas c
      join academias ac on ac.id = c.academia_id
      join membros m    on m.id = c.membro_id and m.ativo
      join perfis pf    on pf.id = m.perfil_id
     where c.status = 'aberta'
       and (v_hoje in (c.vencimento - ac.aviso_vencimento_dias, c.vencimento, c.vencimento + ac.cobrar_apos_dias)
            or v_hoje >= c.vencimento + ac.pendencia_apos_dias)
  loop
    insert into lembretes_enviados (chave) values ('venc:' || r.id || ':' || r.etapa) on conflict do nothing;
    if not found then continue; end if;

    if r.etapa = 'pendencia' then
      -- anotação só da equipe, aparece na chamada ao lado do nome
      insert into pendencias (academia_id, membro_id, tipo, titulo, descricao, visivel_aluno, automatica)
      values (r.academia_id, r.membro_id, 'pagamento', 'Conversar sobre mensalidade atrasada',
              'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' com ' || r.atraso || ' dias de atraso.',
              false, true);
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'vencimento',
             case r.etapa when 'antes' then '💳 Mensalidade vence em ' || r.aviso_vencimento_dias || ' dias'
                          when 'hoje'  then '💳 Mensalidade vence hoje'
                          else '⚠️ Mensalidade em atraso' end,
             'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' — R$ '
               || replace(to_char(r.valor, 'FM999990.00'), '.', ',')
               || case when r.etapa = 'atraso' then ' (venceu em ' || to_char(r.vencimento, 'DD/MM') || '). Pague pelo app com Pix.'
                       else ', vencimento ' || to_char(r.vencimento, 'DD/MM') || '.' end,
             '/mensalidades'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis
               where dependente_id = r.perfil_id and principal) d;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4) Aluno sumido (sem falta justificada) → professor da turma e admins
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, pf.nome, pf.apelido,
           v_hoje - u.ultima_aula as dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.alerta_dias_sem_vir
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave)
    values ('sumido:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'falta',
           '👀 ' || coalesce(r.apelido, r.nome) || ' sumiu',
           'Não vem há ' || r.dias || ' dias. Que tal mandar uma mensagem?',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.papel = 'admin' or m.id in (
             select t.professor_id from matriculas mt join turmas t on t.id = mt.turma_id
              where mt.membro_id = r.membro_id and mt.status = 'ativa'));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4b) Reengajamento: o próprio aluno recebe "sentimos sua falta"
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, m.perfil_id, coalesce(pf.apelido, pf.nome) as nome,
           ac.nome as academia, v_hoje - u.ultima_aula as dias,
           (select min(case when h.dia_semana >= extract(dow from v_hoje) then h.dia_semana - extract(dow from v_hoje)
                            else h.dia_semana + 7 - extract(dow from v_hoje) end)
              from matriculas mt join horarios h on h.turma_id = mt.turma_id
             where mt.membro_id = u.membro_id and mt.status = 'ativa')::int as em_dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.reengajar_dias
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave) values ('volta:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'reengajar', '🥋 Sentimos sua falta, ' || r.nome || '!',
           'Faz ' || r.dias || ' dias que você não treina. '
             || case when r.em_dias = 0 then 'Tem aula hoje, bora?'
                     when r.em_dias = 1 then 'Tem aula amanhã, te esperamos!'
                     when r.em_dias is not null then 'A próxima aula da sua turma é em ' || r.em_dias || ' dias.'
                     else 'Volta pro tatame!' end,
           '/calendario'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4c) Gera as mensalidades do mês sozinho (uma vez por dia, sem duplicar)
  insert into lembretes_enviados (chave) values ('mens:' || v_hoje) on conflict do nothing;
  if found then
    insert into cobrancas (academia_id, membro_id, competencia, vencimento, valor)
    select m.academia_id, s.membro_id, date_trunc('month', v_hoje)::date,
           least(date_trunc('month', v_hoje)::date + (s.dia_vencimento - 1),
                 (date_trunc('month', v_hoje) + interval '1 month - 1 day')::date),
           s.valor
      from assinaturas s
      join membros m    on m.id = s.membro_id and m.ativo
      join academias ac on ac.id = m.academia_id and ac.gerar_mensalidades_auto
     where s.ativa
    on conflict (membro_id, competencia) do nothing;
  end if;

  -- 4d) Segunda-feira: lembrete de peso para quem vai competir
  if extract(dow from v_hoje) = 1 then
    for r in
      select distinct m.id as membro_id, m.perfil_id, e.academia_id, e.titulo
        from inscricoes_evento i
        join eventos e    on e.id = i.evento_id and e.tipo = 'campeonato'
                         and e.inicio between now() and now() + interval '60 days'
        join membros m    on m.id = i.membro_id and m.ativo
        join academias ac on ac.id = e.academia_id and ac.lembrete_peso_semanal
    loop
      insert into lembretes_enviados (chave) values ('peso:' || r.membro_id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'peso', '⚖️ Segunda é dia de pesar',
             'Registre seu peso no app para acompanhar a categoria no ' || r.titulo || '.', '/meu'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end loop;
  end if;

  -- 4e) Domingo à noite: resumo da semana para professores e admins
  if extract(dow from v_hoje) = 0 and extract(hour from now() at time zone 'America/Sao_Paulo') >= 18 then
    for r in
      select m.id, m.perfil_id, m.academia_id, m.papel
        from membros m join academias ac on ac.id = m.academia_id and ac.ativa
       where m.ativo and m.papel in ('admin', 'professor')
    loop
      insert into lembretes_enviados (chave) values ('resumo:' || r.id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'resumo', '📊 Resumo da semana',
        (select count(*) from presencas p join aulas a on a.id = p.aula_id join turmas t on t.id = a.turma_id
          where t.academia_id = r.academia_id and a.data between v_hoje - 6 and v_hoje
            and (r.papel = 'admin' or t.professor_id = r.id)) || ' presenças · '
        || (select count(*) from painel_alunos pa where pa.academia_id = r.academia_id and pa.ativo
              and pa.dias_sem_vir >= 7 and not pa.afastado) || ' alunos sumidos · '
        || (select count(*) from proximos_aniversarios an where an.academia_id = r.academia_id
              and an.proximo_aniversario between v_hoje + 1 and v_hoje + 7) || ' aniversários na semana · '
        || (select count(*) from sugestoes_graduacao sg where sg.academia_id = r.academia_id) || ' prontos para graduar'
        || case when r.papel = 'admin' then ' · '
             || (select count(*) from cobrancas c where c.academia_id = r.academia_id and c.status = 'aberta'
                   and c.vencimento < v_hoje) || ' mensalidades atrasadas' else '' end,
        '/');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4f) Aniversário de academia: 6 meses, 1 ano, 2 anos...
  for r in
    select m.id, m.perfil_id, m.academia_id, coalesce(pf.apelido, pf.nome) as nome, m.entrou_em,
           (extract(year from age(v_hoje, m.entrou_em)) * 12 + extract(month from age(v_hoje, m.entrou_em)))::int as meses
      from membros m join perfis pf on pf.id = m.perfil_id
     where m.ativo and m.papel = 'aluno' and m.entrou_em < v_hoje
       and extract(day from m.entrou_em) = extract(day from v_hoje)
  loop
    if not (r.meses = 6 or (r.meses >= 12 and r.meses % 12 = 0)) then continue; end if;
    insert into lembretes_enviados (chave) values ('casa:' || r.id || ':' || r.meses) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'conquista',
           '🎉 ' || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de academia!',
           case when d.equipe then r.nome || ' completa hoje ' else 'Hoje você completa ' end
             || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de treino com a gente. 👏', '/'
      from (select r.perfil_id as pid, false as equipe
            union
            select m2.perfil_id, true from membros m2
             where m2.academia_id = r.academia_id and m2.ativo and m2.papel = 'admin') d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4g) Janeiro: carteirinha do ano nova disponível
  if extract(month from v_hoje) = 1 then
    for r in
      select m.id, m.perfil_id, m.academia_id from membros m
        join academias ac on ac.id = m.academia_id and coalesce((ac.modulos->>'carteirinha')::boolean, true)
       where m.ativo and m.papel = 'aluno'
    loop
      insert into lembretes_enviados (chave) values ('cart:' || r.id || ':' || extract(year from v_hoje)) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'carteirinha', '🪪 Carteirinha ' || extract(year from v_hoje) || ' liberada',
              'Confira sua foto e baixe a carteirinha nova no app.', '/carteirinha');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4h) Graduação sugerida: avisa o professor uma vez por faixa
  for r in
    select sg.*, t.professor_id
      from sugestoes_graduacao sg
      left join lateral (
        select tu.professor_id from matriculas mt join turmas tu on tu.id = mt.turma_id
         where mt.membro_id = sg.membro_id and tu.modalidade_id = sg.modalidade_id and mt.status = 'ativa'
         limit 1) t on true
  loop
    insert into lembretes_enviados (chave)
    values ('grad:' || r.membro_id || ':' || r.modalidade_id || ':' || r.faixa || ':' || r.desde) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'graduacao', '🥋 Pronto para graduar: ' || coalesce(r.apelido, r.nome),
           r.aulas_na_faixa || ' aulas e ' || r.meses_na_faixa || ' meses na faixa ' || lower(r.faixa)
             || ' (' || r.modalidade || '). Próxima: ' || lower(r.proxima_faixa) || '.',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.id = r.professor_id or m.papel = 'admin');
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 5) Pendências visíveis ao aluno: lembrete até 2h antes da aula dele
  for r in
    select distinct pe.id, pe.academia_id, pe.titulo, pe.descricao, m.perfil_id
      from pendencias pe
      join membros m     on m.id = pe.membro_id and m.ativo
      join matriculas mt on mt.membro_id = m.id and mt.status = 'ativa'
      join horarios h    on h.turma_id = mt.turma_id
     where pe.status = 'aberta' and pe.visivel_aluno
       and h.dia_semana = extract(dow from v_hoje)::int
       and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and (now() at time zone 'America/Sao_Paulo')::time
           between h.hora_inicio - interval '2 hours' and h.hora_inicio
  loop
    insert into lembretes_enviados (chave) values ('pend:' || r.id || ':' || v_hoje)
    on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'pendencia', '📌 Lembrete para o treino de hoje',
           r.titulo || coalesce(' — ' || r.descricao, ''), '/pendencias'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis
             where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  return v_total;
end $$;


-- =====================================================================
-- 18. REGRAS DE ACESSO (RLS)
-- Resumo: público vê a vitrine; aluno/responsável vê o que é dele;
-- professor e admin gerenciam a academia; master vê tudo.
-- =====================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- ---------- Vitrine pública ----------
create policy ver on academias for select using (ativa or sou_equipe(id));
create policy editar on academias for update using (sou_admin(id)) with check (sou_admin(id));
create policy criar on academias for insert with check (sou_master());
create policy apagar on academias for delete using (sou_master());

create policy ver on propagandas for select using (true);
create policy gerir on propagandas for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));

create policy ver on modalidades for select using (true);
create policy gerir on modalidades for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));

create policy ver on professores_modalidades for select using (true);
create policy gerir on professores_modalidades for all
  using (sou_admin(acad_membro(membro_id))) with check (sou_admin(acad_membro(membro_id)));

create policy ver on turmas for select using (true);
create policy gerir on turmas for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

create policy ver on horarios for select using (true);
create policy gerir on horarios for all
  using (sou_equipe(acad_turma(turma_id))) with check (sou_equipe(acad_turma(turma_id)));

create policy ver on eventos for select using (publico or participo(academia_id));
create policy gerir on eventos for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

create policy ver on classes_idade for select using (true);
create policy gerir on classes_idade for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));

create policy ver on categorias_peso for select using (true);
create policy gerir on categorias_peso for all
  using (sou_admin(acad_classe(classe_id))) with check (sou_admin(acad_classe(classe_id)));

create policy ver on avisos for select
  using (publico or participo(academia_id));
create policy gerir on avisos for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

-- ---------- Pessoas ----------
create policy ver on perfis for select
  using (id in (select meus_perfis()) or sou_equipe_do_perfil(id));
create policy editar on perfis for update
  using (id in (select meus_perfis()) or sou_equipe_do_perfil(id));
-- Equipe de qualquer academia cadastra pessoas; o vínculo vem em "membros"
create policy criar on perfis for insert
  with check (sou_master() or exists (
    select 1 from membros m join perfis p on p.id = m.perfil_id
     where p.user_id = auth.uid() and m.ativo and m.papel in ('admin','professor')));

create policy ver on membros for select
  using (id in (select meus_membros()) or sou_equipe(academia_id));
-- Professor cadastra aluno; só admin cadastra professor/admin
create policy criar on membros for insert
  with check (sou_admin(academia_id) or (papel = 'aluno' and sou_equipe(academia_id)));
create policy editar on membros for update
  using (sou_admin(academia_id) or (papel = 'aluno' and sou_equipe(academia_id)));
create policy apagar on membros for delete using (sou_admin(academia_id));

create policy ver on responsaveis for select
  using (responsavel_id in (select meus_perfis()) or sou_equipe_do_perfil(dependente_id));
create policy gerir on responsaveis for all
  using (sou_equipe_do_perfil(dependente_id)) with check (sou_equipe_do_perfil(dependente_id));

create policy ver on matriculas for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_turma(turma_id)));
create policy gerir on matriculas for all
  using (sou_equipe(acad_turma(turma_id))) with check (sou_equipe(acad_turma(turma_id)));

-- ---------- Aulas e presença ----------
create policy ver on aulas for select using (participo(acad_turma(turma_id)));
create policy gerir on aulas for all
  using (sou_equipe(acad_turma(turma_id))) with check (sou_equipe(acad_turma(turma_id)));

create policy ver on presencas for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_aula(aula_id)));
create policy gerir on presencas for all
  using (sou_equipe(acad_aula(aula_id))) with check (sou_equipe(acad_aula(aula_id)));
-- (o aluno marca presença só pela função fazer_checkin)

-- ---------- Ausências ----------
create policy ver on ausencias for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_membro(membro_id)));
-- Aluno/responsável só avisa (fica "pendente"); a equipe registra como quiser
create policy avisar on ausencias for insert
  with check ((membro_id in (select meus_membros()) and status = 'pendente')
              or sou_equipe(acad_membro(membro_id)));
create policy avaliar on ausencias for update
  using (sou_equipe(acad_membro(membro_id)));
create policy apagar on ausencias for delete
  using (sou_equipe(acad_membro(membro_id))
         or (membro_id in (select meus_membros()) and status = 'pendente'));

-- ---------- Pendências ----------
create policy ver on pendencias for select
  using (sou_equipe(academia_id)
         or (visivel_aluno and membro_id in (select meus_membros())));
create policy gerir on pendencias for all
  using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));
-- (lembretes_enviados: sem regras, só a função gerar_lembretes mexe)

-- ---------- Atleta ----------
create policy ver on graduacoes for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_membro(membro_id)));
create policy gerir on graduacoes for all
  using (sou_equipe(acad_membro(membro_id))) with check (sou_equipe(acad_membro(membro_id)));

-- Peso: o próprio aluno (ou responsável) e a equipe lançam
create policy ver on medidas for select
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
create policy gerir on medidas for all
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id))
  with check (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));

create policy ver on inscricoes_evento for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_evento(evento_id)));
create policy gerir on inscricoes_evento for all
  using (sou_equipe(acad_evento(evento_id))) with check (sou_equipe(acad_evento(evento_id)));

create policy ver on carteirinhas for select
  using (membro_id in (select meus_membros()) or sou_equipe(academia_id));
create policy gerir on carteirinhas for all
  using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));
-- Aluno/responsável envia a foto da carteirinha da federação
create policy enviar_federacao on carteirinhas for insert
  with check (tipo = 'federacao' and membro_id in (select meus_membros()));

-- ---------- Mensalidades ----------
create policy ver on planos for select using (participo(academia_id));
create policy gerir on planos for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));

create policy ver on assinaturas for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_membro(membro_id)));
create policy gerir on assinaturas for all
  using (sou_equipe(acad_membro(membro_id))) with check (sou_equipe(acad_membro(membro_id)));

create policy ver on cobrancas for select
  using (membro_id in (select meus_membros()) or sou_equipe(academia_id));
create policy gerir on cobrancas for all
  using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

-- ---------- Lista de espera ----------
create policy entrar on lista_espera for insert with check (status = 'aguardando');
create policy ver on lista_espera for select
  using (sou_equipe(academia_id) or membro_id in (select meus_membros()));
create policy gerir on lista_espera for update using (sou_equipe(academia_id));
create policy apagar on lista_espera for delete using (sou_equipe(academia_id));

-- ---------- Cadastro feito pelo aluno ----------
create policy pedir on solicitacoes_cadastro for insert with check (status = 'nova');
create policy ver on solicitacoes_cadastro for select using (sou_equipe(academia_id));
create policy gerir on solicitacoes_cadastro for update using (sou_equipe(academia_id));
create policy apagar on solicitacoes_cadastro for delete using (sou_equipe(academia_id));

-- ---------- Experimental e feedback ----------
-- Qualquer visitante (mesmo sem login) pode pedir aula experimental
create policy pedir on aulas_experimentais for insert
  with check (status = 'nova' and perfil_id is null);
create policy ver on aulas_experimentais for select using (sou_equipe(academia_id));
create policy gerir on aulas_experimentais for update using (sou_equipe(academia_id));
create policy apagar on aulas_experimentais for delete using (sou_admin(academia_id));

create policy enviar on feedbacks for insert
  with check (participo(academia_id)
              and (autor_id is null or autor_id in (select meus_membros())));
create policy ver on feedbacks for select
  using (sou_admin(academia_id) or autor_id in (select meus_membros()));
create policy gerir on feedbacks for update using (sou_admin(academia_id));

-- ---------- Material de apoio ----------
create policy ver on materiais for select
  using (sou_equipe(academia_id) or material_liberado(id));
create policy gerir on materiais for all
  using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

create policy ver on material_destinos for select
  using (sou_equipe(acad_material(material_id)) or material_liberado(material_id));
create policy gerir on material_destinos for all
  using (sou_equipe(acad_material(material_id))) with check (sou_equipe(acad_material(material_id)));

create policy meu on material_progresso for all
  using (membro_id in (select meus_membros()))
  with check (membro_id in (select meus_membros()));
create policy equipe_ve on material_progresso for select
  using (sou_equipe(acad_material(material_id)));

-- ---------- Feed ----------
create policy ver on posts for select
  using (participo(academia_id) and (not oculto or sou_equipe(academia_id)));
create policy postar on posts for insert
  with check (autor_id in (select meus_membros()) and participo(academia_id));
create policy editar on posts for update
  using (autor_id in (select meus_membros()) or sou_equipe(academia_id));
create policy apagar on posts for delete
  using (autor_id in (select meus_membros()) or sou_equipe(academia_id));

create policy ver on post_midias for select using (participo(acad_post(post_id)));
create policy gerir on post_midias for all
  using (exists (select 1 from posts p where p.id = post_id
                 and (p.autor_id in (select meus_membros()) or sou_equipe(p.academia_id))))
  with check (exists (select 1 from posts p where p.id = post_id
                 and (p.autor_id in (select meus_membros()) or sou_equipe(p.academia_id))));

create policy ver on post_marcacoes for select using (participo(acad_post(post_id)));
create policy gerir on post_marcacoes for all
  using (participo(acad_post(post_id))) with check (participo(acad_post(post_id)));

create policy ver on curtidas for select using (participo(acad_post(post_id)));
create policy curtir on curtidas for all
  using (membro_id in (select meus_membros()))
  with check (membro_id in (select meus_membros()));

-- ---------- LGPD ----------
create policy ver on consentimentos for select
  using (perfil_id in (select meus_perfis()) or sou_equipe(academia_id));
create policy aceitar on consentimentos for insert
  with check (perfil_id in (select meus_perfis()) or sou_equipe(academia_id));
create policy revogar on consentimentos for update
  using (perfil_id in (select meus_perfis()) or sou_equipe(academia_id));

-- Rosto só pode ser cadastrado se houver aceite de biometria válido
create policy ver on rostos for select
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
create policy cadastrar on rostos for insert
  with check ((perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id))
              and exists (select 1 from consentimentos c
                           where c.perfil_id = rostos.perfil_id and c.tipo = 'biometria'
                             and c.revogado_em is null));
create policy apagar on rostos for delete
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));

-- ---------- Notificações ----------
create policy minhas on notificacoes for select using (perfil_id in (select meus_perfis()));
create policy marcar_lida on notificacoes for update using (perfil_id in (select meus_perfis()));
create policy equipe_envia on notificacoes for insert
  with check (academia_id is not null and sou_equipe(academia_id));

create policy meu on push_inscricoes for all
  using (perfil_id in (select meus_perfis())) with check (perfil_id in (select meus_perfis()));

create policy meu on preferencias_notificacao for all
  using (perfil_id in (select meus_perfis())) with check (perfil_id in (select meus_perfis()));

-- ---------- Cronograma de eventos ----------
create policy ver on cronograma_evento for select
  using (exists (select 1 from eventos e where e.id = evento_id
                  and (e.publico or participo(e.academia_id))));
create policy gerir on cronograma_evento for all
  using (sou_equipe(acad_evento(evento_id))) with check (sou_equipe(acad_evento(evento_id)));

-- ---------- Técnicas, regras, planos e exames ----------
create policy ver on tecnicas for select using (tecnica_liberada(academia_id, modalidade_id, faixa));
create policy gerir on tecnicas for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

create policy ver on regras_graduacao for select
  using (participo((select academia_id from modalidades where id = modalidade_id)));
create policy gerir on regras_graduacao for all
  using (sou_admin((select academia_id from modalidades where id = modalidade_id)))
  with check (sou_admin((select academia_id from modalidades where id = modalidade_id)));

create policy ver on planos_aula for select
  using (sou_equipe(academia_id) or (visivel_alunos and participo(academia_id)));
create policy gerir on planos_aula for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

create policy ver on exames_faixa for select
  using (sou_equipe(academia_id) or membro_id in (select meus_membros()));
create policy gerir on exames_faixa for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

-- ---------- Galerias (Google Drive) ----------
create policy ver on galerias for select using (participo(academia_id));
create policy gerir on galerias for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

-- ---------- Histórico ----------
create policy ver on historico for select using (sou_admin(academia_id));
create policy registrar on historico for insert with check (sou_equipe(academia_id));

-- (tabela "masters": sem regras = ninguém lê pelo site; só pelo painel do Supabase)


-- =====================================================================
-- 19. ARMAZENAMENTO DE ARQUIVOS (Supabase Storage)
-- publico: logos, capas, propagandas, fotos de professores
-- privado: carteirinhas, comprovantes, materiais, feed
-- Organize as pastas como <academia_id>/<tipo>/arquivo
-- =====================================================================
insert into storage.buckets (id, name, public) values
  ('publico', 'publico', true),
  ('privado', 'privado', false)
on conflict (id) do nothing;

-- Pasta = id da academia; equipe envia; quem participa da academia lê o privado
-- quem participa da academia envia (foto de perfil, por exemplo)
create policy "publico: participantes enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'publico'
              and participo(((storage.foldername(name))[1])::uuid));
create policy "publico: equipe apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'publico'
         and sou_equipe(((storage.foldername(name))[1])::uuid));

create policy "privado: participantes leem" on storage.objects for select to authenticated
  using (bucket_id = 'privado'
         and participo(((storage.foldername(name))[1])::uuid));
create policy "privado: participantes enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'privado'
              and participo(((storage.foldername(name))[1])::uuid));
create policy "privado: equipe apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'privado'
         and sou_equipe(((storage.foldername(name))[1])::uuid));

-- =====================================================================
-- 20. AGENDAR OS LEMBRETES (faça depois, uma vez)
-- No Supabase: Database → Extensions → ative "pg_cron". Depois rode:
--   select cron.schedule('lembretes', '*/10 * * * *', 'select gerar_lembretes()');
-- =====================================================================

-- FIM


-- #####################################################################
-- PARTE 3 — DOJÔ ALCÂNTARA E PROJETO SOCIAL
-- #####################################################################

-- =====================================================================
-- DOJÔ ALCÂNTARA (sua academia) E PROJETO SOCIAL
-- O conteúdo de técnicas fica só aqui: quem não é da academia não vê.
-- PROGRAMA DE TÉCNICAS: proposta inicial pelo Gokyo do Kodokan (5 grupos)
-- e katame-waza — ajuste à vontade no app (Técnicas e exames).
-- =====================================================================
delete from academias where slug in ('dojo-alcantara', 'projeto-social-michel');

do $$
declare
  dj uuid; mj uuid; pj uuid; mpj uuid;
  eu uuid; m_admin uuid; m_prof uuid;
  faixas text[] := array['Branca','Azul','Amarela','Laranja','Verde','Roxa','Marrom','Preta'];
  cores  text[] := array['#f5f5f5','#1d4ed8','#facc15','#f97316','#16a34a','#7c3aed','#78350f','#111111'];
begin
  -- Seu cadastro (o login judo.matheus.alcantara@gmail.com se liga sozinho)
  select id into eu from perfis where lower(email) = 'judo.matheus.alcantara@gmail.com' limit 1;
  if eu is null then
    insert into perfis (nome, apelido, email, telefone, sexo, nascimento, trocar_senha, boas_vindas_em)
    values ('Matheus Alcântara', 'Sensei Alcântara', 'judo.matheus.alcantara@gmail.com', '5524992924519', 'M', '1998-01-01', false, now())
    returning id into eu;
  end if;

  -- ---------- Dojô Alcântara ----------
  insert into academias (slug, nome, slogan, sobre, cidade, whatsapp, cores, no_diretorio, tipo, modulos)
  values ('dojo-alcantara', 'Dojô Alcântara', 'Judô com técnica, respeito e evolução.',
          'Espaço do sensei Alcântara para os alunos aprofundarem o judô: técnicas por faixa, vídeos, exames e carteirinha.',
          'Três Rios - RJ', '5524992924519', '{"primaria":"#6d28d9","secundaria":"#0b0b12"}', true, 'academia',
          '{"sobre":true,"propaganda":false,"calendario":true,"avisos":true,"ranking":true,"feed":true,
            "materiais":true,"mensalidades":false,"carteirinha":true,"campeonatos":true,"aula_experimental":false,
            "feedback":true,"ia":false,"tecnicas":true,"galeria":true}')
  returning id into dj;

  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, cores_graduacoes, ordem)
  values (dj, 'Judô', 'Programa por faixa baseado no Kodokan.', '#6d28d9', '🥋', faixas, cores, 1)
  returning id into mj;

  insert into membros (academia_id, perfil_id, papel) values (dj, eu, 'admin') returning id into m_admin;
  insert into membros (academia_id, perfil_id, papel) values (dj, eu, 'professor') returning id into m_prof;
  insert into professores_modalidades (membro_id, modalidade_id, whatsapp_publico, graduacao, bio)
  values (m_prof, mj, '5524992924519', 'Faixa preta 2º dan', 'Sensei do Dojô Alcântara.');

  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico) values
    (dj, mj, m_prof, 'Judô Três Rios', 'todas as idades'),
    (dj, mj, m_prof, 'Judô Juiz de Fora', 'todas as idades');

  insert into regras_graduacao (modalidade_id, faixa, min_aulas, min_meses) values
    (mj, 'Branca', 54, 6), (mj, 'Azul', 54, 6), (mj, 'Amarela', 54, 8), (mj, 'Laranja', 54, 10),
    (mj, 'Verde', 54, 12), (mj, 'Roxa', 54, 12), (mj, 'Marrom', 54, 18);

  insert into tecnicas (academia_id, modalidade_id, faixa, grupo, nome, nome_original, descricao, classificacao, conjunto, ordem) values
    (dj, mj, null, 'taiso', 'Aquecimento e ginástica', 'Taiso', 'Deslocamentos (tai-sabaki), polichinelo, flexões, abdominais.', null, null, 1),
    (dj, mj, null, 'ukemi', 'Queda para trás', 'Ushiro-ukemi', null, null, null, 1),
    (dj, mj, null, 'ukemi', 'Queda lateral', 'Yoko-ukemi', null, null, null, 2),
    (dj, mj, null, 'ukemi', 'Queda para frente', 'Mae-ukemi', null, null, null, 3),
    (dj, mj, null, 'ukemi', 'Rolamento para frente', 'Mae-mawari-ukemi', null, null, null, 4),
    (dj, mj, 'Azul', 'nage-waza', 'Varrida no pé que avança', 'De-ashi-harai', null, 'ashi-waza', '1º grupo', 1),
    (dj, mj, 'Azul', 'nage-waza', 'Roda no joelho', 'Hiza-guruma', null, 'ashi-waza', '1º grupo', 2),
    (dj, mj, 'Azul', 'nage-waza', 'Calço no pé puxando', 'Sasae-tsurikomi-ashi', null, 'ashi-waza', '1º grupo', 3),
    (dj, mj, 'Azul', 'nage-waza', 'Quadril flutuante', 'Uki-goshi', null, 'koshi-waza', '1º grupo', 4),
    (dj, mj, 'Azul', 'nage-waza', 'Grande ceifada externa', 'O-soto-gari', null, 'ashi-waza', '1º grupo', 5),
    (dj, mj, 'Azul', 'nage-waza', 'Grande quadril', 'O-goshi', null, 'koshi-waza', '1º grupo', 6),
    (dj, mj, 'Azul', 'nage-waza', 'Grande ceifada interna', 'O-uchi-gari', null, 'ashi-waza', '1º grupo', 7),
    (dj, mj, 'Azul', 'nage-waza', 'Projeção pelas costas', 'Seoi-nage', null, 'te-waza', '1º grupo', 8),
    (dj, mj, 'Amarela', 'nage-waza', 'Pequena ceifada externa', 'Ko-soto-gari', null, 'ashi-waza', '2º grupo', 1),
    (dj, mj, 'Amarela', 'nage-waza', 'Pequena ceifada interna', 'Ko-uchi-gari', null, 'ashi-waza', '2º grupo', 2),
    (dj, mj, 'Amarela', 'nage-waza', 'Roda no quadril', 'Koshi-guruma', null, 'koshi-waza', '2º grupo', 3),
    (dj, mj, 'Amarela', 'nage-waza', 'Quadril puxando e levantando', 'Tsurikomi-goshi', null, 'koshi-waza', '2º grupo', 4),
    (dj, mj, 'Amarela', 'nage-waza', 'Varrida nos dois pés', 'Okuri-ashi-harai', null, 'ashi-waza', '2º grupo', 5),
    (dj, mj, 'Amarela', 'nage-waza', 'Queda do corpo', 'Tai-otoshi', null, 'te-waza', '2º grupo', 6),
    (dj, mj, 'Amarela', 'nage-waza', 'Quadril varrendo', 'Harai-goshi', null, 'koshi-waza', '2º grupo', 7),
    (dj, mj, 'Amarela', 'nage-waza', 'Por dentro da coxa', 'Uchi-mata', null, 'ashi-waza', '2º grupo', 8),
    (dj, mj, 'Laranja', 'nage-waza', 'Pequeno gancho externo', 'Ko-soto-gake', null, 'ashi-waza', '3º grupo', 1),
    (dj, mj, 'Laranja', 'nage-waza', 'Quadril levantando', 'Tsuri-goshi', null, 'koshi-waza', '3º grupo', 2),
    (dj, mj, 'Laranja', 'nage-waza', 'Queda lateral', 'Yoko-otoshi', null, 'yoko-sutemi', '3º grupo', 3),
    (dj, mj, 'Laranja', 'nage-waza', 'Roda na perna', 'Ashi-guruma', null, 'ashi-waza', '3º grupo', 4),
    (dj, mj, 'Laranja', 'nage-waza', 'Quadril com impulso', 'Hane-goshi', null, 'koshi-waza', '3º grupo', 5),
    (dj, mj, 'Laranja', 'nage-waza', 'Varrida no pé puxando', 'Harai-tsurikomi-ashi', null, 'ashi-waza', '3º grupo', 6),
    (dj, mj, 'Laranja', 'nage-waza', 'Projeção em círculo', 'Tomoe-nage', null, 'ma-sutemi', '3º grupo', 7),
    (dj, mj, 'Laranja', 'nage-waza', 'Roda nos ombros', 'Kata-guruma', null, 'te-waza', '3º grupo', 8),
    (dj, mj, 'Verde', 'nage-waza', 'Reversão pelo canto', 'Sumi-gaeshi', null, 'ma-sutemi', '4º grupo', 1),
    (dj, mj, 'Verde', 'nage-waza', 'Queda no vale', 'Tani-otoshi', null, 'yoko-sutemi', '4º grupo', 2),
    (dj, mj, 'Verde', 'nage-waza', 'Enrolando com impulso', 'Hane-makikomi', null, 'yoko-sutemi', '4º grupo', 3),
    (dj, mj, 'Verde', 'nage-waza', 'Projeção recolhendo', 'Sukui-nage', null, 'te-waza', '4º grupo', 4),
    (dj, mj, 'Verde', 'nage-waza', 'Mudança de quadril', 'Utsuri-goshi', null, 'koshi-waza', '4º grupo', 5),
    (dj, mj, 'Verde', 'nage-waza', 'Grande roda', 'O-guruma', null, 'ashi-waza', '4º grupo', 6),
    (dj, mj, 'Verde', 'nage-waza', 'Enrolando por fora', 'Soto-makikomi', null, 'yoko-sutemi', '4º grupo', 7),
    (dj, mj, 'Verde', 'nage-waza', 'Queda flutuante', 'Uki-otoshi', null, 'te-waza', '4º grupo', 8),
    (dj, mj, 'Roxa', 'nage-waza', 'Grande roda externa', 'O-soto-guruma', null, 'ashi-waza', '5º grupo', 1),
    (dj, mj, 'Roxa', 'nage-waza', 'Técnica flutuante', 'Uki-waza', null, 'yoko-sutemi', '5º grupo', 2),
    (dj, mj, 'Roxa', 'nage-waza', 'Separação lateral', 'Yoko-wakare', null, 'yoko-sutemi', '5º grupo', 3),
    (dj, mj, 'Roxa', 'nage-waza', 'Roda lateral', 'Yoko-guruma', null, 'yoko-sutemi', '5º grupo', 4),
    (dj, mj, 'Roxa', 'nage-waza', 'Quadril por trás', 'Ushiro-goshi', null, 'koshi-waza', '5º grupo', 5),
    (dj, mj, 'Roxa', 'nage-waza', 'Projeção para trás', 'Ura-nage', null, 'ma-sutemi', '5º grupo', 6),
    (dj, mj, 'Roxa', 'nage-waza', 'Queda pelo canto', 'Sumi-otoshi', null, 'te-waza', '5º grupo', 7),
    (dj, mj, 'Roxa', 'nage-waza', 'Gancho lateral', 'Yoko-gake', null, 'yoko-sutemi', '5º grupo', 8),
    (dj, mj, 'Azul', 'osaekomi-waza', 'Imobilização lateral pela gola', 'Kesa-gatame', null, 'osaekomi-waza', 'Katame-waza', 1),
    (dj, mj, 'Azul', 'osaekomi-waza', 'Variação do kesa-gatame', 'Kuzure-kesa-gatame', null, 'osaekomi-waza', 'Katame-waza', 2),
    (dj, mj, 'Azul', 'osaekomi-waza', 'Kesa-gatame invertido', 'Ushiro-kesa-gatame', 'Nome em desuso no dojô (*)', 'osaekomi-waza', 'Katame-waza', 3),
    (dj, mj, 'Amarela', 'osaekomi-waza', 'Imobilização pelo ombro', 'Kata-gatame', null, 'osaekomi-waza', 'Katame-waza', 1),
    (dj, mj, 'Amarela', 'osaekomi-waza', 'Imobilização pela cabeça', 'Kami-shiho-gatame', null, 'osaekomi-waza', 'Katame-waza', 2),
    (dj, mj, 'Amarela', 'osaekomi-waza', 'Variação do kami-shiho', 'Kuzure-kami-shiho-gatame', null, 'osaekomi-waza', 'Katame-waza', 3),
    (dj, mj, 'Laranja', 'osaekomi-waza', 'Imobilização lateral', 'Yoko-shiho-gatame', null, 'osaekomi-waza', 'Katame-waza', 1),
    (dj, mj, 'Laranja', 'osaekomi-waza', 'Imobilização montada', 'Tate-shiho-gatame', null, 'osaekomi-waza', 'Katame-waza', 2),
    (dj, mj, 'Laranja', 'osaekomi-waza', 'Imobilização flutuante', 'Uki-gatame', null, 'osaekomi-waza', 'Katame-waza', 3),
    (dj, mj, 'Laranja', 'osaekomi-waza', 'Imobilização invertida', 'Ura-gatame', null, 'osaekomi-waza', 'Katame-waza', 4),
    (dj, mj, 'Laranja', 'shime-waza', 'Estrangulamento cruzado normal', 'Nami-juji-jime', null, 'shime-waza', 'Katame-waza', 1),
    (dj, mj, 'Laranja', 'shime-waza', 'Estrangulamento cruzado invertido', 'Gyaku-juji-jime', null, 'shime-waza', 'Katame-waza', 2),
    (dj, mj, 'Laranja', 'shime-waza', 'Estrangulamento meio cruzado', 'Kata-juji-jime', null, 'shime-waza', 'Katame-waza', 3),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento sem a gola', 'Hadaka-jime', null, 'shime-waza', 'Katame-waza', 1),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento pela gola deslizante', 'Okuri-eri-jime', null, 'shime-waza', 'Katame-waza', 2),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento com uma asa', 'Kataha-jime', null, 'shime-waza', 'Katame-waza', 3),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento com uma mão', 'Katate-jime', null, 'shime-waza', 'Katame-waza', 4),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento com as duas mãos', 'Ryote-jime', null, 'shime-waza', 'Katame-waza', 5),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento em roda com a manga', 'Sode-guruma-jime', null, 'shime-waza', 'Katame-waza', 6),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento empurrando', 'Tsukkomi-jime', null, 'shime-waza', 'Katame-waza', 7),
    (dj, mj, 'Verde', 'shime-waza', 'Estrangulamento em triângulo', 'Sankaku-jime', null, 'shime-waza', 'Katame-waza', 8),
    (dj, mj, 'Verde', 'kansetsu-waza', 'Chave de braço enroscada', 'Ude-garami', null, 'kansetsu-waza', 'Katame-waza', 1),
    (dj, mj, 'Verde', 'kansetsu-waza', 'Chave de braço em cruz', 'Ude-hishigi-juji-gatame', null, 'kansetsu-waza', 'Katame-waza', 2),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com o braço', 'Ude-hishigi-ude-gatame', null, 'kansetsu-waza', 'Katame-waza', 1),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com o joelho', 'Ude-hishigi-hiza-gatame', null, 'kansetsu-waza', 'Katame-waza', 2),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com a axila', 'Ude-hishigi-waki-gatame', null, 'kansetsu-waza', 'Katame-waza', 3),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com o abdômen', 'Ude-hishigi-hara-gatame', null, 'kansetsu-waza', 'Katame-waza', 4),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com a perna', 'Ude-hishigi-ashi-gatame', null, 'kansetsu-waza', 'Katame-waza', 5),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço com a mão', 'Ude-hishigi-te-gatame', null, 'kansetsu-waza', 'Katame-waza', 6),
    (dj, mj, 'Roxa', 'kansetsu-waza', 'Chave de braço em triângulo', 'Ude-hishigi-sankaku-gatame', null, 'kansetsu-waza', 'Katame-waza', 7),
    (dj, mj, 'Marrom', 'kata', 'Formas de projeção', 'Nage-no-kata', 'Exigido do marrom para o 1º dan.', null, 'Kata', 1),
    (dj, mj, 'Preta', 'kata', 'Formas de controle no solo', 'Katame-no-kata', 'Exigido para o 2º dan.', null, 'Kata', 1);

  -- ---------- Projeto social (sem mensalidades) ----------
  insert into academias (slug, nome, slogan, sobre, cidade, cores, no_diretorio, tipo, modulos)
  values ('projeto-social-michel', 'Projeto Social de Judô', 'Judô para todos.',
          'Projeto social do sensei Michel nas comunidades de Minas Gerais. (Troque o nome e o texto em Personalizar academia.)',
          'Minas Gerais', '{"primaria":"#0f766e","secundaria":"#0b0b12"}', false, 'projeto_social',
          '{"sobre":true,"propaganda":false,"calendario":true,"avisos":true,"ranking":true,"feed":true,
            "materiais":true,"mensalidades":false,"carteirinha":true,"campeonatos":true,"aula_experimental":false,
            "feedback":false,"ia":false,"tecnicas":true,"galeria":true}')
  returning id into pj;
  insert into modalidades (academia_id, nome, cor, icone, graduacoes, cores_graduacoes, ordem)
  values (pj, 'Judô', '#0f766e', '🥋', faixas, cores, 1) returning id into mpj;
  insert into membros (academia_id, perfil_id, papel) values (pj, eu, 'admin');
  insert into turmas (academia_id, modalidade_id, nome, publico) values
    (pj, mpj, 'Chiador', 'infantil'), (pj, mpj, 'Parada Braga', 'infantil'), (pj, mpj, 'Penhalonga', 'infantil');
end $$;


-- #####################################################################
-- PARTE 4 — ATUALIZAÇÃO 01
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 01
-- Rode no SQL Editor. NÃO apaga nada: só acrescenta.
-- Novidades: vocabulário de judô (roletas e quiz), resultados do quiz,
-- Judô Clube Denis (base para mostrar ao professor).
-- =====================================================================

-- ---------- Vocabulário (palavras em japonês) ----------
create table if not exists vocabulario (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  termo          text not null,                  -- grafia correta
  grafia_antiga  text,                           -- como estava na folha antiga (referência)
  significado    text not null,
  categoria      text,                           -- Etiqueta, Arbitragem, Fundamentos...
  lista          text not null default 'basica' check (lista in ('basica','ampliada')),
  ordem          int default 0,
  criado_em      timestamptz default now()
);
create index if not exists vocabulario_acad on vocabulario (academia_id, lista, ordem);

-- ---------- Resultados dos quizzes (para o aluno ver a evolução) ----------
create table if not exists quiz_resultados (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  membro_id    uuid not null references membros(id) on delete cascade,
  modo         text not null,                    -- palavra-significado, tecnica-tipo...
  acertos      int not null,
  total        int not null,
  criado_em    timestamptz default now()
);

alter table vocabulario     enable row level security;
alter table quiz_resultados enable row level security;

drop policy if exists ver on vocabulario;
drop policy if exists gerir on vocabulario;
create policy ver on vocabulario for select using (participo(academia_id));
create policy gerir on vocabulario for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

drop policy if exists ver on quiz_resultados;
drop policy if exists registrar on quiz_resultados;
create policy ver on quiz_resultados for select
  using (membro_id in (select meus_membros()) or sou_equipe(academia_id));
create policy registrar on quiz_resultados for insert
  with check (membro_id in (select meus_membros()));

-- Copiar o vocabulário para outra academia em que você também é admin
create or replace function copiar_vocabulario(p_origem uuid, p_destino uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not (sou_admin(p_origem) and sou_admin(p_destino)) then
    raise exception 'Você precisa ser admin das duas academias.';
  end if;
  insert into vocabulario (academia_id, termo, grafia_antiga, significado, categoria, lista, ordem)
  select p_destino, termo, grafia_antiga, significado, categoria, lista, ordem
    from vocabulario where academia_id = p_origem;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Lista base de vocabulário (60 palavras + ampliada) para academias de judô
create or replace function semear_vocabulario(p_acad uuid) returns void
language sql as $$
  insert into vocabulario (academia_id, termo, significado, categoria, lista, ordem)
  select p_acad, v.t, v.s, v.c, v.l, v.o
    from (values
      ('Rei', 'Saudação, cumprimento', 'Etiqueta', 'basica', 1),
      ('Ritsu-rei', 'Saudação em pé', 'Etiqueta', 'basica', 2),
      ('Za-rei', 'Saudação ajoelhado', 'Etiqueta', 'basica', 3),
      ('Seiza', 'Sentar ajoelhado sobre os calcanhares', 'Etiqueta', 'basica', 4),
      ('Anza', 'Sentar de pernas cruzadas', 'Etiqueta', 'basica', 5),
      ('Mokuso', 'Meditação, concentração', 'Etiqueta', 'basica', 6),
      ('Shomen ni rei', 'Saudação à frente (aos mestres)', 'Etiqueta', 'basica', 7),
      ('Sensei ni rei', 'Saudação ao professor', 'Etiqueta', 'basica', 8),
      ('Otagai ni rei', 'Saudação entre os alunos', 'Etiqueta', 'basica', 9),
      ('Onegaishimasu', 'Por favor (pedido para treinar junto)', 'Etiqueta', 'basica', 10),
      ('Arigato gozaimashita', 'Muito obrigado', 'Etiqueta', 'basica', 11),
      ('Dojo', 'Local de treino', 'Dojô', 'basica', 12),
      ('Judogi', 'Uniforme de judô', 'Dojô', 'basica', 13),
      ('Obi', 'Faixa', 'Dojô', 'basica', 14),
      ('Tatami', 'Tapete do treino', 'Dojô', 'basica', 15),
      ('Sensei', 'Professor, mestre', 'Dojô', 'basica', 16),
      ('Senpai', 'Aluno mais graduado ou mais antigo', 'Dojô', 'basica', 17),
      ('Kohai', 'Aluno menos graduado ou mais novo', 'Dojô', 'basica', 18),
      ('Judoka', 'Praticante de judô', 'Dojô', 'basica', 19),
      ('Tori', 'Quem aplica a técnica', 'Dojô', 'basica', 20),
      ('Uke', 'Quem recebe a técnica', 'Dojô', 'basica', 21),
      ('Kyu', 'Graduações antes da faixa preta', 'Dojô', 'basica', 22),
      ('Dan', 'Graduações da faixa preta', 'Dojô', 'basica', 23),
      ('Hajime', 'Começar', 'Arbitragem', 'basica', 24),
      ('Matte', 'Parar, esperar', 'Arbitragem', 'basica', 25),
      ('Sono-mama', 'Não se mexam, fiquem como estão', 'Arbitragem', 'basica', 26),
      ('Yoshi', 'Continuar (após sono-mama)', 'Arbitragem', 'basica', 27),
      ('Sore-made', 'Fim da luta', 'Arbitragem', 'basica', 28),
      ('Ippon', 'Ponto completo, vitória', 'Arbitragem', 'basica', 29),
      ('Waza-ari', 'Meio ponto', 'Arbitragem', 'basica', 30),
      ('Osaekomi', 'Imobilização valendo', 'Arbitragem', 'basica', 31),
      ('Toketa', 'Imobilização desfeita', 'Arbitragem', 'basica', 32),
      ('Shido', 'Punição leve', 'Arbitragem', 'basica', 33),
      ('Hansoku-make', 'Desclassificação', 'Arbitragem', 'basica', 34),
      ('Hantei', 'Decisão dos árbitros', 'Arbitragem', 'basica', 35),
      ('Maitta', 'Desisto (bater para desistir)', 'Arbitragem', 'basica', 36),
      ('Kumi-kata', 'Forma de pegar no judogi (pegada)', 'Fundamentos', 'basica', 37),
      ('Shisei', 'Postura', 'Fundamentos', 'basica', 38),
      ('Shizen-tai', 'Postura natural', 'Fundamentos', 'basica', 39),
      ('Jigo-tai', 'Postura defensiva', 'Fundamentos', 'basica', 40),
      ('Kuzushi', 'Desequilíbrio', 'Fundamentos', 'basica', 41),
      ('Tsukuri', 'Preparação, encaixe', 'Fundamentos', 'basica', 42),
      ('Kake', 'Execução, projeção', 'Fundamentos', 'basica', 43),
      ('Tai-sabaki', 'Giro, movimentação do corpo', 'Fundamentos', 'basica', 44),
      ('Shintai', 'Deslocamento', 'Fundamentos', 'basica', 45),
      ('Tsugi-ashi', 'Passo seguido (um pé segue o outro)', 'Fundamentos', 'basica', 46),
      ('Ayumi-ashi', 'Passo normal, alternado', 'Fundamentos', 'basica', 47),
      ('Ukemi', 'Queda, amortecimento', 'Fundamentos', 'basica', 48),
      ('Randori', 'Treino livre', 'Treino', 'basica', 49),
      ('Uchi-komi', 'Repetição da entrada da técnica', 'Treino', 'basica', 50),
      ('Nage-komi', 'Repetição com projeção', 'Treino', 'basica', 51),
      ('Kata', 'Forma, sequência pré-definida', 'Treino', 'basica', 52),
      ('Shiai', 'Competição, luta oficial', 'Treino', 'basica', 53),
      ('Nage-waza', 'Técnicas de projeção', 'Técnicas', 'basica', 54),
      ('Katame-waza', 'Técnicas de controle (solo)', 'Técnicas', 'basica', 55),
      ('Tachi-waza', 'Técnicas em pé', 'Técnicas', 'basica', 56),
      ('Ne-waza', 'Técnicas no solo', 'Técnicas', 'basica', 57),
      ('Osaekomi-waza', 'Técnicas de imobilização', 'Técnicas', 'basica', 58),
      ('Shime-waza', 'Técnicas de estrangulamento', 'Técnicas', 'basica', 59),
      ('Kansetsu-waza', 'Técnicas de chave de articulação', 'Técnicas', 'basica', 60),
      ('Te-waza', 'Técnicas de braço/mão', 'Técnicas', 'ampliada', 1),
      ('Koshi-waza', 'Técnicas de quadril', 'Técnicas', 'ampliada', 2),
      ('Ashi-waza', 'Técnicas de perna/pé', 'Técnicas', 'ampliada', 3),
      ('Sutemi-waza', 'Técnicas de sacrifício', 'Técnicas', 'ampliada', 4),
      ('Ma-sutemi-waza', 'Sacrifício de costas', 'Técnicas', 'ampliada', 5),
      ('Yoko-sutemi-waza', 'Sacrifício lateral', 'Técnicas', 'ampliada', 6),
      ('Gokyo', 'Os cinco grupos de técnicas do Kodokan', 'Técnicas', 'ampliada', 7),
      ('Kodokan', 'Instituto fundado por Jigoro Kano', 'História', 'ampliada', 8),
      ('Jigoro Kano', 'Criador do judô (1882)', 'História', 'ampliada', 9),
      ('Seiryoku zenyo', 'Máxima eficiência com mínimo esforço', 'Princípios', 'ampliada', 10),
      ('Jita kyoei', 'Bem-estar e benefício mútuo', 'Princípios', 'ampliada', 11),
      ('Ju', 'Suavidade, ceder', 'Princípios', 'ampliada', 12),
      ('Do', 'Caminho', 'Princípios', 'ampliada', 13),
      ('Kiai', 'Grito de energia', 'Treino', 'ampliada', 14),
      ('Taiso', 'Ginástica, aquecimento', 'Treino', 'ampliada', 15),
      ('Kaeshi-waza', 'Técnicas de contra-ataque', 'Técnicas', 'ampliada', 16),
      ('Renraku-waza', 'Combinação de técnicas', 'Técnicas', 'ampliada', 17),
      ('Migi', 'Direita', 'Direções', 'ampliada', 18),
      ('Hidari', 'Esquerda', 'Direções', 'ampliada', 19),
      ('Mae', 'Frente', 'Direções', 'ampliada', 20),
      ('Ushiro', 'Trás', 'Direções', 'ampliada', 21),
      ('Yoko', 'Lado', 'Direções', 'ampliada', 22),
      ('O', 'Grande', 'Palavras das técnicas', 'ampliada', 23),
      ('Ko', 'Pequeno', 'Palavras das técnicas', 'ampliada', 24),
      ('Uchi', 'Por dentro', 'Palavras das técnicas', 'ampliada', 25),
      ('Soto', 'Por fora', 'Palavras das técnicas', 'ampliada', 26),
      ('Gari', 'Ceifada', 'Palavras das técnicas', 'ampliada', 27),
      ('Harai', 'Varrida', 'Palavras das técnicas', 'ampliada', 28),
      ('Guruma', 'Roda', 'Palavras das técnicas', 'ampliada', 29),
      ('Otoshi', 'Queda', 'Palavras das técnicas', 'ampliada', 30),
      ('Gaeshi', 'Reversão', 'Palavras das técnicas', 'ampliada', 31),
      ('Nage', 'Projeção', 'Palavras das técnicas', 'ampliada', 32),
      ('Gatame', 'Controle, imobilização', 'Palavras das técnicas', 'ampliada', 33),
      ('Jime', 'Estrangulamento', 'Palavras das técnicas', 'ampliada', 34),
      ('Eri', 'Gola', 'Corpo e judogi', 'ampliada', 35),
      ('Sode', 'Manga', 'Corpo e judogi', 'ampliada', 36),
      ('Hiza', 'Joelho', 'Corpo e judogi', 'ampliada', 37),
      ('Kata (ombro)', 'Ombro', 'Corpo e judogi', 'ampliada', 38),
      ('Ude', 'Braço', 'Corpo e judogi', 'ampliada', 39),
      ('Ashi', 'Perna, pé', 'Corpo e judogi', 'ampliada', 40),
      ('Ichi', 'Um', 'Números', 'ampliada', 41),
      ('Ni', 'Dois', 'Números', 'ampliada', 42),
      ('San', 'Três', 'Números', 'ampliada', 43),
      ('Shi / Yon', 'Quatro', 'Números', 'ampliada', 44),
      ('Go', 'Cinco', 'Números', 'ampliada', 45),
      ('Roku', 'Seis', 'Números', 'ampliada', 46),
      ('Shichi / Nana', 'Sete', 'Números', 'ampliada', 47),
      ('Hachi', 'Oito', 'Números', 'ampliada', 48),
      ('Ku / Kyu', 'Nove', 'Números', 'ampliada', 49),
      ('Ju (número)', 'Dez', 'Números', 'ampliada', 50)
    ) as v(t, s, c, l, o)
   where not exists (select 1 from vocabulario where academia_id = p_acad);
$$;

select semear_vocabulario(id) from academias where slug in ('dojo-alcantara', 'academia-piloto', 'projeto-social-michel');

-- ---------- Judô Clube Denis (base para mostrar ao professor) ----------
do $$
declare jc uuid; mj uuid; eu uuid; m_prof uuid;
begin
  if exists (select 1 from academias where slug = 'judo-clube-denis') then return; end if;
  select id into eu from perfis where lower(email) = 'judo.matheus.alcantara@gmail.com' limit 1;

  insert into academias (slug, nome, slogan, sobre, cidade, cores, no_diretorio, tipo, modulos)
  values ('judo-clube-denis', 'Judô Clube Denis', 'Tradição e disciplina no tatame.',
          'Escreva aqui a história do clube: quando começou, quem fundou e as conquistas. (Edite em Personalizar academia.)',
          'Três Rios - RJ', '{"primaria":"#1d4ed8","secundaria":"#0b0b12"}', false, 'academia',
          '{"sobre":true,"propaganda":false,"calendario":true,"avisos":true,"ranking":true,"feed":true,
            "materiais":true,"mensalidades":true,"carteirinha":true,"campeonatos":true,"aula_experimental":true,
            "feedback":true,"ia":false,"tecnicas":false,"galeria":false}')
  returning id into jc;

  insert into modalidades (academia_id, nome, cor, icone, graduacoes, cores_graduacoes, ordem)
  values (jc, 'Judô', '#1d4ed8', '🥋',
          array['Branca','Azul','Amarela','Laranja','Verde','Roxa','Marrom','Preta'],
          array['#f5f5f5','#1d4ed8','#facc15','#f97316','#16a34a','#7c3aed','#78350f','#111111'], 1)
  returning id into mj;

  if eu is not null then
    insert into membros (academia_id, perfil_id, papel) values (jc, eu, 'admin');
    insert into membros (academia_id, perfil_id, papel) values (jc, eu, 'professor') returning id into m_prof;
    insert into professores_modalidades (membro_id, modalidade_id, graduacao) values (m_prof, mj, 'Faixa preta 2º dan');
  end if;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico)
  values (jc, mj, m_prof, 'Judô Infantil', 'infantil'), (jc, mj, m_prof, 'Judô Adulto', 'adulto');
end $$;


-- #####################################################################
-- PARTE 5 — ATUALIZAÇÃO 02
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 02
-- Rode no SQL Editor. NÃO apaga nada: só acrescenta.
-- Novidades: meta semanal de estudo, placar da turma, lembrete de estudo
-- na sexta, pronúncia (kana) nas palavras e técnicas.
-- =====================================================================

-- Meta semanal de estudo (quizzes e roletas) por academia
alter table academias add column if not exists meta_estudo_semanal int default 3;

-- Escrita em kana (japonês) para a pronúncia sair certa no áudio.
-- Se ficar vazio, o app converte o romaji sozinho.
alter table vocabulario add column if not exists kana text;
alter table tecnicas    add column if not exists kana text;

-- Placar de estudo: pontos = acertos nos quizzes (A, B, C) + 2 por sessão de roleta
create or replace function placar_estudo(p_acad uuid, p_de date, p_ate date)
returns table (membro_id uuid, nome text, apelido text, foto_url text,
               atividades int, quizzes int, roletas int, pontos int, meta_ok boolean, posicao bigint)
language sql stable security definer set search_path = public as $$
  with r as (
    select q.membro_id,
           count(*)::int                                           as atividades,
           count(*) filter (where q.modo like 'quiz%')::int        as quizzes,
           count(*) filter (where q.modo like 'roleta%')::int      as roletas,
           (coalesce(sum(q.acertos) filter (where q.modo like 'quiz%'), 0)
            + 2 * count(*) filter (where q.modo like 'roleta%'))::int as pontos
      from quiz_resultados q
     where q.academia_id = p_acad
       and (q.criado_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate
     group by q.membro_id
  )
  select r.membro_id, pf.nome, pf.apelido, pf.foto_url, r.atividades, r.quizzes, r.roletas, r.pontos,
         r.atividades >= coalesce(ac.meta_estudo_semanal, 3),
         dense_rank() over (order by r.pontos desc)
    from r
    join membros m   on m.id = r.membro_id and m.ativo
    join perfis pf   on pf.id = m.perfil_id
    join academias ac on ac.id = p_acad
   where participo(p_acad)
   order by r.pontos desc, pf.nome;
$$;

-- Sexta-feira: lembra quem ainda não bateu a meta da semana
create or replace function lembrete_estudo() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_seg  date := v_hoje - ((extract(isodow from v_hoje)::int) - 1);
  v_n int := 0; r record;
begin
  for r in
    select m.id, m.perfil_id, m.academia_id, ac.meta_estudo_semanal as meta,
           (select count(*) from quiz_resultados q where q.membro_id = m.id
             and (q.criado_em at time zone 'America/Sao_Paulo')::date >= v_seg) as feitas
      from membros m
      join academias ac on ac.id = m.academia_id and ac.ativa
                       and coalesce((ac.modulos->>'tecnicas')::boolean, false)
     where m.ativo and m.papel = 'aluno'
  loop
    if r.feitas >= r.meta then continue; end if;
    insert into lembretes_enviados (chave) values ('estudo:' || r.id || ':' || v_seg) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'estudo', '🧠 Meta de estudo da semana',
           'Você fez ' || r.feitas || ' de ' || r.meta || ' atividades. Faltam ' || (r.meta - r.feitas)
             || ' até domingo: um quiz rapidinho já conta!', '/estudar'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Agenda o lembrete para toda sexta às 10h (13h UTC), se o pg_cron estiver ligado
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembrete-estudo', '0 13 * * 5', 'select lembrete_estudo()');
  end if;
exception when others then
  raise notice 'Lembrete de estudo não agendado: %', sqlerrm;
end $$;


-- #####################################################################
-- PARTE 6 — ATUALIZAÇÃO 03
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 03
-- Rode no SQL Editor. NÃO apaga nada: só acrescenta.
-- Novidades: desafio do dia, flashcards, simulado, títulos/conquistas,
-- combinações e contragolpes, contrato digital, despesas, indique um
-- amigo, painel do dono da plataforma e lembrete de backup.
-- =====================================================================

-- ---------- Ajustes em tabelas existentes ----------
alter table academias add column if not exists contrato_texto       text;
alter table academias add column if not exists contrato_versao      text;
alter table academias add column if not exists recompensa_indicacao text;
alter table perfis    add column if not exists titulo_escolhido     text;
alter table solicitacoes_cadastro add column if not exists indicado_por uuid references membros(id) on delete set null;

alter table consentimentos drop constraint if exists consentimentos_tipo_check;
alter table consentimentos add constraint consentimentos_tipo_check check (tipo in ('imagem','biometria','contrato'));

-- ---------- Novas tabelas ----------
create table if not exists desafios_dia (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  data         date not null,
  tipo         text not null,              -- palavra | tecnica
  pergunta     text not null,
  resposta     text not null,
  opcoes       text[] not null,
  falar        text,                       -- termo em japonês para o áudio
  unique (academia_id, data)
);

create table if not exists flashcards (
  membro_id    uuid not null references membros(id) on delete cascade,
  tipo         text not null check (tipo in ('palavra','tecnica')),
  item_id      uuid not null,
  caixa        int not null default 1,     -- 1 a 5 (método Leitner)
  proxima      date not null default current_date,
  atualizado   timestamptz default now(),
  primary key (membro_id, tipo, item_id)
);

create table if not exists tecnica_relacoes (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  tecnica_id     uuid not null references tecnicas(id) on delete cascade,
  relacionada_id uuid not null references tecnicas(id) on delete cascade,
  tipo           text not null check (tipo in ('combinacao','contragolpe')),
  observacao     text,
  unique (tecnica_id, relacionada_id, tipo)
);

create table if not exists conquistas (
  membro_id      uuid not null references membros(id) on delete cascade,
  academia_id    uuid not null references academias(id) on delete cascade,
  codigo         text not null,
  titulo         text not null,
  icone          text,
  conquistada_em timestamptz default now(),
  primary key (membro_id, codigo)
);

create table if not exists indicacoes (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references academias(id) on delete cascade,
  indicador_id     uuid not null references membros(id) on delete cascade,
  indicado_nome    text not null,
  indicado_membro  uuid references membros(id) on delete set null,
  status           text not null default 'aprovada' check (status in ('aprovada','recompensa_entregue')),
  criado_em        timestamptz default now()
);

create table if not exists despesas (
  id              uuid primary key default gen_random_uuid(),
  academia_id     uuid not null references academias(id) on delete cascade,
  data            date not null default current_date,
  descricao       text not null,
  categoria       text,                    -- aluguel, luz, água, material, manutenção...
  valor           numeric(10,2) not null,
  comprovante_url text,
  criado_por      uuid references membros(id) on delete set null,
  criado_em       timestamptz default now()
);

-- O que cada academia paga para você (dono da plataforma)
create table if not exists plataforma_contratos (
  academia_id    uuid primary key references academias(id) on delete cascade,
  valor_mensal   numeric(10,2) not null default 0,
  dia_vencimento int not null default 10,
  inicio         date default current_date,
  ativo          boolean default true,
  observacao     text
);
create table if not exists plataforma_pagamentos (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  competencia  date not null,
  valor        numeric(10,2) not null,
  pago_em      date default current_date,
  forma        text,
  unique (academia_id, competencia)
);

alter table desafios_dia          enable row level security;
alter table flashcards            enable row level security;
alter table tecnica_relacoes      enable row level security;
alter table conquistas            enable row level security;
alter table indicacoes            enable row level security;
alter table despesas              enable row level security;
alter table plataforma_contratos  enable row level security;
alter table plataforma_pagamentos enable row level security;

-- ---------- Regras de acesso ----------
drop policy if exists ver on desafios_dia;
create policy ver on desafios_dia for select using (participo(academia_id));

drop policy if exists meus on flashcards;
drop policy if exists equipe_ve on flashcards;
create policy meus on flashcards for all
  using (membro_id in (select meus_membros())) with check (membro_id in (select meus_membros()));
create policy equipe_ve on flashcards for select using (sou_equipe(acad_membro(membro_id)));

drop policy if exists ver on tecnica_relacoes;
drop policy if exists gerir on tecnica_relacoes;
create policy ver on tecnica_relacoes for select using (participo(academia_id));
create policy gerir on tecnica_relacoes for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

drop policy if exists ver on conquistas;
create policy ver on conquistas for select using (participo(academia_id));

drop policy if exists ver on indicacoes;
drop policy if exists gerir on indicacoes;
create policy ver on indicacoes for select using (indicador_id in (select meus_membros()) or sou_equipe(academia_id));
create policy gerir on indicacoes for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

drop policy if exists gerir on despesas;
create policy gerir on despesas for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));

drop policy if exists master on plataforma_contratos;
drop policy if exists master on plataforma_pagamentos;
create policy master on plataforma_contratos  for all using (sou_master()) with check (sou_master());
create policy master on plataforma_pagamentos for all using (sou_master()) with check (sou_master());

-- ---------- Títulos e conquistas ----------
create or replace function avaliar_conquistas(p_membro uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int := 0; r record; c record;
begin
  for r in
    select m.id, m.academia_id, m.perfil_id, coalesce(ac.meta_estudo_semanal, 3) as meta
      from membros m join academias ac on ac.id = m.academia_id
     where m.ativo and m.papel = 'aluno' and (p_membro is null or m.id = p_membro)
  loop
    for c in
      select * from (values
        ('primeiro-quiz', '🎓', 'Primeiros passos', exists (select 1 from quiz_resultados q where q.membro_id = r.id and q.modo like 'quiz%')),
        ('gabaritou', '💯', 'Gabaritou', exists (select 1 from quiz_resultados q where q.membro_id = r.id and q.total >= 10 and q.acertos = q.total)),
        ('estudioso', '📚', 'Estudioso', (select count(*) from quiz_resultados q where q.membro_id = r.id) >= 30),
        ('mestre-palavras', '🈴', 'Mestre das palavras', (select count(*) from quiz_resultados q where q.membro_id = r.id
                                     and q.modo in ('quiz-palavra','quiz-significado') and q.total > 0 and q.acertos >= q.total * 0.9) >= 5),
        ('disciplina', '🔥', 'Disciplina', (select count(*) from (select date_trunc('week', q.criado_em) from quiz_resultados q
                                     where q.membro_id = r.id group by 1 having count(*) >= r.meta) s) >= 4),
        ('desafiante', '⚡', 'Desafiante', (select count(*) from quiz_resultados q where q.membro_id = r.id and q.modo = 'desafio' and q.acertos = 1) >= 7),
        ('pronto-exame', '🥋', 'Pronto pro exame', exists (select 1 from quiz_resultados q where q.membro_id = r.id and q.modo = 'simulado' and q.total >= 10 and q.acertos >= 9)),
        ('treinos-50', '💪', '50 treinos', (select count(*) from presencas p where p.membro_id = r.id) >= 50),
        ('treinos-100', '🏅', '100 treinos', (select count(*) from presencas p where p.membro_id = r.id) >= 100),
        ('treinos-250', '🏆', '250 treinos', (select count(*) from presencas p where p.membro_id = r.id) >= 250),
        ('embaixador', '🤝', 'Embaixador', exists (select 1 from indicacoes i where i.indicador_id = r.id)),
        ('medalhista', '🥇', 'Medalhista', exists (select 1 from inscricoes_evento i where i.membro_id = r.id and i.resultado in ('ouro','prata','bronze')))
      ) as t(codigo, icone, titulo, ok)
    loop
      if not c.ok then continue; end if;
      insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
      values (r.id, r.academia_id, c.codigo, c.titulo, c.icone) on conflict do nothing;
      if found then
        v_n := v_n + 1;
        insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
        values (r.academia_id, r.perfil_id, 'conquista', c.icone || ' Novo título: ' || c.titulo,
                'Você ganhou o título “' || c.titulo || '”. Escolha qual mostrar no seu perfil!', '/meu');
      end if;
    end loop;
  end loop;
  return v_n;
end $$;

-- Ao terminar um quiz/roleta, confere se ganhou título
create or replace function conquista_apos_estudo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform avaliar_conquistas(new.membro_id);
  return new;
end $$;
drop trigger if exists trg_conquista_estudo on quiz_resultados;
create trigger trg_conquista_estudo after insert on quiz_resultados
for each row execute function conquista_apos_estudo();

-- Títulos de cada aluno (para mostrar no ranking e no perfil)
create or replace view titulos_alunos as
select c.membro_id, c.academia_id,
       array_agg(c.icone || ' ' || c.titulo order by c.conquistada_em) as titulos,
       (select coalesce(c2.icone || ' ' || c2.titulo, null) from conquistas c2
          join membros m2 on m2.id = c2.membro_id join perfis p2 on p2.id = m2.perfil_id
         where c2.membro_id = c.membro_id and c2.codigo = p2.titulo_escolhido) as titulo_principal
  from conquistas c
 where participo(c.academia_id)
 group by c.membro_id, c.academia_id;

-- ---------- Desafio do dia ----------
create or replace function gerar_desafios() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  a record; v record; t record; v_n int := 0; v_ops text[];
begin
  for a in
    select ac.id from academias ac
     where ac.ativa and coalesce((ac.modulos->>'tecnicas')::boolean, false)
       and not exists (select 1 from desafios_dia d where d.academia_id = ac.id and d.data = v_hoje)
  loop
    -- dia par: palavra; dia ímpar: técnica (se houver)
    if extract(day from v_hoje)::int % 2 = 0 or not exists (select 1 from tecnicas where academia_id = a.id and nome_original is not null) then
      select * into v from vocabulario where academia_id = a.id order by random() limit 1;
      if not found then continue; end if;
      select array_agg(x) into v_ops from (
        select v.significado as x
        union all (select significado from vocabulario where academia_id = a.id and id <> v.id and significado <> v.significado order by random() limit 2)
      ) s;
      insert into desafios_dia (academia_id, data, tipo, pergunta, resposta, opcoes, falar)
      values (a.id, v_hoje, 'palavra', 'O que significa “' || v.termo || '”?', v.significado,
              (select array_agg(x order by random()) from unnest(v_ops) x), v.termo);
    else
      select * into t from tecnicas where academia_id = a.id and nome_original is not null
         and grupo not in ('taiso','ukemi','kata') order by random() limit 1;
      select array_agg(x) into v_ops from (
        select t.nome as x
        union all (select nome from tecnicas where academia_id = a.id and id <> t.id and nome <> t.nome
                    and grupo not in ('taiso','ukemi','kata') order by random() limit 2)
      ) s;
      insert into desafios_dia (academia_id, data, tipo, pergunta, resposta, opcoes, falar)
      values (a.id, v_hoje, 'tecnica', 'O que quer dizer “' || t.nome_original || '”?', t.nome,
              (select array_agg(x order by random()) from unnest(v_ops) x), t.nome_original);
    end if;

    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select a.id, m.perfil_id, 'desafio', '⚡ Desafio do dia', 'Uma pergunta rápida vale pontos no placar. Bora?', '/estudar'
      from membros m where m.academia_id = a.id and m.ativo and m.papel = 'aluno';
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------- Painel do dono da plataforma ----------
create or replace function resumo_master()
returns table (academia_id uuid, nome text, slug text, tipo text, ativa boolean,
               alunos_ativos int, novos_mes int, presenca_30d numeric, recebido_mes numeric, atrasado numeric,
               proximo_evento text, proximo_evento_data timestamptz,
               plataforma_valor numeric, plataforma_dia int, plataforma_pago_mes boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.nome, a.slug, a.tipo, a.ativa,
         (select count(*) from membros m where m.academia_id = a.id and m.papel = 'aluno' and m.ativo)::int,
         (select count(*) from membros m where m.academia_id = a.id and m.papel = 'aluno'
            and m.entrou_em >= date_trunc('month', current_date))::int,
         (select round(100.0 * count(*) filter (where f.presente) / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1)
            from frequencia_aulas f where f.academia_id = a.id and f.data > current_date - 30),
         (select coalesce(sum(coalesce(c.valor_pago, c.valor)), 0) from cobrancas c where c.academia_id = a.id
            and c.status = 'paga' and c.pago_em >= date_trunc('month', current_date)),
         (select coalesce(sum(c.valor), 0) from cobrancas c where c.academia_id = a.id and c.status = 'aberta' and c.vencimento < current_date),
         (select e.titulo from eventos e where e.academia_id = a.id and e.inicio > now() and e.tipo in ('campeonato','prova','evento') order by e.inicio limit 1),
         (select e.inicio from eventos e where e.academia_id = a.id and e.inicio > now() and e.tipo in ('campeonato','prova','evento') order by e.inicio limit 1),
         pc.valor_mensal, pc.dia_vencimento,
         exists (select 1 from plataforma_pagamentos pp where pp.academia_id = a.id and pp.competencia = date_trunc('month', current_date)::date)
    from academias a
    left join plataforma_contratos pc on pc.academia_id = a.id and pc.ativo
   where sou_master()
   order by a.nome;
$$;

create or replace function calendario_master(p_dias int default 45)
returns table (academia text, slug text, tipo text, titulo text, inicio timestamptz, local text)
language sql stable security definer set search_path = public as $$
  select a.nome, a.slug, e.tipo, e.titulo, e.inicio, e.local
    from eventos e join academias a on a.id = e.academia_id
   where sou_master() and e.inicio between now() and now() + make_interval(days => p_dias)
     and e.tipo <> 'feriado'
   order by e.inicio;
$$;

-- ---------- Lembrete de backup (segunda, para os admins) ----------
create or replace function lembrete_backup() returns int
language plpgsql security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_n int;
begin
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select m.academia_id, m.perfil_id, 'backup', '💾 Backup da semana',
         'Baixe a planilha com alunos, presenças e mensalidades em Personalizar academia → Backup.', '/config'
    from membros m join academias ac on ac.id = m.academia_id and ac.ativa
   where m.ativo and m.papel = 'admin'
     and not exists (select 1 from lembretes_enviados le where le.chave = 'backup:' || m.id || ':' || v_hoje);
  get diagnostics v_n = row_count;
  insert into lembretes_enviados (chave)
  select 'backup:' || m.id || ':' || v_hoje from membros m where m.ativo and m.papel = 'admin'
  on conflict do nothing;
  return v_n;
end $$;

-- ---------- Agendamentos (se o pg_cron estiver ligado) ----------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('desafio-do-dia', '0 11 * * *', 'select gerar_desafios()');          -- 8h
    perform cron.schedule('conquistas',     '30 6 * * *', 'select avaliar_conquistas()');      -- 3h30
    perform cron.schedule('lembrete-backup', '0 12 * * 1', 'select lembrete_backup()');         -- seg 9h
  end if;
exception when others then
  raise notice 'Agendamentos não criados: %', sqlerrm;
end $$;

-- Gera o primeiro desafio e os títulos já agora
select gerar_desafios();
select avaliar_conquistas();

-- ---------- Placar: desafio do dia vale 3 pontos, flashcards e simulado contam ----------
create or replace function placar_estudo(p_acad uuid, p_de date, p_ate date)
returns table (membro_id uuid, nome text, apelido text, foto_url text,
               atividades int, quizzes int, roletas int, pontos int, meta_ok boolean, posicao bigint)
language sql stable security definer set search_path = public as $$
  with r as (
    select q.membro_id,
           count(*)::int                                                   as atividades,
           count(*) filter (where q.modo like 'quiz%' or q.modo in ('simulado','flashcards'))::int as quizzes,
           count(*) filter (where q.modo like 'roleta%')::int              as roletas,
           (coalesce(sum(q.acertos) filter (where q.modo like 'quiz%' or q.modo in ('simulado','flashcards')), 0)
            + 3 * coalesce(sum(q.acertos) filter (where q.modo = 'desafio'), 0)
            + 2 * count(*) filter (where q.modo like 'roleta%'))::int       as pontos
      from quiz_resultados q
     where q.academia_id = p_acad
       and (q.criado_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate
     group by q.membro_id
  )
  select r.membro_id, pf.nome, pf.apelido, pf.foto_url, r.atividades, r.quizzes, r.roletas, r.pontos,
         r.atividades >= coalesce(ac.meta_estudo_semanal, 3),
         dense_rank() over (order by r.pontos desc)
    from r
    join membros m    on m.id = r.membro_id and m.ativo
    join perfis pf    on pf.id = m.perfil_id
    join academias ac on ac.id = p_acad
   where participo(p_acad)
   order by r.pontos desc, pf.nome;
$$;


-- #####################################################################
-- PARTE 7 — ATUALIZAÇÃO 04
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 04
-- Rode no SQL Editor. NÃO apaga dados.
-- 1) Permissões por papel: o PROFESSOR só vê e mexe nos alunos das turmas
--    dele; o ADMIN vê tudo da academia (e pode também ser professor).
--    Mensalidades e despesas: só o admin.
-- 2) Temporadas (trimestres) com títulos de campeão.
-- 3) Tema minimalista (claro) como padrão das academias novas.
-- =====================================================================

-- ---------- Funções de permissão ----------
create or replace function turma_da_aula(a uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select turma_id from aulas where id = a;
$$;

-- Sou professor de alguma turma em que este aluno está?
create or replace function sou_professor_do_membro(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matriculas mt join turmas t on t.id = mt.turma_id
     where mt.membro_id = m and mt.status <> 'encerrada'
       and t.professor_id in (select meus_membros())
  );
$$;

-- Posso ver este aluno? (eu mesmo, admin da academia ou professor dele)
create or replace function vejo_aluno(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or m in (select meus_membros())
      or sou_admin(acad_membro(m)) or sou_professor_do_membro(m);
$$;

-- Posso cuidar desta turma? (admin ou o professor dela)
create or replace function cuido_da_turma(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_admin(acad_turma(t))
      or exists (select 1 from turmas where id = t and professor_id in (select meus_membros()));
$$;

-- Equipe que pode ver os dados desta pessoa
create or replace function sou_equipe_do_perfil(pf uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or exists (
    select 1 from membros m
     where m.perfil_id = pf
       and (sou_admin(m.academia_id)
            or sou_professor_do_membro(m.id)
            or (m.papel <> 'aluno' and sou_equipe(m.academia_id)))
  );
$$;

-- ---------- Regras de acesso refeitas ----------
-- membros
drop policy if exists ver on membros;
drop policy if exists editar on membros;
create policy ver on membros for select
  using (id in (select meus_membros()) or sou_admin(academia_id)
         or (papel <> 'aluno' and sou_equipe(academia_id)) or sou_professor_do_membro(id));
create policy editar on membros for update
  using (sou_admin(academia_id) or (papel = 'aluno' and sou_professor_do_membro(id)));

-- turmas e horários
drop policy if exists gerir on turmas;
create policy gerir on turmas for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));
drop policy if exists gerir on horarios;
create policy gerir on horarios for all using (cuido_da_turma(turma_id)) with check (cuido_da_turma(turma_id));

-- matrículas, aulas e presenças
drop policy if exists ver on matriculas;
drop policy if exists gerir on matriculas;
create policy ver on matriculas for select using (membro_id in (select meus_membros()) or cuido_da_turma(turma_id));
create policy gerir on matriculas for all using (cuido_da_turma(turma_id)) with check (cuido_da_turma(turma_id));

drop policy if exists gerir on aulas;
create policy gerir on aulas for all using (cuido_da_turma(turma_id)) with check (cuido_da_turma(turma_id));

drop policy if exists ver on presencas;
drop policy if exists gerir on presencas;
create policy ver on presencas for select using (membro_id in (select meus_membros()) or cuido_da_turma(turma_da_aula(aula_id)));
create policy gerir on presencas for all using (cuido_da_turma(turma_da_aula(aula_id))) with check (cuido_da_turma(turma_da_aula(aula_id)));

-- graduações, exames, carteirinhas
drop policy if exists ver on graduacoes;
drop policy if exists gerir on graduacoes;
create policy ver on graduacoes for select using (vejo_aluno(membro_id));
create policy gerir on graduacoes for all
  using (sou_admin(acad_membro(membro_id)) or sou_professor_do_membro(membro_id))
  with check (sou_admin(acad_membro(membro_id)) or sou_professor_do_membro(membro_id));

drop policy if exists ver on exames_faixa;
drop policy if exists gerir on exames_faixa;
create policy ver on exames_faixa for select using (vejo_aluno(membro_id));
create policy gerir on exames_faixa for all
  using (sou_admin(academia_id) or sou_professor_do_membro(membro_id))
  with check (sou_admin(academia_id) or sou_professor_do_membro(membro_id));

drop policy if exists ver on carteirinhas;
drop policy if exists gerir on carteirinhas;
create policy ver on carteirinhas for select using (vejo_aluno(membro_id));
create policy gerir on carteirinhas for all
  using (sou_admin(academia_id) or sou_professor_do_membro(membro_id))
  with check (sou_admin(academia_id) or sou_professor_do_membro(membro_id));

-- ausências e pendências
drop policy if exists ver on ausencias;
drop policy if exists avaliar on ausencias;
drop policy if exists apagar on ausencias;
create policy ver on ausencias for select using (vejo_aluno(membro_id));
create policy avaliar on ausencias for update using (sou_admin(acad_membro(membro_id)) or sou_professor_do_membro(membro_id));
create policy apagar on ausencias for delete
  using (sou_admin(acad_membro(membro_id)) or sou_professor_do_membro(membro_id)
         or (membro_id in (select meus_membros()) and status = 'pendente'));
drop policy if exists avisar on ausencias;
create policy avisar on ausencias for insert
  with check ((membro_id in (select meus_membros()) and status = 'pendente')
              or sou_admin(acad_membro(membro_id)) or sou_professor_do_membro(membro_id));

drop policy if exists ver on pendencias;
drop policy if exists gerir on pendencias;
create policy ver on pendencias for select
  using (sou_admin(academia_id) or sou_professor_do_membro(membro_id)
         or (visivel_aluno and membro_id in (select meus_membros())));
create policy gerir on pendencias for all
  using (sou_admin(academia_id) or sou_professor_do_membro(membro_id))
  with check (sou_admin(academia_id) or sou_professor_do_membro(membro_id));

-- dinheiro: só o admin (e o próprio aluno vê o dele)
drop policy if exists ver on cobrancas;
drop policy if exists gerir on cobrancas;
create policy ver on cobrancas for select using (membro_id in (select meus_membros()) or sou_admin(academia_id));
create policy gerir on cobrancas for all using (sou_admin(academia_id)) with check (sou_admin(academia_id));
drop policy if exists ver on assinaturas;
drop policy if exists gerir on assinaturas;
create policy ver on assinaturas for select using (membro_id in (select meus_membros()) or sou_admin(acad_membro(membro_id)));
create policy gerir on assinaturas for all using (sou_admin(acad_membro(membro_id))) with check (sou_admin(acad_membro(membro_id)));

-- estudo
drop policy if exists ver on quiz_resultados;
create policy ver on quiz_resultados for select using (vejo_aluno(membro_id));

-- ---------- Temporadas (trimestres) ----------
-- No 1º dia de cada trimestre: os 3 primeiros do placar de estudo e os 3
-- mais assíduos do trimestre anterior ganham um título.
create or replace function fechar_temporada(p_ini date default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ini date := coalesce(p_ini, (date_trunc('quarter', (now() at time zone 'America/Sao_Paulo')::date) - interval '3 months')::date);
  v_fim date := (v_ini + interval '3 months - 1 day')::date;
  v_nome text := extract(quarter from v_ini) || 'º tri/' || to_char(v_ini, 'YY');
  v_n int := 0; r record;
begin
  -- Estudo: pontos no trimestre
  for r in
    select * from (
      select q.academia_id, q.membro_id,
             sum(case when q.modo like 'quiz%' or q.modo in ('simulado','flashcards') then q.acertos
                      when q.modo = 'desafio' then 3 * q.acertos
                      when q.modo like 'roleta%' then 2 else 0 end) as pontos,
             dense_rank() over (partition by q.academia_id order by
               sum(case when q.modo like 'quiz%' or q.modo in ('simulado','flashcards') then q.acertos
                        when q.modo = 'desafio' then 3 * q.acertos
                        when q.modo like 'roleta%' then 2 else 0 end) desc) as pos
        from quiz_resultados q
        join membros m on m.id = q.membro_id and m.ativo
       where (q.criado_em at time zone 'America/Sao_Paulo')::date between v_ini and v_fim
       group by q.academia_id, q.membro_id
    ) s where pos <= 3 and pontos > 0
  loop
    insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
    values (r.membro_id, r.academia_id, 'estudo-' || to_char(v_ini, 'YYYY-Q'),
            case r.pos when 1 then 'Campeão de estudo ' when 2 then 'Vice de estudo ' else '3º no estudo ' end || v_nome,
            case r.pos when 1 then '🏆' when 2 then '🥈' else '🥉' end)
    on conflict do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;

  -- Presença: % no trimestre (mínimo 8 aulas)
  for r in
    select * from (
      select f.academia_id, f.membro_id,
             round(100.0 * count(*) filter (where f.presente) / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1) as pct,
             dense_rank() over (partition by f.academia_id order by
               round(100.0 * count(*) filter (where f.presente) / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1) desc nulls last) as pos
        from frequencia_aulas f
        join membros m on m.id = f.membro_id and m.ativo
       where f.data between v_ini and v_fim
       group by f.academia_id, f.membro_id
      having count(*) filter (where f.presente or not f.justificada) >= 8
    ) s where pos <= 3
  loop
    insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
    values (r.membro_id, r.academia_id, 'presenca-' || to_char(v_ini, 'YYYY-Q'),
            case r.pos when 1 then 'Mais assíduo ' when 2 then '2º mais assíduo ' else '3º mais assíduo ' end || v_nome,
            case r.pos when 1 then '👑' when 2 then '⭐' else '✨' end)
    on conflict do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fechar-temporada', '0 10 1 1,4,7,10 *', 'select fechar_temporada()');
  end if;
exception when others then
  raise notice 'Temporada não agendada: %', sqlerrm;
end $$;

-- ---------- Tema padrão das academias novas: minimalista claro ----------
alter table academias alter column tema set default '{"modo":"claro","fonte":"simples"}'::jsonb;
update academias set tema = '{"modo":"claro","fonte":"simples"}'::jsonb
 where (tema is null or tema = '{}'::jsonb) and slug not in ('academia-piloto', 'dojo-alcantara');
update academias set tema = '{"modo":"escuro","fonte":"esportiva"}'::jsonb
 where (tema is null or tema = '{}'::jsonb) and slug in ('academia-piloto', 'dojo-alcantara');

-- ---------- Logins de teste por modalidade (Academia Piloto) ----------
update perfis set email = 'judo.piloto@example.com'     where email = 'aluno14.piloto@example.com';
update perfis set email = 'muaythai.piloto@example.com' where email = 'aluno12.piloto@example.com';
update perfis set email = 'tkd.piloto@example.com'      where email = 'aluno15.piloto@example.com';
update perfis set email = 'prof.judo.piloto@example.com' where email = 'prof.judo.piloto@example.com';
update perfis p set user_id = u.id from auth.users u
 where p.user_id is null and lower(p.email) = lower(u.email)
   and not exists (select 1 from perfis x where x.user_id = u.id);


-- #####################################################################
-- PARTE 8 — ATUALIZAÇÃO 05
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 05
-- Rode no SQL Editor. NÃO apaga dados.
-- Planos comerciais por academia (Essencial, Profissional, Completo,
-- Fundador, Social e Exclusivo). O plano decide quais funções aparecem.
-- Técnicas/estudo continuam exclusivos: só o master liga.
-- =====================================================================

alter table academias add column if not exists plano text not null default 'essencial';
alter table academias drop constraint if exists academias_plano_check;
alter table academias add constraint academias_plano_check
  check (plano in ('essencial','profissional','base','intermediario','completo','fundador','social','exclusivo'));

-- Academias que já existem
update academias set plano = 'completo'  where slug in ('academia-piloto', 'judo-clube-denis', 'clube-de-luta-exemplo') and plano = 'essencial';
update academias set plano = 'exclusivo' where slug = 'dojo-alcantara';
update academias set plano = 'social'    where tipo = 'projeto_social';

-- Só o master pode mudar o plano e ligar as técnicas
create or replace function proteger_plano() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if sou_master() or auth.uid() is null then return new; end if;
  new.plano := old.plano;
  if coalesce((old.modulos->>'tecnicas')::boolean, false) is distinct from coalesce((new.modulos->>'tecnicas')::boolean, false) then
    new.modulos := jsonb_set(coalesce(new.modulos, '{}'::jsonb), '{tecnicas}', to_jsonb(coalesce((old.modulos->>'tecnicas')::boolean, false)));
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_plano on academias;
create trigger trg_proteger_plano before update on academias
for each row execute function proteger_plano();


-- #####################################################################
-- PARTE 9 — ATUALIZAÇÃO 06
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 06
-- Rode no SQL Editor. NÃO apaga dados.
-- 1) Planos novos: Base, Intermediário, Completo (+ Fundador, Social, Exclusivo)
-- 2) Histórico de tudo que é feito em cada academia + registro de erros
-- 3) Pré-check-in ("vou na aula")
-- 4) Aceite dos Termos de Uso e da Política de Privacidade
-- 5) Fotos do feed somem depois de X dias (padrão 30) + uso de espaço
-- 6) Calendário do master sem limite de datas; temporadas por semestre
-- 7) Opção de o professor acompanhar as mensalidades dos alunos dele
-- =====================================================================

-- ---------- 1) Planos ----------
alter table academias drop constraint if exists academias_plano_check;
update academias set plano = 'base'          where plano = 'essencial';
update academias set plano = 'intermediario' where plano = 'profissional';
alter table academias alter column plano set default 'base';
alter table academias add constraint academias_plano_check
  check (plano in ('base','intermediario','completo','fundador','social','exclusivo'));

alter table academias add column if not exists feed_retencao_dias int default 30;
alter table academias add column if not exists professor_ve_mensalidades boolean default false;

-- ---------- 7) Professor acompanha mensalidades (se o admin liberar) ----------
drop policy if exists ver on cobrancas;
create policy ver on cobrancas for select
  using (membro_id in (select meus_membros()) or sou_admin(academia_id)
         or ((select professor_ve_mensalidades from academias where id = academia_id) and sou_professor_do_membro(membro_id)));

-- ---------- 2) Histórico de alterações ----------
-- O histórico fica mesmo se a academia for apagada
alter table historico drop constraint if exists historico_academia_id_fkey;
-- Quem fez o quê, em qual academia, e o que mudou.
create or replace function academia_da_linha(tabela text, linha jsonb) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if linha ? 'academia_id' and linha->>'academia_id' is not null then return (linha->>'academia_id')::uuid; end if;
  if tabela = 'academias' then return (linha->>'id')::uuid; end if;
  if linha ? 'membro_id' then return acad_membro((linha->>'membro_id')::uuid); end if;
  if linha ? 'turma_id' then return acad_turma((linha->>'turma_id')::uuid); end if;
  if tabela = 'perfis' then
    return (select m.academia_id from membros m where m.perfil_id = (linha->>'id')::uuid order by m.entrou_em limit 1);
  end if;
  return null;
end $$;

create or replace function registrar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_novo jsonb; v_velho jsonb; v_mudou jsonb := '{}'::jsonb; k text;
begin
  -- só registra o que as pessoas fazem no app (não as rotinas automáticas)
  if auth.uid() is null then return coalesce(new, old); end if;
  v_novo := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_velho := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_novo) loop
      if k not in ('atualizado', 'atualizada_em', 'ultimo_acesso') and (v_novo->k) is distinct from (v_velho->k) then
        v_mudou := v_mudou || jsonb_build_object(k, jsonb_build_object('de', v_velho->k, 'para', v_novo->k));
      end if;
    end loop;
    if v_mudou = '{}'::jsonb then return new; end if;
  end if;
  insert into historico (academia_id, user_id, acao, tabela, registro_id, detalhes)
  values (academia_da_linha(tg_table_name, coalesce(v_novo, v_velho)), auth.uid(),
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'apagou' end,
          tg_table_name, coalesce(v_novo, v_velho)->>'id',
          case tg_op when 'UPDATE' then v_mudou
                     when 'INSERT' then jsonb_strip_nulls(v_novo - 'descritor' - 'chaves')
                     else jsonb_strip_nulls(v_velho - 'descritor' - 'chaves') end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['academias','perfis','membros','turmas','horarios','modalidades','matriculas','graduacoes',
                           'cobrancas','despesas','eventos','avisos','pendencias','ausencias','planos','assinaturas',
                           'solicitacoes_cadastro','aulas_experimentais','exames_faixa','carteirinhas','tecnicas']
  loop
    execute format('drop trigger if exists trg_historico on %I', t);
    execute format('create trigger trg_historico after insert or update or delete on %I for each row execute function registrar_historico()', t);
  end loop;
end $$;

drop policy if exists ver on historico;
drop policy if exists registrar on historico;
create policy ver on historico for select using (sou_master() or sou_admin(academia_id));

-- Erros que acontecem no app (para o suporte)
create table if not exists erros_app (
  id           bigint generated always as identity primary key,
  academia_id  uuid references academias(id) on delete set null,
  user_id      uuid default auth.uid(),
  pagina       text,
  mensagem     text,
  detalhe      text,
  navegador    text,
  criado_em    timestamptz default now()
);
alter table erros_app enable row level security;
drop policy if exists registrar on erros_app;
drop policy if exists ver on erros_app;
create policy registrar on erros_app for insert with check (true);
create policy ver on erros_app for select using (sou_master());

-- Histórico legível para o master (com nome de quem fez e da academia)
create or replace function atividade_master(p_academia uuid default null, p_limite int default 300)
returns table (quando timestamptz, academia text, quem text, acao text, tabela text, registro_id text, detalhes jsonb)
language sql stable security definer set search_path = public as $$
  select h.quando, a.nome, coalesce(p.nome, u.email, 'sistema'), h.acao, h.tabela, h.registro_id, h.detalhes
    from historico h
    left join academias a on a.id = h.academia_id
    left join perfis p on p.user_id = h.user_id
    left join auth.users u on u.id = h.user_id
   where sou_master() and (p_academia is null or h.academia_id = p_academia)
   order by h.quando desc
   limit p_limite;
$$;

-- ---------- 3) Pré-check-in ----------
create table if not exists pre_checkins (
  horario_id  uuid not null references horarios(id) on delete cascade,
  data        date not null,
  membro_id   uuid not null references membros(id) on delete cascade,
  criado_em   timestamptz default now(),
  primary key (horario_id, data, membro_id)
);
alter table pre_checkins enable row level security;
drop policy if exists meu on pre_checkins;
drop policy if exists ver on pre_checkins;
create policy meu on pre_checkins for all
  using (membro_id in (select meus_membros())) with check (membro_id in (select meus_membros()));
create policy ver on pre_checkins for select
  using (cuido_da_turma((select turma_id from horarios where id = horario_id)) or membro_id in (select meus_membros()));

-- Quantos vão em cada aula (todo mundo da academia vê só o número)
create or replace function contagem_pre_checkin(p_acad uuid, p_de date, p_ate date)
returns table (horario_id uuid, data date, vao int)
language sql stable security definer set search_path = public as $$
  select pc.horario_id, pc.data, count(*)::int
    from pre_checkins pc join horarios h on h.id = pc.horario_id join turmas t on t.id = h.turma_id
   where t.academia_id = p_acad and participo(p_acad) and pc.data between p_de and p_ate
   group by 1, 2;
$$;

-- ---------- 4) Termos de uso e privacidade ----------
create table if not exists aceites_plataforma (
  user_id    uuid not null default auth.uid(),
  documento  text not null check (documento in ('termos','privacidade')),
  versao     text not null,
  aceito_em  timestamptz default now(),
  navegador  text,
  primary key (user_id, documento, versao)
);
alter table aceites_plataforma enable row level security;
drop policy if exists meu on aceites_plataforma;
drop policy if exists master on aceites_plataforma;
create policy meu on aceites_plataforma for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy master on aceites_plataforma for select using (sou_master());

-- ---------- 5) Espaço usado por academia (fotos e arquivos) ----------
create or replace function uso_armazenamento()
returns table (academia_id uuid, nome text, arquivos int, mb numeric, mb_feed numeric)
language sql stable security definer set search_path = public, storage as $$
  select a.id, a.nome,
         count(o.*)::int,
         round(coalesce(sum((o.metadata->>'size')::bigint), 0) / 1048576.0, 1),
         round(coalesce(sum((o.metadata->>'size')::bigint) filter (where o.name like a.id || '/feed/%'), 0) / 1048576.0, 1)
    from academias a
    left join storage.objects o on o.name like a.id || '/%'
   where sou_master()
   group by a.id, a.nome
   order by 4 desc;
$$;

-- Posts do feed mais velhos que o prazo da academia (a limpeza dos arquivos é feita pelo site)
create or replace function posts_vencidos()
returns table (post_id uuid, academia_id uuid, urls text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.academia_id, array_agg(m.url)
    from posts p
    join academias a on a.id = p.academia_id
    left join post_midias m on m.post_id = p.id
   where p.criado_em < now() - make_interval(days => coalesce(a.feed_retencao_dias, 30))
   group by p.id, p.academia_id;
$$;

-- ---------- 6) Calendário do master: qualquer período ----------
create or replace function calendario_master_periodo(p_de date, p_ate date)
returns table (academia text, slug text, tipo text, titulo text, inicio timestamptz, local text, descricao text)
language sql stable security definer set search_path = public as $$
  select a.nome, a.slug, e.tipo, e.titulo, e.inicio, e.local, e.descricao
    from eventos e join academias a on a.id = e.academia_id
   where sou_master() and (e.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate
   order by e.inicio;
$$;

-- Temporadas por semestre (jan–jun e jul–dez)
create or replace function fechar_temporada_semestre() returns int
language sql security definer set search_path = public as $$
  select fechar_temporada(null);
$$;
create or replace function fechar_temporada(p_ini date default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ini date := coalesce(p_ini, case when extract(month from v_hoje) <= 6
                                     then make_date(extract(year from v_hoje)::int - 1, 7, 1)
                                     else make_date(extract(year from v_hoje)::int, 1, 1) end);
  v_fim date := (v_ini + interval '6 months - 1 day')::date;
  v_nome text := case when extract(month from v_ini) = 1 then '1º sem/' else '2º sem/' end || to_char(v_ini, 'YY');
  v_cod text := to_char(v_ini, 'YYYY') || '-S' || case when extract(month from v_ini) = 1 then '1' else '2' end;
  v_n int := 0; r record;
begin
  for r in
    select * from (
      select q.academia_id, q.membro_id,
             sum(case when q.modo like 'quiz%' or q.modo in ('simulado','flashcards') then q.acertos
                      when q.modo = 'desafio' then 3 * q.acertos when q.modo like 'roleta%' then 2 else 0 end) as pontos,
             dense_rank() over (partition by q.academia_id order by
               sum(case when q.modo like 'quiz%' or q.modo in ('simulado','flashcards') then q.acertos
                        when q.modo = 'desafio' then 3 * q.acertos when q.modo like 'roleta%' then 2 else 0 end) desc) as pos
        from quiz_resultados q join membros m on m.id = q.membro_id and m.ativo
       where (q.criado_em at time zone 'America/Sao_Paulo')::date between v_ini and v_fim
       group by q.academia_id, q.membro_id
    ) s where pos <= 3 and pontos > 0
  loop
    insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
    values (r.membro_id, r.academia_id, 'estudo-' || v_cod,
            case r.pos when 1 then 'Campeão de estudo ' when 2 then 'Vice de estudo ' else '3º no estudo ' end || v_nome,
            case r.pos when 1 then '🏆' when 2 then '🥈' else '🥉' end)
    on conflict do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  for r in
    select * from (
      select f.academia_id, f.membro_id,
             round(100.0 * count(*) filter (where f.presente) / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1) as pct,
             dense_rank() over (partition by f.academia_id order by
               round(100.0 * count(*) filter (where f.presente) / nullif(count(*) filter (where f.presente or not f.justificada), 0), 1) desc nulls last) as pos
        from frequencia_aulas f join membros m on m.id = f.membro_id and m.ativo
       where f.data between v_ini and v_fim
       group by f.academia_id, f.membro_id
      having count(*) filter (where f.presente or not f.justificada) >= 12
    ) s where pos <= 3
  loop
    insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
    values (r.membro_id, r.academia_id, 'presenca-' || v_cod,
            case r.pos when 1 then 'Mais assíduo ' when 2 then '2º mais assíduo ' else '3º mais assíduo ' end || v_nome,
            case r.pos when 1 then '👑' when 2 then '⭐' else '✨' end)
    on conflict do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('fechar-temporada'); exception when others then null; end;
    perform cron.schedule('fechar-temporada', '0 10 1 1,7 *', 'select fechar_temporada()');
  end if;
exception when others then
  raise notice 'Temporada não agendada: %', sqlerrm;
end $$;

-- Presença marcada pelo totem
alter table presencas drop constraint if exists presencas_metodo_check;
alter table presencas add constraint presencas_metodo_check
  check (metodo in ('manual','qr_fixo','carteirinha','facial','totem'));


-- #####################################################################
-- PARTE 10 — ATUALIZAÇÃO 07
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 07
-- Rode no SQL Editor. NÃO apaga dados.
-- Página "Minhas turmas": colegas da turma (só quem é da turma vê).
-- =====================================================================

create or replace function colegas_da_turma(p_turma uuid)
returns table (membro_id uuid, nome text, apelido text, foto_url text, faixa text, cor_faixa text, grau int)
language sql stable security definer set search_path = public as $$
  select m.id, pf.nome, pf.apelido, pf.foto_url, pa.faixa, pa.cor_faixa, pa.grau
    from matriculas mt
    join membros m on m.id = mt.membro_id and m.ativo
    join perfis pf on pf.id = m.perfil_id
    left join lateral (
      select g.faixa, g.grau, mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)] as cor_faixa
        from graduacoes g join modalidades mo on mo.id = g.modalidade_id
       where g.membro_id = m.id and g.modalidade_id = (select modalidade_id from turmas where id = p_turma)
       order by g.data desc limit 1
    ) pa on true
   where mt.turma_id = p_turma and mt.status = 'ativa'
     and (cuido_da_turma(p_turma)
          or exists (select 1 from matriculas x where x.turma_id = p_turma and x.status = 'ativa' and x.membro_id in (select meus_membros())))
   order by coalesce(pf.apelido, pf.nome);
$$;

-- Professor da turma (nome e foto) para quem participa da academia
create or replace function professor_da_turma(p_turma uuid)
returns table (nome text, foto_url text)
language sql stable security definer set search_path = public as $$
  select coalesce(pf.apelido, pf.nome), pf.foto_url
    from turmas t join membros m on m.id = t.professor_id join perfis pf on pf.id = m.perfil_id
   where t.id = p_turma and participo(t.academia_id);
$$;


-- #####################################################################
-- PARTE 11 — ATUALIZAÇÃO 08
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 08
-- Rode no SQL Editor. NÃO apaga dados.
-- 1) Índices: deixam as buscas do banco bem mais rápidas
-- 2) Link do grupo de WhatsApp em cada turma
-- 3) Uma função só para montar o app (menos idas e voltas ao banco)
-- =====================================================================

-- ---------- 1) Índices ----------
create index if not exists ix_membros_academia      on membros (academia_id, papel, ativo);
create index if not exists ix_membros_perfil        on membros (perfil_id, ativo);
create index if not exists ix_perfis_user           on perfis (user_id);
create index if not exists ix_perfis_email          on perfis (lower(email));
create index if not exists ix_responsaveis_resp     on responsaveis (responsavel_id);
create index if not exists ix_responsaveis_dep      on responsaveis (dependente_id);
create index if not exists ix_turmas_academia       on turmas (academia_id, ativa);
create index if not exists ix_turmas_professor      on turmas (professor_id);
create index if not exists ix_horarios_turma        on horarios (turma_id, dia_semana);
create index if not exists ix_matriculas_membro     on matriculas (membro_id, status);
create index if not exists ix_matriculas_turma      on matriculas (turma_id, status);
create index if not exists ix_aulas_turma_data      on aulas (turma_id, data);
create index if not exists ix_presencas_aula        on presencas (aula_id);
create index if not exists ix_graduacoes_membro     on graduacoes (membro_id, data desc);
create index if not exists ix_cobrancas_academia    on cobrancas (academia_id, competencia);
create index if not exists ix_cobrancas_membro      on cobrancas (membro_id, status);
create index if not exists ix_eventos_academia      on eventos (academia_id, inicio);
create index if not exists ix_ausencias_membro      on ausencias (membro_id, de);
create index if not exists ix_modalidades_academia  on modalidades (academia_id);
create index if not exists ix_posts_academia        on posts (academia_id, criado_em desc);
create index if not exists ix_post_midias_post      on post_midias (post_id);
create index if not exists ix_quiz_membro           on quiz_resultados (membro_id, criado_em desc);
create index if not exists ix_quiz_academia         on quiz_resultados (academia_id, criado_em);
create index if not exists ix_historico_academia    on historico (academia_id, quando desc);
create index if not exists ix_pre_checkins_membro   on pre_checkins (membro_id);
create index if not exists ix_conquistas_academia   on conquistas (academia_id);
create index if not exists ix_despesas_academia     on despesas (academia_id, data);
create index if not exists ix_vocabulario_acad      on vocabulario (academia_id, lista, ordem);
create index if not exists ix_inscricoes_evento     on inscricoes_evento (evento_id);
create index if not exists ix_solicitacoes_academia on solicitacoes_cadastro (academia_id, status);

-- ---------- 2) Grupo de WhatsApp da turma ----------
alter table turmas add column if not exists whatsapp_grupo text;

-- ---------- 3) Tudo que o app precisa para abrir, numa chamada só ----------
create or replace function contexto_app(p_academia uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with eu as (
    select p.* from perfis p where p.user_id = auth.uid() limit 1
  ),
  deps as (
    select r.dependente_id from responsaveis r where r.responsavel_id = (select id from eu)
  )
  select jsonb_build_object(
    'perfil', (select to_jsonb(eu) from eu),
    'master', sou_master(),
    'meus', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'papel', m.papel, 'perfil_id', m.perfil_id))
                        from membros m where m.academia_id = p_academia and m.ativo and m.perfil_id = (select id from eu)), '[]'::jsonb),
    'dependentes', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'papel', m.papel, 'perfil_id', m.perfil_id,
                                'nome', pf.nome, 'apelido', pf.apelido, 'foto_url', pf.foto_url))
                        from membros m join perfis pf on pf.id = m.perfil_id
                       where m.academia_id = p_academia and m.ativo and m.perfil_id in (select dependente_id from deps)), '[]'::jsonb),
    'outras', coalesce((select jsonb_agg(distinct jsonb_build_object('slug', a.slug, 'nome', a.nome))
                        from membros m join academias a on a.id = m.academia_id
                       where m.ativo and a.id <> p_academia
                         and (m.perfil_id = (select id from eu) or m.perfil_id in (select dependente_id from deps))), '[]'::jsonb),
    'nao_lidas', (select count(*) from notificacoes n where n.perfil_id in (select meus_perfis()) and not n.lida)
  )
  where auth.uid() is not null;
$$;


-- #####################################################################
-- PARTE 12 — ATUALIZAÇÃO 09
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 09
-- Rode no SQL Editor. NÃO apaga dados das academias de verdade.
-- 1) Feed: miniatura de cada foto (carrega rápido e gasta menos internet)
-- 2) Academias piloto SEM técnicas, exames e estudo (conteúdo é exclusivo)
-- 3) Professores de muay thai e taekwondo do piloto com login de teste
-- =====================================================================

-- ---------- 1) Miniaturas no feed ----------
alter table post_midias add column if not exists miniatura text;

create or replace view feed_posts as
select p.id, p.academia_id, p.autor_id, p.legenda, p.oculto, p.criado_em,
       pf.nome as autor_nome, pf.apelido as autor_apelido, pf.foto_url as autor_foto,
       coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'url', m.url, 'miniatura', m.miniatura, 'ordem', m.ordem) order by m.ordem)
                   from post_midias m where m.post_id = p.id), '[]'::jsonb) as midias,
       coalesce((select array_agg(c.membro_id) from curtidas c where c.post_id = p.id), '{}') as curtidas,
       coalesce((select array_agg(coalesce(px.apelido, px.nome))
                   from post_marcacoes pm join membros mx on mx.id = pm.membro_id
                   join perfis px on px.id = mx.perfil_id
                  where pm.post_id = p.id), '{}') as marcados
  from posts p
  join membros am on am.id = p.autor_id
  join perfis pf on pf.id = am.perfil_id
 where participo(p.academia_id)
   and (not p.oculto or sou_equipe(p.academia_id));

-- A limpeza diária também apaga as miniaturas
create or replace function posts_vencidos()
returns table (post_id uuid, academia_id uuid, urls text[])
language sql stable security definer set search_path = public as $$
  select p.id, p.academia_id,
         array_remove(array_agg(m.url) || array_agg(m.miniatura), null)
    from posts p
    join academias a on a.id = p.academia_id
    left join post_midias m on m.post_id = p.id
   where p.criado_em < now() - make_interval(days => coalesce(a.feed_retencao_dias, 30))
   group by p.id, p.academia_id;
$$;

-- ---------- 2) Pilotos sem técnicas/estudo ----------
update academias set modulos = coalesce(modulos, '{}'::jsonb) || '{"tecnicas":false}'::jsonb
 where slug like 'piloto-%' or slug = 'clube-de-luta-exemplo';
delete from vocabulario     where academia_id in (select id from academias where slug like 'piloto-%');
delete from desafios_dia    where academia_id in (select id from academias where slug like 'piloto-%');
delete from tecnicas        where academia_id in (select id from academias where slug like 'piloto-%');
delete from quiz_resultados where academia_id in (select id from academias where slug like 'piloto-%');

-- ---------- 3) Logins de teste dos outros professores ----------
update perfis set email = 'prof.muaythai.piloto@example.com' where email = 'prof.muaythai.piloto@example.com';
update perfis set email = 'prof.tkd.piloto@example.com'      where email = 'prof.tkd.piloto@example.com';
update perfis p set user_id = u.id from auth.users u
 where p.user_id is null and lower(p.email) = lower(u.email)
   and not exists (select 1 from perfis x where x.user_id = u.id);


-- #####################################################################
-- PARTE 13 — ATUALIZAÇÃO 10
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 10
-- Rode no SQL Editor. NÃO apaga dados das academias de verdade.
-- O que o plano não inclui também fica desligado "por dentro":
-- lembretes de peso, mensalidades automáticas, aviso de débito no check-in,
-- check-in por QR (a partir do Intermediário) e facial (Completo).
-- =====================================================================

create or replace function nivel_plano(p text) returns int
language sql immutable as $$
  select case p when 'intermediario' then 2 when 'profissional' then 2
                when 'completo' then 3 when 'fundador' then 3 when 'exclusivo' then 9
                else 1 end;
$$;

create or replace function ajustar_ao_plano() returns trigger
language plpgsql as $$
begin
  if nivel_plano(new.plano) < 2 then
    new.lembrete_peso_semanal := false;
    new.gerar_mensalidades_auto := false;
    new.alerta_mensalidades_atrasadas := 9999;   -- sem aviso de débito no check-in
    new.modos_chamada := array_remove(coalesce(new.modos_chamada, array['manual']), 'qr_fixo');
  end if;
  if nivel_plano(new.plano) < 3 then
    new.modos_chamada := array_remove(coalesce(new.modos_chamada, array['manual']), 'facial');
  end if;
  if nivel_plano(new.plano) >= 2 and new.alerta_mensalidades_atrasadas = 9999 then
    new.alerta_mensalidades_atrasadas := 2;      -- voltou para um plano com mensalidades
  end if;
  return new;
end $$;
drop trigger if exists trg_ajustar_ao_plano on academias;
create trigger trg_ajustar_ao_plano before insert or update on academias
for each row execute function ajustar_ao_plano();

-- Aplica nas academias que já existem
update academias set plano = plano;

-- Piloto Base: sem dados de mensalidade (o plano não tem)
delete from cobrancas   where academia_id in (select id from academias where slug = 'piloto-base');
delete from assinaturas where membro_id in (select m.id from membros m join academias a on a.id = m.academia_id where a.slug = 'piloto-base');
delete from planos      where academia_id in (select id from academias where slug = 'piloto-base');
delete from pendencias  where academia_id in (select id from academias where slug = 'piloto-base') and tipo = 'pagamento';


-- #####################################################################
-- PARTE 14 — ATUALIZAÇÃO 11
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 11
-- Rode no SQL Editor. NÃO apaga dados.
-- Professores: o admin escolhe se eles podem VER e se podem MEXER nas
-- mensalidades dos alunos das turmas deles.
-- =====================================================================

alter table academias add column if not exists professor_mexe_mensalidades boolean default false;

-- Quem pode mexer precisa poder ver
update academias set professor_mexe_mensalidades = false where not coalesce(professor_ve_mensalidades, false);

drop policy if exists gerir on cobrancas;
create policy gerir on cobrancas for all
  using (sou_admin(academia_id)
         or ((select professor_ve_mensalidades and professor_mexe_mensalidades from academias where id = academia_id)
             and sou_professor_do_membro(membro_id)))
  with check (sou_admin(academia_id)
         or ((select professor_ve_mensalidades and professor_mexe_mensalidades from academias where id = academia_id)
             and sou_professor_do_membro(membro_id)));


-- #####################################################################
-- PARTE 15 — ATUALIZAÇÃO 12
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 12
-- Rode no SQL Editor. NÃO apaga dados.
-- Modelo da carteirinha escolhido pelo admin (modelo, cor, campos, verso).
-- =====================================================================
alter table academias add column if not exists carteirinha jsonb default '{}'::jsonb;


-- #####################################################################
-- PARTE 16 — ATUALIZAÇÃO 13
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 13  (CORREÇÃO URGENTE)
-- Rode no SQL Editor. NÃO apaga dados.
-- Corrige o erro "infinite recursion detected in policy for relation perfis"
-- ao cadastrar aluno ou professor.
-- =====================================================================

-- Quem pode cadastrar pessoas: master, ou admin/professor de alguma academia.
-- (função "security definer": consulta perfis/membros sem cair nas próprias regras)
create or replace function posso_cadastrar_pessoas() returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or exists (
    select 1 from membros m join perfis p on p.id = m.perfil_id
     where p.user_id = auth.uid() and m.ativo and m.papel in ('admin','professor')
  );
$$;

drop policy if exists criar on perfis;
create policy criar on perfis for insert with check (posso_cadastrar_pessoas());

-- O gatilho que liga o login pelo e-mail também passa a ignorar as regras
create or replace function vincula_perfil_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null and new.email is not null then
    select u.id into new.user_id
      from auth.users u
     where lower(u.email) = lower(new.email)
       and not exists (select 1 from perfis p where p.user_id = u.id)
     limit 1;
  end if;
  return new;
end $$;


-- #####################################################################
-- PARTE 17 — ATUALIZAÇÃO 14
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 14
-- Rode no SQL Editor. NÃO apaga dados.
-- 1) Endereço no cadastro da pessoa
-- 2) Estilo dos graus na faixa (barra preta do jiu-jitsu, branco ou colorido do judô)
-- 3) "Meus campeonatos": histórico de campeonatos de cada aluno (com até 3 fotos)
-- =====================================================================

alter table perfis add column if not exists endereco text;

-- barra = ponteira preta com graus brancos (jiu-jitsu)
-- branco / colorido = graus direto na faixa, sem ponteira (judô); colorido usa a cor da próxima faixa
alter table academias add column if not exists estilo_grau text default 'barra';
alter table academias drop constraint if exists academias_estilo_grau_check;
alter table academias add constraint academias_estilo_grau_check check (estilo_grau in ('barra','branco','colorido'));
-- academias só de judô começam com graus coloridos
update academias a set estilo_grau = 'colorido'
 where estilo_grau = 'barra'
   and exists (select 1 from modalidades m where m.academia_id = a.id)
   and not exists (select 1 from modalidades m where m.academia_id = a.id and m.nome not ilike 'jud%');

-- Graus por faixa: até 6 (o professor escolhe); faixa preta usa dan (1º a 10º)
alter table modalidades alter column graus_max set default 4;

create table if not exists campeonatos_aluno (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  membro_id    uuid not null references membros(id) on delete cascade,
  nome         text not null,
  data         date,
  local        text,
  categoria    text,
  colocacao    text,              -- ouro, prata, bronze, participação…
  adversarios  text,
  observacao   text,
  fotos        text[] default '{}',  -- até 3 (chave, pódio…)
  criado_em    timestamptz default now()
);
create index if not exists ix_campeonatos_aluno on campeonatos_aluno (membro_id, data desc);
alter table campeonatos_aluno enable row level security;
drop policy if exists ver on campeonatos_aluno;
drop policy if exists gerir on campeonatos_aluno;
create policy ver on campeonatos_aluno for select using (vejo_aluno(membro_id) or participo(academia_id));
create policy gerir on campeonatos_aluno for all
  using (membro_id in (select meus_membros()) or sou_admin(academia_id) or sou_professor_do_membro(membro_id))
  with check (membro_id in (select meus_membros()) or sou_admin(academia_id) or sou_professor_do_membro(membro_id));

-- Aniversariantes de hoje (todos da academia veem os nomes, para dar os parabéns)
create or replace function aniversariantes_hoje(p_acad uuid)
returns table (membro_id uuid, nome text, apelido text, foto_url text, idade int)
language sql stable security definer set search_path = public as $$
  select m.id, pf.nome, pf.apelido, pf.foto_url,
         extract(year from age((now() at time zone 'America/Sao_Paulo')::date, pf.nascimento))::int
    from membros m join perfis pf on pf.id = m.perfil_id
   where m.academia_id = p_acad and m.ativo and m.papel = 'aluno' and participo(p_acad)
     and pf.nascimento is not null
     and extract(month from pf.nascimento) = extract(month from (now() at time zone 'America/Sao_Paulo'))
     and extract(day from pf.nascimento) = extract(day from (now() at time zone 'America/Sao_Paulo'))
   order by pf.nome;
$$;


-- #####################################################################
-- PARTE 18 — ATUALIZAÇÃO 15
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 15
-- Rode no SQL Editor. NÃO apaga dados.
-- 1) Ficha de saúde (anamnese) no cadastro da pessoa
-- 2) Mural de recordes (exercícios criados pela academia)
-- 3) Recado para a próxima aula + aviso na véspera
-- 4) Conteúdo de judô do Dojô Alcântara: só o master libera para uma academia
-- 5) Curiosidades do judô nas roletas do Dojô
-- =====================================================================

-- ---------- 1) Ficha de saúde ----------
alter table perfis add column if not exists saude jsonb default '{}'::jsonb;

-- ---------- 2) Mural de recordes ----------
create table if not exists recordes_exercicios (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  nome         text not null,                     -- ex.: Parada de mão na parede
  descricao    text,
  unidade      text not null default 'quantidade' check (unidade in ('tempo','quantidade','distancia','pontos')),
  melhor       text not null default 'maior' check (melhor in ('maior','menor')),  -- tempo de zigue-zague: menor é melhor
  cada_n       numeric,                           -- a cada N (pulos, segundos…) = 1 ponto
  ativo        boolean default true,
  criado_em    timestamptz default now()
);
create table if not exists recordes_marcas (
  id            uuid primary key default gen_random_uuid(),
  exercicio_id  uuid not null references recordes_exercicios(id) on delete cascade,
  academia_id   uuid not null references academias(id) on delete cascade,
  membro_id     uuid not null references membros(id) on delete cascade,
  valor         numeric not null,                 -- tempo em segundos, quantidade, metros…
  data          date not null default current_date,
  observacao    text,
  registrado_por uuid references membros(id) on delete set null,
  criado_em     timestamptz default now()
);
create index if not exists ix_recordes_marcas on recordes_marcas (exercicio_id, valor);
alter table recordes_exercicios enable row level security;
alter table recordes_marcas enable row level security;
drop policy if exists ver on recordes_exercicios;  drop policy if exists gerir on recordes_exercicios;
drop policy if exists ver on recordes_marcas;      drop policy if exists gerir on recordes_marcas;
create policy ver on recordes_exercicios for select using (participo(academia_id));
create policy gerir on recordes_exercicios for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));
create policy ver on recordes_marcas for select using (participo(academia_id));
create policy gerir on recordes_marcas for all using (sou_equipe(academia_id)) with check (sou_equipe(academia_id));

-- Nomes de quem aparece no mural (todos da academia veem nome/apelido/foto)
create or replace function mural_recordes(p_acad uuid)
returns table (marca_id uuid, exercicio_id uuid, membro_id uuid, nome text, apelido text, foto_url text, valor numeric, data date)
language sql stable security definer set search_path = public as $$
  select r.id, r.exercicio_id, r.membro_id, pf.nome, pf.apelido, pf.foto_url, r.valor, r.data
    from recordes_marcas r join membros m on m.id = r.membro_id join perfis pf on pf.id = m.perfil_id
   where r.academia_id = p_acad and participo(p_acad);
$$;

-- ---------- 3) Recado para a aula + aviso na véspera ----------
create table if not exists recados_aula (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references academias(id) on delete cascade,
  turma_id    uuid not null references turmas(id) on delete cascade,
  data        date not null,
  texto       text not null,
  criado_por  uuid references membros(id) on delete set null,
  criado_em   timestamptz default now(),
  unique (turma_id, data)
);
alter table recados_aula enable row level security;
drop policy if exists ver on recados_aula; drop policy if exists gerir on recados_aula;
create policy ver on recados_aula for select using (participo(academia_id));
create policy gerir on recados_aula for all using (cuido_da_turma(turma_id)) with check (cuido_da_turma(turma_id));

-- Toda tarde: o professor recebe quantos confirmaram a aula de amanhã;
-- os alunos recebem o recado da aula (se houver).
create or replace function lembrete_vespera() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_amanha date := (now() at time zone 'America/Sao_Paulo')::date + 1;
  h record; v_n int := 0; v_vao int; v_recado text;
begin
  for h in
    select hr.*, t.nome as turma, t.academia_id, t.professor_id, p.perfil_id as prof_perfil
      from horarios hr join turmas t on t.id = hr.turma_id and t.ativa
      join academias a on a.id = t.academia_id and a.ativa
      left join membros p on p.id = t.professor_id
     where hr.dia_semana = extract(dow from v_amanha)::int
  loop
    select count(*) into v_vao from pre_checkins where horario_id = h.id and data = v_amanha;
    select texto into v_recado from recados_aula where turma_id = h.turma_id and data = v_amanha;

    if h.prof_perfil is not null then
      insert into lembretes_enviados (chave) values ('vespera-prof:' || h.id || ':' || v_amanha) on conflict do nothing;
      if found then
        insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
        values (h.academia_id, h.prof_perfil, 'vespera', '📅 Amanhã: ' || h.turma || ' às ' || to_char(h.hora_inicio, 'HH24:MI'),
                v_vao || ' aluno(s) confirmaram presença.' || coalesce(' Recado: ' || v_recado, ''), '/chamada');
        v_n := v_n + 1;
      end if;
    end if;

    if v_recado is not null then
      insert into lembretes_enviados (chave) values ('vespera-recado:' || h.id || ':' || v_amanha) on conflict do nothing;
      if found then
        insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
        select h.academia_id, x.pid, 'recado', '📌 Aula de amanhã — ' || h.turma, v_recado, '/turmas/' || h.turma_id
          from (select m.perfil_id as pid from matriculas mt join membros m on m.id = mt.membro_id and m.ativo
                 where mt.turma_id = h.turma_id and mt.status = 'ativa'
                union
                select r.responsavel_id from matriculas mt join membros m on m.id = mt.membro_id and m.ativo
                  join responsaveis r on r.dependente_id = m.perfil_id
                 where mt.turma_id = h.turma_id and mt.status = 'ativa') x;
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  return v_n;
end $$;

-- Presença por aula de uma turma (para o gráfico), últimas 12 semanas
create or replace function presenca_turma(p_turma uuid)
returns table (data date, presentes int, matriculados int)
language sql stable security definer set search_path = public as $$
  select a.data, (select count(*) from presencas p where p.aula_id = a.id)::int,
         (select count(*) from matriculas mt where mt.turma_id = p_turma and mt.desde <= a.data
             and (mt.ate is null or mt.ate >= a.data) and mt.status <> 'encerrada')::int
    from aulas a
   where a.turma_id = p_turma and a.status <> 'cancelada' and a.data > current_date - 84 and a.data <= current_date
     and cuido_da_turma(p_turma)
   order by a.data;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembrete-vespera', '0 21 * * *', 'select lembrete_vespera()');   -- 18h
  end if;
exception when others then raise notice 'Véspera não agendada: %', sqlerrm;
end $$;

-- ---------- 4) Conteúdo de judô (Dojô Alcântara) liberado pelo master ----------
create or replace function master_liberar_conteudo(p_destino uuid, p_origem_slug text default 'dojo-alcantara')
returns text language plpgsql security definer set search_path = public as $$
declare v_origem uuid; v_mod_origem uuid; v_mod_destino uuid; v_pal int := 0; v_tec int := 0;
begin
  if not sou_master() then raise exception 'Só o master pode liberar este conteúdo.'; end if;
  select id into v_origem from academias where slug = p_origem_slug;
  if v_origem is null or v_origem = p_destino then raise exception 'Academia de origem inválida.'; end if;

  if not exists (select 1 from vocabulario where academia_id = p_destino) then
    insert into vocabulario (academia_id, termo, grafia_antiga, significado, categoria, lista, ordem, kana)
    select p_destino, termo, grafia_antiga, significado, categoria, lista, ordem, kana from vocabulario where academia_id = v_origem;
    get diagnostics v_pal = row_count;
  end if;

  select id into v_mod_origem from modalidades where academia_id = v_origem and nome ilike 'jud%' order by ordem limit 1;
  select id into v_mod_destino from modalidades where academia_id = p_destino and nome ilike 'jud%' order by ordem limit 1;
  if v_mod_origem is not null and v_mod_destino is not null
     and not exists (select 1 from tecnicas where modalidade_id = v_mod_destino) then
    insert into tecnicas (academia_id, modalidade_id, faixa, grupo, nome, nome_original, descricao, video_url, imagem_url, classificacao, conjunto, ordem, kana)
    select p_destino, v_mod_destino, faixa, grupo, nome, nome_original, descricao, video_url, imagem_url, classificacao, conjunto, ordem, kana
      from tecnicas where modalidade_id = v_mod_origem;
    get diagnostics v_tec = row_count;
  end if;

  update academias set modulos = coalesce(modulos, '{}'::jsonb) || '{"tecnicas":true}'::jsonb where id = p_destino;
  return v_pal || ' palavras e ' || v_tec || ' técnicas liberadas';
end $$;

create or replace function master_desligar_conteudo(p_destino uuid, p_apagar boolean default false)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not sou_master() then raise exception 'Só o master pode fazer isso.'; end if;
  update academias set modulos = coalesce(modulos, '{}'::jsonb) || '{"tecnicas":false}'::jsonb where id = p_destino;
  if p_apagar then
    delete from vocabulario where academia_id = p_destino;
    delete from tecnicas where academia_id = p_destino;
  end if;
  return 'ok';
end $$;

-- ---------- 5) Curiosidades do judô (roletas e quiz do Dojô) ----------
insert into vocabulario (academia_id, termo, significado, categoria, lista, ordem)
select a.id, v.t, v.s, 'Curiosidades', 'ampliada', 500 + v.o
  from academias a,
  (values
    ('Criador do judô', 'Jigoro Kano', 1),
    ('Ano de fundação do Kodokan', '1882', 2),
    ('Cidade onde nasceu o Kodokan', 'Tóquio', 3),
    ('Significado de “judô”', 'Caminho suave', 4),
    ('Primeira Olimpíada com judô', 'Tóquio 1964', 5),
    ('Judô feminino passou a valer medalha olímpica em', 'Barcelona 1992', 6),
    ('Primeira medalha olímpica do Brasil no judô', 'Chiaki Ishii, bronze em Munique 1972', 7),
    ('Primeiro ouro olímpico do Brasil no judô', 'Aurélio Miguel, Seul 1988', 8),
    ('Ouro olímpico do Brasil em Barcelona 1992', 'Rogério Sampaio', 9),
    ('Primeira brasileira campeã olímpica no judô', 'Sarah Menezes, Londres 2012', 10),
    ('Brasileira campeã olímpica no Rio 2016', 'Rafaela Silva', 11),
    ('Ano de fundação da Federação Internacional de Judô (IJF)', '1951', 12),
    ('Ano de fundação da Confederação Brasileira de Judô (CBJ)', '1969', 13),
    ('Tempo de luta no sênior (regra IJF)', '4 minutos', 14),
    ('Quantos shidos dão hansoku-make', '3', 15),
    ('Tempo de osaekomi para ippon', '20 segundos', 16),
    ('Tempo de osaekomi para waza-ari', '10 a 19 segundos', 17),
    ('Tempo de osaekomi para yuko', '5 a 9 segundos', 18),
    ('Lado do atleta de azul, visto pelo árbitro', 'Esquerda', 19),
    ('Cor do judogi do primeiro atleta chamado', 'Branco', 20),
    ('Quantos grupos tem o Gokyo', '5', 21),
    ('Pontuação que voltou nas regras de 2025', 'Yuko', 22)
  ) as v(t, s, o)
 where a.slug = 'dojo-alcantara'
   and not exists (select 1 from vocabulario x where x.academia_id = a.id and x.termo = v.t);


-- #####################################################################
-- PARTE 19 — ATUALIZAÇÃO 16
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 16 — CADASTRO COMPLETO
-- Rode no SQL Editor. NÃO apaga dados.
-- Dados pessoais completos, responsável legal, ficha de saúde com acesso
-- restrito, termos com assinatura eletrônica, documentos, ocorrências,
-- pessoas autorizadas a buscar o menor e regras automáticas do cadastro.
-- =====================================================================

-- ---------- 1) Dados pessoais ----------
alter table perfis add column if not exists cpf text;
alter table perfis add column if not exists rg text;
alter table perfis add column if not exists endereco_detalhe jsonb default '{}'::jsonb;   -- cep, rua, numero, complemento, bairro, cidade, uf
alter table perfis add column if not exists experiencia text;                            -- experiência anterior em lutas
alter table perfis add column if not exists autorizados_retirada jsonb default '[]'::jsonb; -- quem pode buscar o menor
alter table membros add column if not exists cadastro_status text default 'pendente';
alter table membros add column if not exists cadastro_concluido_em timestamptz;

-- A equipe também cuida dos dados do RESPONSÁVEL dos seus alunos
create or replace function sou_equipe_do_perfil(pf uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sou_master() or exists (
    select 1 from membros m
     where m.perfil_id in (select pf union select r.dependente_id from responsaveis r where r.responsavel_id = pf)
       and (sou_admin(m.academia_id)
            or sou_professor_do_membro(m.id)
            or (m.papel <> 'aluno' and sou_equipe(m.academia_id)))
  );
$$;

-- ---------- 2) Ficha de saúde em tabela própria (acesso restrito) ----------
create table if not exists fichas_saude (
  perfil_id      uuid primary key references perfis(id) on delete cascade,
  dados          jsonb not null default '{}'::jsonb,
  atualizado_em  timestamptz default now(),
  atualizado_por uuid default auth.uid(),
  validade       date default (current_date + 365)      -- renovação anual
);
alter table fichas_saude enable row level security;
drop policy if exists ver on fichas_saude; drop policy if exists gerir on fichas_saude;
-- só a própria pessoa, o responsável e a equipe responsável por ela
create policy ver on fichas_saude for select using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
create policy gerir on fichas_saude for all
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id))
  with check (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
-- leva o que já estava preenchido e tira da tabela de perfis
insert into fichas_saude (perfil_id, dados)
select id, saude from perfis where saude is not null and saude <> '{}'::jsonb
on conflict (perfil_id) do nothing;
update perfis set saude = '{}'::jsonb where saude is not null and saude <> '{}'::jsonb;

-- ---------- 3) Documentos ----------
create table if not exists documentos (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  perfil_id    uuid not null references perfis(id) on delete cascade,   -- aluno a quem se refere
  tipo         text not null,     -- doc_responsavel, doc_aluno, guarda, atestado, outro
  nome         text,
  arquivo      text not null,     -- privado:caminho
  validade     date,
  enviado_por  uuid default auth.uid(),
  criado_em    timestamptz default now()
);
create index if not exists ix_documentos_perfil on documentos (perfil_id, tipo);
alter table documentos enable row level security;
drop policy if exists ver on documentos; drop policy if exists gerir on documentos;
create policy ver on documentos for select using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
create policy gerir on documentos for all
  using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id))
  with check (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));

-- ---------- 4) Termos e assinatura eletrônica ----------
alter table academias add column if not exists termos_cadastro jsonb default '{}'::jsonb;  -- textos próprios (opcional)
create table if not exists assinaturas_termos (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references academias(id) on delete cascade,
  perfil_id        uuid not null references perfis(id) on delete cascade,   -- aluno
  termo            text not null,   -- matricula, riscos, saude, treinos, competicoes, imagem, lgpd, retirada, ciencia_menor
  aceito           boolean not null,
  assinante_nome   text not null,
  assinante_cpf    text,
  assinante_papel  text not null default 'aluno',   -- aluno | responsavel | menor
  assinatura       text,           -- privado:caminho da assinatura desenhada
  texto_hash       text,           -- identifica a versão do texto aceito
  navegador        text,
  assinado_por     uuid default auth.uid(),
  assinado_em      timestamptz default now()
);
create index if not exists ix_assinaturas on assinaturas_termos (perfil_id, termo, assinado_em desc);
alter table assinaturas_termos enable row level security;
drop policy if exists ver on assinaturas_termos; drop policy if exists assinar on assinaturas_termos;
create policy ver on assinaturas_termos for select using (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
create policy assinar on assinaturas_termos for insert with check (perfil_id in (select meus_perfis()) or sou_equipe_do_perfil(perfil_id));
-- assinatura não se edita nem se apaga: vale o registro mais recente

-- ---------- 5) Ocorrências e acidentes ----------
create table if not exists ocorrencias (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references academias(id) on delete cascade,
  membro_id     uuid not null references membros(id) on delete cascade,
  data          date not null default current_date,
  tipo          text not null default 'acidente',   -- acidente, lesao, mal_estar, disciplinar, outro
  descricao     text not null,
  providencias  text,
  responsavel_avisado boolean default false,
  registrado_por uuid references membros(id) on delete set null,
  criado_em     timestamptz default now()
);
alter table ocorrencias enable row level security;
drop policy if exists ver on ocorrencias; drop policy if exists gerir on ocorrencias;
create policy ver on ocorrencias for select using (vejo_aluno(membro_id));
create policy gerir on ocorrencias for all
  using (sou_admin(academia_id) or sou_professor_do_membro(membro_id))
  with check (sou_admin(academia_id) or sou_professor_do_membro(membro_id));

-- Histórico: saúde, documentos e assinaturas registram SÓ que houve mudança (sem o conteúdo)
create or replace function registrar_historico_restrito() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_perfil uuid := ((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'perfil_id')::uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  insert into historico (academia_id, user_id, acao, tabela, registro_id, detalhes)
  values ((select m.academia_id from membros m where m.perfil_id = v_perfil order by m.entrou_em limit 1), auth.uid(),
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'apagou' end, tg_table_name, v_perfil::text, '{}'::jsonb);
  return coalesce(new, old);
end $$;
do $$
declare t text;
begin
  foreach t in array array['fichas_saude','documentos','assinaturas_termos'] loop
    execute format('drop trigger if exists trg_historico on %I', t);
    execute format('create trigger trg_historico after insert or update or delete on %I for each row execute function registrar_historico_restrito()', t);
  end loop;
  execute 'drop trigger if exists trg_historico on ocorrencias';
  execute 'create trigger trg_historico after insert or update or delete on ocorrencias for each row execute function registrar_historico()';
end $$;

-- ---------- 6) Regras automáticas: o que falta no cadastro ----------
create or replace function status_cadastro(p_membro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m record; p record; r record; v_menor boolean; v_falta text[] := '{}'; v_saude record;
  v_termos text[] := array['matricula','riscos','saude','treinos','lgpd'];
  t text; v_par text;
begin
  select * into m from membros where id = p_membro;
  if m.id is null or not vejo_aluno(p_membro) then return null; end if;
  select * into p from perfis where id = m.perfil_id;
  v_menor := p.nascimento is not null and p.nascimento > (current_date - interval '18 years');

  if p.nascimento is null then v_falta := v_falta || 'Data de nascimento'::text; end if;
  if coalesce(p.cpf, '') = '' then v_falta := v_falta || 'CPF do aluno'::text; end if;
  if coalesce(p.endereco, '') = '' and coalesce(p.endereco_detalhe->>'rua', '') = '' then v_falta := v_falta || 'Endereço'::text; end if;
  if not v_menor and coalesce(p.telefone, '') = '' and coalesce(p.email, '') = '' then v_falta := v_falta || 'WhatsApp ou e-mail'::text; end if;

  if v_menor then
    v_termos := v_termos || array['retirada'];
    select rp.cpf, rp.telefone, x.parentesco into r
      from responsaveis x join perfis rp on rp.id = x.responsavel_id
     where x.dependente_id = p.id order by x.principal desc nulls last limit 1;
    if not found then v_falta := v_falta || 'Responsável legal'::text;
    else
      v_par := lower(coalesce(r.parentesco, ''));
      if coalesce(r.cpf, '') = '' then v_falta := v_falta || 'CPF do responsável'::text; end if;
      if coalesce(r.telefone, '') = '' then v_falta := v_falta || 'WhatsApp do responsável'::text; end if;
      if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_responsavel') then v_falta := v_falta || 'Documento do responsável'::text; end if;
      if v_par not in ('mãe','mae','pai') and not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'guarda')
        then v_falta := v_falta || 'Documento de guarda ou tutela'::text; end if;
    end if;
    if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_aluno') then v_falta := v_falta || 'Certidão ou documento do aluno'::text; end if;
  end if;

  select * into v_saude from fichas_saude where perfil_id = p.id;
  if not found then v_falta := v_falta || 'Ficha de saúde'::text;
  elsif v_saude.validade < current_date then v_falta := v_falta || 'Ficha de saúde vencida (renovar)'::text; end if;
  if coalesce(p.contato_emergencia_tel, '') = '' then v_falta := v_falta || 'Telefone de emergência'::text; end if;

  foreach t in array v_termos loop
    if not exists (select 1 from assinaturas_termos a where a.perfil_id = p.id and a.termo = t and a.aceito
                     and (not v_menor or a.assinante_papel = 'responsavel')) then
      v_falta := v_falta || ('Termo: ' || case t when 'matricula' then 'matrícula e serviços' when 'riscos' then 'ciência dos riscos'
        when 'saude' then 'declaração de saúde' when 'treinos' then 'participação nos treinos' when 'lgpd' then 'privacidade (LGPD)'
        when 'retirada' then 'retirada do menor' else t end);
    end if;
  end loop;

  return jsonb_build_object('menor', v_menor, 'pendencias', to_jsonb(v_falta), 'completo', coalesce(array_length(v_falta, 1), 0) = 0,
                            'status', m.cadastro_status, 'concluido_em', m.cadastro_concluido_em,
                            'saude_validade', v_saude.validade);
end $$;

-- Concluir o cadastro: bloqueado enquanto houver pendência obrigatória
create or replace function concluir_cadastro(p_membro uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := status_cadastro(p_membro);
begin
  if v is null then raise exception 'Sem acesso a este cadastro.'; end if;
  if not (v->>'completo')::boolean then
    raise exception 'Ainda falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(v->'pendencias') x);
  end if;
  update membros set cadastro_status = 'completo', cadastro_concluido_em = now() where id = p_membro;
  return status_cadastro(p_membro);
end $$;

-- Se algo obrigatório volta a faltar (ex.: saúde venceu), o status volta para pendente
create or replace function cadastros_pendentes(p_acad uuid)
returns table (membro_id uuid, nome text, menor boolean, pendencias int)
language sql stable security definer set search_path = public as $$
  select m.id, pf.nome, (s->>'menor')::boolean, jsonb_array_length(s->'pendencias')
    from membros m join perfis pf on pf.id = m.perfil_id,
         lateral status_cadastro(m.id) s
   where m.academia_id = p_acad and m.ativo and m.papel = 'aluno' and s is not null
     and not (s->>'completo')::boolean;
$$;

-- Toda segunda: avisa quem tem cadastro pendente ou ficha de saúde vencendo
create or replace function lembrete_cadastro() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  update membros m set cadastro_status = 'pendente'
   where m.cadastro_status = 'completo'
     and exists (select 1 from fichas_saude f where f.perfil_id = m.perfil_id and f.validade < v_hoje);
  for r in
    select m.id, m.academia_id, m.perfil_id, fs.validade
      from membros m left join fichas_saude fs on fs.perfil_id = m.perfil_id
     where m.ativo and m.papel = 'aluno'
       and (m.cadastro_status <> 'completo' or fs.validade is null or fs.validade < v_hoje + 30)
  loop
    insert into lembretes_enviados (chave) values ('cadastro:' || r.id || ':' || to_char(v_hoje, 'IYYY-IW')) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, x.pid, 'cadastro', '📋 Complete o cadastro',
           case when r.validade is not null and r.validade < v_hoje + 30 then 'A ficha de saúde precisa ser renovada.' else 'Ainda falta algum dado, documento ou termo no cadastro.' end,
           '/alunos/' || r.id || '/cadastro'
      from (select r.perfil_id as pid union select responsavel_id from responsaveis where dependente_id = r.perfil_id) x;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembrete-cadastro', '0 13 * * 1', 'select lembrete_cadastro()');   -- seg 10h
  end if;
exception when others then raise notice 'Lembrete de cadastro não agendado: %', sqlerrm;
end $$;

-- ---------- 7) Arquivos de documentos e assinaturas: só quem pode ver o aluno ----------
-- Caminho: <academia>/documentos/<perfil>/arquivo  ou  <academia>/assinaturas/<perfil>/arquivo
create or replace function posso_ver_arquivo_pessoal(nome text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when (storage.foldername(nome))[2] in ('documentos', 'assinaturas') then
      ((storage.foldername(nome))[3])::uuid in (select meus_perfis()) or sou_equipe_do_perfil(((storage.foldername(nome))[3])::uuid)
    else participo(((storage.foldername(nome))[1])::uuid)
  end;
$$;
drop policy if exists "privado: participantes leem" on storage.objects;
create policy "privado: participantes leem" on storage.objects for select to authenticated
  using (bucket_id = 'privado' and posso_ver_arquivo_pessoal(name));
drop policy if exists "privado: participantes enviam" on storage.objects;
create policy "privado: participantes enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'privado' and participo(((storage.foldername(name))[1])::uuid) and posso_ver_arquivo_pessoal(name));


-- #####################################################################
-- PARTE 20 — ATUALIZAÇÃO 17
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 17
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- 1) Logins de demonstração passam a usar @example.com (domínio reservado
--    para exemplos — não é de ninguém).
-- 2) Pré-matrícula completa pelo link da academia (com saúde, termos,
--    assinatura e documentos) + aprovação em um clique.
-- 3) Pendências do cadastro aparecem na lista de alunos.
-- 4) Histórico de lutas do placar na ficha de cada atleta.
-- =====================================================================

-- ---------- 1) E-mails dos logins de demonstração ----------
do $$
declare v_old text; v_new text;
begin
  foreach v_old in array array['admin.piloto@admin.com','prof.piloto@prof.com','prof.judo.piloto@prof.com','prof.muaythai.piloto@prof.com',
                               'prof.tkd.piloto@prof.com','aluno.piloto@aluno.com','judo.piloto@aluno.com','muaythai.piloto@aluno.com',
                               'tkd.piloto@aluno.com','responsavel.piloto@resp.com'] loop
    v_new := split_part(v_old, '@', 1) || '@example.com';
    -- só troca se o novo ainda não existir (para não duplicar)
    if not exists (select 1 from auth.users where lower(email) = v_new) then
      update auth.users set email = v_new where lower(email) = v_old;
      if to_regclass('auth.identities') is not null then
        execute 'update auth.identities set identity_data = jsonb_set(identity_data, ''{email}'', to_jsonb($1::text)) where identity_data->>''email'' = $2'
          using v_new, v_old;
      end if;
    end if;
    update perfis set email = v_new where lower(email) = v_old;
  end loop;
end $$;

-- ---------- 2) Pré-matrícula completa ----------
alter table solicitacoes_cadastro add column if not exists dados jsonb default '{}'::jsonb;   -- ficha completa
alter table solicitacoes_cadastro add column if not exists perfil_id uuid references perfis(id) on delete set null; -- quem virou

-- Arquivos da pré-matrícula: <academia>/pre/<id da solicitação>/arquivo
-- Qualquer pessoa pode ENVIAR (o link é público), só enquanto a ficha não foi avaliada.
create or replace function pode_enviar_pre(nome text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := storage.foldername(nome);
begin
  if coalesce(f[2], '') <> 'pre' or coalesce(f[1], '') !~ '^[0-9a-f-]{36}$' or coalesce(f[3], '') !~ '^[0-9a-f-]{36}$' then return false; end if;
  if lower(nome) !~ '\.(jpg|jpeg|png|pdf)$' then return false; end if;
  if not exists (select 1 from academias a where a.id = f[1]::uuid and coalesce(a.modulos->>'cadastro_online', 'true') <> 'false') then return false; end if;
  return not exists (select 1 from solicitacoes_cadastro x where x.id = f[3]::uuid and x.status <> 'nova');
end $$;

-- Quem pode LER: documentos/assinaturas só de quem cuida do aluno; pré-matrícula só a equipe
-- (e, depois de aprovada, o próprio aluno/responsável).
create or replace function posso_ver_arquivo_pessoal(nome text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := storage.foldername(nome); v_pf uuid;
begin
  if coalesce(f[1], '') !~ '^[0-9a-f-]{36}$' then return false; end if;
  if f[2] in ('documentos', 'assinaturas') then
    if coalesce(f[3], '') !~ '^[0-9a-f-]{36}$' then return false; end if;
    return f[3]::uuid in (select meus_perfis()) or sou_equipe_do_perfil(f[3]::uuid);
  elsif f[2] = 'pre' then
    if sou_equipe(f[1]::uuid) then return true; end if;
    if coalesce(f[3], '') !~ '^[0-9a-f-]{36}$' then return false; end if;
    select perfil_id into v_pf from solicitacoes_cadastro where id = f[3]::uuid;
    return v_pf is not null and (v_pf in (select meus_perfis()) or sou_equipe_do_perfil(v_pf));
  end if;
  return participo(f[1]::uuid);
end $$;

drop policy if exists "privado: pre-matricula envia" on storage.objects;
create policy "privado: pre-matricula envia" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'privado' and pode_enviar_pre(name));

-- Aprovar: cria o aluno com tudo que veio na ficha (dados, responsável, saúde,
-- termos assinados com a data original, documentos, turma, indicação).
create or replace function aprovar_solicitacao(p_id uuid, p_turma uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s record; d jsonb; r jsonb; t jsonb; v_menor boolean;
  v_perfil uuid; v_membro uuid := gen_random_uuid(); v_resp uuid; v_eu uuid; v_turma uuid;
begin
  select * into s from solicitacoes_cadastro where id = p_id for update;
  if s.id is null then raise exception 'Cadastro não encontrado.'; end if;
  if not sou_equipe(s.academia_id) then raise exception 'Sem permissão para aprovar.'; end if;
  if s.status <> 'nova' then raise exception 'Este cadastro já foi avaliado.'; end if;
  d := coalesce(s.dados, '{}'::jsonb);
  r := coalesce(d->'responsavel', '{}'::jsonb);
  v_menor := s.responsavel_nome is not null or (s.nascimento is not null and s.nascimento > current_date - interval '18 years');
  select id into v_eu from membros where academia_id = s.academia_id and perfil_id in (select meus_perfis()) order by papel limit 1;

  -- aluno (adulto com e-mail já cadastrado em outro lugar: aproveita o mesmo perfil)
  if not v_menor and coalesce(s.email, '') <> '' then
    select id into v_perfil from perfis where lower(email) = lower(s.email) order by user_id nulls last limit 1;
  end if;
  if v_perfil is not null and exists (select 1 from membros where academia_id = s.academia_id and perfil_id = v_perfil and papel = 'aluno') then
    raise exception '% já é aluno(a) desta academia.', s.nome;
  end if;
  if v_perfil is null then
    v_perfil := gen_random_uuid();
    insert into perfis (id, nome, email, telefone, nascimento, sexo)
    values (v_perfil, s.nome, case when v_menor then null else s.email end, case when v_menor then nullif(d->>'telefone', '') else s.telefone end, s.nascimento, s.sexo);
  end if;
  update perfis set
    cpf = coalesce(nullif(d->>'cpf', ''), cpf), rg = coalesce(nullif(d->>'rg', ''), rg),
    endereco = coalesce(nullif(d->>'endereco', ''), endereco),
    endereco_detalhe = case when d ? 'endereco_detalhe' then d->'endereco_detalhe' else endereco_detalhe end,
    experiencia = coalesce(nullif(d->>'experiencia', ''), experiencia),
    autorizados_retirada = case when jsonb_typeof(d->'autorizados') = 'array' then d->'autorizados' else autorizados_retirada end,
    contato_emergencia_nome = coalesce(nullif(d->>'emergencia_nome', ''), contato_emergencia_nome),
    contato_emergencia_tel = coalesce(nullif(d->>'emergencia_tel', ''), contato_emergencia_tel)
  where id = v_perfil;

  insert into membros (id, academia_id, perfil_id, papel, observacoes)
  values (v_membro, s.academia_id, v_perfil, 'aluno', nullif(s.mensagem, ''));

  v_turma := coalesce(p_turma, s.turma_id);
  if v_turma is not null then insert into matriculas (turma_id, membro_id) values (v_turma, v_membro) on conflict do nothing; end if;

  -- responsável (aproveita quem já existe pelo e-mail ou CPF)
  if v_menor then
    if coalesce(s.responsavel_email, '') <> '' then select id into v_resp from perfis where lower(email) = lower(s.responsavel_email) order by user_id nulls last limit 1; end if;
    if v_resp is null and coalesce(r->>'cpf', '') <> '' then select id into v_resp from perfis where cpf = r->>'cpf' limit 1; end if;
    if v_resp is null then
      v_resp := gen_random_uuid();
      insert into perfis (id, nome, email, telefone) values (v_resp, coalesce(s.responsavel_nome, r->>'nome', 'Responsável'), s.responsavel_email, s.responsavel_tel);
    end if;
    update perfis set
      cpf = coalesce(nullif(r->>'cpf', ''), cpf), rg = coalesce(nullif(r->>'rg', ''), rg),
      nascimento = coalesce(nullif(r->>'nascimento', '')::date, nascimento),
      telefone = coalesce(telefone, s.responsavel_tel),
      endereco = coalesce(nullif(r->>'endereco', ''), endereco, nullif(d->>'endereco', ''))
    where id = v_resp;
    insert into responsaveis (responsavel_id, dependente_id, parentesco, principal)
    values (v_resp, v_perfil, coalesce(nullif(r->>'parentesco', ''), 'Responsável'), true)
    on conflict (responsavel_id, dependente_id) do update set parentesco = excluded.parentesco, principal = true;
  end if;

  -- ficha de saúde (vale 1 ano a partir do envio)
  if jsonb_typeof(d->'saude') = 'object' then
    insert into fichas_saude (perfil_id, dados, atualizado_em, atualizado_por, validade)
    values (v_perfil, d->'saude', s.criada_em, null, (s.criada_em at time zone 'America/Sao_Paulo')::date + 365)
    on conflict (perfil_id) do update set dados = excluded.dados, atualizado_em = excluded.atualizado_em, validade = excluded.validade;
  end if;

  -- termos assinados no link (com a data e hora originais)
  for t in select * from jsonb_array_elements(coalesce(d->'termos', '[]'::jsonb)) loop
    insert into assinaturas_termos (academia_id, perfil_id, termo, aceito, assinante_nome, assinante_cpf, assinante_papel,
                                    assinatura, texto_hash, navegador, assinado_por, assinado_em)
    values (s.academia_id, v_perfil, t->>'termo', coalesce((t->>'aceito')::boolean, false),
            coalesce(t->>'assinante_nome', d->'assinante'->>'nome', s.nome), coalesce(t->>'assinante_cpf', d->'assinante'->>'cpf'),
            coalesce(t->>'papel', case when v_menor then 'responsavel' else 'aluno' end),
            coalesce(t->>'assinatura', d->>'assinatura'), t->>'texto_hash', left(d->>'navegador', 150), null, s.criada_em);
  end loop;

  -- documentos enviados no link
  for t in select * from jsonb_array_elements(coalesce(d->'documentos', '[]'::jsonb)) loop
    insert into documentos (academia_id, perfil_id, tipo, nome, arquivo, enviado_por, criado_em)
    values (s.academia_id, v_perfil, coalesce(t->>'tipo', 'outro'), t->>'nome', t->>'arquivo', null, s.criada_em);
  end loop;

  -- autorização de imagem (cadastro antigo, sem a ficha completa)
  if s.aceite_imagem and not (d ? 'termos') then
    insert into consentimentos (perfil_id, academia_id, tipo, versao_termo, aceito_por, e_responsavel)
    values (v_perfil, s.academia_id, 'imagem', 'cadastro-online-v1', coalesce(s.responsavel_nome, s.nome), v_menor);
  end if;

  if s.indicado_por is not null then
    insert into indicacoes (academia_id, indicador_id, indicado_nome, indicado_membro) values (s.academia_id, s.indicado_por, s.nome, v_membro);
  end if;

  update solicitacoes_cadastro set status = 'aprovada', avaliada_por = v_eu, perfil_id = v_perfil where id = p_id;
  return v_membro;
end $$;
grant execute on function aprovar_solicitacao(uuid, uuid) to authenticated;

-- ---------- 3) Pendências do cadastro na lista de alunos ----------
drop function if exists cadastros_pendentes(uuid);
create or replace function cadastros_pendentes(p_acad uuid)
returns table (membro_id uuid, nome text, menor boolean, pendencias int, itens text[])
language sql stable security definer set search_path = public as $$
  select m.id, pf.nome, (s->>'menor')::boolean, jsonb_array_length(s->'pendencias'),
         array(select jsonb_array_elements_text(s->'pendencias'))
    from membros m join perfis pf on pf.id = m.perfil_id,
         lateral status_cadastro(m.id) s
   where m.academia_id = p_acad and m.papel = 'aluno' and s is not null
     and not (s->>'completo')::boolean;
$$;

-- ---------- 4) Histórico de lutas do placar ----------
create table if not exists lutas (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references academias(id) on delete cascade,
  data           timestamptz default now(),
  azul_membro    uuid references membros(id) on delete set null,
  branco_membro  uuid references membros(id) on delete set null,
  azul_nome      text,
  branco_nome    text,
  vencedor       text check (vencedor in ('azul', 'branco')),   -- vazio = empate/sem decisão
  motivo         text,
  placar         jsonb default '{}'::jsonb,   -- {azul:{ippon,waza,yuko,shido}, branco:{...}}
  eventos        jsonb default '[]'::jsonb,   -- pontuações na ordem
  duracao        int,
  golden         boolean default false,
  gs             int default 0,
  categoria      text,
  fase           text,
  registrado_por uuid references membros(id) on delete set null
);
create index if not exists ix_lutas_azul on lutas (azul_membro, data desc);
create index if not exists ix_lutas_branco on lutas (branco_membro, data desc);
create index if not exists ix_lutas_acad on lutas (academia_id, data desc);
alter table lutas enable row level security;
drop policy if exists ver on lutas; drop policy if exists registrar on lutas; drop policy if exists apagar on lutas;
create policy ver on lutas for select using (
  sou_equipe(academia_id)
  or (azul_membro is not null and vejo_aluno(azul_membro))
  or (branco_membro is not null and vejo_aluno(branco_membro)));
create policy registrar on lutas for insert with check (sou_equipe(academia_id));
create policy apagar on lutas for delete using (sou_admin(academia_id) or registrado_por in (select meus_membros()));


-- #####################################################################
-- PARTE 21 — ATUALIZAÇÃO 18
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 18
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- 1) Faltas seguidas (lista com mensagem pronta no WhatsApp)
-- 2) Documentos com validade: vencido vira pendência e gera lembrete
-- =====================================================================

-- ---------- 1) Quem faltou as últimas aulas seguidas ----------
create or replace function faltas_seguidas(p_acad uuid, p_min int default 3)
returns table (membro_id uuid, nome text, apelido text, turma_id uuid, turma text, seguidas int, ultima_presenca date, whatsapp text, menor boolean)
language sql stable security definer set search_path = public as $$
  with mats as (
    select mt.membro_id, mt.turma_id, coalesce(mt.desde, '1900-01-01'::date) as desde, t.nome as turma
      from matriculas mt
      join turmas t on t.id = mt.turma_id and t.ativa
      join membros m on m.id = mt.membro_id and m.ativo and m.papel = 'aluno'
     where t.academia_id = p_acad and mt.status = 'ativa' and vejo_aluno(m.id)
  ), aulas_m as (
    select ms.membro_id, ms.turma_id, a.data,
           exists (select 1 from presencas p where p.aula_id = a.id and p.membro_id = ms.membro_id) as veio,
           row_number() over (partition by ms.membro_id, ms.turma_id order by a.data desc, a.hora_inicio desc) as rn
      from mats ms
      join aulas a on a.turma_id = ms.turma_id and a.data >= ms.desde and a.data < current_date
                  and coalesce(a.status, 'normal') <> 'cancelada'
  ), corte as (
    select am.membro_id, am.turma_id, min(am.rn) filter (where am.veio) as rn_presenca, count(*) as total,
           max(am.data) filter (where am.veio) as ultima
      from aulas_m am group by 1, 2
  )
  select c.membro_id, pa.nome, pa.apelido, c.turma_id, ms.turma,
         (coalesce(c.rn_presenca, c.total + 1) - 1)::int, c.ultima, pa.whatsapp,
         coalesce(pa.idade < 18, false)
    from corte c
    join painel_alunos pa on pa.membro_id = c.membro_id
    join mats ms on ms.membro_id = c.membro_id and ms.turma_id = c.turma_id
   where coalesce(c.rn_presenca, c.total + 1) - 1 >= p_min
     and not coalesce(pa.afastado, false)
   order by 6 desc, 2;
$$;
grant execute on function faltas_seguidas(uuid, int) to authenticated;

-- ---------- 2) Documento vencido vira pendência do cadastro ----------
create or replace function status_cadastro(p_membro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m record; p record; r record; v_menor boolean; v_falta text[] := '{}'; v_saude record;
  v_termos text[] := array['matricula','riscos','saude','treinos','lgpd'];
  t text; v_par text;
begin
  select * into m from membros where id = p_membro;
  if m.id is null or not vejo_aluno(p_membro) then return null; end if;
  select * into p from perfis where id = m.perfil_id;
  v_menor := p.nascimento is not null and p.nascimento > (current_date - interval '18 years');

  if p.nascimento is null then v_falta := v_falta || 'Data de nascimento'::text; end if;
  if coalesce(p.cpf, '') = '' then v_falta := v_falta || 'CPF do aluno'::text; end if;
  if coalesce(p.endereco, '') = '' and coalesce(p.endereco_detalhe->>'rua', '') = '' then v_falta := v_falta || 'Endereço'::text; end if;
  if not v_menor and coalesce(p.telefone, '') = '' and coalesce(p.email, '') = '' then v_falta := v_falta || 'WhatsApp ou e-mail'::text; end if;

  if v_menor then
    v_termos := v_termos || array['retirada'];
    select rp.cpf, rp.telefone, x.parentesco into r
      from responsaveis x join perfis rp on rp.id = x.responsavel_id
     where x.dependente_id = p.id order by x.principal desc nulls last limit 1;
    if not found then v_falta := v_falta || 'Responsável legal'::text;
    else
      v_par := lower(coalesce(r.parentesco, ''));
      if coalesce(r.cpf, '') = '' then v_falta := v_falta || 'CPF do responsável'::text; end if;
      if coalesce(r.telefone, '') = '' then v_falta := v_falta || 'WhatsApp do responsável'::text; end if;
      if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_responsavel') then v_falta := v_falta || 'Documento do responsável'::text; end if;
      if v_par not in ('mãe','mae','pai') and not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'guarda')
        then v_falta := v_falta || 'Documento de guarda ou tutela'::text; end if;
    end if;
    if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_aluno') then v_falta := v_falta || 'Certidão ou documento do aluno'::text; end if;
  end if;

  select * into v_saude from fichas_saude where perfil_id = p.id;
  if not found then v_falta := v_falta || 'Ficha de saúde'::text;
  elsif v_saude.validade < current_date then v_falta := v_falta || 'Ficha de saúde vencida (renovar)'::text; end if;
  if coalesce(p.contato_emergencia_tel, '') = '' then v_falta := v_falta || 'Telefone de emergência'::text; end if;

  -- documentos com validade (atestado, carteirinha da federação…): vale o mais recente de cada tipo
  for t in select d.tipo from documentos d where d.perfil_id = p.id and d.tipo <> 'ficha_pdf'
             group by d.tipo having max(coalesce(d.validade, 'infinity'::date)) < current_date loop
    v_falta := v_falta || ('Documento vencido: ' || case t when 'atestado' then 'atestado médico' when 'doc_responsavel' then 'documento do responsável'
      when 'doc_aluno' then 'documento do aluno' when 'guarda' then 'termo de guarda' else t end);
  end loop;

  foreach t in array v_termos loop
    if not exists (select 1 from assinaturas_termos a where a.perfil_id = p.id and a.termo = t and a.aceito
                     and (not v_menor or a.assinante_papel = 'responsavel')) then
      v_falta := v_falta || ('Termo: ' || case t when 'matricula' then 'matrícula e serviços' when 'riscos' then 'ciência dos riscos'
        when 'saude' then 'declaração de saúde' when 'treinos' then 'participação nos treinos' when 'lgpd' then 'privacidade (LGPD)'
        when 'retirada' then 'retirada do menor' else t end);
    end if;
  end loop;

  return jsonb_build_object('menor', v_menor, 'pendencias', to_jsonb(v_falta), 'completo', coalesce(array_length(v_falta, 1), 0) = 0,
                            'status', m.cadastro_status, 'concluido_em', m.cadastro_concluido_em,
                            'saude_validade', v_saude.validade);
end $$;

-- Lembrete semanal: também reabre o cadastro quando um documento vence e avisa 30 dias antes
create or replace function lembrete_cadastro() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  update membros m set cadastro_status = 'pendente'
   where m.cadastro_status = 'completo'
     and (exists (select 1 from fichas_saude f where f.perfil_id = m.perfil_id and f.validade < v_hoje)
          or exists (select 1 from documentos d where d.perfil_id = m.perfil_id and d.tipo <> 'ficha_pdf'
                      group by d.tipo having max(coalesce(d.validade, 'infinity'::date)) < v_hoje));
  for r in
    select m.id, m.academia_id, m.perfil_id, fs.validade,
           (select min(x.v) from (select max(coalesce(d.validade, 'infinity'::date)) as v from documentos d
                                   where d.perfil_id = m.perfil_id and d.tipo <> 'ficha_pdf' group by d.tipo) x) as doc_validade
      from membros m left join fichas_saude fs on fs.perfil_id = m.perfil_id
     where m.ativo and m.papel = 'aluno'
  loop
    if not (coalesce(r.validade, v_hoje - 1) < v_hoje + 30 or coalesce(r.doc_validade, 'infinity'::date) < v_hoje + 30
            or (select cadastro_status from membros where id = r.id) <> 'completo') then continue; end if;
    insert into lembretes_enviados (chave) values ('cadastro:' || r.id || ':' || to_char(v_hoje, 'IYYY-IW')) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, x.pid, 'cadastro', '📋 Complete o cadastro',
           case when r.validade is not null and r.validade < v_hoje + 30 then 'A ficha de saúde precisa ser renovada.'
                when r.doc_validade < v_hoje + 30 then 'Um documento do cadastro (ex.: atestado) vence em breve ou já venceu.'
                else 'Ainda falta algum dado, documento ou termo no cadastro.' end,
           '/alunos/' || r.id || '/cadastro'
      from (select r.perfil_id as pid union select responsavel_id from responsaveis where dependente_id = r.perfil_id) x;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;


-- #####################################################################
-- PARTE 22 — ATUALIZAÇÃO 19
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 19
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- 1) Meta de treinos por semana (padrão da academia e por aluno)
-- 2) Carteirinha digital com QR que muda todo dia (+ opção de só aceitar ele)
-- 3) Lembrete mensal de backup para o admin
-- =====================================================================

-- ---------- 1) Meta de treinos por semana ----------
alter table academias add column if not exists meta_semanal_padrao int default 2;
alter table membros add column if not exists meta_semanal int;   -- vazio = usa a da academia

-- O aluno, o responsável ou a equipe ajustam a meta
create or replace function definir_meta(p_membro uuid, p_meta int) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not vejo_aluno(p_membro) then raise exception 'Sem acesso a este aluno.'; end if;
  if p_meta is null or p_meta < 1 or p_meta > 14 then raise exception 'A meta precisa ser de 1 a 14 treinos por semana.'; end if;
  update membros set meta_semanal = p_meta where id = p_membro;
  return p_meta;
end $$;

-- limpeza de uma versão de teste desta atualização (se tiver rodado)
alter table academias drop column if exists meta_treinos_semana;
alter table membros drop column if exists meta_treinos_semana;

-- ---------- 2) QR do dia (carteirinha digital) ----------
alter table academias add column if not exists carteirinha_qr_diario boolean default false; -- true = só aceita o QR do dia
-- O segredo fica numa tabela que ninguém lê direto (só as funções abaixo)
create table if not exists qr_segredos (
  academia_id uuid primary key references academias(id) on delete cascade,
  segredo     text not null default encode(extensions.gen_random_bytes(16), 'hex')
);
alter table qr_segredos enable row level security;  -- sem políticas: nenhum acesso direto

create or replace function qr_assinatura(p_acad uuid, p_membro uuid, p_dia text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_seg text;
begin
  insert into qr_segredos (academia_id) values (p_acad) on conflict do nothing;
  select segredo into v_seg from qr_segredos where academia_id = p_acad;
  return left(encode(extensions.hmac(p_membro::text || '.' || p_dia, v_seg, 'sha256'), 'hex'), 12);
end $$;
revoke execute on function qr_assinatura(uuid, uuid, text) from public, anon, authenticated;

-- QR de hoje do aluno (o próprio aluno, o responsável ou a equipe)
create or replace function qr_do_dia(p_membro uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_acad uuid; v_dia text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYYMMDD');
begin
  if not vejo_aluno(p_membro) then raise exception 'Sem acesso.'; end if;
  select academia_id into v_acad from membros where id = p_membro;
  return 'MA1.' || p_membro || '.' || v_dia || '.' || qr_assinatura(v_acad, p_membro, v_dia);
end $$;

-- Confere o QR lido na chamada: QR do dia (digital) ou código impresso da carteirinha.
-- Devolve {ok, membro_id, motivo}.
drop function if exists validar_qr(text, uuid);
create or replace function validar_qr(p_texto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v text[] := string_to_array(coalesce(p_texto, ''), '.');
  v_dia text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYYMMDD');
  v_membro uuid; v_acad uuid; v_so_diario boolean;
begin
  if array_length(v, 1) = 4 and v[1] = 'MA1' and v[2] ~ '^[0-9a-f-]{36}$' then
    v_membro := v[2]::uuid;
    select academia_id into v_acad from membros where id = v_membro;
    if v_acad is null or not sou_equipe(v_acad) then return jsonb_build_object('ok', false, 'motivo', 'Carteirinha de outra academia'); end if;
    if v[3] <> v_dia then return jsonb_build_object('ok', false, 'motivo', 'QR de outro dia (parece print antigo)'); end if;
    if v[4] <> qr_assinatura(v_acad, v_membro, v_dia) then return jsonb_build_object('ok', false, 'motivo', 'QR inválido'); end if;
    return jsonb_build_object('ok', true, 'membro_id', v_membro);
  end if;
  -- código impresso (ou o id do aluno, nas carteirinhas antigas)
  select c.membro_id into v_membro from carteirinhas c where c.codigo = p_texto and c.tipo = 'academia' order by c.ativa desc, c.ano desc limit 1;
  if v_membro is null and p_texto ~ '^[0-9a-f-]{36}$' then select id into v_membro from membros where id = p_texto::uuid; end if;
  if v_membro is null then return jsonb_build_object('ok', false, 'motivo', 'Carteirinha não reconhecida'); end if;
  select m.academia_id, coalesce(a.carteirinha_qr_diario, false) into v_acad, v_so_diario from membros m join academias a on a.id = m.academia_id where m.id = v_membro;
  if not sou_equipe(v_acad) then return jsonb_build_object('ok', false, 'motivo', 'Carteirinha de outra academia'); end if;
  if v_so_diario then return jsonb_build_object('ok', false, 'motivo', 'Esta academia só aceita o QR do dia (carteirinha digital no app)'); end if;
  return jsonb_build_object('ok', true, 'membro_id', v_membro);
end $$;

-- ---------- 3) Lembrete mensal de backup (dia 1, para os admins) ----------
create or replace function lembrete_backup() returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select m.academia_id, m.perfil_id, 'backup', '📦 Hora do backup do mês',
         'Baixe a planilha com alunos, turmas, presenças, mensalidades e graduações e guarde no seu computador ou Drive.', '/exportar#backup'
    from membros m where m.papel = 'admin' and m.ativo;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembrete-backup', '0 12 1 * *', 'select lembrete_backup()');   -- dia 1, 9h
  end if;
exception when others then raise notice 'Lembrete de backup não agendado: %', sqlerrm;
end $$;

-- limpeza: tabela de teste (se tiver rodado uma versão de teste desta atualização)
drop table if exists backups;


-- #####################################################################
-- PARTE 23 — ATUALIZAÇÃO 20
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 20
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- 1) Inscrição no campeonato pedida pelo aluno (o professor aprova)
-- 2) Título "📆 Constância" (bateu a meta 4 semanas seguidas)
-- 3) Página pública de resultados e de graduações (cerimônia)
-- 4) Aulas particulares (horários livres do professor + agendamento)
-- 5) Lembrete do relatório de impacto a cada trimestre
-- =====================================================================

-- ---------- 1) Pedido de inscrição no campeonato ----------
alter table inscricoes_evento add column if not exists status text default 'confirmada';
alter table inscricoes_evento drop constraint if exists inscricoes_evento_status_check;
alter table inscricoes_evento add constraint inscricoes_evento_status_check check (status in ('pendente', 'confirmada', 'recusada'));
alter table inscricoes_evento add column if not exists pedido_em timestamptz;

create or replace function pedir_inscricao(p_evento uuid, p_membro uuid, p_categoria text default null, p_obs text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare e record; m record; v_id uuid; v_peso numeric; v_faixa text;
begin
  if not vejo_aluno(p_membro) then raise exception 'Sem acesso a este aluno.'; end if;
  select * into e from eventos where id = p_evento;
  select * into m from membros where id = p_membro;
  if e.id is null or e.tipo <> 'campeonato' then raise exception 'Campeonato não encontrado.'; end if;
  if e.academia_id <> m.academia_id then raise exception 'Este campeonato é de outra academia.'; end if;
  if e.inicio < now() then raise exception 'As inscrições deste campeonato já fecharam.'; end if;
  if exists (select 1 from inscricoes_evento where evento_id = p_evento and membro_id = p_membro and status <> 'recusada') then
    raise exception 'Já existe uma inscrição ou pedido para este campeonato.';
  end if;
  delete from inscricoes_evento where evento_id = p_evento and membro_id = p_membro and status = 'recusada';
  select peso_kg into v_peso from medidas where perfil_id = m.perfil_id and peso_kg is not null order by data desc limit 1;
  select faixa into v_faixa from graduacoes where membro_id = p_membro order by data desc limit 1;
  insert into inscricoes_evento (evento_id, membro_id, categoria_peso, faixa, peso_inscricao, observacao, status, pedido_em)
  values (p_evento, p_membro, nullif(p_categoria, ''), v_faixa, v_peso, nullif(p_obs, ''), 'pendente', now())
  returning id into v_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select e.academia_id, x.perfil_id, 'campeonato', '🥇 Pedido de inscrição',
         (select coalesce(pf.apelido, pf.nome) from perfis pf where pf.id = m.perfil_id) || ' quer lutar em ' || e.titulo || '. Toque para aprovar.',
         '/campeonatos/' || e.id
    from membros x
   where x.academia_id = e.academia_id and x.ativo and (x.papel = 'admin' or (x.papel = 'professor' and sou_professor_do_membro_de(x.id, p_membro)));
  return v_id;
end $$;

-- professor x é professor deste aluno? (usado acima, sem depender de quem está logado)
create or replace function sou_professor_do_membro_de(p_prof uuid, p_aluno uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                  where mt.membro_id = p_aluno and mt.status = 'ativa' and t.professor_id = p_prof);
$$;

create or replace function cancelar_pedido_inscricao(p_inscricao uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i record;
begin
  select * into i from inscricoes_evento where id = p_inscricao;
  if i.id is null or not vejo_aluno(i.membro_id) then raise exception 'Pedido não encontrado.'; end if;
  if i.status <> 'pendente' then raise exception 'Só dá para cancelar pedido ainda não aprovado.'; end if;
  delete from inscricoes_evento where id = p_inscricao;
end $$;

-- ---------- 2) Título "Constância" ----------
create or replace function avaliar_constancia() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_seg date; k int; v_ok boolean;
begin
  v_seg := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date; -- segunda desta semana
  for r in
    select m.id, m.academia_id, m.perfil_id, coalesce(m.meta_semanal, a.meta_semanal_padrao, 2) as meta
      from membros m join academias a on a.id = m.academia_id
     where m.ativo and m.papel = 'aluno'
       and not exists (select 1 from conquistas c where c.membro_id = m.id and c.codigo = 'constancia')
  loop
    v_ok := true;
    for k in 1..4 loop
      if (select count(*) from presencas p join aulas au on au.id = p.aula_id
           where p.membro_id = r.id and au.data >= v_seg - 7 * k and au.data < v_seg - 7 * (k - 1)) < r.meta then
        v_ok := false; exit;
      end if;
    end loop;
    if v_ok then
      insert into conquistas (membro_id, academia_id, codigo, titulo, icone) values (r.id, r.academia_id, 'constancia', 'Constância', '📆')
      on conflict do nothing;
      if found then
        insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
        values (r.academia_id, r.perfil_id, 'conquista', '📆 Novo título: Constância',
                'Você bateu a meta de treinos 4 semanas seguidas. Que disciplina! 🔥', '/meu');
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  return v_n;
end $$;

-- ---------- 3) Páginas públicas: resultados e graduações ----------
-- Nome público: primeiro nome + inicial do sobrenome (ex.: "João S.")
create or replace function nome_publico(p_nome text) returns text language sql immutable as $$
  select case when regexp_replace(trim(coalesce(p_nome, '')), '^.* ', '') ~ '^[0-9]+$' then trim(p_nome)   -- "Aluno 07"
              when position(' ' in trim(coalesce(p_nome, ''))) > 0
              then split_part(trim(p_nome), ' ', 1) || ' ' || left(regexp_replace(trim(p_nome), '^.* ', ''), 1) || '.'
              else trim(coalesce(p_nome, '')) end;
$$;

create or replace function resultados_publicos(p_slug text)
returns table (evento_id uuid, evento text, data timestamptz, local text, atleta text, categoria text, faixa text, resultado text)
language sql stable security definer set search_path = public as $$
  select e.id, e.titulo, e.inicio, e.local, nome_publico(pf.nome), concat_ws(' · ', i.classe, i.categoria_peso), i.faixa, i.resultado
    from inscricoes_evento i
    join eventos e on e.id = i.evento_id and e.publico
    join academias a on a.id = e.academia_id and a.slug = p_slug and a.ativa
    join membros m on m.id = i.membro_id
    join perfis pf on pf.id = m.perfil_id
   where i.resultado in ('ouro', 'prata', 'bronze') and coalesce(i.status, 'confirmada') = 'confirmada'
   order by e.inicio desc, case i.resultado when 'ouro' then 1 when 'prata' then 2 else 3 end, pf.nome;
$$;
grant execute on function resultados_publicos(text) to anon, authenticated;

create or replace function graduacoes_publicas(p_slug text, p_de date, p_ate date)
returns table (atleta text, faixa text, grau int, modalidade text, cor text, data date)
language sql stable security definer set search_path = public as $$
  select nome_publico(pf.nome), g.faixa, g.grau, mo.nome,
         mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)], g.data
    from graduacoes g
    join membros m on m.id = g.membro_id
    join academias a on a.id = m.academia_id and a.slug = p_slug and a.ativa
    join perfis pf on pf.id = m.perfil_id
    join modalidades mo on mo.id = g.modalidade_id
   where g.data between p_de and p_ate and (p_ate - p_de) <= 31
   order by mo.nome, array_position(mo.graduacoes, g.faixa) desc, pf.nome;
$$;
grant execute on function graduacoes_publicas(text, date, date) to anon, authenticated;

-- ---------- 4) Aulas particulares ----------
create table if not exists particular_horarios (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  professor_id uuid not null references membros(id) on delete cascade,
  dia_semana   int not null check (dia_semana between 0 and 6),
  hora_inicio  time not null,
  hora_fim     time not null,
  duracao_min  int not null default 60,
  valor        numeric(8,2),
  ativo        boolean default true
);
alter table particular_horarios enable row level security;
drop policy if exists ver on particular_horarios; drop policy if exists gerir on particular_horarios;
create policy ver on particular_horarios for select using (participo(academia_id));
create policy gerir on particular_horarios for all
  using (sou_admin(academia_id) or professor_id in (select meus_membros()))
  with check (sou_admin(academia_id) or professor_id in (select meus_membros()));

create table if not exists aulas_particulares (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  professor_id uuid not null references membros(id) on delete cascade,
  aluno_id     uuid not null references membros(id) on delete cascade,
  inicio       timestamptz not null,
  fim          timestamptz not null,
  valor        numeric(8,2),
  status       text not null default 'pedida' check (status in ('pedida', 'confirmada', 'paga', 'cancelada')),
  observacao   text,
  comprovante  text,
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz default now()
);
create unique index if not exists ux_particular_horario on aulas_particulares (professor_id, inicio) where status <> 'cancelada';
alter table aulas_particulares enable row level security;
drop policy if exists ver on aulas_particulares; drop policy if exists pedir on aulas_particulares; drop policy if exists gerir on aulas_particulares;
create policy ver on aulas_particulares for select using (sou_equipe(academia_id) or vejo_aluno(aluno_id));
create policy pedir on aulas_particulares for insert with check (vejo_aluno(aluno_id) and status = 'pedida');
create policy gerir on aulas_particulares for update using (sou_admin(academia_id) or professor_id in (select meus_membros()));

-- o aluno/responsável só pode cancelar (e mandar o comprovante do Pix)
create or replace function cancelar_particular(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update aulas_particulares set status = 'cancelada'
   where id = p_id and vejo_aluno(aluno_id) and status in ('pedida', 'confirmada') and inicio > now();
  if not found then raise exception 'Não dá para cancelar esta aula (já passou ou já foi paga).'; end if;
end $$;
create or replace function comprovante_particular(p_id uuid, p_arquivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update aulas_particulares set comprovante = p_arquivo where id = p_id and vejo_aluno(aluno_id);
end $$;

-- horários já ocupados do professor (sem mostrar quem marcou)
create or replace function particular_ocupados(p_prof uuid, p_de timestamptz, p_ate timestamptz)
returns table (inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = public as $$
  select ap.inicio, ap.fim from aulas_particulares ap
   where ap.professor_id = p_prof and ap.status <> 'cancelada' and ap.inicio < p_ate and ap.fim > p_de
     and participo((select academia_id from membros where id = p_prof));
$$;

-- avisa o professor quando um aluno pede uma aula
create or replace function avisar_particular() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select new.academia_id, m.perfil_id, 'particular', '🗓️ Pedido de aula particular',
           (select coalesce(pf.apelido, pf.nome) from membros x join perfis pf on pf.id = x.perfil_id where x.id = new.aluno_id)
           || ' pediu ' || to_char(new.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '. Toque para confirmar.', '/particulares'
      from membros m where m.id = new.professor_id;
  elsif new.status is distinct from old.status and new.status in ('confirmada', 'cancelada') then
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select new.academia_id, x.pid, 'particular',
           case new.status when 'confirmada' then '✅ Aula particular confirmada' else '❌ Aula particular cancelada' end,
           to_char(new.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'), '/particulares'
      from (select perfil_id as pid from membros where id = new.aluno_id
            union select r.responsavel_id from responsaveis r join membros mm on mm.perfil_id = r.dependente_id where mm.id = new.aluno_id) x;
  end if;
  return new;
end $$;
drop trigger if exists trg_avisar_particular on aulas_particulares;
create trigger trg_avisar_particular after insert or update on aulas_particulares for each row execute function avisar_particular();

-- ---------- 5) Lembretes automáticos (pg_cron) ----------
create or replace function lembrete_relatorio_trimestre() returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select m.academia_id, m.perfil_id, 'relatorio', '📄 Relatório do trimestre pronto',
         'O relatório de impacto do último trimestre já pode ser gerado em PDF (bom para patrocinador, prefeitura e editais).', '/exportar?trimestre=anterior'
    from membros m where m.papel = 'admin' and m.ativo;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('constancia', '0 12 * * 1', 'select avaliar_constancia()');                         -- seg 9h
    perform cron.schedule('relatorio-trimestre', '0 12 1 1,4,7,10 *', 'select lembrete_relatorio_trimestre()'); -- 1º dia do trimestre
  end if;
exception when others then raise notice 'Lembretes não agendados: %', sqlerrm;
end $$;


-- #####################################################################
-- PARTE 24 — ATUALIZAÇÃO 21
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 21 — PEDIDO DE NOVA SENHA
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- Quem toca em "Esqueci a senha" (com e-mail ou WhatsApp) gera um pedido
-- para a equipe; o professor/admin/master gera uma senha provisória nova.
-- =====================================================================

create table if not exists pedidos_senha (
  id           uuid primary key default gen_random_uuid(),
  perfil_id    uuid not null references perfis(id) on delete cascade,
  contato      text,                 -- o que a pessoa digitou (e-mail ou WhatsApp)
  criado_em    timestamptz default now(),
  atendido_em  timestamptz,
  atendido_por uuid default null
);
create index if not exists ix_pedidos_senha on pedidos_senha (perfil_id, atendido_em);
alter table pedidos_senha enable row level security;
drop policy if exists ver on pedidos_senha; drop policy if exists atender on pedidos_senha;
create policy ver on pedidos_senha for select using (sou_equipe_do_perfil(perfil_id));
create policy atender on pedidos_senha for update using (sou_equipe_do_perfil(perfil_id));

-- Chamado na tela de entrar (sem login). Sempre responde igual, exista ou não
-- o cadastro, para ninguém descobrir quais e-mails/telefones estão no app.
create or replace function pedir_nova_senha(p_contato text) returns void
language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_contato, ''))); v_dig text; r record;
begin
  if length(v) < 6 then return; end if;
  v_dig := regexp_replace(v, '\D', '', 'g');
  for r in
    select distinct pf.id, coalesce(pf.apelido, pf.nome) as nome
      from perfis pf
     where pf.user_id is not null
       and ((position('@' in v) > 0 and lower(pf.email) = v)
            or (position('@' in v) = 0 and length(v_dig) >= 8 and right(regexp_replace(coalesce(pf.telefone, ''), '\D', '', 'g'), 9) = right(v_dig, 9)))
     limit 3
  loop
    -- no máximo um pedido a cada 30 minutos por pessoa
    insert into lembretes_enviados (chave) values ('senha:' || r.id || ':' || to_char(now(), 'YYYYMMDDHH24') || (extract(minute from now())::int / 30)) on conflict do nothing;
    if not found then continue; end if;
    insert into pedidos_senha (perfil_id, contato) values (r.id, left(p_contato, 120));
    -- avisa a equipe das academias da pessoa (ou dos filhos, se for responsável)
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct eq.academia_id, eq.perfil_id, 'senha', '🔑 Pedido de nova senha',
           r.nome || ' esqueceu a senha. Toque para gerar uma senha provisória.', '/'
      from membros al
      join membros eq on eq.academia_id = al.academia_id and eq.ativo and eq.papel in ('admin', 'professor')
     where al.ativo and al.perfil_id in (select r.id union select dependente_id from responsaveis where responsavel_id = r.id)
       and (eq.papel = 'admin' or sou_professor_do_membro_de(eq.id, al.id));
  end loop;
end $$;
grant execute on function pedir_nova_senha(text) to anon, authenticated;


-- #####################################################################
-- PARTE 25 — ATUALIZAÇÃO 22
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 22
-- Check-in pelo GPS (fica esperando o professor aceitar), histórico de
-- senhas, senha provisória com prazo, código pelo WhatsApp e contatos.
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

-- ---------- 1. CHECK-IN PELO GPS ----------
alter table academias add column if not exists checkin_gps      boolean default true;   -- aluno pode fazer check-in pelo GPS
alter table academias add column if not exists checkin_gps_auto boolean default false;  -- já vira presença, sem o professor aceitar

alter table presencas drop constraint if exists presencas_metodo_check;
alter table presencas add constraint presencas_metodo_check
  check (metodo in ('manual','qr_fixo','carteirinha','facial','totem','gps'));

create table if not exists checkins_gps (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references academias(id) on delete cascade,
  aula_id      uuid not null references aulas(id) on delete cascade,
  membro_id    uuid not null references membros(id) on delete cascade,
  distancia_m  int,
  atraso_min   int default 0,
  status       text not null default 'pendente' check (status in ('pendente','aceito','recusado')),
  criado_em    timestamptz default now(),
  decidido_em  timestamptz,
  decidido_por uuid references membros(id) on delete set null,
  unique (aula_id, membro_id)
);
create index if not exists ix_checkins_gps on checkins_gps (academia_id, status, criado_em desc);
alter table checkins_gps enable row level security;
drop policy if exists ver on checkins_gps;
create policy ver on checkins_gps for select using (sou_equipe(academia_id) or membro_id in (select meus_membros()));
-- (gravar e decidir só pelas funções abaixo)

-- O aluno (ou o responsável pela criança) chega perto da academia e toca em
-- "Cheguei". Confere a distância e se tem aula dele agora.
create or replace function checkin_gps(p_membro uuid, p_lat double precision, p_lng double precision, p_precisao double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_m      membros%rowtype;
  v_acad   academias%rowtype;
  v_agora  timestamp := (now() at time zone 'America/Sao_Paulo');
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dist   double precision;
  v_limite double precision;
  v_h      record;
  v_aula   uuid;
  v_status text;
  v_atraso int;
begin
  select * into v_m from membros where id = p_membro and ativo and papel = 'aluno';
  if not found or p_membro not in (select meus_membros()) then
    return jsonb_build_object('ok', false, 'erro', 'Aluno não encontrado.');
  end if;
  select * into v_acad from academias where id = v_m.academia_id;
  if coalesce(v_acad.checkin_gps, true) = false then
    return jsonb_build_object('ok', false, 'erro', 'Esta academia não usa check-in pelo GPS.');
  end if;
  if v_acad.latitude is null or v_acad.longitude is null then
    return jsonb_build_object('ok', false, 'erro', 'A academia ainda não marcou a localização dela no app. Avise o professor.');
  end if;
  if p_lat is null or p_lng is null then
    return jsonb_build_object('ok', false, 'erro', 'Ative a localização do celular.');
  end if;

  v_dist := 6371000 * 2 * asin(sqrt(
    power(sin(radians(p_lat - v_acad.latitude) / 2), 2) +
    cos(radians(v_acad.latitude)) * cos(radians(p_lat)) *
    power(sin(radians(p_lng - v_acad.longitude) / 2), 2)));
  -- dentro de prédio o GPS erra um pouco: soma a margem de erro do aparelho (até 100 m)
  v_limite := greatest(coalesce(v_acad.checkin_raio_m, 150), 100) + least(greatest(coalesce(p_precisao, 0), 0), 100);
  if v_dist > v_limite then
    return jsonb_build_object('ok', false, 'longe', true, 'distancia', round(v_dist),
      'erro', 'Você está a ' || case when v_dist >= 1000 then round((v_dist / 1000)::numeric, 1) || ' km' else round(v_dist) || ' m' end
              || ' da academia. Faça o check-in quando chegar.');
  end if;

  select h.id, h.turma_id, h.hora_inicio, h.hora_fim, h.tipo_treino, t.nome as turma
    into v_h
    from horarios h
    join matriculas mt on mt.turma_id = h.turma_id and mt.membro_id = p_membro and mt.status = 'ativa'
    join turmas t on t.id = h.turma_id and t.ativa
   where h.dia_semana = extract(dow from v_hoje)::int
     and v_hoje >= h.vale_de
     and (h.vale_ate is null or v_hoje <= h.vale_ate)
     and v_agora::time between h.hora_inicio - make_interval(mins => greatest(coalesce(v_acad.checkin_antes_min, 30), 30)) and h.hora_fim
   order by h.hora_inicio
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Nenhuma aula sua neste horário.');
  end if;

  insert into aulas (turma_id, horario_id, data, hora_inicio, hora_fim, tipo_treino)
  values (v_h.turma_id, v_h.id, v_hoje, v_h.hora_inicio, v_h.hora_fim, v_h.tipo_treino)
  on conflict (turma_id, data, hora_inicio) do update set turma_id = excluded.turma_id
  returning id, status into v_aula, v_status;
  if v_status = 'cancelada' then
    return jsonb_build_object('ok', false, 'erro', 'Esta aula foi cancelada.');
  end if;

  if exists (select 1 from presencas where aula_id = v_aula and membro_id = p_membro) then
    return jsonb_build_object('ok', true, 'status', 'presente', 'turma', v_h.turma);
  end if;

  v_atraso := greatest(0, floor(extract(epoch from (v_agora::time - v_h.hora_inicio)) / 60))::int;

  if coalesce(v_acad.checkin_gps_auto, false) then
    insert into presencas (aula_id, membro_id, metodo, chegou_em, atraso_min)
    values (v_aula, p_membro, 'gps', now(), v_atraso) on conflict (aula_id, membro_id) do nothing;
    insert into checkins_gps (academia_id, aula_id, membro_id, distancia_m, atraso_min, status, decidido_em)
    values (v_acad.id, v_aula, p_membro, round(v_dist), v_atraso, 'aceito', now())
    on conflict (aula_id, membro_id) do update set status = 'aceito', decidido_em = now();
    return jsonb_build_object('ok', true, 'status', 'presente', 'turma', v_h.turma, 'atraso_min', v_atraso);
  end if;

  insert into checkins_gps (academia_id, aula_id, membro_id, distancia_m, atraso_min)
  values (v_acad.id, v_aula, p_membro, round(v_dist), v_atraso)
  on conflict (aula_id, membro_id) do update
     set status = case when checkins_gps.status = 'recusado' then 'pendente' else checkins_gps.status end,
         distancia_m = excluded.distancia_m;
  return jsonb_build_object('ok', true, 'status', 'pendente', 'turma', v_h.turma, 'atraso_min', v_atraso, 'hora', to_char(v_h.hora_inicio, 'HH24:MI'));
end $$;
grant execute on function checkin_gps(uuid, double precision, double precision, double precision) to authenticated;

-- Professor aceita (vira presença) ou recusa os check-ins pelo GPS
create or replace function decidir_checkins_gps(p_ids uuid[], p_aceitar boolean)
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_eu uuid;
begin
  for r in select c.* from checkins_gps c where c.id = any(p_ids) and c.status = 'pendente' and sou_equipe(c.academia_id) loop
    select m.id into v_eu from membros m join perfis p on p.id = m.perfil_id
     where p.user_id = auth.uid() and m.academia_id = r.academia_id and m.papel in ('admin','professor') limit 1;
    update checkins_gps set status = case when p_aceitar then 'aceito' else 'recusado' end, decidido_em = now(), decidido_por = v_eu where id = r.id;
    if p_aceitar then
      insert into presencas (aula_id, membro_id, metodo, chegou_em, atraso_min, confirmado_por)
      values (r.aula_id, r.membro_id, 'gps', r.criado_em, r.atraso_min, v_eu)
      on conflict (aula_id, membro_id) do nothing;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function decidir_checkins_gps(uuid[], boolean) to authenticated;


-- ---------- 2. SENHAS: PRAZO, HISTÓRICO E CÓDIGO ----------
alter table perfis add column if not exists senha_provisoria_ate timestamptz;  -- senha provisória vale 48 h

create table if not exists senhas_geradas (
  id         uuid primary key default gen_random_uuid(),
  perfil_id  uuid not null references perfis(id) on delete cascade,
  gerada_por uuid,           -- usuário (auth) de quem gerou; vazio = a própria pessoa (código)
  quem       text,           -- nome de quem gerou
  via        text,           -- equipe, codigo_whats, codigo_email
  criada_em  timestamptz default now()
);
create index if not exists ix_senhas_geradas on senhas_geradas (perfil_id, criada_em desc);
alter table senhas_geradas enable row level security;
drop policy if exists ver on senhas_geradas;
create policy ver on senhas_geradas for select using (sou_equipe_do_perfil(perfil_id));

-- códigos de 6 dígitos mandados pelo WhatsApp (só o servidor mexe aqui)
create table if not exists codigos_senha (
  perfil_id   uuid primary key references perfis(id) on delete cascade,
  codigo_hash text not null,
  expira_em   timestamptz not null,
  tentativas  int default 0,
  criado_em   timestamptz default now()
);
alter table codigos_senha enable row level security;

-- ao trocar a senha no primeiro acesso, a provisória deixa de valer
create or replace function marcar_boas_vindas() returns void
language sql security definer set search_path = public as $$
  update perfis set boas_vindas_em = now(), trocar_senha = false, senha_provisoria_ate = null where user_id = auth.uid();
$$;

-- conferir o próprio WhatsApp no primeiro acesso (o e-mail é o do login)
create or replace function conferir_meu_whatsapp(p_telefone text) returns void
language sql security definer set search_path = public as $$
  update perfis set telefone = coalesce(nullif(trim(p_telefone), ''), telefone) where user_id = auth.uid();
$$;
grant execute on function conferir_meu_whatsapp(text) to authenticated;


-- ---------- 3. CONTATOS FALTANDO OU ESTRANHOS ----------
create or replace function contatos_com_problema(p_acad uuid)
returns table (membro_id uuid, perfil_id uuid, nome text, problemas text[])
language sql stable security definer set search_path = public as $$
  select * from (
    select m.id, pf.id, coalesce(pf.apelido, pf.nome),
      array_remove(array[
        case when coalesce(pf.telefone, r.telefone) is null or trim(coalesce(pf.telefone, r.telefone)) = '' then 'sem WhatsApp'
             when length(regexp_replace(coalesce(pf.telefone, r.telefone), '\D', '', 'g')) not between 10 and 13 then 'WhatsApp estranho' end,
        case when coalesce(pf.email, r.email) is null or trim(coalesce(pf.email, r.email)) = '' then 'sem e-mail'
             when coalesce(pf.email, r.email) !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then 'e-mail estranho' end
      ], null) as problemas
      from membros m
      join perfis pf on pf.id = m.perfil_id
      left join lateral (
        select p2.telefone, p2.email from responsaveis rr join perfis p2 on p2.id = rr.responsavel_id
         where rr.dependente_id = pf.id order by rr.principal desc limit 1
      ) r on true
     where m.academia_id = p_acad and m.ativo and m.papel = 'aluno' and sou_equipe(p_acad)
  ) x where cardinality(x.problemas) > 0
  order by 3;
$$;
grant execute on function contatos_com_problema(uuid) to authenticated;


-- #####################################################################
-- PARTE 26 — ATUALIZAÇÃO 23
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 23 — NOTIFICAÇÕES NO CELULAR E EVENTOS
-- • Aviso novo para a turma/modalidade/academia → notifica quem é de lá
-- • Pendência marcada pela equipe → notifica o aluno (e o responsável)
-- • Eventos chegando (7 dias e 1 dia antes) e campeonato para os inscritos
-- • Ranking: "fulano te passou" e "falta 1 treino para alcançar fulano"
-- • Fim do dia: check-ins pelo GPS que ficaram sem aceitar
-- • Eventos que se repetem todo ano e duplicar campeonato
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

-- Quem recebe os avisos de um aluno: ele mesmo e os responsáveis
create or replace function perfis_do_aluno(p_membro uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.perfil_id from membros m where m.id = p_membro
  union
  select r.responsavel_id from membros m join responsaveis r on r.dependente_id = m.perfil_id where m.id = p_membro;
$$;

-- nome curto para as mensagens: apelido, ou primeiro nome ("Aluno 01" fica inteiro)
create or replace function nome_curto(p_perfil uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(p.apelido, ''),
                  case when split_part(p.nome, ' ', 2) ~ '^[0-9]+$' then split_part(p.nome, ' ', 1) || ' ' || split_part(p.nome, ' ', 2)
                       else split_part(p.nome, ' ', 1) end)
    from perfis p where p.id = p_perfil;
$$;

-- (o push confere o que a pessoa desligou em "O que avisar no celular"; a lista no app mostra tudo)
create or replace function quer_aviso(p_perfil uuid, p_tipo text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from preferencias_notificacao pn where pn.perfil_id = p_perfil and p_tipo = any(pn.tipos_desligados));
$$;


-- ---------- 1. AVISO NOVO ----------
create or replace function notificar_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_autor uuid;
begin
  if new.expira_em is not null and new.expira_em < now() then return new; end if;
  select perfil_id into v_autor from membros where id = new.autor_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select distinct new.academia_id, d.pid, 'aviso',
         '📣 ' || case when new.escopo = 'turma' then coalesce((select nome from turmas where id = new.turma_id) || ': ', '') else '' end || new.titulo,
         left(coalesce(new.texto, ''), 160), '/avisos'
    from membros al
    cross join lateral perfis_do_aluno(al.id) d(pid)
   where al.academia_id = new.academia_id and al.ativo and al.papel = 'aluno'
     and (new.escopo in ('geral', 'dia')
          or (new.escopo = 'turma' and exists (select 1 from matriculas mt where mt.membro_id = al.id and mt.turma_id = new.turma_id and mt.status = 'ativa'))
          or (new.escopo = 'modalidade' and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                                     where mt.membro_id = al.id and mt.status = 'ativa' and t.modalidade_id = new.modalidade_id)))
     and d.pid is distinct from v_autor;
  return new;
end $$;
drop trigger if exists trg_notificar_aviso on avisos;
create trigger trg_notificar_aviso after insert on avisos for each row execute function notificar_aviso();


-- ---------- 2. PENDÊNCIA MARCADA PELA EQUIPE ----------
create or replace function notificar_pendencia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(new.visivel_aluno, true) or coalesce(new.automatica, false) then return new; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, d.pid, 'pendencia',
         '📌 ' || case when d.pid = (select perfil_id from membros where id = new.membro_id) then 'Nova pendência: '
                       else 'Pendência de ' || coalesce((select nome_curto(m.perfil_id) from membros m where m.id = new.membro_id), 'seu filho(a)') || ': ' end
              || new.titulo,
         concat_ws(' · ', nullif(left(coalesce(new.descricao, ''), 120), ''), case when new.prazo is not null then 'prazo ' || to_char(new.prazo, 'DD/MM') end),
         '/pendencias'
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_notificar_pendencia on pendencias;
create trigger trg_notificar_pendencia after insert on pendencias for each row execute function notificar_pendencia();


-- ---------- 3. EVENTOS CHEGANDO (todo dia às 9h) ----------
alter table eventos add column if not exists repetir_anual boolean default false;
alter table eventos add column if not exists repete_de uuid references eventos(id) on delete set null;

create or replace function lembrete_eventos() returns int
language plpgsql security definer set search_path = public as $$
declare
  e record; v_n int := 0; v_k int; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quando text; v_icone text; v_hora text;
begin
  for e in
    select ev.*, (ev.inicio at time zone 'America/Sao_Paulo')::date - v_hoje as faltam
      from eventos ev join academias a on a.id = ev.academia_id and a.ativa
     where (ev.inicio at time zone 'America/Sao_Paulo')::date - v_hoje in (1, 7)
  loop
    -- feriado / dia sem aula: só na véspera
    if (e.tipo = 'feriado' or e.cancela_aulas) and e.faltam <> 1 then continue; end if;
    insert into lembretes_enviados (chave) values ('ev:' || e.id || ':' || e.faltam || ':' || v_hoje) on conflict do nothing;
    if not found then continue; end if;
    v_quando := case when e.faltam = 1 then 'amanhã' else 'daqui a 1 semana' end;
    v_hora := to_char(e.inicio at time zone 'America/Sao_Paulo', 'HH24:MI');
    v_icone := case e.tipo when 'campeonato' then '🥇' when 'prova' then '🎓' when 'feriado' then '🏖️' else '📅' end;

    -- campeonato: os inscritos recebem o lembrete completo (pesagem e documentos)
    if e.tipo = 'campeonato' then
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select distinct e.academia_id, d.pid, 'campeonato',
             '🥇 ' || e.titulo || ' é ' || v_quando || '!',
             concat_ws(' · ',
               case when e.pesagem_em is not null then '⚖️ Pesagem ' || to_char(e.pesagem_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') end,
               case when i.categoria_peso is not null then 'categoria ' || i.categoria_peso end,
               '📄 Leve documento com foto e a carteirinha',
               case when (select count(*) from pendencias pe where pe.membro_id = i.membro_id and pe.status <> 'resolvida' and (pe.evento_id = e.id or pe.tipo in ('documento','carteirinha'))) > 0
                    then '📌 Você ainda tem pendências: confira no app' end),
             '/eventos/' || e.id
        from inscricoes_evento i
        cross join lateral perfis_do_aluno(i.membro_id) d(pid)
       where i.evento_id = e.id and coalesce(i.status, 'confirmada') = 'confirmada';
      get diagnostics v_k = row_count; v_n := v_n + v_k;
    end if;

    -- todo mundo da academia (ou da modalidade do evento), menos quem já recebeu acima
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct e.academia_id, d.pid, 'evento',
           case when e.tipo = 'feriado' or e.cancela_aulas then '🏖️ Amanhã não tem aula: ' || e.titulo
                else v_icone || ' ' || e.titulo || ' ' || v_quando end,
           concat_ws(' · ', to_char(e.inicio at time zone 'America/Sao_Paulo', 'DD/MM') || case when v_hora <> '00:00' then ' às ' || v_hora end, e.local),
           case when e.tipo = 'campeonato' then '/eventos/' || e.id else '/calendario' end
      from membros m
      cross join lateral (select * from perfis_do_aluno(m.id) union select m.perfil_id) d(pid)
     where m.academia_id = e.academia_id and m.ativo
       and (e.modalidade_id is null or m.papel <> 'aluno'
            or exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id where mt.membro_id = m.id and mt.status = 'ativa' and t.modalidade_id = e.modalidade_id))
       and not (e.tipo = 'campeonato' and exists (select 1 from inscricoes_evento i where i.evento_id = e.id and coalesce(i.status, 'confirmada') = 'confirmada' and d.pid in (select perfis_do_aluno(i.membro_id))));
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end loop;
  return v_n;
end $$;


-- ---------- 4. RANKING: TE PASSARAM / ESTÁ CHEGANDO PERTO (todo dia às 20h) ----------
create table if not exists ranking_foto (
  academia_id   uuid not null,
  modalidade_id uuid,
  mes           date not null,
  membro_id     uuid not null,
  aulas         int not null,
  posicao       int not null
);
create index if not exists ix_ranking_foto on ranking_foto (academia_id, membro_id, mes);
alter table ranking_foto enable row level security;  -- só as funções mexem aqui

create or replace function avisos_ranking() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_mes date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_semana text := to_char(now() at time zone 'America/Sao_Paulo', 'IYYY-IW');
begin
  drop table if exists rk_agora;
  create temp table rk_agora as
  select rm.academia_id, rm.modalidade_id, rm.membro_id, rm.aulas::int as aulas, rm.posicao::int as posicao
    from ranking_mensal rm
    join academias a on a.id = rm.academia_id and a.ativa and coalesce(a.modulos->>'ranking', 'true') <> 'false'
    join membros m on m.id = rm.membro_id and m.ativo and m.papel = 'aluno'
   where rm.mes = v_mes;

  -- 4a) alguém te passou (só para quem está entre os 10 primeiros)
  for r in
    select n.*, f.posicao as antes,
           (select nome_curto(mm.perfil_id) from rk_agora x join membros mm on mm.id = x.membro_id
             where x.academia_id = n.academia_id and x.modalidade_id is not distinct from n.modalidade_id and x.posicao < n.posicao
               and coalesce((select f2.posicao from ranking_foto f2 where f2.academia_id = x.academia_id and f2.membro_id = x.membro_id and f2.mes = v_mes and f2.modalidade_id is not distinct from x.modalidade_id), 999) >= f.posicao
             order by x.posicao desc limit 1) as quem,
           (select nome from modalidades where id = n.modalidade_id) as modalidade
      from rk_agora n
      join ranking_foto f on f.academia_id = n.academia_id and f.membro_id = n.membro_id and f.mes = v_mes and f.modalidade_id is not distinct from n.modalidade_id
     where n.posicao > f.posicao and f.posicao <= 10
  loop
    insert into lembretes_enviados (chave) values ('rk:' || r.membro_id || ':' || (now() at time zone 'America/Sao_Paulo')::date) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, m.perfil_id, 'ranking',
           '😮 ' || coalesce(r.quem || ' te passou', 'Te passaram') || ' no ranking' || coalesce(' de ' || r.modalidade, ''),
           'Você estava em ' || r.antes || 'º e agora está em ' || r.posicao || 'º no mês. Bora pro treino! 💪', '/ranking'
      from membros m where m.id = r.membro_id;
    v_n := v_n + 1;
  end loop;

  -- 4b) falta 1 treino para alcançar quem está logo acima (uma vez por semana)
  for r in
    select n.*, acima.posicao as pos_acima, acima.aulas as aulas_acima,
           (select nome_curto(mm.perfil_id) from membros mm where mm.id = acima.membro_id) as quem,
           (select nome from modalidades where id = n.modalidade_id) as modalidade
      from rk_agora n
      cross join lateral (select * from rk_agora x where x.academia_id = n.academia_id and x.modalidade_id is not distinct from n.modalidade_id
                            and x.posicao = n.posicao - 1 order by x.aulas limit 1) acima
     where n.posicao between 2 and 11 and acima.aulas - n.aulas = 1
  loop
    insert into lembretes_enviados (chave) values ('rk-perto:' || r.membro_id || ':' || v_semana) on conflict do nothing;
    if not found then continue; end if;
    if exists (select 1 from lembretes_enviados where chave = 'rk:' || r.membro_id || ':' || (now() at time zone 'America/Sao_Paulo')::date) then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, m.perfil_id, 'ranking',
           '🔥 Falta 1 treino para alcançar ' || coalesce(r.quem, 'o ' || r.pos_acima || 'º'),
           'No ranking do mês' || coalesce(' de ' || r.modalidade, '') || ' você está em ' || r.posicao || 'º. Mais um treino e você empata em ' || r.pos_acima || 'º!', '/ranking'
      from membros m where m.id = r.membro_id;
    v_n := v_n + 1;
  end loop;

  -- guarda a foto de hoje para comparar amanhã
  delete from ranking_foto where mes < v_mes;
  delete from ranking_foto where mes = v_mes;
  insert into ranking_foto (academia_id, modalidade_id, mes, membro_id, aulas, posicao)
  select academia_id, modalidade_id, v_mes, membro_id, aulas, posicao from rk_agora;
  drop table if exists rk_agora;
  return v_n;
end $$;


-- ---------- 5. FIM DO DIA: CHECK-INS PELO GPS SEM ACEITAR (22h) ----------
create or replace function resumo_checkins_gps() returns int
language plpgsql security definer set search_path = public as $$
declare v_n int; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select x.academia_id, eq.perfil_id, 'gps',
         '📍 ' || x.n || case when x.n = 1 then ' check-in pelo GPS ficou' else ' check-ins pelo GPS ficaram' end || ' sem aceitar hoje',
         'Toque para aceitar todos de uma vez (ou dizer quem não veio).', '/checkins-gps'
    from (select c.academia_id, count(*) n, array_agg(distinct a.turma_id) turmas
            from checkins_gps c join aulas a on a.id = c.aula_id
           where c.status = 'pendente' and a.data = v_hoje group by c.academia_id) x
    join membros eq on eq.academia_id = x.academia_id and eq.ativo and eq.papel in ('admin', 'professor')
   where (eq.papel = 'admin' or exists (select 1 from turmas t where t.id = any(x.turmas) and t.professor_id = eq.id));
  get diagnostics v_n = row_count;
  return v_n;
end $$;


-- ---------- 6. EVENTOS QUE SE REPETEM TODO ANO ----------
-- Quando falta pouco (ou já passou), cria o do ano seguinte, com o cronograma.
create or replace function copiar_evento(p_evento uuid, p_inicio timestamptz, p_repete boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare e eventos%rowtype; v_novo uuid; v_delta interval; v_titulo text;
begin
  select * into e from eventos where id = p_evento;
  if not found then raise exception 'Evento não encontrado.'; end if;
  if auth.uid() is not null and not sou_equipe(e.academia_id) then raise exception 'Sem permissão.'; end if;
  v_delta := p_inicio - e.inicio;
  -- troca o ano no título (ex.: "Copa Regional 2026" → "Copa Regional 2027")
  v_titulo := regexp_replace(e.titulo, extract(year from e.inicio at time zone 'America/Sao_Paulo')::text, extract(year from p_inicio at time zone 'America/Sao_Paulo')::text);
  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, fim, local, maps_url, link, pesagem_em, publico, cancela_aulas, repetir_anual, repete_de)
  values (e.academia_id, e.modalidade_id, e.tipo, v_titulo, e.descricao, p_inicio, e.fim + v_delta, e.local, e.maps_url, e.link,
          e.pesagem_em + v_delta, e.publico, e.cancela_aulas, case when p_repete then e.repetir_anual else false end, case when p_repete then e.id end)
  returning id into v_novo;
  insert into cronograma_evento (evento_id, tipo, titulo, classe, sexo, categorias, inicio, fim, local, observacao, avisar_min_antes)
  select v_novo, tipo, titulo, classe, sexo, categorias, inicio + v_delta, fim + v_delta, local, observacao, avisar_min_antes
    from cronograma_evento where evento_id = e.id;
  return v_novo;
end $$;
grant execute on function copiar_evento(uuid, timestamptz, boolean) to authenticated;

create or replace function gerar_eventos_anuais() returns int
language plpgsql security definer set search_path = public as $$
declare e record; v_n int := 0;
begin
  for e in
    select ev.* from eventos ev
     where ev.repetir_anual and ev.inicio < now() + interval '60 days'
       and not exists (select 1 from eventos f where f.repete_de = ev.id)
  loop
    perform copiar_evento(e.id, e.inicio + interval '1 year', true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
grant execute on function gerar_eventos_anuais() to authenticated;


-- ---------- 7. AGENDAMENTOS ----------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembrete-eventos', '0 12 * * *', 'select lembrete_eventos()');          -- 9h
    perform cron.schedule('eventos-anuais',   '15 12 * * *', 'select gerar_eventos_anuais()');     -- 9h15
    perform cron.schedule('avisos-ranking',   '0 23 * * *', 'select avisos_ranking()');            -- 20h
    perform cron.schedule('resumo-gps',       '0 1 * * *',  'select resumo_checkins_gps()');       -- 22h
  end if;
exception when others then raise notice 'Lembretes não agendados: %', sqlerrm;
end $$;


-- #####################################################################
-- PARTE 27 — ATUALIZAÇÃO 24
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 24 — MAIS NOTIFICAÇÕES E DIA A DIA
-- • Resumo da semana para o aluno (domingo 18h)
-- • Parabéns no aniversário do próprio aluno (8h)
-- • Graduação nova e mensalidade paga → aluno e responsável
-- • Aviso com "👍 Ciente" (a equipe vê quem leu) e foto no push
-- • Professor: "sua aula começa em 30 min, X confirmaram"
-- • Aluno que confirmou ✋: "sua aula começa em 30 min"
-- • Painel de entrega das notificações (master)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

-- foto e contagem de envio por notificação
alter table notificacoes add column if not exists imagem text;
alter table notificacoes add column if not exists push_enviados int;

-- ---------- 1. AVISO COM FOTO (o push mostra a imagem) ----------
create or replace function notificar_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_autor uuid;
begin
  if new.expira_em is not null and new.expira_em < now() then return new; end if;
  select perfil_id into v_autor from membros where id = new.autor_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, imagem)
  select distinct new.academia_id, d.pid, 'aviso',
         '📣 ' || case when new.escopo = 'turma' then coalesce((select nome from turmas where id = new.turma_id) || ': ', '') else '' end || new.titulo,
         left(coalesce(new.texto, ''), 160), '/avisos', new.imagem_url
    from membros al
    cross join lateral perfis_do_aluno(al.id) d(pid)
   where al.academia_id = new.academia_id and al.ativo and al.papel = 'aluno'
     and (new.escopo in ('geral', 'dia')
          or (new.escopo = 'turma' and exists (select 1 from matriculas mt where mt.membro_id = al.id and mt.turma_id = new.turma_id and mt.status = 'ativa'))
          or (new.escopo = 'modalidade' and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                                     where mt.membro_id = al.id and mt.status = 'ativa' and t.modalidade_id = new.modalidade_id)))
     and d.pid is distinct from v_autor;
  return new;
end $$;

-- ---------- 2. "👍 CIENTE" NOS AVISOS ----------
create table if not exists avisos_lidos (
  aviso_id  uuid not null references avisos(id) on delete cascade,
  perfil_id uuid not null references perfis(id) on delete cascade,
  lido_em   timestamptz default now(),
  primary key (aviso_id, perfil_id)
);
alter table avisos_lidos enable row level security;
drop policy if exists ver on avisos_lidos; drop policy if exists marcar on avisos_lidos; drop policy if exists desmarcar on avisos_lidos;
create policy ver on avisos_lidos for select using (
  perfil_id in (select meus_perfis()) or exists (select 1 from avisos a where a.id = aviso_id and sou_equipe(a.academia_id)));
create policy marcar on avisos_lidos for insert with check (perfil_id in (select meus_perfis()));
create policy desmarcar on avisos_lidos for delete using (perfil_id in (select meus_perfis()));

-- Quem deveria ver o aviso e quem já deu ciente (para a equipe)
create or replace function leitura_aviso(p_aviso uuid)
returns table (perfil_id uuid, nome text, leu boolean, lido_em timestamptz)
language sql stable security definer set search_path = public as $$
  with a as (select * from avisos where id = p_aviso and sou_equipe(academia_id)),
  alvo as (
    select distinct m.perfil_id
      from a join membros m on m.academia_id = a.academia_id and m.ativo and m.papel = 'aluno'
     where a.escopo in ('geral', 'dia')
        or (a.escopo = 'turma' and exists (select 1 from matriculas mt where mt.membro_id = m.id and mt.turma_id = a.turma_id and mt.status = 'ativa'))
        or (a.escopo = 'modalidade' and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                                 where mt.membro_id = m.id and mt.status = 'ativa' and t.modalidade_id = a.modalidade_id))
  )
  select al.perfil_id, nome_curto(al.perfil_id),
         -- vale o ciente do aluno ou de um responsável dele
         exists (select 1 from avisos_lidos l where l.aviso_id = p_aviso and (l.perfil_id = al.perfil_id
                   or l.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.perfil_id))),
         (select min(l.lido_em) from avisos_lidos l where l.aviso_id = p_aviso and (l.perfil_id = al.perfil_id
                   or l.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.perfil_id)))
    from alvo al
   order by 3, 2;
$$;
grant execute on function leitura_aviso(uuid) to authenticated;


-- ---------- 3. GRADUAÇÃO NOVA ----------
create or replace function notificar_graduacao() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_acad uuid; v_mod text;
begin
  -- não avisa importação de planilha nem a faixa informada no cadastro
  if coalesce(new.observacao, '') ilike any (array['%importad%', '%informada no cadastro%']) then return new; end if;
  if new.data < current_date - 7 then return new; end if;
  select m.academia_id into v_acad from membros m where m.id = new.membro_id;
  select nome into v_mod from modalidades where id = new.modalidade_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_acad, d.pid, 'graduacao',
         case when coalesce(new.grau, 0) > 0
              then '🥋 Parabéns' || case when d.pid = (select perfil_id from membros where id = new.membro_id) then '' else ', ' || nome_curto((select perfil_id from membros where id = new.membro_id)) end
                   || '! ' || new.grau || 'º grau na faixa ' || lower(new.faixa)
              else '🥋 Parabéns' || case when d.pid = (select perfil_id from membros where id = new.membro_id) then '' else ', ' || nome_curto((select perfil_id from membros where id = new.membro_id)) end
                   || '! Agora é faixa ' || lower(new.faixa) end,
         coalesce(v_mod || ' · ', '') || 'Muito treino até aqui. Bora pro próximo passo! 💪', '/meu'
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_notificar_graduacao on graduacoes;
create trigger trg_notificar_graduacao after insert on graduacoes for each row execute function notificar_graduacao();


-- ---------- 4. MENSALIDADE PAGA ----------
create or replace function notificar_pagamento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'paga' or coalesce(old.status, '') = 'paga' then return new; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, d.pid, 'pagamento',
         '✅ Pagamento recebido: R$ ' || replace(to_char(coalesce(new.valor_pago, new.valor), 'FM999990.00'), '.', ','),
         'Mensalidade de ' || to_char(new.competencia, 'MM/YYYY')
           || case when d.pid <> (select perfil_id from membros where id = new.membro_id) then ' de ' || nome_curto((select perfil_id from membros where id = new.membro_id)) else '' end
           || '. O recibo está em Mensalidades. Obrigado!', '/mensalidades'
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_notificar_pagamento on cobrancas;
create trigger trg_notificar_pagamento after update of status on cobrancas for each row execute function notificar_pagamento();


-- ---------- 5. PARABÉNS PARA O ANIVERSARIANTE (8h) ----------
create or replace function parabens_do_dia() returns int
language plpgsql security definer set search_path = public as $$
declare v_n int; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  with aniv as (
    select distinct on (pf.id, a.id) pf.id as perfil_id, a.id as academia_id, a.nome as academia, m.id as membro_id,
           extract(year from age(v_hoje, pf.nascimento))::int as idade
      from membros m join perfis pf on pf.id = m.perfil_id join academias a on a.id = m.academia_id and a.ativa
     where m.ativo and m.papel = 'aluno' and pf.nascimento is not null
       and (to_char(pf.nascimento, 'MM-DD') = to_char(v_hoje, 'MM-DD')
            or (to_char(pf.nascimento, 'MM-DD') = '02-29' and to_char(v_hoje, 'MM-DD') = '02-28' and not (extract(year from v_hoje)::int % 4 = 0)))
  ), novos as (
    insert into lembretes_enviados (chave) select 'parabens:' || perfil_id || ':' || academia_id || ':' || v_hoje from aniv
    on conflict do nothing returning chave
  )
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select x.academia_id, d.pid, 'aniversario',
         case when d.pid = x.perfil_id then '🎉 Feliz aniversário, ' || nome_curto(x.perfil_id) || '!'
              else '🎉 Hoje é aniversário de ' || nome_curto(x.perfil_id) || '!' end,
         'A ' || x.academia || ' deseja um ano cheio de treinos, saúde e conquistas! 🥋' ||
           case when x.idade between 1 and 120 then ' (' || x.idade || ' anos)' else '' end, '/meu'
    from aniv x
    join novos n on n.chave = 'parabens:' || x.perfil_id || ':' || x.academia_id || ':' || v_hoje
    cross join lateral perfis_do_aluno(x.membro_id) d(pid);
  get diagnostics v_n = row_count;
  return v_n;
end $$;


-- ---------- 6. RESUMO DA SEMANA DO ALUNO (domingo 18h) ----------
create or replace function resumo_semana_aluno() returns int
language plpgsql security definer set search_path = public as $$
declare v_n int; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ini date := date_trunc('week', (now() at time zone 'America/Sao_Paulo'))::date;   -- segunda
begin
  with alunos as (
    select m.id, m.academia_id, m.perfil_id, coalesce(m.meta_semanal, a.meta_semanal_padrao, 2) as meta,
           (select count(*) from presencas p join aulas au on au.id = p.aula_id
             where p.membro_id = m.id and au.data between v_ini and v_hoje and au.status <> 'cancelada')::int as treinos
      from membros m join academias a on a.id = m.academia_id and a.ativa
     where m.ativo and m.papel = 'aluno'
       -- só quem está treinando neste mês (não incomoda quem está parado)
       and exists (select 1 from presencas p join aulas au on au.id = p.aula_id where p.membro_id = m.id and au.data >= v_hoje - 30)
  ), novos as (
    insert into lembretes_enviados (chave) select 'semana:' || id || ':' || v_ini from alunos on conflict do nothing returning chave
  )
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select x.academia_id, d.pid, 'resumo',
         case when x.treinos >= x.meta then '🏆 ' else '📊 ' end
           || case when d.pid = x.perfil_id then 'Sua semana: ' else nome_curto(x.perfil_id) || ': ' end
           || x.treinos || case when x.treinos = 1 then ' treino' else ' treinos' end,
         case when x.treinos >= x.meta then 'Bateu a meta de ' || x.meta || ' por semana! Constância é o que faz a faixa mudar. 💪'
              when x.treinos = 0 then 'Essa semana não deu. Segunda é dia de recomeçar: a meta é ' || x.meta || '. 🥋'
              else 'Faltou ' || (x.meta - x.treinos) || ' para a meta de ' || x.meta || '. Semana que vem você chega lá!' end,
         '/meu'
    from alunos x
    join novos n on n.chave = 'semana:' || x.id || ':' || v_ini
    cross join lateral perfis_do_aluno(x.id) d(pid);
  get diagnostics v_n = row_count;
  return v_n;
end $$;


-- ---------- 7. ANTES DA AULA (a cada 10 min) ----------
-- Professor: 30 min antes, quantos confirmaram e quem avisou falta.
-- Aluno que tocou em "✋ Vou nessa aula": lembrete 30 min antes.
create or replace function avisos_antes_da_aula() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_k int;
  v_agora timestamp := (now() at time zone 'America/Sao_Paulo'); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    select h.id, h.turma_id, h.hora_inicio, t.nome as turma, t.academia_id, t.professor_id,
           (select count(*) from pre_checkins pc where pc.horario_id = h.id and pc.data = v_hoje)::int as vao,
           (select count(*) from ausencias au join matriculas mt on mt.membro_id = au.membro_id and mt.turma_id = h.turma_id and mt.status = 'ativa'
             where v_hoje between au.de and au.ate)::int as faltam,
           (select count(*) from matriculas mt where mt.turma_id = h.turma_id and mt.status = 'ativa')::int as total
      from horarios h join turmas t on t.id = h.turma_id and t.ativa join academias a on a.id = t.academia_id and a.ativa
     where h.dia_semana = extract(dow from v_hoje)::int and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and h.hora_inicio between (v_agora + interval '20 minutes')::time and (v_agora + interval '35 minutes')::time
       and not exists (select 1 from aulas au where au.turma_id = h.turma_id and au.data = v_hoje and au.hora_inicio = h.hora_inicio and au.status = 'cancelada')
       and not exists (select 1 from eventos e where e.academia_id = t.academia_id and e.cancela_aulas
                        and (e.inicio at time zone 'America/Sao_Paulo')::date = v_hoje
                        and (e.modalidade_id is null or e.modalidade_id = t.modalidade_id))
  loop
    insert into lembretes_enviados (chave) values ('preaula:' || r.id || ':' || v_hoje) on conflict do nothing;
    if not found then continue; end if;
    -- professor da turma
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, m.perfil_id, 'pre_aula',
           '⏰ ' || r.turma || ' às ' || to_char(r.hora_inicio, 'HH24:MI'),
           case when r.vao > 0 then '✋ ' || r.vao || ' confirmaram' else 'Ninguém confirmou ainda' end
             || case when r.faltam > 0 then ' · 🙋 ' || r.faltam || ' avisaram falta' else '' end
             || ' · ' || r.total || ' na turma. Toque para abrir a chamada.',
           '/chamada?turma=' || r.turma_id || '&horario=' || r.id
      from membros m where m.id = r.professor_id and m.ativo;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
    -- alunos que confirmaram presença
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, d.pid, 'lembrete_aula',
           '🥋 ' || r.turma || ' começa às ' || to_char(r.hora_inicio, 'HH24:MI'),
           case when d.pid = m.perfil_id then 'Você confirmou presença. Não esquece a garrafinha! 💧'
                else nome_curto(m.perfil_id) || ' confirmou presença. Hora de ir! 🚗' end, '/'
      from pre_checkins pc join membros m on m.id = pc.membro_id
      cross join lateral perfis_do_aluno(m.id) d(pid)
     where pc.horario_id = r.id and pc.data = v_hoje;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end loop;
  return v_n;
end $$;


-- ---------- 8. PAINEL DE ENTREGA (master) ----------
create or replace function entrega_notificacoes()
returns table (academia_id uuid, academia text, slug text, pessoas int, com_push int, aparelhos int,
               enviadas_7d int, chegaram_7d int, lidas_7d int)
language sql stable security definer set search_path = public as $$
  select a.id, a.nome, a.slug,
         (select count(distinct m.perfil_id) from membros m where m.academia_id = a.id and m.ativo)::int,
         (select count(distinct m.perfil_id) from membros m join push_inscricoes pi on pi.perfil_id = m.perfil_id where m.academia_id = a.id and m.ativo)::int,
         (select count(*) from push_inscricoes pi where pi.perfil_id in (select m.perfil_id from membros m where m.academia_id = a.id and m.ativo))::int,
         (select count(*) from notificacoes n where n.academia_id = a.id and n.criada_em > now() - interval '7 days')::int,
         (select count(*) from notificacoes n where n.academia_id = a.id and n.criada_em > now() - interval '7 days' and coalesce(n.push_enviados, 0) > 0)::int,
         (select count(*) from notificacoes n where n.academia_id = a.id and n.criada_em > now() - interval '7 days' and n.lida)::int
    from academias a
   where sou_master()
   order by a.nome;
$$;
grant execute on function entrega_notificacoes() to authenticated;


-- ---------- 9. AGENDAMENTOS ----------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('parabens',        '0 11 * * *',   'select parabens_do_dia()');        -- 8h
    perform cron.schedule('resumo-aluno',    '0 21 * * 0',   'select resumo_semana_aluno()');    -- domingo 18h
    perform cron.schedule('antes-da-aula',   '*/10 * * * *', 'select avisos_antes_da_aula()');
  end if;
exception when others then raise notice 'Lembretes não agendados: %', sqlerrm;
end $$;


-- #####################################################################
-- PARTE 28 — ATUALIZAÇÃO 25
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 25
-- • Página principal personalizável pelo master (logo, cores, efeitos)
-- • Academias reais × pilotos (demonstração) no diretório
-- • Avisos: agendados, enquete rápida e "lembrar quem não leu"
-- • Ações direto na notificação: "não vou hoje" e "todos que confirmaram vieram"
-- • Dia do campeonato (quem está com você), ficha rápida pelo QR,
--   metas pessoais e relatório de engajamento
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

-- ---------- 1. PÁGINA PRINCIPAL (uma linha só) ----------
create table if not exists plataforma (
  id          int primary key default 1 check (id = 1),
  nome        text default 'MA Academias',
  titulo      text default 'Escolha seu tatame.',
  subtitulo   text default 'Horários, professores e aula experimental das academias de luta da região. Toque numa academia para ver tudo.',
  logo_url    text,
  cor         text default '#7c3aed',
  modo        text default 'escuro',
  efeito      text default 'nenhum',
  efeito_temporada boolean default false,
  abertura    boolean default false,
  mostrar_pilotos boolean default true,
  whatsapp    text,
  instagram   text,
  rodape      text,
  atualizado_em timestamptz default now()
);
insert into plataforma (id) values (1) on conflict do nothing;
alter table plataforma enable row level security;
drop policy if exists ver on plataforma; drop policy if exists mudar on plataforma;
create policy ver on plataforma for select using (true);
create policy mudar on plataforma for update using (sou_master()) with check (sou_master());
grant select on plataforma to anon, authenticated;

-- academia de demonstração (piloto) aparece separada das reais
alter table academias add column if not exists demonstracao boolean default false;
update academias set demonstracao = true where slug like 'piloto-%' or slug in ('academia-piloto', 'clube-de-luta-exemplo');
-- logo provisória dos pilotos (troque quando quiser em Personalizar academia)
update academias set logo_url = '/marca/' || slug || '.svg' where slug in ('piloto-base', 'piloto-intermediario', 'piloto-completo') and logo_url is null;

create or replace view diretorio_academias as
select id, slug, dominio, nome, slogan, logo_url, cores, cidade,
       latitude, longitude, maps_url, whatsapp, instagram,
       (select array_agg(nome order by ordem) from modalidades
         where academia_id = academias.id and ativa) as modalidades,
       coalesce(demonstracao, false) as demonstracao, tipo, endereco
from academias
where ativa and no_diretorio;
grant select on diretorio_academias to anon, authenticated;


-- ---------- 2. AVISOS: AGENDADO, ENQUETE E LEMBRETE ----------
alter table avisos add column if not exists publicar_em   timestamptz;   -- vazio = já
alter table avisos add column if not exists notificado_em timestamptz;
alter table avisos add column if not exists opcoes        text[];        -- enquete: ['👍 Vou', '👎 Não vou']
alter table avisos add column if not exists lembrado_em   timestamptz;

-- aluno só vê o aviso agendado depois da hora marcada (a equipe vê antes)
drop policy if exists ver on avisos;
create policy ver on avisos for select
  using ((publico or participo(academia_id)) and (publicar_em is null or publicar_em <= now() or sou_equipe(academia_id)));

-- quem deve receber um aviso (alunos + responsáveis)
create or replace function destinatarios_aviso(p_aviso uuid) returns table (perfil_id uuid, aluno_perfil uuid)
language sql stable security definer set search_path = public as $$
  select distinct d.pid, al.perfil_id
    from avisos a
    join membros al on al.academia_id = a.academia_id and al.ativo and al.papel = 'aluno'
    cross join lateral perfis_do_aluno(al.id) d(pid)
   where a.id = p_aviso
     and (a.escopo in ('geral', 'dia')
          or (a.escopo = 'turma' and exists (select 1 from matriculas mt where mt.membro_id = al.id and mt.turma_id = a.turma_id and mt.status = 'ativa'))
          or (a.escopo = 'modalidade' and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                                   where mt.membro_id = al.id and mt.status = 'ativa' and t.modalidade_id = a.modalidade_id)));
$$;

create or replace function enviar_aviso(p_aviso uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a avisos%rowtype; v_autor uuid; v_n int;
begin
  update avisos set notificado_em = now() where id = p_aviso and notificado_em is null returning * into a;
  if not found then return 0; end if;
  if a.expira_em is not null and a.expira_em < now() then return 0; end if;
  select perfil_id into v_autor from membros where id = a.autor_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, imagem)
  select a.academia_id, d.perfil_id, 'aviso',
         case when a.opcoes is not null then '🗳️ ' else '📣 ' end
           || case when a.escopo = 'turma' then coalesce((select nome from turmas where id = a.turma_id) || ': ', '') else '' end || a.titulo,
         case when a.opcoes is not null then 'Toque para responder: ' || array_to_string(a.opcoes, ' / ') else left(coalesce(a.texto, ''), 160) end,
         '/avisos', a.imagem_url
    from (select distinct perfil_id from destinatarios_aviso(a.id)) d
   where d.perfil_id is distinct from v_autor;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- o gatilho agora só manda na hora certa (agendado fica para o publicar_avisos_agendados)
create or replace function notificar_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.publicar_em is not null and new.publicar_em > now() then return new; end if;
  perform enviar_aviso(new.id);
  return new;
end $$;

create or replace function publicar_avisos_agendados() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0;
begin
  for r in select id from avisos where notificado_em is null and publicar_em is not null and publicar_em <= now() and publicar_em > now() - interval '3 days' loop
    v_n := v_n + enviar_aviso(r.id);
  end loop;
  return v_n;
end $$;

-- respostas da enquete (uma por pessoa; dá para trocar)
create table if not exists avisos_respostas (
  aviso_id  uuid not null references avisos(id) on delete cascade,
  perfil_id uuid not null references perfis(id) on delete cascade,
  opcao     text not null,
  em        timestamptz default now(),
  primary key (aviso_id, perfil_id)
);
alter table avisos_respostas enable row level security;
drop policy if exists ver on avisos_respostas; drop policy if exists responder on avisos_respostas;
drop policy if exists trocar on avisos_respostas; drop policy if exists tirar on avisos_respostas;
create policy ver on avisos_respostas for select using (
  perfil_id in (select meus_perfis()) or exists (select 1 from avisos a where a.id = aviso_id and sou_equipe(a.academia_id)));
create policy responder on avisos_respostas for insert with check (perfil_id in (select meus_perfis()));
create policy trocar on avisos_respostas for update using (perfil_id in (select meus_perfis()));
create policy tirar on avisos_respostas for delete using (perfil_id in (select meus_perfis()));

-- contagem para todo mundo ver (sem nomes); os nomes só a equipe vê
create or replace function contagem_enquete(p_aviso uuid) returns table (opcao text, votos int)
language sql stable security definer set search_path = public as $$
  select o.opcao, (select count(*) from avisos_respostas r where r.aviso_id = p_aviso and r.opcao = o.opcao)::int
    from avisos a cross join lateral unnest(a.opcoes) with ordinality o(opcao, n)
   where a.id = p_aviso and participo(a.academia_id)
   order by o.n;
$$;
grant execute on function contagem_enquete(uuid) to authenticated;

-- "Lembrar quem ainda não leu": manda de novo só para quem não deu ciente nem respondeu
create or replace function lembrar_aviso(p_aviso uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a avisos%rowtype; v_n int;
begin
  select * into a from avisos where id = p_aviso;
  if not found or not sou_equipe(a.academia_id) then raise exception 'Sem permissão.'; end if;
  if a.lembrado_em is not null and a.lembrado_em > now() - interval '6 hours' then
    raise exception 'Já foi lembrado há pouco. Tente de novo mais tarde.';
  end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, imagem)
  select a.academia_id, d.perfil_id, 'aviso', '🔔 Lembrete: ' || a.titulo,
         case when a.opcoes is not null then 'Ainda falta sua resposta: ' || array_to_string(a.opcoes, ' / ') else 'Toque para ler e dar o 👍 ciente.' end,
         '/avisos', a.imagem_url
    from (select distinct x.perfil_id
            from destinatarios_aviso(a.id) x
           where not exists (
             select 1 from destinatarios_aviso(a.id) y
              where y.aluno_perfil = x.aluno_perfil
                and (exists (select 1 from avisos_lidos l where l.aviso_id = a.id and l.perfil_id = y.perfil_id)
                     or exists (select 1 from avisos_respostas r where r.aviso_id = a.id and r.perfil_id = y.perfil_id)))
         ) d;
  get diagnostics v_n = row_count;
  update avisos set lembrado_em = now() where id = p_aviso;
  return v_n;
end $$;
grant execute on function lembrar_aviso(uuid) to authenticated;

-- leitura do aviso: quem respondeu a enquete conta como "leu"
create or replace function leitura_aviso(p_aviso uuid)
returns table (perfil_id uuid, nome text, leu boolean, lido_em timestamptz)
language sql stable security definer set search_path = public as $$
  with a as (select * from avisos where id = p_aviso and sou_equipe(academia_id)),
  alvo as (select distinct aluno_perfil from destinatarios_aviso(p_aviso) where exists (select 1 from a)),
  sinais as (
    select l.perfil_id, l.lido_em as em from avisos_lidos l where l.aviso_id = p_aviso
    union all select r.perfil_id, r.em from avisos_respostas r where r.aviso_id = p_aviso
  )
  select al.aluno_perfil, nome_curto(al.aluno_perfil),
         exists (select 1 from sinais s where s.perfil_id = al.aluno_perfil or s.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.aluno_perfil)),
         (select min(s.em) from sinais s where s.perfil_id = al.aluno_perfil or s.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.aluno_perfil))
    from alvo al
   order by 3, 2;
$$;

-- respostas com nome (equipe)
create or replace function respostas_enquete(p_aviso uuid) returns table (opcao text, nome text, em timestamptz)
language sql stable security definer set search_path = public as $$
  select r.opcao, nome_curto(r.perfil_id), r.em
    from avisos_respostas r join avisos a on a.id = r.aviso_id
   where r.aviso_id = p_aviso and sou_equipe(a.academia_id)
   order by r.opcao, 2;
$$;
grant execute on function respostas_enquete(uuid) to authenticated;


-- ---------- 3. AÇÕES NA NOTIFICAÇÃO ----------
alter table notificacoes add column if not exists acoes jsonb;   -- [{ "titulo": "...", "link": "/acao?..." }]

-- "🙋 Não vou hoje" (aluno ou responsável)
create or replace function nao_vou_hoje(p_membro uuid, p_horario uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_m membros%rowtype; v_turma text; v_prof uuid;
begin
  select * into v_m from membros where id = p_membro;
  if not found or p_membro not in (select meus_membros()) then return jsonb_build_object('ok', false, 'erro', 'Aluno não encontrado.'); end if;
  if not exists (select 1 from ausencias where membro_id = p_membro and v_hoje between de and ate) then
    insert into ausencias (membro_id, de, ate, motivo, observacao) values (p_membro, v_hoje, v_hoje, 'outro', 'Avisou pela notificação: não vai hoje');
  end if;
  if p_horario is not null then delete from pre_checkins where membro_id = p_membro and horario_id = p_horario and data = v_hoje; end if;
  select t.nome, t.professor_id into v_turma, v_prof from horarios h join turmas t on t.id = h.turma_id where h.id = p_horario;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_m.academia_id, m.perfil_id, 'falta', '🙋 ' || nome_curto(v_m.perfil_id) || ' não vai hoje',
         coalesce(v_turma || ' · ', '') || 'Avisou pelo app.', '/pendencias'
    from membros m where m.id = v_prof;
  return jsonb_build_object('ok', true, 'nome', nome_curto(v_m.perfil_id), 'turma', v_turma);
end $$;
grant execute on function nao_vou_hoje(uuid, uuid) to authenticated;

-- "✅ Todos que confirmaram vieram" (professor)
create or replace function confirmar_quem_confirmou(p_horario uuid, p_data date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h record; v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date); v_aula uuid; v_eu uuid; v_n int;
begin
  select ho.*, t.academia_id, t.nome as turma into h from horarios ho join turmas t on t.id = ho.turma_id where ho.id = p_horario;
  if not found or not sou_equipe(h.academia_id) then return jsonb_build_object('ok', false, 'erro', 'Sem permissão.'); end if;
  select m.id into v_eu from membros m join perfis p on p.id = m.perfil_id where p.user_id = auth.uid() and m.academia_id = h.academia_id and m.papel in ('admin','professor') limit 1;
  insert into aulas (turma_id, horario_id, data, hora_inicio, hora_fim, tipo_treino)
  values (h.turma_id, h.id, v_data, h.hora_inicio, h.hora_fim, h.tipo_treino)
  on conflict (turma_id, data, hora_inicio) do update set turma_id = excluded.turma_id
  returning id into v_aula;
  insert into presencas (aula_id, membro_id, metodo, confirmado_por)
  select v_aula, pc.membro_id, 'manual', v_eu from pre_checkins pc
   where pc.horario_id = p_horario and pc.data = v_data
     and not exists (select 1 from ausencias au where au.membro_id = pc.membro_id and v_data between au.de and au.ate)
  on conflict (aula_id, membro_id) do nothing;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'marcados', v_n, 'turma', h.turma);
end $$;
grant execute on function confirmar_quem_confirmou(uuid, date) to authenticated;

-- aviso antes da aula agora leva os botões
create or replace function avisos_antes_da_aula() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_n int := 0; v_k int;
  v_agora timestamp := (now() at time zone 'America/Sao_Paulo'); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    select h.id, h.turma_id, h.hora_inicio, t.nome as turma, t.academia_id, t.professor_id,
           (select count(*) from pre_checkins pc where pc.horario_id = h.id and pc.data = v_hoje)::int as vao,
           (select count(*) from ausencias au join matriculas mt on mt.membro_id = au.membro_id and mt.turma_id = h.turma_id and mt.status = 'ativa'
             where v_hoje between au.de and au.ate)::int as faltam,
           (select count(*) from matriculas mt where mt.turma_id = h.turma_id and mt.status = 'ativa')::int as total
      from horarios h join turmas t on t.id = h.turma_id and t.ativa join academias a on a.id = t.academia_id and a.ativa
     where h.dia_semana = extract(dow from v_hoje)::int and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and h.hora_inicio between (v_agora + interval '20 minutes')::time and (v_agora + interval '35 minutes')::time
       and not exists (select 1 from aulas au where au.turma_id = h.turma_id and au.data = v_hoje and au.hora_inicio = h.hora_inicio and au.status = 'cancelada')
       and not exists (select 1 from eventos e where e.academia_id = t.academia_id and e.cancela_aulas
                        and (e.inicio at time zone 'America/Sao_Paulo')::date = v_hoje
                        and (e.modalidade_id is null or e.modalidade_id = t.modalidade_id))
  loop
    insert into lembretes_enviados (chave) values ('preaula:' || r.id || ':' || v_hoje) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, acoes)
    select r.academia_id, m.perfil_id, 'pre_aula',
           '⏰ ' || r.turma || ' às ' || to_char(r.hora_inicio, 'HH24:MI'),
           case when r.vao > 0 then '✋ ' || r.vao || ' confirmaram' else 'Ninguém confirmou ainda' end
             || case when r.faltam > 0 then ' · 🙋 ' || r.faltam || ' avisaram falta' else '' end
             || ' · ' || r.total || ' na turma. Toque para abrir a chamada.',
           '/chamada?turma=' || r.turma_id || '&horario=' || r.id,
           case when r.vao > 0 then jsonb_build_array(jsonb_build_object('titulo', '✅ Todos que confirmaram vieram', 'link', '/acao?tipo=vieram&horario=' || r.id || '&data=' || v_hoje)) end
      from membros m where m.id = r.professor_id and m.ativo;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, acoes)
    select distinct on (d.pid, m.id) r.academia_id, d.pid, 'lembrete_aula',
           '🥋 ' || r.turma || ' começa às ' || to_char(r.hora_inicio, 'HH24:MI'),
           case when d.pid = m.perfil_id then 'Você confirmou presença. Não esquece a garrafinha! 💧'
                else nome_curto(m.perfil_id) || ' confirmou presença. Hora de ir! 🚗' end, '/',
           jsonb_build_array(jsonb_build_object('titulo', '🙋 Não vou hoje', 'link', '/acao?tipo=nao-vou&membro=' || m.id || '&horario=' || r.id))
      from pre_checkins pc join membros m on m.id = pc.membro_id
      cross join lateral perfis_do_aluno(m.id) d(pid)
     where pc.horario_id = r.id and pc.data = v_hoje;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end loop;
  return v_n;
end $$;


-- ---------- 4. DIA DO CAMPEONATO: QUEM ESTÁ COM VOCÊ ----------
create or replace function equipe_no_campeonato(p_evento uuid)
returns table (membro_id uuid, nome text, foto_url text, categoria text, classe text, faixa text)
language sql stable security definer set search_path = public as $$
  select i.membro_id, nome_curto(m.perfil_id), p.foto_url, i.categoria_peso, i.classe, i.faixa
    from inscricoes_evento i
    join eventos e on e.id = i.evento_id
    join membros m on m.id = i.membro_id
    join perfis p on p.id = m.perfil_id
   where i.evento_id = p_evento and coalesce(i.status, 'confirmada') = 'confirmada' and participo(e.academia_id)
   order by i.classe, i.categoria_peso, 2;
$$;
grant execute on function equipe_no_campeonato(uuid) to authenticated;


-- ---------- 5. FICHA RÁPIDA PELO QR DA CARTEIRINHA ----------
create or replace function ficha_rapida(p_membro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  select jsonb_build_object(
           'membro_id', m.id, 'nome', p.nome, 'apelido', p.apelido, 'foto_url', p.foto_url,
           'idade', extract(year from age(p.nascimento))::int, 'nascimento', p.nascimento,
           'saude', coalesce(fs.dados, '{}'::jsonb), 'saude_validade', fs.validade,
           'emergencia_nome', p.contato_emergencia_nome, 'emergencia_tel', p.contato_emergencia_tel,
           'responsavel', (select jsonb_build_object('nome', r2.nome, 'telefone', r2.telefone, 'parentesco', r.parentesco)
                             from responsaveis r join perfis r2 on r2.id = r.responsavel_id where r.dependente_id = p.id order by r.principal desc limit 1),
           'telefone', p.telefone,
           'turmas', (select array_agg(t.nome) from matriculas mt join turmas t on t.id = mt.turma_id where mt.membro_id = m.id and mt.status = 'ativa'))
    into v
    from membros m join perfis p on p.id = m.perfil_id
    left join fichas_saude fs on fs.perfil_id = p.id
   where m.id = p_membro and sou_equipe(m.academia_id);
  return v;
end $$;
grant execute on function ficha_rapida(uuid) to authenticated;


-- ---------- 6. METAS PESSOAIS ----------
create table if not exists metas_pessoais (
  id           uuid primary key default gen_random_uuid(),
  membro_id    uuid not null references membros(id) on delete cascade,
  tipo         text not null check (tipo in ('peso', 'treinos', 'graduar', 'livre')),
  titulo       text not null,
  alvo         numeric,      -- kg desejado ou nº de treinos
  inicial      numeric,      -- peso no dia em que criou
  prazo        date,
  criado_em    timestamptz default now(),
  concluida_em timestamptz
);
create index if not exists ix_metas_pessoais on metas_pessoais (membro_id);
alter table metas_pessoais enable row level security;
drop policy if exists ver on metas_pessoais; drop policy if exists minhas on metas_pessoais;
create policy ver on metas_pessoais for select using (membro_id in (select meus_membros()) or vejo_aluno(membro_id));
create policy minhas on metas_pessoais for all using (membro_id in (select meus_membros())) with check (membro_id in (select meus_membros()));


-- ---------- 7. ENGAJAMENTO (quem abre o app, lê avisos, confirma presença) ----------
create table if not exists acessos_dia (
  perfil_id   uuid not null references perfis(id) on delete cascade,
  academia_id uuid not null references academias(id) on delete cascade,
  dia         date not null,
  primary key (perfil_id, academia_id, dia)
);
alter table acessos_dia enable row level security;   -- só pelas funções

create or replace function registrar_acesso(p_academia uuid) returns void
language sql security definer set search_path = public as $$
  insert into acessos_dia (perfil_id, academia_id, dia)
  select p.id, p_academia, (now() at time zone 'America/Sao_Paulo')::date from perfis p where p.user_id = auth.uid()
  on conflict do nothing;
$$;
grant execute on function registrar_acesso(uuid) to authenticated;

create or replace function engajamento_mensal(p_acad uuid, p_meses int default 6)
returns table (mes date, alunos int, abriram_app int, deram_ciente int, avisos int, confirmaram_presenca int, confirmacoes int, treinaram int)
language sql stable security definer set search_path = public as $$
  with meses as (
    select generate_series(date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1), date_trunc('month', current_date), interval '1 month')::date as mes
  ), al as (
    select m.id, m.perfil_id, m.entrou_em, m.saiu_em from membros m where m.academia_id = p_acad and m.papel = 'aluno'
  )
  select ms.mes,
    (select count(*) from al where coalesce(al.entrou_em, '2000-01-01') < ms.mes + interval '1 month' and (al.saiu_em is null or al.saiu_em >= ms.mes))::int,
    (select count(distinct x.perfil_id) from acessos_dia x
      where x.academia_id = p_acad and x.dia >= ms.mes and x.dia < ms.mes + interval '1 month'
        and (x.perfil_id in (select perfil_id from al) or x.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id in (select perfil_id from al))))::int,
    (select count(distinct l.perfil_id) from avisos_lidos l join avisos a on a.id = l.aviso_id
      where a.academia_id = p_acad and l.lido_em >= ms.mes and l.lido_em < ms.mes + interval '1 month')::int,
    (select count(*) from avisos a where a.academia_id = p_acad and a.criado_em >= ms.mes and a.criado_em < ms.mes + interval '1 month')::int,
    (select count(distinct pc.membro_id) from pre_checkins pc join al on al.id = pc.membro_id where pc.data >= ms.mes and pc.data < ms.mes + interval '1 month')::int,
    (select count(*) from pre_checkins pc join al on al.id = pc.membro_id where pc.data >= ms.mes and pc.data < ms.mes + interval '1 month')::int,
    (select count(distinct p.membro_id) from presencas p join aulas au on au.id = p.aula_id join al on al.id = p.membro_id
      where au.data >= ms.mes and au.data < ms.mes + interval '1 month')::int
  from meses ms
  where sou_equipe(p_acad)
  order by ms.mes;
$$;
grant execute on function engajamento_mensal(uuid, int) to authenticated;


-- ---------- 8. AGENDAMENTOS ----------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('avisos-agendados', '*/10 * * * *', 'select publicar_avisos_agendados()');
  end if;
exception when others then raise notice 'Lembretes não agendados: %', sqlerrm;
end $$;


-- #####################################################################
-- PARTE 29 — ATUALIZAÇÃO 26
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 26 — PAINEL DO MASTER
-- • Versão do banco: o painel master mostra quais ATUALIZAR-xx faltam rodar
-- • Pilotos: guarda quando foram recriados pela última vez
-- • Alerta de erro: o master recebe uma notificação quando uma tela dá erro
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

-- ---------- 1. VERSÃO DO BANCO ----------
-- Daqui para frente, cada ATUALIZAR-xx.sql se registra aqui no final.
create table if not exists versoes_banco (
  versao      int primary key,
  aplicada_em timestamptz default now()
);
alter table versoes_banco enable row level security;
drop policy if exists ver on versoes_banco;
create policy ver on versoes_banco for select using (sou_master());

-- Para as atualizações antigas (que não se registravam), confere se a
-- "marca" de cada uma existe no banco: uma função, tabela ou coluna que ela criou.
create or replace function status_versoes()
returns table (versao int, aplicada boolean, aplicada_em timestamptz)
language sql stable security definer set search_path = public as $$
  with marcas(versao, tipo, nome, tabela) as (values
    (1, 'f', 'copiar_vocabulario', null), (2, 'f', 'placar_estudo', null), (3, 'f', 'gerar_desafios', null),
    (4, 'f', 'turma_da_aula', null), (5, 'f', 'proteger_plano', null), (6, 'f', 'academia_da_linha', null),
    (7, 'f', 'colegas_da_turma', null), (8, 'f', 'contexto_app', null), (9, 'f', 'posts_vencidos', null),
    (10, 'f', 'ajustar_ao_plano', null), (11, 'c', 'professor_mexe_mensalidades', 'academias'), (12, 'c', 'carteirinha', 'academias'),
    (13, 'f', 'posso_cadastrar_pessoas', null), (14, 't', 'campeonatos_aluno', null), (15, 't', 'recordes_marcas', null),
    (16, 'f', 'registrar_historico_restrito', null), (17, 'f', 'pode_enviar_pre', null), (18, 'f', 'faltas_seguidas', null),
    (19, 'f', 'definir_meta', null), (20, 'f', 'pedir_inscricao', null), (21, 'f', 'pedir_nova_senha', null),
    (22, 't', 'checkins_gps', null), (23, 'f', 'avisos_ranking', null), (24, 'f', 'parabens_do_dia', null),
    (25, 'f', 'contagem_enquete', null)
  )
  select m.versao,
         case m.tipo
           when 'f' then exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = m.nome)
           when 't' then to_regclass('public.' || m.nome) is not null
           else exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = m.tabela and c.column_name = m.nome)
         end,
         null::timestamptz
    from marcas m
   where sou_master()
  union all
  select v.versao, true, v.aplicada_em from versoes_banco v where sou_master()
  order by 1;
$$;
grant execute on function status_versoes() to authenticated;


-- ---------- 2. PILOTOS: QUANDO FORAM RECRIADOS ----------
do $$ begin
  if to_regclass('public.plataforma') is null then
    raise exception 'Rode antes o ATUALIZAR-25.sql (e os anteriores que faltarem).';
  end if;
end $$;
alter table plataforma add column if not exists pilotos_recriados_em timestamptz;
create or replace function marcar_pilotos_recriados() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update plataforma set pilotos_recriados_em = now() where id = 1;
  return new;
end $$;
drop trigger if exists trg_pilotos_recriados on academias;
create trigger trg_pilotos_recriados after insert on academias
for each row when (new.slug = 'piloto-completo') execute function marcar_pilotos_recriados();


-- ---------- 3. ALERTA DE ERRO PARA O MASTER ----------
create or replace function alertar_erro_master() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_chave text;
begin
  -- ignora ruídos comuns do navegador
  if coalesce(new.mensagem, '') ilike any (array['ResizeObserver%', 'Script error%', '%Load failed%', '%NetworkError%', '%Failed to fetch%', '%AbortError%']) then
    return new;
  end if;
  -- no máximo um alerta por hora para o mesmo erro na mesma tela
  v_chave := 'erro:' || md5(coalesce(new.pagina, '') || coalesce(new.mensagem, '')) || ':' || to_char(now(), 'YYYYMMDDHH24');
  insert into lembretes_enviados (chave) values (v_chave) on conflict do nothing;
  if not found then return new; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, p.id, 'erro',
         '🐞 Erro no app' || coalesce(' · ' || (select nome from academias where id = new.academia_id), ''),
         left(coalesce(new.pagina, '') || ' — ' || coalesce(new.mensagem, ''), 200), '/master/atividade'
    from masters ms join perfis p on p.user_id = ms.user_id;
  return new;
end $$;
drop trigger if exists trg_alertar_erro on erros_app;
create trigger trg_alertar_erro after insert on erros_app for each row execute function alertar_erro_master();


-- registra esta atualização
insert into versoes_banco (versao) values (26) on conflict do nothing;


-- #####################################################################
-- PARTE 30 — ATUALIZAÇÃO 27
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 27 — FERRAMENTAS DO MASTER
-- • Erros agrupados por tela, com "já corrigi" (se voltar, o alerta chega de novo)
-- • Saúde das academias (quem está sem aula registrada)
-- • Uso do Supabase (banco e fotos) com alerta antes do limite grátis
-- • Avisar os admins de todas as academias da novidade
-- • Modo manutenção ("voltamos em 10 minutos")
-- • Registro de quem mexeu no plano, módulos e preço
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if to_regclass('public.versoes_banco') is null then
    raise exception 'Rode antes o ATUALIZAR-26.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. MODO MANUTENÇÃO E NOVIDADE AVISADA ----------
alter table plataforma add column if not exists manutencao          boolean default false;
alter table plataforma add column if not exists manutencao_texto    text;
alter table plataforma add column if not exists manutencao_ate      timestamptz;
alter table plataforma add column if not exists novidade_avisada    text;
alter table plataforma add column if not exists novidade_avisada_em timestamptz;


-- ---------- 2. ERROS AGRUPADOS ----------
-- "Tela" sem os detalhes que mudam (academia, ids), para juntar o mesmo erro
create or replace function tela_erro(p text) returns text
language sql immutable as $$
  select regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(p, ''), '^/[^/]+/(app|checkin|cadastro)', '/…/\1'),
             '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'gi'),
           '/[0-9]+(/|$)', '/:n\1', 'g');
$$;

create or replace function chave_erro(p_pagina text, p_msg text) returns text
language sql immutable as $$
  select md5(tela_erro(p_pagina) || '|' || left(coalesce(p_msg, ''), 200));
$$;

create table if not exists erros_resolvidos (
  chave         text primary key,
  resolvido_em  timestamptz default now(),
  resolvido_por uuid default auth.uid()
);
alter table erros_resolvidos enable row level security;
drop policy if exists master on erros_resolvidos;
create policy master on erros_resolvidos for all using (sou_master()) with check (sou_master());

create or replace function erros_agrupados(p_dias int default 30)
returns table (chave text, tela text, mensagem text, vezes int, vezes_7d int, pessoas int, academias int,
               primeira timestamptz, ultima timestamptz, resolvido_em timestamptz, voltou boolean,
               depois int, detalhe text, navegador text, pagina text)
language sql stable security definer set search_path = public as $$
  with e as (
    select x.*, chave_erro(x.pagina, x.mensagem) as k
      from erros_app x
     where sou_master() and x.criado_em > now() - make_interval(days => greatest(1, least(p_dias, 365)))
  ), g as (
    select k, min(tela_erro(e.pagina)) as tela, min(left(e.mensagem, 300)) as mensagem, count(*)::int as vezes,
           (count(*) filter (where e.criado_em > now() - interval '7 days'))::int as v7,
           count(distinct e.user_id)::int as pessoas, count(distinct e.academia_id)::int as acads,
           min(e.criado_em) as primeira, max(e.criado_em) as ultima, max(e.id) as ultimo_id
      from e group by k
  )
  select g.k, g.tela, g.mensagem, g.vezes, g.v7, g.pessoas, g.acads, g.primeira, g.ultima, r.resolvido_em,
         (r.resolvido_em is not null and g.ultima > r.resolvido_em),
         (select count(*)::int from e e2 where e2.k = g.k and r.resolvido_em is not null and e2.criado_em > r.resolvido_em),
         x.detalhe, x.navegador, x.pagina
    from g
    left join erros_resolvidos r on r.chave = g.k
    left join erros_app x on x.id = g.ultimo_id
   order by (r.resolvido_em is null or g.ultima > r.resolvido_em) desc, g.v7 desc, g.vezes desc;
$$;
grant execute on function erros_agrupados(int) to authenticated;

-- "Já corrigi" (p_resolvido = false desfaz)
create or replace function resolver_erro(p_chave text, p_resolvido boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not sou_master() then raise exception 'Só o master.'; end if;
  if p_resolvido then
    insert into erros_resolvidos (chave, resolvido_em, resolvido_por) values (p_chave, now(), auth.uid())
    on conflict (chave) do update set resolvido_em = now(), resolvido_por = auth.uid();
  else
    delete from erros_resolvidos where chave = p_chave;
  end if;
end $$;
grant execute on function resolver_erro(text, boolean) to authenticated;

-- Alerta: no máximo 1 por hora para o mesmo erro; se voltar depois do "já corrigi", avisa na hora
create or replace function alertar_erro_master() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_k text; v_res timestamptz; v_voltou boolean := false;
begin
  if coalesce(new.mensagem, '') ilike any (array['ResizeObserver%', 'Script error%', '%Load failed%', '%NetworkError%', '%Failed to fetch%', '%AbortError%']) then
    return new;
  end if;
  v_k := chave_erro(new.pagina, new.mensagem);
  select resolvido_em into v_res from erros_resolvidos where chave = v_k;
  if v_res is not null then
    insert into lembretes_enviados (chave) values ('erro-voltou:' || v_k || ':' || extract(epoch from v_res)::bigint) on conflict do nothing;
    v_voltou := found;
  end if;
  if not v_voltou then
    insert into lembretes_enviados (chave) values ('erro:' || v_k || ':' || to_char(now(), 'YYYYMMDDHH24')) on conflict do nothing;
    if not found then return new; end if;
  end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, p.id, 'erro',
         case when v_voltou then '🔁 Erro voltou' else '🐞 Erro no app' end
           || coalesce(' · ' || (select nome from academias where id = new.academia_id), ''),
         left(tela_erro(new.pagina) || ' — ' || coalesce(new.mensagem, ''), 200), '/master/atividade'
    from masters ms join perfis p on p.user_id = ms.user_id;
  return new;
end $$;
drop trigger if exists trg_alertar_erro on erros_app;
create trigger trg_alertar_erro after insert on erros_app for each row execute function alertar_erro_master();
create index if not exists erros_app_criado on erros_app (criado_em desc);


-- ---------- 3. SAÚDE DAS ACADEMIAS ----------
-- Academias reais: última aula com presença, aulas nos últimos 30 dias e contato do admin
create or replace function saude_academias()
returns table (academia_id uuid, nome text, slug text, alunos_ativos int, ultima_aula date, dias_sem_aula int,
               aulas_30d int, ultimo_acesso_equipe timestamptz, admin_nome text, admin_telefone text)
language sql stable security definer set search_path = public as $$
  select a.id, a.nome, a.slug,
         (select count(*)::int from membros m where m.academia_id = a.id and m.papel = 'aluno' and m.ativo),
         ua.ultima, (current_date - ua.ultima)::int,
         (select count(*)::int from aulas au join turmas t on t.id = au.turma_id
           where t.academia_id = a.id and au.data > current_date - 30 and au.data <= current_date
             and exists (select 1 from presencas p where p.aula_id = au.id)),
         (select max(p.ultimo_acesso) from membros m join perfis p on p.id = m.perfil_id
           where m.academia_id = a.id and m.papel in ('admin', 'professor') and m.ativo),
         adm.nome, adm.telefone
    from academias a
    left join lateral (
      select max(au.data) as ultima from aulas au join turmas t on t.id = au.turma_id
       where t.academia_id = a.id and au.data <= current_date
         and exists (select 1 from presencas p where p.aula_id = au.id)
    ) ua on true
    left join lateral (
      select p.nome, p.telefone from membros m join perfis p on p.id = m.perfil_id
       where m.academia_id = a.id and m.papel = 'admin' and m.ativo order by m.entrou_em limit 1
    ) adm on true
   where sou_master() and a.ativa and not coalesce(a.demonstracao, false)
   order by ua.ultima nulls first, a.nome;
$$;
grant execute on function saude_academias() to authenticated;


-- ---------- 4. USO DO SUPABASE ----------
-- Plano grátis: 500 MB de banco e 1 GB de arquivos
create or replace function uso_supabase()
returns table (banco_mb numeric, arquivos_mb numeric, arquivos int, limite_banco_mb int, limite_arquivos_mb int, maiores jsonb)
language sql stable security definer set search_path = public, storage as $$
  select round(pg_database_size(current_database()) / 1048576.0, 1),
         (select round(coalesce(sum((o.metadata->>'size')::bigint), 0) / 1048576.0, 1) from storage.objects o),
         (select count(*)::int from storage.objects),
         500, 1024,
         (select jsonb_agg(x) from (
            select c.relname as tabela, round(pg_total_relation_size(c.oid) / 1048576.0, 1) as mb
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r'
             order by pg_total_relation_size(c.oid) desc limit 6) x)
   where sou_master();
$$;
grant execute on function uso_supabase() to authenticated;

-- Avisa o master (no máximo 1 vez por semana) quando passar de 80% do grátis
create or replace function alertar_uso_supabase() returns void
language plpgsql security definer set search_path = public, storage as $$
declare v_banco numeric; v_arq numeric;
begin
  v_banco := pg_database_size(current_database()) / 1048576.0;
  select coalesce(sum((metadata->>'size')::bigint), 0) / 1048576.0 into v_arq from storage.objects;
  if v_banco < 400 and v_arq < 820 then return; end if;
  insert into lembretes_enviados (chave) values ('uso-supabase:' || to_char(now(), 'IYYY-IW')) on conflict do nothing;
  if not found then return; end if;
  insert into notificacoes (perfil_id, tipo, titulo, texto, link)
  select p.id, 'sistema', '💾 Supabase chegando no limite',
         'Banco: ' || round(v_banco) || ' de 500 MB · Fotos: ' || round(v_arq) || ' de 1.024 MB. Diminua o prazo das fotos do feed ou mude de plano.',
         '/master'
    from masters ms join perfis p on p.user_id = ms.user_id;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('uso-supabase', '0 12 * * *', 'select alertar_uso_supabase()');
  end if;
exception when others then
  raise notice 'Alerta de uso não agendado: %', sqlerrm;
end $$;


-- ---------- 5. AVISAR AS ACADEMIAS DA NOVIDADE ----------
create or replace function avisar_novidade(p_titulo text, p_texto text, p_versao text) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not sou_master() then raise exception 'Só o master.'; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select distinct on (m.perfil_id) m.academia_id, m.perfil_id, 'novidade', left(p_titulo, 120), left(p_texto, 300), '/novidades'
    from membros m join academias a on a.id = m.academia_id
   where m.papel = 'admin' and m.ativo and a.ativa and not coalesce(a.demonstracao, false)
   order by m.perfil_id, a.nome;
  get diagnostics v = row_count;
  update plataforma set novidade_avisada = p_versao, novidade_avisada_em = now() where id = 1;
  return v;
end $$;
grant execute on function avisar_novidade(text, text, text) to authenticated;


-- ---------- 6. REGISTRO DE QUEM MEXEU NAS CONFIGURAÇÕES ----------
-- (academias já eram registradas; agora também o preço e a página principal)
do $$
declare t text;
begin
  foreach t in array array['plataforma_contratos', 'plataforma'] loop
    execute format('drop trigger if exists trg_historico on %I', t);
    execute format('create trigger trg_historico after insert or update or delete on %I for each row execute function registrar_historico()', t);
  end loop;
end $$;

create or replace function historico_config(p_limite int default 200)
returns table (quando timestamptz, academia text, quem text, acao text, tabela text, detalhes jsonb)
language sql stable security definer set search_path = public as $$
  select h.quando, a.nome, coalesce(p.nome, u.email, 'sistema'), h.acao, h.tabela, h.detalhes
    from historico h
    left join academias a on a.id = h.academia_id
    left join perfis p on p.user_id = h.user_id
    left join auth.users u on u.id = h.user_id
   where sou_master()
     and (
       h.tabela = 'plataforma_contratos'
       or (h.tabela = 'plataforma' and (h.detalhes - 'pilotos_recriados_em' - 'atualizado_em' - 'novidade_avisada' - 'novidade_avisada_em') <> '{}'::jsonb)
       or (h.tabela = 'academias' and (h.acao <> 'editou' or h.detalhes ?| array['plano', 'modulos', 'ativa', 'no_diretorio', 'dominio', 'slug',
            'demonstracao', 'feed_retencao_dias', 'professor_ve_mensalidades', 'professor_mexe_mensalidades', 'tipo']))
     )
   order by h.quando desc
   limit least(p_limite, 1000);
$$;
grant execute on function historico_config(int) to authenticated;


-- registra esta atualização
insert into versoes_banco (versao) values (27) on conflict do nothing;


-- #####################################################################
-- PARTE 30B — ATUALIZAÇÃO 28
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 28 — DOIS PLANOS E CHAVINHAS
-- • Planos: Básico e Completo (o Intermediário vira Completo)
-- • Chavinhas: o master liga/desliga cada recurso por academia (academias.recursos)
-- • Chamada por foto (facial) sai dos planos: só liga pela chavinha
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- Depois, rode de novo o supabase/piloto-academias.sql (ficam 2 pilotos).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 27) then
    raise exception 'Rode antes o ATUALIZAR-27.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. CHAVINHAS ----------
-- { "chamada_qr": true, "mensalidades": false, ... } — só o que foge do plano
alter table academias add column if not exists recursos jsonb not null default '{}'::jsonb;


-- ---------- 2. NÍVEIS: Básico = 1, Completo = 2 ----------
create or replace function nivel_plano(p text) returns int
language sql immutable as $$
  select case p when 'intermediario' then 2 when 'profissional' then 2
                when 'completo' then 2 when 'fundador' then 2 when 'exclusivo' then 9
                else 1 end;
$$;

-- O recurso vale para a academia? (chavinha do master manda; sem chavinha, vale o plano)
create or replace function tem_recurso(p_plano text, p_recursos jsonb, p_recurso text) returns boolean
language sql immutable as $$
  select coalesce(
    case when jsonb_typeof(p_recursos -> p_recurso) = 'boolean' then (p_recursos ->> p_recurso)::boolean end,
    nivel_plano(p_plano) >= case p_recurso
      when 'chamada_facial' then 99                         -- só pela chavinha
      when 'mensalidades' then 2 when 'chamada_qr' then 2 when 'peso' then 2
      else 1 end);
$$;


-- ---------- 3. O QUE NÃO ESTÁ LIBERADO FICA DESLIGADO "POR DENTRO" ----------
create or replace function ajustar_ao_plano() returns trigger
language plpgsql as $$
begin
  -- quem não é master não troca plano nem chavinhas (vale já aqui, antes das regras abaixo)
  if tg_op = 'UPDATE' and auth.uid() is not null and not sou_master() then
    new.plano := old.plano;
    new.recursos := old.recursos;
  end if;
  new.recursos := coalesce(new.recursos, '{}'::jsonb);
  if not tem_recurso(new.plano, new.recursos, 'peso') then
    new.lembrete_peso_semanal := false;
  end if;
  if not tem_recurso(new.plano, new.recursos, 'mensalidades') then
    new.gerar_mensalidades_auto := false;
    new.alerta_mensalidades_atrasadas := 9999;   -- sem aviso de débito no check-in
  elsif new.alerta_mensalidades_atrasadas = 9999 then
    new.alerta_mensalidades_atrasadas := 2;      -- voltou a ter mensalidades
  end if;
  if not tem_recurso(new.plano, new.recursos, 'chamada_qr') then
    new.modos_chamada := array_remove(coalesce(new.modos_chamada, array['manual']), 'qr_fixo');
  end if;
  if not tem_recurso(new.plano, new.recursos, 'chamada_facial') then
    new.modos_chamada := array_remove(coalesce(new.modos_chamada, array['manual']), 'facial');
  end if;
  return new;
end $$;
drop trigger if exists trg_ajustar_ao_plano on academias;
create trigger trg_ajustar_ao_plano before insert or update on academias
for each row execute function ajustar_ao_plano();


-- ---------- 4. SÓ O MASTER MUDA PLANO, CHAVINHAS E TÉCNICAS ----------
create or replace function proteger_plano() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if sou_master() or auth.uid() is null then return new; end if;
  new.plano := old.plano;
  new.recursos := old.recursos;
  if coalesce((old.modulos->>'tecnicas')::boolean, false) is distinct from coalesce((new.modulos->>'tecnicas')::boolean, false) then
    new.modulos := jsonb_set(coalesce(new.modulos, '{}'::jsonb), '{tecnicas}', to_jsonb(coalesce((old.modulos->>'tecnicas')::boolean, false)));
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_plano on academias;
create trigger trg_proteger_plano before update on academias
for each row execute function proteger_plano();


-- ---------- 5. PLANOS ANTIGOS → NOVOS ----------
update academias set plano = 'completo' where plano in ('intermediario', 'profissional');
update academias set plano = 'base'     where plano = 'essencial';
update academias set plano = plano;   -- reaplica as regras do item 3 em todas


-- ---------- 6. HISTÓRICO: registra também quem mexeu nas chavinhas ----------
create or replace function historico_config(p_limite int default 200)
returns table (quando timestamptz, academia text, quem text, acao text, tabela text, detalhes jsonb)
language sql stable security definer set search_path = public as $$
  select h.quando, a.nome, coalesce(p.nome, u.email, 'sistema'), h.acao, h.tabela, h.detalhes
    from historico h
    left join academias a on a.id = h.academia_id
    left join perfis p on p.user_id = h.user_id
    left join auth.users u on u.id = h.user_id
   where sou_master()
     and (
       h.tabela = 'plataforma_contratos'
       or (h.tabela = 'plataforma' and (h.detalhes - 'pilotos_recriados_em' - 'atualizado_em' - 'novidade_avisada' - 'novidade_avisada_em') <> '{}'::jsonb)
       or (h.tabela = 'academias' and (h.acao <> 'editou' or h.detalhes ?| array['plano', 'modulos', 'recursos', 'ativa', 'no_diretorio', 'dominio', 'slug',
            'demonstracao', 'feed_retencao_dias', 'professor_ve_mensalidades', 'professor_mexe_mensalidades', 'tipo']))
     )
   order by h.quando desc
   limit least(p_limite, 1000);
$$;
grant execute on function historico_config(int) to authenticated;


insert into versoes_banco (versao) values (28) on conflict do nothing;


-- #####################################################################
-- PARTE 30C — ATUALIZAÇÃO 29
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 29 — CATEGORIAS DO JUDÔ 2026, JUDOGI E FAIXA
-- • Tabela oficial de pesos do judô 2026 (Sub-9 ao Veterano 3, masc. e fem.)
--   carregada sozinha em toda modalidade "Judô" (as que já tinham uma
--   tabela própria não são tocadas; os pilotos ganham a nova)
-- • Tamanho do judogi e da faixa de cada aluno, com data e "ficou bom?"
-- • Tabela de tamanhos para pedidos (projeto social)
-- Rode no SQL Editor. NÃO apaga dados de alunos (pode rodar de novo).
-- Depois, rode de novo o supabase/piloto-academias.sql se quiser os exemplos.
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 28) then
    raise exception 'Rode antes o ATUALIZAR-28.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. TABELA DE PESOS DO JUDÔ 2026 ----------
-- Idade de campeonato = ano atual − ano de nascimento (ex.: 2026 − 2015 = 11 → Sub-13).
-- Em cada lista: 0 = categoria não existe nessa classe; vazio (null) = "acima de".
create or replace function _carregar_judo_2026(p_mod uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_acad uuid; c record; v_cl uuid; i int; lim numeric; ant numeric; ord int;
  nomes text[] := array['Super-ligeiro','Ligeiro','Meio-leve','Leve','Meio-médio','Médio','Meio-pesado','Pesado','Extra'];
  lista numeric[]; sx text;
begin
  select academia_id into v_acad from modalidades where id = p_mod;
  if v_acad is null then return; end if;
  delete from classes_idade where modalidade_id = p_mod;
  for c in select * from (values
    ('Sub-9',       7,  8,    1, array[24,26,28,31,34,38,42,46,null]::numeric[], array[24,26,28,31,34,38,42,46,null]::numeric[]),
    ('Sub-11',      9,  10,   2, array[28,30,33,36,40,45,50,55,null]::numeric[], array[28,30,33,36,40,45,50,55,null]::numeric[]),
    ('Sub-13',      11, 12,   3, array[32,36,40,44,48,52,57,63,null]::numeric[], array[35,40,45,50,55,60,66,73,null]::numeric[]),
    ('Sub-15',      13, 14,   4, array[36,40,44,48,52,57,63,70,null]::numeric[], array[40,45,50,55,60,66,73,81,null]::numeric[]),
    ('Sub-18',      15, 17,   5, array[40,44,48,52,57,63,70,null,0]::numeric[],  array[50,55,60,66,73,81,90,null,0]::numeric[]),
    ('Sub-21',      18, 20,   6, array[0,48,52,57,63,70,78,null,0]::numeric[],   array[0,60,66,73,81,90,100,null,0]::numeric[]),
    ('Sênior',      21, 30,   7, array[0,48,52,57,63,70,78,null,0]::numeric[],   array[0,60,66,73,81,90,100,null,0]::numeric[]),
    ('Veterano 1',  31, 37,   8, array[0,48,52,57,63,70,78,null,0]::numeric[],   array[0,60,66,73,81,90,100,null,0]::numeric[]),
    ('Veterano 2',  38, 46,   9, array[0,48,52,57,63,70,78,null,0]::numeric[],   array[0,60,66,73,81,90,100,null,0]::numeric[]),
    ('Veterano 3',  47, null, 10, array[0,48,52,57,63,70,78,null,0]::numeric[],  array[0,60,66,73,81,90,100,null,0]::numeric[])
  ) t(nome, imin, imax, ordem, fem, masc) loop
    insert into classes_idade (academia_id, modalidade_id, nome, idade_min, idade_max, ordem)
    values (v_acad, p_mod, c.nome, c.imin, c.imax, c.ordem) returning id into v_cl;
    foreach sx in array array['F','M'] loop
      lista := case sx when 'F' then c.fem else c.masc end;
      ant := null; ord := 0;
      for i in 1..9 loop
        lim := lista[i];
        if lim is not null and lim = 0 then continue; end if;
        ord := ord + 1;
        insert into categorias_peso (classe_id, sexo, nome, limite_kg, ordem)
        values (v_cl, sx,
                nomes[i] || case when lim is null then ' +' || ant::int || ' kg' else ' -' || lim::int || ' kg' end,
                lim, ord);
        if lim is null then exit; end if;
        ant := lim;
      end loop;
    end loop;
  end loop;
end $$;
revoke all on function _carregar_judo_2026(uuid) from public, anon, authenticated;

-- Botão "usar a tabela oficial" (só o admin da academia)
create or replace function usar_tabela_judo_2026(p_modalidade uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (sou_master() or sou_admin((select academia_id from modalidades where id = p_modalidade))) then
    raise exception 'Só o administrador da academia pode trocar a tabela de pesos.';
  end if;
  perform _carregar_judo_2026(p_modalidade);
end $$;
grant execute on function usar_tabela_judo_2026(uuid) to authenticated;

-- Modalidade nova chamada "Judô": já nasce com a tabela
create or replace function judo_tabela_nova() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.nome ~* '^\s*jud' and not exists (select 1 from classes_idade where modalidade_id = new.id) then
    perform _carregar_judo_2026(new.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_judo_tabela on modalidades;
create trigger trg_judo_tabela after insert on modalidades
for each row execute function judo_tabela_nova();

-- Judô que ainda não tinha tabela (e os pilotos) ganham a de 2026
select _carregar_judo_2026(mo.id)
  from modalidades mo join academias a on a.id = mo.academia_id
 where mo.nome ~* '^\s*jud'
   and (a.slug like 'piloto-%' or not exists (select 1 from classes_idade c where c.modalidade_id = mo.id));


-- ---------- 2. JUDOGI E FAIXA ----------
-- Cada linha é uma conferência: o tamanho que está usando, quando, e se ficou bom.
create table if not exists uniformes (
  id             uuid primary key default gen_random_uuid(),
  membro_id      uuid not null references membros(id) on delete cascade,
  tipo           text not null check (tipo in ('judogi','faixa')),
  tamanho        text not null,
  avaliacao      text check (avaliacao in ('bom','grande','largo','curto','apertado','comprido')),
  data           date not null default current_date,
  observacao     text,
  registrado_por uuid references perfis(id) on delete set null,
  criado_em      timestamptz not null default now()
);
create index if not exists uniformes_membro on uniformes (membro_id, tipo, data desc, criado_em desc);
alter table uniformes enable row level security;
drop policy if exists ver on uniformes;
create policy ver on uniformes for select
  using (membro_id in (select meus_membros()) or sou_equipe(acad_membro(membro_id)));
drop policy if exists gerir on uniformes;
create policy gerir on uniformes for all
  using (sou_equipe(acad_membro(membro_id))) with check (sou_equipe(acad_membro(membro_id)));
-- o aluno/responsável também pode avisar "ficou curto"
drop policy if exists avisar on uniformes;
create policy avisar on uniformes for insert
  with check (membro_id in (select meus_membros()));


-- ---------- 3. TAMANHOS DE CADA ALUNO (último registro de cada coisa) ----------
create or replace view tamanhos_alunos with (security_invoker = true) as
select
  m.id as membro_id, m.academia_id,
  ul.peso_kg, ul.data as pesado_em,
  alt.altura_cm,
  jg.tamanho as judogi, jg.data as judogi_em, jg.avaliacao as judogi_avaliacao,
  fx.tamanho as faixa_tamanho, fx.data as faixa_em, fx.avaliacao as faixa_avaliacao
from membros m
left join lateral (select md.peso_kg, md.data from medidas md
                    where md.perfil_id = m.perfil_id and md.peso_kg is not null
                    order by md.data desc limit 1) ul on true
left join lateral (select md.altura_cm from medidas md
                    where md.perfil_id = m.perfil_id and md.altura_cm is not null
                    order by md.data desc limit 1) alt on true
left join lateral (select u.tamanho, u.data, u.avaliacao from uniformes u
                    where u.membro_id = m.id and u.tipo = 'judogi'
                    order by u.data desc, u.criado_em desc limit 1) jg on true
left join lateral (select u.tamanho, u.data, u.avaliacao from uniformes u
                    where u.membro_id = m.id and u.tipo = 'faixa'
                    order by u.data desc, u.criado_em desc limit 1) fx on true
where m.papel = 'aluno' and m.ativo;
grant select on tamanhos_alunos to authenticated;


insert into versoes_banco (versao) values (29) on conflict do nothing;


-- #####################################################################
-- PARTE 30D — ATUALIZAÇÃO 30
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 30
-- • Cadastro: CPF do aluno e do responsável passam a ser opcionais
-- • Fila de graduação: quanto falta para a próxima faixa (view progresso_graduacao)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 29) then
    raise exception 'Rode antes o ATUALIZAR-29.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. CADASTRO: CPF OPCIONAL (só o nome é obrigatório) ----------
create or replace function status_cadastro(p_membro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m record; p record; r record; v_menor boolean; v_falta text[] := '{}'; v_saude record;
  v_termos text[] := array['matricula','riscos','saude','treinos','lgpd'];
  t text; v_par text;
begin
  select * into m from membros where id = p_membro;
  if m.id is null or not vejo_aluno(p_membro) then return null; end if;
  select * into p from perfis where id = m.perfil_id;
  v_menor := p.nascimento is not null and p.nascimento > (current_date - interval '18 years');

  if p.nascimento is null then v_falta := v_falta || 'Data de nascimento'::text; end if;
  if coalesce(p.endereco, '') = '' and coalesce(p.endereco_detalhe->>'rua', '') = '' then v_falta := v_falta || 'Endereço'::text; end if;
  if not v_menor and coalesce(p.telefone, '') = '' and coalesce(p.email, '') = '' then v_falta := v_falta || 'WhatsApp ou e-mail'::text; end if;

  if v_menor then
    v_termos := v_termos || array['retirada'];
    select rp.cpf, rp.telefone, x.parentesco into r
      from responsaveis x join perfis rp on rp.id = x.responsavel_id
     where x.dependente_id = p.id order by x.principal desc nulls last limit 1;
    if not found then v_falta := v_falta || 'Responsável legal'::text;
    else
      v_par := lower(coalesce(r.parentesco, ''));
      if coalesce(r.telefone, '') = '' then v_falta := v_falta || 'WhatsApp do responsável'::text; end if;
      if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_responsavel') then v_falta := v_falta || 'Documento do responsável'::text; end if;
      if v_par not in ('mãe','mae','pai') and not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'guarda')
        then v_falta := v_falta || 'Documento de guarda ou tutela'::text; end if;
    end if;
    if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_aluno') then v_falta := v_falta || 'Certidão ou documento do aluno'::text; end if;
  end if;

  select * into v_saude from fichas_saude where perfil_id = p.id;
  if not found then v_falta := v_falta || 'Ficha de saúde'::text;
  elsif v_saude.validade < current_date then v_falta := v_falta || 'Ficha de saúde vencida (renovar)'::text; end if;
  if coalesce(p.contato_emergencia_tel, '') = '' then v_falta := v_falta || 'Telefone de emergência'::text; end if;

  -- documentos com validade (atestado, carteirinha da federação…): vale o mais recente de cada tipo
  for t in select d.tipo from documentos d where d.perfil_id = p.id and d.tipo <> 'ficha_pdf'
             group by d.tipo having max(coalesce(d.validade, 'infinity'::date)) < current_date loop
    v_falta := v_falta || ('Documento vencido: ' || case t when 'atestado' then 'atestado médico' when 'doc_responsavel' then 'documento do responsável'
      when 'doc_aluno' then 'documento do aluno' when 'guarda' then 'termo de guarda' else t end);
  end loop;

  foreach t in array v_termos loop
    if not exists (select 1 from assinaturas_termos a where a.perfil_id = p.id and a.termo = t and a.aceito
                     and (not v_menor or a.assinante_papel = 'responsavel')) then
      v_falta := v_falta || ('Termo: ' || case t when 'matricula' then 'matrícula e serviços' when 'riscos' then 'ciência dos riscos'
        when 'saude' then 'declaração de saúde' when 'treinos' then 'participação nos treinos' when 'lgpd' then 'privacidade (LGPD)'
        when 'retirada' then 'retirada do menor' else t end);
    end if;
  end loop;

  return jsonb_build_object('menor', v_menor, 'pendencias', to_jsonb(v_falta), 'completo', coalesce(array_length(v_falta, 1), 0) = 0,
                            'status', m.cadastro_status, 'concluido_em', m.cadastro_concluido_em,
                            'saude_validade', v_saude.validade);
end $$;


-- ---------- 2. FILA DE GRADUAÇÃO: quanto falta para a próxima faixa ----------
-- Todos os alunos com regra de graduação (não só quem já está pronto)
create or replace view progresso_graduacao with (security_invoker = true) as
with ultima as (
  select distinct on (g.membro_id, g.modalidade_id)
         g.membro_id, g.modalidade_id, g.faixa, g.grau, g.data
    from graduacoes g
   order by g.membro_id, g.modalidade_id, g.data desc
), conta as (
  select u.*, (select count(*) from presencas p join aulas a on a.id = p.aula_id
                 join turmas t on t.id = a.turma_id
                where p.membro_id = u.membro_id and t.modalidade_id = u.modalidade_id
                  and a.data >= u.data)::int as aulas_na_faixa
    from ultima u
)
select m.academia_id, c.membro_id, c.modalidade_id, mo.nome as modalidade,
       pf.nome, pf.apelido, pf.foto_url, c.faixa, c.grau, c.data as desde,
       mo.graduacoes[array_position(mo.graduacoes, c.faixa) + 1] as proxima_faixa,
       r.min_aulas, r.min_meses, r.idade_minima,
       c.aulas_na_faixa,
       (extract(year from age(current_date, c.data)) * 12 + extract(month from age(current_date, c.data)))::int as meses_na_faixa,
       greatest(r.min_aulas - c.aulas_na_faixa, 0) as faltam_aulas,
       greatest(r.min_meses - (extract(year from age(current_date, c.data)) * 12 + extract(month from age(current_date, c.data)))::int, 0) as faltam_meses
  from conta c
  join membros m      on m.id = c.membro_id and m.ativo
  join perfis pf      on pf.id = m.perfil_id
  join modalidades mo on mo.id = c.modalidade_id
  join regras_graduacao r on r.modalidade_id = c.modalidade_id and r.faixa = c.faixa
 where mo.graduacoes[array_position(mo.graduacoes, c.faixa) + 1] is not null;
grant select on progresso_graduacao to authenticated;


insert into versoes_banco (versao) values (30) on conflict do nothing;


-- #####################################################################
-- PARTE 30E — ATUALIZAÇÃO 31
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 31
-- • Turma de projeto social (sem mensalidade) ou turma normal
-- • Mensalidade por professor: cada professor cuida das mensalidades das turmas
--   dele, com o Pix dele, e repassa uma porcentagem para a academia
-- • Repasses: o professor registra o que passou para a academia (com comprovante)
-- • O aluno avisa que pagou (data, forma, comprovante) e a equipe só confirma
-- • Planos Fundador e Exclusivo viram Completo (os recursos extras ficam nas chavinhas)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- Precisa do Postgres 15 ou mais novo (o Supabase já vem com ele).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 30) then
    raise exception 'Rode antes o ATUALIZAR-30.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. TURMA NORMAL OU PROJETO SOCIAL ----------
alter table turmas add column if not exists tipo text not null default 'normal';
alter table turmas drop constraint if exists turmas_tipo_check;
alter table turmas add constraint turmas_tipo_check check (tipo in ('normal','social'));


-- ---------- 2. MENSALIDADE POR PROFESSOR ----------
-- Na academia: cada professor recebe dos alunos das turmas dele e repassa X% para a academia
alter table academias add column if not exists mensalidade_por_professor boolean not null default false;
alter table academias add column if not exists repasse_pct numeric(5,2) not null default 0;

-- Pix de cada professor (para o aluno pagar direto para ele)
alter table membros add column if not exists pix_chave text;
alter table membros add column if not exists pix_nome  text;

-- Plano do professor (vazio = plano da academia)
alter table planos add column if not exists professor_id uuid references membros(id) on delete cascade;

-- Quem recebe (vazio = a academia)
alter table assinaturas add column if not exists recebedor_id uuid references membros(id) on delete set null;
alter table cobrancas   add column if not exists recebedor_id uuid references membros(id) on delete set null;
alter table cobrancas   add column if not exists descricao    text;          -- "Judô 2x por semana"
-- O aluno avisou que pagou (a equipe confere e confirma)
alter table cobrancas   add column if not exists informado_em    date;
alter table cobrancas   add column if not exists informado_forma text;
alter table cobrancas   add column if not exists informado_obs   text;

-- Um aluno pode ter, no mesmo mês, a mensalidade da academia e a de um professor
do $$ declare r record; begin
  for r in select conname from pg_constraint
            where conrelid = 'cobrancas'::regclass and contype = 'u' loop
    execute format('alter table cobrancas drop constraint %I', r.conname);
  end loop;
end $$;
alter table cobrancas add constraint cobrancas_mes_unico unique nulls not distinct (membro_id, competencia, recebedor_id);
create index if not exists ix_cobrancas_recebedor on cobrancas (recebedor_id, competencia) where recebedor_id is not null;

-- Nome de quem recebe (aluno vê no recibo) e Pix de quem recebe (aluno usa para pagar)
create or replace function nome_membro(p_membro uuid) returns text
language sql stable security definer set search_path = public as $$
  select pf.nome from membros m join perfis pf on pf.id = m.perfil_id where m.id = p_membro;
$$;

create or replace function pix_recebedor(p_membro uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('chave', m.pix_chave, 'nome', coalesce(nullif(m.pix_nome, ''), pf.nome))
    from membros m join perfis pf on pf.id = m.perfil_id
   where m.id = p_membro and m.pix_chave is not null and participo(m.academia_id);
$$;

-- O professor salva o próprio Pix
create or replace function salvar_meu_pix(p_academia uuid, p_chave text, p_nome text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update membros set pix_chave = nullif(trim(p_chave), ''), pix_nome = nullif(trim(p_nome), '')
   where academia_id = p_academia and papel in ('admin','professor') and ativo
     and perfil_id in (select meus_perfis());
  return found;
end $$;
grant execute on function nome_membro(uuid), pix_recebedor(uuid), salvar_meu_pix(uuid, text, text) to authenticated;

-- As visões de cobrança passam a trazer as colunas novas (no fim, para não quebrar nada)
create or replace view cobrancas_situacao with (security_invoker = true) as
select c.id, c.academia_id, c.membro_id, c.competencia, c.vencimento, c.valor, c.status,
       c.pago_em, c.valor_pago, c.forma, c.recibo_numero, c.comprovante_url, c.registrado_por,
       case when c.status = 'aberta' and c.vencimento < current_date then
         case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
              else current_date - c.vencimento end
       else 0 end                                                     as dias_atraso,
       (c.status = 'aberta' and c.vencimento < current_date)            as atrasada,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.multa_pct / 100, 2) else 0 end      as multa,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.juros_mes_pct / 100 / 30 *
                       case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
                            else current_date - c.vencimento end, 2)
            else 0 end                                                  as juros,
       c.recebedor_id, c.descricao, c.informado_em, c.informado_forma, c.informado_obs,
       nome_membro(c.recebedor_id)                                      as recebedor_nome
  from cobrancas c join academias ac on ac.id = c.academia_id;

create or replace view cobrancas_atualizadas with (security_invoker = true) as
select cs.id, cs.academia_id, cs.membro_id, cs.competencia, cs.vencimento, cs.valor, cs.status,
       cs.pago_em, cs.valor_pago, cs.forma, cs.recibo_numero, cs.comprovante_url, cs.registrado_por,
       cs.dias_atraso, cs.atrasada, cs.multa, cs.juros,
       cs.valor + cs.multa + cs.juros as total_atualizado,
       cs.recebedor_id, cs.descricao, cs.informado_em, cs.informado_forma, cs.informado_obs, cs.recebedor_nome
  from cobrancas_situacao cs;

-- Permissões: o professor vê e cuida do que ele recebe
drop policy if exists ver on cobrancas;
create policy ver on cobrancas for select
  using (membro_id in (select meus_membros()) or sou_admin(academia_id)
         or recebedor_id in (select meus_membros())
         or ((select professor_ve_mensalidades from academias where id = academia_id) and sou_professor_do_membro(membro_id)));
drop policy if exists gerir on cobrancas;
create policy gerir on cobrancas for all
  using (sou_admin(academia_id)
         or (recebedor_id in (select meus_membros()) and sou_equipe(academia_id))
         or ((select professor_ve_mensalidades and professor_mexe_mensalidades from academias where id = academia_id)
             and sou_professor_do_membro(membro_id)))
  with check (sou_admin(academia_id)
         or (recebedor_id in (select meus_membros()) and sou_equipe(academia_id))
         or ((select professor_ve_mensalidades and professor_mexe_mensalidades from academias where id = academia_id)
             and sou_professor_do_membro(membro_id)));

drop policy if exists ver on assinaturas;
drop policy if exists gerir on assinaturas;
create policy ver on assinaturas for select
  using (membro_id in (select meus_membros()) or sou_admin(acad_membro(membro_id)) or recebedor_id in (select meus_membros()));
create policy gerir on assinaturas for all
  using (sou_admin(acad_membro(membro_id)) or (recebedor_id in (select meus_membros()) and sou_professor_do_membro(membro_id)))
  with check (sou_admin(acad_membro(membro_id)) or (recebedor_id in (select meus_membros()) and sou_professor_do_membro(membro_id)));

drop policy if exists gerir on planos;
create policy gerir on planos for all
  using (sou_admin(academia_id) or (professor_id in (select meus_membros()) and sou_equipe(academia_id)))
  with check (sou_admin(academia_id) or (professor_id in (select meus_membros()) and sou_equipe(academia_id)));


-- ---------- 3. REPASSES DO PROFESSOR PARA A ACADEMIA ----------
create table if not exists repasses (
  id              uuid primary key default gen_random_uuid(),
  academia_id     uuid not null references academias(id) on delete cascade,
  professor_id    uuid not null references membros(id) on delete cascade,
  competencia     date not null,                 -- mês (dia 1)
  recebido        numeric(10,2) not null,        -- o que o professor recebeu no mês
  valor           numeric(10,2) not null,        -- o que ele passou para a academia
  pago_em         date default current_date,
  forma           text,
  comprovante_url text,
  confirmado_em   timestamptz,                   -- a academia conferiu
  criado_em       timestamptz default now(),
  unique (professor_id, competencia)
);
alter table repasses enable row level security;
drop policy if exists ver on repasses; drop policy if exists gerir on repasses;
create policy ver on repasses for select
  using (sou_admin(academia_id) or professor_id in (select meus_membros()));
create policy gerir on repasses for all
  using (sou_admin(academia_id) or (professor_id in (select meus_membros()) and confirmado_em is null))
  with check (sou_admin(academia_id) or (professor_id in (select meus_membros()) and confirmado_em is null));
grant select, insert, update, delete on repasses to authenticated;

-- Professor registrou o repasse → avisa os admins
create or replace function avisar_repasse() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.valor = new.valor and coalesce(old.comprovante_url, '') = coalesce(new.comprovante_url, '') then return new; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, m.perfil_id, 'vencimento', '💸 Repasse registrado',
         coalesce(nome_membro(new.professor_id), 'Um professor') || ' registrou o repasse de ' || to_char(new.competencia, 'MM/YYYY')
           || ': R$ ' || replace(to_char(new.valor, 'FM999990.00'), '.', ',') || '.', '/mensalidades'
    from membros m
   where m.academia_id = new.academia_id and m.ativo and m.papel = 'admin' and m.id <> new.professor_id;
  return new;
end $$;
drop trigger if exists trg_avisar_repasse on repasses;
create trigger trg_avisar_repasse after insert or update on repasses for each row execute function avisar_repasse();


-- ---------- 4. O ALUNO AVISA QUE PAGOU ----------
-- Data, forma e (se tiver) o comprovante. Avisa os admins e o professor que recebe.
create or replace function informar_pagamento(p_cobranca uuid, p_data date, p_forma text,
                                              p_url text default null, p_obs text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_c cobrancas%rowtype; v_nome text;
begin
  select * into v_c from cobrancas where id = p_cobranca;
  if not found or v_c.membro_id not in (select meus_membros()) or v_c.status = 'paga' then
    return false;
  end if;
  update cobrancas set informado_em = coalesce(p_data, current_date),
                       informado_forma = case when p_forma in ('pix','cartao','dinheiro','outro') then p_forma else 'pix' end,
                       informado_obs = nullif(trim(coalesce(p_obs, '')), ''),
                       comprovante_url = coalesce(p_url, comprovante_url)
   where id = p_cobranca;
  select coalesce(pf.apelido, pf.nome) into v_nome
    from membros m join perfis pf on pf.id = m.perfil_id where m.id = v_c.membro_id;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_c.academia_id, m.perfil_id, 'vencimento',
         case when p_url is not null then '🧾 Comprovante enviado' else '💬 Aluno avisou que pagou' end,
         v_nome || ' pagou a mensalidade de ' || to_char(v_c.competencia, 'MM/YYYY')
           || coalesce(' (' || v_c.descricao || ')', '') || ' em ' || to_char(coalesce(p_data, current_date), 'DD/MM')
           || '. Confira e confirme.', '/mensalidades'
    from membros m
   where m.academia_id = v_c.academia_id and m.ativo
     and (m.id = v_c.recebedor_id or (v_c.recebedor_id is null and m.papel = 'admin'));
  return true;
end $$;
grant execute on function informar_pagamento(uuid, date, text, text, text) to authenticated;

-- O jeito antigo (só o comprovante) continua funcionando
create or replace function enviar_comprovante(p_cobranca uuid, p_url text)
returns boolean
language sql security definer set search_path = public as $$
  select informar_pagamento(p_cobranca, current_date, 'pix', p_url, null);
$$;


-- ---------- 5. PLANOS: SÓ BÁSICO, COMPLETO E PROJETO SOCIAL ----------
-- Fundador e Exclusivo tinham os mesmos recursos do Completo. O que é "a mais"
-- (técnicas do Dojô, chamada facial, novidades em teste) fica nas chavinhas do master.
update academias set plano = 'completo' where plano in ('fundador','exclusivo');


-- ---------- 6. MENSALIDADES DO MÊS SOZINHAS (agora com quem recebe) ----------
-- (mesma rotina de sempre; só mudou a parte 4c, que agora grava quem recebe)
create or replace function gerar_lembretes() returns int
language plpgsql security definer set search_path = public as $$
declare
  r       record;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_total int := 0;
  v_n     int;
begin
  -- 1) Cronograma de eventos (pesagem, lutas...)
  for r in
    select c.*, e.academia_id, e.titulo as evento, e.modalidade_id, x.mins
      from cronograma_evento c
      join eventos e on e.id = c.evento_id
      cross join unnest(c.avisar_min_antes) as x(mins)
     where now() >= c.inicio - make_interval(mins => x.mins)
       and now() <  c.inicio
  loop
    insert into lembretes_enviados (chave) values ('crono:' || r.id || ':' || r.mins)
    on conflict do nothing;
    if not found then continue; end if;

    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, d.perfil_id, r.tipo,
           case r.tipo when 'pesagem' then '⚖️ ' else '🏆 ' end
             || coalesce(r.titulo, initcap(r.tipo)) || ' em ' || r.mins || ' min',
           r.evento
             || coalesce(' — ' || r.classe, '')
             || coalesce(' ' || array_to_string(r.categorias, ', '), '')
             || ' às ' || to_char(r.inicio at time zone 'America/Sao_Paulo', 'HH24:MI')
             || coalesce(' · ' || r.local, ''),
           '/eventos/' || r.evento_id
      from (
        -- inscritos da classe/categoria (e seus responsáveis)
        select m.perfil_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join perfis pf on pf.id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
           and (r.sexo is null or r.sexo = 'misto' or pf.sexo = r.sexo)
        union
        select rs.responsavel_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join responsaveis rs on rs.dependente_id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
        union
        -- admins e professores da modalidade
        select m.perfil_id
          from membros m
         where m.academia_id = r.academia_id and m.ativo
           and (m.papel = 'admin'
                or (m.papel = 'professor' and (r.modalidade_id is null or exists (
                     select 1 from professores_modalidades pm
                      where pm.membro_id = m.id and pm.modalidade_id = r.modalidade_id))))
      ) d
      left join preferencias_notificacao pn on pn.perfil_id = d.perfil_id
     where not (r.tipo = any(coalesce(pn.tipos_desligados, '{}')));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 2) Aniversários: professor X dias antes; colegas da turma no dia
  for r in
    select pa.*, t.professor_id, ac.aviso_aniversario_dias as dias
      from proximos_aniversarios pa
      join turmas t     on t.id = pa.turma_id
      join academias ac on ac.id = pa.academia_id
     where pa.proximo_aniversario in (v_hoje, v_hoje + ac.aviso_aniversario_dias)
  loop
    insert into lembretes_enviados (chave)
    values ('aniv:' || r.membro_id || ':' || r.turma_id || ':' || r.proximo_aniversario
            || ':' || (r.proximo_aniversario = v_hoje))
    on conflict do nothing;
    if not found then continue; end if;

    if r.proximo_aniversario = v_hoje then
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select distinct r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Dá os parabéns no treino! Vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from matriculas mt join membros m on m.id = mt.membro_id
       where mt.turma_id = r.turma_id and mt.status = 'ativa' and m.id <> r.membro_id
      union
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Turma: vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from membros m where m.id = r.professor_id;
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Aniversário em ' || r.dias || ' dias',
             coalesce(r.apelido, r.nome) || ' faz ' || r.vai_fazer || ' anos em '
               || to_char(r.proximo_aniversario, 'DD/MM') || '. Bora preparar algo?',
             '/aniversarios'
        from membros m where m.id = r.professor_id;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 3) Mensalidades: cobrança escalonada (antes, no dia, depois) e pendência
  for r in
    select c.*, ac.aviso_vencimento_dias, ac.cobrar_apos_dias, ac.pendencia_apos_dias,
           m.perfil_id, coalesce(pf.apelido, pf.nome) as nome_aluno,
           v_hoje - c.vencimento as atraso,
           case when v_hoje = c.vencimento - ac.aviso_vencimento_dias then 'antes'
                when v_hoje = c.vencimento then 'hoje'
                when v_hoje = c.vencimento + ac.cobrar_apos_dias then 'atraso'
                when v_hoje >= c.vencimento + ac.pendencia_apos_dias then 'pendencia' end as etapa
      from cobrancas c
      join academias ac on ac.id = c.academia_id
      join membros m    on m.id = c.membro_id and m.ativo
      join perfis pf    on pf.id = m.perfil_id
     where c.status = 'aberta'
       and (v_hoje in (c.vencimento - ac.aviso_vencimento_dias, c.vencimento, c.vencimento + ac.cobrar_apos_dias)
            or v_hoje >= c.vencimento + ac.pendencia_apos_dias)
  loop
    insert into lembretes_enviados (chave) values ('venc:' || r.id || ':' || r.etapa) on conflict do nothing;
    if not found then continue; end if;

    if r.etapa = 'pendencia' then
      -- anotação só da equipe, aparece na chamada ao lado do nome
      insert into pendencias (academia_id, membro_id, tipo, titulo, descricao, visivel_aluno, automatica)
      values (r.academia_id, r.membro_id, 'pagamento', 'Conversar sobre mensalidade atrasada',
              'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' com ' || r.atraso || ' dias de atraso.',
              false, true);
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'vencimento',
             case r.etapa when 'antes' then '💳 Mensalidade vence em ' || r.aviso_vencimento_dias || ' dias'
                          when 'hoje'  then '💳 Mensalidade vence hoje'
                          else '⚠️ Mensalidade em atraso' end,
             'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' — R$ '
               || replace(to_char(r.valor, 'FM999990.00'), '.', ',')
               || case when r.etapa = 'atraso' then ' (venceu em ' || to_char(r.vencimento, 'DD/MM') || '). Pague pelo app com Pix.'
                       else ', vencimento ' || to_char(r.vencimento, 'DD/MM') || '.' end,
             '/mensalidades'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis
               where dependente_id = r.perfil_id and principal) d;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4) Aluno sumido (sem falta justificada) → professor da turma e admins
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, pf.nome, pf.apelido,
           v_hoje - u.ultima_aula as dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.alerta_dias_sem_vir
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave)
    values ('sumido:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'falta',
           '👀 ' || coalesce(r.apelido, r.nome) || ' sumiu',
           'Não vem há ' || r.dias || ' dias. Que tal mandar uma mensagem?',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.papel = 'admin' or m.id in (
             select t.professor_id from matriculas mt join turmas t on t.id = mt.turma_id
              where mt.membro_id = r.membro_id and mt.status = 'ativa'));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4b) Reengajamento: o próprio aluno recebe "sentimos sua falta"
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, m.perfil_id, coalesce(pf.apelido, pf.nome) as nome,
           ac.nome as academia, v_hoje - u.ultima_aula as dias,
           (select min(case when h.dia_semana >= extract(dow from v_hoje) then h.dia_semana - extract(dow from v_hoje)
                            else h.dia_semana + 7 - extract(dow from v_hoje) end)
              from matriculas mt join horarios h on h.turma_id = mt.turma_id
             where mt.membro_id = u.membro_id and mt.status = 'ativa')::int as em_dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.reengajar_dias
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave) values ('volta:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'reengajar', '🥋 Sentimos sua falta, ' || r.nome || '!',
           'Faz ' || r.dias || ' dias que você não treina. '
             || case when r.em_dias = 0 then 'Tem aula hoje, bora?'
                     when r.em_dias = 1 then 'Tem aula amanhã, te esperamos!'
                     when r.em_dias is not null then 'A próxima aula da sua turma é em ' || r.em_dias || ' dias.'
                     else 'Volta pro tatame!' end,
           '/calendario'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4c) Gera as mensalidades do mês sozinho (uma vez por dia, sem duplicar)
  insert into lembretes_enviados (chave) values ('mens:' || v_hoje) on conflict do nothing;
  if found then
    insert into cobrancas (academia_id, membro_id, competencia, vencimento, valor, recebedor_id, descricao)
    select m.academia_id, s.membro_id, date_trunc('month', v_hoje)::date,
           least(date_trunc('month', v_hoje)::date + (s.dia_vencimento - 1),
                 (date_trunc('month', v_hoje) + interval '1 month - 1 day')::date),
           s.valor, s.recebedor_id, pl.nome
      from assinaturas s
      join membros m    on m.id = s.membro_id and m.ativo
      join academias ac on ac.id = m.academia_id and ac.gerar_mensalidades_auto
      left join planos pl on pl.id = s.plano_id
     where s.ativa
    on conflict (membro_id, competencia, recebedor_id) do nothing;
  end if;

  -- 4d) Segunda-feira: lembrete de peso para quem vai competir
  if extract(dow from v_hoje) = 1 then
    for r in
      select distinct m.id as membro_id, m.perfil_id, e.academia_id, e.titulo
        from inscricoes_evento i
        join eventos e    on e.id = i.evento_id and e.tipo = 'campeonato'
                         and e.inicio between now() and now() + interval '60 days'
        join membros m    on m.id = i.membro_id and m.ativo
        join academias ac on ac.id = e.academia_id and ac.lembrete_peso_semanal
    loop
      insert into lembretes_enviados (chave) values ('peso:' || r.membro_id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'peso', '⚖️ Segunda é dia de pesar',
             'Registre seu peso no app para acompanhar a categoria no ' || r.titulo || '.', '/meu'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end loop;
  end if;

  -- 4e) Domingo à noite: resumo da semana para professores e admins
  if extract(dow from v_hoje) = 0 and extract(hour from now() at time zone 'America/Sao_Paulo') >= 18 then
    for r in
      select m.id, m.perfil_id, m.academia_id, m.papel
        from membros m join academias ac on ac.id = m.academia_id and ac.ativa
       where m.ativo and m.papel in ('admin', 'professor')
    loop
      insert into lembretes_enviados (chave) values ('resumo:' || r.id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'resumo', '📊 Resumo da semana',
        (select count(*) from presencas p join aulas a on a.id = p.aula_id join turmas t on t.id = a.turma_id
          where t.academia_id = r.academia_id and a.data between v_hoje - 6 and v_hoje
            and (r.papel = 'admin' or t.professor_id = r.id)) || ' presenças · '
        || (select count(*) from painel_alunos pa where pa.academia_id = r.academia_id and pa.ativo
              and pa.dias_sem_vir >= 7 and not pa.afastado) || ' alunos sumidos · '
        || (select count(*) from proximos_aniversarios an where an.academia_id = r.academia_id
              and an.proximo_aniversario between v_hoje + 1 and v_hoje + 7) || ' aniversários na semana · '
        || (select count(*) from sugestoes_graduacao sg where sg.academia_id = r.academia_id) || ' prontos para graduar'
        || case when r.papel = 'admin' then ' · '
             || (select count(*) from cobrancas c where c.academia_id = r.academia_id and c.status = 'aberta'
                   and c.vencimento < v_hoje) || ' mensalidades atrasadas' else '' end,
        '/');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4f) Aniversário de academia: 6 meses, 1 ano, 2 anos...
  for r in
    select m.id, m.perfil_id, m.academia_id, coalesce(pf.apelido, pf.nome) as nome, m.entrou_em,
           (extract(year from age(v_hoje, m.entrou_em)) * 12 + extract(month from age(v_hoje, m.entrou_em)))::int as meses
      from membros m join perfis pf on pf.id = m.perfil_id
     where m.ativo and m.papel = 'aluno' and m.entrou_em < v_hoje
       and extract(day from m.entrou_em) = extract(day from v_hoje)
  loop
    if not (r.meses = 6 or (r.meses >= 12 and r.meses % 12 = 0)) then continue; end if;
    insert into lembretes_enviados (chave) values ('casa:' || r.id || ':' || r.meses) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'conquista',
           '🎉 ' || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de academia!',
           case when d.equipe then r.nome || ' completa hoje ' else 'Hoje você completa ' end
             || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de treino com a gente. 👏', '/'
      from (select r.perfil_id as pid, false as equipe
            union
            select m2.perfil_id, true from membros m2
             where m2.academia_id = r.academia_id and m2.ativo and m2.papel = 'admin') d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4g) Janeiro: carteirinha do ano nova disponível
  if extract(month from v_hoje) = 1 then
    for r in
      select m.id, m.perfil_id, m.academia_id from membros m
        join academias ac on ac.id = m.academia_id and coalesce((ac.modulos->>'carteirinha')::boolean, true)
       where m.ativo and m.papel = 'aluno'
    loop
      insert into lembretes_enviados (chave) values ('cart:' || r.id || ':' || extract(year from v_hoje)) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'carteirinha', '🪪 Carteirinha ' || extract(year from v_hoje) || ' liberada',
              'Confira sua foto e baixe a carteirinha nova no app.', '/carteirinha');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4h) Graduação sugerida: avisa o professor uma vez por faixa
  for r in
    select sg.*, t.professor_id
      from sugestoes_graduacao sg
      left join lateral (
        select tu.professor_id from matriculas mt join turmas tu on tu.id = mt.turma_id
         where mt.membro_id = sg.membro_id and tu.modalidade_id = sg.modalidade_id and mt.status = 'ativa'
         limit 1) t on true
  loop
    insert into lembretes_enviados (chave)
    values ('grad:' || r.membro_id || ':' || r.modalidade_id || ':' || r.faixa || ':' || r.desde) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'graduacao', '🥋 Pronto para graduar: ' || coalesce(r.apelido, r.nome),
           r.aulas_na_faixa || ' aulas e ' || r.meses_na_faixa || ' meses na faixa ' || lower(r.faixa)
             || ' (' || r.modalidade || '). Próxima: ' || lower(r.proxima_faixa) || '.',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.id = r.professor_id or m.papel = 'admin');
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 5) Pendências visíveis ao aluno: lembrete até 2h antes da aula dele
  for r in
    select distinct pe.id, pe.academia_id, pe.titulo, pe.descricao, m.perfil_id
      from pendencias pe
      join membros m     on m.id = pe.membro_id and m.ativo
      join matriculas mt on mt.membro_id = m.id and mt.status = 'ativa'
      join horarios h    on h.turma_id = mt.turma_id
     where pe.status = 'aberta' and pe.visivel_aluno
       and h.dia_semana = extract(dow from v_hoje)::int
       and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and (now() at time zone 'America/Sao_Paulo')::time
           between h.hora_inicio - interval '2 hours' and h.hora_inicio
  loop
    insert into lembretes_enviados (chave) values ('pend:' || r.id || ':' || v_hoje)
    on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'pendencia', '📌 Lembrete para o treino de hoje',
           r.titulo || coalesce(' — ' || r.descricao, ''), '/pendencias'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis
             where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  return v_total;
end $$;


insert into versoes_banco (versao) values (31) on conflict do nothing;


-- #####################################################################
-- PARTE 30F — ATUALIZAÇÃO 32
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 32
-- • Cada modalidade pode ter quem cobra (a academia ou um professor) e um Pix próprio
--   (ex.: na ATS, o judô é cobrado pelo professor de judô, com o Pix dele)
-- • Plano e mensalidade sabem de qual modalidade são
-- • Dia do repasse do professor para a academia (padrão: dia 10 do mês seguinte)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 31) then
    raise exception 'Rode antes o ATUALIZAR-31.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. QUEM COBRA E PIX DE CADA MODALIDADE ----------
alter table modalidades add column if not exists cobrador_id uuid references membros(id) on delete set null;  -- vazio = a academia
alter table modalidades add column if not exists pix_chave text;   -- vazio = Pix de quem cobra
alter table modalidades add column if not exists pix_nome  text;
alter table planos      add column if not exists modalidade_id uuid references modalidades(id) on delete set null;
alter table cobrancas   add column if not exists modalidade_id uuid references modalidades(id) on delete set null;
alter table academias   add column if not exists repasse_dia int not null default 10;
alter table academias drop constraint if exists academias_repasse_dia_check;
alter table academias add constraint academias_repasse_dia_check check (repasse_dia between 1 and 28);

-- Um aluno pode ter, no mesmo mês, uma mensalidade por modalidade
alter table cobrancas drop constraint if exists cobrancas_mes_unico;
alter table cobrancas add constraint cobrancas_mes_unico unique nulls not distinct (membro_id, competencia, recebedor_id, modalidade_id);

-- Trocou quem cobra a modalidade → os planos e os planos dos alunos daquela modalidade acompanham
create or replace function seguir_cobrador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cobrador_id is not distinct from old.cobrador_id then return new; end if;
  update planos set professor_id = new.cobrador_id where modalidade_id = new.id;
  update assinaturas set recebedor_id = new.cobrador_id
   where plano_id in (select id from planos where modalidade_id = new.id);
  return new;
end $$;
drop trigger if exists trg_seguir_cobrador on modalidades;
create trigger trg_seguir_cobrador after update of cobrador_id on modalidades for each row execute function seguir_cobrador();

-- Quem cobra a modalidade (professor) salva o Pix dela; o admin mexe em tudo pela tabela
create or replace function salvar_pix_modalidade(p_modalidade uuid, p_chave text, p_nome text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update modalidades set pix_chave = nullif(trim(p_chave), ''), pix_nome = nullif(trim(p_nome), '')
   where id = p_modalidade and (sou_admin(academia_id) or cobrador_id in (select meus_membros()));
  return found;
end $$;
grant execute on function salvar_pix_modalidade(uuid, text, text) to authenticated;

-- Pix de cada mensalidade: o da modalidade; se não tiver, o de quem recebe; se não, o da academia
create or replace function pix_das_cobrancas(p_ids uuid[])
returns table (id uuid, chave text, nome text, cidade text)
language sql stable security definer set search_path = public as $$
  select c.id,
         coalesce(mo.pix_chave, case when c.recebedor_id is not null then m.pix_chave end,
                  case when c.recebedor_id is null then a.pix_chave end),
         case when mo.pix_chave is not null then coalesce(nullif(mo.pix_nome, ''), pf.nome, a.pix_nome, a.nome)
              when c.recebedor_id is not null then coalesce(nullif(m.pix_nome, ''), pf.nome)
              else coalesce(nullif(a.pix_nome, ''), a.nome) end,
         coalesce(nullif(a.pix_cidade, ''), a.cidade, 'BRASIL')
    from cobrancas c
    join academias a on a.id = c.academia_id
    left join modalidades mo on mo.id = c.modalidade_id
    left join membros m on m.id = c.recebedor_id
    left join perfis pf on pf.id = m.perfil_id
   where c.id = any(p_ids)
     and (c.membro_id in (select meus_membros()) or sou_equipe(c.academia_id));
$$;
grant execute on function pix_das_cobrancas(uuid[]) to authenticated;

-- As visões de cobrança trazem a modalidade (no fim, para não quebrar nada)
create or replace view cobrancas_situacao with (security_invoker = true) as
select c.id, c.academia_id, c.membro_id, c.competencia, c.vencimento, c.valor, c.status,
       c.pago_em, c.valor_pago, c.forma, c.recibo_numero, c.comprovante_url, c.registrado_por,
       case when c.status = 'aberta' and c.vencimento < current_date then
         case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
              else current_date - c.vencimento end
       else 0 end                                                     as dias_atraso,
       (c.status = 'aberta' and c.vencimento < current_date)            as atrasada,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.multa_pct / 100, 2) else 0 end      as multa,
       case when c.status = 'aberta' and c.vencimento < current_date
            then round(c.valor * ac.juros_mes_pct / 100 / 30 *
                       case when ac.juros_dias_uteis then dias_uteis_entre(c.vencimento, current_date)
                            else current_date - c.vencimento end, 2)
            else 0 end                                                  as juros,
       c.recebedor_id, c.descricao, c.informado_em, c.informado_forma, c.informado_obs,
       nome_membro(c.recebedor_id)                                      as recebedor_nome,
       c.modalidade_id
  from cobrancas c join academias ac on ac.id = c.academia_id;

create or replace view cobrancas_atualizadas with (security_invoker = true) as
select cs.id, cs.academia_id, cs.membro_id, cs.competencia, cs.vencimento, cs.valor, cs.status,
       cs.pago_em, cs.valor_pago, cs.forma, cs.recibo_numero, cs.comprovante_url, cs.registrado_por,
       cs.dias_atraso, cs.atrasada, cs.multa, cs.juros,
       cs.valor + cs.multa + cs.juros as total_atualizado,
       cs.recebedor_id, cs.descricao, cs.informado_em, cs.informado_forma, cs.informado_obs, cs.recebedor_nome,
       cs.modalidade_id
  from cobrancas_situacao cs;


-- ---------- 2. MENSALIDADES DO MÊS SOZINHAS (agora com a modalidade) ----------
-- (mesma rotina; a parte 4c agora grava a modalidade do plano)
create or replace function gerar_lembretes() returns int
language plpgsql security definer set search_path = public as $$
declare
  r       record;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_total int := 0;
  v_n     int;
begin
  -- 1) Cronograma de eventos (pesagem, lutas...)
  for r in
    select c.*, e.academia_id, e.titulo as evento, e.modalidade_id, x.mins
      from cronograma_evento c
      join eventos e on e.id = c.evento_id
      cross join unnest(c.avisar_min_antes) as x(mins)
     where now() >= c.inicio - make_interval(mins => x.mins)
       and now() <  c.inicio
  loop
    insert into lembretes_enviados (chave) values ('crono:' || r.id || ':' || r.mins)
    on conflict do nothing;
    if not found then continue; end if;

    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, d.perfil_id, r.tipo,
           case r.tipo when 'pesagem' then '⚖️ ' else '🏆 ' end
             || coalesce(r.titulo, initcap(r.tipo)) || ' em ' || r.mins || ' min',
           r.evento
             || coalesce(' — ' || r.classe, '')
             || coalesce(' ' || array_to_string(r.categorias, ', '), '')
             || ' às ' || to_char(r.inicio at time zone 'America/Sao_Paulo', 'HH24:MI')
             || coalesce(' · ' || r.local, ''),
           '/eventos/' || r.evento_id
      from (
        -- inscritos da classe/categoria (e seus responsáveis)
        select m.perfil_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join perfis pf on pf.id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
           and (r.sexo is null or r.sexo = 'misto' or pf.sexo = r.sexo)
        union
        select rs.responsavel_id
          from inscricoes_evento i
          join membros m on m.id = i.membro_id
          join responsaveis rs on rs.dependente_id = m.perfil_id
         where not r.so_equipe
           and i.evento_id = r.evento_id
           and (r.classe is null or i.classe = r.classe)
           and (r.categorias is null or cardinality(r.categorias) = 0
                or i.categoria_peso = any(r.categorias))
        union
        -- admins e professores da modalidade
        select m.perfil_id
          from membros m
         where m.academia_id = r.academia_id and m.ativo
           and (m.papel = 'admin'
                or (m.papel = 'professor' and (r.modalidade_id is null or exists (
                     select 1 from professores_modalidades pm
                      where pm.membro_id = m.id and pm.modalidade_id = r.modalidade_id))))
      ) d
      left join preferencias_notificacao pn on pn.perfil_id = d.perfil_id
     where not (r.tipo = any(coalesce(pn.tipos_desligados, '{}')));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 2) Aniversários: professor X dias antes; colegas da turma no dia
  for r in
    select pa.*, t.professor_id, ac.aviso_aniversario_dias as dias
      from proximos_aniversarios pa
      join turmas t     on t.id = pa.turma_id
      join academias ac on ac.id = pa.academia_id
     where pa.proximo_aniversario in (v_hoje, v_hoje + ac.aviso_aniversario_dias)
  loop
    insert into lembretes_enviados (chave)
    values ('aniv:' || r.membro_id || ':' || r.turma_id || ':' || r.proximo_aniversario
            || ':' || (r.proximo_aniversario = v_hoje))
    on conflict do nothing;
    if not found then continue; end if;

    if r.proximo_aniversario = v_hoje then
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select distinct r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Dá os parabéns no treino! Vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from matriculas mt join membros m on m.id = mt.membro_id
       where mt.turma_id = r.turma_id and mt.status = 'ativa' and m.id <> r.membro_id
      union
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Hoje é aniversário de ' || coalesce(r.apelido, r.nome) || '!',
             'Turma: vai fazer ' || r.vai_fazer || ' anos.', '/aniversarios'
        from membros m where m.id = r.professor_id;
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, m.perfil_id, 'aniversario',
             '🎂 Aniversário em ' || r.dias || ' dias',
             coalesce(r.apelido, r.nome) || ' faz ' || r.vai_fazer || ' anos em '
               || to_char(r.proximo_aniversario, 'DD/MM') || '. Bora preparar algo?',
             '/aniversarios'
        from membros m where m.id = r.professor_id;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 3) Mensalidades: cobrança escalonada (antes, no dia, depois) e pendência
  for r in
    select c.*, ac.aviso_vencimento_dias, ac.cobrar_apos_dias, ac.pendencia_apos_dias,
           m.perfil_id, coalesce(pf.apelido, pf.nome) as nome_aluno,
           v_hoje - c.vencimento as atraso,
           case when v_hoje = c.vencimento - ac.aviso_vencimento_dias then 'antes'
                when v_hoje = c.vencimento then 'hoje'
                when v_hoje = c.vencimento + ac.cobrar_apos_dias then 'atraso'
                when v_hoje >= c.vencimento + ac.pendencia_apos_dias then 'pendencia' end as etapa
      from cobrancas c
      join academias ac on ac.id = c.academia_id
      join membros m    on m.id = c.membro_id and m.ativo
      join perfis pf    on pf.id = m.perfil_id
     where c.status = 'aberta'
       and (v_hoje in (c.vencimento - ac.aviso_vencimento_dias, c.vencimento, c.vencimento + ac.cobrar_apos_dias)
            or v_hoje >= c.vencimento + ac.pendencia_apos_dias)
  loop
    insert into lembretes_enviados (chave) values ('venc:' || r.id || ':' || r.etapa) on conflict do nothing;
    if not found then continue; end if;

    if r.etapa = 'pendencia' then
      -- anotação só da equipe, aparece na chamada ao lado do nome
      insert into pendencias (academia_id, membro_id, tipo, titulo, descricao, visivel_aluno, automatica)
      values (r.academia_id, r.membro_id, 'pagamento', 'Conversar sobre mensalidade atrasada',
              'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' com ' || r.atraso || ' dias de atraso.',
              false, true);
    else
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'vencimento',
             case r.etapa when 'antes' then '💳 Mensalidade vence em ' || r.aviso_vencimento_dias || ' dias'
                          when 'hoje'  then '💳 Mensalidade vence hoje'
                          else '⚠️ Mensalidade em atraso' end,
             'Mensalidade de ' || to_char(r.competencia, 'MM/YYYY') || ' — R$ '
               || replace(to_char(r.valor, 'FM999990.00'), '.', ',')
               || case when r.etapa = 'atraso' then ' (venceu em ' || to_char(r.vencimento, 'DD/MM') || '). Pague pelo app com Pix.'
                       else ', vencimento ' || to_char(r.vencimento, 'DD/MM') || '.' end,
             '/mensalidades'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis
               where dependente_id = r.perfil_id and principal) d;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4) Aluno sumido (sem falta justificada) → professor da turma e admins
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, pf.nome, pf.apelido,
           v_hoje - u.ultima_aula as dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.alerta_dias_sem_vir
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave)
    values ('sumido:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'falta',
           '👀 ' || coalesce(r.apelido, r.nome) || ' sumiu',
           'Não vem há ' || r.dias || ' dias. Que tal mandar uma mensagem?',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.papel = 'admin' or m.id in (
             select t.professor_id from matriculas mt join turmas t on t.id = mt.turma_id
              where mt.membro_id = r.membro_id and mt.status = 'ativa'));
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4b) Reengajamento: o próprio aluno recebe "sentimos sua falta"
  for r in
    select u.membro_id, u.academia_id, u.ultima_aula, m.perfil_id, coalesce(pf.apelido, pf.nome) as nome,
           ac.nome as academia, v_hoje - u.ultima_aula as dias,
           (select min(case when h.dia_semana >= extract(dow from v_hoje) then h.dia_semana - extract(dow from v_hoje)
                            else h.dia_semana + 7 - extract(dow from v_hoje) end)
              from matriculas mt join horarios h on h.turma_id = mt.turma_id
             where mt.membro_id = u.membro_id and mt.status = 'ativa')::int as em_dias
      from ultima_presenca u
      join membros m    on m.id = u.membro_id
      join perfis pf    on pf.id = m.perfil_id
      join academias ac on ac.id = u.academia_id
     where u.ultima_aula is not null
       and v_hoje - u.ultima_aula >= ac.reengajar_dias
       and not exists (select 1 from ausencias j
                        where j.membro_id = u.membro_id and j.status <> 'nao_justificada'
                          and v_hoje between j.de and j.ate)
  loop
    insert into lembretes_enviados (chave) values ('volta:' || r.membro_id || ':' || r.ultima_aula) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'reengajar', '🥋 Sentimos sua falta, ' || r.nome || '!',
           'Faz ' || r.dias || ' dias que você não treina. '
             || case when r.em_dias = 0 then 'Tem aula hoje, bora?'
                     when r.em_dias = 1 then 'Tem aula amanhã, te esperamos!'
                     when r.em_dias is not null then 'A próxima aula da sua turma é em ' || r.em_dias || ' dias.'
                     else 'Volta pro tatame!' end,
           '/calendario'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4c) Gera as mensalidades do mês sozinho (uma vez por dia, sem duplicar)
  insert into lembretes_enviados (chave) values ('mens:' || v_hoje) on conflict do nothing;
  if found then
    insert into cobrancas (academia_id, membro_id, competencia, vencimento, valor, recebedor_id, descricao, modalidade_id)
    select m.academia_id, s.membro_id, date_trunc('month', v_hoje)::date,
           least(date_trunc('month', v_hoje)::date + (s.dia_vencimento - 1),
                 (date_trunc('month', v_hoje) + interval '1 month - 1 day')::date),
           s.valor, s.recebedor_id, pl.nome, pl.modalidade_id
      from assinaturas s
      join membros m    on m.id = s.membro_id and m.ativo
      join academias ac on ac.id = m.academia_id and ac.gerar_mensalidades_auto
      left join planos pl on pl.id = s.plano_id
     where s.ativa
    on conflict (membro_id, competencia, recebedor_id, modalidade_id) do nothing;
  end if;

  -- 4d) Segunda-feira: lembrete de peso para quem vai competir
  if extract(dow from v_hoje) = 1 then
    for r in
      select distinct m.id as membro_id, m.perfil_id, e.academia_id, e.titulo
        from inscricoes_evento i
        join eventos e    on e.id = i.evento_id and e.tipo = 'campeonato'
                         and e.inicio between now() and now() + interval '60 days'
        join membros m    on m.id = i.membro_id and m.ativo
        join academias ac on ac.id = e.academia_id and ac.lembrete_peso_semanal
    loop
      insert into lembretes_enviados (chave) values ('peso:' || r.membro_id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'peso', '⚖️ Segunda é dia de pesar',
             'Registre seu peso no app para acompanhar a categoria no ' || r.titulo || '.', '/meu'
        from (select r.perfil_id as pid
              union
              select responsavel_id from responsaveis where dependente_id = r.perfil_id and principal) d;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end loop;
  end if;

  -- 4e) Domingo à noite: resumo da semana para professores e admins
  if extract(dow from v_hoje) = 0 and extract(hour from now() at time zone 'America/Sao_Paulo') >= 18 then
    for r in
      select m.id, m.perfil_id, m.academia_id, m.papel
        from membros m join academias ac on ac.id = m.academia_id and ac.ativa
       where m.ativo and m.papel in ('admin', 'professor')
    loop
      insert into lembretes_enviados (chave) values ('resumo:' || r.id || ':' || v_hoje) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'resumo', '📊 Resumo da semana',
        (select count(*) from presencas p join aulas a on a.id = p.aula_id join turmas t on t.id = a.turma_id
          where t.academia_id = r.academia_id and a.data between v_hoje - 6 and v_hoje
            and (r.papel = 'admin' or t.professor_id = r.id)) || ' presenças · '
        || (select count(*) from painel_alunos pa where pa.academia_id = r.academia_id and pa.ativo
              and pa.dias_sem_vir >= 7 and not pa.afastado) || ' alunos sumidos · '
        || (select count(*) from proximos_aniversarios an where an.academia_id = r.academia_id
              and an.proximo_aniversario between v_hoje + 1 and v_hoje + 7) || ' aniversários na semana · '
        || (select count(*) from sugestoes_graduacao sg where sg.academia_id = r.academia_id) || ' prontos para graduar'
        || case when r.papel = 'admin' then ' · '
             || (select count(*) from cobrancas c where c.academia_id = r.academia_id and c.status = 'aberta'
                   and c.vencimento < v_hoje) || ' mensalidades atrasadas' else '' end,
        '/');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4f) Aniversário de academia: 6 meses, 1 ano, 2 anos...
  for r in
    select m.id, m.perfil_id, m.academia_id, coalesce(pf.apelido, pf.nome) as nome, m.entrou_em,
           (extract(year from age(v_hoje, m.entrou_em)) * 12 + extract(month from age(v_hoje, m.entrou_em)))::int as meses
      from membros m join perfis pf on pf.id = m.perfil_id
     where m.ativo and m.papel = 'aluno' and m.entrou_em < v_hoje
       and extract(day from m.entrou_em) = extract(day from v_hoje)
  loop
    if not (r.meses = 6 or (r.meses >= 12 and r.meses % 12 = 0)) then continue; end if;
    insert into lembretes_enviados (chave) values ('casa:' || r.id || ':' || r.meses) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'conquista',
           '🎉 ' || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de academia!',
           case when d.equipe then r.nome || ' completa hoje ' else 'Hoje você completa ' end
             || case when r.meses = 6 then '6 meses' when r.meses = 12 then '1 ano' else (r.meses / 12) || ' anos' end
             || ' de treino com a gente. 👏', '/'
      from (select r.perfil_id as pid, false as equipe
            union
            select m2.perfil_id, true from membros m2
             where m2.academia_id = r.academia_id and m2.ativo and m2.papel = 'admin') d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 4g) Janeiro: carteirinha do ano nova disponível
  if extract(month from v_hoje) = 1 then
    for r in
      select m.id, m.perfil_id, m.academia_id from membros m
        join academias ac on ac.id = m.academia_id and coalesce((ac.modulos->>'carteirinha')::boolean, true)
       where m.ativo and m.papel = 'aluno'
    loop
      insert into lembretes_enviados (chave) values ('cart:' || r.id || ':' || extract(year from v_hoje)) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      values (r.academia_id, r.perfil_id, 'carteirinha', '🪪 Carteirinha ' || extract(year from v_hoje) || ' liberada',
              'Confira sua foto e baixe a carteirinha nova no app.', '/carteirinha');
      v_total := v_total + 1;
    end loop;
  end if;

  -- 4h) Graduação sugerida: avisa o professor uma vez por faixa
  for r in
    select sg.*, t.professor_id
      from sugestoes_graduacao sg
      left join lateral (
        select tu.professor_id from matriculas mt join turmas tu on tu.id = mt.turma_id
         where mt.membro_id = sg.membro_id and tu.modalidade_id = sg.modalidade_id and mt.status = 'ativa'
         limit 1) t on true
  loop
    insert into lembretes_enviados (chave)
    values ('grad:' || r.membro_id || ':' || r.modalidade_id || ':' || r.faixa || ':' || r.desde) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select distinct r.academia_id, m.perfil_id, 'graduacao', '🥋 Pronto para graduar: ' || coalesce(r.apelido, r.nome),
           r.aulas_na_faixa || ' aulas e ' || r.meses_na_faixa || ' meses na faixa ' || lower(r.faixa)
             || ' (' || r.modalidade || '). Próxima: ' || lower(r.proxima_faixa) || '.',
           '/alunos/' || r.membro_id
      from membros m
     where m.academia_id = r.academia_id and m.ativo
       and (m.id = r.professor_id or m.papel = 'admin');
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- 5) Pendências visíveis ao aluno: lembrete até 2h antes da aula dele
  for r in
    select distinct pe.id, pe.academia_id, pe.titulo, pe.descricao, m.perfil_id
      from pendencias pe
      join membros m     on m.id = pe.membro_id and m.ativo
      join matriculas mt on mt.membro_id = m.id and mt.status = 'ativa'
      join horarios h    on h.turma_id = mt.turma_id
     where pe.status = 'aberta' and pe.visivel_aluno
       and h.dia_semana = extract(dow from v_hoje)::int
       and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and (now() at time zone 'America/Sao_Paulo')::time
           between h.hora_inicio - interval '2 hours' and h.hora_inicio
  loop
    insert into lembretes_enviados (chave) values ('pend:' || r.id || ':' || v_hoje)
    on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
    select r.academia_id, d.pid, 'pendencia', '📌 Lembrete para o treino de hoje',
           r.titulo || coalesce(' — ' || r.descricao, ''), '/pendencias'
      from (select r.perfil_id as pid
            union
            select responsavel_id from responsaveis
             where dependente_id = r.perfil_id and principal) d;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  return v_total;
end $$;


insert into versoes_banco (versao) values (32) on conflict do nothing;


-- #####################################################################
-- PARTE 30G — ATUALIZAÇÃO 33
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 33
-- • Menu de cada academia: o admin escolhe a ordem e o que aparece
-- • Convite por link: cadastra só o nome; a pessoa abre o link, entra com o
--   Google (ou cria e-mail e senha) e o login fica ligado ao cadastro dela
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 32) then
    raise exception 'Rode antes o ATUALIZAR-32.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. MENU DE CADA ACADEMIA ----------
-- { "equipe": { "ordem": ["chamada", ...], "ocultos": ["telao", ...] }, "aluno": { ... } }
alter table academias add column if not exists menu jsonb;


-- ---------- 2. CONVITES DE ACESSO ----------
create table if not exists convites (
  codigo      text primary key,
  perfil_id   uuid not null references perfis(id) on delete cascade,
  academia_id uuid not null references academias(id) on delete cascade,
  criado_por  uuid references perfis(id) on delete set null,
  criado_em   timestamptz default now(),
  expira_em   timestamptz default now() + interval '30 days',
  usado_em    timestamptz,
  usado_por   uuid                                          -- auth.users.id de quem aceitou
);
create index if not exists ix_convites_perfil on convites (perfil_id);
alter table convites enable row level security;
drop policy if exists ver on convites;
create policy ver on convites for select using (sou_equipe(academia_id));
grant select on convites to authenticated;

-- A equipe (ou o master) gera o convite de uma pessoa que ainda não tem login.
-- Se já existir um convite válido, devolve o mesmo.
create or replace function criar_convite(p_perfil uuid, p_academia uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_cod text; v_eu uuid;
begin
  if not (sou_equipe(p_academia) and exists (select 1 from membros where perfil_id = p_perfil and academia_id = p_academia)) then
    raise exception 'Sem permissão.';
  end if;
  if exists (select 1 from perfis where id = p_perfil and user_id is not null) then
    raise exception 'Essa pessoa já tem login.';
  end if;
  select codigo into v_cod from convites
   where perfil_id = p_perfil and academia_id = p_academia and usado_em is null and expira_em > now()
   order by criado_em desc limit 1;
  if v_cod is not null then return v_cod; end if;
  select id into v_eu from perfis where user_id = auth.uid() limit 1;
  loop
    -- 8 letras e números sem os que confundem (0/O, 1/I/L)
    v_cod := (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
                from generate_series(1, 8));
    exit when not exists (select 1 from convites where codigo = v_cod);
  end loop;
  insert into convites (codigo, perfil_id, academia_id, criado_por) values (v_cod, p_perfil, p_academia, v_eu);
  return v_cod;
end $$;

-- O que a página do convite mostra (aberta para quem tem o link)
create or replace function ver_convite(p_codigo text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'nome', pf.nome, 'academia', a.nome, 'slug', a.slug, 'logo', a.logo_url, 'cor', a.cores->>'primaria',
           'papeis', (select array_agg(distinct m.papel) from membros m where m.perfil_id = c.perfil_id and m.academia_id = c.academia_id),
           'valido', c.usado_em is null and c.expira_em > now() and pf.user_id is null,
           'usado', c.usado_em is not null or pf.user_id is not null)
    from convites c
    join perfis pf on pf.id = c.perfil_id
    join academias a on a.id = c.academia_id
   where c.codigo = upper(trim(p_codigo));
$$;

-- "Sou eu": liga o login de quem está entrando ao cadastro do convite.
-- Se a pessoa já tinha cadastro (usa o app em outra academia), os vínculos do
-- convite passam para o cadastro dela e o cadastro provisório é apagado.
create or replace function aceitar_convite(p_codigo text) returns text
language plpgsql security definer set search_path = public as $$
declare c record; v_meu uuid; v_email text; v_slug text;
begin
  if auth.uid() is null then raise exception 'Entre primeiro.'; end if;
  select cv.*, pf.user_id as ja_tem into c
    from convites cv join perfis pf on pf.id = cv.perfil_id
   where cv.codigo = upper(trim(p_codigo));
  if c.codigo is null then raise exception 'Convite não encontrado.'; end if;
  if c.usado_em is not null or c.ja_tem is not null then raise exception 'Este convite já foi usado.'; end if;
  if c.expira_em < now() then raise exception 'Este convite venceu. Peça um novo para a academia.'; end if;
  select slug into v_slug from academias where id = c.academia_id;
  select email into v_email from auth.users where id = auth.uid();
  select id into v_meu from perfis where user_id = auth.uid() limit 1;

  if v_meu is null then
    -- primeiro acesso: o cadastro do convite vira o da pessoa
    update perfis set user_id = auth.uid(), email = coalesce(email, v_email), trocar_senha = false
     where id = c.perfil_id;
  elsif v_meu <> c.perfil_id then
    -- já tinha cadastro: leva os vínculos para ele
    update membros m set perfil_id = v_meu
     where m.perfil_id = c.perfil_id
       and not exists (select 1 from membros x where x.perfil_id = v_meu and x.academia_id = m.academia_id and x.papel = m.papel);
    update medidas set perfil_id = v_meu where perfil_id = c.perfil_id;
    update responsaveis set responsavel_id = v_meu where responsavel_id = c.perfil_id
       and not exists (select 1 from responsaveis r where r.responsavel_id = v_meu and r.dependente_id = responsaveis.dependente_id);
    delete from perfis where id = c.perfil_id and user_id is null
       and not exists (select 1 from membros where perfil_id = c.perfil_id);
  end if;
  update convites set usado_em = now(), usado_por = auth.uid() where codigo = c.codigo;
  return v_slug;
end $$;

revoke execute on function criar_convite(uuid, uuid), aceitar_convite(text) from public, anon;
grant execute on function criar_convite(uuid, uuid), aceitar_convite(text) to authenticated;
grant execute on function ver_convite(text) to anon, authenticated;


insert into versoes_banco (versao) values (33) on conflict do nothing;


-- #####################################################################
-- PARTE 30H — ATUALIZAÇÃO 34
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 34
-- • A própria pessoa cria a academia em /comecar, com 14 dias de teste grátis
--   (plano Completo). O master é avisado e aprova, dá mais 7 dias ou pausa.
-- • Depois do prazo (ou pausada), o app fica só para consulta para a equipe
--   até o master aprovar.
-- • Academia em teste não aparece no diretório público.
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 33) then
    raise exception 'Rode antes o ATUALIZAR-33.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. SITUAÇÃO DA ACADEMIA ----------
--   ativa      = liberada (todas as que já existem)
--   teste      = teste grátis até teste_ate
--   aguardando = o teste acabou, esperando o master
--   pausada    = o master pausou
alter table academias add column if not exists status text not null default 'ativa';
alter table academias drop constraint if exists academias_status_check;
alter table academias add constraint academias_status_check check (status in ('ativa','teste','aguardando','pausada'));
alter table academias add column if not exists teste_ate date;
alter table academias add column if not exists criada_por uuid;   -- auth.users.id de quem criou em /comecar

-- Hoje no horário de Brasília
create or replace function hoje_br() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;

-- A academia está travada (só consulta)? Teste vencido, aguardando ou pausada.
create or replace function academia_travada(acad uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from academias a where a.id = acad
     and (a.status in ('aguardando','pausada') or (a.status = 'teste' and a.teste_ate < hoje_br())));
$$;
grant execute on function academia_travada(uuid) to anon, authenticated;

-- Só o master muda a situação e o prazo do teste
create or replace function proteger_teste() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or sou_master() then return new; end if;
  new.status := old.status;
  new.teste_ate := old.teste_ate;
  new.criada_por := old.criada_por;
  return new;
end $$;
drop trigger if exists trg_proteger_teste on academias;
create trigger trg_proteger_teste before update on academias
for each row execute function proteger_teste();


-- ---------- 2. SÓ LEITURA PARA A EQUIPE DEPOIS DO TESTE ----------
-- Vale para todas as tabelas ligadas a uma academia (direto ou pelo aluno,
-- turma, modalidade, evento ou aula). Alunos e o master continuam mexendo.
create or replace function bloquear_teste_vencido() returns trigger
language plpgsql security definer set search_path = public as $$
declare l jsonb; v_acad uuid; v_status text;
begin
  if auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  l := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  if tg_table_name = 'academias' then
    v_acad := (l->>'id')::uuid;
  elsif l ? 'academia_id' and l->>'academia_id' is not null then
    v_acad := (l->>'academia_id')::uuid;
  elsif l->>'membro_id' is not null then
    select academia_id into v_acad from membros where id = (l->>'membro_id')::uuid;
  elsif l->>'turma_id' is not null then
    select academia_id into v_acad from turmas where id = (l->>'turma_id')::uuid;
  elsif l->>'modalidade_id' is not null then
    select academia_id into v_acad from modalidades where id = (l->>'modalidade_id')::uuid;
  elsif l->>'evento_id' is not null then
    select academia_id into v_acad from eventos where id = (l->>'evento_id')::uuid;
  elsif l->>'aula_id' is not null then
    select t.academia_id into v_acad from aulas au join turmas t on t.id = au.turma_id where au.id = (l->>'aula_id')::uuid;
  end if;
  if v_acad is not null and academia_travada(v_acad) and not sou_master()
     and tenho_papel(v_acad, array['admin','professor']) then
    select status into v_status from academias where id = v_acad;
    raise exception '%', case when v_status = 'pausada'
      then 'Esta academia está pausada: o app está só para consulta. Fale com o suporte.'
      else 'O teste grátis acabou: o app está só para consulta até a liberação. Fale com o suporte.' end
      using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  for t in
    select distinct c.table_name
      from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
     where c.table_schema = 'public'
       and c.column_name in ('academia_id','membro_id','turma_id','modalidade_id','evento_id','aula_id')
       and c.table_name not in (
         -- registros do próprio sistema e coisas pessoais: continuam funcionando
         'notificacoes','acessos_dia','erros_app','erros_resolvidos','historico','lembretes_enviados',
         'avisos_lidos','avisos_respostas','assinaturas_termos','consentimentos','solicitacoes_cadastro',
         'plataforma_contratos','plataforma_pagamentos','push_inscricoes','preferencias_notificacao')
  loop
    execute format('drop trigger if exists trg_teste_travado on %I', t);
    execute format('create trigger trg_teste_travado before insert or update or delete on %I for each row execute function bloquear_teste_vencido()', t);
  end loop;
end $$;
drop trigger if exists trg_teste_travado on academias;
create trigger trg_teste_travado before update or delete on academias
for each row execute function bloquear_teste_vencido();


-- ---------- 3. A PRÓPRIA PESSOA CRIA A ACADEMIA ----------
-- Cria em plano Completo, 14 dias de teste, com quem pediu como admin.
-- p_modalidade: { "nome": "Judô", "icone": "🥋", "cor": "#7c3aed", "graduacoes": [...], "cores": [...] }
create or replace function criar_minha_academia(p_nome text, p_cidade text, p_whatsapp text,
  p_tipo text default 'academia', p_modalidade jsonb default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_nome  text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_cid   text := btrim(regexp_replace(coalesce(p_cidade, ''), '\s+', ' ', 'g'));
  v_zap   text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_tipo  text := coalesce(nullif(p_tipo, ''), 'academia');
  v_hoje  date := hoje_br();
  v_email text; v_meta jsonb; v_perfil uuid; v_acad uuid; v_base text; v_slug text; v_n int := 1; v_outra text;
begin
  if v_uid is null then raise exception 'Entre primeiro.'; end if;
  if length(v_nome) < 3 or length(v_nome) > 80 then raise exception 'Digite o nome da academia (de 3 a 80 letras).'; end if;
  if length(v_cid) < 2 or length(v_cid) > 60 then raise exception 'Digite a cidade.'; end if;
  if length(v_zap) < 10 or length(v_zap) > 13 then raise exception 'Digite o WhatsApp com DDD.'; end if;
  if v_tipo not in ('academia','projeto_social') then raise exception 'Escolha academia ou projeto social.'; end if;

  -- um pedido por vez da mesma pessoa (evita criar duas com dois toques)
  perform pg_advisory_xact_lock(hashtext('criar_minha_academia:' || v_uid::text));
  if exists (select 1 from academias where criada_por = v_uid and status <> 'ativa') then
    raise exception 'Você já tem uma academia em teste. Fale com o suporte para abrir outra.';
  end if;
  select a.nome into v_outra
    from membros m join perfis p on p.id = m.perfil_id join academias a on a.id = m.academia_id
   where p.user_id = v_uid and m.papel = 'admin' and m.ativo
   limit 1;
  if v_outra is not null then
    raise exception 'Você já é admin da academia %. Para abrir outra, fale com o suporte.', v_outra;
  end if;

  -- cadastro de quem está criando (se ainda não tiver)
  select email, coalesce(raw_user_meta_data, '{}'::jsonb) into v_email, v_meta from auth.users where id = v_uid;
  select id into v_perfil from perfis where user_id = v_uid limit 1;
  if v_perfil is null then
    insert into perfis (nome, email, telefone, user_id, trocar_senha)
    values (coalesce(nullif(btrim(v_meta->>'full_name'), ''), nullif(btrim(v_meta->>'name'), ''), nullif(split_part(coalesce(v_email, ''), '@', 1), ''), 'Admin'),
            v_email, v_zap, v_uid, false)
    returning id into v_perfil;
  end if;

  -- endereço no site: nome sem acento, só letras, números e hífen
  v_base := lower(translate(v_nome,
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'));
  v_base := btrim(left(btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-'), 40), '-');
  if v_base = '' then v_base := 'academia'; end if;
  if v_base in ('abrir','api','app','auth','comecar','conheca','convite','demo','login','master','minha-conta',
                'novidades','placar','planos','privacidade','status','termos') then
    v_base := v_base || '-academia';
  end if;
  v_slug := v_base;
  while exists (select 1 from academias where slug = v_slug) loop
    v_n := v_n + 1; v_slug := v_base || '-' || v_n;
  end loop;

  insert into academias (nome, slug, cidade, whatsapp, tipo, plano, status, teste_ate, criada_por, no_diretorio, cores)
  values (v_nome, v_slug, v_cid, v_zap, v_tipo, 'completo', 'teste', v_hoje + 14, v_uid, false, '{"primaria":"#7c3aed"}'::jsonb)
  returning id into v_acad;
  insert into membros (academia_id, perfil_id, papel) values (v_acad, v_perfil, 'admin');

  if p_modalidade is not null and length(btrim(coalesce(p_modalidade->>'nome', ''))) > 0 then
    insert into modalidades (academia_id, nome, icone, cor, graduacoes, cores_graduacoes, ordem)
    values (v_acad, left(btrim(p_modalidade->>'nome'), 40), left(p_modalidade->>'icone', 8), left(p_modalidade->>'cor', 20),
            case when jsonb_typeof(p_modalidade->'graduacoes') = 'array' then array(select left(x, 40) from jsonb_array_elements_text(p_modalidade->'graduacoes') x limit 20) end,
            case when jsonb_typeof(p_modalidade->'cores') = 'array' then array(select left(x, 20) from jsonb_array_elements_text(p_modalidade->'cores') x limit 20) end,
            1);
  end if;

  -- avisa o master
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_acad, p.id, 'nova_academia', '🆕 Academia nova em teste: ' || v_nome,
         v_cid || ' · WhatsApp ' || v_zap || coalesce(' · ' || v_email, '') || ' · teste até ' || to_char(v_hoje + 14, 'DD/MM'),
         '/master/academias/' || v_acad
    from masters ms join perfis p on p.user_id = ms.user_id;

  return v_slug;
end $$;
revoke execute on function criar_minha_academia(text, text, text, text, jsonb) from public, anon;
grant execute on function criar_minha_academia(text, text, text, text, jsonb) to authenticated;


-- ---------- 4. O MASTER DECIDE ----------
-- p_acao: 'aprovar' (com plano e valor), 'mais7' ou 'pausar'
create or replace function decidir_teste(p_academia uuid, p_acao text, p_plano text default null,
  p_valor numeric default null, p_dia int default 10) returns text
language plpgsql security definer set search_path = public as $$
declare a record; v_ate date; v_tit text; v_txt text;
begin
  if not sou_master() then raise exception 'Só o master.'; end if;
  select * into a from academias where id = p_academia;
  if a.id is null then raise exception 'Academia não encontrada.'; end if;

  if p_acao = 'aprovar' then
    if coalesce(p_plano, '') not in ('base','completo','social') then raise exception 'Escolha o plano (Básico, Completo ou Projeto social).'; end if;
    update academias set status = 'ativa', teste_ate = null, plano = p_plano, no_diretorio = true where id = p_academia;
    if coalesce(p_valor, 0) > 0 then
      insert into plataforma_contratos (academia_id, valor_mensal, dia_vencimento, ativo)
      values (p_academia, p_valor, least(greatest(coalesce(p_dia, 10), 1), 28), true)
      on conflict (academia_id) do update set valor_mensal = excluded.valor_mensal, dia_vencimento = excluded.dia_vencimento, ativo = true;
    end if;
    v_tit := '✅ Sua academia foi liberada!';
    v_txt := 'Pronto: ' || a.nome || ' está liberada. Pode usar à vontade.';
  elsif p_acao = 'mais7' then
    v_ate := greatest(coalesce(a.teste_ate, hoje_br()), hoje_br()) + 7;   -- vencido: conta de hoje
    update academias set status = 'teste', teste_ate = v_ate where id = p_academia;
    v_tit := '🎁 Mais 7 dias de teste';
    v_txt := 'Seu teste grátis vai até ' || to_char(v_ate, 'DD/MM') || '.';
  elsif p_acao = 'pausar' then
    update academias set status = 'pausada' where id = p_academia;
    v_tit := '⏸️ Academia pausada';
    v_txt := 'O app ficou só para consulta. Fale com o suporte para voltar.';
  else
    raise exception 'Ação inválida.';
  end if;

  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select p_academia, m.perfil_id, 'teste', v_tit, v_txt, '/'
    from membros m where m.academia_id = p_academia and m.papel = 'admin' and m.ativo;
  return v_tit;
end $$;
revoke execute on function decidir_teste(uuid, text, text, numeric, int) from public, anon;
grant execute on function decidir_teste(uuid, text, text, numeric, int) to authenticated;

-- Quando o prazo passa, a academia vira "aguardando" (o app já trava pela data; isto só deixa a lista do master em dia)
create or replace function encerrar_testes() returns int
language sql security definer set search_path = public as $$
  with x as (update academias set status = 'aguardando' where status = 'teste' and teste_ate < hoje_br() returning 1)
  select count(*)::int from x;
$$;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('encerrar-testes', '15 3 * * *', 'select encerrar_testes()');
  end if;
exception when others then
  raise notice 'Fim dos testes não agendado: %', sqlerrm;
end $$;


-- ---------- 5. DIRETÓRIO: SÓ ACADEMIAS LIBERADAS ----------
create or replace view diretorio_academias as
select id, slug, dominio, nome, slogan, logo_url, cores, cidade,
       latitude, longitude, maps_url, whatsapp, instagram,
       (select array_agg(nome order by ordem) from modalidades
         where academia_id = academias.id and ativa) as modalidades,
       coalesce(demonstracao, false) as demonstracao, tipo, endereco
from academias
where ativa and no_diretorio and status = 'ativa';
grant select on diretorio_academias to anon, authenticated;


insert into versoes_banco (versao) values (34) on conflict do nothing;


-- #####################################################################
-- PARTE 30I — ATUALIZAÇÃO 35
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 35
-- • Convite por link também para o responsável (pai/mãe entra com o Google e vê os filhos)
-- • Banco de treinos e jogos (o MA já traz uma lista; cada academia soma os dela)
-- • Feed: fotos marcadas como públicas aparecem na galeria da página da academia
-- • Depoimentos de alunos (o admin aprova o que aparece na página)
-- • Registro de quem abriu dados sensíveis (ficha de saúde)
-- • Pix automático (Mercado Pago): a mensalidade dá baixa sozinha quando o aluno paga
-- • "Quem ainda não deu ciente" com o WhatsApp de quem falta
-- • Trocar de academia: logo e cor das outras academias
-- • Backup automático toda semana (guardado no Supabase, as 8 últimas semanas)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 34) then
    raise exception 'Rode antes o ATUALIZAR-34.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. CONVITE TAMBÉM PARA O RESPONSÁVEL ----------
-- O perfil pode ser da equipe/aluno da academia ou responsável por um aluno dela.
create or replace function perfil_da_academia(p_perfil uuid, p_academia uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where perfil_id = p_perfil and academia_id = p_academia)
      or exists (select 1 from responsaveis r join membros m on m.perfil_id = r.dependente_id
                  where r.responsavel_id = p_perfil and m.academia_id = p_academia);
$$;

create or replace function criar_convite(p_perfil uuid, p_academia uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_cod text; v_eu uuid;
begin
  if not (sou_equipe(p_academia) and perfil_da_academia(p_perfil, p_academia)) then
    raise exception 'Sem permissão.';
  end if;
  if exists (select 1 from perfis where id = p_perfil and user_id is not null) then
    raise exception 'Essa pessoa já tem login.';
  end if;
  select codigo into v_cod from convites
   where perfil_id = p_perfil and academia_id = p_academia and usado_em is null and expira_em > now()
   order by criado_em desc limit 1;
  if v_cod is not null then return v_cod; end if;
  select id into v_eu from perfis where user_id = auth.uid() limit 1;
  loop
    v_cod := (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
                from generate_series(1, 8));
    exit when not exists (select 1 from convites where codigo = v_cod);
  end loop;
  insert into convites (codigo, perfil_id, academia_id, criado_por) values (v_cod, p_perfil, p_academia, v_eu);
  return v_cod;
end $$;

create or replace function ver_convite(p_codigo text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'nome', pf.nome, 'academia', a.nome, 'slug', a.slug, 'logo', a.logo_url, 'cor', a.cores->>'primaria',
           'papeis', coalesce((select array_agg(distinct m.papel) from membros m where m.perfil_id = c.perfil_id and m.academia_id = c.academia_id), '{}')
                     || case when exists (select 1 from responsaveis r where r.responsavel_id = c.perfil_id) then array['responsavel'] else '{}'::text[] end,
           'dependentes', (select array_agg(split_part(d.nome, ' ', 1) order by d.nome) from responsaveis r join perfis d on d.id = r.dependente_id
                            join membros m on m.perfil_id = d.id and m.academia_id = c.academia_id where r.responsavel_id = c.perfil_id),
           'valido', c.usado_em is null and c.expira_em > now() and pf.user_id is null,
           'usado', c.usado_em is not null or pf.user_id is not null)
    from convites c
    join perfis pf on pf.id = c.perfil_id
    join academias a on a.id = c.academia_id
   where c.codigo = upper(trim(p_codigo));
$$;
grant execute on function ver_convite(text) to anon, authenticated;
grant execute on function criar_convite(uuid, uuid) to authenticated;


-- ---------- 2. BANCO DE TREINOS E JOGOS ----------
create table if not exists treinos_banco (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid references academias(id) on delete cascade,   -- vazio = do MA (todas as academias veem)
  titulo      text not null,
  tipo        text not null default 'Drill',      -- Aquecimento, Jogo, Drill, Técnica, Físico, Volta à calma
  publico     text not null default 'todos' check (publico in ('kids','adulto','todos')),
  modalidade  text,                                 -- vazio = serve para qualquer arte
  minutos     int default 10,
  descricao   text,
  material    text,
  criado_por  uuid references membros(id) on delete set null,
  criado_em   timestamptz default now()
);
create index if not exists ix_treinos_banco on treinos_banco (academia_id);
alter table treinos_banco enable row level security;
drop policy if exists ver on treinos_banco; drop policy if exists gerir on treinos_banco;
create policy ver on treinos_banco for select using (academia_id is null or sou_equipe(academia_id));
create policy gerir on treinos_banco for all using (academia_id is not null and sou_equipe(academia_id))
  with check (academia_id is not null and sou_equipe(academia_id));
grant select, insert, update, delete on treinos_banco to authenticated;

insert into treinos_banco (titulo, tipo, publico, modalidade, minutos, descricao, material)
select x.* from (values
  -- Aquecimento
  ('Pega-pega do jacaré', 'Aquecimento', 'kids', null, 8, 'Todos andam de quatro apoios; o "jacaré" pega pelo tornozelo. Quem é pego vira jacaré também.', null),
  ('Corrida com comandos', 'Aquecimento', 'todos', null, 8, 'Correm em volta do tatame. No apito: rolamento, sentar e levantar, deslocar de costas, pular.', 'Apito'),
  ('Fuga de quadril em fila', 'Aquecimento', 'todos', 'Jiu-jitsu', 6, 'Ida e volta de fuga de quadril (camarão) dos dois lados, depois com ponte.', null),
  ('Taiso com rolamentos', 'Aquecimento', 'todos', 'Judô', 10, 'Mae ukemi, ushiro ukemi, yoko ukemi e zenpo kaiten em fila, 3 idas de cada.', null),
  ('Coelhinho e canguru', 'Aquecimento', 'kids', null, 5, 'Saltos com os dois pés (coelho) e saltos longos (canguru) atravessando o tatame.', null),
  -- Jogos
  ('Rei do tatame', 'Jogo', 'kids', null, 10, 'Dois no centro de joelhos; quem tirar o outro da área ou deixar de costas fica. Vale só empurrar e puxar.', null),
  ('Pega a faixa', 'Jogo', 'kids', null, 8, 'Cada um prende uma ponta da faixa na cintura, como rabo. Ganha quem pegar mais rabos sem perder o seu.', 'Faixas'),
  ('Tartaruga', 'Jogo', 'kids', null, 8, 'Um fica de quatro apoios (tartaruga), o outro tenta virá-lo de costas em 30 s. Troca.', null),
  ('Estátua do judoca', 'Jogo', 'kids', 'Judô', 6, 'Música toca, todos andam; quando para, ficam na base (shizentai). Quem cair sai da rodada.', 'Música'),
  ('Batata quente com bola', 'Jogo', 'kids', null, 6, 'Roda sentada passando a bola. Quem estiver com ela quando o professor bater palma faz 5 polichinelos.', 'Bola'),
  ('Cabo de guerra de faixa', 'Jogo', 'todos', null, 6, 'Duplas puxam a faixa pela gola/pegada. Treina pegada e base.', 'Faixas'),
  ('Raposa e as galinhas', 'Jogo', 'kids', null, 8, 'Uma raposa de joelhos tenta tocar as galinhas que atravessam o tatame de joelhos. Quem é tocado vira raposa.', null),
  -- Drills
  ('Uchikomi em sequência', 'Drill', 'todos', 'Judô', 12, '3 séries de 20 entradas da técnica do dia, trocando a cada série. Foco no kuzushi.', null),
  ('Uchikomi em movimento', 'Drill', 'adulto', 'Judô', 10, 'Uke caminha (frente/trás/lado) e tori entra no tempo certo, sem projetar.', null),
  ('Nage-komi', 'Drill', 'adulto', 'Judô', 12, 'Projeção completa com queda, 5 de cada lado por dupla. Usar crash pad se tiver.', 'Crash pad'),
  ('Passagem de guarda em tempo', 'Drill', 'adulto', 'Jiu-jitsu', 12, 'Um passa, o outro só defende por 45 s. Troca. Depois os dois livres.', 'Cronômetro'),
  ('Raspagem da guarda fechada', 'Drill', 'todos', 'Jiu-jitsu', 10, '10 raspagens de tesoura e 10 de pêndulo para cada lado, devagar e depois rápido.', null),
  ('Sombra de combinações', 'Drill', 'todos', 'Muay Thai', 10, '3 rounds de 2 min: jab-direto-chute, joelhada no clinch, defesa e contra.', 'Cronômetro'),
  ('Chutes no aparador', 'Drill', 'todos', 'Taekwondo', 10, 'Dollyo chagi e bandal chagi alternando, 20 de cada perna, depois em velocidade.', 'Aparador'),
  ('Pegada (kumikata)', 'Drill', 'todos', 'Judô', 8, 'Rounds de 1 min só de briga de pegada: quem conseguir a pegada dominante marca ponto.', null),
  -- Técnica e situações
  ('Situação: saída da montada', 'Técnica', 'todos', 'Jiu-jitsu', 15, 'Por baixo da montada: upa e cotovelo-joelho. Rounds de 1 min começando da posição.', null),
  ('Situação: ne-waza do judô', 'Técnica', 'todos', 'Judô', 15, 'Começa na tartaruga: um tenta virar para osaekomi, o outro defende. 1 min cada.', null),
  ('Kata do dia', 'Técnica', 'todos', 'Judô', 10, 'Revisar 1 grupo do Nage-no-kata ou do Gokyo, explicando o nome de cada técnica.', null),
  -- Físico
  ('Circuito de 30 s', 'Físico', 'adulto', null, 12, 'Burpee, agachamento, prancha, polichinelo e abdominal: 30 s cada, 30 s de descanso, 3 voltas.', 'Cronômetro'),
  ('Subida na faixa', 'Físico', 'adulto', null, 8, 'Puxar o parceiro pela faixa deitado no chão; depois subir sentado puxando a faixa presa.', 'Faixas'),
  ('Carregar o parceiro', 'Físico', 'adulto', null, 6, 'Duplas de peso parecido: cavalinho, nas costas e no ombro, atravessando o tatame.', null),
  -- Randori / rola
  ('Randori em rodízio', 'Randori', 'adulto', 'Judô', 15, '5 rounds de 3 min, trocando de parceiro. Quem descansa conta as projeções.', 'Cronômetro'),
  ('Randori kids com regras', 'Randori', 'kids', 'Judô', 10, 'Rounds de 1 min, só de joelhos ou com pegada definida. Segurança: ninguém cai de cabeça.', 'Cronômetro'),
  ('Rola específico', 'Randori', 'adulto', 'Jiu-jitsu', 15, 'Começa de uma posição (guarda, meia, costas). Quem sair da posição ou finalizar ganha.', 'Cronômetro'),
  -- Volta à calma
  ('Alongamento em roda', 'Volta à calma', 'todos', null, 5, 'Alongamento guiado e respiração. Professor fala o destaque da aula.', null),
  ('Saudação e recado', 'Volta à calma', 'todos', null, 3, 'Fila por graduação, saudação, recados e o "Oss" final.', null)
) as x(titulo, tipo, publico, modalidade, minutos, descricao, material)
where not exists (select 1 from treinos_banco b where b.academia_id is null and b.titulo = x.titulo);


-- ---------- 3. GALERIA PÚBLICA (FOTOS DO FEED) ----------
alter table posts add column if not exists publico boolean not null default false;


-- ---------- 4. DEPOIMENTOS ----------
create table if not exists depoimentos (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references academias(id) on delete cascade,
  membro_id   uuid references membros(id) on delete set null,
  nome        text not null,
  texto       text not null check (length(texto) between 10 and 600),
  nota        int check (nota between 1 and 5),
  aprovado    boolean not null default false,
  criado_em   timestamptz default now()
);
create index if not exists ix_depoimentos on depoimentos (academia_id, aprovado);
alter table depoimentos enable row level security;
drop policy if exists ver on depoimentos; drop policy if exists escrever on depoimentos;
drop policy if exists gerir on depoimentos; drop policy if exists apagar on depoimentos;
create policy ver on depoimentos for select using (aprovado or sou_equipe(academia_id) or membro_id in (select meus_membros()));
create policy escrever on depoimentos for insert with check (membro_id in (select meus_membros()) and not aprovado);
create policy gerir on depoimentos for update using (sou_admin(academia_id)) with check (sou_admin(academia_id));
create policy apagar on depoimentos for delete using (sou_admin(academia_id) or membro_id in (select meus_membros()));
grant select on depoimentos to anon;
grant select, insert, update, delete on depoimentos to authenticated;


-- ---------- 5. QUEM ABRIU DADOS SENSÍVEIS ----------
create table if not exists acessos_sensiveis (
  id          bigint generated always as identity primary key,
  academia_id uuid references academias(id) on delete cascade,
  perfil_id   uuid references perfis(id) on delete cascade,   -- de quem é o dado
  quem        uuid,                                           -- auth.users.id de quem abriu
  quem_nome   text,
  oque        text not null,                                  -- 'ficha de saúde', 'documentos'...
  em          timestamptz default now()
);
create index if not exists ix_acessos_sensiveis on acessos_sensiveis (academia_id, em desc);
alter table acessos_sensiveis enable row level security;
drop policy if exists ver on acessos_sensiveis;
create policy ver on acessos_sensiveis for select using (sou_admin(academia_id) or perfil_id in (select meus_perfis()));
grant select on acessos_sensiveis to authenticated;

-- Só registra quando é outra pessoa (a equipe) abrindo; no máximo 1 por hora por pessoa/dado
create or replace function registrar_acesso(p_academia uuid, p_perfil uuid, p_oque text) returns void
language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  if auth.uid() is null or p_perfil in (select meus_perfis()) then return; end if;
  if exists (select 1 from acessos_sensiveis where quem = auth.uid() and perfil_id = p_perfil and oque = p_oque and em > now() - interval '1 hour') then return; end if;
  select nome into v_nome from perfis where user_id = auth.uid() limit 1;
  insert into acessos_sensiveis (academia_id, perfil_id, quem, quem_nome, oque) values (p_academia, p_perfil, auth.uid(), v_nome, left(p_oque, 60));
end $$;
grant execute on function registrar_acesso(uuid, uuid, text) to authenticated;


-- ---------- 6. PIX AUTOMÁTICO (MERCADO PAGO) ----------
-- O token fica numa tabela que o app não lê (só o servidor); o admin só grava ou apaga.
create table if not exists pix_integracoes (
  academia_id   uuid primary key references academias(id) on delete cascade,
  provedor      text not null default 'mercadopago',
  token         text not null,
  ativo         boolean not null default true,
  atualizado_em timestamptz default now()
);
alter table pix_integracoes enable row level security;   -- sem regras: ninguém lê pelo app
revoke all on pix_integracoes from anon, authenticated;

alter table cobrancas add column if not exists pix_id     text;   -- id do pagamento no Mercado Pago
alter table cobrancas add column if not exists pix_copia  text;   -- copia e cola gerado
alter table cobrancas add column if not exists pix_expira timestamptz;

create or replace function salvar_pix_automatico(p_academia uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not sou_admin(p_academia) then raise exception 'Só o admin.'; end if;
  if coalesce(trim(p_token), '') = '' then
    delete from pix_integracoes where academia_id = p_academia;
    return false;
  end if;
  if trim(p_token) !~ '^(APP_USR|TEST)-' then raise exception 'Esse não parece um Access Token do Mercado Pago (começa com APP_USR-).'; end if;
  insert into pix_integracoes (academia_id, token, ativo, atualizado_em) values (p_academia, trim(p_token), true, now())
  on conflict (academia_id) do update set token = excluded.token, ativo = true, atualizado_em = now();
  return true;
end $$;
create or replace function pix_automatico_ativo(p_academia uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ativo', coalesce(bool_or(ativo), false), 'teste', coalesce(bool_or(token like 'TEST-%'), false), 'desde', max(atualizado_em))
    from pix_integracoes where academia_id = p_academia and participo(p_academia);
$$;
grant execute on function salvar_pix_automatico(uuid, text), pix_automatico_ativo(uuid) to authenticated;


-- ---------- 7. CIENTE: QUEM FALTA, COM O WHATSAPP ----------
drop function if exists leitura_aviso(uuid);
create or replace function leitura_aviso(p_aviso uuid)
returns table (perfil_id uuid, nome text, leu boolean, lido_em timestamptz, telefone text, responsavel text)
language sql stable security definer set search_path = public as $$
  with a as (select * from avisos where id = p_aviso and sou_equipe(academia_id)),
  alvo as (
    select distinct m.perfil_id
      from a join membros m on m.academia_id = a.academia_id and m.ativo and m.papel = 'aluno'
     where a.escopo in ('geral', 'dia')
        or (a.escopo = 'turma' and exists (select 1 from matriculas mt where mt.membro_id = m.id and mt.turma_id = a.turma_id and mt.status = 'ativa'))
        or (a.escopo = 'modalidade' and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                                                 where mt.membro_id = m.id and mt.status = 'ativa' and t.modalidade_id = a.modalidade_id))
  )
  select al.perfil_id, nome_curto(al.perfil_id),
         exists (select 1 from avisos_lidos l where l.aviso_id = p_aviso and (l.perfil_id = al.perfil_id
                   or l.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.perfil_id))),
         (select min(l.lido_em) from avisos_lidos l where l.aviso_id = p_aviso and (l.perfil_id = al.perfil_id
                   or l.perfil_id in (select r.responsavel_id from responsaveis r where r.dependente_id = al.perfil_id))),
         -- o WhatsApp de quem precisa ler: o responsável principal (se tiver) ou o próprio aluno
         coalesce((select rp.telefone from responsaveis r join perfis rp on rp.id = r.responsavel_id
                    where r.dependente_id = al.perfil_id and rp.telefone is not null order by r.principal desc nulls last limit 1),
                  (select telefone from perfis where id = al.perfil_id)),
         (select split_part(rp.nome, ' ', 1) from responsaveis r join perfis rp on rp.id = r.responsavel_id
           where r.dependente_id = al.perfil_id order by r.principal desc nulls last limit 1)
    from alvo al
   order by 3, 2;
$$;
grant execute on function leitura_aviso(uuid) to authenticated;


-- ---------- 7b. BACKUP AUTOMÁTICO SEMANAL ----------
-- Espaço só do servidor (sem regras de acesso): o admin baixa pelo app, com link que vale 1 hora.
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;


-- ---------- 8. TROCAR DE ACADEMIA: LOGO E COR DAS OUTRAS ----------
create or replace function contexto_app(p_academia uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with eu as (
    select p.* from perfis p where p.user_id = auth.uid() limit 1
  ),
  deps as (
    select r.dependente_id from responsaveis r where r.responsavel_id = (select id from eu)
  )
  select jsonb_build_object(
    'perfil', (select to_jsonb(eu) from eu),
    'master', sou_master(),
    'meus', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'papel', m.papel, 'perfil_id', m.perfil_id))
                        from membros m where m.academia_id = p_academia and m.ativo and m.perfil_id = (select id from eu)), '[]'::jsonb),
    'dependentes', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'papel', m.papel, 'perfil_id', m.perfil_id,
                                'nome', pf.nome, 'apelido', pf.apelido, 'foto_url', pf.foto_url))
                        from membros m join perfis pf on pf.id = m.perfil_id
                       where m.academia_id = p_academia and m.ativo and m.perfil_id in (select dependente_id from deps)), '[]'::jsonb),
    'outras', coalesce((select jsonb_agg(distinct jsonb_build_object('slug', a.slug, 'nome', a.nome, 'logo', a.logo_url, 'cor', a.cores->>'primaria'))
                        from membros m join academias a on a.id = m.academia_id
                       where m.ativo and a.id <> p_academia and a.ativa
                         and (m.perfil_id = (select id from eu) or m.perfil_id in (select dependente_id from deps))), '[]'::jsonb),
    'nao_lidas', (select count(*) from notificacoes n where n.perfil_id in (select meus_perfis()) and not n.lida)
  )
  where auth.uid() is not null;
$$;


insert into versoes_banco (versao) values (35) on conflict do nothing;


-- #####################################################################
-- PARTE 30J — ATUALIZAÇÃO 36
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 36
-- • Faixas prontas por arte: 2ª cor (listra, ponta, coral), dan por faixa e jeito dos graus por modalidade
-- • Comemorações: no próximo login o aluno vê "Parabéns!" (grau, faixa nova, medalha, 50/100 treinos)
--   + aviso no celular quando o professor lança a medalha do campeonato
-- • Retrospectiva "Seu ano no tatame" e números do cartão de atleta
-- • Painel do dono com gráficos (alunos, entradas e saídas, receita, presença, horários)
-- • Cadastro geral: todo mundo que já passou pela academia (alunos, ex-alunos, equipe e responsáveis)
-- • Início da equipe numa consulta só (abre mais rápido no 4G)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 35) then
    raise exception 'Rode antes o ATUALIZAR-35.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. FAIXAS POR MODALIDADE ----------
-- faixas_info: uma entrada por faixa (na mesma ordem de graduacoes):
--   {"cor2": "#fff", "padrao": "blocos", "dan": [6, 8], "palavra": "dan", "graus": 6, "opcional": true}
alter table modalidades add column if not exists estilo_grau text;
alter table modalidades add column if not exists faixas_info jsonb default '[]'::jsonb;
do $$ begin
  alter table modalidades add constraint modalidades_estilo_grau_ck
    check (estilo_grau is null or estilo_grau in ('barra','branco','colorido','prajied','nenhum'));
exception when duplicate_object then null; end $$;


-- ---------- 2. COMEMORAÇÕES (aparecem no próximo login) ----------
create table if not exists comemoracoes (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid references academias(id) on delete cascade,
  perfil_id   uuid not null references perfis(id) on delete cascade,   -- quem vê (aluno ou responsável)
  membro_id   uuid references membros(id) on delete cascade,           -- de quem é a conquista
  tipo        text not null check (tipo in ('grau','faixa','medalha','marco')),
  titulo      text not null,
  texto       text,
  dados       jsonb default '{}'::jsonb,
  criada_em   timestamptz default now(),
  vista_em    timestamptz
);
create index if not exists ix_comemoracoes_perfil on comemoracoes (perfil_id, vista_em, criada_em desc);
create index if not exists ix_comemoracoes_membro on comemoracoes (membro_id, tipo);
alter table comemoracoes enable row level security;
drop policy if exists minhas on comemoracoes;
create policy minhas on comemoracoes for select using (perfil_id in (select meus_perfis()));
drop policy if exists marcar_vista on comemoracoes;
create policy marcar_vista on comemoracoes for update using (perfil_id in (select meus_perfis()));
drop policy if exists equipe_ve on comemoracoes;
create policy equipe_ve on comemoracoes for select using (sou_equipe(academia_id));
grant select, update on comemoracoes to authenticated;

-- Faixa nova ou grau novo
create or replace function comemorar_graduacao() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_acad uuid; v_pid uuid; v_nome text; v_mod text; v_grads text[]; v_cores text[]; v_infos jsonb;
  v_pos int; v_cor text; v_info jsonb; v_ant text; v_tipo text; v_unid text;
begin
  -- não comemora importação de planilha, faixa informada no cadastro nem lançamento antigo
  if coalesce(new.observacao, '') ilike any (array['%importad%', '%informada no cadastro%']) then return new; end if;
  if new.data < current_date - 7 then return new; end if;
  select m.academia_id, m.perfil_id into v_acad, v_pid from membros m where m.id = new.membro_id;
  select mo.nome, mo.graduacoes, mo.cores_graduacoes, coalesce(mo.faixas_info, '[]'::jsonb)
    into v_mod, v_grads, v_cores, v_infos from modalidades mo where mo.id = new.modalidade_id;
  v_pos := array_position(v_grads, new.faixa);
  v_cor := case when v_pos is null then null else v_cores[v_pos] end;
  v_info := case when v_pos is null then null else v_infos -> (v_pos - 1) end;
  select g.faixa into v_ant from graduacoes g
   where g.membro_id = new.membro_id and g.modalidade_id = new.modalidade_id and g.id <> new.id and g.data <= new.data
   order by g.data desc limit 1;
  v_tipo := case when v_ant is not null and lower(v_ant) = lower(new.faixa) and coalesce(new.grau, 0) > 0 then 'grau' else 'faixa' end;
  v_unid := case when v_info ? 'dan' or (v_pos is not null and v_pos = array_length(v_grads, 1) and not exists (select 1 from jsonb_array_elements(v_infos) e where e ? 'dan'))
                 then coalesce(v_info ->> 'palavra', 'dan') else 'grau' end;
  v_nome := nome_curto(v_pid);
  insert into comemoracoes (academia_id, perfil_id, membro_id, tipo, titulo, texto, dados)
  select v_acad, d.pid, new.membro_id, v_tipo,
         case when v_tipo = 'grau'
              then '🎉 ' || case when d.pid = v_pid then 'Parabéns' else 'Parabéns, ' || v_nome end || '! ' || new.grau || 'º ' || v_unid
              else '🥋 ' || case when d.pid = v_pid then 'Faixa nova' else v_nome || ' tem faixa nova' end || ': ' || lower(new.faixa) || '!' end,
         case when v_tipo = 'grau' then 'Mais um passo na faixa ' || lower(new.faixa) || coalesce(' de ' || v_mod, '') || '. Muito treino até aqui!'
              else coalesce(v_mod || ' · ', '') || 'Todo o esforço no tatame virou faixa. Bora pro próximo passo! 💪' end,
         jsonb_build_object('faixa', new.faixa, 'grau', coalesce(new.grau, 0), 'cor', v_cor, 'cor2', v_info ->> 'cor2', 'padrao', v_info ->> 'padrao',
                            'modalidade', v_mod, 'data', new.data, 'nome', v_nome, 'eu', d.pid = v_pid, 'unidade', v_unid)
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_comemorar_graduacao on graduacoes;
create trigger trg_comemorar_graduacao after insert on graduacoes for each row execute function comemorar_graduacao();

-- Medalha no campeonato: comemoração no próximo login + aviso no celular (aluno e responsáveis)
create or replace function comemorar_medalha() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_acad uuid; v_pid uuid; v_nome text; v_ev text; v_emoji text;
begin
  if new.resultado is null or new.resultado not in ('ouro','prata','bronze') then return new; end if;
  if tg_op = 'UPDATE' and old.resultado is not distinct from new.resultado then return new; end if;
  -- trocou e voltou: não comemora a mesma medalha duas vezes
  if exists (select 1 from comemoracoes c where c.tipo = 'medalha' and c.membro_id = new.membro_id
              and c.dados ->> 'inscricao' = new.id::text and c.dados ->> 'resultado' = new.resultado) then return new; end if;
  select m.academia_id, m.perfil_id into v_acad, v_pid from membros m where m.id = new.membro_id;
  -- resultado de campeonato antigo (lançado depois, ou importado): não comemora
  if exists (select 1 from eventos e where e.id = new.evento_id and e.inicio < now() - interval '30 days') then return new; end if;
  select e.titulo into v_ev from eventos e where e.id = new.evento_id;
  v_emoji := case new.resultado when 'ouro' then '🥇' when 'prata' then '🥈' else '🥉' end;
  v_nome := nome_curto(v_pid);
  insert into comemoracoes (academia_id, perfil_id, membro_id, tipo, titulo, texto, dados)
  select v_acad, d.pid, new.membro_id, 'medalha',
         v_emoji || ' ' || case when d.pid = v_pid then 'Medalha de ' || new.resultado || '!' else v_nome || ' é medalha de ' || new.resultado || '!' end,
         coalesce(v_ev, 'Campeonato') || coalesce(' · ' || new.categoria_peso, '') || '. Orgulho da equipe!',
         jsonb_build_object('resultado', new.resultado, 'evento', v_ev, 'categoria', new.categoria_peso, 'inscricao', new.id, 'nome', v_nome, 'eu', d.pid = v_pid)
    from perfis_do_aluno(new.membro_id) d(pid);
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select v_acad, d.pid, 'medalha',
         v_emoji || ' Parabéns' || case when d.pid = v_pid then '' else ', ' || v_nome end || '! Medalha de ' || new.resultado,
         coalesce(v_ev, 'Campeonato') || coalesce(' · ' || new.categoria_peso, '') || '. Orgulho da equipe! 💪', '/meu'
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_comemorar_medalha on inscricoes_evento;
create trigger trg_comemorar_medalha after insert or update of resultado on inscricoes_evento
  for each row execute function comemorar_medalha();

-- Marcos de treino: 10, 25, 50, 100... (só para presença recente, não para histórico importado)
create or replace function comemorar_marco() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_total int; v_acad uuid; v_pid uuid; v_nome text; v_dia date;
begin
  select a.data into v_dia from aulas a where a.id = new.aula_id;
  if v_dia is null or v_dia < current_date - 3 then return new; end if;
  select count(*) into v_total from presencas p where p.membro_id = new.membro_id;
  if v_total not in (10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000) then return new; end if;
  if exists (select 1 from comemoracoes c where c.membro_id = new.membro_id and c.tipo = 'marco' and c.dados ->> 'treinos' = v_total::text) then return new; end if;
  select m.academia_id, m.perfil_id into v_acad, v_pid from membros m where m.id = new.membro_id;
  v_nome := nome_curto(v_pid);
  insert into comemoracoes (academia_id, perfil_id, membro_id, tipo, titulo, texto, dados)
  select v_acad, d.pid, new.membro_id, 'marco',
         '🔥 ' || v_total || ' treinos' || case when d.pid = v_pid then '!' else ' de ' || v_nome || '!' end,
         case when v_total >= 100 then 'Isso é dedicação de verdade. A equipe toda vê!' else 'Constância é o segredo. Continue assim!' end,
         jsonb_build_object('treinos', v_total, 'nome', v_nome, 'eu', d.pid = v_pid)
    from perfis_do_aluno(new.membro_id) d(pid);
  return new;
end $$;
drop trigger if exists trg_comemorar_marco on presencas;
create trigger trg_comemorar_marco after insert on presencas for each row execute function comemorar_marco();


-- ---------- 3. RETROSPECTIVA "SEU ANO NO TATAME" (e números do cartão de atleta) ----------
-- p_ano vazio = a vida toda na academia (cartão de atleta)
create or replace function retrospectiva(p_membro uuid, p_ano int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_de date; v_ate date; v_res jsonb;
begin
  if not vejo_aluno(p_membro) then raise exception 'Sem permissão para ver este aluno.'; end if;
  v_de := case when p_ano is null then date '1900-01-01' else make_date(p_ano, 1, 1) end;
  v_ate := case when p_ano is null then date '2999-12-31' else make_date(p_ano, 12, 31) end;
  with pres as (
    select a.id as aula_id, a.data as dia, a.hora_inicio as ini,
           coalesce(a.hora_fim, a.hora_inicio + interval '1 hour') as fim, a.turma_id as tid
      from presencas p join aulas a on a.id = p.aula_id
     where p.membro_id = p_membro and a.data between v_de and v_ate
  )
  select jsonb_build_object(
    'ano', p_ano,
    'membro_id', m.id, 'nome', pf.nome, 'apelido', pf.apelido, 'foto_url', pf.foto_url,
    'nascimento_ano', extract(year from pf.nascimento)::int, 'desde', m.entrou_em,
    'academia', jsonb_build_object('nome', ac.nome, 'logo_url', ac.logo_url, 'cor', ac.cores ->> 'primaria', 'slug', ac.slug),
    'treinos', (select count(*) from pres),
    'horas', (select coalesce(round(sum(greatest(extract(epoch from (x.fim - x.ini)), 0)) / 3600.0), 0) from pres x),
    'dias', (select count(distinct x.dia) from pres x),
    'mes_forte', (select jsonb_build_object('mes', q.mes, 'treinos', q.n) from
                   (select extract(month from x.dia)::int as mes, count(*) as n from pres x group by 1 order by 2 desc, 1 limit 1) q),
    'dia_semana', (select q.dow from (select extract(dow from x.dia)::int as dow, count(*) as n from pres x group by 1 order by 2 desc, 1 limit 1) q),
    'horario', (select to_char(q.ini, 'HH24:MI') from (select x.ini, count(*) as n from pres x group by 1 order by 2 desc, 1 limit 1) q),
    'turma', (select q.nome from (select t.nome, count(*) as n from pres x join turmas t on t.id = x.tid group by t.nome order by 2 desc, 1 limit 1) q),
    'colega', (select jsonb_build_object('nome', nome_curto(q.perfil_id), 'foto_url', q.foto_url, 'juntos', q.n) from
                (select m2.perfil_id, pf2.foto_url, count(*) as n
                   from pres x join presencas p2 on p2.aula_id = x.aula_id and p2.membro_id <> p_membro
                   join membros m2 on m2.id = p2.membro_id join perfis pf2 on pf2.id = m2.perfil_id
                  group by m2.perfil_id, pf2.foto_url order by 3 desc limit 1) q),
    'semanas_seguidas', (select coalesce(max(q.n), 0) from
                          (select count(*) as n from
                            (select w.semana, w.semana - (row_number() over (order by w.semana))::int * 7 as grupo
                               from (select distinct date_trunc('week', x.dia)::date as semana from pres x) w) z
                           group by z.grupo) q),
    'por_mes', (select jsonb_agg(coalesce(q.n, 0) order by g.mes) from generate_series(1, 12) as g(mes)
                 left join (select extract(month from x.dia)::int as mm, count(*) as n from pres x group by 1) q on q.mm = g.mes),
    'graduacoes', coalesce((select jsonb_agg(jsonb_build_object('faixa', g.faixa, 'grau', g.grau, 'data', g.data, 'modalidade', mo.nome,
                                   'cor', mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)]) order by g.data)
                              from graduacoes g join modalidades mo on mo.id = g.modalidade_id
                             where g.membro_id = p_membro and g.data between v_de and v_ate), '[]'::jsonb),
    'faixa_atual', (select jsonb_build_object('faixa', g.faixa, 'grau', g.grau, 'modalidade', mo.nome, 'data', g.data,
                            'cor', mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)])
                      from graduacoes g join modalidades mo on mo.id = g.modalidade_id
                     where g.membro_id = p_membro order by g.data desc limit 1),
    'medalhas', (select jsonb_build_object('ouro', count(*) filter (where i.resultado = 'ouro'), 'prata', count(*) filter (where i.resultado = 'prata'),
                                           'bronze', count(*) filter (where i.resultado = 'bronze'), 'campeonatos', count(distinct i.evento_id))
                   from inscricoes_evento i join eventos e on e.id = i.evento_id
                  where i.membro_id = p_membro and e.inicio::date between v_de and v_ate and coalesce(i.resultado, '') <> 'nao_compareceu'),
    'campeonatos', coalesce((select jsonb_agg(jsonb_build_object('evento', e.titulo, 'data', e.inicio::date, 'resultado', i.resultado, 'categoria', i.categoria_peso) order by e.inicio)
                               from inscricoes_evento i join eventos e on e.id = i.evento_id
                              where i.membro_id = p_membro and e.inicio::date between v_de and v_ate and coalesce(i.resultado, '') <> 'nao_compareceu'), '[]'::jsonb),
    'categoria', (select jsonb_build_object('classe', c.classe, 'categoria', c.categoria_peso) from atletas_categoria c where c.membro_id = p_membro limit 1)
  ) into v_res
  from membros m join perfis pf on pf.id = m.perfil_id join academias ac on ac.id = m.academia_id
  where m.id = p_membro;
  return v_res;
end $$;
grant execute on function retrospectiva(uuid, int) to authenticated;


-- ---------- 4. PAINEL DO DONO ----------
create or replace function painel_dono(p_academia uuid, p_meses int default 12) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_res jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not (sou_admin(p_academia) or sou_master()) then raise exception 'Só o admin vê o painel.'; end if;
  with meses as (
    select g::date as ini, (g + interval '1 month' - interval '1 day')::date as fim
      from generate_series(date_trunc('month', v_hoje) - make_interval(months => greatest(p_meses, 1) - 1), date_trunc('month', v_hoje), interval '1 month') g
  ),
  al as (select m.* from membros m where m.academia_id = p_academia and m.papel = 'aluno'),
  ult as (
    select distinct on (g.membro_id, g.modalidade_id) g.membro_id, g.modalidade_id, g.faixa
      from graduacoes g join al on al.id = g.membro_id and al.ativo
     order by g.membro_id, g.modalidade_id, g.data desc
  )
  select jsonb_build_object(
    'meses', (select jsonb_agg(jsonb_build_object(
        'mes', to_char(me.ini, 'YYYY-MM'),
        'ativos', (select count(*) from al where al.entrou_em <= me.fim and ((al.saiu_em is null and al.ativo) or al.saiu_em > me.fim)),
        'entraram', (select count(*) from al where al.entrou_em between me.ini and me.fim),
        'sairam', (select count(*) from al where al.saiu_em between me.ini and me.fim),
        'receita', (select coalesce(sum(coalesce(c.valor_pago, c.valor)), 0) from cobrancas c where c.academia_id = p_academia and c.status = 'paga' and c.pago_em between me.ini and me.fim),
        'previsto', (select coalesce(sum(c.valor), 0) from cobrancas c where c.academia_id = p_academia and c.competencia = me.ini and c.status <> 'cancelada'),
        'presencas', (select count(*) from presencas p join aulas a on a.id = p.aula_id join turmas t on t.id = a.turma_id
                       where t.academia_id = p_academia and a.data between me.ini and me.fim)
      ) order by me.ini) from meses me),
    'turmas', coalesce((select jsonb_agg(q order by q.media desc) from (
        select t.nome, mo.cor, (select count(*) from matriculas mt where mt.turma_id = t.id and mt.status = 'ativa') as alunos,
               t.vagas,
               round(avg(coalesce(pc.n, 0)), 1) as media, count(a.id) as aulas
          from turmas t left join modalidades mo on mo.id = t.modalidade_id
          left join aulas a on a.turma_id = t.id and a.data between v_hoje - 30 and v_hoje and a.status <> 'cancelada'
          left join lateral (select count(*) as n from presencas p where p.aula_id = a.id) pc on true
         where t.academia_id = p_academia and t.ativa
         group by t.id, t.nome, mo.cor, t.vagas) q), '[]'::jsonb),
    'horarios', coalesce((select jsonb_agg(q) from (
        select extract(dow from a.data)::int as dow, extract(hour from a.hora_inicio)::int as hora, round(avg(pc.n), 1) as media, count(*) as aulas
          from aulas a join turmas t on t.id = a.turma_id
          join lateral (select count(*) as n from presencas p where p.aula_id = a.id) pc on true
         where t.academia_id = p_academia and a.data between v_hoje - 90 and v_hoje and a.status <> 'cancelada'
         group by 1, 2) q), '[]'::jsonb),
    'faixas', coalesce((select jsonb_agg(q order by q.modalidade, q.pos) from (
        select mo.nome as modalidade, u.faixa, array_position(mo.graduacoes, u.faixa) as pos,
               mo.cores_graduacoes[array_position(mo.graduacoes, u.faixa)] as cor, count(*) as alunos
          from ult u join modalidades mo on mo.id = u.modalidade_id
         group by mo.nome, u.faixa, mo.graduacoes, mo.cores_graduacoes) q), '[]'::jsonb),
    'idades', (select jsonb_build_object(
        'ate6', count(*) filter (where i < 7), 'de7a11', count(*) filter (where i between 7 and 11), 'de12a17', count(*) filter (where i between 12 and 17),
        'de18a29', count(*) filter (where i between 18 and 29), 'de30a44', count(*) filter (where i between 30 and 44), 'mais45', count(*) filter (where i >= 45),
        'sem', count(*) filter (where i is null))
        from (select extract(year from age(pf.nascimento))::int as i from al join perfis pf on pf.id = al.perfil_id where al.ativo) z),
    'sexo', (select jsonb_build_object('M', count(*) filter (where pf.sexo = 'M'), 'F', count(*) filter (where pf.sexo = 'F'), 'outro', count(*) filter (where pf.sexo is null or pf.sexo not in ('M','F')))
               from al join perfis pf on pf.id = al.perfil_id where al.ativo),
    'experimentais', (select jsonb_build_object('total', count(*), 'vieram', count(*) filter (where x.status in ('compareceu','matriculou')), 'matricularam', count(*) filter (where x.status = 'matriculou'))
                        from aulas_experimentais x where x.academia_id = p_academia and x.criado_em >= v_hoje - 180),
    'inadimplencia', (select jsonb_build_object('alunos', count(distinct c.membro_id), 'valor', coalesce(sum(c.valor), 0))
                        from cobrancas c where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < v_hoje),
    'ativos', (select count(*) from al where al.ativo),
    'ex_alunos', (select count(*) from al where not al.ativo)
  ) into v_res;
  return v_res;
end $$;
grant execute on function painel_dono(uuid, int) to authenticated;


-- ---------- 5. CADASTRO GERAL ----------
-- Todo mundo que já passou pela academia: alunos (ativos e ex-alunos), equipe e responsáveis.
-- Admin vê todos; professor vê a equipe e os alunos das turmas dele (com os responsáveis).
create or replace function cadastro_geral(p_academia uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with vis as (
    select m.* from membros m
     where m.academia_id = p_academia
       and (sou_admin(p_academia) or sou_master() or m.papel in ('admin','professor') or vejo_aluno(m.id))
  ),
  resp as (
    select r.responsavel_id as perfil_id, jsonb_agg(distinct nome_curto(r.dependente_id)) as dependentes
      from responsaveis r join vis v on v.perfil_id = r.dependente_id and v.papel = 'aluno'
     group by r.responsavel_id
  ),
  ids as (select v.perfil_id from vis v union select rp.perfil_id from resp rp)
  select coalesce(jsonb_agg(jsonb_build_object(
    'perfil_id', pf.id, 'nome', pf.nome, 'apelido', pf.apelido, 'foto_url', pf.foto_url,
    'telefone', pf.telefone, 'email', pf.email, 'nascimento', pf.nascimento, 'tem_login', pf.user_id is not null,
    'papeis', coalesce((select jsonb_agg(jsonb_build_object('membro_id', v.id, 'papel', v.papel, 'ativo', v.ativo,
                         'entrou_em', v.entrou_em, 'saiu_em', v.saiu_em, 'motivo', v.motivo_saida)) from vis v where v.perfil_id = pf.id), '[]'::jsonb),
    'dependentes', (select rp.dependentes from resp rp where rp.perfil_id = pf.id),
    'ultima_presenca', (select max(a.data) from presencas p join aulas a on a.id = p.aula_id join vis v on v.id = p.membro_id where v.perfil_id = pf.id),
    'faixa', (select jsonb_build_object('faixa', g.faixa, 'grau', g.grau, 'modalidade', mo.nome, 'cor', mo.cores_graduacoes[array_position(mo.graduacoes, g.faixa)])
                from graduacoes g join modalidades mo on mo.id = g.modalidade_id join vis v on v.id = g.membro_id
               where v.perfil_id = pf.id order by g.data desc limit 1)
  ) order by pf.nome), '[]'::jsonb)
  from perfis pf
  where pf.id in (select i.perfil_id from ids i)
    and (sou_equipe(p_academia) or sou_master());
$$;
grant execute on function cadastro_geral(uuid) to authenticated;


-- ---------- 6. INÍCIO DA EQUIPE NUMA CONSULTA SÓ ----------
-- Mesmo conteúdo das ~15 consultas da tela inicial, com as mesmas regras de acesso de quem pede.
create or replace function inicio_equipe(p_academia uuid, p_dias int default 7) returns jsonb
language sql stable set search_path = public as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'avisos', coalesce((select jsonb_agg(to_jsonb(a)) from (select * from avisos where academia_id = p_academia order by fixado desc, criado_em desc limit 5) a), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(to_jsonb(e)) from (select * from eventos where academia_id = p_academia and inicio >= now() order by inicio limit 4) e), '[]'::jsonb),
    'mods', (select count(*) from modalidades where academia_id = p_academia),
    'turmas', (select count(*) from turmas where academia_id = p_academia),
    'horarios', (select count(*) from horarios h join turmas t on t.id = h.turma_id where t.academia_id = p_academia),
    'profs', (select count(*) from membros where academia_id = p_academia and papel = 'professor'),
    'resumo', (select to_jsonb(r) from resumo_academia r where r.academia_id = p_academia),
    'aulas_hoje', coalesce((select jsonb_agg(to_jsonb(h) || jsonb_build_object('turmas', jsonb_build_object('id', t.id, 'nome', t.nome, 'academia_id', t.academia_id,
                              'professor_id', t.professor_id, 'modalidades', jsonb_build_object('nome', mo.nome, 'cor', mo.cor))) order by h.hora_inicio)
                              from horarios h join turmas t on t.id = h.turma_id left join modalidades mo on mo.id = t.modalidade_id
                             where t.academia_id = p_academia and h.dia_semana = extract(dow from (select d from hoje))::int), '[]'::jsonb),
    'respondidas', (select count(*) from pendencias where academia_id = p_academia and status = 'respondida'),
    'ausencias', (select count(*) from ausencias j join membros m on m.id = j.membro_id where m.academia_id = p_academia and j.status = 'pendente'),
    'experimentais', (select count(*) from aulas_experimentais where academia_id = p_academia and status in ('nova','encaminhada')),
    'sumidos', coalesce((select jsonb_agg(to_jsonb(x)) from (select membro_id, nome, apelido, foto_url, cor_faixa, grau, faixa, faixa_modalidade, dias_sem_vir, whatsapp, afastado
                            from painel_alunos where academia_id = p_academia and ativo and dias_sem_vir >= p_dias order by dias_sem_vir desc limit 5) x), '[]'::jsonb),
    'aniversarios', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from proximos_aniversarios where academia_id = p_academia
                               and proximo_aniversario between (select d from hoje) and (select d from hoje) + 7 order by proximo_aniversario) x), '[]'::jsonb),
    'campeonato', (select to_jsonb(x) from (select * from checklist_campeonato where academia_id = p_academia and data_evento >= now() order by data_evento limit 1) x),
    'graduar', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from sugestoes_graduacao where academia_id = p_academia order by aulas_na_faixa desc) x), '[]'::jsonb)
  );
$$;
grant execute on function inicio_equipe(uuid, int) to authenticated;


insert into versoes_banco (versao) values (36) on conflict do nothing;


-- #####################################################################
-- PARTE 30K — ATUALIZAÇÃO 37
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 37
-- • Lembretes automáticos: "Vai hoje?" 1 h antes da aula (botões ✋ Vou / 🙋 Não vou),
--   sequência em risco (sexta), mensalidade com Pix a um toque, resumo do mês para o
--   dono (dia 1) e chavinhas por academia para ligar/desligar cada lembrete
-- • Sequência de treinos 🔥 (semanas seguidas batendo a meta) e conquistas de sequência
-- • Programa técnico por faixa: o professor marca as técnicas que o aluno já domina
-- • Lojinha (protótipo, só o master liga) com o link da loja
-- • Login pelo WhatsApp sem e-mail e troca da senha provisória opcional
-- • Piloto Completo com técnicas, programa e loja (para testar as telas)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 36) then
    raise exception 'Rode antes o ATUALIZAR-36.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. COLUNAS NOVAS ----------
alter table academias add column if not exists lembretes_off text[] default '{}';  -- tipos de lembrete desligados pela academia
alter table academias add column if not exists loja_url text;                      -- link da loja (só o master troca)

-- Só o master troca o link da loja
create or replace function proteger_loja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not sou_master() then
    new.loja_url := old.loja_url;
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_loja on academias;
create trigger trg_proteger_loja before update on academias
for each row execute function proteger_loja();


-- ---------- 2. SENHA PROVISÓRIA: TROCAR É OPCIONAL ----------
-- p_senha_trocada = false: "agora não" (fica o aviso "atualização de senha pendente")
drop function if exists marcar_boas_vindas();
create or replace function marcar_boas_vindas(p_senha_trocada boolean default true) returns void
language sql security definer set search_path = public as $$
  update perfis
     set boas_vindas_em = coalesce(boas_vindas_em, now()),
         trocar_senha = case when p_senha_trocada then false else trocar_senha end,
         senha_provisoria_ate = case when p_senha_trocada then null else senha_provisoria_ate end
   where user_id = auth.uid();
$$;
grant execute on function marcar_boas_vindas(boolean) to authenticated;


-- ---------- 3. "✋ VOU" DIRETO DA NOTIFICAÇÃO ----------
create or replace function vou_na_aula(p_membro uuid, p_horario uuid, p_data date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_data  date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_turma text; v_hora time;
begin
  if p_membro is null or p_membro not in (select meus_membros()) then
    return jsonb_build_object('ok', false, 'erro', 'Entre com a conta do aluno (ou do responsável) para confirmar.');
  end if;
  select t.nome, h.hora_inicio into v_turma, v_hora
    from horarios h join turmas t on t.id = h.turma_id
    join membros m on m.id = p_membro and m.academia_id = t.academia_id
   where h.id = p_horario;
  if v_turma is null then return jsonb_build_object('ok', false, 'erro', 'Aula não encontrada.'); end if;
  insert into pre_checkins (horario_id, data, membro_id) values (p_horario, v_data, p_membro)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'nome', nome_curto((select perfil_id from membros where id = p_membro)),
                            'turma', v_turma, 'hora', to_char(v_hora, 'HH24:MI'));
end $$;
grant execute on function vou_na_aula(uuid, uuid, date) to authenticated;


-- ---------- 4. CHAVINHAS DOS LEMBRETES + PIX NA MENSALIDADE ----------
-- Antes de gravar uma notificação automática: se a academia desligou aquele tipo,
-- ela nem é criada (e o celular não recebe). Mensalidade ganha o botão do Pix.
create or replace function filtrar_lembrete_academia() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_off text[];
begin
  if new.academia_id is null then return new; end if;
  select lembretes_off into v_off from academias where id = new.academia_id;
  if new.tipo = any(coalesce(v_off, '{}')) then return null; end if;
  if new.tipo = 'vencimento' then
    if new.titulo = '💳 Mensalidade vence em 1 dias' then new.titulo := '💳 Mensalidade vence amanhã'; end if;
    if coalesce(new.link, '') = '/mensalidades' then new.link := '/mensalidades?pagar=1'; end if;
    if new.acoes is null then
      new.acoes := jsonb_build_array(jsonb_build_object('titulo', '💠 Abrir o Pix', 'link', '/mensalidades?pagar=1'));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_filtrar_lembrete on notificacoes;
create trigger trg_filtrar_lembrete before insert on notificacoes
for each row execute function filtrar_lembrete_academia();


-- ---------- 5. SEQUÊNCIA DE TREINOS 🔥 ----------
-- Conta só (sem checar permissão): usada pelos lembretes e pela função pública abaixo
create or replace function sequencia_calc(p_membro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_seg    date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date;  -- segunda desta semana
  v_meta   int;
  v_sem    int[];
  v_seq    int := 0;   -- semanas fechadas seguidas batendo a meta
  v_rec    int := 0;
  v_run    int := 0;
  k        int;
begin
  select greatest(coalesce(m.meta_semanal, a.meta_semanal_padrao, 2), 1) into v_meta
    from membros m join academias a on a.id = m.academia_id where m.id = p_membro;
  if v_meta is null then return null; end if;
  -- treinos por semana (1 = esta semana, 2 = a passada...), 52 semanas
  select array_agg(coalesce(q.n, 0) order by g.k) into v_sem
    from generate_series(0, 51) as g(k)
    left join (select date_trunc('week', au.data)::date as semana, count(*)::int as n
                 from presencas p join aulas au on au.id = p.aula_id
                where p.membro_id = p_membro and au.data >= v_seg - 7 * 51
                group by 1) q on q.semana = v_seg - 7 * g.k;
  for k in 2..52 loop
    exit when v_sem[k] < v_meta;
    v_seq := v_seq + 1;
  end loop;
  -- recorde do último ano (a semana atual só soma, nunca zera)
  for k in reverse 52..1 loop
    if v_sem[k] >= v_meta then v_run := v_run + 1; v_rec := greatest(v_rec, v_run);
    elsif k > 1 then v_run := 0; end if;
  end loop;
  return jsonb_build_object(
    'meta', v_meta,
    'semana', v_sem[1],
    'fechadas', v_seq,
    'sequencia', v_seq + case when v_sem[1] >= v_meta then 1 else 0 end,
    'recorde', v_rec,
    'em_risco', v_seq >= 1 and v_sem[1] < v_meta,
    'semanas', (select jsonb_agg(v_sem[x] order by x desc) from generate_series(1, 12) as x),  -- da mais antiga para a atual
    'total_ano', (select coalesce(sum(s), 0) from unnest(v_sem) as s)
  );
end $$;
revoke execute on function sequencia_calc(uuid) from public, anon, authenticated;

-- Para o app: sequência + conquistas do aluno
create or replace function sequencia_treinos(p_membro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not vejo_aluno(p_membro) then raise exception 'Sem permissão para ver este aluno.'; end if;
  return sequencia_calc(p_membro) || jsonb_build_object('conquistas', coalesce((
    select jsonb_agg(jsonb_build_object('codigo', c.codigo, 'titulo', c.titulo, 'icone', c.icone, 'em', c.conquistada_em) order by c.conquistada_em desc)
      from conquistas c where c.membro_id = p_membro), '[]'::jsonb));
end $$;
grant execute on function sequencia_treinos(uuid) to authenticated;

-- Segunda de manhã: conquistas de sequência (4, 8, 12, 26 e 52 semanas)
create or replace function avaliar_sequencias() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_s jsonb; v_n int := 0; v_marco int; v_novo int;
begin
  for r in
    select m.id, m.academia_id, m.perfil_id from membros m join academias a on a.id = m.academia_id and a.ativa
     where m.ativo and m.papel = 'aluno' and coalesce((a.modulos->>'sequencia')::boolean, true)
  loop
    v_s := sequencia_calc(r.id);
    if v_s is null then continue; end if;
    v_novo := null;
    foreach v_marco in array array[4, 8, 12, 26, 52] loop
      if (v_s->>'fechadas')::int >= v_marco then
        insert into conquistas (membro_id, academia_id, codigo, titulo, icone)
        values (r.id, r.academia_id, 'sequencia_' || v_marco,
                case when v_marco = 52 then '1 ano sem falhar a meta' else v_marco || ' semanas seguidas' end, '🔥')
        on conflict do nothing;
        if found then v_novo := v_marco; end if;
      end if;
    end loop;
    -- um aviso só, com o maior marco novo (quem já tinha 26 semanas não recebe 4 avisos)
    if v_novo is not null then
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'conquista', '🔥 ' || v_novo || ' semanas seguidas!',
             case when d.pid = r.perfil_id then 'Você bateu a meta de treinos ' || v_novo || ' semanas seguidas. Não para agora!'
                  else nome_curto(r.perfil_id) || ' bateu a meta de treinos ' || v_novo || ' semanas seguidas. 👏' end, '/'
        from perfis_do_aluno(r.id) d(pid);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;
revoke execute on function avaliar_sequencias() from public, anon, authenticated;


-- ---------- 6. PROGRAMA TÉCNICO POR FAIXA ----------
create table if not exists tecnicas_dominadas (
  membro_id   uuid not null references membros(id) on delete cascade,
  tecnica_id  uuid not null references tecnicas(id) on delete cascade,
  academia_id uuid not null references academias(id) on delete cascade,
  marcado_por uuid references membros(id) on delete set null,
  em          timestamptz default now(),
  primary key (membro_id, tecnica_id)
);
create index if not exists ix_tecnicas_dominadas_acad on tecnicas_dominadas (academia_id);
alter table tecnicas_dominadas enable row level security;
drop policy if exists ver on tecnicas_dominadas;
drop policy if exists equipe on tecnicas_dominadas;
create policy ver on tecnicas_dominadas for select using (vejo_aluno(membro_id));
create policy equipe on tecnicas_dominadas for all
  using (sou_equipe(academia_id))
  with check (sou_equipe(academia_id) and academia_id = acad_membro(membro_id));

-- Quando o aluno fecha a matéria da próxima faixa: avisa ele (uma vez por faixa)
create or replace function avisar_programa_completo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_mod uuid; v_tfaixa text; v_grads text[]; v_nome text; v_atual text; v_alvo text; v_total int; v_feitas int;
begin
  select t.modalidade_id, t.faixa, mo.graduacoes, mo.nome into v_mod, v_tfaixa, v_grads, v_nome
    from tecnicas t join modalidades mo on mo.id = t.modalidade_id where t.id = new.tecnica_id;
  if v_tfaixa is null then return null; end if;
  select g.faixa into v_atual from graduacoes g
   where g.membro_id = new.membro_id and g.modalidade_id = v_mod order by g.data desc limit 1;
  v_alvo := v_grads[coalesce(array_position(v_grads, v_atual), 1) + 1];
  if v_alvo is distinct from v_tfaixa then return null; end if;
  select count(*) into v_total from tecnicas where modalidade_id = v_mod and faixa = v_alvo;
  select count(*) into v_feitas from tecnicas_dominadas d join tecnicas t on t.id = d.tecnica_id
   where d.membro_id = new.membro_id and t.modalidade_id = v_mod and t.faixa = v_alvo;
  if v_total = 0 or v_feitas < v_total then return null; end if;
  insert into lembretes_enviados (chave) values ('programa:' || new.membro_id || ':' || v_mod || ':' || v_alvo) on conflict do nothing;
  if not found then return null; end if;
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select new.academia_id, d.pid, 'conquista', '🎯 Matéria da faixa ' || lower(v_alvo) || ' completa!',
         'As ' || v_total || ' técnicas de ' || v_nome || ' foram marcadas como dominadas pelo professor. Rumo à faixa nova! 🥋', '/programa'
    from perfis_do_aluno(new.membro_id) d(pid);
  return null;
end $$;
drop trigger if exists trg_programa_completo on tecnicas_dominadas;
create trigger trg_programa_completo after insert on tecnicas_dominadas
for each row execute function avisar_programa_completo();

-- Visão da equipe: cada aluno da modalidade, a faixa que vem e quanto da matéria já domina
create or replace function programa_turma(p_academia uuid, p_modalidade uuid)
returns table (membro_id uuid, nome text, foto_url text, faixa text, grau int, alvo text, total int, feitas int)
language sql stable security definer set search_path = public as $$
  with mo as (select graduacoes from modalidades where id = p_modalidade and academia_id = p_academia),
  al as (
    select m.id, coalesce(pf.apelido, pf.nome) as nome, pf.foto_url, ug.faixa, ug.grau
      from membros m join perfis pf on pf.id = m.perfil_id
      left join lateral (select g.faixa, g.grau from graduacoes g
                          where g.membro_id = m.id and g.modalidade_id = p_modalidade order by g.data desc limit 1) ug on true
     where m.academia_id = p_academia and m.ativo and m.papel = 'aluno'
       and exists (select 1 from matriculas mt join turmas t on t.id = mt.turma_id
                    where mt.membro_id = m.id and mt.status = 'ativa' and t.modalidade_id = p_modalidade)
  )
  select al.id, al.nome, al.foto_url, al.faixa, al.grau, x.alvo,
         (select count(*)::int from tecnicas t where t.modalidade_id = p_modalidade and t.faixa = x.alvo),
         (select count(*)::int from tecnicas_dominadas d join tecnicas t on t.id = d.tecnica_id
           where d.membro_id = al.id and t.modalidade_id = p_modalidade and t.faixa = x.alvo)
    from al cross join mo
    cross join lateral (select mo.graduacoes[coalesce(array_position(mo.graduacoes, al.faixa), 1) + 1] as alvo) x
   where sou_equipe(p_academia)
   order by al.nome;
$$;
grant execute on function programa_turma(uuid, uuid) to authenticated;


-- ---------- 7. LEMBRETES NOVOS (a cada 10 minutos) ----------
-- a) 1 h antes da aula: "Vai hoje?" para quem ainda não tocou em ✋ (com os botões)
-- b) sexta 10 h: "sua sequência está em risco"
-- c) dia 1, 9 h: resumo do mês para o dono
create or replace function lembretes_extras() returns int
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  v_agora  timestamp := (now() at time zone 'America/Sao_Paulo');
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_seg    date := date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date;
  v_total  int := 0;
  v_n      int;
  v_s      jsonb;
  v_falta  int;
  v_ini    date; v_fim date;
  v_pres   int; v_novos int; v_sairam int; v_ativos int; v_abertas int; v_grads int; v_receita numeric;
  v_meses  text[] := array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
begin
  -- a) convite 1 h antes
  for r in
    select h.id, h.turma_id, h.hora_inicio, t.nome as turma, t.academia_id
      from horarios h
      join turmas t on t.id = h.turma_id and t.ativa
      join academias a on a.id = t.academia_id and a.ativa
     where h.dia_semana = extract(dow from v_hoje)::int
       and v_hoje >= h.vale_de and (h.vale_ate is null or v_hoje <= h.vale_ate)
       and h.hora_inicio between (v_agora + interval '50 minutes')::time and (v_agora + interval '70 minutes')::time
       and coalesce((a.modulos->>'pre_checkin')::boolean, true)
       and not ('convite_aula' = any(coalesce(a.lembretes_off, '{}')))
       and not exists (select 1 from aulas au where au.turma_id = h.turma_id and au.data = v_hoje
                          and au.hora_inicio = h.hora_inicio and au.status = 'cancelada')
       and not exists (select 1 from eventos e where e.academia_id = t.academia_id and e.cancela_aulas
                          and (e.inicio at time zone 'America/Sao_Paulo')::date = v_hoje
                          and (e.modalidade_id is null or e.modalidade_id = t.modalidade_id))
  loop
    insert into lembretes_enviados (chave) values ('convite:' || r.id || ':' || v_hoje) on conflict do nothing;
    if not found then continue; end if;
    insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link, acoes)
    select distinct on (d.pid, m.id) r.academia_id, d.pid, 'convite_aula',
           '🥋 ' || r.turma || ' às ' || to_char(r.hora_inicio, 'HH24:MI'),
           case when d.pid = m.perfil_id then 'Tem treino daqui a 1 hora. Vai hoje? Toque em ✋ Vou para o professor saber.'
                else nome_curto(m.perfil_id) || ' tem treino daqui a 1 hora. Vai hoje?' end,
           '/',
           jsonb_build_array(
             jsonb_build_object('titulo', '✋ Vou', 'link', '/acao?tipo=vou&membro=' || m.id || '&horario=' || r.id || '&data=' || v_hoje),
             jsonb_build_object('titulo', '🙋 Não vou hoje', 'link', '/acao?tipo=nao-vou&membro=' || m.id || '&horario=' || r.id))
      from matriculas mt
      join membros m on m.id = mt.membro_id and m.ativo
      cross join lateral perfis_do_aluno(m.id) d(pid)
     where mt.turma_id = r.turma_id and mt.status = 'ativa'
       and not exists (select 1 from pre_checkins pc where pc.horario_id = r.id and pc.data = v_hoje and pc.membro_id = m.id)
       and not exists (select 1 from ausencias au where au.membro_id = m.id and v_hoje between au.de and au.ate);
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  -- b) sexta-feira: sequência em risco (só quem ainda dá conta de bater a meta)
  if extract(dow from v_hoje) = 5 and extract(hour from v_agora) >= 10 then
    for r in
      select m.id, m.academia_id, m.perfil_id from membros m join academias a on a.id = m.academia_id and a.ativa
       where m.ativo and m.papel = 'aluno'
         and coalesce((a.modulos->>'sequencia')::boolean, true)
         and not ('sequencia' = any(coalesce(a.lembretes_off, '{}')))
         and exists (select 1 from presencas p join aulas au on au.id = p.aula_id
                      where p.membro_id = m.id and au.data >= v_seg - 14)
    loop
      v_s := sequencia_calc(r.id);
      if v_s is null or not (v_s->>'em_risco')::boolean or (v_s->>'fechadas')::int < 2 then continue; end if;
      v_falta := (v_s->>'meta')::int - (v_s->>'semana')::int;
      if v_falta > 2 then continue; end if;
      insert into lembretes_enviados (chave) values ('seqrisco:' || r.id || ':' || v_seg) on conflict do nothing;
      if not found then continue; end if;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.academia_id, d.pid, 'sequencia',
             '🔥 Sequência de ' || (v_s->>'fechadas') || ' semanas em risco',
             case when d.pid = r.perfil_id then 'Falta' || case when v_falta > 1 then 'm ' else ' ' end || v_falta
                    || ' treino' || case when v_falta > 1 then 's' else '' end || ' esta semana para manter a sequência. Bora?'
                  else nome_curto(r.perfil_id) || ' precisa de mais ' || v_falta || ' treino(s) esta semana para manter a sequência.' end,
             '/'
        from perfis_do_aluno(r.id) d(pid);
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end loop;
  end if;

  -- c) dia 1: resumo do mês que passou para o dono (admins)
  if extract(day from v_hoje) = 1 and extract(hour from v_agora) >= 9 then
    v_ini := (date_trunc('month', v_hoje) - interval '1 month')::date;
    v_fim := (date_trunc('month', v_hoje) - interval '1 day')::date;
    for r in
      select a.id, a.nome from academias a
       where a.ativa and not ('resumo_mes' = any(coalesce(a.lembretes_off, '{}')))
    loop
      insert into lembretes_enviados (chave) values ('resumomes:' || r.id || ':' || to_char(v_ini, 'YYYY-MM')) on conflict do nothing;
      if not found then continue; end if;
      select count(*) into v_pres from presencas p join aulas au on au.id = p.aula_id join turmas t on t.id = au.turma_id
       where t.academia_id = r.id and au.data between v_ini and v_fim;
      select count(*) filter (where m.entrou_em between v_ini and v_fim),
             count(*) filter (where m.saiu_em between v_ini and v_fim),
             count(*) filter (where m.ativo)
        into v_novos, v_sairam, v_ativos
        from membros m where m.academia_id = r.id and m.papel = 'aluno';
      select coalesce(sum(coalesce(c.valor_pago, c.valor)) filter (where c.status = 'paga' and c.pago_em between v_ini and v_fim), 0),
             count(*) filter (where c.status = 'aberta' and c.vencimento <= v_fim)
        into v_receita, v_abertas
        from cobrancas c where c.academia_id = r.id;
      select count(*) into v_grads from graduacoes g join membros m on m.id = g.membro_id
       where m.academia_id = r.id and g.data between v_ini and v_fim;
      insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
      select r.id, m.perfil_id, 'resumo_mes',
             '📈 Seu mês de ' || v_meses[extract(month from v_ini)::int] || ' — ' || r.nome,
             '👥 ' || v_ativos || ' alunos ativos'
               || case when v_novos > 0 or v_sairam > 0 then ' (+' || v_novos || ' novos, −' || v_sairam || ' saíram)' else '' end
               || ' · ✅ ' || v_pres || ' presenças'
               || case when v_receita > 0 then ' · 💰 R$ ' || replace(to_char(v_receita, 'FM999G999G990'), ',', '.') || ' recebidos' else '' end
               || case when v_abertas > 0 then ' · ⚠️ ' || v_abertas || ' mensalidade(s) em aberto' else '' end
               || case when v_grads > 0 then ' · 🥋 ' || v_grads || ' graduação(ões)' else '' end
               || '. Toque para ver o painel.',
             '/painel'
        from membros m where m.academia_id = r.id and m.ativo and m.papel = 'admin';
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end loop;
  end if;

  return v_total;
end $$;
revoke execute on function lembretes_extras() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembretes-extra', '*/10 * * * *', 'select lembretes_extras()');
    perform cron.schedule('sequencias',      '20 12 * * 1',  'select avaliar_sequencias()');   -- seg 9h20
  end if;
exception when others then raise notice 'Lembretes novos não agendados: %', sqlerrm;
end $$;


-- ---------- 8. PILOTO COMPLETO PARA TESTAR AS NOVIDADES ----------
-- Liga loja e técnicas, cadastra um programa curto de judô e jiu-jitsu e marca
-- algumas técnicas como dominadas. Roda de novo sozinho quando os pilotos são recriados.
create or replace function preparar_piloto_novidades() returns void
language plpgsql security definer set search_path = public as $$
declare v_ac uuid; v_jj uuid; v_judo uuid;
begin
  if auth.uid() is not null and not sou_master() then raise exception 'Só o master prepara o piloto.'; end if;
  select id into v_ac from academias where slug = 'piloto-completo';
  if v_ac is null then return; end if;
  update academias
     set recursos = coalesce(recursos, '{}'::jsonb) || '{"loja": true}'::jsonb,
         loja_url = coalesce(loja_url, 'https://maonlinestore.vercel.app/vitraforma'),
         modulos  = coalesce(modulos, '{}'::jsonb) || '{"tecnicas": true}'::jsonb
   where id = v_ac;
  select id into v_jj   from modalidades where academia_id = v_ac and nome = 'Jiu-jitsu';
  select id into v_judo from modalidades where academia_id = v_ac and nome = 'Judô';
  if v_judo is not null and not exists (select 1 from tecnicas where modalidade_id = v_judo) then
    insert into tecnicas (academia_id, modalidade_id, faixa, grupo, nome, nome_original, classificacao, conjunto, ordem)
    select v_ac, v_judo, x.faixa, x.grupo, x.nome, x.orig, x.cls, x.conj, x.ordem
      from (values
        ('Azul',    'ukemi',         'Queda para trás',             'Ushiro-ukemi',          null,          null,       1),
        ('Azul',    'ukemi',         'Queda lateral',               'Yoko-ukemi',            null,          null,       2),
        ('Azul',    'nage-waza',     'Varrida no pé avançado',      'De-ashi-harai',         'ashi-waza',   '1º grupo', 3),
        ('Azul',    'nage-waza',     'Roda no joelho',              'Hiza-guruma',           'ashi-waza',   '1º grupo', 4),
        ('Azul',    'nage-waza',     'Grande gancho externo',       'O-soto-gari',           'ashi-waza',   '1º grupo', 5),
        ('Azul',    'nage-waza',     'Quadril flutuante',           'Uki-goshi',             'koshi-waza',  '1º grupo', 6),
        ('Azul',    'osaekomi-waza', 'Imobilização lateral',        'Kesa-gatame',           null,          null,       7),
        ('Amarela', 'nage-waza',     'Grande gancho interno',       'O-uchi-gari',           'ashi-waza',   '1º grupo', 8),
        ('Amarela', 'nage-waza',     'Projeção pelas costas',       'Seoi-nage',             'te-waza',     '1º grupo', 9),
        ('Amarela', 'nage-waza',     'Grande quadril',              'O-goshi',               'koshi-waza',  '1º grupo', 10),
        ('Amarela', 'osaekomi-waza', 'Imobilização pelos ombros',   'Kata-gatame',           null,          null,       11)
      ) as x(faixa, grupo, nome, orig, cls, conj, ordem);
  end if;
  if v_jj is not null and not exists (select 1 from tecnicas where modalidade_id = v_jj) then
    insert into tecnicas (academia_id, modalidade_id, faixa, grupo, nome, ordem)
    select v_ac, v_jj, x.faixa, x.grupo, x.nome, x.ordem
      from (values
        ('Azul', 'defesa-pessoal', 'Fuga da montada (upa)',            1),
        ('Azul', 'outro',          'Passagem de guarda de joelho',     2),
        ('Azul', 'kansetsu-waza',  'Armlock da guarda',                3),
        ('Azul', 'shime-waza',     'Triângulo',                        4),
        ('Azul', 'outro',          'Raspagem de tesoura',              5),
        ('Azul', 'kansetsu-waza',  'Kimura',                           6),
        ('Azul', 'shime-waza',     'Estrangulamento cruzado da guarda',7),
        ('Azul', 'nage-waza',      'Queda: double leg',                8)
      ) as x(faixa, grupo, nome, ordem);
  end if;
  -- metade da matéria da próxima faixa já dominada por quem treina cada modalidade
  insert into tecnicas_dominadas (membro_id, tecnica_id, academia_id)
  select m.id, t.id, v_ac
    from membros m
    join matriculas mt on mt.membro_id = m.id and mt.status = 'ativa'
    join turmas tu on tu.id = mt.turma_id
    join tecnicas t on t.modalidade_id = tu.modalidade_id and t.faixa = 'Azul' and t.ordem % 2 = 1
   where m.academia_id = v_ac and m.papel = 'aluno' and m.ativo
  on conflict do nothing;
end $$;
revoke execute on function preparar_piloto_novidades() from public, anon;
grant execute on function preparar_piloto_novidades() to authenticated;
select preparar_piloto_novidades();


insert into versoes_banco (versao) values (37) on conflict do nothing;


-- #####################################################################
-- PARTE 30L — ATUALIZAÇÃO 38
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 38
-- • Locais da academia (nome + link do Google Maps) para escolher em cada horário
-- • Etiqueta "🆕 Turma nova" (até uma data) para divulgar turma ou horário novo no app
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 37) then
    raise exception 'Rode antes o ATUALIZAR-37.sql (e os anteriores que faltarem).';
  end if;
end $$;

-- ---------- 1. LOCAIS ----------
-- [{"nome": "ATS — Três Rios", "maps": "https://maps.app.goo.gl/...", "endereco": "Rua X, 10"}]
alter table academias add column if not exists locais jsonb default '[]'::jsonb;

-- ---------- 2. TURMA NOVA ----------
-- mostra a etiqueta "Nova" e o cartão "Turma nova" no início até esta data
alter table turmas add column if not exists nova_ate date;


insert into versoes_banco (versao) values (38) on conflict do nothing;


-- #####################################################################
-- PARTE 30M — ATUALIZAÇÃO 39
-- #####################################################################
-- ---------- REPASSE POR PROFESSOR ----------
-- null = usa academias.repasse_pct
alter table membros add column if not exists repasse_pct numeric(5,2);
alter table membros drop constraint if exists membros_repasse_pct_check;
alter table membros add constraint membros_repasse_pct_check check (repasse_pct is null or (repasse_pct >= 0 and repasse_pct <= 100));


insert into versoes_banco (versao) values (39) on conflict do nothing;


-- #####################################################################
-- PARTE 31 — ACADEMIAS PILOTO
-- #####################################################################

-- =====================================================================
-- MA ACADEMIAS — ACADEMIAS PILOTO (dados de demonstração)
-- Cria 2 academias com os MESMOS alunos e dados, uma por plano:
--   /piloto-base (Básico)  ·  /piloto-completo
-- Os logins de teste entram nas 2 (troque de academia pelo menu).
-- Rode DEPOIS do banco-academias.sql. Rodar de novo recria SÓ a Academia
-- Piloto (as outras academias não são tocadas).
-- Pode rodar de novo quando quiser: ele apaga o piloto antigo e recria,
-- com as datas sempre atualizadas em relação a hoje.
--
-- Cria (histórico desde julho de 2025, para os gráficos ficarem cheios):
--   • Academia Piloto (completa, todos os módulos ligados)
--   • Clube de Luta Exemplo (simples, só para o diretório/mapa)
--   • 4 modalidades, um professor para cada, 1 admin que também dá aula,
--     1 dona que é só admin, 24 alunos, 4 crianças, 5 crianças do projeto social,
--     2 responsáveis, 7 turmas (uma de projeto social), horários da semana
--   • chamadas desde jul/2025, com férias, feriados, atrasos e um aluno "sumido"
--   • histórico de faixas, peso de 14 em 14 dias (uns sobem, outros descem,
--     outros cortam peso antes dos campeonatos), classes e categorias de peso
--   • fotos (bonequinhos) de quase todos os alunos e de toda a equipe
--   • mensalidades desde jul/2025: jiu-jitsu e muay thai pela academia;
--     judô e taekwondo cobrados pelos professores, com repasse de 40%
--   • campeonato com inscritos, cronograma de pesagem por categoria,
--     prova de faixa, eventos, feriado e um evento de teste de lembrete
--   • ausências avisadas (justificada, não justificada e pendente),
--     pendências/recados (uma respondida, uma em massa) e um aluno que saiu
--   • checklist do campeonato com atletas prontos e não prontos
--   • carteirinhas (com histórico 2025/2026 e da federação)
--   • planos, mensalidades pagas e atrasadas com recibo
--   • avisos, aulas experimentais no funil, feedbacks
--   • material de apoio (geral, por turma e só para competidores)
--   • posts no feed com fotos, curtidas e marcações
--
-- Logins de teste: crie no Supabase em Authentication → Add user
-- (marque "Auto Confirm User"), com qualquer senha:
--   admin.piloto@example.com        → admin da academia (também dá aula de jiu-jitsu)
--   dona.piloto@example.com         → dona da academia (só admin, não dá aula)
--   prof.piloto@example.com         → professor de jiu-jitsu
--   aluno.piloto@example.com        → Aluno 01
--   responsavel.piloto@example.com  → responsável pela Criança 01 e 02
--   prof.judo.piloto@example.com     → professor de judô (só vê os alunos dele)
--   prof.muaythai.piloto@example.com → professora de muay thai
--   prof.tkd.piloto@example.com      → professor de taekwondo
--   judo.piloto@example.com         → aluno de judô (Aluno 14)
--   muaythai.piloto@example.com     → aluno de muay thai (Aluno 12)
--   tkd.piloto@example.com          → aluno de taekwondo e muay thai (Aluno 15)
-- O login se liga ao perfil sozinho pelo e-mail.
-- =====================================================================

-- ---------- Limpa o piloto anterior ----------
-- Confere se as atualizações necessárias já foram rodadas
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'atividade_master') then
    raise exception 'Rode antes o arquivo ATUALIZAR-06.sql (e os anteriores que faltarem).';
  end if;
  if not exists (select 1 from pg_proc where proname = 'colegas_da_turma') then
    raise exception 'Rode antes o arquivo ATUALIZAR-07.sql.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'ajustar_ao_plano') then
    raise exception 'Rode antes os arquivos ATUALIZAR-08, 09 e 10.';
  end if;
  if not exists (select 1 from versoes_banco where versao = 32) then
    raise exception 'Rode antes o ATUALIZAR-32.sql (e os anteriores que faltarem).';
  end if;
end $$;

-- (a limpeza do piloto antigo fica dentro de recriar_pilotos(), mais abaixo)

-- Ajudante temporário: cria pessoa + vínculo e devolve o id do membro
create or replace function pil_pessoa(
  p_acad uuid, p_nome text, p_email text, p_sexo text, p_nasc date, p_papel text
) returns uuid language plpgsql as $$
declare v_perfil uuid; v_membro uuid;
begin
  select id into v_perfil from perfis where email = p_email;
  if v_perfil is null then
    insert into perfis (nome, email, sexo, nascimento, trocar_senha)
    values (p_nome, p_email, p_sexo, p_nasc, false)
    returning id into v_perfil;
  end if;
  insert into membros (academia_id, perfil_id, papel)
  values (p_acad, v_perfil, p_papel)
  returning id into v_membro;
  return v_membro;
end $$;

create or replace function criar_piloto(p_slug text, p_nome text, p_plano text, p_cor text, p_tema jsonb, p_primeira boolean)
returns void language plpgsql as $$
declare
  ac   uuid;  ac2 uuid;
  mo_jj uuid; mo_judo uuid; mo_mt uuid; mo_tkd uuid;
  adm uuid; pr_jj uuid; pr_judo uuid; pr_mt uuid; pr_tkd uuid;
  pr_jj_admin uuid;
  t_jj uuid; t_jjk uuid; t_judo uuid; t_judok uuid; t_mt uuid; t_tkd uuid;
  alunos uuid[] := '{}';
  criancas uuid[] := '{}';
  resp1 uuid; resp2 uuid;
  m uuid; pf uuid; i int; k int;
  h record; d date; v_aula uuid; v_chance int; v_hash int;
  cl_s21 uuid; cl_sen uuid; cl_s15 uuid;
  ev_camp uuid; ev_prova uuid; ev_teste uuid;
  plano_2x uuid; plano_livre uuid; plano_kids uuid;
  mat uuid; post uuid; v_grupo uuid := gen_random_uuid();
  formas text[] := array['pix','cartao','dinheiro','pix'];
  hoje date := current_date;
  v_inicio date := date '2025-07-01';   -- começo do histórico de demonstração
  dona uuid; t_social uuid; social uuid[] := '{}';
  plano_judo uuid; plano_judok uuid; plano_tkd uuid;
begin
  -- =================================================================
  -- ACADEMIAS
  -- =================================================================
  insert into academias (slug, nome, slogan, sobre, endereco, cidade,
    latitude, longitude, maps_url, whatsapp, instagram, email,
    cores, no_diretorio, modulos, modos_chamada, qr_fixo_token)
  values (p_slug, p_nome, 'Treino sério, ambiente de família.',
    'Esta é uma academia de demonstração do plano ' || p_nome || '. Aqui vai a história: quando começou, quem fundou, as conquistas e o que '
    || 'a academia acredita. Jiu-jitsu, judô, muay thai e taekwondo para todas as idades.',
    -- cada piloto numa praça de Três Rios, para a busca "perto de mim" mostrar distâncias diferentes
    case when p_slug = 'piloto-base' then 'Praça da Vila' else 'Praça São Sebastião — Centro' end, 'Três Rios - RJ',
    case when p_slug = 'piloto-base' then -22.10761 else -22.11663 end,
    case when p_slug = 'piloto-base' then -43.19255 else -43.20949 end,
    case when p_slug = 'piloto-base' then 'https://maps.google.com/?q=-22.10761,-43.19255' else 'https://maps.google.com/?q=-22.11663,-43.20949' end,
    '5500000000000', '@academiapiloto', 'contato@example.com',
    jsonb_build_object('primaria', p_cor, 'secundaria', '#0b0b12'),
    true,
    '{"sobre":true,"propaganda":true,"calendario":true,"avisos":true,"ranking":true,
      "feed":true,"materiais":true,"mensalidades":true,"carteirinha":true,
      "campeonatos":true,"aula_experimental":true,"feedback":true,"ia":true,"tecnicas":false,"galeria":true}',
    array['manual','qr_fixo','facial'], 'PILOTO-QR-' || upper(p_plano))
  returning id into ac;
  -- o plano decide o que fica ligado (o banco tira sozinho o que o plano não tem)
  execute 'update academias set plano = $1, tema = $2, modos_chamada = array[''manual'',''qr_fixo'',''facial''],
           lembrete_peso_semanal = true, gerar_mensalidades_auto = true, alerta_mensalidades_atrasadas = 2 where id = $3'
    using p_plano, p_tema, ac;

  update academias set pix_chave = 'contato@example.com', pix_nome = upper(p_nome), pix_cidade = 'TRES RIOS'
   where id = ac;

  -- Dois pedidos de cadastro esperando aprovação (vindos do link da academia)
  insert into solicitacoes_cadastro (academia_id, nome, email, telefone, nascimento, sexo, modalidade_id,
                                     responsavel_nome, responsavel_tel, aceite_imagem, mensagem)
  values
    (ac, 'Novo Aluno 01', 'novo01.piloto@example.com', '5500000000301', '1997-03-03', 'M', null, null, null, true,
     'Treinei 1 ano em outra academia.'),
    (ac, 'Nova Criança 01', null, null, '2016-06-06', 'F', null, 'Responsável Nova', '5500000000302', true,
     'Quer começar no judô kids.');

  if p_primeira then
    insert into academias (slug, nome, slogan, cidade, latitude, longitude,
      whatsapp, cores, no_diretorio)
    values ('clube-de-luta-exemplo', 'Clube de Luta Exemplo', 'Segunda academia do mapa.',
      'Juiz de Fora - MG', -21.7642, -43.3503, '5500000000000',
      '{"primaria":"#dc2626","secundaria":"#111111"}', true)
    returning id into ac2;
  end if;

  insert into propagandas (academia_id, titulo, texto, imagem_url, ordem)
  values
    (ac, 'Matrículas abertas', 'Primeira aula grátis em qualquer modalidade!',
     'https://picsum.photos/seed/piloto-banner1/1200/500', 1),
    (ac, 'Turma Kids', 'Disciplina e diversão a partir dos 5 anos.',
     'https://picsum.photos/seed/piloto-banner2/1200/500', 2);

  -- =================================================================
  -- MODALIDADES
  -- =================================================================
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Jiu-jitsu', 'Arte suave, foco em solo e finalizações.', '#2563eb', '🥋',
          array['Branca','Azul','Roxa','Marrom','Preta'], 1) returning id into mo_jj;
  update modalidades set cores_graduacoes = array['#f5f5f5','#1d4ed8','#7c3aed','#78350f','#111111'] where id = mo_jj;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Judô', 'Projeções, imobilizações e disciplina.', '#7c3aed', '🥋',
          array['Branca','Azul','Amarela','Laranja','Verde','Roxa','Marrom','Preta'], 2) returning id into mo_judo;
  update modalidades set cores_graduacoes = array['#f5f5f5','#1d4ed8','#facc15','#f97316','#16a34a','#7c3aed','#78350f','#111111'] where id = mo_judo;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, graus_max, ordem)
  values (ac, 'Muay Thai', 'Trocação em pé, condicionamento forte.', '#dc2626', '🥊',
          array['Branco','Vermelho','Azul','Preto'], 0, 3) returning id into mo_mt;
  update modalidades set cores_graduacoes = array['#f5f5f5','#dc2626','#1d4ed8','#111111'] where id = mo_mt;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Taekwondo', 'Chutes, agilidade e formas (poomsae).', '#059669', '🦵',
          array['Branca','Amarela','Verde','Azul','Vermelha','Preta'], 4) returning id into mo_tkd;
  update modalidades set cores_graduacoes = array['#f5f5f5','#facc15','#16a34a','#1d4ed8','#dc2626','#111111'] where id = mo_tkd;

  if p_primeira then
    insert into modalidades (academia_id, nome, cor, graduacoes)
    values (ac2, 'MMA', '#dc2626', array['Iniciante','Intermediário','Avançado']),
           (ac2, 'Boxe', '#f59e0b', array['Iniciante','Intermediário','Avançado']);
  end if;

  -- =================================================================
  -- EQUIPE
  -- =================================================================
  adm     := pil_pessoa(ac, 'Admin Piloto',          'admin.piloto@example.com',        'M', '1985-05-10', 'admin');
  pr_jj   := pil_pessoa(ac, 'Professor Jiu-jitsu',   'prof.piloto@example.com',    'M', '1990-03-15', 'professor');
  pr_judo := pil_pessoa(ac, 'Professor Judô',        'prof.judo.piloto@example.com',    'M', '1992-08-20', 'professor');
  pr_mt   := pil_pessoa(ac, 'Professora Muay Thai',  'prof.muaythai.piloto@example.com','F', '1994-11-02', 'professor');
  pr_tkd  := pil_pessoa(ac, 'Professor Taekwondo',   'prof.tkd.piloto@example.com',     'M', '1988-01-25', 'professor');
  -- O admin também dá aula de jiu-jitsu (mostra que dá pra ter os dois papéis)
  pr_jj_admin := pil_pessoa(ac, 'Admin Piloto', 'admin.piloto@example.com', 'M', '1985-05-10', 'professor');
  -- A dona: só admin (não dá aula), vê tudo
  dona := pil_pessoa(ac, 'Dona Piloto', 'dona.piloto@example.com', 'F', '1981-02-14', 'admin');
  -- Foto (bonequinho) e WhatsApp de toda a equipe
  update perfis set foto_url = 'https://api.dicebear.com/9.x/adventurer/svg?seed=' || replace(nome, ' ', '') || '&backgroundColor=b6e3f4,c0aede,d1d4f9',
                    telefone = coalesce(telefone, '550000000' || (500 + abs(hashtext(email)) % 400))
   where email in ('admin.piloto@example.com', 'dona.piloto@example.com', 'prof.piloto@example.com', 'prof.judo.piloto@example.com',
                   'prof.muaythai.piloto@example.com', 'prof.tkd.piloto@example.com');

  insert into professores_modalidades (membro_id, modalidade_id, whatsapp_publico, bio, graduacao) values
    (pr_jj,       mo_jj,   '5500000000001', 'Faixa preta, 15 anos de tatame. Foco em competição.', 'Faixa preta 2º grau'),
    (pr_jj_admin, mo_jj,   '5500000000000', 'Fundador da academia. Aulas de técnica às sextas.',  'Faixa preta 4º grau'),
    (pr_judo,     mo_judo, '5500000000002', 'Faixa preta, árbitro estadual.',                       'Faixa preta 2º dan'),
    (pr_mt,       mo_mt,   '5500000000003', 'Ex-atleta profissional, treino forte e técnico.',      'Kruang preto'),
    (pr_tkd,      mo_tkd,  '5500000000004', 'Especialista em poomsae e turma infantil.',             'Faixa preta 3º dan');

  -- =================================================================
  -- TURMAS E HORÁRIOS (0 = domingo ... 6 = sábado)
  -- =================================================================
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_jj, pr_jj, 'Jiu-jitsu Adulto', 'adulto', 25, '#2563eb') returning id into t_jj;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_jj, pr_jj, 'Jiu-jitsu Kids', 'infantil', 15, '#60a5fa') returning id into t_jjk;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_judo, pr_judo, 'Judô Adulto', 'adulto', 20, '#7c3aed') returning id into t_judo;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_judo, pr_judo, 'Judô Kids', 'infantil', 15, '#a78bfa') returning id into t_judok;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, cor)
    values (ac, mo_mt, pr_mt, 'Muay Thai', 'adulto', '#dc2626') returning id into t_mt;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, cor)
    values (ac, mo_tkd, pr_tkd, 'Taekwondo', 'todas as idades', '#059669') returning id into t_tkd;

  insert into horarios (turma_id, dia_semana, hora_inicio, hora_fim, tipo_treino, local, vale_de) values
    -- Jiu-jitsu adulto: seg leve, qua pesado, sex técnico
    (t_jj, 1, '19:00', '20:30', 'leve',    'Tatame 1', v_inicio),
    (t_jj, 3, '19:00', '20:30', 'pesado',  'Tatame 1', v_inicio),
    (t_jj, 5, '19:00', '20:30', 'técnico', 'Tatame 1', v_inicio),
    (t_jjk, 2, '17:00', '18:00', 'kids',   'Tatame 1', v_inicio),
    (t_jjk, 4, '17:00', '18:00', 'kids',   'Tatame 1', v_inicio),
    -- Judô: ter/qui
    (t_judo, 2, '19:00', '20:30', 'técnico', 'Tatame 2', v_inicio),
    (t_judo, 4, '19:00', '20:30', 'randori', 'Tatame 2', v_inicio),
    (t_judok, 6, '09:00', '10:00', 'kids',   'Tatame 2', v_inicio),
    -- Muay Thai: seg/qua (mesmo horário do jiu-jitsu, outro espaço)
    (t_mt, 1, '19:00', '20:00', 'técnico', 'Sala de luta', v_inicio),
    (t_mt, 3, '19:00', '20:00', 'pesado',  'Sala de luta', v_inicio),
    -- Taekwondo: seg e qua, três horários seguidos
    (t_tkd, 1, '16:00', '17:00', 'kids',    'Tatame 2', v_inicio),
    (t_tkd, 1, '17:00', '18:00', 'técnico', 'Tatame 2', v_inicio),
    (t_tkd, 3, '16:00', '17:00', 'kids',    'Tatame 2', v_inicio),
    (t_tkd, 3, '17:00', '18:00', 'poomsae', 'Tatame 2', v_inicio);

  -- =================================================================
  -- ALUNOS (16 jovens/adultos) — idades e pesos variados
  -- =================================================================
  for i in 1..16 loop
    m := pil_pessoa(ac,
      'Aluno ' || lpad(i::text, 2, '0'),
      case i when 1 then 'aluno.piloto@example.com' when 12 then 'muaythai.piloto@example.com'
             when 14 then 'judo.piloto@example.com' when 15 then 'tkd.piloto@example.com'
             else 'aluno' || lpad(i::text, 2, '0') || '.piloto@example.com' end,
      case when i % 4 = 0 then 'F' else 'M' end,
      make_date(1990 + (i * 7) % 20, 1 + (i * 5) % 12, 1 + (i * 3) % 28),
      'aluno');
    alunos := alunos || m;
  end loop;

  -- Telefone (WhatsApp), "aluno desde", foto para metade (a outra metade
  -- mostra o bonequinho padrão) e último acesso ao site
  for i in 1..16 loop
    -- 1 a 6 já treinavam antes do histórico; 7 a 16 foram entrando mês a mês
    update membros set entrou_em = case when i <= 6 then v_inicio - (400 - i * 40) else least(hoje - 20, v_inicio + (i - 6) * 34) end
     where id = alunos[i];
    update perfis set
      telefone = '55000000002' || lpad(i::text, 2, '0'),
      foto_url = case when i % 5 <> 0
                      then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Aluno' || i end,
      ultimo_acesso = case when i % 3 <> 0 then now() - make_interval(hours => i * 9) end
     where id = (select perfil_id from membros where id = alunos[i]);
  end loop;
  -- Aluno 15 é novato (entrou há 10 dias)
  update membros set entrou_em = hoje - 10 where id = alunos[15];

  -- Aniversário de alguém daqui a poucos dias (para aparecer o aviso)
  update perfis set nascimento = make_date(2000, extract(month from hoje + 5)::int,
                                           least(extract(day from hoje + 5)::int, 28))
   where email = 'aluno03.piloto@example.com';

  -- Apelidos (público e interno)
  update perfis set apelido = 'Tanque'   where email = 'aluno02.piloto@example.com';
  update perfis set apelido = 'Formiga'  where email = 'aluno05.piloto@example.com';
  update membros set apelido_interno = 'Sempre chega atrasado' where id = alunos[4];
  update membros set observacoes = 'Lesão antiga no ombro direito — evitar kimura forte.' where id = alunos[6];

  -- Crianças (sem login) e responsáveis
  for i in 1..4 loop
    m := pil_pessoa(ac, 'Criança ' || lpad(i::text, 2, '0'),
                    'crianca' || lpad(i::text, 2, '0') || '.piloto@example.com',
                    case when i % 2 = 0 then 'F' else 'M' end,
                    make_date(2015 + i, 1 + i * 2, 10 + i), 'aluno');
    criancas := criancas || m;
  end loop;
  -- (crianças não terão login: o e-mail fica só para o piloto poder ser recriado)

  select id into resp1 from perfis where email = 'responsavel.piloto@example.com';
  if resp1 is null then
    insert into perfis (nome, email, sexo, telefone, trocar_senha)
      values ('Responsável 01', 'responsavel.piloto@example.com', 'F', '5500000000010', false)
      returning id into resp1;
  end if;
  select id into resp2 from perfis where email = 'responsavel02.piloto@example.com';
  if resp2 is null then
    insert into perfis (nome, email, sexo, telefone, trocar_senha)
      values ('Responsável 02', 'responsavel02.piloto@example.com', 'M', '5500000000011', false)
      returning id into resp2;
  end if;

  insert into responsaveis (responsavel_id, dependente_id, parentesco)
  select resp1, perfil_id, 'mãe' from membros where id in (criancas[1], criancas[2]) on conflict do nothing;
  insert into responsaveis (responsavel_id, dependente_id, parentesco)
  select resp2, perfil_id, 'pai' from membros where id in (criancas[3], criancas[4]) on conflict do nothing;

  -- =================================================================
  -- MATRÍCULAS
  -- =================================================================
  insert into matriculas (turma_id, membro_id, desde)
  select t_jj, alunos[x], hoje - 200 from generate_series(1, 10) g(x);
  insert into matriculas (turma_id, membro_id, desde)
  select t_judo, alunos[x], hoje - 200 from generate_series(7, 14) g(x);     -- 7 a 10 fazem os dois
  insert into matriculas (turma_id, membro_id, desde)
  select t_mt, alunos[x], hoje - 150 from generate_series(11, 16) g(x);
  insert into matriculas (turma_id, membro_id, desde)
  select t_tkd, alunos[x], hoje - 150 from generate_series(14, 16) g(x);
  insert into matriculas (turma_id, membro_id, desde) values
    (t_jjk, criancas[1], hoje - 200), (t_jjk, criancas[2], hoje - 200),
    (t_judok, criancas[3], hoje - 200), (t_judok, criancas[4], hoje - 200),
    (t_tkd, criancas[1], hoje - 120);
  update membros set entrou_em = v_inicio + 20 * array_position(criancas, id) where id = any(criancas);
  update perfis set foto_url = 'https://api.dicebear.com/9.x/adventurer/svg?seed=' || replace(nome, ' ', '')
   where id in (select perfil_id from membros where id = any(criancas));
  update matriculas set desde = hoje - 10 where membro_id = alunos[15];
  -- Jiu-jitsu Kids lotado, com fila de espera
  update turmas set vagas = 2 where id = t_jjk;
  insert into lista_espera (academia_id, turma_id, nome, telefone, observacao, criado_em) values
    (ac, t_jjk, 'Criança da Fila 01', '5500000000401', 'Mãe prefere terça', now() - interval '12 days'),
    (ac, t_jjk, 'Criança da Fila 02', '5500000000402', null, now() - interval '4 days');

  -- Exemplo de matrícula trancada
  update matriculas set status = 'trancada' where membro_id = alunos[16] and turma_id = t_tkd;

  -- Mais 8 alunos espalhados pelas modalidades (judô, muay thai, taekwondo)
  for i in 17..24 loop
    m := pil_pessoa(ac, 'Aluno ' || i, 'aluno' || i || '.piloto@example.com',
                    case when i % 3 = 0 then 'F' else 'M' end,
                    make_date(case when i in (19, 20) then 2014 + (i % 3) else 1985 + (i * 3) % 25 end, 1 + i % 12, 1 + i % 27), 'aluno');
    alunos := alunos || m;
    update membros set entrou_em = v_inicio + 60 + (i - 17) * 35 where id = m;
    update perfis set telefone = '5500000000' || (300 + i),
                      foto_url = case when i % 4 <> 1 then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Aluno' || i end
     where id = (select perfil_id from membros where id = m);
    insert into matriculas (turma_id, membro_id, desde)
    values ((array[t_judo, t_judo, t_judok, t_judok, t_mt, t_mt, t_tkd, t_tkd])[i - 16], m, hoje - 150);
  end loop;

  -- Turma de projeto social (sem mensalidade): judô para crianças do bairro, sábado
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor, tipo)
    values (ac, mo_judo, pr_judo, 'Judô Social', 'infantil · projeto social', 20, '#16a34a', 'social') returning id into t_social;
  insert into horarios (turma_id, dia_semana, hora_inicio, hora_fim, tipo_treino, local, vale_de)
    values (t_social, 6, '10:00', '11:00', 'kids', 'Tatame 2', v_inicio);
  for i in 1..5 loop
    m := pil_pessoa(ac, 'Criança Social ' || lpad(i::text, 2, '0'), 'social' || lpad(i::text, 2, '0') || '.piloto@example.com',
                    case when i % 2 = 0 then 'F' else 'M' end, make_date(2014 + i % 4, 1 + i * 2, 5 + i), 'aluno');
    social := social || m;
    update membros set entrou_em = v_inicio + 30 * i where id = m;
    update perfis set foto_url = case when i <> 3 then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Social' || i end
     where id = (select perfil_id from membros where id = m);
    insert into matriculas (turma_id, membro_id, desde) values (t_social, m, v_inicio + 30 * i);
  end loop;

  -- Cada matrícula começa no dia em que o aluno entrou
  update matriculas mt set desde = mb.entrou_em
    from membros mb where mb.id = mt.membro_id and mb.academia_id = ac;

  -- =================================================================
  -- CHAMADAS DESDE JULHO DE 2025
  -- Cada aluno tem uma "frequência" diferente; alguns atrasam; nas férias
  -- (julho, dezembro e janeiro) vem menos gente; o Aluno 07 sumiu há 3 semanas.
  -- =================================================================
  insert into aulas (turma_id, horario_id, data, hora_inicio, hora_fim, tipo_treino, observacao)
  select hr.turma_id, hr.id, g::date, hr.hora_inicio, hr.hora_fim, hr.tipo_treino,
         case when hr.tipo_treino = 'pesado' then 'Rola de 6 min, troca a cada round.'
              when hr.tipo_treino = 'técnico' then 'Passagem de guarda e raspagens.' end
    from horarios hr
    join turmas tu on tu.id = hr.turma_id and tu.academia_id = ac
    cross join generate_series(v_inicio, hoje - 1, interval '1 day') g
   where extract(dow from g)::int = hr.dia_semana
  on conflict (turma_id, data, hora_inicio) do nothing;

  -- Feriados nacionais e o recesso de fim de ano: aula cancelada
  update aulas au set status = 'cancelada', observacao = 'Feriado'
    from turmas tu
   where tu.id = au.turma_id and tu.academia_id = ac
     and (to_char(au.data, 'MM-DD') in ('09-07', '10-12', '11-02', '11-15', '11-20', '12-25', '01-01', '04-21', '05-01', '06-04')
          or au.data between date '2025-12-22' and date '2026-01-04');

  insert into presencas (aula_id, membro_id, metodo, chegou_em, atraso_min, confirmado_por)
  select au.id, mt.membro_id,
         (array['manual','qr_fixo','qr_fixo','facial'])[1 + z.hs % 4],
         (au.data + au.hora_inicio)::timestamp at time zone 'America/Sao_Paulo',
         case when z.kk = 4 then 10 + z.hs % 15           -- o atrasado de sempre
              when z.hs % 10 = 0 then 5 + z.hs % 20       -- atraso eventual
              else 0 end,
         tu.professor_id
    from aulas au
    join turmas tu on tu.id = au.turma_id and tu.academia_id = ac
    join matriculas mt on mt.turma_id = au.turma_id and mt.desde <= au.data
                      and (mt.ate is null or au.data <= mt.ate)
                      and (mt.status <> 'trancada' or au.data < hoje - 30)
    cross join lateral (select array_position(alunos, mt.membro_id) as kk,
                               abs(hashtext(mt.membro_id::text || au.data::text || au.hora_inicio::text)) as hs) z
   where au.status = 'normal'
     and z.hs % 100 < (case
           when z.kk in (1, 2) then 95                   -- os mais assíduos
           when z.kk in (3, 8) then 85
           when z.kk = 7 and au.data > hoje - 21 then 0  -- sumiu
           when z.kk is null then 80                     -- crianças
           else 55 + (z.kk * 3) % 30 end
         - case when extract(month from au.data) in (1, 7) then 25 when extract(month from au.data) = 12 then 15 else 0 end
         + case when extract(month from au.data) in (3, 9, 10) then 5 else 0 end);

  -- Uma aula cancelada (feriado) para aparecer no calendário
  update aulas set status = 'cancelada', observacao = 'Feriado municipal'
   where id = (select id from aulas where turma_id = t_jj order by data desc limit 1);
  delete from presencas
   where aula_id in (select id from aulas where status = 'cancelada');

  -- =================================================================
  -- FALTAS JUSTIFICADAS E SAÍDA DE ALUNO
  -- =================================================================
  -- justificada (lesão), não justificada (passeio), e uma ainda pendente
  insert into ausencias (membro_id, de, ate, motivo, observacao, status, avaliada_por, avaliada_em)
  values
    (alunos[6],  hoje - 30, hoje - 16, 'lesao',   'Lesão no ombro, liberado pelo médico.',
     'justificada', pr_jj, now() - interval '29 days'),
    (alunos[12], hoje - 12, hoje - 8,  'passeio', 'Viagem de férias com a família.',
     'nao_justificada', pr_judo, now() - interval '11 days'),
    (alunos[3],  hoje - 3,  hoje + 4,  'estudos', 'Semana de provas na faculdade.',
     'pendente', null, null);
  update ausencias a set avisada_por = m.perfil_id from membros m where m.id = a.membro_id;
  delete from presencas p using aulas a, ausencias j
   where a.id = p.aula_id and j.membro_id = p.membro_id
     and a.data between j.de and j.ate;

  -- Aluno 13 saiu da academia há 15 dias (mudou de cidade)
  update matriculas set status = 'encerrada', ate = hoje - 15 where membro_id = alunos[13];
  delete from presencas p using aulas a
   where a.id = p.aula_id and p.membro_id = alunos[13] and a.data > hoje - 15;
  update membros set ativo = false, saiu_em = hoje - 15, motivo_saida = 'Mudou de cidade'
   where id = alunos[13];

  -- =================================================================
  -- FAIXAS (com histórico: cada um troca de faixa a cada 7 a 12 meses de treino)
  -- =================================================================
  insert into graduacoes (membro_id, modalidade_id, faixa, grau, data, registrado_por, observacao)
  select x.membro_id, x.modalidade_id, x.graduacoes[1 + j.n],
         case when j.n = x.total then x.kk % 4 else 0 end,
         x.desde + j.n * x.passo, x.professor_id,
         case when j.n = 0 then 'Primeira faixa' else 'Exame de faixa' end
    from (select mt.membro_id, tu.modalidade_id, mo.graduacoes, tu.professor_id, mt.desde, z.kk,
                 (210 + (z.kk % 4) * 45) * z.ritmo as passo,
                 least(array_length(mo.graduacoes, 1) - 2, greatest(0, (hoje - mt.desde) / ((210 + (z.kk % 4) * 45) * z.ritmo))) as total
            from matriculas mt
            join turmas tu on tu.id = mt.turma_id and tu.academia_id = ac
            join modalidades mo on mo.id = tu.modalidade_id
            -- no jiu-jitsu a faixa demora o dobro
            cross join lateral (select coalesce(array_position(alunos, mt.membro_id), 3) as kk,
                                       case when tu.modalidade_id = mo_jj then 2 else 1 end as ritmo) z
           where mt.membro_id = any(alunos)) x
    cross join lateral generate_series(0, x.total) j(n);
  -- Crianças: faixa branca, ganhando um grau a cada 4 meses
  insert into graduacoes (membro_id, modalidade_id, faixa, grau, data, registrado_por, observacao)
  select mt.membro_id, tu.modalidade_id, mo.graduacoes[1], j.n, mt.desde + j.n * 120, tu.professor_id,
         case when j.n = 0 then 'Primeira faixa' else 'Grau novo' end
    from matriculas mt
    join turmas tu on tu.id = mt.turma_id and tu.academia_id = ac
    join modalidades mo on mo.id = tu.modalidade_id
    cross join lateral generate_series(0, least(4, (hoje - mt.desde) / 120)) j(n)
   where mt.membro_id = any(criancas || social);

  -- =================================================================
  -- PESO E ALTURA (são da pessoa: só na primeira academia)
  -- De 14 em 14 dias desde a entrada. Cada um tem um jeito:
  --   0 = estável · 1 = foi ganhando peso · 2 = foi emagrecendo
  --   3 = corta peso nas 3 semanas antes de cada campeonato e depois volta
  --   4 = sanfona: sobe, desce e sobe de novo
  -- =================================================================
  if p_primeira then
  insert into medidas (perfil_id, data, peso_kg, altura_cm, registrado_por)
  select mb.perfil_id, dm.dia,
         round((b.base
           + case b.padrao
               when 0 then 0.6 * sin(s.n / 2.0)
               when 1 then 6.0 * s.n / greatest(b.tot, 1)
               when 2 then -8.0 * s.n / greatest(b.tot, 1)
               when 3 then case when exists (select 1 from unnest(array[date '2025-09-20', date '2026-03-14', hoje - 45, hoje + 21]) cp(dc)
                                              where dm.dia between cp.dc - 24 and cp.dc) then -4.0
                                when exists (select 1 from unnest(array[date '2025-09-20', date '2026-03-14', hoje - 45]) cp(dc)
                                              where dm.dia between cp.dc + 1 and cp.dc + 35) then 1.5
                                else 0 end
               else 4.0 * sin(s.n / 2.6) end
           + ((abs(hashtext(mb.perfil_id::text || s.n::text)) % 7) - 3) / 10.0)::numeric, 1),
         b.alt, mb.perfil_id
    from (select alunos[g.x] as membro, g.x % 5 as padrao,
                 (case when g.x % 4 = 0 then 56 else 66 end) + g.x * 2.3 + g.x % 3 as base,
                 (case when g.x % 4 = 0 then 162 else 172 end) + g.x % 9 as alt,
                 (hoje - greatest(v_inicio, (select entrou_em from membros where id = alunos[g.x]))) / 14 as tot
            from generate_series(1, 24) g(x) where g.x not in (19, 20)) b
    join membros mb on mb.id = b.membro
    cross join lateral generate_series(0, b.tot) s(n)
    cross join lateral (select greatest(v_inicio, mb.entrou_em) + s.n * 14 as dia) dm;

  -- Crianças crescendo (peso e altura sobem devagar)
  insert into medidas (perfil_id, data, peso_kg, altura_cm, registrado_por)
  select mb.perfil_id, greatest(v_inicio, mb.entrou_em) + s.n * 28,
         round((22 + (abs(hashtext(mb.id::text)) % 14) + s.n * 0.3)::numeric, 1),
         round((115 + (abs(hashtext(mb.id::text)) % 25) + s.n * 0.5)::numeric, 1), mb.perfil_id
    from membros mb
    cross join lateral generate_series(0, (hoje - greatest(v_inicio, mb.entrou_em)) / 28) s(n)
   where mb.id = any(criancas || social || array[alunos[19], alunos[20]]);
  end if;

  -- =================================================================
  -- JUDOGI E FAIXA (as crianças com mais de 3 meses sem conferir, para aparecer o ⚠️)
  -- =================================================================
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select c, 'judogi', (array['M1','M2','M2','M3'])[pos], hoje - 130, case when pos = 2 then 'curto' else 'bom' end
    from unnest(criancas) with ordinality u(c, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select c, 'faixa', (array['2,20 m','2,40 m','2,40 m','2,60 m'])[pos], hoje - 40, 'bom'
    from unnest(criancas) with ordinality u(c, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select a, 'judogi', (array['A1','A2','A3','A4'])[1 + pos % 4], hoje - (pos * 9)::int, case when pos = 5 then 'largo' else 'bom' end
    from unnest(alunos[1:16]) with ordinality u(a, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select a, 'faixa', (array['2,80 m','3,00 m','3,20 m'])[1 + pos % 3], hoje - (pos * 9)::int, case when pos = 7 then 'comprido' else 'bom' end
    from unnest(alunos[1:16]) with ordinality u(a, pos);

  -- =================================================================
  -- CLASSES DE IDADE E CATEGORIAS DE PESO
  -- Judô: tabela oficial 2026 (Sub-9 ao Veterano 3), a mesma da ATUALIZAÇÃO 29
  -- =================================================================
  perform _carregar_judo_2026(mo_judo);

  -- Jiu-jitsu: classes simples de exemplo
  insert into classes_idade (academia_id, modalidade_id, nome, idade_min, idade_max, ordem)
  values (ac, mo_jj, 'Juvenil', 16, 17, 1), (ac, mo_jj, 'Adulto', 18, 29, 2),
         (ac, mo_jj, 'Master', 30, null, 3);
  insert into categorias_peso (classe_id, sexo, nome, limite_kg, ordem)
  select c.id, 'M', x.nome, x.lim, x.ord
    from classes_idade c,
         (values ('Pena',70,1),('Leve',76,2),('Médio',82.3,3),('Meio-pesado',88.3,4),
                 ('Pesado',94.3,5),('Super-pesado',100.5,6),('Pesadíssimo',null,7)) x(nome, lim, ord)
   where c.modalidade_id = mo_jj;
  insert into categorias_peso (classe_id, sexo, nome, limite_kg, ordem)
  select c.id, 'F', x.nome, x.lim, x.ord
    from classes_idade c,
         (values ('Pena',58.5,1),('Leve',64,2),('Médio',69,3),('Pesado',null,4)) x(nome, lim, ord)
   where c.modalidade_id = mo_jj;

  -- (Técnicas, exames e estudo não entram nas pilotas: são conteúdo exclusivo de cada academia.)

  insert into regras_graduacao (modalidade_id, faixa, min_aulas, min_meses, idade_minima) values
    (mo_judo, 'Branca', 8, 2, null), (mo_judo, 'Azul', 40, 6, null),
    (mo_judo, 'Amarela', 40, 6, null), (mo_judo, 'Laranja', 50, 8, null),
    (mo_jj, 'Branca', 15, 2, null), (mo_jj, 'Azul', 120, 24, 16),
    (mo_tkd, 'Branca', 16, 3, null), (mo_mt, 'Branco', 16, 3, null);

  -- Plano de aula da próxima quarta (treino pesado de jiu-jitsu) e um modelo
  insert into planos_aula (academia_id, turma_id, data, titulo, blocos, autor_id) values
    (ac, t_jj, hoje + ((3 - extract(dow from hoje)::int + 7) % 7), 'Pesado: passagem e rola',
     '[{"tipo":"Aquecimento","minutos":10,"texto":"Corrida, fuga de quadril, rolamentos"},
       {"tipo":"Técnica","minutos":25,"texto":"Passagem toreando + finalização no 100 kg"},
       {"tipo":"Rola","minutos":30,"texto":"5 rounds de 6 min, troca de dupla a cada round"},
       {"tipo":"Volta à calma","minutos":5,"texto":"Alongamento"}]', pr_jj),
    (ac, t_judo, null, 'Modelo: aula de projeção',
     '[{"tipo":"Taiso","minutos":10,"texto":"Aquecimento e ukemi"},
       {"tipo":"Uchikomi","minutos":15,"texto":"3 x 20 repetições da técnica do dia"},
       {"tipo":"Nage-komi","minutos":15,"texto":"Projeção com queda"},
       {"tipo":"Randori","minutos":20,"texto":"4 rounds de 4 min"}]', pr_judo);

  -- =================================================================
  -- EVENTOS DO CALENDÁRIO
  -- =================================================================
  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, fim,
                       local, pesagem_em, publico)
  values (ac, mo_judo, 'campeonato', 'Campeonato Estadual (exemplo)',
          'Inscrições até uma semana antes. Levar carteirinha da federação.',
          (hoje + 21) + time '08:00', (hoje + 21) + time '18:00',
          'Ginásio Municipal', (hoje + 20) + time '18:00', true)
  returning id into ev_camp;

  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, local, publico)
  values (ac, mo_jj, 'prova', 'Graduação de fim de ano — Jiu-jitsu',
          'Troca de faixas e graus. Família convidada!', (hoje + 35) + time '10:00',
          p_nome, true)
  returning id into ev_prova;

  insert into eventos (academia_id, tipo, titulo, descricao, inicio, publico) values
    (ac, 'evento', 'Confraternização de fim de ano', 'Churrasco + amigo oculto 🎁',
     (hoje + 40) + time '13:00', true),
    (ac, 'evento', 'Aulão aberto de muay thai', 'Traga um amigo!', (hoje + 9) + time '10:00', true);
  insert into eventos (academia_id, tipo, titulo, inicio, publico, cancela_aulas)
  values (ac, 'feriado', 'Feriado municipal (exemplo)', (hoje + 14) + time '00:00', true, true);

  -- Inscritos no campeonato (com classe e categoria copiadas da ficha)
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, faixa, peso_inscricao)
  select ev_camp, a.membro_id, a.classe, a.categoria_peso,
         (select faixa from graduacoes g where g.membro_id = a.membro_id
            and g.modalidade_id = mo_judo order by data desc limit 1),
         a.peso_kg
    from atletas_categoria a
   where a.academia_id = ac and a.modalidade_id = mo_judo and a.classe is not null
     and a.membro_id <> alunos[8]
   order by a.nome
   limit 5;

  -- Cronograma do Estadual: pesagem por classe/categoria e lutas
  insert into cronograma_evento (evento_id, tipo, titulo, classe, sexo, categorias,
                                 inicio, fim, local, observacao) values
    (ev_camp, 'pesagem', 'Pesagem', 'Sub-21', 'M', null,
     (hoje + 20) + time '18:00', (hoje + 20) + time '19:00', 'Ginásio Municipal — sala 2',
     'Levar documento com foto e carteirinha da federação.'),
    (ev_camp, 'pesagem', 'Pesagem', 'Sênior', 'M', array['-81 kg','-90 kg','-100 kg','+100 kg'],
     (hoje + 20) + time '19:00', (hoje + 20) + time '20:00', 'Ginásio Municipal — sala 2', null),
    (ev_camp, 'pesagem', 'Pesagem feminina', null, 'F', null,
     (hoje + 20) + time '18:00', (hoje + 20) + time '20:00', 'Ginásio Municipal — sala 3', null),
    (ev_camp, 'luta', 'Início das lutas', 'Sub-21', null, null,
     (hoje + 21) + time '08:30', null, 'Tatames 1 e 2', null),
    (ev_camp, 'luta', 'Início das lutas', 'Sênior', null, null,
     (hoje + 21) + time '11:00', null, 'Tatames 1 e 2', null),
    (ev_camp, 'premiacao', 'Premiação', null, null, null,
     (hoje + 21) + time '17:00', null, 'Pódio central', null);
  update inscricoes_evento set area = 'Tatame ' || (1 + abs(hashtext(membro_id::text)) % 2),
         horario_luta = (hoje + 21) + time '09:00'
                        + make_interval(mins => abs(hashtext(membro_id::text)) % 180)
   where evento_id = ev_camp;

  -- Evento de TESTE começando daqui a ~45 min: rode "select gerar_lembretes();"
  -- logo depois do piloto e veja as notificações de pesagem aparecendo.
  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, local, publico)
  values (ac, mo_jj, 'evento', 'Seletiva interna (teste de notificação)',
          'Evento de teste para ver o lembrete de pesagem.', now() + interval '75 minutes',
          p_nome, false)
  returning id into ev_teste;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso)
  select ev_teste, alunos[x], 'Adulto', 'Médio' from generate_series(1, 3) g(x);
  insert into cronograma_evento (evento_id, tipo, titulo, inicio, local)
  values (ev_teste, 'pesagem', 'Pesagem', now() + interval '45 minutes', 'Recepção');

  -- Dois campeonatos mais antigos, com resultados (judô e jiu-jitsu)
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_judo, 'campeonato', 'Open de Três Rios (exemplo)', date '2025-09-20' + time '08:00', 'Ginásio Municipal', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem, pesagem_ok, resultado)
  select ev_prova, alunos[g.x], 'Sênior', '-81 kg', 79.8, true, (array['ouro','prata','bronze','participou'])[1 + (g.x % 4)]
    from generate_series(7, 12) g(x);
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_jj, 'campeonato', 'Copa Juiz de Fora de Jiu-jitsu (exemplo)', date '2026-03-14' + time '09:00', 'Juiz de Fora - MG', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem, pesagem_ok, resultado)
  select ev_prova, alunos[g.x], 'Adulto', 'Médio', 81.5, true, (array['participou','ouro','bronze','prata'])[1 + (g.x % 4)]
    from generate_series(1, 6) g(x);

  -- Um campeonato passado, com resultados (histórico de medalhas)
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_judo, 'campeonato', 'Copa Regional (exemplo, já aconteceu)',
          (hoje - 45) + time '08:00', 'Ginásio Regional', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem,
                                 pesagem_ok, resultado)
  select ev_prova, alunos[x], 'Sênior', '-81 kg', 80.4, true,
         (array['ouro','prata','bronze','participou'])[1 + (x % 4)]
    from generate_series(7, 10) g(x);

  -- =================================================================
  -- CARTEIRINHAS (2025 inativa → 2026 ativa = histórico)
  -- A imagem é gerada pelo site; aqui ficam só os registros.
  -- =================================================================
  insert into carteirinhas (academia_id, membro_id, tipo, ano, valida_ate)
  select ac, x, 'academia', 2025, make_date(2025, 12, 31) from unnest(alunos[1:6]) x;
  insert into carteirinhas (academia_id, membro_id, tipo, ano, valida_ate)
  select ac, x, 'academia', extract(year from hoje)::int,
         make_date(extract(year from hoje)::int, 12, 31)
    from unnest(alunos || criancas) x;
  insert into carteirinhas (academia_id, membro_id, tipo, entidade, numero, ano, valida_ate)
  select ac, alunos[x], 'federacao', 'Federação de Judô (exemplo)',
         'FJ-' || lpad((1000 + x)::text, 5, '0'), extract(year from hoje)::int,
         make_date(extract(year from hoje)::int, 12, 31)
    from generate_series(7, 12) g(x);

  -- =================================================================
  -- MENSALIDADES (desde jul/2025)
  -- Jiu-jitsu e muay thai: a academia cobra. Judô e taekwondo: cada professor
  -- cobra com o Pix dele e repassa 40% para a academia até o dia 10.
  -- =================================================================
  update academias set mensalidade_por_professor = true, repasse_pct = 40, repasse_dia = 10 where id = ac;
  update modalidades set cobrador_id = pr_judo, pix_chave = 'judo.piloto@example.com', pix_nome = 'PROFESSOR JUDO' where id = mo_judo;
  update modalidades set cobrador_id = pr_tkd where id = mo_tkd;
  update membros set pix_chave = 'tkd.pix@example.com', pix_nome = 'PROFESSOR TAEKWONDO' where id = pr_tkd;

  insert into planos (academia_id, nome, valor, descricao) values
    (ac, '2x por semana', 120, 'Jiu-jitsu ou muay thai, duas aulas por semana') returning id into plano_2x;
  insert into planos (academia_id, nome, valor, descricao) values
    (ac, 'Livre', 180, 'Jiu-jitsu e muay thai, quantas aulas quiser') returning id into plano_livre;
  insert into planos (academia_id, nome, valor, descricao) values
    (ac, 'Kids', 100, 'Jiu-jitsu kids') returning id into plano_kids;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Judô 2x por semana', 110, 'Cobrado pelo professor de judô', mo_judo, pr_judo) returning id into plano_judo;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Judô Kids', 90, 'Cobrado pelo professor de judô', mo_judo, pr_judo) returning id into plano_judok;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Taekwondo', 100, 'Cobrado pelo professor de taekwondo', mo_tkd, pr_tkd) returning id into plano_tkd;

  -- Academia: quem faz jiu-jitsu ou muay thai (um plano só, mesmo fazendo os dois)
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento)
  select u.x, case when u.n % 3 = 0 then plano_livre else plano_2x end,
         case when u.n % 3 = 0 then 180 when u.n = 5 then 100 else 120 end,  -- Aluno 05 com desconto
         (array[5,10,15,20])[1 + u.n % 4]
    from unnest(alunos) with ordinality u(x, n)
   where exists (select 1 from matriculas mt where mt.membro_id = u.x and mt.turma_id in (t_jj, t_mt));
  -- Judô e taekwondo: cobrados pelos professores
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento, recebedor_id)
  select mt.membro_id, case when mt.turma_id = t_judo then plano_judo when mt.turma_id = t_judok then plano_judok else plano_tkd end,
         case when mt.turma_id = t_judo then 110 when mt.turma_id = t_judok then 90 else 100 end, 10,
         case when mt.turma_id = t_tkd then pr_tkd else pr_judo end
    from matriculas mt
   where mt.turma_id in (t_judo, t_judok, t_tkd) and mt.status = 'ativa';
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento)
  select mt.membro_id, plano_kids, 100, 10 from matriculas mt where mt.turma_id = t_jjk;
  -- (a turma de projeto social não paga)

  -- Uma mensalidade por mês desde a entrada do aluno: quase todas pagas,
  -- algumas isentas, umas atrasadas e metade do mês atual em aberto
  insert into cobrancas (academia_id, membro_id, competencia, vencimento, valor, status, pago_em, valor_pago, forma,
                         registrado_por, recebedor_id, descricao, modalidade_id)
  select ac, s.membro_id, cm.mes, cm.mes + (s.dia_vencimento - 1), s.valor,
         y.st, case when y.st = 'paga' then least(hoje, y.pago) end, case when y.st = 'paga' then s.valor end,
         case when y.st = 'paga' then y.fp end,
         coalesce(s.recebedor_id, adm), s.recebedor_id, pl.nome, pl.modalidade_id
    from assinaturas s
    join planos pl on pl.id = s.plano_id
    join membros mb on mb.id = s.membro_id and mb.academia_id = ac
    cross join lateral (select g::date as mes from generate_series(greatest(v_inicio, date_trunc('month', mb.entrou_em)::date),
                                                                   date_trunc('month', hoje)::date, interval '1 month') g) cm
    cross join lateral (select abs(hashtext(s.membro_id::text || cm.mes::text || coalesce(s.recebedor_id::text, ''))) as hz) z
    cross join lateral (select case
               when cm.mes = date_trunc('month', hoje)::date and z.hz % 2 = 0 then 'aberta'
               when cm.mes >= (date_trunc('month', hoje) - interval '1 month')::date and s.membro_id in (alunos[4], alunos[7]) then 'aberta'
               when cm.mes = (date_trunc('month', hoje) - interval '2 month')::date and s.membro_id = alunos[4] then 'aberta'
               when z.hz % 41 = 0 then 'isenta'
               else 'paga' end as st,
             cm.mes + (s.dia_vencimento - 1) + (z.hz % 9)::int - 5 as pago,
             formas[1 + z.hz % 4] as fp) y
   where mb.ativo or cm.mes <= coalesce(mb.saiu_em, hoje);

  -- Repasses dos professores (judô e taekwondo): todos os meses fechados,
  -- conferidos pela academia; o de taekwondo do mês passado ainda não foi feito
  insert into repasses (academia_id, professor_id, competencia, recebido, valor, pago_em, forma, confirmado_em)
  select ac, rr.rec, rr.comp, rr.total, round(rr.total * 0.40, 2), (rr.comp + interval '1 month')::date + 6, 'pix',
         case when rr.comp < (date_trunc('month', hoje) - interval '1 month')::date
              then ((rr.comp + interval '1 month')::date + 8)::timestamptz end
    from (select recebedor_id as rec, competencia as comp, sum(valor_pago) as total
            from cobrancas
           where academia_id = ac and recebedor_id is not null and status = 'paga'
             and competencia < date_trunc('month', hoje)::date
           group by 1, 2) rr
   where not (rr.rec = pr_tkd and rr.comp = (date_trunc('month', hoje) - interval '1 month')::date);
  -- só o aviso do último repasse fica nas notificações
  delete from notificacoes where academia_id = ac and titulo = '💸 Repasse registrado'
     and texto not like '%' || to_char(date_trunc('month', hoje) - interval '1 month', 'MM/YYYY') || '%';

  -- =================================================================
  -- AVISOS
  -- =================================================================
  insert into avisos (academia_id, escopo, titulo, texto, fixado, publico, autor_id, expira_em) values
    (ac, 'geral', 'Bem-vindo à Academia Piloto! 👊',
     'Esta é uma academia de demonstração. Fuce à vontade em tudo.', true, true, adm, null),
    (ac, 'geral', 'Uniforme novo disponível',
     'Kimonos e camisas da academia na recepção.', false, true, adm, now() + interval '20 days');
  insert into avisos (academia_id, escopo, turma_id, titulo, texto, autor_id, expira_em) values
    (ac, 'turma', t_jj, 'Sexta é dia de técnica',
     'Tragam caderno: vamos montar a sequência de passagens.', pr_jj, now() + interval '10 days'),
    (ac, 'turma', t_judok, 'Festa das crianças',
     'Sábado depois da aula, cada um traz um lanche. 🎉', pr_judo, now() + interval '15 days');
  insert into avisos (academia_id, escopo, data, titulo, texto, autor_id) values
    (ac, 'dia', hoje, 'Hoje o ar-condicionado está em manutenção',
     'Tragam garrafa de água extra. 💧', adm);
  insert into avisos (academia_id, escopo, modalidade_id, titulo, texto, autor_id) values
    (ac, 'modalidade', mo_judo, 'Inscrições abertas para o Estadual',
     'Falem com o professor até sexta. Carteirinha da federação em dia!', pr_judo);

  -- =================================================================
  -- AULAS EXPERIMENTAIS (uma em cada etapa do funil)
  -- =================================================================
  insert into aulas_experimentais (academia_id, modalidade_id, professor_id, nome, telefone,
                                   nascimento, mensagem, status, criado_em, agendada_para) values
    (ac, mo_jj,   pr_jj,   'Visitante 01', '5500000000101', '1999-04-04',
     'Nunca treinei, posso ir?', 'nova', now() - interval '2 hours', null),
    (ac, mo_mt,   null,    'Visitante 02', '5500000000102', '1995-07-07',
     'Quero perder peso.', 'encaminhada', now() - interval '1 day', null),
    (ac, mo_judo, pr_judo, 'Visitante 03', '5500000000103', '2010-09-09',
     'É para meu filho de 16 anos.', 'agendada', now() - interval '3 days',
     (hoje + 2) + time '19:00'),
    (ac, mo_tkd,  pr_tkd,  'Visitante 04', '5500000000104', '2016-02-02',
     null, 'compareceu', now() - interval '6 days', (hoje - 4) + time '16:00'),
    (ac, mo_jj,   pr_jj,   'Visitante 05', '5500000000105', '1993-12-12',
     null, 'matriculou', now() - interval '20 days', (hoje - 18) + time '19:00'),
    (ac, mo_mt,   pr_mt,   'Visitante 06', '5500000000106', '2001-01-01',
     null, 'desistiu', now() - interval '25 days', (hoje - 22) + time '19:00');
  update aulas_experimentais set encaminhada_para = pr_mt where nome = 'Visitante 02' and academia_id = ac;

  -- =================================================================
  -- PENDÊNCIAS / RECADOS (além das automáticas de carteirinha)
  -- =================================================================
  insert into pendencias (academia_id, membro_id, evento_id, tipo, titulo, descricao,
                          visivel_aluno, prazo, criada_por) values
    (ac, alunos[1], null, 'documento', 'Trazer atestado médico',
     'Atestado de aptidão para atividade física (validade de 1 ano).', true, hoje + 7, pr_jj),
    (ac, alunos[2], null, 'conversa', 'Conversar sobre a graduação',
     'Avaliar troca de faixa no fim do ano.', false, null, pr_jj),
    (ac, alunos[4], null, 'pagamento', 'Mensalidade atrasada',
     'Lembrar com jeito no fim da aula.', false, null, adm),
    (ac, alunos[10], ev_camp, 'documento', 'Trazer RG para a pesagem',
     'Original ou cópia autenticada.', true, hoje + 18, pr_judo);

  -- Aluno 01 já respondeu o atestado (anexou a foto) → professor só confirma
  update pendencias
     set status = 'respondida', resposta = 'Já enviei a foto do atestado!',
         anexo_url = 'https://picsum.photos/seed/piloto-atestado/800/1100',
         respondida_em = now() - interval '3 hours'
   where membro_id = alunos[1] and titulo = 'Trazer atestado médico';

  -- Pendência em massa: mesmo recado para toda a turma de Judô Kids
  -- (no site isso é a função criar_pendencias_em_massa)
  insert into pendencias (academia_id, membro_id, tipo, titulo, descricao, prazo,
                          criada_por, grupo_id)
  select ac, mt.membro_id, 'outro', 'Trazer kimono branco no sábado',
         'Foto da turma para o fim de ano 📸', hoje + 6, pr_judo, v_grupo
    from matriculas mt where mt.turma_id = t_judok and mt.status = 'ativa';

  -- Aluno 08 com peso desatualizado (para aparecer no checklist do campeonato)
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, faixa)
  values (ev_camp, alunos[8], 'Sub-21', '-78 kg', 'Branca')
  on conflict do nothing;
  delete from medidas where perfil_id = (select perfil_id from membros where id = alunos[8])
     and data > hoje - 40;

  -- =================================================================
  -- FEEDBACKS
  -- =================================================================
  insert into feedbacks (academia_id, autor_id, tipo, sobre, texto, status, resposta) values
    (ac, null,      'sugestao', 'academia', 'Poderia ter aula de jiu-jitsu no sábado de manhã.', 'novo', null),
    (ac, alunos[2], 'elogio',   'aula',     'A aula de técnica de sexta está excelente!', 'lido', null),
    (ac, null,      'critica',  'academia', 'O vestiário feminino precisa de mais ganchos.', 'resolvido',
     'Instalamos 10 ganchos novos. Obrigado pelo aviso!'),
    (ac, alunos[9], 'sugestao', 'sistema',  'Seria legal receber aviso quando o professor postar material.', 'novo', null);

  -- =================================================================
  -- MATERIAL DE APOIO
  -- =================================================================
  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, adm, 'Regulamento interno', 'Regras de convivência e higiene no tatame.',
          'texto', null) returning id into mat;
  update materiais set conteudo = '1. Unhas cortadas. 2. Kimono limpo. 3. Chinelo fora do tatame. '
                               || '4. Respeito acima de tudo.' where id = mat;
  insert into material_destinos values (mat, 'academia', ac);

  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, pr_jj, 'Sequência de passagens — aula de sexta', 'Assista antes do treino.',
          'video', 'https://www.youtube.com/results?search_query=passagem+de+guarda+jiu+jitsu') returning id into mat;
  insert into material_destinos values (mat, 'turma', t_jj);

  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, pr_judo, 'Nage-waza da faixa azul (PDF)', 'Material para a próxima prova de faixa.',
          'pdf', 'https://example.com/apostila-exemplo.pdf') returning id into mat;
  insert into material_destinos values (mat, 'modalidade', mo_judo);

  -- Só para os competidores do Estadual
  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, conteudo, e_atividade, prazo)
  values (ac, pr_judo, 'Preparação para o Estadual 🏆',
          'Plano das 3 semanas antes do campeonato.', 'texto',
          'Semana 1: volume de randori. Semana 2: situações de luta e golden score. '
          || 'Semana 3: polimento, corte de peso controlado e descanso.',
          true, hoje + 18) returning id into mat;
  insert into material_destinos (material_id, alvo, alvo_id)
  select mat, 'aluno', membro_id from inscricoes_evento where evento_id = ev_camp;
  insert into material_progresso (material_id, membro_id, visto_em, concluido_em)
  select mat, membro_id, now() - interval '1 day', null
    from inscricoes_evento where evento_id = ev_camp limit 2;

  -- =================================================================
  -- FEED
  -- =================================================================
  for i in 1..6 loop
    insert into posts (academia_id, autor_id, aula_id, legenda, criado_em)
    values (ac,
            (array[pr_jj, alunos[1], alunos[2], pr_judo, alunos[11], pr_mt])[i],
            (select id from aulas where turma_id = (array[t_jj,t_jj,t_jj,t_judo,t_mt,t_mt])[i]
               and status = 'normal' order by data desc offset (i % 2) limit 1),
            (array['Treino pesado de hoje! Orgulho dessa turma 💪',
                   'Primeiro treino com a faixa azul 🔵',
                   'Rola bom demais hoje 🔥',
                   'Randori de quinta no capricho 🥋',
                   'Muay thai sem dó 🥊',
                   'Turma completa hoje, obrigada pela presença!'])[i],
            now() - make_interval(days => i * 2))
    returning id into post;

    insert into post_midias (post_id, tipo, url, ordem)
    select post, 'foto', 'https://picsum.photos/seed/piloto-post' || i || '-' || n || '/900/900', n
      from generate_series(1, 1 + i % 3) n;

    insert into post_marcacoes (post_id, membro_id)
    select post, alunos[n] from generate_series(1, 4) n where (n + i) % 2 = 0;

    insert into curtidas (post_id, membro_id)
    select post, alunos[n] from generate_series(1, 16) n where (n * i) % 3 <> 0;
  end loop;

  -- =================================================================
  -- CONSENTIMENTOS (todos com direito de imagem; alguns com biometria)
  -- =================================================================
  insert into consentimentos (perfil_id, academia_id, tipo, versao_termo, aceito_por, e_responsavel)
  select m2.perfil_id, ac, 'imagem', 'v1-exemplo',
         case when m2.id = any(criancas) then 'Responsável (exemplo)' else p2.nome end,
         m2.id = any(criancas)
    from membros m2 join perfis p2 on p2.id = m2.perfil_id
   where m2.academia_id = ac and m2.papel = 'aluno';
  insert into consentimentos (perfil_id, academia_id, tipo, versao_termo, aceito_por)
  select m2.perfil_id, ac, 'biometria', 'v1-exemplo', p2.nome
    from membros m2 join perfis p2 on p2.id = m2.perfil_id
   where m2.id = any(alunos[1:8]);

  -- =================================================================
  -- NOTIFICAÇÕES DE EXEMPLO (para o Aluno 01 e o professor)
  -- =================================================================
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select ac, perfil_id, x.tipo, x.titulo, x.texto, x.link
    from membros,
         (values ('aviso', 'Novo aviso da academia', 'Uniforme novo disponível.', '/avisos'),
                 ('vencimento', 'Mensalidade vence em 3 dias', 'Plano 2x por semana — R$ 120,00', '/mensalidades'),
                 ('material', 'Novo material', 'Sequência de passagens — aula de sexta', '/materiais'))
         x(tipo, titulo, texto, link)
   where id = alunos[1];
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select ac, perfil_id, x.tipo, x.titulo, x.texto, x.link
    from membros,
         (values ('aniversario', 'Aniversário chegando 🎂', 'Aluno 03 faz aniversário em 5 dias.', '/aniversarios'),
                 ('falta', 'Aluno sumido', 'Aluno 07 não vem há 3 semanas.', '/alunos'),
                 ('experimental', 'Nova aula experimental', 'Visitante 01 quer conhecer o jiu-jitsu.', '/experimentais'))
         x(tipo, titulo, texto, link)
   where id = pr_jj;
end $$;

-- Apaga e recria os 2 pilotos (e apaga o antigo Piloto Intermediário) (também pelo botão "Reiniciar pilotos" do painel master)
create or replace function recriar_pilotos() returns text
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is not null and not sou_master() then
    raise exception 'Só o master pode reiniciar os pilotos.';
  end if;
  delete from academias where slug in ('academia-piloto', 'clube-de-luta-exemplo', 'piloto-base', 'piloto-intermediario', 'piloto-completo');
  delete from perfis where email like '%.piloto@example.com'
     or email in ('admin.piloto@example.com','prof.piloto@example.com','aluno.piloto@example.com','responsavel.piloto@example.com',
                  'judo.piloto@example.com','muaythai.piloto@example.com','tkd.piloto@example.com','prof.judo.piloto@example.com',
                  'prof.muaythai.piloto@example.com','prof.tkd.piloto@example.com');

  -- As 2 academias piloto (Básico e Completo): mesmos alunos e dados, cada uma com seu plano
  perform criar_piloto('piloto-completo',      'Piloto Completo',      'completo',      '#7c3aed', '{"modo":"escuro","fonte":"esportiva"}', true);
  perform criar_piloto('piloto-base',          'Piloto Básico',        'base',          '#2563eb', '{"modo":"claro","fonte":"simples"}',    false);
  -- O plano Básico não tem mensalidades: tira esses dados do Piloto Básico
  delete from cobrancas   where academia_id in (select id from academias where slug = 'piloto-base');
  delete from assinaturas where membro_id in (select m.id from membros m join academias a on a.id = m.academia_id where a.slug = 'piloto-base');
  delete from repasses    where academia_id in (select id from academias where slug = 'piloto-base');
  delete from planos      where academia_id in (select id from academias where slug = 'piloto-base');
  update academias set mensalidade_por_professor = false where slug = 'piloto-base';
  update modalidades set cobrador_id = null where academia_id in (select id from academias where slug = 'piloto-base');
  delete from pendencias  where academia_id in (select id from academias where slug = 'piloto-base') and tipo = 'pagamento';
  -- logo provisória de cada piloto e a marca de "demonstração" (separa das academias reais)
  update academias set logo_url = '/marca/' || slug || '.svg' where slug in ('piloto-base', 'piloto-intermediario', 'piloto-completo');
  if exists (select 1 from information_schema.columns where table_name = 'academias' and column_name = 'demonstracao') then
    execute $q$update academias set demonstracao = true where slug like 'piloto-%' or slug in ('academia-piloto', 'clube-de-luta-exemplo')$q$;
  end if;
  -- novidades da atualização 37 (técnicas, programa por faixa e loja no Piloto Completo)
  if to_regprocedure('preparar_piloto_novidades()') is not null then
    execute 'select preparar_piloto_novidades()';
  end if;
  return 'Pilotos recriados em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
end $fn$;
revoke execute on function recriar_pilotos() from public, anon;
grant execute on function recriar_pilotos() to authenticated;

select recriar_pilotos();

-- Resumo do que foi criado
select
  (select count(*) from membros m join academias a on a.id = m.academia_id
    where a.slug = 'piloto-completo' and m.papel = 'aluno') as alunos,
  (select count(*) from aulas au join turmas t on t.id = au.turma_id
     join academias a on a.id = t.academia_id where a.slug = 'piloto-completo') as aulas,
  (select count(*) from presencas p join aulas au on au.id = p.aula_id
     join turmas t on t.id = au.turma_id join academias a on a.id = t.academia_id
    where a.slug = 'piloto-completo') as presencas;

-- Conteúdo de estudo, desafio e títulos das academias piloto
do $$
declare v_ac uuid;
begin
  if exists (select 1 from pg_proc where proname = 'gerar_desafios') then perform gerar_desafios(); end if;
  if exists (select 1 from pg_proc where proname = 'avaliar_conquistas') then perform avaliar_conquistas(); end if;
  update perfis p set user_id = u.id from auth.users u
   where p.user_id is null and lower(p.email) = lower(u.email)
     and not exists (select 1 from perfis x where x.user_id = u.id);
end $$;


-- #####################################################################
-- PARTE 32 — LIGAR LOGINS E MASTERS
-- #####################################################################

-- =====================================================================
-- PÓS-INSTALAÇÃO: liga os logins, confirma e-mails de teste e define masters
-- (rode depois de criar os usuários no Authentication; pode rodar de novo)
-- =====================================================================

-- Liga cada login ao cadastro com o mesmo e-mail
update perfis p
   set user_id = u.id
  from auth.users u
 where p.user_id is null
   and lower(p.email) = lower(u.email)
   and not exists (select 1 from perfis x where x.user_id = u.id);

-- Confirma os e-mails dos logins de teste do piloto
update auth.users
   set email_confirmed_at = coalesce(email_confirmed_at, now())
 where email like '%.piloto@%';

-- Seus logins pessoais viram master (veem e administram tudo)
insert into masters (user_id)
select id from auth.users
 where lower(email) in ('judo.matheus.alcantara@gmail.com', 'matheusalcan19@gmail.com')
on conflict do nothing;

-- Agenda os lembretes a cada 10 minutos (se a extensão pg_cron estiver ligada)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lembretes', '*/10 * * * *', 'select gerar_lembretes()');
  end if;
exception when others then
  raise notice 'Lembretes não agendados: %', sqlerrm;
end $$;

-- Confira: cada login, se está confirmado, ligado e em quais academias
select u.email,
       u.email_confirmed_at is not null                      as email_confirmado,
       coalesce(p.nome, '❌ sem cadastro com este e-mail')     as cadastro,
       exists (select 1 from masters m where m.user_id = u.id) as master,
       (select string_agg(a.slug || ' (' || mb.papel || ')', ', ')
          from membros mb join academias a on a.id = mb.academia_id
         where mb.perfil_id = p.id)                          as academias
  from auth.users u
  left join perfis p on p.user_id = u.id
 order by u.email;

-- instalação do zero já vem com todas as atualizações
insert into versoes_banco (versao) select generate_series(1, 39) on conflict do nothing;
