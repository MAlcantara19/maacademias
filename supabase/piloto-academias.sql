-- =====================================================================
-- MA ACADEMIAS — ACADEMIAS PILOTO (dados de demonstração)
-- Cria 2 academias com os MESMOS alunos e dados, uma por plano:
--   /piloto-base (Básico)  ·  /piloto-completo
-- Os logins de teste entram nas 2 (troque de academia pelo menu).
-- Rode DEPOIS do banco-academias.sql. Rodar de novo recria SÓ a Academia
-- Piloto (as outras academias não são tocadas).
-- Pode rodar de novo quando quiser: ele apaga o piloto antigo e recria,
-- com as datas sempre atualizadas em relação a hoje.
--
-- Cria (histórico desde julho de 2025, para os gráficos ficarem cheios):
--   • Academia Piloto (completa, todos os módulos ligados)
--   • Clube de Luta Exemplo (simples, só para o diretório/mapa)
--   • 4 modalidades, um professor para cada, 1 admin que também dá aula,
--     1 dona que é só admin, 24 alunos, 4 crianças, 5 crianças do projeto social,
--     2 responsáveis, 7 turmas (uma de projeto social), horários da semana
--   • chamadas desde jul/2025, com férias, feriados, atrasos e um aluno "sumido"
--   • histórico de faixas, peso de 14 em 14 dias (uns sobem, outros descem,
--     outros cortam peso antes dos campeonatos), classes e categorias de peso
--   • fotos (bonequinhos) de quase todos os alunos e de toda a equipe
--   • mensalidades desde jul/2025: jiu-jitsu e muay thai pela academia;
--     judô e taekwondo cobrados pelos professores, com repasse de 40%
--   • campeonato com inscritos, cronograma de pesagem por categoria,
--     prova de faixa, eventos, feriado e um evento de teste de lembrete
--   • ausências avisadas (justificada, não justificada e pendente),
--     pendências/recados (uma respondida, uma em massa) e um aluno que saiu
--   • checklist do campeonato com atletas prontos e não prontos
--   • carteirinhas (com histórico 2025/2026 e da federação)
--   • planos, mensalidades pagas e atrasadas com recibo
--   • avisos, aulas experimentais no funil, feedbacks
--   • material de apoio (geral, por turma e só para competidores)
--   • posts no feed com fotos, curtidas e marcações
--
-- Logins de teste: crie no Supabase em Authentication → Add user
-- (marque "Auto Confirm User"), com qualquer senha:
--   admin.piloto@example.com        → admin da academia (também dá aula de jiu-jitsu)
--   dona.piloto@example.com         → dona da academia (só admin, não dá aula)
--   prof.piloto@example.com         → professor de jiu-jitsu
--   aluno.piloto@example.com        → Aluno 01
--   responsavel.piloto@example.com  → responsável pela Criança 01 e 02
--   prof.judo.piloto@example.com     → professor de judô (só vê os alunos dele)
--   prof.muaythai.piloto@example.com → professora de muay thai
--   prof.tkd.piloto@example.com      → professor de taekwondo
--   judo.piloto@example.com         → aluno de judô (Aluno 14)
--   muaythai.piloto@example.com     → aluno de muay thai (Aluno 12)
--   tkd.piloto@example.com          → aluno de taekwondo e muay thai (Aluno 15)
-- O login se liga ao perfil sozinho pelo e-mail.
-- =====================================================================

-- ---------- Limpa o piloto anterior ----------
-- Confere se as atualizações necessárias já foram rodadas
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'atividade_master') then
    raise exception 'Rode antes o arquivo ATUALIZAR-06.sql (e os anteriores que faltarem).';
  end if;
  if not exists (select 1 from pg_proc where proname = 'colegas_da_turma') then
    raise exception 'Rode antes o arquivo ATUALIZAR-07.sql.';
  end if;
  if not exists (select 1 from pg_proc where proname = 'ajustar_ao_plano') then
    raise exception 'Rode antes os arquivos ATUALIZAR-08, 09 e 10.';
  end if;
  if not exists (select 1 from versoes_banco where versao = 32) then
    raise exception 'Rode antes o ATUALIZAR-32.sql (e os anteriores que faltarem).';
  end if;
end $$;

-- (a limpeza do piloto antigo fica dentro de recriar_pilotos(), mais abaixo)

-- Ajudante temporário: cria pessoa + vínculo e devolve o id do membro
create or replace function pil_pessoa(
  p_acad uuid, p_nome text, p_email text, p_sexo text, p_nasc date, p_papel text
) returns uuid language plpgsql as $$
declare v_perfil uuid; v_membro uuid;
begin
  select id into v_perfil from perfis where email = p_email;
  if v_perfil is null then
    insert into perfis (nome, email, sexo, nascimento, trocar_senha)
    values (p_nome, p_email, p_sexo, p_nasc, false)
    returning id into v_perfil;
  end if;
  insert into membros (academia_id, perfil_id, papel)
  values (p_acad, v_perfil, p_papel)
  returning id into v_membro;
  return v_membro;
end $$;

create or replace function criar_piloto(p_slug text, p_nome text, p_plano text, p_cor text, p_tema jsonb, p_primeira boolean)
returns void language plpgsql as $$
declare
  ac   uuid;  ac2 uuid;
  mo_jj uuid; mo_judo uuid; mo_mt uuid; mo_tkd uuid;
  adm uuid; pr_jj uuid; pr_judo uuid; pr_mt uuid; pr_tkd uuid;
  pr_jj_admin uuid;
  t_jj uuid; t_jjk uuid; t_judo uuid; t_judok uuid; t_mt uuid; t_tkd uuid;
  alunos uuid[] := '{}';
  criancas uuid[] := '{}';
  resp1 uuid; resp2 uuid;
  m uuid; pf uuid; i int; k int;
  h record; d date; v_aula uuid; v_chance int; v_hash int;
  cl_s21 uuid; cl_sen uuid; cl_s15 uuid;
  ev_camp uuid; ev_prova uuid; ev_teste uuid;
  plano_2x uuid; plano_livre uuid; plano_kids uuid;
  mat uuid; post uuid; v_grupo uuid := gen_random_uuid();
  formas text[] := array['pix','cartao','dinheiro','pix'];
  hoje date := current_date;
  v_inicio date := date '2025-07-01';   -- começo do histórico de demonstração
  dona uuid; t_social uuid; social uuid[] := '{}';
  plano_judo uuid; plano_judok uuid; plano_tkd uuid;
