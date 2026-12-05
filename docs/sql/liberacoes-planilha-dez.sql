-- Liberações nº 01 a 08 da planilha "12 - LIBERAÇÃO - DEZEMBRO" → Patty One
--   Mídia e impressões: 01 BYD · 02 Os Calouros · 03 UNEC · 04 Montbros · 06 Aliar · 08 Som Mais Projeção
--   Projetos especiais: 05 Tríade (Shopping Vale do Aço) · 07 Muniz (doação)
-- Cada uma é ligada ao pedido do cliente e entra na fila do PCP em seu nome.
-- Ligar o pedido cria sozinho uma ordem de produção por item do pedido. Cada pedido aceita uma
-- liberação só.
--
-- Rode no SQL Editor do Supabase, em DUAS partes:
--   PARTE 1 só lê: para cada liberação, os pedidos do cliente e se já têm liberação.
--   PARTE 2 grava as 8 de uma vez. Se alguma não tiver exatamente um pedido apto, NADA é gravado
--           e o erro diz qual ajustar: ponha o número do pedido em "pedido", ou um motivo em
--           "motivo" (Garantia, Retrabalho, Interno ou Urgência) para lançar sem pedido.

-- ============================== PARTE 1 (só leitura) ==============================
with busca(lib, termo) as (values
  ('01', '%byd%'), ('02', '%calouros%'), ('03', '%unec%'), ('04', '%montbros%'), ('05', '%tr_ade%'),
  ('06', '%aliar%'), ('07', '%muniz%'), ('08', '%som mais%'))
select b.lib as liberacao_planilha, v.numero as pedido, v.status, v.vendedor, c.nome as cliente,
       v.created_at::date as criado,
       (select count(*) from public.vendas_itens i where i.venda_id = v.id) as itens,
       (select l.numero from public.liberacoes l where l.venda_id = v.id) as ja_tem_liberacao
  from busca b
  left join public.cadastros c on (c.nome ilike b.termo or c.razao_social ilike b.termo)
  left join public.vendas v on v.cadastro_id = c.id and v.tipo = 'pedido'
 order by b.lib, v.created_at desc;

