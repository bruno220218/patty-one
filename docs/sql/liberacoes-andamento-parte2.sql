-- Serviços em andamento (aba "para copiar" de "12 - EXTERNA 2026") → liberações aprovadas no Patty One, parte 2 de 5.
-- Cada liberação leva os itens da planilha mensal de 2026 em que foi achada (data original) ou, sem liberação,
-- um item com o texto da aba. É aprovada como pelo botão Aprovar: cria o projeto (sem checklist) e liga.
-- Troque SEU_EMAIL_AQUI pelo e-mail de login (precisa Comercial/Gestão e PCP/Direção/Gestão).
-- Se alguma já foi lançada (linha "Origem:" igual nas observações), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"origem":"Novembro nº 97","andamento":"BACKDROP","modelo":"midia","motivo":"Urgência","cliente":"GV CLINICAS","endereco":"HOTEL METROPOLITANO - CEL FABRICIANO, Av. Julita Pires Bretas, 644 - Santa Helena","projetista":"VEIO PRONTO","vendedor":"MEIRE","classificacao":"PERMUTA","data":"2026-11-23","entrega":"2026-11-26","obs":"Evento na sexta-feira, 27/11 às 12h. Levar a estrutura na quinta-feira; buscar a estrutura na segunda-feira, 30/11, e entregar a lona na GV Clínica na Rua Belo Horizonte, Centro de Ipatinga.","itens":[{"servico":"BACKDROP","insumos":"LONA FRONT FOSCO","acabamento":"ILHOS","local":"INSTALAR NA NOSSA ESTRUTURA DE BACKDROP","l":300,"a":200,"q":1}]},
{"origem":"Maio nº 97","andamento":"PLOTAGEM CARRO - SEDE","modelo":"projeto","motivo":"Urgência","cliente":"IGUI","endereco":"FEIRAÇO","projetista":"ALEC","vendedor":"MEIRE","classificacao":"VENDA","data":"2026-05-25","entrega":"2026-05-26","itens":[{"servico":"ADESIVAÇÃO","insumos":"ADESIVO FOSCO","detalhes":"LATERAL","l":300,"a":210,"q":1},{"servico":"ESTRUTURA DE METALON E LONA","insumos":"LONA FRONT FOSCO","acabamento":"PINTURA","detalhes":"TESTEIRA 229 x 60 e 302 x 60","local":"Considerar que a estrutura voltará para a Patty.","q":1},{"insumos":"METALON 20 X 30"}]},
{"origem":"Fevereiro nº 45","andamento":"FACHADA - VAZAMENTO - FABRICIANO","modelo":"projeto","motivo":"Urgência","cliente":"LACYR","endereco":"CONDOMÍNIO ALDEIA DO LAGO - CEL FABRICIANO","projetista":"TONINHO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-02-10","itens":[{"servico":"REVESTIMENTO EM ACM","insumos":"ACM","local":"ACM para instalação direto na estrutura já existente para validação do cliente"}]},
{"origem":"Novembro nº 35","andamento":"LETREIRO - CARIRU","modelo":"projeto","motivo":"Urgência","cliente":"LANA E VALADARES","endereco":"Rua China, 147","projetista":"ALEC","vendedor":"VITOR","data":"2026-11-10","entrega":"2026-11-19","itens":[{"servico":"LETREIRO","acabamento":"PINTURA","detalhes":"Limpeza, pintura e corte de material das letras de PVC que faltam","local":"PAREDE","q":1}]},
{"origem":"Novembro nº 68","andamento":"PAINEL DE ESTRADA (LOCMAQUINAS 40) e REMONTAR","modelo":"midia","motivo":"Urgência","cliente":"LOCMAQUINAS","projetista":"VEIO PRONTO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-11-13","itens":[{"ref":"40","servico":"PAINEL DE ESTRADA","insumos":"ADESIVO IMPRESSO FOSCO","local":"BR 381 / CHEGADA DE BELO HORIZONTE/TIMÓTEO / JAGUARAÇU","l":1000,"a":400,"q":1},{"servico":"APLIQUE","detalhes":"Conferir tamanho"}]},
{"origem":"Outubro nº 11","andamento":"PAINEL DE ESTRADA - ESCORAR (MART MINAS 03)","modelo":"midia","motivo":"Retrabalho","cliente":"MART MINAS","projetista":"BRUNO","vendedor":"ELIZETE","classificacao":"RETRABALHO","data":"2026-10-02","itens":[{"ref":"3","servico":"PAINEL DE ESTRADA","insumos":"LONA FRONT BRILHO","local":"PAINEL 03 - IMPRESSÃO E INSTALAÇÃO EM LONA, QUE RASGOU COM A CHUVA.\nLAYOUT - 2KM.","l":1000,"a":400,"q":1}]},
{"origem":"Outubro nº 59","andamento":"CHEGADA GV - PAINEL DE ESTRADA - MONTAR; MART MINAS/FAISÃO - PAINEL DE ESTRADA - ROÇAR","modelo":"midia","motivo":"Retrabalho","cliente":"MART MINAS","projetista":"BRUNO","vendedor":"ELIZETE","classificacao":"RETRABALHO","data":"2026-10-14","obs":"Painel de estrutura caiu com a chuva do dia 16/09/2026.","itens":[{"ref":"117","servico":"PAINEL DE ESTRADA","insumos":"ADESIVO IMPRESSO BRILHO","local":"FAVOR CONFERIR A MEDIDA DE SAÍDA DO MATERIAL EM 29/10/2025.\nPAINEL 12 KM, CONFORME ANEXO.","l":1200,"a":388,"q":1}]},
{"origem":"Outubro nº 43","andamento":"PLACAS DE SINALIZAÇÃO - FABRICIANO","modelo":"projeto","motivo":"Urgência","cliente":"MEDAVIE","endereco":"RUA FELIPE ALBENY, 73 - CEL FABRICIANO","projetista":"BRUNO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-10-07","itens":[{"servico":"ACRÍLICO COM ADESIVO IMPRESSO NO TRANSPARENTE LAMINADO COM BRANCO","insumos":"ACRÍLICO 2 MM","acabamento":"LAMINAR COM BRANCO","local":"próximo ao interfone","l":15,"a":15,"q":1},{"insumos":"ADESIVO TRANSPARENTE","local":"você está sendo filmado - pilastra recepção","l":20,"a":30,"q":1},{"local":"whatsapp","l":30,"a":30,"q":1},{"local":"wi-fi cliente","l":30,"a":30,"q":1},{"local":"uso de máscara","l":20,"a":30,"q":2},{"local":"banheiros feminino","l":20,"a":15,"q":2},{"local":"banheiro masculino","l":20,"a":15,"q":2},{"local":"higienização mãos","l":19,"a":29.5,"q":17},{"local":"01 de cada modelo conforme anexo","l":30,"a":10,"q":31},{"local":"proibido filmar","l":30,"a":20,"q":4},{"local":"atenção","l":40,"a":40,"q":1},{"local":"copa","l":20,"a":20,"q":1},{"local":"resíduo comum","l":10,"a":10,"q":34},{"local":"afastado parede","l":25,"a":20,"q":1},{"local":"compressas","l":18,"a":5,"q":1},{"local":"roupa suja","l":20,"a":7,"q":2},{"local":"roupa suja","l":60,"a":40,"q":1},{"local":"wi-fi interno","l":30,"a":30,"q":1},{"servico":"ACRÍLICO","local":"apartamento de 01 a 07","l":30.5,"a":12.5,"q":7},{"local":"bolsa de acrílico","l":30.5,"a":12.5},{"servico":"PS ADESIVADO","local":"porta entrada - saída","l":30,"a":7,"q":1},{"insumos":"ADESIVO RECORTE","local":"porta de entrada","l":93,"a":9.8,"q":1},{"insumos":"ADESIVO FOSCO"}]},
{"origem":"Outubro nº 81","andamento":"PLOTAGEM CARRO - SEDE","modelo":"midia","motivo":"Urgência","cliente":"MM VIDRAÇARIA","responsavel":"MOISES","vendedor":"VITOR","data":"2026-10-16","itens":[{"servico":"ADESIVO COM APLICAÇÃO DE ADESIVO PARA PROTEÇÃO","insumos":"ADESIVO IMPRESSO FOSCO","instalacao":"ENTREGAR PARA VITOR","detalhes":"ACM + adesivo","l":100,"a":100,"q":2},{"servico":"ACM"}]},
{"origem":"Outubro nº 85","andamento":"ADESIVO - CIDADE NOBRE","modelo":"projeto","motivo":"Urgência","cliente":"MONTEVIDEU - MONTBROS","endereco":"RUA DOM PEDRO II, 25 - CIDADE NOBRE","projetista":"ALEC","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-10-19","entrega":"2026-10-28","obs":"Cliente vai acompanhar a instalação.","itens":[{"servico":"LETREIRO EM PVC EXPANDIDO","insumos":"PVC EXPANDIDO 20 MM","acabamento":"PINTURA","detalhes":"MONTEVIDEU - pintar na cor do ACM HP ALUMBRASIL 888\nRESIDENCIAL - pintar na cor champagne","local":"REVESTIMENTO DA FACHADA","l":262,"a":90,"q":1},{"servico":"LETREIRO EM PVC EXPANDIDO","insumos":"PVC EXPANDIDO 20 MM","acabamento":"PINTURA","detalhes":"NÚMERO 25 - pintar na cor champagne","local":"REVESTIMENTO","l":46,"a":30,"q":1},{"servico":"ACRÍLICO","insumos":"ACRÍLICO 2 MM","local":"PAREDE - ÍCONE BANHEIRO - 02 DE CADA","l":20,"a":15,"q":4},{"insumos":"ADESIVO TRANSPARENTE","acabamento":"LAMINAR COM BRANCO","local":"PAREDE - IDENTIFICAÇÃO ÁREA COMUM","l":30,"a":30,"q":1},{"detalhes":"Identificação elevador\n04 SOCIAL\n04 SERVIÇO","local":"ELEVADOR","l":30,"a":10,"q":8},{"detalhes":"Salão de festa","local":"PAREDE","l":20,"a":20,"q":1}]}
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
