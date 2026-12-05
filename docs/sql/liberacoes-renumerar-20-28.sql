do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _clientes text[] := array['SHOPPING DO VALE','GARAJÃO','CHICAUTO','DARCI','TIPO COPIAS',
                            'MOIST SKIN','AMPLIV','CLINICA PIXEL','CENIBRA'];
  _uid uuid; _n int; _feitas text := '';
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);

  -- Confere antes de mexer: 11 a 19 livres, 20 a 28 = as 9 da planilha, nada acima de 28.
  if exists (select 1 from public.liberacoes where numero between 11 and 19) then
    raise exception 'Nada foi mudado: já existe liberação com número entre 11 e 19.';
  end if;
  if exists (select 1 from public.liberacoes where numero > 28) then
    raise exception 'Nada foi mudado: existe liberação acima do nº 28 (criada depois). Me avise.';
  end if;
  select count(*) into _n from public.liberacoes
   where numero between 20 and 28 and cliente = any(_clientes) and status = 'aguardando';
  if _n <> 9 then
    raise exception 'Nada foi mudado: esperava as 9 liberações da planilha nos nº 20 a 28 e achei %.', _n;
  end if;

  -- 20→11, 21→12 ... 28→19 (na ordem, sem bater em número já usado).
  update public.liberacoes set numero = numero - 9 where numero between 20 and 28;
  update public.notifications n set liberacao_numero = l.numero
    from public.liberacoes l where n.liberacao_id = l.id and l.numero between 11 and 19;
  update public.notifications n set ref_numero = l.numero
    from public.liberacoes l
   where n.link = '/liberacoes/' || l.id and l.numero between 11 and 19 and n.ref_numero is not null;

  -- Contador: a próxima liberação será a nº 20.
  perform setval('public.liberacoes_numero_seq', 19);
  raise notice 'Pronto: as 9 liberações agora são os nº 11 a 19; a próxima será a nº 20.';
end $$;

select numero, cliente, data_liberacao from public.liberacoes order by numero;
