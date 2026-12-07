-- Mídia OOH: padroniza os nomes dos tipos (0068).
-- Os tipos vindos da carga do PattyOne (14/11) tinham cada palavra em maiúscula ("Painel De
-- Estrada"); ficam como os demais: só a primeira letra maiúscula, mantendo siglas e nomes
-- próprios, e "Móvel" com acento. A importação do SIGE (tipoDoSige) gera os mesmos nomes.
-- Se já existir um tipo com o nome novo (sem diferenciar maiúsculas), os pontos passam para
-- ele e o antigo é apagado, como na 0067; senão o tipo só é renomeado.
do $$
declare
  _par text[];
  _fica uuid;
  _sai uuid;
begin
  foreach _par slice 1 in array array[
    array['Outdoor exclusivo', 'Outdoor Exclusivo'],
    array['Outdoor Usiminas interno', 'Outdoor Usiminas Interno'],
    array['Painel adesivado ou lonado', 'Painel Adesivado Ou Lonado'],
    array['Painel de estrada', 'Painel De Estrada'],
    array['Painel IQA', 'Painel Iqa'],
    array['Patty Móvel (convencional)', 'Patty Movel (Convencional)'],
    array['Patty Móvel (evento)', 'Patty Movel (Evento)'],
    array['Patty Móvel (exclusivo)', 'Patty Movel (Exclusivo)']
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
end $$;