begin
  -- =================================================================
  -- ACADEMIAS
  -- =================================================================
  insert into academias (slug, nome, slogan, sobre, endereco, cidade,
    latitude, longitude, maps_url, whatsapp, instagram, email,
    cores, no_diretorio, modulos, modos_chamada, qr_fixo_token)
  values (p_slug, p_nome, 'Treino sério, ambiente de família.',
    'Esta é uma academia de demonstração do plano ' || p_nome || '. Aqui vai a história: quando começou, quem fundou, as conquistas e o que '
    || 'a academia acredita. Jiu-jitsu, judô, muay thai e taekwondo para todas as idades.',
    -- cada piloto numa praça de Três Rios, para a busca "perto de mim" mostrar distâncias diferentes
    case when p_slug = 'piloto-base' then 'Praça da Vila' else 'Praça São Sebastião — Centro' end, 'Três Rios - RJ',
    case when p_slug = 'piloto-base' then -22.10761 else -22.11663 end,
    case when p_slug = 'piloto-base' then -43.19255 else -43.20949 end,
    case when p_slug = 'piloto-base' then 'https://maps.google.com/?q=-22.10761,-43.19255' else 'https://maps.google.com/?q=-22.11663,-43.20949' end,
    '5500000000000', '@academiapiloto', 'contato@example.com',
    jsonb_build_object('primaria', p_cor, 'secundaria', '#0b0b12'),
    true,
    '{"sobre":true,"propaganda":true,"calendario":true,"avisos":true,"ranking":true,
      "feed":true,"materiais":true,"mensalidades":true,"carteirinha":true,
      "campeonatos":true,"aula_experimental":true,"feedback":true,"ia":true,"tecnicas":false,"galeria":true}',
    array['manual','qr_fixo','facial'], 'PILOTO-QR-' || upper(p_plano))
  returning id into ac;
  -- o plano decide o que fica ligado (o banco tira sozinho o que o plano não tem)
  execute 'update academias set plano = $1, tema = $2, modos_chamada = array[''manual'',''qr_fixo'',''facial''],
           lembrete_peso_semanal = true, gerar_mensalidades_auto = true, alerta_mensalidades_atrasadas = 2 where id = $3'
    using p_plano, p_tema, ac;

  update academias set pix_chave = 'contato@example.com', pix_nome = upper(p_nome), pix_cidade = 'TRES RIOS'
   where id = ac;

  -- Dois pedidos de cadastro esperando aprovação (vindos do link da academia)
  insert into solicitacoes_cadastro (academia_id, nome, email, telefone, nascimento, sexo, modalidade_id,
                                     responsavel_nome, responsavel_tel, aceite_imagem, mensagem)
  values
    (ac, 'Novo Aluno 01', 'novo01.piloto@example.com', '5500000000301', '1997-03-03', 'M', null, null, null, true,
     'Treinei 1 ano em outra academia.'),
    (ac, 'Nova Criança 01', null, null, '2016-06-06', 'F', null, 'Responsável Nova', '5500000000302', true,
     'Quer começar no judô kids.');

  if p_primeira then
    insert into academias (slug, nome, slogan, cidade, latitude, longitude,
      whatsapp, cores, no_diretorio)
    values ('clube-de-luta-exemplo', 'Clube de Luta Exemplo', 'Segunda academia do mapa.',
      'Juiz de Fora - MG', -21.7642, -43.3503, '5500000000000',
      '{"primaria":"#dc2626","secundaria":"#111111"}', true)
    returning id into ac2;
  end if;

  insert into propagandas (academia_id, titulo, texto, imagem_url, ordem)
  values
    (ac, 'Matrículas abertas', 'Primeira aula grátis em qualquer modalidade!',
     'https://picsum.photos/seed/piloto-banner1/1200/500', 1),
    (ac, 'Turma Kids', 'Disciplina e diversão a partir dos 5 anos.',
     'https://picsum.photos/seed/piloto-banner2/1200/500', 2);

  -- =================================================================
  -- MODALIDADES
  -- =================================================================
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Jiu-jitsu', 'Arte suave, foco em solo e finalizações.', '#2563eb', '🥋',
          array['Branca','Azul','Roxa','Marrom','Preta'], 1) returning id into mo_jj;
  update modalidades set cores_graduacoes = array['#f5f5f5','#1d4ed8','#7c3aed','#78350f','#111111'] where id = mo_jj;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Judô', 'Projeções, imobilizações e disciplina.', '#7c3aed', '🥋',
          array['Branca','Azul','Amarela','Laranja','Verde','Roxa','Marrom','Preta'], 2) returning id into mo_judo;
  update modalidades set cores_graduacoes = array['#f5f5f5','#1d4ed8','#facc15','#f97316','#16a34a','#7c3aed','#78350f','#111111'] where id = mo_judo;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, graus_max, ordem)
  values (ac, 'Muay Thai', 'Trocação em pé, condicionamento forte.', '#dc2626', '🥊',
          array['Branco','Vermelho','Azul','Preto'], 0, 3) returning id into mo_mt;
  update modalidades set cores_graduacoes = array['#f5f5f5','#dc2626','#1d4ed8','#111111'] where id = mo_mt;
  insert into modalidades (academia_id, nome, descricao, cor, icone, graduacoes, ordem)
  values (ac, 'Taekwondo', 'Chutes, agilidade e formas (poomsae).', '#059669', '🦵',
          array['Branca','Amarela','Verde','Azul','Vermelha','Preta'], 4) returning id into mo_tkd;
  update modalidades set cores_graduacoes = array['#f5f5f5','#facc15','#16a34a','#1d4ed8','#dc2626','#111111'] where id = mo_tkd;

  if p_primeira then
    insert into modalidades (academia_id, nome, cor, graduacoes)
    values (ac2, 'MMA', '#dc2626', array['Iniciante','Intermediário','Avançado']),
           (ac2, 'Boxe', '#f59e0b', array['Iniciante','Intermediário','Avançado']);
  end if;

  -- =================================================================
  -- EQUIPE
  -- =================================================================
  adm     := pil_pessoa(ac, 'Admin Piloto',          'admin.piloto@example.com',        'M', '1985-05-10', 'admin');
  pr_jj   := pil_pessoa(ac, 'Professor Jiu-jitsu',   'prof.piloto@example.com',    'M', '1990-03-15', 'professor');
  pr_judo := pil_pessoa(ac, 'Professor Judô',        'prof.judo.piloto@example.com',    'M', '1992-08-20', 'professor');
  pr_mt   := pil_pessoa(ac, 'Professora Muay Thai',  'prof.muaythai.piloto@example.com','F', '1994-11-02', 'professor');
  pr_tkd  := pil_pessoa(ac, 'Professor Taekwondo',   'prof.tkd.piloto@example.com',     'M', '1988-01-25', 'professor');
  -- O admin também dá aula de jiu-jitsu (mostra que dá pra ter os dois papéis)
  pr_jj_admin := pil_pessoa(ac, 'Admin Piloto', 'admin.piloto@example.com', 'M', '1985-05-10', 'professor');
  -- A dona: só admin (não dá aula), vê tudo
  dona := pil_pessoa(ac, 'Dona Piloto', 'dona.piloto@example.com', 'F', '1981-02-14', 'admin');
  -- Foto (bonequinho) e WhatsApp de toda a equipe
  update perfis set foto_url = 'https://api.dicebear.com/9.x/adventurer/svg?seed=' || replace(nome, ' ', '') || '&backgroundColor=b6e3f4,c0aede,d1d4f9',
                    telefone = coalesce(telefone, '550000000' || (500 + abs(hashtext(email)) % 400))
   where email in ('admin.piloto@example.com', 'dona.piloto@example.com', 'prof.piloto@example.com', 'prof.judo.piloto@example.com',
                   'prof.muaythai.piloto@example.com', 'prof.tkd.piloto@example.com');

  insert into professores_modalidades (membro_id, modalidade_id, whatsapp_publico, bio, graduacao) values
    (pr_jj,       mo_jj,   '5500000000001', 'Faixa preta, 15 anos de tatame. Foco em competição.', 'Faixa preta 2º grau'),
    (pr_jj_admin, mo_jj,   '5500000000000', 'Fundador da academia. Aulas de técnica às sextas.',  'Faixa preta 4º grau'),
    (pr_judo,     mo_judo, '5500000000002', 'Faixa preta, árbitro estadual.',                       'Faixa preta 2º dan'),
    (pr_mt,       mo_mt,   '5500000000003', 'Ex-atleta profissional, treino forte e técnico.',      'Kruang preto'),
    (pr_tkd,      mo_tkd,  '5500000000004', 'Especialista em poomsae e turma infantil.',             'Faixa preta 3º dan');

  -- =================================================================
  -- TURMAS E HORÁRIOS (0 = domingo ... 6 = sábado)
  -- =================================================================
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_jj, pr_jj, 'Jiu-jitsu Adulto', 'adulto', 25, '#2563eb') returning id into t_jj;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_jj, pr_jj, 'Jiu-jitsu Kids', 'infantil', 15, '#60a5fa') returning id into t_jjk;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_judo, pr_judo, 'Judô Adulto', 'adulto', 20, '#7c3aed') returning id into t_judo;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor)
    values (ac, mo_judo, pr_judo, 'Judô Kids', 'infantil', 15, '#a78bfa') returning id into t_judok;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, cor)
    values (ac, mo_mt, pr_mt, 'Muay Thai', 'adulto', '#dc2626') returning id into t_mt;
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, cor)
    values (ac, mo_tkd, pr_tkd, 'Taekwondo', 'todas as idades', '#059669') returning id into t_tkd;

  insert into horarios (turma_id, dia_semana, hora_inicio, hora_fim, tipo_treino, local, vale_de) values
    -- Jiu-jitsu adulto: seg leve, qua pesado, sex técnico
    (t_jj, 1, '19:00', '20:30', 'leve',    'Tatame 1', v_inicio),
    (t_jj, 3, '19:00', '20:30', 'pesado',  'Tatame 1', v_inicio),
    (t_jj, 5, '19:00', '20:30', 'técnico', 'Tatame 1', v_inicio),
    (t_jjk, 2, '17:00', '18:00', 'kids',   'Tatame 1', v_inicio),
    (t_jjk, 4, '17:00', '18:00', 'kids',   'Tatame 1', v_inicio),
    -- Judô: ter/qui
    (t_judo, 2, '19:00', '20:30', 'técnico', 'Tatame 2', v_inicio),
    (t_judo, 4, '19:00', '20:30', 'randori', 'Tatame 2', v_inicio),
    (t_judok, 6, '09:00', '10:00', 'kids',   'Tatame 2', v_inicio),
    -- Muay Thai: seg/qua (mesmo horário do jiu-jitsu, outro espaço)
    (t_mt, 1, '19:00', '20:00', 'técnico', 'Sala de luta', v_inicio),
    (t_mt, 3, '19:00', '20:00', 'pesado',  'Sala de luta', v_inicio),
    -- Taekwondo: seg e qua, três horários seguidos
    (t_tkd, 1, '16:00', '17:00', 'kids',    'Tatame 2', v_inicio),
    (t_tkd, 1, '17:00', '18:00', 'técnico', 'Tatame 2', v_inicio),
    (t_tkd, 3, '16:00', '17:00', 'kids',    'Tatame 2', v_inicio),
    (t_tkd, 3, '17:00', '18:00', 'poomsae', 'Tatame 2', v_inicio);

  -- =================================================================
  -- ALUNOS (16 jovens/adultos) — idades e pesos variados
  -- =================================================================
  for i in 1..16 loop
    m := pil_pessoa(ac,
      'Aluno ' || lpad(i::text, 2, '0'),
      case i when 1 then 'aluno.piloto@example.com' when 12 then 'muaythai.piloto@example.com'
             when 14 then 'judo.piloto@example.com' when 15 then 'tkd.piloto@example.com'
             else 'aluno' || lpad(i::text, 2, '0') || '.piloto@example.com' end,
      case when i % 4 = 0 then 'F' else 'M' end,
      make_date(1990 + (i * 7) % 20, 1 + (i * 5) % 12, 1 + (i * 3) % 28),
      'aluno');
    alunos := alunos || m;
  end loop;

  -- Telefone (WhatsApp), "aluno desde", foto para metade (a outra metade
  -- mostra o bonequinho padrão) e último acesso ao site
  for i in 1..16 loop
    -- 1 a 6 já treinavam antes do histórico; 7 a 16 foram entrando mês a mês
    update membros set entrou_em = case when i <= 6 then v_inicio - (400 - i * 40) else least(hoje - 20, v_inicio + (i - 6) * 34) end
     where id = alunos[i];
    update perfis set
      telefone = '55000000002' || lpad(i::text, 2, '0'),
      foto_url = case when i % 5 <> 0
                      then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Aluno' || i end,
      ultimo_acesso = case when i % 3 <> 0 then now() - make_interval(hours => i * 9) end
     where id = (select perfil_id from membros where id = alunos[i]);
  end loop;
  -- Aluno 15 é novato (entrou há 10 dias)
  update membros set entrou_em = hoje - 10 where id = alunos[15];

  -- Aniversário de alguém daqui a poucos dias (para aparecer o aviso)
  update perfis set nascimento = make_date(2000, extract(month from hoje + 5)::int,
                                           least(extract(day from hoje + 5)::int, 28))
   where email = 'aluno03.piloto@example.com';

  -- Apelidos (público e interno)
  update perfis set apelido = 'Tanque'   where email = 'aluno02.piloto@example.com';
  update perfis set apelido = 'Formiga'  where email = 'aluno05.piloto@example.com';
  update membros set apelido_interno = 'Sempre chega atrasado' where id = alunos[4];
  update membros set observacoes = 'Lesão antiga no ombro direito — evitar kimura forte.' where id = alunos[6];

  -- Crianças (sem login) e responsáveis
  for i in 1..4 loop
    m := pil_pessoa(ac, 'Criança ' || lpad(i::text, 2, '0'),
                    'crianca' || lpad(i::text, 2, '0') || '.piloto@example.com',
                    case when i % 2 = 0 then 'F' else 'M' end,
                    make_date(2015 + i, 1 + i * 2, 10 + i), 'aluno');
    criancas := criancas || m;
  end loop;
  -- (crianças não terão login: o e-mail fica só para o piloto poder ser recriado)

  select id into resp1 from perfis where email = 'responsavel.piloto@example.com';
  if resp1 is null then
    insert into perfis (nome, email, sexo, telefone, trocar_senha)
      values ('Responsável 01', 'responsavel.piloto@example.com', 'F', '5500000000010', false)
      returning id into resp1;
  end if;
  select id into resp2 from perfis where email = 'responsavel02.piloto@example.com';
  if resp2 is null then
    insert into perfis (nome, email, sexo, telefone, trocar_senha)
      values ('Responsável 02', 'responsavel02.piloto@example.com', 'M', '5500000000011', false)
      returning id into resp2;
  end if;

  insert into responsaveis (responsavel_id, dependente_id, parentesco)
  select resp1, perfil_id, 'mãe' from membros where id in (criancas[1], criancas[2]) on conflict do nothing;
  insert into responsaveis (responsavel_id, dependente_id, parentesco)
  select resp2, perfil_id, 'pai' from membros where id in (criancas[3], criancas[4]) on conflict do nothing;

  -- =================================================================
  -- MATRÍCULAS
  -- =================================================================
  insert into matriculas (turma_id, membro_id, desde)
  select t_jj, alunos[x], hoje - 200 from generate_series(1, 10) g(x);
  insert into matriculas (turma_id, membro_id, desde)
  select t_judo, alunos[x], hoje - 200 from generate_series(7, 14) g(x);     -- 7 a 10 fazem os dois
  insert into matriculas (turma_id, membro_id, desde)
  select t_mt, alunos[x], hoje - 150 from generate_series(11, 16) g(x);
  insert into matriculas (turma_id, membro_id, desde)
  select t_tkd, alunos[x], hoje - 150 from generate_series(14, 16) g(x);
  insert into matriculas (turma_id, membro_id, desde) values
    (t_jjk, criancas[1], hoje - 200), (t_jjk, criancas[2], hoje - 200),
    (t_judok, criancas[3], hoje - 200), (t_judok, criancas[4], hoje - 200),
    (t_tkd, criancas[1], hoje - 120);
  update membros set entrou_em = v_inicio + 20 * array_position(criancas, id) where id = any(criancas);
  update perfis set foto_url = 'https://api.dicebear.com/9.x/adventurer/svg?seed=' || replace(nome, ' ', '')
   where id in (select perfil_id from membros where id = any(criancas));
  update matriculas set desde = hoje - 10 where membro_id = alunos[15];
  -- Jiu-jitsu Kids lotado, com fila de espera
  update turmas set vagas = 2 where id = t_jjk;
  insert into lista_espera (academia_id, turma_id, nome, telefone, observacao, criado_em) values
    (ac, t_jjk, 'Criança da Fila 01', '5500000000401', 'Mãe prefere terça', now() - interval '12 days'),
    (ac, t_jjk, 'Criança da Fila 02', '5500000000402', null, now() - interval '4 days');

  -- Exemplo de matrícula trancada
  update matriculas set status = 'trancada' where membro_id = alunos[16] and turma_id = t_tkd;

  -- Mais 8 alunos espalhados pelas modalidades (judô, muay thai, taekwondo)
  for i in 17..24 loop
    m := pil_pessoa(ac, 'Aluno ' || i, 'aluno' || i || '.piloto@example.com',
                    case when i % 3 = 0 then 'F' else 'M' end,
                    make_date(case when i in (19, 20) then 2014 + (i % 3) else 1985 + (i * 3) % 25 end, 1 + i % 12, 1 + i % 27), 'aluno');
    alunos := alunos || m;
    update membros set entrou_em = v_inicio + 60 + (i - 17) * 35 where id = m;
    update perfis set telefone = '5500000000' || (300 + i),
                      foto_url = case when i % 4 <> 1 then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Aluno' || i end
     where id = (select perfil_id from membros where id = m);
    insert into matriculas (turma_id, membro_id, desde)
    values ((array[t_judo, t_judo, t_judok, t_judok, t_mt, t_mt, t_tkd, t_tkd])[i - 16], m, hoje - 150);
  end loop;

  -- Turma de projeto social (sem mensalidade): judô para crianças do bairro, sábado
  insert into turmas (academia_id, modalidade_id, professor_id, nome, publico, vagas, cor, tipo)
    values (ac, mo_judo, pr_judo, 'Judô Social', 'infantil · projeto social', 20, '#16a34a', 'social') returning id into t_social;
  insert into horarios (turma_id, dia_semana, hora_inicio, hora_fim, tipo_treino, local, vale_de)
    values (t_social, 6, '10:00', '11:00', 'kids', 'Tatame 2', v_inicio);
  for i in 1..5 loop
    m := pil_pessoa(ac, 'Criança Social ' || lpad(i::text, 2, '0'), 'social' || lpad(i::text, 2, '0') || '.piloto@example.com',
                    case when i % 2 = 0 then 'F' else 'M' end, make_date(2014 + i % 4, 1 + i * 2, 5 + i), 'aluno');
    social := social || m;
    update membros set entrou_em = v_inicio + 30 * i where id = m;
    update perfis set foto_url = case when i <> 3 then 'https://api.dicebear.com/9.x/adventurer/svg?seed=Social' || i end
     where id = (select perfil_id from membros where id = m);
    insert into matriculas (turma_id, membro_id, desde) values (t_social, m, v_inicio + 30 * i);
  end loop;

  -- Cada matrícula começa no dia em que o aluno entrou
  update matriculas mt set desde = mb.entrou_em
    from membros mb where mb.id = mt.membro_id and mb.academia_id = ac;

  -- =================================================================
  -- CHAMADAS DESDE JULHO DE 2025
  -- Cada aluno tem uma "frequência" diferente; alguns atrasam; nas férias
  -- (julho, dezembro e janeiro) vem menos gente; o Aluno 07 sumiu há 3 semanas.
  -- =================================================================
  insert into aulas (turma_id, horario_id, data, hora_inicio, hora_fim, tipo_treino, observacao)
  select hr.turma_id, hr.id, g::date, hr.hora_inicio, hr.hora_fim, hr.tipo_treino,
         case when hr.tipo_treino = 'pesado' then 'Rola de 6 min, troca a cada round.'
              when hr.tipo_treino = 'técnico' then 'Passagem de guarda e raspagens.' end
    from horarios hr
    join turmas tu on tu.id = hr.turma_id and tu.academia_id = ac
    cross join generate_series(v_inicio, hoje - 1, interval '1 day') g
   where extract(dow from g)::int = hr.dia_semana
  on conflict (turma_id, data, hora_inicio) do nothing;

  -- Feriados nacionais e o recesso de fim de ano: aula cancelada
  update aulas au set status = 'cancelada', observacao = 'Feriado'
    from turmas tu
   where tu.id = au.turma_id and tu.academia_id = ac
     and (to_char(au.data, 'MM-DD') in ('09-07', '10-12', '11-02', '11-15', '11-20', '12-25', '01-01', '04-21', '05-01', '06-04')
          or au.data between date '2025-12-22' and date '2026-01-04');

  insert into presencas (aula_id, membro_id, metodo, chegou_em, atraso_min, confirmado_por)
  select au.id, mt.membro_id,
         (array['manual','qr_fixo','qr_fixo','facial'])[1 + z.hs % 4],
         (au.data + au.hora_inicio)::timestamp at time zone 'America/Sao_Paulo',
         case when z.kk = 4 then 10 + z.hs % 15           -- o atrasado de sempre
              when z.hs % 10 = 0 then 5 + z.hs % 20       -- atraso eventual
              else 0 end,
         tu.professor_id
    from aulas au
    join turmas tu on tu.id = au.turma_id and tu.academia_id = ac
    join matriculas mt on mt.turma_id = au.turma_id and mt.desde <= au.data
                      and (mt.ate is null or au.data <= mt.ate)
                      and (mt.status <> 'trancada' or au.data < hoje - 30)
    cross join lateral (select array_position(alunos, mt.membro_id) as kk,
                               abs(hashtext(mt.membro_id::text || au.data::text || au.hora_inicio::text)) as hs) z
   where au.status = 'normal'
     and z.hs % 100 < (case
           when z.kk in (1, 2) then 95                   -- os mais assíduos
           when z.kk in (3, 8) then 85
           when z.kk = 7 and au.data > hoje - 21 then 0  -- sumiu
           when z.kk is null then 80                     -- crianças
           else 55 + (z.kk * 3) % 30 end
         - case when extract(month from au.data) in (1, 7) then 25 when extract(month from au.data) = 12 then 15 else 0 end
         + case when extract(month from au.data) in (3, 9, 10) then 5 else 0 end);

  -- Uma aula cancelada (feriado) para aparecer no calendário
  update aulas set status = 'cancelada', observacao = 'Feriado municipal'
   where id = (select id from aulas where turma_id = t_jj order by data desc limit 1);
  delete from presencas
   where aula_id in (select id from aulas where status = 'cancelada');

  -- =================================================================
  -- FALTAS JUSTIFICADAS E SAÍDA DE ALUNO
  -- =================================================================
  -- justificada (lesão), não justificada (passeio), e uma ainda pendente
  insert into ausencias (membro_id, de, ate, motivo, observacao, status, avaliada_por, avaliada_em)
  values
    (alunos[6],  hoje - 30, hoje - 16, 'lesao',   'Lesão no ombro, liberado pelo médico.',
     'justificada', pr_jj, now() - interval '29 days'),
    (alunos[12], hoje - 12, hoje - 8,  'passeio', 'Viagem de férias com a família.',
     'nao_justificada', pr_judo, now() - interval '11 days'),
    (alunos[3],  hoje - 3,  hoje + 4,  'estudos', 'Semana de provas na faculdade.',
     'pendente', null, null);
  update ausencias a set avisada_por = m.perfil_id from membros m where m.id = a.membro_id;
  delete from presencas p using aulas a, ausencias j
   where a.id = p.aula_id and j.membro_id = p.membro_id
     and a.data between j.de and j.ate;

  -- Aluno 13 saiu da academia há 15 dias (mudou de cidade)
  update matriculas set status = 'encerrada', ate = hoje - 15 where membro_id = alunos[13];
  delete from presencas p using aulas a
   where a.id = p.aula_id and p.membro_id = alunos[13] and a.data > hoje - 15;
  update membros set ativo = false, saiu_em = hoje - 15, motivo_saida = 'Mudou de cidade'
   where id = alunos[13];

  -- =================================================================
  -- FAIXAS (com histórico: cada um troca de faixa a cada 7 a 12 meses de treino)
  -- =================================================================
  insert into graduacoes (membro_id, modalidade_id, faixa, grau, data, registrado_por, observacao)
  select x.membro_id, x.modalidade_id, x.graduacoes[1 + j.n],
         case when j.n = x.total then x.kk % 4 else 0 end,
         x.desde + j.n * x.passo, x.professor_id,
         case when j.n = 0 then 'Primeira faixa' else 'Exame de faixa' end
    from (select mt.membro_id, tu.modalidade_id, mo.graduacoes, tu.professor_id, mt.desde, z.kk,
                 (210 + (z.kk % 4) * 45) * z.ritmo as passo,
                 least(array_length(mo.graduacoes, 1) - 2, greatest(0, (hoje - mt.desde) / ((210 + (z.kk % 4) * 45) * z.ritmo))) as total
            from matriculas mt
            join turmas tu on tu.id = mt.turma_id and tu.academia_id = ac
            join modalidades mo on mo.id = tu.modalidade_id
            -- no jiu-jitsu a faixa demora o dobro
            cross join lateral (select coalesce(array_position(alunos, mt.membro_id), 3) as kk,
                                       case when tu.modalidade_id = mo_jj then 2 else 1 end as ritmo) z
           where mt.membro_id = any(alunos)) x
    cross join lateral generate_series(0, x.total) j(n);
  -- Crianças: faixa branca, ganhando um grau a cada 4 meses
  insert into graduacoes (membro_id, modalidade_id, faixa, grau, data, registrado_por, observacao)
  select mt.membro_id, tu.modalidade_id, mo.graduacoes[1], j.n, mt.desde + j.n * 120, tu.professor_id,
         case when j.n = 0 then 'Primeira faixa' else 'Grau novo' end
    from matriculas mt
    join turmas tu on tu.id = mt.turma_id and tu.academia_id = ac
    join modalidades mo on mo.id = tu.modalidade_id
    cross join lateral generate_series(0, least(4, (hoje - mt.desde) / 120)) j(n)
   where mt.membro_id = any(criancas || social);

  -- =================================================================
  -- PESO E ALTURA (são da pessoa: só na primeira academia)
  -- De 14 em 14 dias desde a entrada. Cada um tem um jeito:
  --   0 = estável · 1 = foi ganhando peso · 2 = foi emagrecendo
  --   3 = corta peso nas 3 semanas antes de cada campeonato e depois volta
  --   4 = sanfona: sobe, desce e sobe de novo
  -- =================================================================
  if p_primeira then
  insert into medidas (perfil_id, data, peso_kg, altura_cm, registrado_por)
  select mb.perfil_id, dm.dia,
         round((b.base
           + case b.padrao
               when 0 then 0.6 * sin(s.n / 2.0)
               when 1 then 6.0 * s.n / greatest(b.tot, 1)
               when 2 then -8.0 * s.n / greatest(b.tot, 1)
               when 3 then case when exists (select 1 from unnest(array[date '2025-09-20', date '2026-03-14', hoje - 45, hoje + 21]) cp(dc)
                                              where dm.dia between cp.dc - 24 and cp.dc) then -4.0
                                when exists (select 1 from unnest(array[date '2025-09-20', date '2026-03-14', hoje - 45]) cp(dc)
                                              where dm.dia between cp.dc + 1 and cp.dc + 35) then 1.5
                                else 0 end
               else 4.0 * sin(s.n / 2.6) end
           + ((abs(hashtext(mb.perfil_id::text || s.n::text)) % 7) - 3) / 10.0)::numeric, 1),
         b.alt, mb.perfil_id
    from (select alunos[g.x] as membro, g.x % 5 as padrao,
                 (case when g.x % 4 = 0 then 56 else 66 end) + g.x * 2.3 + g.x % 3 as base,
                 (case when g.x % 4 = 0 then 162 else 172 end) + g.x % 9 as alt,
                 (hoje - greatest(v_inicio, (select entrou_em from membros where id = alunos[g.x]))) / 14 as tot
            from generate_series(1, 24) g(x) where g.x not in (19, 20)) b
    join membros mb on mb.id = b.membro
    cross join lateral generate_series(0, b.tot) s(n)
    cross join lateral (select greatest(v_inicio, mb.entrou_em) + s.n * 14 as dia) dm;

  -- Crianças crescendo (peso e altura sobem devagar)
  insert into medidas (perfil_id, data, peso_kg, altura_cm, registrado_por)
  select mb.perfil_id, greatest(v_inicio, mb.entrou_em) + s.n * 28,
         round((22 + (abs(hashtext(mb.id::text)) % 14) + s.n * 0.3)::numeric, 1),
         round((115 + (abs(hashtext(mb.id::text)) % 25) + s.n * 0.5)::numeric, 1), mb.perfil_id
    from membros mb
    cross join lateral generate_series(0, (hoje - greatest(v_inicio, mb.entrou_em)) / 28) s(n)
   where mb.id = any(criancas || social || array[alunos[19], alunos[20]]);
  end if;

  -- =================================================================
  -- JUDOGI E FAIXA (as crianças com mais de 3 meses sem conferir, para aparecer o ⚠️)
  -- =================================================================
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select c, 'judogi', (array['M1','M2','M2','M3'])[pos], hoje - 130, case when pos = 2 then 'curto' else 'bom' end
    from unnest(criancas) with ordinality u(c, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select c, 'faixa', (array['2,20 m','2,40 m','2,40 m','2,60 m'])[pos], hoje - 40, 'bom'
    from unnest(criancas) with ordinality u(c, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select a, 'judogi', (array['A1','A2','A3','A4'])[1 + pos % 4], hoje - (pos * 9)::int, case when pos = 5 then 'largo' else 'bom' end
    from unnest(alunos[1:16]) with ordinality u(a, pos);
  insert into uniformes (membro_id, tipo, tamanho, data, avaliacao)
  select a, 'faixa', (array['2,80 m','3,00 m','3,20 m'])[1 + pos % 3], hoje - (pos * 9)::int, case when pos = 7 then 'comprido' else 'bom' end
    from unnest(alunos[1:16]) with ordinality u(a, pos);

  -- =================================================================
  -- CLASSES DE IDADE E CATEGORIAS DE PESO
  -- Judô: tabela oficial 2026 (Sub-9 ao Veterano 3), a mesma da ATUALIZAÇÃO 29
  -- =================================================================
  perform _carregar_judo_2026(mo_judo);

  -- Jiu-jitsu: classes simples de exemplo
  insert into classes_idade (academia_id, modalidade_id, nome, idade_min, idade_max, ordem)
  values (ac, mo_jj, 'Juvenil', 16, 17, 1), (ac, mo_jj, 'Adulto', 18, 29, 2),
         (ac, mo_jj, 'Master', 30, null, 3);
  insert into categorias_peso (classe_id, sexo, nome, limite_kg, ordem)
  select c.id, 'M', x.nome, x.lim, x.ord
    from classes_idade c,
         (values ('Pena',70,1),('Leve',76,2),('Médio',82.3,3),('Meio-pesado',88.3,4),
                 ('Pesado',94.3,5),('Super-pesado',100.5,6),('Pesadíssimo',null,7)) x(nome, lim, ord)
   where c.modalidade_id = mo_jj;
  insert into categorias_peso (classe_id, sexo, nome, limite_kg, ordem)
  select c.id, 'F', x.nome, x.lim, x.ord
    from classes_idade c,
         (values ('Pena',58.5,1),('Leve',64,2),('Médio',69,3),('Pesado',null,4)) x(nome, lim, ord)
   where c.modalidade_id = mo_jj;

  -- (Técnicas, exames e estudo não entram nas pilotas: são conteúdo exclusivo de cada academia.)

  insert into regras_graduacao (modalidade_id, faixa, min_aulas, min_meses, idade_minima) values
    (mo_judo, 'Branca', 8, 2, null), (mo_judo, 'Azul', 40, 6, null),
    (mo_judo, 'Amarela', 40, 6, null), (mo_judo, 'Laranja', 50, 8, null),
    (mo_jj, 'Branca', 15, 2, null), (mo_jj, 'Azul', 120, 24, 16),
    (mo_tkd, 'Branca', 16, 3, null), (mo_mt, 'Branco', 16, 3, null);

  -- Plano de aula da próxima quarta (treino pesado de jiu-jitsu) e um modelo
  insert into planos_aula (academia_id, turma_id, data, titulo, blocos, autor_id) values
    (ac, t_jj, hoje + ((3 - extract(dow from hoje)::int + 7) % 7), 'Pesado: passagem e rola',
     '[{"tipo":"Aquecimento","minutos":10,"texto":"Corrida, fuga de quadril, rolamentos"},
       {"tipo":"Técnica","minutos":25,"texto":"Passagem toreando + finalização no 100 kg"},
       {"tipo":"Rola","minutos":30,"texto":"5 rounds de 6 min, troca de dupla a cada round"},
       {"tipo":"Volta à calma","minutos":5,"texto":"Alongamento"}]', pr_jj),
    (ac, t_judo, null, 'Modelo: aula de projeção',
     '[{"tipo":"Taiso","minutos":10,"texto":"Aquecimento e ukemi"},
       {"tipo":"Uchikomi","minutos":15,"texto":"3 x 20 repetições da técnica do dia"},
       {"tipo":"Nage-komi","minutos":15,"texto":"Projeção com queda"},
       {"tipo":"Randori","minutos":20,"texto":"4 rounds de 4 min"}]', pr_judo);

  -- =================================================================
  -- EVENTOS DO CALENDÁRIO
  -- =================================================================
  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, fim,
                       local, pesagem_em, publico)
  values (ac, mo_judo, 'campeonato', 'Campeonato Estadual (exemplo)',
          'Inscrições até uma semana antes. Levar carteirinha da federação.',
          (hoje + 21) + time '08:00', (hoje + 21) + time '18:00',
          'Ginásio Municipal', (hoje + 20) + time '18:00', true)
  returning id into ev_camp;

  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, local, publico)
  values (ac, mo_jj, 'prova', 'Graduação de fim de ano — Jiu-jitsu',
          'Troca de faixas e graus. Família convidada!', (hoje + 35) + time '10:00',
          p_nome, true)
  returning id into ev_prova;

  insert into eventos (academia_id, tipo, titulo, descricao, inicio, publico) values
    (ac, 'evento', 'Confraternização de fim de ano', 'Churrasco + amigo oculto 🎁',
     (hoje + 40) + time '13:00', true),
    (ac, 'evento', 'Aulão aberto de muay thai', 'Traga um amigo!', (hoje + 9) + time '10:00', true);
  insert into eventos (academia_id, tipo, titulo, inicio, publico, cancela_aulas)
  values (ac, 'feriado', 'Feriado municipal (exemplo)', (hoje + 14) + time '00:00', true, true);

  -- Inscritos no campeonato (com classe e categoria copiadas da ficha)
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, faixa, peso_inscricao)
  select ev_camp, a.membro_id, a.classe, a.categoria_peso,
         (select faixa from graduacoes g where g.membro_id = a.membro_id
            and g.modalidade_id = mo_judo order by data desc limit 1),
         a.peso_kg
    from atletas_categoria a
   where a.academia_id = ac and a.modalidade_id = mo_judo and a.classe is not null
     and a.membro_id <> alunos[8]
   order by a.nome
   limit 5;

  -- Cronograma do Estadual: pesagem por classe/categoria e lutas
  insert into cronograma_evento (evento_id, tipo, titulo, classe, sexo, categorias,
                                 inicio, fim, local, observacao) values
    (ev_camp, 'pesagem', 'Pesagem', 'Sub-21', 'M', null,
     (hoje + 20) + time '18:00', (hoje + 20) + time '19:00', 'Ginásio Municipal — sala 2',
     'Levar documento com foto e carteirinha da federação.'),
    (ev_camp, 'pesagem', 'Pesagem', 'Sênior', 'M', array['-81 kg','-90 kg','-100 kg','+100 kg'],
     (hoje + 20) + time '19:00', (hoje + 20) + time '20:00', 'Ginásio Municipal — sala 2', null),
    (ev_camp, 'pesagem', 'Pesagem feminina', null, 'F', null,
     (hoje + 20) + time '18:00', (hoje + 20) + time '20:00', 'Ginásio Municipal — sala 3', null),
    (ev_camp, 'luta', 'Início das lutas', 'Sub-21', null, null,
     (hoje + 21) + time '08:30', null, 'Tatames 1 e 2', null),
    (ev_camp, 'luta', 'Início das lutas', 'Sênior', null, null,
     (hoje + 21) + time '11:00', null, 'Tatames 1 e 2', null),
    (ev_camp, 'premiacao', 'Premiação', null, null, null,
     (hoje + 21) + time '17:00', null, 'Pódio central', null);
  update inscricoes_evento set area = 'Tatame ' || (1 + abs(hashtext(membro_id::text)) % 2),
         horario_luta = (hoje + 21) + time '09:00'
                        + make_interval(mins => abs(hashtext(membro_id::text)) % 180)
   where evento_id = ev_camp;

  -- Evento de TESTE começando daqui a ~45 min: rode "select gerar_lembretes();"
  -- logo depois do piloto e veja as notificações de pesagem aparecendo.
  insert into eventos (academia_id, modalidade_id, tipo, titulo, descricao, inicio, local, publico)
  values (ac, mo_jj, 'evento', 'Seletiva interna (teste de notificação)',
          'Evento de teste para ver o lembrete de pesagem.', now() + interval '75 minutes',
          p_nome, false)
  returning id into ev_teste;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso)
  select ev_teste, alunos[x], 'Adulto', 'Médio' from generate_series(1, 3) g(x);
  insert into cronograma_evento (evento_id, tipo, titulo, inicio, local)
  values (ev_teste, 'pesagem', 'Pesagem', now() + interval '45 minutes', 'Recepção');

  -- Dois campeonatos mais antigos, com resultados (judô e jiu-jitsu)
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_judo, 'campeonato', 'Open de Três Rios (exemplo)', date '2025-09-20' + time '08:00', 'Ginásio Municipal', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem, pesagem_ok, resultado)
  select ev_prova, alunos[g.x], 'Sênior', '-81 kg', 79.8, true, (array['ouro','prata','bronze','participou'])[1 + (g.x % 4)]
    from generate_series(7, 12) g(x);
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_jj, 'campeonato', 'Copa Juiz de Fora de Jiu-jitsu (exemplo)', date '2026-03-14' + time '09:00', 'Juiz de Fora - MG', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem, pesagem_ok, resultado)
  select ev_prova, alunos[g.x], 'Adulto', 'Médio', 81.5, true, (array['participou','ouro','bronze','prata'])[1 + (g.x % 4)]
    from generate_series(1, 6) g(x);

  -- Um campeonato passado, com resultados (histórico de medalhas)
  insert into eventos (academia_id, modalidade_id, tipo, titulo, inicio, local, publico)
  values (ac, mo_judo, 'campeonato', 'Copa Regional (exemplo, já aconteceu)',
          (hoje - 45) + time '08:00', 'Ginásio Regional', true)
  returning id into ev_prova;
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, peso_pesagem,
                                 pesagem_ok, resultado)
  select ev_prova, alunos[x], 'Sênior', '-81 kg', 80.4, true,
         (array['ouro','prata','bronze','participou'])[1 + (x % 4)]
    from generate_series(7, 10) g(x);

  -- =================================================================
  -- CARTEIRINHAS (2025 inativa → 2026 ativa = histórico)
  -- A imagem é gerada pelo site; aqui ficam só os registros.
  -- =================================================================
  insert into carteirinhas (academia_id, membro_id, tipo, ano, valida_ate)
  select ac, x, 'academia', 2025, make_date(2025, 12, 31) from unnest(alunos[1:6]) x;
  insert into carteirinhas (academia_id, membro_id, tipo, ano, valida_ate)
  select ac, x, 'academia', extract(year from hoje)::int,
         make_date(extract(year from hoje)::int, 12, 31)
    from unnest(alunos || criancas) x;
  insert into carteirinhas (academia_id, membro_id, tipo, entidade, numero, ano, valida_ate)
  select ac, alunos[x], 'federacao', 'Federação de Judô (exemplo)',
         'FJ-' || lpad((1000 + x)::text, 5, '0'), extract(year from hoje)::int,
         make_date(extract(year from hoje)::int, 12, 31)
    from generate_series(7, 12) g(x);

  -- =================================================================
  -- MENSALIDADES (desde jul/2025)
  -- Jiu-jitsu e muay thai: a academia cobra. Judô e taekwondo: cada professor
  -- cobra com o Pix dele e repassa 40% para a academia até o dia 10.
  -- =================================================================
  update academias set mensalidade_por_professor = true, repasse_pct = 40, repasse_dia = 10 where id = ac;
  update modalidades set cobrador_id = pr_judo, pix_chave = 'judo.piloto@example.com', pix_nome = 'PROFESSOR JUDO' where id = mo_judo;
  update modalidades set cobrador_id = pr_tkd where id = mo_tkd;
  update membros set pix_chave = 'tkd.pix@example.com', pix_nome = 'PROFESSOR TAEKWONDO' where id = pr_tkd;

  insert into planos (academia_id, nome, valor, descricao) values
    (ac, '2x por semana', 120, 'Jiu-jitsu ou muay thai, duas aulas por semana') returning id into plano_2x;
  insert into planos (academia_id, nome, valor, descricao) values
    (ac, 'Livre', 180, 'Jiu-jitsu e muay thai, quantas aulas quiser') returning id into plano_livre;
  insert into planos (academia_id, nome, valor, descricao) values
    (ac, 'Kids', 100, 'Jiu-jitsu kids') returning id into plano_kids;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Judô 2x por semana', 110, 'Cobrado pelo professor de judô', mo_judo, pr_judo) returning id into plano_judo;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Judô Kids', 90, 'Cobrado pelo professor de judô', mo_judo, pr_judo) returning id into plano_judok;
  insert into planos (academia_id, nome, valor, descricao, modalidade_id, professor_id) values
    (ac, 'Taekwondo', 100, 'Cobrado pelo professor de taekwondo', mo_tkd, pr_tkd) returning id into plano_tkd;

  -- Academia: quem faz jiu-jitsu ou muay thai (um plano só, mesmo fazendo os dois)
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento)
  select u.x, case when u.n % 3 = 0 then plano_livre else plano_2x end,
         case when u.n % 3 = 0 then 180 when u.n = 5 then 100 else 120 end,  -- Aluno 05 com desconto
         (array[5,10,15,20])[1 + u.n % 4]
    from unnest(alunos) with ordinality u(x, n)
   where exists (select 1 from matriculas mt where mt.membro_id = u.x and mt.turma_id in (t_jj, t_mt));
  -- Judô e taekwondo: cobrados pelos professores
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento, recebedor_id)
  select mt.membro_id, case when mt.turma_id = t_judo then plano_judo when mt.turma_id = t_judok then plano_judok else plano_tkd end,
         case when mt.turma_id = t_judo then 110 when mt.turma_id = t_judok then 90 else 100 end, 10,
         case when mt.turma_id = t_tkd then pr_tkd else pr_judo end
    from matriculas mt
   where mt.turma_id in (t_judo, t_judok, t_tkd) and mt.status = 'ativa';
  insert into assinaturas (membro_id, plano_id, valor, dia_vencimento)
  select mt.membro_id, plano_kids, 100, 10 from matriculas mt where mt.turma_id = t_jjk;
  -- (a turma de projeto social não paga)

  -- Uma mensalidade por mês desde a entrada do aluno: quase todas pagas,
  -- algumas isentas, umas atrasadas e metade do mês atual em aberto
  insert into cobrancas (academia_id, membro_id, competencia, vencimento, valor, status, pago_em, valor_pago, forma,
                         registrado_por, recebedor_id, descricao, modalidade_id)
  select ac, s.membro_id, cm.mes, cm.mes + (s.dia_vencimento - 1), s.valor,
         y.st, case when y.st = 'paga' then least(hoje, y.pago) end, case when y.st = 'paga' then s.valor end,
         case when y.st = 'paga' then y.fp end,
         coalesce(s.recebedor_id, adm), s.recebedor_id, pl.nome, pl.modalidade_id
    from assinaturas s
    join planos pl on pl.id = s.plano_id
    join membros mb on mb.id = s.membro_id and mb.academia_id = ac
    cross join lateral (select g::date as mes from generate_series(greatest(v_inicio, date_trunc('month', mb.entrou_em)::date),
                                                                   date_trunc('month', hoje)::date, interval '1 month') g) cm
    cross join lateral (select abs(hashtext(s.membro_id::text || cm.mes::text || coalesce(s.recebedor_id::text, ''))) as hz) z
    cross join lateral (select case
               when cm.mes = date_trunc('month', hoje)::date and z.hz % 2 = 0 then 'aberta'
               when cm.mes >= (date_trunc('month', hoje) - interval '1 month')::date and s.membro_id in (alunos[4], alunos[7]) then 'aberta'
               when cm.mes = (date_trunc('month', hoje) - interval '2 month')::date and s.membro_id = alunos[4] then 'aberta'
               when z.hz % 41 = 0 then 'isenta'
               else 'paga' end as st,
             cm.mes + (s.dia_vencimento - 1) + (z.hz % 9)::int - 5 as pago,
             formas[1 + z.hz % 4] as fp) y
   where mb.ativo or cm.mes <= coalesce(mb.saiu_em, hoje);

  -- Repasses dos professores (judô e taekwondo): todos os meses fechados,
  -- conferidos pela academia; o de taekwondo do mês passado ainda não foi feito
  insert into repasses (academia_id, professor_id, competencia, recebido, valor, pago_em, forma, confirmado_em)
  select ac, rr.rec, rr.comp, rr.total, round(rr.total * 0.40, 2), (rr.comp + interval '1 month')::date + 6, 'pix',
         case when rr.comp < (date_trunc('month', hoje) - interval '1 month')::date
              then ((rr.comp + interval '1 month')::date + 8)::timestamptz end
    from (select recebedor_id as rec, competencia as comp, sum(valor_pago) as total
            from cobrancas
           where academia_id = ac and recebedor_id is not null and status = 'paga'
             and competencia < date_trunc('month', hoje)::date
           group by 1, 2) rr
   where not (rr.rec = pr_tkd and rr.comp = (date_trunc('month', hoje) - interval '1 month')::date);
  -- só o aviso do último repasse fica nas notificações
  delete from notificacoes where academia_id = ac and titulo = '💸 Repasse registrado'
     and texto not like '%' || to_char(date_trunc('month', hoje) - interval '1 month', 'MM/YYYY') || '%';

  -- =================================================================
  -- AVISOS
  -- =================================================================
  insert into avisos (academia_id, escopo, titulo, texto, fixado, publico, autor_id, expira_em) values
    (ac, 'geral', 'Bem-vindo à Academia Piloto! 👊',
     'Esta é uma academia de demonstração. Fuce à vontade em tudo.', true, true, adm, null),
    (ac, 'geral', 'Uniforme novo disponível',
     'Kimonos e camisas da academia na recepção.', false, true, adm, now() + interval '20 days');
  insert into avisos (academia_id, escopo, turma_id, titulo, texto, autor_id, expira_em) values
    (ac, 'turma', t_jj, 'Sexta é dia de técnica',
     'Tragam caderno: vamos montar a sequência de passagens.', pr_jj, now() + interval '10 days'),
    (ac, 'turma', t_judok, 'Festa das crianças',
     'Sábado depois da aula, cada um traz um lanche. 🎉', pr_judo, now() + interval '15 days');
  insert into avisos (academia_id, escopo, data, titulo, texto, autor_id) values
    (ac, 'dia', hoje, 'Hoje o ar-condicionado está em manutenção',
     'Tragam garrafa de água extra. 💧', adm);
  insert into avisos (academia_id, escopo, modalidade_id, titulo, texto, autor_id) values
    (ac, 'modalidade', mo_judo, 'Inscrições abertas para o Estadual',
     'Falem com o professor até sexta. Carteirinha da federação em dia!', pr_judo);

  -- =================================================================
  -- AULAS EXPERIMENTAIS (uma em cada etapa do funil)
  -- =================================================================
  insert into aulas_experimentais (academia_id, modalidade_id, professor_id, nome, telefone,
                                   nascimento, mensagem, status, criado_em, agendada_para) values
    (ac, mo_jj,   pr_jj,   'Visitante 01', '5500000000101', '1999-04-04',
     'Nunca treinei, posso ir?', 'nova', now() - interval '2 hours', null),
    (ac, mo_mt,   null,    'Visitante 02', '5500000000102', '1995-07-07',
     'Quero perder peso.', 'encaminhada', now() - interval '1 day', null),
    (ac, mo_judo, pr_judo, 'Visitante 03', '5500000000103', '2010-09-09',
     'É para meu filho de 16 anos.', 'agendada', now() - interval '3 days',
     (hoje + 2) + time '19:00'),
    (ac, mo_tkd,  pr_tkd,  'Visitante 04', '5500000000104', '2016-02-02',
     null, 'compareceu', now() - interval '6 days', (hoje - 4) + time '16:00'),
    (ac, mo_jj,   pr_jj,   'Visitante 05', '5500000000105', '1993-12-12',
     null, 'matriculou', now() - interval '20 days', (hoje - 18) + time '19:00'),
    (ac, mo_mt,   pr_mt,   'Visitante 06', '5500000000106', '2001-01-01',
     null, 'desistiu', now() - interval '25 days', (hoje - 22) + time '19:00');
  update aulas_experimentais set encaminhada_para = pr_mt where nome = 'Visitante 02' and academia_id = ac;

  -- =================================================================
  -- PENDÊNCIAS / RECADOS (além das automáticas de carteirinha)
  -- =================================================================
  insert into pendencias (academia_id, membro_id, evento_id, tipo, titulo, descricao,
                          visivel_aluno, prazo, criada_por) values
    (ac, alunos[1], null, 'documento', 'Trazer atestado médico',
     'Atestado de aptidão para atividade física (validade de 1 ano).', true, hoje + 7, pr_jj),
    (ac, alunos[2], null, 'conversa', 'Conversar sobre a graduação',
     'Avaliar troca de faixa no fim do ano.', false, null, pr_jj),
    (ac, alunos[4], null, 'pagamento', 'Mensalidade atrasada',
     'Lembrar com jeito no fim da aula.', false, null, adm),
    (ac, alunos[10], ev_camp, 'documento', 'Trazer RG para a pesagem',
     'Original ou cópia autenticada.', true, hoje + 18, pr_judo);

  -- Aluno 01 já respondeu o atestado (anexou a foto) → professor só confirma
  update pendencias
     set status = 'respondida', resposta = 'Já enviei a foto do atestado!',
         anexo_url = 'https://picsum.photos/seed/piloto-atestado/800/1100',
         respondida_em = now() - interval '3 hours'
   where membro_id = alunos[1] and titulo = 'Trazer atestado médico';

  -- Pendência em massa: mesmo recado para toda a turma de Judô Kids
  -- (no site isso é a função criar_pendencias_em_massa)
  insert into pendencias (academia_id, membro_id, tipo, titulo, descricao, prazo,
                          criada_por, grupo_id)
  select ac, mt.membro_id, 'outro', 'Trazer kimono branco no sábado',
         'Foto da turma para o fim de ano 📸', hoje + 6, pr_judo, v_grupo
    from matriculas mt where mt.turma_id = t_judok and mt.status = 'ativa';

  -- Aluno 08 com peso desatualizado (para aparecer no checklist do campeonato)
  insert into inscricoes_evento (evento_id, membro_id, classe, categoria_peso, faixa)
  values (ev_camp, alunos[8], 'Sub-21', '-78 kg', 'Branca')
  on conflict do nothing;
  delete from medidas where perfil_id = (select perfil_id from membros where id = alunos[8])
     and data > hoje - 40;

  -- =================================================================
  -- FEEDBACKS
  -- =================================================================
  insert into feedbacks (academia_id, autor_id, tipo, sobre, texto, status, resposta) values
    (ac, null,      'sugestao', 'academia', 'Poderia ter aula de jiu-jitsu no sábado de manhã.', 'novo', null),
    (ac, alunos[2], 'elogio',   'aula',     'A aula de técnica de sexta está excelente!', 'lido', null),
    (ac, null,      'critica',  'academia', 'O vestiário feminino precisa de mais ganchos.', 'resolvido',
     'Instalamos 10 ganchos novos. Obrigado pelo aviso!'),
    (ac, alunos[9], 'sugestao', 'sistema',  'Seria legal receber aviso quando o professor postar material.', 'novo', null);

  -- =================================================================
  -- MATERIAL DE APOIO
  -- =================================================================
  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, adm, 'Regulamento interno', 'Regras de convivência e higiene no tatame.',
          'texto', null) returning id into mat;
  update materiais set conteudo = '1. Unhas cortadas. 2. Kimono limpo. 3. Chinelo fora do tatame. '
                               || '4. Respeito acima de tudo.' where id = mat;
  insert into material_destinos values (mat, 'academia', ac);

  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, pr_jj, 'Sequência de passagens — aula de sexta', 'Assista antes do treino.',
          'video', 'https://www.youtube.com/results?search_query=passagem+de+guarda+jiu+jitsu') returning id into mat;
  insert into material_destinos values (mat, 'turma', t_jj);

  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, url)
  values (ac, pr_judo, 'Nage-waza da faixa azul (PDF)', 'Material para a próxima prova de faixa.',
          'pdf', 'https://example.com/apostila-exemplo.pdf') returning id into mat;
  insert into material_destinos values (mat, 'modalidade', mo_judo);

  -- Só para os competidores do Estadual
  insert into materiais (academia_id, autor_id, titulo, descricao, tipo, conteudo, e_atividade, prazo)
  values (ac, pr_judo, 'Preparação para o Estadual 🏆',
          'Plano das 3 semanas antes do campeonato.', 'texto',
          'Semana 1: volume de randori. Semana 2: situações de luta e golden score. '
          || 'Semana 3: polimento, corte de peso controlado e descanso.',
          true, hoje + 18) returning id into mat;
  insert into material_destinos (material_id, alvo, alvo_id)
  select mat, 'aluno', membro_id from inscricoes_evento where evento_id = ev_camp;
  insert into material_progresso (material_id, membro_id, visto_em, concluido_em)
  select mat, membro_id, now() - interval '1 day', null
    from inscricoes_evento where evento_id = ev_camp limit 2;

  -- =================================================================
  -- FEED
  -- =================================================================
  for i in 1..6 loop
    insert into posts (academia_id, autor_id, aula_id, legenda, criado_em)
    values (ac,
            (array[pr_jj, alunos[1], alunos[2], pr_judo, alunos[11], pr_mt])[i],
            (select id from aulas where turma_id = (array[t_jj,t_jj,t_jj,t_judo,t_mt,t_mt])[i]
               and status = 'normal' order by data desc offset (i % 2) limit 1),
            (array['Treino pesado de hoje! Orgulho dessa turma 💪',
                   'Primeiro treino com a faixa azul 🔵',
                   'Rola bom demais hoje 🔥',
                   'Randori de quinta no capricho 🥋',
                   'Muay thai sem dó 🥊',
                   'Turma completa hoje, obrigada pela presença!'])[i],
            now() - make_interval(days => i * 2))
    returning id into post;

    insert into post_midias (post_id, tipo, url, ordem)
    select post, 'foto', 'https://picsum.photos/seed/piloto-post' || i || '-' || n || '/900/900', n
      from generate_series(1, 1 + i % 3) n;

    insert into post_marcacoes (post_id, membro_id)
    select post, alunos[n] from generate_series(1, 4) n where (n + i) % 2 = 0;

    insert into curtidas (post_id, membro_id)
    select post, alunos[n] from generate_series(1, 16) n where (n * i) % 3 <> 0;
  end loop;

  -- =================================================================
  -- CONSENTIMENTOS (todos com direito de imagem; alguns com biometria)
  -- =================================================================
  insert into consentimentos (perfil_id, academia_id, tipo, versao_termo, aceito_por, e_responsavel)
  select m2.perfil_id, ac, 'imagem', 'v1-exemplo',
         case when m2.id = any(criancas) then 'Responsável (exemplo)' else p2.nome end,
         m2.id = any(criancas)
    from membros m2 join perfis p2 on p2.id = m2.perfil_id
   where m2.academia_id = ac and m2.papel = 'aluno';
  insert into consentimentos (perfil_id, academia_id, tipo, versao_termo, aceito_por)
  select m2.perfil_id, ac, 'biometria', 'v1-exemplo', p2.nome
    from membros m2 join perfis p2 on p2.id = m2.perfil_id
   where m2.id = any(alunos[1:8]);

  -- =================================================================
  -- NOTIFICAÇÕES DE EXEMPLO (para o Aluno 01 e o professor)
  -- =================================================================
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select ac, perfil_id, x.tipo, x.titulo, x.texto, x.link
    from membros,
         (values ('aviso', 'Novo aviso da academia', 'Uniforme novo disponível.', '/avisos'),
                 ('vencimento', 'Mensalidade vence em 3 dias', 'Plano 2x por semana — R$ 120,00', '/mensalidades'),
                 ('material', 'Novo material', 'Sequência de passagens — aula de sexta', '/materiais'))
         x(tipo, titulo, texto, link)
   where id = alunos[1];
  insert into notificacoes (academia_id, perfil_id, tipo, titulo, texto, link)
  select ac, perfil_id, x.tipo, x.titulo, x.texto, x.link
    from membros,
         (values ('aniversario', 'Aniversário chegando 🎂', 'Aluno 03 faz aniversário em 5 dias.', '/aniversarios'),
                 ('falta', 'Aluno sumido', 'Aluno 07 não vem há 3 semanas.', '/alunos'),
                 ('experimental', 'Nova aula experimental', 'Visitante 01 quer conhecer o jiu-jitsu.', '/experimentais'))
         x(tipo, titulo, texto, link)
   where id = pr_jj;
