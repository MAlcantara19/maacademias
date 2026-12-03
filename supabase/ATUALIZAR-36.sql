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
