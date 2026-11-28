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