end $$;

-- Apaga e recria os 2 pilotos (e apaga o antigo Piloto Intermediário) (também pelo botão "Reiniciar pilotos" do painel master)
create or replace function recriar_pilotos() returns text
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is not null and not sou_master() then
    raise exception 'Só o master pode reiniciar os pilotos.';
  end if;
  delete from academias where slug in ('academia-piloto', 'clube-de-luta-exemplo', 'piloto-base', 'piloto-intermediario', 'piloto-completo');
  delete from perfis where email like '%.piloto@example.com'
     or email in ('admin.piloto@example.com','prof.piloto@example.com','aluno.piloto@example.com','responsavel.piloto@example.com',
                  'judo.piloto@example.com','muaythai.piloto@example.com','tkd.piloto@example.com','prof.judo.piloto@example.com',
                  'prof.muaythai.piloto@example.com','prof.tkd.piloto@example.com');

  -- As 2 academias piloto (Básico e Completo): mesmos alunos e dados, cada uma com seu plano
  perform criar_piloto('piloto-completo',      'Piloto Completo',      'completo',      '#7c3aed', '{"modo":"escuro","fonte":"esportiva"}', true);
  perform criar_piloto('piloto-base',          'Piloto Básico',        'base',          '#2563eb', '{"modo":"claro","fonte":"simples"}',    false);
  -- O plano Básico não tem mensalidades: tira esses dados do Piloto Básico
  delete from cobrancas   where academia_id in (select id from academias where slug = 'piloto-base');
  delete from assinaturas where membro_id in (select m.id from membros m join academias a on a.id = m.academia_id where a.slug = 'piloto-base');
  delete from repasses    where academia_id in (select id from academias where slug = 'piloto-base');
  delete from planos      where academia_id in (select id from academias where slug = 'piloto-base');
  update academias set mensalidade_por_professor = false where slug = 'piloto-base';
  update modalidades set cobrador_id = null where academia_id in (select id from academias where slug = 'piloto-base');
  delete from pendencias  where academia_id in (select id from academias where slug = 'piloto-base') and tipo = 'pagamento';
  -- logo provisória de cada piloto e a marca de "demonstração" (separa das academias reais)
  update academias set logo_url = '/marca/' || slug || '.svg' where slug in ('piloto-base', 'piloto-intermediario', 'piloto-completo');
  if exists (select 1 from information_schema.columns where table_name = 'academias' and column_name = 'demonstracao') then
    execute $q$update academias set demonstracao = true where slug like 'piloto-%' or slug in ('academia-piloto', 'clube-de-luta-exemplo')$q$;
  end if;
  -- novidades da atualização 37 (técnicas, programa por faixa e loja no Piloto Completo)
  if to_regprocedure('preparar_piloto_novidades()') is not null then
    execute 'select preparar_piloto_novidades()';
  end if;
  return 'Pilotos recriados em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
end $fn$;
revoke execute on function recriar_pilotos() from public, anon;
grant execute on function recriar_pilotos() to authenticated;

select recriar_pilotos();

-- Resumo do que foi criado
select
  (select count(*) from membros m join academias a on a.id = m.academia_id
    where a.slug = 'piloto-completo' and m.papel = 'aluno') as alunos,
  (select count(*) from aulas au join turmas t on t.id = au.turma_id
     join academias a on a.id = t.academia_id where a.slug = 'piloto-completo') as aulas,
  (select count(*) from presencas p join aulas au on au.id = p.aula_id
     join turmas t on t.id = au.turma_id join academias a on a.id = t.academia_id
    where a.slug = 'piloto-completo') as presencas;

-- Conteúdo de estudo, desafio e títulos das academias piloto
do $$
declare v_ac uuid;
begin
  if exists (select 1 from pg_proc where proname = 'gerar_desafios') then perform gerar_desafios(); end if;
  if exists (select 1 from pg_proc where proname = 'avaliar_conquistas') then perform avaliar_conquistas(); end if;
  update perfis p set user_id = u.id from auth.users u
   where p.user_id is null and lower(p.email) = lower(u.email)
     and not exists (select 1 from perfis x where x.user_id = u.id);
end $$;
