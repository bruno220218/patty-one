-- Importação dos pontos do SIGE (0060): o ponto que já existe é achado primeiro pelo id do SIGE
-- (pontos trazidos antes do PattyOne têm o mesmo id_sige com outro código) e só depois pelo
-- código. O código é atualizado para o da planilha, a menos que outro ponto já o use.
-- Pode rodar mais de uma vez.

create or replace function public.importar_pontos_sige(_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  _l jsonb;
  _tipo uuid;
  _nome_tipo text;
  _codigo text;
  _id_sige text;
  _id uuid;
  _inseridos integer := 0;
  _atualizados integer := 0;
  _tipos_criados integer := 0;
begin
  if auth.uid() is null or not public.has_any_role(auth.uid(), array['gestor']) then
    raise exception 'Só a gestão importa os pontos do SIGE.' using errcode = '42501';
  end if;
  if jsonb_typeof(_linhas) <> 'array' then raise exception 'Linhas inválidas.'; end if;

  for _l in select * from jsonb_array_elements(_linhas) loop
    _codigo := btrim(coalesce(_l->>'codigo', ''));
    _id_sige := nullif(btrim(coalesce(_l->>'id_sige', '')), '');
    if _codigo = '' or coalesce(btrim(_l->>'nome'), '') = ''
       or coalesce(btrim(_l->>'tipo'), '') = '' then
      raise exception 'Linha sem código, nome ou tipo: %', _l;
    end if;

    _nome_tipo := btrim(_l->>'tipo');
    _tipo := null;
    select id into _tipo from public.tipos_midia where lower(nome) = lower(_nome_tipo);
    if _tipo is null then
      insert into public.tipos_midia (nome) values (_nome_tipo) returning id into _tipo;
      _tipos_criados := _tipos_criados + 1;
    end if;

    _id := null;
    if _id_sige is not null then
      select id into _id from public.pontos_midia where id_sige = _id_sige;
    end if;
    if _id is null then
      select id into _id from public.pontos_midia where codigo = _codigo;
    end if;

    if _id is null then
      insert into public.pontos_midia
        (codigo, codigo_sige, id_sige, nome, tipo_id, endereco, referencia, bairro, cidade,
         largura, altura, proprietario, tamanho_impressao, estrutura)
      values
        (_codigo, nullif(btrim(_l->>'codigo_sige'), ''), _id_sige,
         btrim(_l->>'nome'), _tipo, nullif(btrim(_l->>'endereco'), ''),
         nullif(btrim(_l->>'referencia'), ''), nullif(btrim(_l->>'bairro'), ''),
         nullif(btrim(_l->>'cidade'), ''),
         nullif((_l->>'largura')::numeric, 0), nullif((_l->>'altura')::numeric, 0),
         nullif(btrim(_l->>'proprietario'), ''), nullif(btrim(_l->>'tamanho_impressao'), ''),
         nullif(btrim(_l->>'estrutura'), ''));
      _inseridos := _inseridos + 1;
    else
      update public.pontos_midia p set
        codigo = case when exists (select 1 from public.pontos_midia o
                                   where o.codigo = _codigo and o.id <> _id)
                      then p.codigo else _codigo end,
        codigo_sige = nullif(btrim(_l->>'codigo_sige'), ''),
        -- keeps the id the point already has when another point holds the sheet's one
        id_sige = case when _id_sige is null or exists (select 1 from public.pontos_midia o
                                   where o.id_sige = _id_sige and o.id <> _id)
                       then p.id_sige else _id_sige end,
        nome = btrim(_l->>'nome'),
        tipo_id = _tipo,
        endereco = nullif(btrim(_l->>'endereco'), ''),
        referencia = nullif(btrim(_l->>'referencia'), ''),
        bairro = nullif(btrim(_l->>'bairro'), ''),
        cidade = nullif(btrim(_l->>'cidade'), ''),
        largura = nullif((_l->>'largura')::numeric, 0),
        altura = nullif((_l->>'altura')::numeric, 0),
        proprietario = nullif(btrim(_l->>'proprietario'), ''),
        tamanho_impressao = nullif(btrim(_l->>'tamanho_impressao'), ''),
        estrutura = nullif(btrim(_l->>'estrutura'), ''),
        updated_at = now()
      where p.id = _id;
      _atualizados := _atualizados + 1;
    end if;
  end loop;

  return jsonb_build_object('inseridos', _inseridos, 'atualizados', _atualizados,
                            'tipos_criados', _tipos_criados);
end;
$$;
revoke all on function public.importar_pontos_sige(jsonb) from public, anon;
grant execute on function public.importar_pontos_sige(jsonb) to authenticated;
