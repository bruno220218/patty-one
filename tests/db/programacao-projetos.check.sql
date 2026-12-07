-- Self-checking test of migration 0070 (Programação ↔ Projetos e serviço sem baixa). Run it as one
-- statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- parcial=0 concluiu=2 avisos=0 foraLista=t volta=t dispensaConclui=1 desfazerReabre=0
-- projetoConclui=Concluído copias=1 original=Não realizado/t copia=t ajudantes=1 periodoSeguiu=t
-- periodoSemCopia=t segunda=0 pendenciaFora=t
do $$
declare
  g uuid := gen_random_uuid();
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  alvo date;
  p1 uuid; p2 uuid; p3 uuid; l1 uuid; l2 uuid; l3 uuid; s1 uuid; s2 uuid; s3 uuid; r1 uuid; per1 uuid;
  c1 uuid; ta uuid; n int; out text := '';
begin
  alvo := case when extract(isodow from hoje) = 7 then hoje + 1 else hoje end;
  insert into auth.users (id, email, raw_user_meta_data) values (g, 'g-pp@example.com', '{"display_name":"Gestão PP"}');
  delete from user_roles where user_id = g;
  insert into user_roles (user_id, role) values (g, 'gestor'), (g, 'pcp');
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);

  -- Projects with tasks and approved liberações pointing at them (liberação flow guards off here).
  insert into projects (name) values ('P1') returning id into p1;
  insert into projects (name) values ('P2') returning id into p2;
  insert into projects (name) values ('P3') returning id into p3;
  insert into project_tasks (project_id, title, position) values (p1, 'A', 1), (p1, 'B', 2), (p2, 'A', 1), (p3, 'A', 1), (p3, 'B', 2);
  alter table liberacoes disable trigger user;
  insert into liberacoes (modelo, cliente, status, project_id) values ('projeto', 'Cli PP1', 'aprovada', p1) returning id into l1;
  insert into liberacoes (modelo, cliente, status, project_id) values ('projeto', 'Cli PP2', 'aprovada', p2) returning id into l2;
  insert into liberacoes (modelo, cliente, status, project_id) values ('projeto', 'Cli PP3', 'aprovada', p3) returning id into l3;
  alter table liberacoes enable trigger user;

  -- 1) Two days of L1: the project is done only when the last one is Concluído.
  insert into programacao_servicos (data, data_original, setor, servico, liberacao_id)
    values (hoje + 1, hoje + 1, 'Externa', 'Instalar', l1) returning id into s1;
  insert into programacao_servicos (data, data_original, setor, servico, liberacao_id)
    values (hoje + 2, hoje + 2, 'Externa', 'Instalar', l1) returning id into s2;
  perform atualizar_status_programacao(s1, 'Concluído');
  out := out || 'parcial=' || (select count(*) from project_tasks where project_id = p1 and completed_at is not null);
  perform atualizar_status_programacao(s2, 'Concluído');
  out := out || ' concluiu=' || (select count(*) from project_tasks where project_id = p1 and completed_at is not null)
    || ' avisos=' || (select count(*) from notifications where project_id = p1)
    || ' foraLista=' || (not exists (select 1 from liberacoes_a_programar() where id = l1))::text::char;
  -- Unchecking a task in Projetos brings the liberação back to A programar.
  select id into ta from project_tasks where project_id = p1 and title = 'A';
  update project_tasks set completed_at = null where id = ta;
  out := out || ' volta=' || exists (select 1 from liberacoes_a_programar() where id = l1)::text::char;

  -- 2) "Já foi feita" concludes the project; "Desfazer" reopens it.
  perform dispensar_liberacao_programacao(l2);
  out := out || ' dispensaConclui=' || (select count(*) from project_tasks where project_id = p2 and completed_at is not null);
  perform dispensar_liberacao_programacao(l2, true);
  out := out || ' desfazerReabre=' || (select count(*) from project_tasks where project_id = p2 and completed_at is not null);

  -- 3) Ticking every task of P3 concludes L3's open service.
  insert into programacao_servicos (data, data_original, setor, servico, liberacao_id)
    values (hoje + 1, hoje + 1, 'Externa', 'Fachada', l3) returning id into s3;
  update project_tasks set completed_at = now() where project_id = p3;
  out := out || ' projetoConclui=' || (select status from programacao_servicos where id = s3);

  -- 4) Services without baixa follow to today.
  insert into producao_colaboradores (nome) values ('Ajudante PP') returning id into c1;
  insert into programacao_servicos (data, data_original, setor, servico, cliente, status, observacao)
    values (hoje - 2, hoje - 3, 'Externa', 'Lona', 'Cli R', 'Em andamento', 'Levar escada') returning id into r1;
  insert into programacao_servicos_ajudantes (servico_id, colaborador_id) values (r1, c1);
  -- A period: yesterday and today of the same service; yesterday has no baixa.
  insert into programacao_servicos (data, data_original, setor, servico, cliente)
    values (hoje - 1, hoje - 1, 'Externa', 'Placa', 'Cli Per') returning id into per1;
  insert into programacao_servicos (data, data_original, setor, servico, cliente)
    values (hoje, hoje, 'Externa', 'Placa', 'Cli Per');
  n := seguir_servicos_sem_baixa();
  out := out || ' copias=' || n
    || ' original=' || (select status || '/' || seguiu::text::char from programacao_servicos where id = r1)
    || ' copia=' || exists (select 1 from programacao_servicos where continuacao_de = r1 and data = alvo
         and status = 'Em andamento' and data_original = hoje - 3 and reagendamentos = 1
         and observacao = 'Levar escada')::text::char
    || ' ajudantes=' || (select count(*) from programacao_servicos_ajudantes a
         join programacao_servicos s on s.id = a.servico_id where s.continuacao_de = r1)
    || ' periodoSeguiu=' || (select (status = 'Não realizado' and seguiu)::text::char from programacao_servicos where id = per1)
    || ' periodoSemCopia=' || (not exists (select 1 from programacao_servicos where continuacao_de = per1))::text::char;
  out := out || ' segunda=' || seguir_servicos_sem_baixa();
  out := out || ' pendenciaFora=' || (select count(*) = 0 from programacao_servicos
    where status in ('Não realizado', 'Aguardando equipe') and not seguiu)::text::char;
  raise exception 'RESULT: %', out;
end $$;
