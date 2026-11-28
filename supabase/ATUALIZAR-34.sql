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
