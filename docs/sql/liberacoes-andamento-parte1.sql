-- Serviços em andamento (aba "para copiar" de "12 - EXTERNA 2026") → liberações aprovadas no Patty One, parte 1 de 5.
-- Cada liberação leva os itens da planilha mensal de 2026 em que foi achada (data original) ou, sem liberação,
-- um item com o texto da aba. É aprovada como pelo botão Aprovar: cria o projeto (sem checklist) e liga.
-- Troque SEU_EMAIL_AQUI pelo e-mail de login (precisa Comercial/Gestão e PCP/Direção/Gestão).
-- Se alguma já foi lançada (linha "Origem:" igual nas observações), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"origem":"Outubro nº 10","andamento":"ACTCON","modelo":"projeto","motivo":"Urgência","cliente":"ACTCON","projetista":"ALEC","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-10-02","entrega":"2026-10-02","obs":"Não colar as placas; colocar as informações preferencialmente no acrílico. Isso será um teste para aprovação das demais.","itens":[{"servico":"PLACA INDICATIVA","insumos":"ACRÍLICO 2 MM","acabamento":"PINTURA","l":32.1,"a":17.1,"q":2}]},
{"origem":"Novembro nº 132","andamento":"DISPLAY","modelo":"projeto","motivo":"Urgência","cliente":"ALVA CLINIC","projetista":"BRUNO","vendedor":"ELIZETE","classificacao":"PADRÃO","data":"2026-11-27","entrega":"2026-12-04","itens":[{"servico":"DISPLAY EM ACRILICO","insumos":"ADESIVO TRANSPARENTE","acabamento":"LAMINAR COM BRANCO","instalacao":"ENTREGAR MATERIAL NO CLIENTE","local":"Display em acrílico 3mm transparente retroadesivado 20 x 20 cm c/ base de 10 cm.","l":20,"a":20,"q":1}]},
{"origem":"Julho nº 31","andamento":"FACHADA - PINTURA DE PU","modelo":"projeto","motivo":"Urgência","cliente":"AVIÁRIO MACAPÁ","endereco":"Av. Macapá, 30 A - Veneza, Ipatinga - MG","projetista":"ALEC","vendedor":"DOUGLAS","classificacao":"VENDA","data":"2026-07-22","entrega":"2026-08-20","itens":[{"servico":"PLACA DE FACHADA","insumos":"ACM BRILHO","detalhes":"AZUL\n700 X 91 X 91","local":"PLACA DE FACHADA\nIRÁ NA PARTE DE BAIXO DO FORRO 04 PONTOS DE LUZ.","l":700,"a":91,"q":1},{"servico":"PLACA DE FACHADA","insumos":"LETREIRO EM PVC EXPANDIDO","detalhes":"LOGO (ACABAMENTO NA PINTURA) RETROILUMINADO.\n414 X 61 X 6 CM","local":"PLACA DE FACHADA","l":414,"a":61,"q":1},{"servico":"PLACA DE FACHADA","insumos":"LETREIRO EM PVC EXPANDIDO","detalhes":"TELEFONE RETROILUMINADO.\n83 X 23 X 3 CM","local":"PLACA DE FACHADA","l":83,"a":23,"q":1},{"servico":"PLACA DE FACHADA","insumos":"LETREIRO EM PVC EXPANDIDO","detalhes":"FRASE EM PVC 10MM, NÃO TERÁ ILUMINAÇÃO.","local":"PLACA DE FACHADA","l":280,"a":9,"q":1},{"servico":"LETREIRO EM PVC EXPANDIDO","insumos":"PVC EXPANDIDO 03 MM","detalhes":"LETREIRO INTERNO","local":"PAREDE RIPADA\nAVIÁRIO - 28,5 X 242\nMACAPÁ - 36,5 X 242","q":2}]},
{"origem":"Setembro nº 22","andamento":"FACHADA","modelo":"projeto","motivo":"Urgência","cliente":"CFIPA","endereco":"RUA GRACILIANO RAMOS, 351 - CIDADE NOBRE","projetista":"ALEC","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-09-03","itens":[{"servico":"LETREIRO","detalhes":"Letreiro caixa backlight, frente em ACM vazado com sobreposição em ACM preto, laterais em ACM e fundo em ACM.\nHYBRID E GYM EM PVC DE 20 MM","local":"PAREDE DE TIJOLINHO\nMODELO GYM","l":500,"a":113,"q":1},{"local":"PAREDE DA ESQUERDA\nMODELO HYBRID","l":400,"a":91,"q":1}]},
{"origem":"Outubro nº 30","andamento":"LETREIRO - FAZER MUNCK","modelo":"projeto","motivo":"Urgência","cliente":"CN CAPITALS","responsavel":"CÁTIA","projetista":"BRUNO","vendedor":"ELIZETE","data":"2026-10-05","entrega":"2026-10-13","obs":"Sugiro fazermos a montagem e enviar para a cliente aprovar. Ela mudou a logo recentemente.","itens":[{"servico":"LETREIRO","insumos":"FILAMENTO 3D","local":"Letreiro externo principal\nLetreiro caixa com iluminação backlight (frontal)\nTamanhos:\nCN - 92,5 x 42\nCAPITALS - 302 x 47 cm\nEQI - 82 x 50,5 cm","q":1}]},
{"origem":"Novembro nº 61","andamento":"PAINEL DE ESTRADA","modelo":"midia","motivo":"Urgência","cliente":"COLCHOES POLAR","projetista":"VEIO PRONTO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-11-12","itens":[{"ref":"1097","servico":"OUTDOOR LONADO","insumos":"LONA FRONT BRILHO","acabamento":"ILHOS","local":"AV MONTEIRO LOBATO - COELHO DINIZ","l":900,"a":300,"q":1},{"ref":"26","servico":"PAINEL DE ESTRADA","detalhes":"MODELO IMPERIAL","local":"CHEGADA DE CARATINGA - ETE","l":1000,"a":400,"q":1},{"ref":"59","detalhes":"MODELO LUAL","local":"CHEGADA DE BH","l":1000,"a":400,"q":1},{"ref":"89","detalhes":"MODELO MARFIM","local":"CHEGADA DE GV","l":1000,"a":400,"q":1}]},
{"origem":"Setembro nº 106","andamento":"FACHADA - CENTRO","modelo":"projeto","motivo":"Urgência","cliente":"DALU","responsavel":"MEIRE","endereco":"CENTRO","projetista":"TONINHO","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-09-28","obs":"Entrega: urgente.","itens":[{"servico":"PLACA INDICATIVA","insumos":"ACM CHAMPAGNE","acabamento":"DUPLA FACE","detalhes":"Placa bandeira Dalu - dupla face\n75x45cm - ACM champagne padrão Dalu\nLogo em acrílico branco leitoso 3mm","local":"Imagem no anexo do e-mail","l":75,"a":45,"q":1},{"insumos":"ACRÍLICO 3 MM - LEITOSO"}]},
{"origem":"Setembro nº 76","andamento":"FACHADA - LIMOEIRO","modelo":"projeto","motivo":"Urgência","cliente":"DROGARIA VENEZA LIMOEIRO","endereco":"Rua Morango, 27, Limoeiro, Ipatinga","projetista":"ALEC","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-09-21","itens":[{"servico":"ESTRUTURA DE METALON COM ACM","detalhes":"Placa de fachada em metalon revestido em ACM","l":905,"a":116,"q":1},{"servico":"LETREIRO EM PVC EXPANDIDO","detalhes":"Letreiro principal em PVC 20mm\n206 x 80 cm","l":206,"a":80,"q":1},{"servico":"LETREIRO EM PVC EXPANDIDO","detalhes":"Faixas brancas em PVC 3mm com telefone em PVC 10mm","local":"01 de cada modelo","l":180,"a":35,"q":2},{"servico":"ILUMINAÇÃO DE PLACA","detalhes":"Refletores","q":5}]},
{"origem":"Outubro nº 62","andamento":"PAINEL DE ESTRADA (FAISÃO 109)","modelo":"midia","motivo":"Retrabalho","cliente":"FAISAO ENERGIA","projetista":"BRUNO","vendedor":"ELIZETE","classificacao":"RETRABALHO","data":"2026-10-14","obs":"Painel caiu com a chuva do dia 16/09 e faremos a reposição da lona.","itens":[{"ref":"109","servico":"PAINEL DE ESTRADA","insumos":"LONA FRONT FOSCO","local":"FAVOR CONFERIR A MEDIDA DE SAÍDA DO MATERIAL DE 28/05/2025.\nPAINEL 109 CHEGADA DE BH.","l":1200,"a":400,"q":1}]},
{"origem":"Julho nº 137","andamento":"FACHADA - BELO ORIENTE","modelo":"projeto","motivo":"Urgência","cliente":"GNV MECANICA","responsavel":"JOSIANY/FELIPE","endereco":"AVENIDA PEDRO BERTOLINI, 375 - PERPÉTUO SOCORRO - BELO ORIENTE","projetista":"ALEC","vendedor":"ELIZETE","classificacao":"VENDA","data":"2026-07-31","obs":"Medidas feitas pelo Vitor; as medidas reais para execução têm que ser vistas com o Toninho, que refez as medidas com o Vitor.","itens":[{"servico":"PLACA DE FACHADA","insumos":"ACM FOSCO","local":"Fachada em metalon revestido em ACM 3mm.\n*Parede meio - 938 x 660 cm - ACM 3mm bege AG09 (descontando os vidros)\n*Parede verde - 468,5 x 934 x 165 cm - ACM 3mm grafite metálico HP 888\n*Parede canto direito - 470 x 934 + 390+184 x 934 cm - ACM 3mm bege (descontando os vidros)\nPórtico em metalon revestido em ACM 3mm cinza chumbo HP 892 - 1675,5 x 934 x 50 cm\n*Reforma de letreiro (somente pintura) - 408 x 185 cm - ACM fornecedor local 3mm\n*Perfil de LED no pórtico - perfil de sobrepor 20x10mm.","q":1}]}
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
