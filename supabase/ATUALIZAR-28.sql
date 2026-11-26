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
