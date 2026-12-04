-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 39
-- • Porcentagem de repasse de cada professor (vazio = a da academia)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 38) then
    raise exception 'Rode antes o ATUALIZAR-38.sql (e os anteriores que faltarem).';
  end if;
end $$;

-- ---------- REPASSE POR PROFESSOR ----------
-- null = usa academias.repasse_pct
alter table membros add column if not exists repasse_pct numeric(5,2);
alter table membros drop constraint if exists membros_repasse_pct_check;
alter table membros add constraint membros_repasse_pct_check check (repasse_pct is null or (repasse_pct >= 0 and repasse_pct <= 100));


insert into versoes_banco (versao) values (39) on conflict do nothing;
