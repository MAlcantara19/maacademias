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
