-- Mídia OOH: junta tipos duplicados (0067).
-- A carga do PattyOne (14/11) trouxe "Front Light" e "Midia Aeroportuaria"; a importação dos
-- pontos do SIGE (0060/0061) usa "Front-light" e "Mídia aeroportuária". Os pontos do nome
-- antigo passam para o tipo que fica e o tipo antigo é apagado. Se o tipo que fica não
-- existir, o antigo só é renomeado. Só pontos_midia.tipo_id aponta para tipos_midia.
do $$
declare
  _par text[];
  _fica uuid;
  _sai uuid;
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
end $$;
