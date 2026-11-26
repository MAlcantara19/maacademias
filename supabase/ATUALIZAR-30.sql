-- =====================================================================
-- MA ACADEMIAS — ATUALIZAÇÃO 30
-- • Cadastro: CPF do aluno e do responsável passam a ser opcionais
-- • Fila de graduação: quanto falta para a próxima faixa (view progresso_graduacao)
-- Rode no SQL Editor. NÃO apaga dados (pode rodar de novo sem problema).
-- =====================================================================

do $$ begin
  if not exists (select 1 from versoes_banco where versao = 29) then
    raise exception 'Rode antes o ATUALIZAR-29.sql (e os anteriores que faltarem).';
  end if;
end $$;


-- ---------- 1. CADASTRO: CPF OPCIONAL (só o nome é obrigatório) ----------
create or replace function status_cadastro(p_membro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m record; p record; r record; v_menor boolean; v_falta text[] := '{}'; v_saude record;
  v_termos text[] := array['matricula','riscos','saude','treinos','lgpd'];
  t text; v_par text;
begin
  select * into m from membros where id = p_membro;
  if m.id is null or not vejo_aluno(p_membro) then return null; end if;
  select * into p from perfis where id = m.perfil_id;
  v_menor := p.nascimento is not null and p.nascimento > (current_date - interval '18 years');

  if p.nascimento is null then v_falta := v_falta || 'Data de nascimento'::text; end if;
  if coalesce(p.endereco, '') = '' and coalesce(p.endereco_detalhe->>'rua', '') = '' then v_falta := v_falta || 'Endereço'::text; end if;
  if not v_menor and coalesce(p.telefone, '') = '' and coalesce(p.email, '') = '' then v_falta := v_falta || 'WhatsApp ou e-mail'::text; end if;

  if v_menor then
    v_termos := v_termos || array['retirada'];
    select rp.cpf, rp.telefone, x.parentesco into r
      from responsaveis x join perfis rp on rp.id = x.responsavel_id
     where x.dependente_id = p.id order by x.principal desc nulls last limit 1;
    if not found then v_falta := v_falta || 'Responsável legal'::text;
    else
      v_par := lower(coalesce(r.parentesco, ''));
      if coalesce(r.telefone, '') = '' then v_falta := v_falta || 'WhatsApp do responsável'::text; end if;
      if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_responsavel') then v_falta := v_falta || 'Documento do responsável'::text; end if;
      if v_par not in ('mãe','mae','pai') and not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'guarda')
        then v_falta := v_falta || 'Documento de guarda ou tutela'::text; end if;
    end if;
    if not exists (select 1 from documentos d where d.perfil_id = p.id and d.tipo = 'doc_aluno') then v_falta := v_falta || 'Certidão ou documento do aluno'::text; end if;
  end if;

  select * into v_saude from fichas_saude where perfil_id = p.id;
  if not found then v_falta := v_falta || 'Ficha de saúde'::text;
  elsif v_saude.validade < current_date then v_falta := v_falta || 'Ficha de saúde vencida (renovar)'::text; end if;
  if coalesce(p.contato_emergencia_tel, '') = '' then v_falta := v_falta || 'Telefone de emergência'::text; end if;

  -- documentos com validade (atestado, carteirinha da federação…): vale o mais recente de cada tipo
  for t in select d.tipo from documentos d where d.perfil_id = p.id and d.tipo <> 'ficha_pdf'
             group by d.tipo having max(coalesce(d.validade, 'infinity'::date)) < current_date loop
    v_falta := v_falta || ('Documento vencido: ' || case t when 'atestado' then 'atestado médico' when 'doc_responsavel' then 'documento do responsável'
      when 'doc_aluno' then 'documento do aluno' when 'guarda' then 'termo de guarda' else t end);
  end loop;

  foreach t in array v_termos loop
    if not exists (select 1 from assinaturas_termos a where a.perfil_id = p.id and a.termo = t and a.aceito
                     and (not v_menor or a.assinante_papel = 'responsavel')) then
      v_falta := v_falta || ('Termo: ' || case t when 'matricula' then 'matrícula e serviços' when 'riscos' then 'ciência dos riscos'
        when 'saude' then 'declaração de saúde' when 'treinos' then 'participação nos treinos' when 'lgpd' then 'privacidade (LGPD)'
        when 'retirada' then 'retirada do menor' else t end);
    end if;
  end loop;

  return jsonb_build_object('menor', v_menor, 'pendencias', to_jsonb(v_falta), 'completo', coalesce(array_length(v_falta, 1), 0) = 0,
                            'status', m.cadastro_status, 'concluido_em', m.cadastro_concluido_em,
                            'saude_validade', v_saude.validade);
end $$;


-- ---------- 2. FILA DE GRADUAÇÃO: quanto falta para a próxima faixa ----------
-- Todos os alunos com regra de graduação (não só quem já está pronto)
create or replace view progresso_graduacao with (security_invoker = true) as
with ultima as (
  select distinct on (g.membro_id, g.modalidade_id)
         g.membro_id, g.modalidade_id, g.faixa, g.grau, g.data
    from graduacoes g
   order by g.membro_id, g.modalidade_id, g.data desc
), conta as (
  select u.*, (select count(*) from presencas p join aulas a on a.id = p.aula_id
                 join turmas t on t.id = a.turma_id
                where p.membro_id = u.membro_id and t.modalidade_id = u.modalidade_id
                  and a.data >= u.data)::int as aulas_na_faixa
    from ultima u
)
select m.academia_id, c.membro_id, c.modalidade_id, mo.nome as modalidade,
       pf.nome, pf.apelido, pf.foto_url, c.faixa, c.grau, c.data as desde,
       mo.graduacoes[array_position(mo.graduacoes, c.faixa) + 1] as proxima_faixa,
       r.min_aulas, r.min_meses, r.idade_minima,
       c.aulas_na_faixa,
       (extract(year from age(current_date, c.data)) * 12 + extract(month from age(current_date, c.data)))::int as meses_na_faixa,
       greatest(r.min_aulas - c.aulas_na_faixa, 0) as faltam_aulas,
       greatest(r.min_meses - (extract(year from age(current_date, c.data)) * 12 + extract(month from age(current_date, c.data)))::int, 0) as faltam_meses
  from conta c
  join membros m      on m.id = c.membro_id and m.ativo
  join perfis pf      on pf.id = m.perfil_id
  join modalidades mo on mo.id = c.modalidade_id
  join regras_graduacao r on r.modalidade_id = c.modalidade_id and r.faixa = c.faixa
 where mo.graduacoes[array_position(mo.graduacoes, c.faixa) + 1] is not null;
grant select on progresso_graduacao to authenticated;


insert into versoes_banco (versao) values (30) on conflict do nothing;
