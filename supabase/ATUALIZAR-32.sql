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
