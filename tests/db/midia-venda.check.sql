-- Self-checking test of migration 0060 (a venda marca a ocupação do ponto). Run it as one
-- statement: it always ends with an exception "RESULT: ..." so every change is rolled back. Expected:
-- semBis=blocked texto=OUT-T1 — Outdoor Teste periodo=t rascunho=0 enviada=Reservado outraReserva=ok pedido=Ocupado/2 converteOutra=blocked manualNoPedido=blocked manualOutra=ok bloqueiaManual=blocked frontSemData=blocked frontOcupa=1 frontSobrepoe=blocked frontDepois=ok vencida=0 cancela=Reservado converteDepois=Ocupado reabre=blocked avisos=2 deNovo=0 colagem=t
do $$
declare
  co uuid := gen_random_uuid();
  c uuid; emp uuid; outd uuid; front uuid; b1 integer; b2 integer; b3 integer; ano1 integer; n1 integer;
  inicio1 date; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  pa uuid; pb uuid; pedb uuid; peda uuid; pc uuid; pd uuid; pv uuid; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (co, 'co-mv@example.com', '{"display_name":"Comercial MV"}');
  delete from user_roles where user_id = co;
  insert into user_roles (user_id, role) values (co, 'membro'), (co, 'comercial');
  insert into pontos_midia (codigo, nome, tipo_id)
    values ('OUT-T1', 'Outdoor Teste', (select id from tipos_midia where nome = 'Outdoor')) returning id into outd;
  insert into pontos_midia (codigo, nome, tipo_id)
    values ('FL-T1', 'Front Teste', (select id from tipos_midia where nome = 'Front-light')) returning id into front;
  -- The next three bi-weeks that start after today.
  select ano * 100 + numero, ano, numero, inicio into b1, ano1, n1, inicio1
    from calendario_bissemanas where inicio > hoje + 10 order by inicio limit 1;
  select ano * 100 + numero into b2 from calendario_bissemanas where inicio > inicio1 order by inicio limit 1;
  select ano * 100 + numero into b3 from calendario_bissemanas where inicio > inicio1 + 14 order by inicio limit 1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  c := salvar_cadastro('{"nome":"Cliente MV"}'::jsonb);
  select id into emp from empresas where nome = 'Patty Painéis';

  begin
    perform salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
      'status', 'Rascunho', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
        'descricao', 'Outdoor', 'ponto_id', outd))));
    out := 'semBis=ALLOWED';
  exception when others then out := 'semBis=blocked'; end;

  -- Proposta A: Rascunho doesn't occupy; Enviada reserves.
  pa := salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Rascunho', 'validade', hoje + 10, 'itens', jsonb_build_array(jsonb_build_object(
      'categoria', 'Mídia OOH', 'descricao', 'Outdoor A', 'ponto_id', outd,
      'bissemanas', jsonb_build_array(b1, b2), 'valor_unitario', 900))));
  perform set_config('role', 'none', true);
  out := out || ' texto=' || (select ponto from vendas_itens where venda_id = pa);
  out := out || ' periodo=' || ((select periodo_inicio from vendas_itens where venda_id = pa) = inicio1);
  perform set_config('role', 'authenticated', true);
  out := out || ' rascunho=' || (select count(*) from v_ocupacao_midia where ponto_id = outd);
  perform set_config('role', 'none', true);
  update vendas set status = 'Enviada' where id = pa;
  perform set_config('role', 'authenticated', true);
  out := out || ' enviada=' || (select status from v_ocupacao_midia where ponto_id = outd
    and ano * 100 + bissemana = b1);

  -- Proposta B on the same bi-week: reserved by A only warns; B becomes the pedido and wins.
  pb := salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Enviada', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
      'descricao', 'Outdoor B', 'ponto_id', outd, 'bissemanas', jsonb_build_array(b2)))));
  out := out || ' outraReserva=ok';
  pedb := converter_proposta(pb);
  out := out || ' pedido=' || (select status || '/' || (outras + 1) from v_ocupacao_midia
    where ponto_id = outd and ano * 100 + bissemana = b2);
  begin perform converter_proposta(pa); out := out || ' converteOutra=ALLOWED';
  exception when others then out := out || ' converteOutra=blocked'; end;

  -- Hand marking can't touch the pedido's bi-week; elsewhere it still works and blocks sales.
  begin perform marcar_ocupacao(outd, b2 / 100, b2 % 100, 'Livre');
    out := out || ' manualNoPedido=ALLOWED';
  exception when others then out := out || ' manualNoPedido=blocked'; end;
  perform marcar_ocupacao(outd, b3 / 100, b3 % 100, 'Ocupado', 'Permuta');
  out := out || ' manualOutra=ok';
  begin
    perform salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
      'status', 'Rascunho', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
        'descricao', 'Outdoor C', 'ponto_id', outd, 'bissemanas', jsonb_build_array(b3)))));
    out := out || ' bloqueiaManual=ALLOWED';
  exception when others then out := out || ' bloqueiaManual=blocked'; end;

  -- Front-light: by dates, one client at a time.
  begin
    perform salvar_venda(jsonb_build_object('tipo', 'pedido', 'empresa_id', emp, 'cadastro_id', c,
      'status', 'Aberto', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
        'descricao', 'Front', 'ponto_id', front))));
    out := out || ' frontSemData=ALLOWED';
  exception when others then out := out || ' frontSemData=blocked'; end;
  pc := salvar_venda(jsonb_build_object('tipo', 'pedido', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Aberto', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
      'descricao', 'Front C', 'ponto_id', front, 'periodo_inicio', hoje + 20, 'periodo_fim', hoje + 40))));
  out := out || ' frontOcupa=' || (select count(distinct venda_id) from v_ocupacao_vendas where ponto_id = front);
  begin
    perform salvar_venda(jsonb_build_object('tipo', 'pedido', 'empresa_id', emp, 'cadastro_id', c,
      'status', 'Aberto', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
        'descricao', 'Front D', 'ponto_id', front, 'periodo_inicio', hoje + 35, 'periodo_fim', hoje + 50))));
    out := out || ' frontSobrepoe=ALLOWED';
  exception when others then out := out || ' frontSobrepoe=blocked'; end;
  pd := salvar_venda(jsonb_build_object('tipo', 'pedido', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Aberto', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
      'descricao', 'Front D', 'ponto_id', front, 'periodo_inicio', hoje + 41, 'periodo_fim', hoje + 60))));
  out := out || ' frontDepois=ok';

  -- A proposta past its validade doesn't hold anything.
  pv := salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Enviada', 'validade', hoje - 1, 'itens', jsonb_build_array(jsonb_build_object(
      'categoria', 'Mídia OOH', 'descricao', 'Vencida', 'ponto_id', front,
      'periodo_inicio', hoje + 70, 'periodo_fim', hoje + 80))));
  out := out || ' vencida=' || (select count(*) from v_ocupacao_vendas where venda_id = pv);

  -- Cancelling the pedido frees the bi-week (A's reservation shows again); A converts now.
  perform set_config('role', 'none', true);
  update vendas set status = 'Cancelado' where id = pedb;
  perform set_config('role', 'authenticated', true);
  out := out || ' cancela=' || (select status from v_ocupacao_midia where ponto_id = outd
    and ano * 100 + bissemana = b2);
  peda := converter_proposta(pa);
  out := out || ' converteDepois=' || (select status from v_ocupacao_midia where ponto_id = outd
    and ano * 100 + bissemana = b2);
  begin
    perform set_config('role', 'none', true);
    update vendas set status = 'Aberto' where id = pedb;
    out := out || ' reabre=ALLOWED';
  exception when others then out := out || ' reabre=blocked'; end;

  -- Notices: reservation of pb (no validade) doesn't expire; a new proposta with validade tomorrow
  -- does; pedido A (no liberação) starts its first bi-week on inicio1: the corte notice goes 6 days
  -- before it.
  perform set_config('role', 'authenticated', true);
  perform salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
    'status', 'Enviada', 'validade', inicio1 - 5, 'itens', jsonb_build_array(jsonb_build_object(
      'categoria', 'Mídia OOH', 'descricao', 'Vence', 'ponto_id', front,
      'periodo_inicio', hoje + 90, 'periodo_fim', hoje + 95))));
  perform set_config('role', 'none', true);
  out := out || ' avisos=' || gerar_avisos_midia(inicio1 - 6);
  out := out || ' deNovo=' || gerar_avisos_midia(inicio1 - 6);
  out := out || ' colagem=' || (ponto_do_texto((select ponto from vendas_itens where venda_id = peda)) = outd);

  raise exception 'RESULT: %', out;
end;
$$;
