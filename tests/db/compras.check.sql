-- Self-checking test of migration 0059 (Compras). Run it as one statement: it always ends with an
-- exception "RESULT: ..." so every change is rolled back. Expected:
-- solicita=1 avisoEstoque=1 semQtd=blocked emCompra=2 semValor=blocked aguardando=t avisoGestor=1 estoqueAprova=blocked devolvido=Rascunho/Falta frete motivoVazio=blocked aprovado=Aprovado editarAprovado=blocked caminho=50/3 enviado=Enviado parcial=Recebido parcial/30 saldo=30 contas=2 parcelas=150.00+150.00 venc=28,56 nota=t total=Recebido atendida=Atendida segunda=t prazo=1 cancelaRecebido=blocked cancelado=Aberta cotacao=1 producaoVePedido=0 producaoVeCaminho=1 producaoCompra=blocked
do $$
declare
  e uuid := gen_random_uuid(); g uuid := gen_random_uuid(); w uuid := gen_random_uuid();
  forn uuid; lona uuid; cola uuid; s1 uuid; s2 uuid; ped uuid; ped2 uuid; nota uuid; out text := '';
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (e, 'e-cp@example.com', '{"display_name":"Estoque CP"}'),
    (g, 'g-cp@example.com', '{"display_name":"Gestor CP"}'),
    (w, 'w-cp@example.com', '{"display_name":"Producao CP"}');
  delete from user_roles where user_id in (e, g, w);
  insert into user_roles (user_id, role) values (e, 'membro'), (e, 'estoque'), (g, 'membro'), (g, 'gestor'),
    (w, 'membro'), (w, 'producao');
  insert into cadastros (nome, is_fornecedor, cpf_cnpj, cpf_cnpj_digitos)
    values ('Fornecedor CP', true, '98.765.432/0001-10', '98765432000110') returning id into forn;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  lona := estoque.salvar_produto(null, jsonb_build_object('setor', '06', 'nome', 'Lona CP', 'unidade', 'm²'));
  cola := estoque.salvar_produto(null, jsonb_build_object('setor', '06', 'nome', 'Cola CP'));

  -- A produção pede material: uma do estoque, outra descrita.
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  s1 := estoque.abrir_solicitacao(jsonb_build_object('produto_id', lona, 'quantidade', 50, 'necessario_ate', hoje + 5));
  s2 := estoque.abrir_solicitacao(jsonb_build_object('descricao', 'Parafuso especial', 'quantidade', 10));
  perform set_config('role', 'none', true);
  out := 'solicita=' || (select numero from estoque.solicitacoes where id = s1);
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' avisoEstoque=' || (select count(*) from notifications where recipient_id = e and tipo = 'compra_solicitada' and ref_numero = 1);
  perform set_config('role', 'authenticated', true);
  begin perform estoque.abrir_solicitacao(jsonb_build_object('produto_id', lona, 'quantidade', 0));
    out := out || ' semQtd=ALLOWED';
  exception when others then out := out || ' semQtd=blocked'; end;

  -- O Estoque monta o pedido com as duas solicitações (a descrita vira a cola).
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  ped := estoque.salvar_pedido_compra(null, jsonb_build_object('fornecedor_id', forn, 'data_prometida', hoje + 3,
    'parcelas_dias', jsonb_build_array(28, 56), 'solicitacoes', jsonb_build_array(s1, s2),
    'itens', jsonb_build_array(
      jsonb_build_object('produto_id', lona, 'quantidade', 50, 'valor_unitario', 0),
      jsonb_build_object('produto_id', cola, 'quantidade', 10, 'valor_unitario', 5))));
  perform set_config('role', 'none', true);
  out := out || ' emCompra=' || (select count(*) from estoque.solicitacoes where pedido_id = ped and status = 'Em compra');
  perform set_config('role', 'authenticated', true);
  begin perform estoque.enviar_pedido_aprovacao(ped); out := out || ' semValor=ALLOWED';
  exception when others then out := out || ' semValor=blocked'; end;
  perform estoque.salvar_pedido_compra(ped, jsonb_build_object('fornecedor_id', forn, 'data_prometida', hoje + 3,
    'parcelas_dias', jsonb_build_array(28, 56), 'solicitacoes', jsonb_build_array(s1, s2),
    'itens', jsonb_build_array(
      jsonb_build_object('produto_id', lona, 'quantidade', 50, 'valor_unitario', 5.5),
      jsonb_build_object('produto_id', cola, 'quantidade', 10, 'valor_unitario', 3.5))));
  perform estoque.enviar_pedido_aprovacao(ped);
  perform set_config('role', 'none', true);
  out := out || ' aguardando=' || ((select status from estoque.pedidos_compra where id = ped) = 'Aguardando aprovação');
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' avisoGestor=' || (select count(*) from notifications where recipient_id = g and tipo = 'compra_aprovacao');
  perform set_config('role', 'authenticated', true);
  begin perform estoque.decidir_pedido_compra(ped, true); out := out || ' estoqueAprova=ALLOWED';
  exception when others then out := out || ' estoqueAprova=blocked'; end;

  -- A Gestão devolve, o Estoque reenvia, a Gestão aprova.
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  perform estoque.decidir_pedido_compra(ped, false, 'Falta frete');
  perform set_config('role', 'none', true);
  out := out || ' devolvido=' || (select status || '/' || motivo_devolucao from estoque.pedidos_compra where id = ped);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  perform estoque.enviar_pedido_aprovacao(ped);
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  begin perform estoque.decidir_pedido_compra(ped, false, '  '); out := out || ' motivoVazio=ALLOWED';
  exception when others then out := out || ' motivoVazio=blocked'; end;
  perform estoque.decidir_pedido_compra(ped, true);
  perform set_config('role', 'none', true);
  out := out || ' aprovado=' || (select status from estoque.pedidos_compra where id = ped);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  begin perform estoque.salvar_pedido_compra(ped, jsonb_build_object('fornecedor_id', forn, 'itens', '[]'::jsonb));
    out := out || ' editarAprovado=ALLOWED';
  exception when others then out := out || ' editarAprovado=blocked'; end;
  out := out || ' caminho=' || (select trim_scale(quantidade) || '/' || (chega_em - hoje) from estoque.v_compras_a_caminho where produto_id = lona);
  perform estoque.marcar_pedido_enviado(ped);
  perform set_config('role', 'none', true);
  out := out || ' enviado=' || (select status from estoque.pedidos_compra where id = ped);
  perform set_config('role', 'authenticated', true);

  -- Primeira nota: 30 m² de lona (parcial), R$ 300 em 2 parcelas.
  nota := estoque.receber_pedido_compra(ped, jsonb_build_object('chave', '35251198765432000110550010000000011000000011',
    'numero', '11', 'emissao', hoje, 'cnpj', '98765432000110', 'fornecedor_nome', 'FORNECEDOR CP', 'valor_total', 300,
    'itens', jsonb_build_array(jsonb_build_object('nome', 'LONA', 'quantidade', 30, 'valor_unitario', 10, 'produto_id', lona))));
  perform set_config('role', 'none', true);
  out := out || ' parcial=' || (select status from estoque.pedidos_compra where id = ped)
    || '/' || (select trim_scale(recebido) from estoque.pedidos_compra_itens where pedido_id = ped and produto_id = lona);
  perform set_config('role', 'authenticated', true);
  out := out || ' saldo=' || trim_scale((select quantidade from estoque.v_produtos where id = lona));
  perform set_config('role', 'none', true);
  out := out || ' contas=' || (select count(*) from contas_pagar where pedido_compra_id = ped and categoria = 'Fornecedor');
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' parcelas=' || (select string_agg(valor::text, '+' order by vencimento) from contas_pagar where pedido_compra_id = ped);
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' venc=' || (select string_agg((vencimento - hoje)::text, ',' order by vencimento) from contas_pagar where pedido_compra_id = ped);
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' nota=' || ((select pedido_id from estoque.notas where id = nota) = ped);
  perform set_config('role', 'authenticated', true);

  -- Segunda nota completa o pedido (sem valor: a conta usa a soma das entradas).
  perform estoque.receber_pedido_compra(ped, jsonb_build_object('numero', '12', 'emissao', hoje,
    'itens', jsonb_build_array(
      jsonb_build_object('nome', 'LONA', 'quantidade', 20, 'valor_unitario', 5.5, 'produto_id', lona),
      jsonb_build_object('nome', 'COLA', 'quantidade', 10, 'valor_unitario', 3.5, 'produto_id', cola))));
  perform set_config('role', 'none', true);
  out := out || ' total=' || (select status from estoque.pedidos_compra where id = ped);
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' atendida=' || (select status from estoque.solicitacoes where id = s1);
  perform set_config('role', 'authenticated', true);
  perform set_config('role', 'none', true);
  out := out || ' segunda=' || ((select sum(valor) from contas_pagar where pedido_compra_id = ped) = 445);
  perform set_config('role', 'authenticated', true);
  out := out || ' prazo=' || (select pedidos from estoque.v_prazo_fornecedor where fornecedor_id = forn);
  begin perform estoque.cancelar_pedido_compra(ped, 'Teste'); out := out || ' cancelaRecebido=ALLOWED';
  exception when others then out := out || ' cancelaRecebido=blocked'; end;

  -- Cancelar um pedido devolve as solicitações para a fila.
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  s1 := estoque.abrir_solicitacao(jsonb_build_object('produto_id', cola, 'quantidade', 4));
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  ped2 := estoque.salvar_pedido_compra(null, jsonb_build_object('fornecedor_id', forn, 'solicitacoes', jsonb_build_array(s1),
    'itens', jsonb_build_array(jsonb_build_object('produto_id', cola, 'quantidade', 4, 'valor_unitario', 3.5))));
  perform estoque.cancelar_pedido_compra(ped2, 'Achou no estoque');
  perform set_config('role', 'none', true);
  out := out || ' cancelado=' || (select status from estoque.solicitacoes where id = s1);
  perform set_config('role', 'authenticated', true);
  perform estoque.salvar_cotacao(jsonb_build_object('produto_id', lona, 'fornecedor_nome', 'Outro', 'valor_unitario', 5.2, 'prazo_dias', 4));
  out := out || ' cotacao=' || (select count(*) from estoque.v_cotacoes where produto_id = lona);

  -- A produção não vê valores do pedido, mas vê o que está a caminho; não compra.
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  ped2 := estoque.salvar_pedido_compra(null, jsonb_build_object('fornecedor_id', forn,
    'itens', jsonb_build_array(jsonb_build_object('produto_id', cola, 'quantidade', 4, 'valor_unitario', 3.5))));
  perform estoque.enviar_pedido_aprovacao(ped2);
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  perform estoque.decidir_pedido_compra(ped2, true);
  perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
  out := out || ' producaoVePedido=' || (select count(*) from estoque.v_pedidos_compra);
  out := out || ' producaoVeCaminho=' || (select count(*) from estoque.v_compras_a_caminho where produto_id = cola);
  begin perform estoque.salvar_pedido_compra(null, jsonb_build_object('fornecedor_id', forn, 'itens', '[]'::jsonb));
    out := out || ' producaoCompra=ALLOWED';
  exception when others then out := out || ' producaoCompra=blocked'; end;

  raise exception 'RESULT: %', out;
end;
$$;
