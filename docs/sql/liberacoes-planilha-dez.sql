-- Liberações nº 01 a 08 da planilha "12 - LIBERAÇÃO - DEZEMBRO" → Patty One.
-- Nenhum dos clientes tinha pedido no sistema: vão sem pedido, motivo Urgência (o pedido pode ser
-- ligado depois no editor da liberação); a nº 07 (Muniz, doação) vai como Interno.
-- Mídia: 01 BYD · 02 Os Calouros · 03 UNEC · 04 Montbros · 06 Aliar · 08 Som Mais Projeção.
-- Projetos especiais: 05 Tríade · 07 Muniz.
-- Rode no SQL Editor do Supabase. Grava as 8 em nome do e-mail abaixo (entram na fila do PCP).
-- Se alguma já existir (mesmo cliente e data), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"p":"01","motivo":"Urgência","modelo":"midia","cliente":"BYD","projetista":"BRUNO","vendedor":"ELIZETE","data":"2026-12-01","classificacao":"PADRÃO","bissemana":"50ª",
 "itens":[{"servico":"RETOQUE EM OUTDOOR","insumos":"ADESIVO IMPRESSO BRILHO","l":71,"a":30,"q":2,"local":"RETOQUE EM ADESIVO NA COR DA LONA PARA 2 UNIDADES QUE AINDA ESTÃO NA PRODUÇÃO."}]},
{"p":"02","motivo":"Urgência","modelo":"midia","cliente":"OS CALOUROS","projetista":"VEIO PRONTO","vendedor":"LAILA","data":"2026-12-01","entrega":"2026-12-03","obs":"COLOCAR LOGO DA PATTY NA IMPRESSÃO (IGUAL OUTDOOR)",
 "itens":[{"servico":"IMPRESSÃO EM PAPEL","insumos":"PAPEL OUTDOOR","acabamento":"DUPLA FACE","instalacao":"CLIENTE VEM BUSCAR","l":411,"a":292}]},
{"p":"03","motivo":"Urgência","modelo":"midia","cliente":"UNEC","vendedor":"ELIZETE","data":"2026-12-01","classificacao":"PADRÃO","bissemana":"50ª",
 "itens":[{"ref":"5013","servico":"OUTDOOR","insumos":"PAPEL OUTDOOR","l":875,"a":288,"q":1,"local":"MODELO 1"},
          {"ref":"5014","servico":"OUTDOOR","insumos":"PAPEL OUTDOOR","l":875,"a":288,"q":1,"local":"MODELO 2"}]},
{"p":"04","motivo":"Urgência","modelo":"midia","cliente":"MONTBROS","projetista":"VEIO PRONTO","vendedor":"MEIRE","data":"2026-12-01","classificacao":"PADRÃO","bissemana":"50ª",
 "itens":[{"servico":"OUTDOOR","insumos":"PAPEL OUTDOOR","l":875,"a":288,"q":1}]},
{"p":"05","motivo":"Urgência","modelo":"projeto","cliente":"Triade","projetista":"VEIO PRONTO","vendedor":"FLAVIANE","data":"2026-12-01","entrega":"2026-12-04","classificacao":"PADRÃO","endereco":"Shopping Vale do Aço","obs":"A instalação deverá ser feita até às 10h do dia 04/12",
 "itens":[{"servico":"ADESIVAÇÃO","insumos":"ADESIVO FOSCO","detalhes":"Escada Rolante Riachuelo Lado 1","l":120,"a":80,"q":2,"local":"Escada Rolante Riachuelo\nLado 1"},
          {"l":175,"a":99,"q":1},{"l":240,"a":65,"q":1},{"l":250,"a":65,"q":4},{"l":170,"a":104,"q":1},
          {"servico":"ADESIVAÇÃO","insumos":"ADESIVO FOSCO","detalhes":"Escada Rolante Riachuelo Lado 2","l":120,"a":80,"q":2,"local":"Escada Rolante Riachuelo\nLado 2"},
          {"l":175,"a":99,"q":1},{"l":240,"a":65,"q":1},{"l":250,"a":65,"q":4},{"l":170,"a":104,"q":1},
          {"servico":"INSTALAÇÃO","insumos":"LONA FRONT FOSCO","acabamento":"ILHÓS","detalhes":"Lado Direito e Esquerdo","l":2380,"a":125,"q":2,"local":"Rampa Estacionamento"},
          {"servico":"ADESIVAÇÃO","insumos":"ADESIVO VINIL","l":90,"a":90,"q":30,"local":"30 Mesas praca de alimentacao\nMedidas: 90cm de diametro\nAdesivo leitoso com cola removivel"}]},
{"p":"06","motivo":"Urgência","modelo":"midia","cliente":"ALIAR","projetista":"VEIO PRONTO","vendedor":"MEIRE","data":"2026-12-01","classificacao":"PADRÃO","bissemana":"50ª",
 "itens":[{"servico":"OUTDOOR","insumos":"PAPEL OUTDOOR","l":1500,"a":500,"q":1,"local":"FRONT LIGHT 062"}]},
{"p":"07","motivo":"Interno","modelo":"projeto","cliente":"MUNIZ","projetista":"BRUNO","vendedor":"MEIRE","data":"2026-12-02","entrega":"2026-12-03","classificacao":"DOAÇÃO",
 "itens":[{"servico":"DISPLAY EM ACRILICO","insumos":"ACRÍLICO 3 MM","l":23,"a":6,"q":1,"local":"base"},
          {"insumos":"ADESIVO TRANSPARENTE","acabamento":"LAMINAR COM FOSCO","l":20,"a":15,"q":1,"local":"informações - só o logo muniz"},
          {"l":23,"a":6,"q":1,"local":"base"},
          {"l":20,"a":15,"q":1,"local":"informações - logo e robo"}]},
{"p":"08","motivo":"Urgência","modelo":"midia","cliente":"SOM MAIS PROJEÇÃO","projetista":"VEIO PRONTO","vendedor":"LAILA","data":"2026-12-02","entrega":"2026-12-04",
 "itens":[{"servico":"IMPRESSÃO EM LONA","insumos":"LONA FRONT FOSCO","acabamento":"SEM ACABAMENTO","detalhes":"MODELO CHAO","l":600,"a":400,"q":1},
          {"acabamento":"ILHOS","detalhes":"MODELO BACKDROP","l":400,"a":300,"q":1}]}
]$j$;
  _uid uuid; _l jsonb; _i jsonb; _pos int; _lib uuid; _num int; _erros text := ''; _feitas text := '';
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);
  if not public.can_edit_liberacoes(_uid) then
    raise exception 'Este usuário não tem função Comercial/Gestão para criar liberações.';
  end if;

  for _l in select * from jsonb_array_elements(_libs) loop
    if exists (select 1 from public.liberacoes
                where cliente = _l->>'cliente' and data_liberacao = (_l->>'data')::date) then
      _erros := _erros || format(E'\n  nº %s: já existe liberação de %s nesta data.', _l->>'p', _l->>'cliente');
    end if;
  end loop;
  if _erros <> '' then raise exception 'Nada foi gravado:%', _erros; end if;

  for _l in select * from jsonb_array_elements(_libs) loop
    insert into public.liberacoes
      (modelo, motivo_sem_pedido, cliente, endereco, projetista, vendedor, classificacao_venda,
       data_liberacao, data_entrega, bissemana, observacoes)
    values
      (_l->>'modelo', _l->>'motivo', _l->>'cliente', coalesce(_l->>'endereco', ''),
       coalesce(_l->>'projetista', ''), coalesce(_l->>'vendedor', ''),
       coalesce(_l->>'classificacao', ''), (_l->>'data')::date, (_l->>'entrega')::date,
       coalesce(_l->>'bissemana', ''), coalesce(_l->>'obs', ''))
    returning id, numero into _lib, _num;
    _pos := 0;
    for _i in select * from jsonb_array_elements(_l->'itens') loop
      insert into public.liberacao_itens
        (liberacao_id, position, referencia, servico, insumos, acabamento, instalacao, detalhes,
         largura_cm, altura_cm, quantidade, local_instalacao)
      values
        (_lib, _pos, coalesce(_i->>'ref', ''), coalesce(_i->>'servico', ''),
         coalesce(_i->>'insumos', ''), coalesce(_i->>'acabamento', ''),
         coalesce(_i->>'instalacao', ''), coalesce(_i->>'detalhes', ''),
         (_i->>'l')::numeric, (_i->>'a')::numeric, (_i->>'q')::numeric,
         coalesce(_i->>'local', ''));
      _pos := _pos + 1;
    end loop;
    _feitas := _feitas || format(E'\n  planilha %s → nº %s %s (%s)', _l->>'p', _num, _l->>'cliente', _l->>'motivo');
  end loop;
  raise notice 'Liberações criadas:%', _feitas;
end $$;

-- Para conferir depois de gravar (mostra as 8):
select numero, modelo, cliente, motivo_sem_pedido as motivo, data_liberacao, status
  from public.liberacoes
 where data_liberacao in ('2026-12-01', '2026-12-02')
 order by numero;
