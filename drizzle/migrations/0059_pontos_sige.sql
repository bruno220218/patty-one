-- Pontos de mídia vindos do SIGE (planilha de produtos): proprietário da área, tamanho de
-- impressão e tipo de estrutura no ponto, e a importação feita pela gestão em
-- Mídia OOH › Importar pontos do SIGE (o navegador lê o .xlsx e manda as linhas).
-- A importação cria os tipos de mídia que faltam e grava/atualiza cada ponto pelo código;
-- não mexe em status, faces, iluminação, coordenadas, fotos nem ocupação.

alter table public.pontos_midia add column if not exists proprietario text;
alter table public.pontos_midia add column if not exists tamanho_impressao text;
alter table public.pontos_midia add column if not exists estrutura text;

grant update (proprietario, tamanho_impressao, estrutura) on public.pontos_midia to authenticated;

-- _linhas: [{codigo, codigo_sige, id_sige, tipo, nome, endereco, referencia, bairro, cidade,
--            largura, altura, proprietario, tamanho_impressao, estrutura}]
create or replace function public.importar_pontos_sige(_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  _l jsonb;
  _tipo uuid;
  _nome_tipo text;
  _inseridos integer := 0;
  _atualizados integer := 0;
  _tipos_criados integer := 0;
  _existia boolean;
begin
  if auth.uid() is null or not public.has_any_role(auth.uid(), array['gestor']) then
    raise exception 'Só a gestão importa os pontos do SIGE.' using errcode = '42501';
  end if;
  if jsonb_typeof(_linhas) <> 'array' then raise exception 'Linhas inválidas.'; end if;

  for _l in select * from jsonb_array_elements(_linhas) loop
    if coalesce(btrim(_l->>'codigo'), '') = '' or coalesce(btrim(_l->>'nome'), '') = ''
       or coalesce(btrim(_l->>'tipo'), '') = '' then
      raise exception 'Linha sem código, nome ou tipo: %', _l;
    end if;

    _nome_tipo := btrim(_l->>'tipo');
    select id into _tipo from public.tipos_midia where lower(nome) = lower(_nome_tipo);
    if _tipo is null then
      insert into public.tipos_midia (nome) values (_nome_tipo) returning id into _tipo;
      _tipos_criados := _tipos_criados + 1;
    end if;

    _existia := exists (select 1 from public.pontos_midia where codigo = btrim(_l->>'codigo'));
    insert into public.pontos_midia as p
      (codigo, codigo_sige, id_sige, nome, tipo_id, endereco, referencia, bairro, cidade,
       largura, altura, proprietario, tamanho_impressao, estrutura)
    values
      (btrim(_l->>'codigo'), nullif(btrim(_l->>'codigo_sige'), ''), nullif(btrim(_l->>'id_sige'), ''),
       btrim(_l->>'nome'), _tipo, nullif(btrim(_l->>'endereco'), ''),
       nullif(btrim(_l->>'referencia'), ''), nullif(btrim(_l->>'bairro'), ''),
       nullif(btrim(_l->>'cidade'), ''),
       nullif((_l->>'largura')::numeric, 0), nullif((_l->>'altura')::numeric, 0),
       nullif(btrim(_l->>'proprietario'), ''), nullif(btrim(_l->>'tamanho_impressao'), ''),
       nullif(btrim(_l->>'estrutura'), ''))
    on conflict (codigo) do update set
      codigo_sige = excluded.codigo_sige,
      id_sige = excluded.id_sige,
      nome = excluded.nome,
      tipo_id = excluded.tipo_id,
      endereco = excluded.endereco,
      referencia = excluded.referencia,
      bairro = excluded.bairro,
      cidade = excluded.cidade,
      largura = excluded.largura,
      altura = excluded.altura,
      proprietario = excluded.proprietario,
      tamanho_impressao = excluded.tamanho_impressao,
      estrutura = excluded.estrutura,
      updated_at = now();
    if _existia then _atualizados := _atualizados + 1; else _inseridos := _inseridos + 1; end if;
  end loop;

  return jsonb_build_object('inseridos', _inseridos, 'atualizados', _atualizados,
                            'tipos_criados', _tipos_criados);
end;
$$;
revoke all on function public.importar_pontos_sige(jsonb) from public, anon;
grant execute on function public.importar_pontos_sige(jsonb) to authenticated;
