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
