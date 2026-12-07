-- Self-checking test of migration 0069 (número da liberação pelo contador). Run it as one
-- statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- auto=ok manual=ok depoisManual=t editado=ok depoisEdicao=t naoVolta=t
do $$
declare
  co uuid := gen_random_uuid();
  a int; b int; c int; d int; base int; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (co, 'co-ln@example.com', '{"display_name":"Comercial LN"}');
  delete from user_roles where user_id = co;
  insert into user_roles (user_id, role) values (co, 'comercial');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);

  base := coalesce((select max(numero) from liberacoes), 0);

  -- Sem número: o banco usa o contador.
  begin
    insert into liberacoes (modelo, cliente, motivo_sem_pedido) values ('projeto', 'Auto LN', 'Interno')
      returning numero into a;
    out := out || 'auto=ok';
  exception when others then out := out || 'auto=blocked(' || sqlerrm || ')'; end;

  -- Número digitado à mão, à frente do contador.
  begin
    insert into liberacoes (numero, modelo, cliente, motivo_sem_pedido)
      values (base + 50, 'projeto', 'Manual LN', 'Interno');
    out := out || ' manual=ok';
  exception when others then out := out || ' manual=blocked(' || sqlerrm || ')'; end;

  -- A próxima automática vem depois do número digitado (antes de 0069 daria duplicate key mais tarde).
  insert into liberacoes (modelo, cliente, motivo_sem_pedido) values ('projeto', 'Depois LN', 'Interno')
    returning numero into b;
  out := out || ' depoisManual=' || (b = base + 51);

  -- Mudar o número de uma liberação também acerta o contador.
  begin
    update liberacoes set numero = base + 80 where cliente = 'Auto LN';
    out := out || ' editado=ok';
  exception when others then out := out || ' editado=blocked(' || sqlerrm || ')'; end;
  insert into liberacoes (modelo, cliente, motivo_sem_pedido) values ('projeto', 'Depois2 LN', 'Interno')
    returning numero into c;
  out := out || ' depoisEdicao=' || (c = base + 81);

  -- Um número menor não faz o contador voltar.
  insert into liberacoes (numero, modelo, cliente, motivo_sem_pedido)
    values (base + 60, 'projeto', 'Menor LN', 'Interno');
  insert into liberacoes (modelo, cliente, motivo_sem_pedido) values ('projeto', 'Depois3 LN', 'Interno')
    returning numero into d;
  out := out || ' naoVolta=' || (d = base + 82);

  raise exception 'RESULT: %', out;
end;
$$;
