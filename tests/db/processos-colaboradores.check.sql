-- Self-checking test of migration 0073 (processos dos colaboradores). Run it as one statement: it
-- always ends with an exception "RESULT: ..." so every change is rolled back.
-- Expected: lista=true dois=2 troca=Financeiro rlsEscreve=1 producaoBloqueada=42501
do $$
declare
  g uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  c uuid; ext uuid; fin uuid; n int; v text; out text := '';
begin
  insert into auth.users (id, email) values (g, 'g-pc@example.com'), (p, 'p-pc@example.com');
  delete from user_roles where user_id in (g, p);
  insert into user_roles (user_id, role) values (g, 'pcp'), (p, 'producao');
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);

  select id into ext from producao_processos where nome = 'Externa';
  select id into fin from producao_processos where nome = 'Financeiro';
  out := 'lista=' || (ext is not null and fin is not null
    and (select programacao from producao_processos where id = ext)
    and not (select programacao from producao_processos where id = fin));

  insert into producao_colaboradores (nome) values ('Colab PC') returning id into c;
  perform salvar_processos_colaborador(c, array[ext, fin]);
  select count(*) into n from producao_colaborador_processos where colaborador_id = c;
  out := out || ' dois=' || n;
  perform salvar_processos_colaborador(c, array[fin]);
  select string_agg(pr.nome, ',') into v from producao_colaborador_processos cp
    join producao_processos pr on pr.id = cp.processo_id where cp.colaborador_id = c;
  out := out || ' troca=' || coalesce(v, 'NADA');

  -- As an authenticated PCP user through RLS.
  set local role authenticated;
  insert into producao_colaborador_processos (colaborador_id, processo_id) values (c, ext);
  select count(*) into n from producao_colaborador_processos where colaborador_id = c and processo_id = ext;
  out := out || ' rlsEscreve=' || n;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  begin
    perform salvar_processos_colaborador(c, '{}');
    out := out || ' producaoBloqueada=NAO';
  exception when insufficient_privilege then
    out := out || ' producaoBloqueada=42501';
  end;
  reset role;
  raise exception 'RESULT: %', out;
end $$;
