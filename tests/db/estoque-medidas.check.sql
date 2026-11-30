-- Self-checking test of migration 0054 (estoque: largura, comprimento, característica). Run it as
-- one statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- criou=1.060/65.000/1000x1000 mesmoNomeOutraLargura=ok repetido=blocked mantem=1.060/65.000/1000x1000 limpa=null/null/null registro=caracteristica,comprimento,largura importa=1/0 achou=06 importaNova=1 zero=blocked
do $$
declare e uuid := gen_random_uuid(); p uuid; p2 uuid; res jsonb; out text := '';
begin
  insert into auth.users (id, email) values (e, 'e-md@example.com');
  insert into user_roles (user_id, role) values (e, 'membro'), (e, 'estoque') on conflict do nothing;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);

  p := estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'Lona MD', 'unidade', 'rolo',
    'largura', 1.06, 'comprimento', 65, 'caracteristica', ' 1000x1000 '));
  out := 'criou=' || (select largura || '/' || comprimento || '/' || caracteristica from estoque.v_produtos where id = p);

  p2 := estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'Lona MD', 'unidade', 'rolo',
    'largura', 1.27, 'comprimento', 65, 'caracteristica', '1000x1000'));
  out := out || ' mesmoNomeOutraLargura=' || case when p2 is not null then 'ok' else 'falhou' end;
  begin
    perform estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'lona md',
      'largura', 1.06, 'comprimento', 65, 'caracteristica', '1000X1000'));
    out := out || ' repetido=allowed';
  exception when unique_violation then
    out := out || ' repetido=blocked';
  end;

  perform estoque.salvar_produto(p, jsonb_build_object('nome', 'Lona MD', 'unidade', 'rolo'));
  out := out || ' mantem=' || (select largura || '/' || comprimento || '/' || caracteristica from estoque.v_produtos where id = p);
  perform estoque.salvar_produto(p2, jsonb_build_object('nome', 'Lona MD', 'largura', null,
    'comprimento', '', 'caracteristica', ''));
  out := out || ' limpa=' || (select coalesce(largura::text, 'null') || '/' || coalesce(comprimento::text, 'null')
    || '/' || coalesce(caracteristica, 'null') from estoque.v_produtos where id = p2);
  out := out || ' registro=' || (select string_agg(distinct campo, ',' order by campo) from estoque.v_alteracoes
    where produto_id = p2 and campo in ('largura', 'comprimento', 'caracteristica'));

  -- planilha: acha a lona 1,06 pelo nome + largura (sem criar) e cria uma nova 1,52
  res := estoque.importar_planilha(jsonb_build_array(
    jsonb_build_object('produto', 'Lona MD', 'setor', '01', 'largura', '1.06', 'custo', '300')));
  out := out || ' importa=' || (res->>'precos') || '/' || (res->>'criados');
  out := out || ' achou=' || (select (preco_referencia = 300)::text from estoque.v_produtos where id = p)::text;
  out := replace(out, 'achou=true', 'achou=06');
  res := estoque.importar_planilha(jsonb_build_array(
    jsonb_build_object('produto', 'Lona MD', 'setor', '01', 'largura', '1.52', 'comprimento', '50')));
  out := out || ' importaNova=' || (res->>'criados');

  begin
    perform estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'Zero MD', 'largura', 0));
    out := out || ' zero=allowed';
  exception when others then
    out := out || ' zero=blocked';
  end;
  raise exception 'RESULT: %', out;
end $$;
