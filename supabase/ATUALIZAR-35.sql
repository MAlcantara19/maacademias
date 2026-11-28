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
