-- Materiais do item do orçamento na liberação de projetos (pedido de 04/12/2026).
--   * orcamentos_para_liberacao() passa a trazer, em cada item, os materiais com quantidade
--     (camadas Painel, Estrutura, Letreiro, Pintura, Iluminação e Outros; sem mão de obra,
--     deslocamento nem valores). A tela escolhe o que importa para a produção (sem eletrodo,
--     parafuso, cola, corte router/laser…) e preenche a coluna Insumos da linha.
-- Depende de 0057. Pode rodar mais de uma vez.

create or replace function public.orcamentos_para_liberacao(_incluir uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'numero', o.numero, 'mes', o.mes, 'ano', o.ano, 'cliente', o.cliente,
    'endereco', o.endereco, 'situacao', o.situacao,
    'pedido_id', (select p.id from public.vendas p where p.proposta_id = o.venda_id
                  order by p.created_at desc limit 1),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'ordem', i.ordem, 'descricao', public.orcamento_pe_nome_item(i.descricao, o.informacoes),
        'largura_cm', i.largura_cm, 'altura_cm', i.altura_cm, 'quantidade', i.quantidade,
        'materiais', coalesce((select jsonb_agg(jsonb_build_object('secao', l.secao, 'descricao', l.descricao)
            order by array_position(array['Painel', 'Estrutura', 'Letreiro', 'Pintura', 'Iluminação', 'Outros'], l.secao),
                     l.ordem)
          from public.orcamentos_linhas l
          where l.item_id = i.id and l.quantidade > 0
            and l.secao in ('Painel', 'Estrutura', 'Letreiro', 'Pintura', 'Iluminação', 'Outros')), '[]'))
        order by i.ordem)
      from public.orcamentos_itens i where i.orcamento_id = o.id), '[]'))
    order by o.ano desc, o.mes desc, o.numero desc), '[]')
  from (
    select * from public.orcamentos o
    where auth.uid() is not null
      and (o.id = _incluir or (o.situacao = 'aprovado' and public.can_edit_liberacoes(auth.uid())))
    order by o.ano desc, o.mes desc, o.numero desc
    limit 300
  ) o
$$;
revoke execute on function public.orcamentos_para_liberacao(uuid) from public, anon;
grant execute on function public.orcamentos_para_liberacao(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
