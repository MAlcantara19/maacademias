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
