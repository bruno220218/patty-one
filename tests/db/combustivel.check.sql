-- Self-checking test of migration 0056 (combustível pelo consumo do veículo e pedágio no orçamento).
-- Run it as one statement: it always ends with an exception "RESULT: ..." so every change is rolled
-- back. Expected:
-- kmInvalido=blocked custoKm=1.5500 semConsumo=null catalogo=13 pedagio=1 caminhao=false salva=1.5500/km/180.00 semCusto=blocked veiculoFalso=blocked producaoPreco=0
do $$
declare g uuid := gen_random_uuid(); pj uuid := gen_random_uuid(); w uuid := gen_random_uuid();
  cam uuid; car uuid; o1 uuid; ped uuid; n integer; out text := '';
begin
  insert into auth.users (id, email) values (g, 'g-comb@example.com'), (pj, 'pj-comb@example.com'),
    (w, 'w-comb@example.com');
  insert into user_roles (user_id, role) values (g, 'gestor'), (pj, 'membro'), (pj, 'projetos_especiais'),
    (w, 'membro'), (w, 'producao')
  on conflict do nothing;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  -- Gestão: preço do litro e consumo dos veículos.
  update orcamento_config set preco_diesel = 6.20, preco_gasolina = 6.50 where id;
  insert into producao_veiculos (placa, apelido, km_por_litro, combustivel)
    values ('CAM0001', 'Caminhão', 4, 'Diesel') returning id into cam;
  insert into producao_veiculos (placa, apelido) values ('CAR0001', 'Carro') returning id into car;
  begin
    update producao_veiculos set km_por_litro = 0 where id = car;
    out := out || 'kmInvalido=allowed';
  exception when check_violation then out := out || 'kmInvalido=blocked';
  end;
  out := out || ' custoKm=' || custo_km_veiculo(cam)
    || ' semConsumo=' || coalesce(custo_km_veiculo(car)::text, 'null');

  -- Projetos cria: mão de obra (12) + pedágio; o R$/km fixo não vem mais.
  perform set_config('request.jwt.claims', json_build_object('sub', pj, 'role', 'authenticated')::text, true);
  o1 := public.criar_orcamento_pe();
  out := out || ' catalogo=' || (select count(*) from orcamentos_linhas where orcamento_id = o1 and custo_id is not null)
    || ' pedagio=' || (select count(*) from orcamentos_linhas where orcamento_id = o1 and descricao = 'Pedágio')
    || ' caminhao=' || (select ativo from orcamento_custos where nome = 'Deslocamento caminhão');
  select custo_id into ped from orcamentos_linhas where orcamento_id = o1 and descricao = 'Pedágio';

  -- Combustível: o valor enviado é ignorado, o banco calcula 6,20 ÷ 4 = 1,55/km. 100 km + 2 pedágios de 12,50.
  perform public.salvar_orcamento_pe(o1, jsonb_build_object('cliente', 'Cliente', 'linhas', jsonb_build_array(
    jsonb_build_object('secao', 'Deslocamento', 'descricao', 'Combustível — Caminhão', 'unidade', 'un',
      'quantidade', 100, 'valor_unitario', 999, 'veiculo_id', cam),
    jsonb_build_object('secao', 'Deslocamento', 'descricao', 'Pedágio', 'unidade', 'un',
      'quantidade', 2, 'valor_unitario', 12.5, 'custo_id', ped))));
  out := out || ' salva=' || (select valor_unitario || '/' || unidade from orcamentos_linhas
      where orcamento_id = o1 and veiculo_id = cam)
    || '/' || (select sum(quantidade * valor_unitario)::numeric(14,2) from orcamentos_linhas where orcamento_id = o1);

  -- Veículo sem consumo com quantidade: recusado (sem consumo e quantidade 0 passaria).
  begin
    perform public.salvar_orcamento_pe(o1, jsonb_build_object('linhas', jsonb_build_array(
      jsonb_build_object('secao', 'Deslocamento', 'descricao', 'Combustível — Carro', 'quantidade', 30,
        'valor_unitario', 0, 'veiculo_id', car))));
    out := out || ' semCusto=allowed';
  exception when invalid_parameter_value then out := out || ' semCusto=blocked';
  end;
  begin
    perform public.salvar_orcamento_pe(o1, jsonb_build_object('linhas', jsonb_build_array(
      jsonb_build_object('secao', 'Deslocamento', 'descricao', 'Combustível', 'quantidade', 30,
        'valor_unitario', 0, 'veiculo_id', gen_random_uuid()))));
    out := out || ' veiculoFalso=allowed';
  exception when invalid_parameter_value then out := out || ' veiculoFalso=blocked';
  end;

  -- Produção não muda o preço do combustível (RLS: nenhuma linha atualizada).
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  with u as (update orcamento_config set preco_diesel = 1 where id returning 1)
  select count(*) into n from u;
  out := out || ' producaoPreco=' || n;
  raise exception 'RESULT: %', out;
end $$;
