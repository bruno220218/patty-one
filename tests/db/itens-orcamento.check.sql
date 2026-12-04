-- Self-checking test of migrations 0057 (itens no orçamento e liberação ligada ao orçamento) and 0058. Run it as
-- one statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- item1=1 semItem=0 add=2/51 salvo=3 itemFalta=blocked removido=2 mesmoId=t rev=1 revItens=2 proposta=2 fachada=500.00x1 letreiro=500.00x2 nomeMedida=t material=2 abertoLib=blocked liga=ok itemOk=ok itemOutro=blocked midia=blocked lista=1/2 materiais=1/Painel pcpVe=1 pcpSemIncluir=0 regera=2 antigo=blocked
do $$
declare g uuid := gen_random_uuid(); pj uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  pc uuid := gen_random_uuid(); emp uuid; cli uuid; acm uuid; o1 uuid; o2 uuid; i1 uuid; i2 uuid; ioutro uuid;
  v uuid; lib uuid; dados jsonb; lista jsonb; linhas1 jsonb; linhas2 jsonb; out text := '';
begin
  insert into auth.users (id, email) values (g, 'g-io@example.com'), (pj, 'pj-io@example.com'),
    (c, 'c-io@example.com'), (pc, 'pc-io@example.com');
  insert into user_roles (user_id, role) values (g, 'gestor'), (pj, 'membro'), (pj, 'projetos_especiais'),
    (c, 'membro'), (c, 'comercial'), (pc, 'membro'), (pc, 'pcp')
  on conflict do nothing;
  select id into emp from empresas order by nome limit 1;
  insert into cadastros (nome, is_cliente) values ('Cliente IO', true) returning id into cli;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  acm := estoque.salvar_produto(null, jsonb_build_object('setor', '05', 'nome', 'ACM 1.22', 'unidade', 'chapa', 'preco_referencia', 500));

  -- Criar: todas as linhas no Item 1. Adicionar item: o escopo padrão vem montado de novo.
  perform set_config('request.jwt.claims', json_build_object('sub', pj, 'role', 'authenticated')::text, true);
  o1 := public.criar_orcamento_pe();
  o2 := public.criar_orcamento_pe();
  select id into ioutro from orcamentos_itens where orcamento_id = o2;
  select id into i1 from orcamentos_itens where orcamento_id = o1;
  out := 'item1=' || (select count(*) from orcamentos_itens where orcamento_id = o1);
  out := out || ' semItem=' || (select count(*) from orcamentos_linhas where orcamento_id = o1 and item_id is null);
  i2 := public.adicionar_item_orcamento_pe(o1, 'Letreiro');
  out := out || ' add=' || (select count(*) from orcamentos_itens where orcamento_id = o1)
    || '/' || (select count(*) from orcamentos_linhas where item_id = i2);

  -- Salvar com itens: Fachada (0,5 chapa = 250) e Letreiro qtd 2 (1 chapa = 500), mais um item 3 vazio.
  select jsonb_agg(jsonb_build_object('secao', secao, 'descricao', descricao, 'unidade', unidade,
    'produto_id', produto_id, 'custo_id', custo_id, 'valor_unitario', valor_unitario,
    'quantidade', case when descricao = 'ACM 1.22' then 0.5 else 0 end) order by secao, ordem)
  into linhas1 from orcamentos_linhas where item_id = i1;
  select jsonb_agg(jsonb_build_object('secao', secao, 'descricao', descricao, 'unidade', unidade,
    'produto_id', produto_id, 'custo_id', custo_id, 'valor_unitario', valor_unitario,
    'quantidade', case when descricao = 'ACM 1.22' then 1 else 0 end) order by secao, ordem)
  into linhas2 from orcamentos_linhas where item_id = i2;
  dados := jsonb_build_object('cliente', 'Loja IO', 'informacoes', 'Fachada completa', 'itens', jsonb_build_array(
    jsonb_build_object('id', i1, 'descricao', 'Fachada ACM', 'largura_cm', 500, 'altura_cm', 100, 'quantidade', 1, 'linhas', linhas1),
    jsonb_build_object('id', i2, 'descricao', 'Letreiro caixa', 'quantidade', 2, 'linhas', linhas2),
    jsonb_build_object('descricao', 'Totem', 'quantidade', 1, 'linhas', '[]'::jsonb)));
  perform public.salvar_orcamento_pe(o1, dados);
  out := out || ' salvo=' || (select count(*) from orcamentos_itens where orcamento_id = o1);
  begin perform public.enviar_orcamento_pe(o1);
    out := out || ' itemFalta=ALLOWED';
  exception when invalid_parameter_value then out := out || ' itemFalta=blocked'; end;
  dados := jsonb_set(dados, '{itens}', (dados->'itens') - 2);
  perform public.salvar_orcamento_pe(o1, dados);
  out := out || ' removido=' || (select count(*) from orcamentos_itens where orcamento_id = o1);
  out := out || ' mesmoId=' || exists (select 1 from orcamentos_itens where id = i2 and descricao = 'Letreiro caixa');
  out := out || ' rev=' || public.enviar_orcamento_pe(o1);
  out := out || ' revItens=' || (select jsonb_array_length(itens) from orcamentos_revisoes where orcamento_id = o1);

  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  perform public.decidir_orcamento_pe(o1, true);

  -- Proposta: um item por item do orçamento (fator 0,5: 250 → 500; 500 → 1000 = 2 × 500).
  perform set_config('role', 'postgres', true);
  update orcamento_config set fator_venda = 0.5;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  v := public.gerar_proposta_orcamento_pe(o1, cli, emp, 'venda');
  out := out || ' proposta=' || (select count(*) from vendas_itens where venda_id = v);
  out := out || ' fachada=' || (select valor_unitario::numeric(14,2) || 'x' || quantidade::integer from vendas_itens
    where venda_id = v and orcamento_item_id = i1);
  out := out || ' letreiro=' || (select valor_unitario::numeric(14,2) || 'x' || quantidade::integer from vendas_itens
    where venda_id = v and orcamento_item_id = i2);
  out := out || ' nomeMedida=' || exists (select 1 from vendas_itens where venda_id = v
    and descricao like 'Fachada ACM (500 x 100 cm) — orçamento nº%');
  out := out || ' material=' || (select count(*) from estoque.v_materiais_item
    where venda_id = v);

  -- Liberação: só orçamento fechado; item precisa ser do orçamento; mídia não liga.
  begin insert into liberacoes (modelo, cliente, motivo_sem_pedido, orcamento_id) values ('projeto', 'X', 'Interno', o2);
    out := out || ' abertoLib=ALLOWED';
  exception when others then out := out || ' abertoLib=blocked'; end;
  begin insert into liberacoes (modelo, cliente, motivo_sem_pedido, orcamento_id) values ('projeto', 'Loja IO', 'Interno', o1)
    returning id into lib;
    out := out || ' liga=ok';
  exception when others then out := out || ' liga=ERRO:' || sqlerrm; end;
  begin insert into liberacao_itens (liberacao_id, referencia, orcamento_item_id) values (lib, 'Item 2', i2);
    out := out || ' itemOk=ok';
  exception when others then out := out || ' itemOk=ERRO:' || sqlerrm; end;
  begin insert into liberacao_itens (liberacao_id, referencia, orcamento_item_id) values (lib, 'x', ioutro);
    out := out || ' itemOutro=ALLOWED';
  exception when others then out := out || ' itemOutro=blocked'; end;
  begin insert into liberacoes (modelo, cliente, motivo_sem_pedido, orcamento_id) values ('midia', 'Y', 'Interno', o1);
    out := out || ' midia=ALLOWED';
  exception when others then out := out || ' midia=blocked'; end;

  -- Lista para escolher: o Comercial vê os fechados com os itens; o PCP só o já ligado.
  lista := public.orcamentos_para_liberacao();
  out := out || ' lista=' || jsonb_array_length(lista) || '/' || jsonb_array_length(lista->0->'itens');
  -- 0058: materiais com quantidade de cada item (sem mão de obra nem valores).
  out := out || ' materiais=' || jsonb_array_length(lista->0->'itens'->0->'materiais')
    || '/' || (lista->0->'itens'->0->'materiais'->0->>'secao');
  perform set_config('request.jwt.claims', json_build_object('sub', pc, 'role', 'authenticated')::text, true);
  out := out || ' pcpVe=' || jsonb_array_length(public.orcamentos_para_liberacao(o1));
  out := out || ' pcpSemIncluir=' || jsonb_array_length(public.orcamentos_para_liberacao());

  -- Ajuste e gerar de novo: troca os itens, não duplica (e a liberação perde o item só se ele sumir).
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.reabrir_orcamento_pe(o1, 'Mudar letreiro');
  perform set_config('request.jwt.claims', json_build_object('sub', pj, 'role', 'authenticated')::text, true);
  perform public.salvar_orcamento_pe(o1, dados);
  perform public.enviar_orcamento_pe(o1);
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  perform public.decidir_orcamento_pe(o1, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.gerar_proposta_orcamento_pe(o1, null, null, 'venda');
  out := out || ' regera=' || (select count(*) from vendas_itens where venda_id = v);

  -- Tela antiga (só "linhas") num orçamento com itens: recusa em vez de juntar tudo no item 1.
  perform public.reabrir_orcamento_pe(o1, 'x');
  perform set_config('request.jwt.claims', json_build_object('sub', pj, 'role', 'authenticated')::text, true);
  begin perform public.salvar_orcamento_pe(o1, jsonb_build_object('linhas', linhas1));
    out := out || ' antigo=ALLOWED';
  exception when invalid_parameter_value then out := out || ' antigo=blocked'; end;
  raise exception 'RESULT: %', out;
end $$;
