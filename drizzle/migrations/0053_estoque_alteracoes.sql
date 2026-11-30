-- Estoque: registro de alterações e aviso de preço desatualizado.
--   * estoque.alteracoes: tudo o que muda num produto fica gravado sozinho (gatilhos), com o valor
--     antigo, o novo, quem mudou e quando: criação, exclusão, nome, unidade, mínimo, fornecedor,
--     observação, ativo/inativo, preço de referência e valor pago numa Entrada (só quando muda
--     em relação ao último valor conhecido). Ninguém escreve nem apaga nessa tabela pelo app.
--   * Mesma regra de sigilo: as linhas de preço só aparecem para quem vê custo
--     (estoque.pode_ver_custo); o resto da equipe vê as outras alterações.
--   * v_produtos ganha preco_atualizado_em: a data mais recente entre a última Entrada com valor
--     e o preço de referência. O app avisa quando passa de 1 mês (ou o produto não tem preço).
--   * Histórico anterior: os preços de referência e as mudanças de valor pago que já existem
--     entram no registro (uma vez só), marcados como "registro anterior".
--   * Setores 09 Limpeza e Copa e 10 Escritório (já criados pela carga do SIGE; aqui só para o
--     repositório ficar igual ao banco).
-- Rode depois da 0052. Pode rodar mais de uma vez.

insert into estoque.setores (prefixo, nome) values ('09', 'Limpeza e Copa'), ('10', 'Escritório')
on conflict (prefixo) do nothing;

-- ---------- 1) Tabela ----------
create table if not exists estoque.alteracoes (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid references estoque.produtos (id) on delete set null,
  produto_codigo text not null,
  produto_nome text not null,
  campo text not null check (campo in ('criado', 'excluido', 'nome', 'unidade', 'estoque_minimo',
    'fornecedor', 'observacao', 'ativo', 'preco_referencia', 'valor_pago')),
  valor_anterior text,
  valor_novo text,
  detalhe text,
  alterado_por uuid default auth.uid() references auth.users (id) on delete set null,
  alterado_por_nome text,
  created_at timestamptz not null default now()
);
create index if not exists alteracoes_produto_idx on estoque.alteracoes (produto_id, created_at desc);
create index if not exists alteracoes_data_idx on estoque.alteracoes (created_at desc);

alter table estoque.alteracoes enable row level security;
revoke all on estoque.alteracoes from public, anon, authenticated;
grant all on estoque.alteracoes to service_role;

-- ---------- 2) Gatilhos ----------
create or replace function estoque.quem_alterou()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select display_name from public.profiles where id = auth.uid()),
    case when auth.uid() is null then 'Sistema' end)
$$;

create or replace function estoque.nome_fornecedor(_id uuid, _nome text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nome from public.cadastros where id = _id), nullif(btrim(_nome), ''))
$$;

create or replace function estoque.registrar_alteracao_produto()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_quem text := estoque.quem_alterou();
  v_fa text; v_fn text;
begin
  if tg_op = 'INSERT' then
    insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_novo, alterado_por_nome)
    values (new.id, new.codigo, new.nome, 'criado', new.nome, v_quem);
    if new.preco_referencia is not null then
      insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_novo, alterado_por_nome)
      values (new.id, new.codigo, new.nome, 'preco_referencia', new.preco_referencia::text, v_quem);
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_anterior, alterado_por_nome)
    values (null, old.codigo, old.nome, 'excluido', old.nome, v_quem);
    return old;
  end if;

  insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_anterior, valor_novo, alterado_por_nome)
  select new.id, new.codigo, new.nome, c.campo, c.antes, c.depois, v_quem
  from (values
    ('nome', old.nome, new.nome),
    ('unidade', old.unidade, new.unidade),
    ('estoque_minimo', old.estoque_minimo::text, new.estoque_minimo::text),
    ('observacao', old.observacao, new.observacao),
    ('ativo', case when old.ativo then 'ativo' else 'inativo' end,
              case when new.ativo then 'ativo' else 'inativo' end),
    ('preco_referencia', old.preco_referencia::text, new.preco_referencia::text)
  ) as c (campo, antes, depois)
  where c.antes is distinct from c.depois;

  if old.fornecedor_id is distinct from new.fornecedor_id
     or old.fornecedor_nome is distinct from new.fornecedor_nome then
    v_fa := estoque.nome_fornecedor(old.fornecedor_id, old.fornecedor_nome);
    v_fn := estoque.nome_fornecedor(new.fornecedor_id, new.fornecedor_nome);
    if v_fa is distinct from v_fn then
      insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_anterior, valor_novo, alterado_por_nome)
      values (new.id, new.codigo, new.nome, 'fornecedor', v_fa, v_fn, v_quem);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists produtos_alteracoes on estoque.produtos;
create trigger produtos_alteracoes after insert or update or delete on estoque.produtos
  for each row execute function estoque.registrar_alteracao_produto();

-- Entrada com valor: registra quando o valor pago muda em relação ao último conhecido
-- (última Entrada com valor ou, sem nenhuma, o preço de referência).
create or replace function estoque.registrar_alteracao_valor_pago()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prod estoque.produtos;
  v_antes numeric;
