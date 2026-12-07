-- Self-checking test of migration 0068 (padroniza os nomes dos tipos de mídia). It recreates
-- old names, runs the migration file's body again and always ends with an exception
-- "RESULT: ..." so every change is rolled back. Expected:
-- renomeado=t mesmoId=t juntou=2 antigos=0
do $$
declare
  estrada uuid; movel uuid; movel2 uuid; out text;
begin
  insert into tipos_midia (nome) values ('Painel De Estrada') returning id into estrada;
  -- An old name whose new name already exists (lower-case match): the points move to it.
  insert into tipos_midia (nome) values ('Patty Movel (Evento)') returning id into movel;
  insert into tipos_midia (nome) values ('patty móvel (evento)') returning id into movel2;
  insert into pontos_midia (codigo, nome, tipo_id) values
    ('PT-1', 'Um', estrada), ('PT-2', 'Dois', movel), ('PT-3', 'Três', movel2);

  declare
    _par text[]; _fica uuid; _sai uuid;
  begin
    foreach _par slice 1 in array array[
      array['Painel de estrada', 'Painel De Estrada'],
      array['Patty Móvel (evento)', 'Patty Movel (Evento)']
    ] loop
      select id into _sai from public.tipos_midia where nome = _par[2];
      continue when _sai is null;
      select id into _fica from public.tipos_midia
        where lower(nome) = lower(_par[1]) and id <> _sai limit 1;
      if _fica is null then
        update public.tipos_midia set nome = _par[1] where id = _sai;
      else
        update public.pontos_midia set tipo_id = _fica where tipo_id = _sai;
        update public.tipos_midia f
          set nome = _par[1], descricao = coalesce(f.descricao, s.descricao), ativo = f.ativo or s.ativo
          from public.tipos_midia s where f.id = _fica and s.id = _sai;
        delete from public.tipos_midia where id = _sai;
      end if;
    end loop;
  end;

  out := 'renomeado=' || (select (nome = 'Painel de estrada')::text::char from tipos_midia where id = estrada)
    || ' mesmoId=' || (select (tipo_id = estrada)::text::char from pontos_midia where codigo = 'PT-1')
    || ' juntou=' || (select count(*) from pontos_midia p join tipos_midia t on t.id = p.tipo_id
                      where p.codigo in ('PT-2', 'PT-3') and t.nome = 'Patty Móvel (evento)')
    || ' antigos=' || (select count(*) from tipos_midia where nome in ('Painel De Estrada', 'Patty Movel (Evento)', 'patty móvel (evento)'));
  raise exception 'RESULT: %', out;
end $$;
