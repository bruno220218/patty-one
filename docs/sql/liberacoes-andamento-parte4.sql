-- Serviços em andamento (aba "para copiar" de "12 - EXTERNA 2026") → liberações aprovadas no Patty One, parte 4 de 5.
-- Cada liberação leva os itens da planilha mensal de 2026 em que foi achada (data original) ou, sem liberação,
-- um item com o texto da aba. É aprovada como pelo botão Aprovar: cria o projeto (sem checklist) e liga.
-- Troque SEU_EMAIL_AQUI pelo e-mail de login (precisa Comercial/Gestão e PCP/Direção/Gestão).
-- Se alguma já foi lançada (linha "Origem:" igual nas observações), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"origem":"Outubro nº 49","andamento":"LETREIRO - FABRICIANO","modelo":"projeto","motivo":"Urgência","cliente":"TENDA","endereco":"Fabriciano","projetista":"VEIO PRONTO","vendedor":"FLAVIANE","classificacao":"PADRÃO","data":"2026-10-08","itens":[{"servico":"LETREIRO","insumos":"PVC EXPANDIDO 10 MM","instalacao":"FITA DUPLA FACE","detalhes":"Menino","local":"Fazer proporcional à medida enviada.","q":1},{"detalhes":"Menina","q":1},{"servico":"PLACA INDICATIVA","insumos":"ESTRUTURA METÁLICA E ACM","instalacao":"PARAFUSO COM BUCHA","detalhes":"Estacionamento","local":"Placa bandeira de estrutura metálica e ACM branco com vermelho sobreposto e letras em acrílico","l":41,"a":171,"q":1},{"insumos":"ACRÍLICO 2 MM"}]},
{"origem":"Novembro nº 118","andamento":"LETREIRO - FAZER MUNCK","modelo":"projeto","motivo":"Urgência","cliente":"TITANIUM","endereco":"Av. Felipe dos Santos, 934 - Cidade Nobre","projetista":"ALEC","vendedor":"VITOR","classificacao":"PADRÃO","data":"2026-11-25","itens":[{"servico":"LETREIRO RETROILUMINADO","insumos":"LETREIRO EM PVC EXPANDIDO","detalhes":"LED QUENTE","local":"Letra caixa retroiluminada em PVC na cor preta e LED quente 461 x 276 x 8 cm","l":461,"a":276,"q":1}]},
{"origem":"Outubro nº 70","andamento":"FRONT - FERROVIÁRIOS","modelo":"midia","motivo":"Urgência","cliente":"WE CONSTRUTORA","projetista":"VEIO PRONTO","vendedor":"MEIRE","classificacao":"PADRÃO","data":"2026-10-15","obs":"Verificar a possibilidade de pintura do painel (sujo e enferrujado).","itens":[{"ref":"07","servico":"FRONT LIGHT","insumos":"LONA FRONT BRILHO","acabamento":"ILHOS","local":"ESTAÇÃO FERROVIÁRIA","l":700,"a":360,"q":1}]},
{"origem":"Novembro nº 21","andamento":"ADESIVO - FAIXA FALTANDO - HORTO","modelo":"projeto","motivo":"Urgência","cliente":"WR","endereco":"Rua Vinhático, 15, 11º Andar - Horto","projetista":"VEIO PRONTO","vendedor":"FLAVIANE","classificacao":"PADRÃO","data":"2026-11-06","itens":[{"servico":"ADESIVAÇÃO","insumos":"ADESIVO FOSCO","acabamento":"LAMINAR COM FOSCO","instalacao":"CONTATO PRÉVIO COM CLIENTE","detalhes":"Parede banheiro","local":"Sede da WR no endereço acima","l":183,"a":285,"q":1}]},
{"origem":"Agosto nº 24","andamento":"FRONT ILUMINAÇÃO","modelo":"midia","motivo":"Urgência","cliente":"ZELLE PROTEÇÃO VEICULAR","projetista":"VEIO PRONTO","vendedor":"ELIZETE","classificacao":"VENDA","data":"2026-08-06","bissemana":"34ª","itens":[{"ref":"1107/1108","servico":"OUTDOOR","insumos":"PAPEL OUTDOOR","local":"OUTDOOR DUPLO","l":1800,"a":288,"q":1}]},
{"origem":"Externa (para copiar): AURORA DESENVOLVIMENTO - MEDIDA - IGUAÇU","andamento":"MEDIDA","modelo":"projeto","motivo":"Urgência","cliente":"AURORA DESENVOLVIMENTO","endereco":"IGUAÇU","data":"2026-12-05","itens":[{"servico":"MEDIDA","local":"IGUAÇU"}]},
{"origem":"Externa (para copiar): CRUSH - MANUTENÇÃO ELÉTRICA","andamento":"MANUTENÇÃO ELÉTRICA","modelo":"projeto","motivo":"Garantia","cliente":"CRUSH","data":"2026-12-05","itens":[{"servico":"MANUTENÇÃO ELÉTRICA"}]},
{"origem":"Externa (para copiar): JJ RURALISTA - PAINEL DE ESTRADA","andamento":"PAINEL DE ESTRADA","modelo":"midia","motivo":"Urgência","cliente":"JJ RURALISTA","data":"2026-12-05","itens":[{"servico":"PAINEL DE ESTRADA"}]},
{"origem":"Externa (para copiar): MINEIRÃO - FACHADA - RECOLHER ESTRUTURA","andamento":"FACHADA - RECOLHER ESTRUTURA","modelo":"projeto","motivo":"Urgência","cliente":"MINEIRÃO","data":"2026-12-05","itens":[{"servico":"FACHADA - RECOLHER ESTRUTURA"}]},
{"origem":"Externa (para copiar): PINTO COELHO - MONTAR PLACA - HORTO","andamento":"MONTAR PLACA","modelo":"projeto","motivo":"Urgência","cliente":"PINTO COELHO","endereco":"HORTO","data":"2026-12-05","itens":[{"servico":"MONTAR PLACA","local":"HORTO"}]}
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
