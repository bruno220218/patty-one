-- Self-checking test of migration 0055 (estoque: categoria). Run it as one statement: it always ends
-- with an exception "RESULT: ..." so every change is rolled back. Expected:
-- padrao=materia_prima/insumo/insumo/ferramenta_epi/insumo/ferramenta_epi escolhida=ferramenta_epi mantem=ferramenta_epi troca=insumo registro=categoria invalida=blocked naoNula=t
do $$
declare e uuid := gen_random_uuid(); a uuid; b uuid; c uuid; d uuid; f uuid; g uuid; out text := '';
begin
  insert into auth.users (id, email) values (e, 'e-cat@example.com');
  insert into user_roles (user_id, role) values (e, 'membro'), (e, 'estoque') on conflict do nothing;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);

  a := estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'Lona CAT'));
  b := estoque.salvar_produto(null, jsonb_build_object('setor', '01', 'nome', 'Tinta CAT'));
  c := estoque.salvar_produto(null, jsonb_build_object('setor', '02', 'nome', 'Parafuso CAT'));
  d := estoque.salvar_produto(null, jsonb_build_object('setor', '08', 'nome', 'Luva CAT'));
  f := estoque.salvar_produto(null, jsonb_build_object('setor', '09', 'nome', 'Detergente CAT'));
  g := estoque.salvar_produto(null, jsonb_build_object('setor', '10', 'nome', 'Mouse CAT'));
  out := 'padrao=' || (select string_agg(categoria, '/' order by ord) from estoque.v_produtos
    join unnest(array[a, b, c, d, f, g]) with ordinality as x(id, ord) using (id));

  a := estoque.salvar_produto(null, jsonb_build_object('setor', '05', 'nome', 'Trena CAT', 'categoria', 'ferramenta_epi'));
  out := out || ' escolhida=' || (select categoria from estoque.v_produtos where id = a);
  perform estoque.salvar_produto(a, jsonb_build_object('nome', 'Trena CAT'));
  out := out || ' mantem=' || (select categoria from estoque.v_produtos where id = a);
  perform estoque.salvar_produto(a, jsonb_build_object('nome', 'Trena CAT', 'categoria', 'insumo'));
  out := out || ' troca=' || (select categoria from estoque.v_produtos where id = a);
  out := out || ' registro=' || (select string_agg(campo, ',') from estoque.v_alteracoes
    where produto_id = a and campo = 'categoria');
  begin
    perform estoque.salvar_produto(a, jsonb_build_object('nome', 'Trena CAT', 'categoria', 'outra'));
    out := out || ' invalida=allowed';
  exception when others then
    out := out || ' invalida=blocked';
  end;
  out := out || ' naoNula=' || (select bool_and(categoria is not null) from estoque.v_produtos)::text;
  raise exception 'RESULT: %', out;
end $$;
