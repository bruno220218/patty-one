-- Liberação nº 01 da planilha "12 - LIBERAÇÃO - DEZEMBRO" (aba 01) → Patty One
-- Modelo MÍDIA · Cliente BYD · Retoque em outdoor · ligada ao pedido da BYD.
--
-- Rode no SQL Editor do Supabase, em DUAS partes:
--   PARTE 1 só lê: mostra os pedidos da BYD e se já têm liberação.
--   PARTE 2 grava a liberação em seu nome (como se você criasse pelo app: entra na fila do PCP,
--           com histórico "criada" e aviso). Ao ligar o pedido, o sistema cria sozinho uma ordem
--           de produção para CADA item do pedido (status "Aguardando liberação").
--   Lembrete: cada pedido aceita UMA liberação só.

-- ============================== PARTE 1 (só leitura) ==============================
select v.numero as pedido, v.status, v.vendedor, c.nome as cliente, v.created_at::date as criado,
       (select count(*) from public.vendas_itens i where i.venda_id = v.id) as itens,
       (select l.numero from public.liberacoes l where l.venda_id = v.id) as ja_tem_liberacao
  from public.vendas v
  join public.cadastros c on c.id = v.cadastro_id
 where v.tipo = 'pedido'
   and (c.nome ilike '%byd%' or c.razao_social ilike '%byd%')
 order by v.created_at desc;

-- ============================== PARTE 2 (grava) ==============================
-- Se a parte 1 mostrou mais de um pedido apto, ponha o número certo em _pedido_numero.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';  -- troque pelo e-mail do seu login (autor da liberação)
  _pedido_numero int := null;                    -- null = usa o único pedido apto da BYD
  _uid uuid;
  _venda uuid;
  _qtd int;
  _lib uuid;
  _num int;
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;

  -- Faz o banco enxergar você como o usuário logado (as regras do app valem igual).
  perform set_config('request.jwt.claims',
    json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);
  if not public.can_edit_liberacoes(_uid) then
    raise exception 'Este usuário não tem função Comercial/Gestão para criar liberações.';
  end if;

  select count(*), min(v.id::text)::uuid into _qtd, _venda
    from public.vendas v
    join public.cadastros c on c.id = v.cadastro_id
   where v.tipo = 'pedido' and v.status <> 'Cancelado'
     and (c.nome ilike '%byd%' or c.razao_social ilike '%byd%')
     and not exists (select 1 from public.liberacoes l where l.venda_id = v.id)
     and (_pedido_numero is null or v.numero = _pedido_numero);
  if _qtd = 0 then
    raise exception 'Nenhum pedido da BYD apto (não cancelado e sem liberação). Veja a parte 1.';
  elsif _qtd > 1 then
    raise exception '% pedidos da BYD aptos: escolha um em _pedido_numero (veja a parte 1).', _qtd;
  end if;

  insert into public.liberacoes
    (modelo, venda_id, cliente, responsavel, contato, endereco, projetista, vendedor,
     classificacao_venda, data_liberacao, data_entrega, bissemana, observacoes)
  values
    ('midia', _venda, 'BYD', '', '', '', 'BRUNO', 'ELIZETE',
     'PADRÃO', date '2026-12-01', null, '50ª', '')
  returning id, numero into _lib, _num;

  insert into public.liberacao_itens
    (liberacao_id, position, referencia, servico, insumos, acabamento, instalacao, detalhes,
     largura_cm, altura_cm, quantidade, local_instalacao)
  values
    (_lib, 0, '', 'RETOQUE EM OUTDOOR', 'ADESIVO IMPRESSO BRILHO', '', '', '',
     71, 30, 2,
     'RETOQUE EM ADESIVO NA COR DA LONA PARA 2 UNIDADES QUE AINDA ESTÃO NA PRODUÇÃO.');

  raise notice 'Liberação criada: nº % (pedido %).', _num,
    (select numero from public.vendas where id = _venda);
end $$;