begin
  if new.tipo <> 'Entrada' or new.valor_unitario is null then return new; end if;
  select * into v_prod from estoque.produtos where id = new.produto_id;
  select m.valor_unitario into v_antes from estoque.movimentos m
  where m.produto_id = new.produto_id and m.tipo = 'Entrada' and m.valor_unitario is not null
    and m.id <> new.id
  order by m.data desc, m.created_at desc limit 1;
  v_antes := coalesce(v_antes, v_prod.preco_referencia);
  if v_antes is distinct from new.valor_unitario then
    insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_anterior,
      valor_novo, detalhe, alterado_por_nome)
    values (v_prod.id, v_prod.codigo, v_prod.nome, 'valor_pago', v_antes::text, new.valor_unitario::text,
      concat_ws(' · ', 'Entrada de ' || trim(to_char(new.quantidade, 'FM999999990.###')) || ' ' || v_prod.unidade,
        estoque.nome_fornecedor(new.fornecedor_id, new.fornecedor_nome),
        case when new.nota_numero is not null then 'NF ' || new.nota_numero end),
      coalesce(new.registrado_por_nome, estoque.quem_alterou()));
  end if;
  return new;
end $$;

drop trigger if exists movimentos_valor_pago on estoque.movimentos;
create trigger movimentos_valor_pago after insert on estoque.movimentos
  for each row execute function estoque.registrar_alteracao_valor_pago();

revoke execute on function estoque.quem_alterou() from public, anon;
revoke execute on function estoque.nome_fornecedor(uuid, text) from public, anon;
revoke execute on function estoque.registrar_alteracao_produto() from public, anon, authenticated;
revoke execute on function estoque.registrar_alteracao_valor_pago() from public, anon, authenticated;

-- ---------- 3) Histórico anterior (só na primeira vez, com a tabela vazia) ----------
do $$
begin
  if not exists (select 1 from estoque.alteracoes) then
    insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_novo,
      alterado_por, alterado_por_nome, created_at)
    select p.id, p.codigo, p.nome, 'preco_referencia', p.preco_referencia::text, null, 'Registro anterior',
      coalesce(p.preco_referencia_data::timestamptz + interval '12 hours', p.created_at)
    from estoque.produtos p where p.preco_referencia is not null;

    insert into estoque.alteracoes (produto_id, produto_codigo, produto_nome, campo, valor_anterior,
      valor_novo, detalhe, alterado_por, alterado_por_nome, created_at)
    select x.produto_id, p.codigo, p.nome, 'valor_pago', x.antes::text, x.valor_unitario::text,
      'Entrada de ' || trim(to_char(x.quantidade, 'FM999999990.###')) || ' ' || p.unidade,
      null, 'Registro anterior', x.created_at
    from (
      select m.*, coalesce(lag(m.valor_unitario) over w, pr.preco_referencia) as antes
      from estoque.movimentos m join estoque.produtos pr on pr.id = m.produto_id
      where m.tipo = 'Entrada' and m.valor_unitario is not null
      window w as (partition by m.produto_id order by m.data, m.created_at)
    ) x join estoque.produtos p on p.id = x.produto_id
    where x.antes is distinct from x.valor_unitario;
  end if;
end $$;

-- ---------- 4) Leitura ----------
create or replace view estoque.v_alteracoes as
select a.id, a.produto_id, coalesce(p.codigo, a.produto_codigo) as produto_codigo,
  coalesce(p.nome, a.produto_nome) as produto_nome, a.campo, a.valor_anterior, a.valor_novo,
  a.detalhe, a.alterado_por_nome, a.created_at
from estoque.alteracoes a
left join estoque.produtos p on p.id = a.produto_id
where public.is_team_member(auth.uid())
  and (a.campo not in ('preco_referencia', 'valor_pago') or estoque.pode_ver_custo(auth.uid()));

revoke all on estoque.v_alteracoes from public, anon;
grant select on estoque.v_alteracoes to authenticated, service_role;

-- v_produtos: mesma da 0049 com uma coluna nova no fim (preco_atualizado_em).
create or replace view estoque.v_produtos as
select p.id, p.codigo, p.setor, s.nome as setor_nome, p.nome, p.unidade, p.estoque_minimo,
  p.observacao, p.ativo, p.created_at, p.updated_at,
  p.fornecedor_id, coalesce(f.nome, p.fornecedor_nome, ue.fornecedor) as fornecedor,
  coalesce(sal.saldo, 0)::numeric(14,3) as quantidade,
  case when estoque.pode_ver_custo(auth.uid()) then coalesce(ue.valor_unitario, p.preco_referencia) end as custo,
  ue.data as ultima_entrada, ue.lote as ultimo_lote,
  (p.estoque_minimo is not null and coalesce(sal.saldo, 0) < p.estoque_minimo) as abaixo_minimo,
  coalesce(sal.movimentos, 0)::integer as movimentos,
  case when estoque.pode_ver_custo(auth.uid()) then p.preco_referencia end as preco_referencia,
  p.preco_referencia_data,
  case when ue.valor_unitario is not null then 'entrada'
       when p.preco_referencia is not null then 'referencia' end as custo_origem,
  greatest(sal.ultima_com_valor,
    case when p.preco_referencia is not null then p.preco_referencia_data end) as preco_atualizado_em
from estoque.produtos p
join estoque.setores s on s.prefixo = p.setor
left join public.cadastros f on f.id = p.fornecedor_id
left join lateral (
  select sum(estoque.sinal(m.tipo, m.quantidade)) as saldo, count(*) as movimentos,
    max(m.data) filter (where m.tipo = 'Entrada' and m.valor_unitario is not null) as ultima_com_valor
  from estoque.movimentos m where m.produto_id = p.id
) sal on true
left join lateral (
  select m.valor_unitario, m.data, m.lote, coalesce(mf.nome, m.fornecedor_nome) as fornecedor
  from estoque.movimentos m left join public.cadastros mf on mf.id = m.fornecedor_id
  where m.produto_id = p.id and m.tipo = 'Entrada'
  order by m.data desc, m.created_at desc limit 1
) ue on true
where public.is_team_member(auth.uid());
