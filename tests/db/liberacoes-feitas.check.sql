-- Self-checking test of migration 0072 (liberações feitas na Programação: histórico e volta). Run it
-- as one statement: it always ends with an exception "RESULT: ..." so every change is rolled back.
-- Expected: saiu=true feita=ja_feita/Gestão LF evento=ja_feita/Gestão LF volta=true
-- eventoVolta=volta_programacao foraFeitas=true concluida=concluida apagou=true anon=bloqueado
do $$
declare
  g uuid := gen_random_uuid();
  l uuid; v text; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values (g, 'g-lf@example.com', '{"display_name":"Gestão LF"}');
  delete from user_roles where user_id = g;
  insert into user_roles (user_id, role) values (g, 'gestor'), (g, 'pcp');
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);

  alter table liberacoes disable trigger user;
  insert into liberacoes (modelo, cliente, status) values ('projeto', 'Cliente LF', 'aprovada') returning id into l;
  alter table liberacoes enable trigger user;

  perform dispensar_liberacao_programacao(l);
  out := 'saiu=' || not exists (select 1 from liberacoes_a_programar() where id = l);
  select origem || '/' || por into v from liberacoes_feitas_programacao() where id = l;
  out := out || ' feita=' || coalesce(v, 'NADA');
  select tipo || '/' || autor_nome into v from liberacao_eventos where liberacao_id = l order by created_at desc limit 1;
  out := out || ' evento=' || coalesce(v, 'NADA');

  perform dispensar_liberacao_programacao(l, true);
  out := out || ' volta=' || exists (select 1 from liberacoes_a_programar() where id = l);
  select tipo into v from liberacao_eventos where liberacao_id = l order by created_at desc, tipo desc limit 1;
  out := out || ' eventoVolta=' || coalesce(v, 'NADA');
  out := out || ' foraFeitas=' || not exists (select 1 from liberacoes_feitas_programacao() where id = l);

  -- Every service of it Concluído: listed as "concluida".
  insert into programacao_servicos (data, data_original, setor, servico, status, posicao, liberacao_id)
  values (current_date, current_date, (select nome from producao_setores limit 1), 'Serv LF', 'Concluído', 1, l);
  select origem into v from liberacoes_feitas_programacao() where id = l;
  out := out || ' concluida=' || coalesce(v, 'NADA');

  -- Deleting a marked liberação still works (no event for a liberação that is gone).
  perform dispensar_liberacao_programacao(l);
  delete from liberacoes where id = l;
  out := out || ' apagou=' || not exists (select 1 from liberacoes where id = l);

  begin
    perform set_config('role', 'anon', true);
    perform liberacoes_feitas_programacao();
    out := out || ' anon=LIBERADO';
  exception when insufficient_privilege then out := out || ' anon=bloqueado';
  end;

  raise exception 'RESULT: %', out;
end;
$$;
