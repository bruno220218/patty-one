-- Self-checking test of migration 0067 (junta tipos de mídia duplicados). It recreates the
-- duplicates, runs the same merge again and always ends with an exception "RESULT: ..." so
-- every change is rolled back. Expected:
-- front=2/0 aero=1/0 renomeado=t
do $$
declare
  fl uuid; fl2 uuid; aero2 uuid; out text;
begin
  delete from tipos_midia where nome = 'Mídia aeroportuária';
  select id into fl from tipos_midia where nome = 'Front-light';
  insert into tipos_midia (nome) values ('Front Light') returning id into fl2;
  insert into tipos_midia (nome) values ('Midia Aeroportuaria') returning id into aero2;
  insert into pontos_midia (codigo, nome, tipo_id) values
    ('JT-1', 'Um', fl), ('JT-2', 'Dois', fl2), ('JT-3', 'Três', aero2);

  -- Same body as the migration.
  declare
    _par text[]; _fica uuid; _sai uuid;
  begin
    foreach _par slice 1 in array array[
      array['Front-light', 'Front Light'],
      array['Mídia aeroportuária', 'Midia Aeroportuaria']
    ] loop
      select id into _fica from public.tipos_midia where nome = _par[1];
      select id into _sai from public.tipos_midia where nome = _par[2];
      continue when _sai is null;
      if _fica is null then
        update public.tipos_midia set nome = _par[1] where id = _sai;
      else
        update public.pontos_midia set tipo_id = _fica where tipo_id = _sai;
        update public.tipos_midia f
          set descricao = coalesce(f.descricao, s.descricao), ativo = f.ativo or s.ativo
          from public.tipos_midia s where f.id = _fica and s.id = _sai;
        delete from public.tipos_midia where id = _sai;
      end if;
    end loop;
  end;

  out := 'front=' || (select count(*) from pontos_midia where codigo like 'JT-%' and tipo_id = fl)
    || '/' || (select count(*) from tipos_midia where nome = 'Front Light')
    || ' aero=' || (select count(*) from pontos_midia p join tipos_midia t on t.id = p.tipo_id
                    where p.codigo = 'JT-3' and t.nome = 'Mídia aeroportuária')
    || '/' || (select count(*) from tipos_midia where nome = 'Midia Aeroportuaria')
    || ' renomeado=' || (select (id = aero2)::text::char from tipos_midia where nome = 'Mídia aeroportuária');
  raise exception 'RESULT: %', out;
end $$;
