-- Serviços em andamento (aba "para copiar" de "12 - EXTERNA 2026") → liberações aprovadas no Patty One, parte 3 de 5.
-- Cada liberação leva os itens da planilha mensal de 2026 em que foi achada (data original) ou, sem liberação,
-- um item com o texto da aba. É aprovada como pelo botão Aprovar: cria o projeto (sem checklist) e liga.
-- Troque SEU_EMAIL_AQUI pelo e-mail de login (precisa Comercial/Gestão e PCP/Direção/Gestão).
-- Se alguma já foi lançada (linha "Origem:" igual nas observações), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"origem":"Novembro nº 93","andamento":"ADESIVO - SEDE","modelo":"midia","motivo":"Interno","cliente":"MUNIZ","endereco":"MUNIZ - GALPÃO EM FRENTE À PATTY","projetista":"BRUNO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-11-18","itens":[{"servico":"ADESIVO RECORTE","insumos":"ADESIVO RECORTE","local":"veículo do cliente","l":43,"a":20,"q":1}]},
{"origem":"Novembro nº 41","andamento":"ADESIVOS","modelo":"projeto","motivo":"Interno","cliente":"MUNIZ","projetista":"BRUNO","vendedor":"MEIRE","classificacao":"BONIFICAÇÃO","data":"2026-11-10","obs":"Vou entregar os locais de instalação em mãos para quem for executar o serviço.","itens":[{"servico":"ADESIVAÇÃO","insumos":"ADESIVO FOSCO","acabamento":"LAMINAR COM FOSCO","local":"MANUAL DA MÁQUINA","l":35,"a":25,"q":1},{"local":"01 DE CADA MODELO - FUNDO AZUL","l":5.5,"a":2,"q":3},{"local":"01 DE CADA MODELO - FUNDO AMARELO","l":6,"a":1.5,"q":4},{"local":"LOGO DA ESTEIRA","l":183,"a":10,"q":2},{"local":"LOGOS DE EQUIPAMENTOS","l":60,"a":15,"q":3},{"local":"FRENTE E VERSO DA MÁQUINA","l":65,"a":16,"q":2}]},
{"origem":"Novembro nº 13","andamento":"PARQUE ESTADUAL - FRONT - ILUMINAÇÃO","modelo":"midia","motivo":"Urgência","cliente":"INSTITUTO EKOS","endereco":"PARQUE FLORESTAL DO RIO DOCE","projetista":"VEIO PRONTO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-11-04","itens":[{"servico":"IMPRESSÃO EM LONA","insumos":"LONA FRONT BRILHO","acabamento":"APLICAR VERNIZ","detalhes":"01 DE CADA MODELO","local":"INSTALAÇÃO NO PAINEL QUE ESTAMOS PRODUZINDO","l":800,"a":400,"q":2}]},
{"origem":"Novembro nº 101","andamento":"PLACA DE IDENTIFICAÇÃO - HORTO","modelo":"projeto","motivo":"Urgência","cliente":"CLINICA PIXEL","responsavel":"SUELEN","endereco":"RUA JEQUITIBÁ, 792 - HORTO","projetista":"VEIO PRONTO","vendedor":"ELIZETE","classificacao":"PADRÃO","data":"2026-11-23","entrega":"2026-11-27","obs":"Montagem enviada feita pela cliente; temos que adequar aos tamanhos e fontes das demais placas que foram feitas.","itens":[{"servico":"PLACA INDICATIVA","insumos":"ACRÍLICO COLORIDO","local":"* PLACA DE PORTA\nPlaca em acrílico 2mm azul com sobreposição em PS 3mm adesivado c/ adesivo escovado, logo em adesivo recortado e nomenclatura em relevo no acrílico leitoso.\nSALA TÉCNICA - PROIBIDA ENTRADA - conforme modelo.","l":35,"a":35,"q":1}]},
{"origem":"Junho nº 66","andamento":"FACHADA - CONFERÊNCIA DE LIMPEZA DA PLACA","modelo":"midia","motivo":"Urgência","cliente":"ROBERTO ESCAPAMENTOS","projetista":"BRUNO","vendedor":"DOUGLAS","classificacao":"VENDA","data":"2026-06-16","entrega":"2026-06-26","itens":[{"servico":"IMPRESSÃO EM LONA","insumos":"LONA FRONT BRILHO","detalhes":"Lona principal\nImpressão e instalação de lona com acabamento em verniz e ilhós.","local":"FACHADA","l":1209,"a":374,"q":1},{"servico":"INSTALAÇÃO DE LONA","insumos":"LONA FRONT BRILHO","detalhes":"Lona menor\nImpressão e instalação de lona com acabamento em verniz e ilhós.","local":"FACHADA","l":598,"a":162,"q":1},{"servico":"INSTALAÇÃO DE LONA","insumos":"LONA FRONT BRILHO","detalhes":"Lona lateral\nImpressão e instalação de lona com acabamento em verniz e ilhós.","local":"FACHADA","l":93,"a":582,"q":1}]},
{"origem":"Junho nº 87","andamento":"FRONT - VOLTAR LONA","modelo":"midia","motivo":"Urgência","cliente":"SICREDI DAS CULTURAS","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-06-24","bissemana":"28ª","itens":[{"servico":"OUTDOOR LONADO","insumos":"LONA FRONT BRILHO","local":"PLACAS DE CARATINGA","l":900,"a":300,"q":3}]},
{"origem":"Setembro nº 08","andamento":"ESTOFADOS CANAA","modelo":"midia","motivo":"Urgência","cliente":"ESTOFADOS CANAA","responsavel":"BRENNO","endereco":"AVENIDA JOSÉ BARCELOS, 277 - BETHÂNIA","projetista":"BRUNO","vendedor":"ELIZETE","classificacao":"BONIFICAÇÃO","data":"2026-09-01","obs":"Quando forem finalizar a iluminação, já fazem a instalação, pra não ter que voltar no local novamente.","itens":[{"ref":"PORTA","servico":"INSTALAÇÃO DE ADESIVO","insumos":"ADESIVO TRANSPARENTE","detalhes":"ADESIVO TRANSPARENTE LAMINADO COM BRANCO\nPartes: 63, 72, 72 e 68 cm","local":"Impressão e instalação de adesivo transparente laminado c/ branco na porta, com arte em anexo.\nMedida total - 275 x 15 cm","l":275,"a":15,"q":1}]},
{"origem":"Julho nº 39","andamento":"FRONT LONA SOLTANDO","modelo":"midia","motivo":"Urgência","cliente":"STEEL VALLEY","projetista":"VEIO PRONTO","vendedor":"FLAVIANE","classificacao":"VENDA","data":"2026-07-09","entrega":"2026-07-10","itens":[{"servico":"IMPRESSÃO EM PAPEL","insumos":"PAPEL OUTDOOR","instalacao":"CLIENTE VEM BUSCAR","detalhes":"ACABAMENTO C/ DUPLA FACE","local":"TÍTULO: 20 ANOS.","l":78.5,"a":98.5,"q":1},{"servico":"IMPRESSÃO EM PAPEL","insumos":"PAPEL OUTDOOR","instalacao":"CLIENTE VEM BUSCAR","detalhes":"ACABAMENTO C/ DUPLA FACE","local":"TÍTULO: 20 ANOS SOMENTE LOGO NA ARTE.","l":162,"a":227,"q":1}]},
{"origem":"Setembro nº 33","andamento":"LETREIRO - TIMÓTEO","modelo":"projeto","motivo":"Urgência","cliente":"STUDIO BOTTO","responsavel":"CAROLINA","endereco":"PRAÇA PRIMEIRO DE MAIO, 290 - CENTRO - TIMÓTEO (PRÉDIO ACESITA MALL)","projetista":"VEIO PRONTO","vendedor":"ELIZETE","classificacao":"VENDA","data":"2026-09-04","entrega":"2026-09-18","obs":"Antes de irmos tem que avisar a Carolina, porque não tem ninguém no local ainda (não inauguraram).","itens":[{"servico":"LETREIRO","insumos":"PVC EXPANDIDO 10 MM","acabamento":"BARRA ROSCADA","local":"Letreiros em PVC 10mm pintado, fixados com barra roscada:\n* Studio Botto - 190 x 22 cm","l":190,"a":22,"q":1},{"servico":"LETREIRO","insumos":"PVC EXPANDIDO 10 MM","acabamento":"BARRA ROSCADA","local":"Letreiros em PVC 10mm pintado, fixados com barra roscada:\n* Logo - 37 x 44,7 cm","l":37,"a":44.7,"q":1}]},
{"origem":"Julho nº 67","andamento":"FACHADA - FECHADURA E ACM TELHADO - TIMÓTEO","modelo":"projeto","motivo":"Urgência","cliente":"TEAR TELAS - BELGO CERCAS","endereco":"EMALTO, 540 - NÚCLEO INDUSTRIAL - TIMÓTEO","projetista":"ALEC","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-07-20","obs":"Cliente vai pintar a parte das telhas.","itens":[{"servico":"PLACA DE FACHADA","detalhes":"Fachada em metalon revestido em ACM\nPrédio/escritório - 721 x 636 cm\nAvanço de 40cm\nTesteira da fachada 1490 x 100 x 3 cm\nLetreiro principal - 745 x 225 cm\nPlaca em ACM com letreiro em PVC 20mm sobreposto\nLetreiro do prédio - 200 x 41 cm\nLetreiro em PVC 10mm\nTelefone - 424 x 59 cm\nLetreiro em PVC 20mm"}]}
]$j$;
  _uid uuid; _l jsonb; _i jsonb; _pos int; _lib uuid; _num int; _proj uuid; _obs text;
  _serv text; _erros text := ''; _feitas text := '';
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);
  if not public.can_edit_liberacoes(_uid) then
    raise exception 'Este usuário não tem função Comercial/Gestão para criar liberações.';
  end if;
  if not public.can_aprovar_liberacoes(_uid) then
    raise exception 'Este usuário não pode aprovar liberações (precisa PCP/Direção/Gestão).';
  end if;

  for _l in select * from jsonb_array_elements(_libs) loop
    if exists (select 1 from public.liberacoes, regexp_split_to_table(observacoes, E'\n') ln
                where ln = 'Origem: ' || (_l->>'origem')) then
      _erros := _erros || format(E'\n  já lançada: %s (%s)', _l->>'cliente', _l->>'origem');
    end if;
  end loop;
  if _erros <> '' then raise exception 'Nada foi gravado:%', _erros; end if;

  perform setval('public.liberacoes_numero_seq', coalesce((select max(numero) from public.liberacoes), 1));

  for _l in select * from jsonb_array_elements(_libs) loop
    _obs := 'Em andamento: ' || (_l->>'andamento') || E'\nOrigem: ' || (_l->>'origem')
            || coalesce(E'\n' || (_l->>'obs'), '');
    insert into public.liberacoes
      (modelo, motivo_sem_pedido, cliente, responsavel, endereco, projetista, vendedor,
       classificacao_venda, data_liberacao, data_entrega, bissemana, observacoes)
    values
      (_l->>'modelo', _l->>'motivo', _l->>'cliente', coalesce(_l->>'responsavel', ''),
       coalesce(_l->>'endereco', ''), coalesce(_l->>'projetista', ''), coalesce(_l->>'vendedor', ''),
       coalesce(_l->>'classificacao', ''), (_l->>'data')::date, (_l->>'entrega')::date,
       coalesce(_l->>'bissemana', ''), _obs)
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

    -- Aprovar como o botão "Aprovar": cria o projeto (sem checklist) e liga à liberação.
    select string_agg(distinct s, ', ') into _serv
      from (select nullif(trim(x->>'servico'), '') s from jsonb_array_elements(_l->'itens') x) t;
    _proj := public.create_project(
      case when _l->>'andamento' = _l->>'cliente' then _l->>'cliente'
           else (_l->>'cliente') || ' - ' || (_l->>'andamento') end,
      'Liberação nº ' || _num || coalesce(' · ' || _serv, ''),
      (_l->>'entrega')::date, null);
    update public.projects set service_type = coalesce(_serv, '') where id = _proj;
    update public.liberacoes set status = 'aprovada', project_id = _proj where id = _lib;

    _feitas := _feitas || format(E'\n  nº %s %s (%s)', _num, _l->>'cliente', _l->>'origem');
  end loop;
  raise notice 'Liberações criadas e aprovadas:%', _feitas;
end $$;

select l.numero, l.cliente, l.status, p.name as projeto
  from public.liberacoes l left join public.projects p on p.id = l.project_id
 where l.observacoes like 'Em andamento:%' order by l.numero;
