-- Self-checking test of migration 0071 (projeto com mais de um checklist). Run it as one
-- statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- membro=blocked adiciona=2 tarefas=1,2,3,4 travado=t maoTravada=blocked noTravado=1 total=5 origem=t vazio=0 semChecklist=blocked
do $$
declare
  pc uuid := gen_random_uuid(); mb uuid := gen_random_uuid();
  ck1 uuid; ck2 uuid; ck3 uuid; vazio uuid; proj uuid; proj2 uuid; n int; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (pc, 'pc-pc@example.com', '{"display_name":"PCP PC"}'),
    (mb, 'mb-pc@example.com', '{"display_name":"Membro PC"}');
  delete from user_roles where user_id in (pc, mb);
  insert into user_roles (user_id, role) values (pc, 'pcp'), (mb, 'membro');

  insert into checklists (name, fixed_params) values ('Fachada PC', true) returning id into ck1;
  insert into checklist_tasks (checklist_id, title, position) values (ck1, 'Arte', 1), (ck1, 'Corte', 2);
  insert into checklists (name, fixed_params) values ('Instalação PC', false) returning id into ck2;
  insert into checklist_tasks (checklist_id, title, position) values (ck2, 'Separar material', 1), (ck2, 'Instalar', 2);
  insert into checklists (name, fixed_params) values ('Extra PC', false) returning id into ck3;
  insert into checklist_tasks (checklist_id, title, position) values (ck3, 'Foto', 1);
  insert into checklists (name) values ('Vazio PC') returning id into vazio;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pc, 'role', 'authenticated')::text, true);
  proj := create_project('Projeto PC', '', null, ck1);

  -- Membro comum não acrescenta checklist.
  perform set_config('request.jwt.claims', json_build_object('sub', mb, 'role', 'authenticated')::text, true);
  begin
    perform adicionar_checklist_projeto(proj, ck2);
    out := out || 'membro=ok';
  exception when others then out := out || 'membro=blocked'; end;

  -- PCP acrescenta um segundo checklist ao projeto travado: as tarefas vão para o fim.
  perform set_config('request.jwt.claims', json_build_object('sub', pc, 'role', 'authenticated')::text, true);
  n := adicionar_checklist_projeto(proj, ck2);
  out := out || ' adiciona=' || n;
  out := out || ' tarefas=' || (select string_agg(position::text, ',' order by position) from project_tasks where project_id = proj);
  out := out || ' travado=' || (select locked from projects where id = proj);
  -- O projeto continua travado para tarefas à mão.
  begin
    insert into project_tasks (project_id, title, position) values (proj, 'À mão', 99);
    out := out || ' maoTravada=ok';
  exception when others then out := out || ' maoTravada=blocked'; end;
  out := out || ' noTravado=' || adicionar_checklist_projeto(proj, ck3);
  out := out || ' total=' || (select count(*) from project_tasks where project_id = proj);

  -- Projeto vazio ganha a origem do primeiro checklist acrescentado; checklist vazio não dá erro.
  proj2 := create_project('Vazio PC', '', null, null);
  perform adicionar_checklist_projeto(proj2, ck3);
  out := out || ' origem=' || ((select source_checklist_id from projects where id = proj2) = ck3);
  out := out || ' vazio=' || adicionar_checklist_projeto(proj2, vazio);
  begin
    perform adicionar_checklist_projeto(proj2, gen_random_uuid());
    out := out || ' semChecklist=ok';
  exception when others then out := out || ' semChecklist=blocked'; end;

  raise exception 'RESULT: %', out;
end;
$$;
