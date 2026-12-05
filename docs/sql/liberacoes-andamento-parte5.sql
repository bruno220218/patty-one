-- Serviços em andamento (aba "para copiar" de "12 - EXTERNA 2026") → liberações aprovadas no Patty One, parte 5 de 5.
-- Cada liberação leva os itens da planilha mensal de 2026 em que foi achada (data original) ou, sem liberação,
-- um item com o texto da aba. É aprovada como pelo botão Aprovar: cria o projeto (sem checklist) e liga.
-- Troque SEU_EMAIL_AQUI pelo e-mail de login (precisa Comercial/Gestão e PCP/Direção/Gestão).
-- Se alguma já foi lançada (linha "Origem:" igual nas observações), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"origem":"Externa (para copiar): PINTO COELHO - REVESTIMENTO - FABRICIANO","andamento":"REVESTIMENTO","modelo":"projeto","motivo":"Urgência","cliente":"PINTO COELHO","endereco":"FABRICIANO","data":"2026-12-05","itens":[{"servico":"REVESTIMENTO","local":"FABRICIANO"}]},
{"origem":"Externa (para copiar): PINTO COELHO - 1 PLACA - OUTDOOR - HORTO","andamento":"1 PLACA - OUTDOOR","modelo":"midia","motivo":"Urgência","cliente":"PINTO COELHO","endereco":"HORTO","data":"2026-12-05","itens":[{"servico":"1 PLACA - OUTDOOR","local":"HORTO"}]},
{"origem":"Externa (para copiar): SEMA - REFLETOR SHOPPING - PISCANDO","andamento":"REFLETOR SHOPPING - PISCANDO","modelo":"projeto","motivo":"Garantia","cliente":"SEMA","data":"2026-12-05","itens":[{"servico":"REFLETOR SHOPPING - PISCANDO"}]},
{"origem":"Externa (para copiar): SPECIALLE - FACHADA - VAZAMENTO","andamento":"FACHADA - VAZAMENTO","modelo":"projeto","motivo":"Garantia","cliente":"SPECIALLE","data":"2026-12-05","itens":[{"servico":"FACHADA - VAZAMENTO"}]},
{"origem":"Externa (para copiar): UNIMAG - FRONT - GIRAR - TIMÓTEO","andamento":"FRONT - GIRAR","modelo":"midia","motivo":"Urgência","cliente":"UNIMAG","endereco":"TIMÓTEO","data":"2026-12-05","itens":[{"servico":"FRONT - GIRAR","local":"TIMÓTEO"}]},
{"origem":"Externa (para copiar): VAREJÃO CENTRAL - MEDIDA - IGUAÇU","andamento":"MEDIDA","modelo":"projeto","motivo":"Urgência","cliente":"VAREJÃO CENTRAL","endereco":"IGUAÇU","data":"2026-12-05","itens":[{"servico":"MEDIDA","local":"IGUAÇU"}]},
{"origem":"Externa (para copiar): VAREJÃO CENTRAL - MEDIDA - VENEZA","andamento":"MEDIDA","modelo":"projeto","motivo":"Urgência","cliente":"VAREJÃO CENTRAL","endereco":"VENEZA","data":"2026-12-05","itens":[{"servico":"MEDIDA","local":"VENEZA"}]},
{"origem":"Externa (para copiar): PATTY - FRONT RETIRAR - ILHA GV","andamento":"FRONT RETIRAR","modelo":"midia","motivo":"Interno","cliente":"PATTY","endereco":"ILHA GV","data":"2026-12-05","itens":[{"servico":"FRONT RETIRAR","local":"ILHA GV"}]},
{"origem":"Externa (para copiar): SERRA MACHADOS - PATTY ACM - PAINEL DE ESTRADA","andamento":"PAINEL DE ESTRADA","modelo":"midia","motivo":"Urgência","cliente":"SERRA MACHADOS - PATTY ACM","data":"2026-12-05","itens":[{"servico":"PAINEL DE ESTRADA"}]},
{"origem":"Externa (para copiar): AP MAGALHÃES - PAINEL DE ESTRADA - HORTO","andamento":"PAINEL DE ESTRADA","modelo":"midia","motivo":"Urgência","cliente":"AP MAGALHÃES","endereco":"HORTO","data":"2026-12-05","itens":[{"servico":"PAINEL DE ESTRADA","local":"HORTO"}]}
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
