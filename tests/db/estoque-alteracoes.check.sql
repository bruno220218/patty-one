-- Self-checking test of migration 0053 (estoque: registro de alterações, preço atualizado em). Run it as
-- one statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- criado=criado,preco_referencia:/40.0000 edita=fornecedor:—>Loja AL,nome:Chapa AL>Chapa AL 2,preco_referencia:40.0000>45.0000 semMudanca=0 valorPago=45.0000>50.0000|Entrada de 3 un · Loja AL · NF 77 mesmoValor=0 quem=Estoque AL producaoVe=criado,fornecedor,nome producaoPreco=0 atualizado=t semPreco=null excluido=excluido:Sem preco AL diretoTabela=blocked
do $$
declare e uuid := gen_random_uuid(); w uuid := gen_random_uuid(); p uuid; p2 uuid; n integer; out text := '';
begin
  insert into auth.users (id, email) values (e, 'e-al@example.com'), (w, 'w-al@example.com');
  insert into user_roles (user_id, role) values (e, 'membro'), (e, 'estoque'), (w, 'membro'), (w, 'producao')
  on conflict do nothing;
  update profiles set display_name = 'Estoque AL' where id = e;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);

  p := estoque.salvar_produto(null, jsonb_build_object('setor', '05', 'nome', 'Chapa AL', 'preco_referencia', 40));
  out := 'criado=criado,' || (select string_agg(campo || ':' || coalesce(valor_anterior, '') || '/' || valor_novo, ',')
    from estoque.v_alteracoes where produto_id = p and campo <> 'criado')
    || case when exists (select 1 from estoque.v_alteracoes where produto_id = p and campo = 'criado') then '' else '!' end;

  perform estoque.salvar_produto(p, jsonb_build_object('nome', 'Chapa AL 2', 'fornecedor_nome', 'Loja AL',
    'preco_referencia', 45));
  out := out || ' edita=' || (select string_agg(campo || ':' || coalesce(valor_anterior, '—') || '>' || valor_novo, ',' order by campo)
    from estoque.v_alteracoes where produto_id = p and campo not in ('criado')
      and not (campo = 'preco_referencia' and valor_anterior is null));

  select count(*) into n from estoque.v_alteracoes;
  perform estoque.salvar_produto(p, jsonb_build_object('nome', 'Chapa AL 2', 'fornecedor_nome', 'Loja AL'));
  out := out || ' semMudanca=' || ((select count(*) from estoque.v_alteracoes) - n);

  perform estoque.registrar_movimento(jsonb_build_object('tipo', 'Entrada', 'produto_id', p,
    'quantidade', 3, 'valor_unitario', 50, 'fornecedor_nome', 'Loja AL', 'nota_numero', '77'));
  out := out || ' valorPago=' || (select valor_anterior::numeric::text || '>' || valor_novo::numeric::text || '|' || detalhe
    from estoque.v_alteracoes where produto_id = p and campo = 'valor_pago');
  select count(*) into n from estoque.v_alteracoes;
  perform estoque.registrar_movimento(jsonb_build_object('tipo', 'Entrada', 'produto_id', p,
    'quantidade', 1, 'valor_unitario', 50));
  out := out || ' mesmoValor=' || ((select count(*) from estoque.v_alteracoes) - n);
  out := out || ' quem=' || (select alterado_por_nome from estoque.v_alteracoes where produto_id = p and campo = 'nome');

  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  out := out || ' producaoVe=' || (select string_agg(campo, ',' order by campo) from estoque.v_alteracoes where produto_id = p);
  out := out || ' producaoPreco=' || (select count(*) from estoque.v_alteracoes
    where produto_id = p and campo in ('preco_referencia', 'valor_pago'));
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);

  out := out || ' atualizado=' || ((select preco_atualizado_em from estoque.v_produtos where id = p)
    = (now() at time zone 'America/Sao_Paulo')::date);
  p2 := estoque.salvar_produto(null, jsonb_build_object('setor', '05', 'nome', 'Sem preco AL'));
  out := out || ' semPreco=' || coalesce((select preco_atualizado_em::text from estoque.v_produtos where id = p2), 'null');
  perform estoque.excluir_produto(p2);
  out := out || ' excluido=' || (select campo || ':' || valor_anterior from estoque.v_alteracoes
    where produto_nome = 'Sem preco AL' and campo = 'excluido');

  begin
    insert into estoque.alteracoes (produto_codigo, produto_nome, campo) values ('x', 'x', 'nome');
    out := out || ' diretoTabela=allowed';
  exception when insufficient_privilege then
    out := out || ' diretoTabela=blocked';
  end;
  raise exception 'RESULT: %', out;
end $$;