-- ============================== PARTE 2 (grava) ==============================
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';  -- troque pelo e-mail do seu login (autor das liberações)
  -- Uma linha por liberação. "pedido": null = usa o único pedido apto do cliente.
  _libs jsonb := $j$[
    {"planilha": "01", "termo": "%byd%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "BYD", "projetista": "BRUNO", "vendedor": "ELIZETE",
     "data_liberacao": "2026-12-01", "data_entrega": null, "classificacao": "PADRÃO", "bissemana": "50ª",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "", "servico": "RETOQUE EM OUTDOOR", "insumos": "ADESIVO IMPRESSO BRILHO", "acabamento": "",
        "instalacao": "", "detalhes": "", "largura": 71, "altura": 30, "qtd": 2,
        "local": "RETOQUE EM ADESIVO NA COR DA LONA PARA 2 UNIDADES QUE AINDA ESTÃO NA PRODUÇÃO."}]},
    {"planilha": "02", "termo": "%calouros%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "OS CALOUROS", "projetista": "VEIO PRONTO", "vendedor": "LAILA",
     "data_liberacao": "2026-12-01", "data_entrega": "2026-12-03", "classificacao": "", "bissemana": "",
     "endereco": "", "observacoes": "COLOCAR LOGO DA PATTY NA IMPRESSÃO (IGUAL OUTDOOR)", "horario": "",
     "itens": [
       {"ref": "", "servico": "IMPRESSÃO EM PAPEL", "insumos": "PAPEL OUTDOOR", "acabamento": "DUPLA FACE",
        "instalacao": "CLIENTE VEM BUSCAR", "detalhes": "", "largura": 411, "altura": 292, "qtd": null, "local": ""}]},
    {"planilha": "03", "termo": "%unec%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "UNEC", "projetista": "", "vendedor": "ELIZETE",
     "data_liberacao": "2026-12-01", "data_entrega": null, "classificacao": "PADRÃO", "bissemana": "50ª",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "5013", "servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 875, "altura": 288, "qtd": 1, "local": "MODELO 1"},
       {"ref": "5014", "servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 875, "altura": 288, "qtd": 1, "local": "MODELO 2"}]},
    {"planilha": "04", "termo": "%montbros%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "MONTBROS", "projetista": "VEIO PRONTO", "vendedor": "MEIRE",
     "data_liberacao": "2026-12-01", "data_entrega": null, "classificacao": "PADRÃO", "bissemana": "50ª",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "", "servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 875, "altura": 288, "qtd": 1, "local": ""}]},
    {"planilha": "05", "termo": "%tr_ade%", "pedido": null, "motivo": null,
     "modelo": "projeto", "cliente": "Triade", "projetista": "VEIO PRONTO", "vendedor": "FLAVIANE",
     "data_liberacao": "2026-12-01", "data_entrega": "2026-12-04", "classificacao": "PADRÃO", "bissemana": "",
     "endereco": "Shopping Vale do Aço",
     "observacoes": "A instalação deverá ser feita até às 10h do dia 04/12", "horario": "",
     "itens": [
       {"ref": "", "servico": "ADESIVAÇÃO", "insumos": "ADESIVO FOSCO", "acabamento": "", "instalacao": "",
        "detalhes": "Escada Rolante Riachuelo Lado 1", "largura": 120, "altura": 80, "qtd": 2,
        "local": "Escada Rolante Riachuelo\nLado 1"},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 175, "altura": 99, "qtd": 1, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 240, "altura": 65, "qtd": 1, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 250, "altura": 65, "qtd": 4, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 170, "altura": 104, "qtd": 1, "local": ""},
       {"ref": "", "servico": "ADESIVAÇÃO", "insumos": "ADESIVO FOSCO", "acabamento": "", "instalacao": "",
        "detalhes": "Escada Rolante Riachuelo Lado 2", "largura": 120, "altura": 80, "qtd": 2,
        "local": "Escada Rolante Riachuelo\nLado 2"},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 175, "altura": 99, "qtd": 1, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 240, "altura": 65, "qtd": 1, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 250, "altura": 65, "qtd": 4, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "", "detalhes": "", "largura": 170, "altura": 104, "qtd": 1, "local": ""},
       {"ref": "", "servico": "INSTALAÇÃO", "insumos": "LONA FRONT FOSCO", "acabamento": "ILHÓS", "instalacao": "",
        "detalhes": "Lado Direito e Esquerdo", "largura": 2380, "altura": 125, "qtd": 2, "local": "Rampa Estacionamento"},
       {"ref": "", "servico": "ADESIVAÇÃO", "insumos": "ADESIVO VINIL", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 90, "altura": 90, "qtd": 30,
        "local": "30 Mesas praca de alimentacao\nMedidas: 90cm de diametro\nAdesivo leitoso com cola removivel"}]},
    {"planilha": "06", "termo": "%aliar%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "ALIAR", "projetista": "VEIO PRONTO", "vendedor": "MEIRE",
     "data_liberacao": "2026-12-01", "data_entrega": null, "classificacao": "PADRÃO", "bissemana": "50ª",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "", "servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 1500, "altura": 500, "qtd": 1, "local": "FRONT LIGHT 062"}]},
    {"planilha": "07", "termo": "%muniz%", "pedido": null, "motivo": null,
     "modelo": "projeto", "cliente": "MUNIZ", "projetista": "BRUNO", "vendedor": "MEIRE",
     "data_liberacao": "2026-12-02", "data_entrega": "2026-12-03", "classificacao": "DOAÇÃO", "bissemana": "",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "", "servico": "DISPLAY EM ACRILICO", "insumos": "ACRÍLICO 3 MM", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 23, "altura": 6, "qtd": 1, "local": "base"},
       {"ref": "", "servico": "", "insumos": "ADESIVO TRANSPARENTE", "acabamento": "LAMINAR COM FOSCO", "instalacao": "",
        "detalhes": "", "largura": 20, "altura": 15, "qtd": 1, "local": "informações - só o logo muniz"},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 23, "altura": 6, "qtd": 1, "local": "base"},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "", "instalacao": "",
        "detalhes": "", "largura": 20, "altura": 15, "qtd": 1, "local": "informações - logo e robo"}]},
    {"planilha": "08", "termo": "%som mais%", "pedido": null, "motivo": null,
     "modelo": "midia", "cliente": "SOM MAIS PROJEÇÃO", "projetista": "VEIO PRONTO", "vendedor": "LAILA",
     "data_liberacao": "2026-12-02", "data_entrega": "2026-12-04", "classificacao": "", "bissemana": "",
     "endereco": "", "observacoes": "", "horario": "",
     "itens": [
       {"ref": "", "servico": "IMPRESSÃO EM LONA", "insumos": "LONA FRONT FOSCO", "acabamento": "SEM ACABAMENTO",
        "instalacao": "", "detalhes": "MODELO CHAO", "largura": 600, "altura": 400, "qtd": 1, "local": ""},
       {"ref": "", "servico": "", "insumos": "", "acabamento": "ILHOS", "instalacao": "",
        "detalhes": "MODELO BACKDROP", "largura": 400, "altura": 300, "qtd": 1, "local": ""}]}
  ]$j$;
  _uid uuid;
  _l jsonb;
  _i jsonb;
  _pos int;
  _venda uuid;
  _qtd int;
  _lib uuid;
  _num int;
  _erros text := '';
  _feitas text := '';
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);
  if not public.can_edit_liberacoes(_uid) then
    raise exception 'Este usuário não tem função Comercial/Gestão para criar liberações.';
  end if;

  -- 1º confere tudo; só grava se as 8 estiverem certas.
  for _l in select * from jsonb_array_elements(_libs) loop
    if exists (select 1 from public.liberacoes
                where cliente = _l->>'cliente' and data_liberacao = (_l->>'data_liberacao')::date) then
      _erros := _erros || format(E'\n  nº %s: já existe uma liberação de %s nesta data.',
                                 _l->>'planilha', _l->>'cliente');
      continue;
    end if;
    if nullif(_l->>'motivo', '') is not null then continue; end if;
    select count(*) into _qtd
      from public.vendas v join public.cadastros c on c.id = v.cadastro_id
     where v.tipo = 'pedido' and v.status <> 'Cancelado'
       and (c.nome ilike _l->>'termo' or c.razao_social ilike _l->>'termo')
       and not exists (select 1 from public.liberacoes x where x.venda_id = v.id)
       and ((_l->>'pedido') is null or v.numero = (_l->>'pedido')::int);
    if _qtd <> 1 then
      _erros := _erros || format(E'\n  nº %s (%s): %s pedidos aptos. Ponha o número em "pedido" ou um "motivo".',
                                 _l->>'planilha', _l->>'cliente', _qtd);
    end if;
  end loop;
  if _erros <> '' then
    raise exception 'Nada foi gravado. Ajuste:%', _erros;
  end if;

  -- 2º grava.
  for _l in select * from jsonb_array_elements(_libs) loop
    _venda := null;
    if nullif(_l->>'motivo', '') is null then
      select v.id into _venda
        from public.vendas v join public.cadastros c on c.id = v.cadastro_id
       where v.tipo = 'pedido' and v.status <> 'Cancelado'
         and (c.nome ilike _l->>'termo' or c.razao_social ilike _l->>'termo')
         and not exists (select 1 from public.liberacoes x where x.venda_id = v.id)
         and ((_l->>'pedido') is null or v.numero = (_l->>'pedido')::int);
    end if;

    insert into public.liberacoes
      (modelo, venda_id, motivo_sem_pedido, cliente, responsavel, contato, endereco, projetista,
       vendedor, classificacao_venda, data_liberacao, data_entrega, bissemana, horario_instalacao,
       observacoes)
    values
      (_l->>'modelo', _venda, case when _venda is null then _l->>'motivo' else '' end,
       _l->>'cliente', '', '', _l->>'endereco', _l->>'projetista',
       _l->>'vendedor', _l->>'classificacao', (_l->>'data_liberacao')::date,
       (_l->>'data_entrega')::date, _l->>'bissemana', _l->>'horario', _l->>'observacoes')
    returning id, numero into _lib, _num;

    _pos := 0;
    for _i in select * from jsonb_array_elements(_l->'itens') loop
      insert into public.liberacao_itens
        (liberacao_id, position, referencia, servico, insumos, acabamento, instalacao, detalhes,
         largura_cm, altura_cm, quantidade, local_instalacao)
      values
        (_lib, _pos, _i->>'ref', _i->>'servico', _i->>'insumos', _i->>'acabamento',
         _i->>'instalacao', _i->>'detalhes', (_i->>'largura')::numeric, (_i->>'altura')::numeric,
         (_i->>'qtd')::numeric, _i->>'local');
      _pos := _pos + 1;
    end loop;

    _feitas := _feitas || format(E'\n  planilha nº %s → liberação nº %s (%s)%s',
      _l->>'planilha', _num, _l->>'cliente',
      coalesce(' · pedido ' || (select numero from public.vendas where id = _venda)::text,
               ' · sem pedido: ' || (_l->>'motivo')));
  end loop;
  raise notice 'Liberações criadas:%', _feitas;
end $$;
