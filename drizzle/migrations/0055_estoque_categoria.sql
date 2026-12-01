-- Estoque: categoria do produto, as três divisões da aba Produtos.
--   * produtos.categoria: 'materia_prima' (Matéria-prima), 'insumo' (Insumos) ou
--     'ferramenta_epi' (Ferramentas/EPI). Independe do setor (o setor continua no código).
--   * Na primeira vez, cada produto recebe uma categoria pelo setor e pelo nome:
--     05 Matéria-prima, 01 Impressão e 02 Serralheria → Matéria-prima, menos tinta, verniz,
--     parafuso, porca, arruela, parabolt, presilha, eletrodo e disco → Insumos;
--     07 Ferramentas e 08 EPI → Ferramentas/EPI; o resto (06, 09, 10…) → Insumos, menos mouse.
--     Depois disso a migration não mexe mais: quem corrige é a tela.
--   * Produto novo sem categoria: Matéria-prima nos setores 01, 02 e 05, Ferramentas/EPI no 07
--     e no 08, Insumos nos outros.
--   * salvar_produto aceita 'categoria' (chave ausente = não mexe); o registro de alterações
--     (0053) anota a troca de categoria.
-- Rode depois da 0054. Pode rodar mais de uma vez.

-- ---------- 1) Coluna e distribuição inicial ----------
alter table estoque.produtos add column if not exists categoria text
  check (categoria in ('materia_prima', 'insumo', 'ferramenta_epi'));

create or replace function estoque.categoria_padrao(_setor text, _nome text)
returns text language sql immutable set search_path = public as $$
  select case
    when _setor in ('07', '08') then 'ferramenta_epi'
    when _setor in ('01', '02', '05') then
      case when _setor <> '05' and upper(coalesce(_nome, '')) ~
        '^(TINTA|VERNIZ|PARAF|PORCA|ARRUELA|PARABOLT|PRESILHA|ELETRODO|DISCO)'
        then 'insumo' else 'materia_prima' end
    when upper(coalesce(_nome, '')) ~ '^MOUSE' then 'ferramenta_epi'
    else 'insumo' end
$$;

update estoque.produtos set categoria = estoque.categoria_padrao(setor, nome) where categoria is null;
alter table estoque.produtos alter column categoria set not null;

create or replace function estoque.categoria_ao_criar()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.categoria is null then new.categoria := estoque.categoria_padrao(new.setor, new.nome); end if;
  return new;
end $$;
drop trigger if exists produtos_categoria on estoque.produtos;
create trigger produtos_categoria before insert on estoque.produtos
  for each row execute function estoque.categoria_ao_criar();

-- ---------- 2) Registro de alterações ----------
alter table estoque.alteracoes drop constraint if exists alteracoes_campo_check;
alter table estoque.alteracoes add constraint alteracoes_campo_check
  check (campo in ('criado', 'excluido', 'nome', 'unidade', 'estoque_minimo', 'fornecedor',
    'observacao', 'ativo', 'preco_referencia', 'valor_pago', 'largura', 'comprimento', 'caracteristica',
    'categoria'));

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
    ('preco_referencia', old.preco_referencia::text, new.preco_referencia::text),
    ('largura', old.largura::text, new.largura::text),
    ('comprimento', old.comprimento::text, new.comprimento::text),
    ('caracteristica', old.caracteristica, new.caracteristica),
    ('categoria', old.categoria, new.categoria)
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
revoke execute on function estoque.registrar_alteracao_produto() from public, anon, authenticated;

-- ---------- 3) Salvar produto: igual à da 0054, mais a categoria ----------
create or replace function estoque.salvar_produto(_id uuid, _dados jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := _id;
  v_setor text := nullif(btrim(_dados->>'setor'), '');
  v_nome text := regexp_replace(btrim(coalesce(_dados->>'nome', '')), '\s+', ' ', 'g');
  v_atual estoque.produtos;
  v_seq integer;
  v_tem_preco boolean := _dados ? 'preco_referencia';
  v_preco numeric := nullif(_dados->>'preco_referencia', '')::numeric;
  v_largura numeric := nullif(_dados->>'largura', '')::numeric;
  v_comprimento numeric := nullif(_dados->>'comprimento', '')::numeric;
  v_carac text := nullif(regexp_replace(btrim(coalesce(_dados->>'caracteristica', '')), '\s+', ' ', 'g'), '');
  v_categoria text := nullif(btrim(coalesce(_dados->>'categoria', '')), '');
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform estoque.exigir_movimentar();
  if v_nome = '' then raise exception 'Escreva o nome do produto.' using errcode = '22023'; end if;
  if v_largura is not null and v_largura <= 0 or v_comprimento is not null and v_comprimento <= 0 then
    raise exception 'Largura e comprimento precisam ser maiores que zero.' using errcode = '22023';
  end if;
  if v_categoria is not null and v_categoria not in ('materia_prima', 'insumo', 'ferramenta_epi') then
    raise exception 'Categoria inválida: use Matéria-prima, Insumos ou Ferramentas/EPI.' using errcode = '22023';
  end if;
  if v_id is null then
    if v_setor is null or not exists (select 1 from estoque.setores where prefixo = v_setor) then
      raise exception 'Escolha o setor do produto.' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtext('estoque.codigo.' || v_setor));
    select coalesce(max(nullif(split_part(codigo, '.', 2), '')::integer), 0) + 1 into v_seq
    from estoque.produtos where setor = v_setor and codigo ~ ('^' || v_setor || '\.[0-9]+$');
    insert into estoque.produtos (codigo, setor, nome, unidade, estoque_minimo, fornecedor_id,
      fornecedor_nome, observacao, ativo, preco_referencia, preco_referencia_data,
      largura, comprimento, caracteristica, categoria)
    values (v_setor || '.' || lpad(v_seq::text, 4, '0'), v_setor, v_nome,
      coalesce(nullif(_dados->>'unidade', ''), 'un'),
      nullif(_dados->>'estoque_minimo', '')::numeric,
      nullif(_dados->>'fornecedor_id', '')::uuid, nullif(btrim(_dados->>'fornecedor_nome'), ''),
      nullif(btrim(_dados->>'observacao'), ''), coalesce((_dados->>'ativo')::boolean, true),
      v_preco, case when v_preco is not null
        then coalesce(nullif(_dados->>'preco_referencia_data', '')::date, v_hoje) end,
      v_largura, v_comprimento, v_carac, v_categoria)
    returning id into v_id;
  else
    select * into v_atual from estoque.produtos where id = v_id for update;
    if not found then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
    if v_setor is not null and v_setor <> v_atual.setor then
      raise exception 'O setor faz parte do código (%) e não muda. Crie um produto novo no outro setor.',
        v_atual.codigo using errcode = '22023';
    end if;
    update estoque.produtos set
      nome = v_nome,
      unidade = coalesce(nullif(_dados->>'unidade', ''), unidade),
      estoque_minimo = nullif(_dados->>'estoque_minimo', '')::numeric,
      fornecedor_id = nullif(_dados->>'fornecedor_id', '')::uuid,
      fornecedor_nome = nullif(btrim(_dados->>'fornecedor_nome'), ''),
      observacao = nullif(btrim(_dados->>'observacao'), ''),
      ativo = coalesce((_dados->>'ativo')::boolean, ativo),
      preco_referencia = case when v_tem_preco then v_preco else preco_referencia end,
      preco_referencia_data = case
        when not v_tem_preco then preco_referencia_data
        when v_preco is null then null
        when v_preco is distinct from v_atual.preco_referencia
          then coalesce(nullif(_dados->>'preco_referencia_data', '')::date, v_hoje)
        else preco_referencia_data end,
      largura = case when _dados ? 'largura' then v_largura else largura end,
      comprimento = case when _dados ? 'comprimento' then v_comprimento else comprimento end,
      caracteristica = case when _dados ? 'caracteristica' then v_carac else caracteristica end,
      categoria = coalesce(v_categoria, categoria),
      updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;
grant execute on function estoque.salvar_produto(uuid, jsonb) to authenticated, service_role;

-- ---------- 4) Leitura: v_produtos da 0054 com a categoria no fim ----------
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
    case when p.preco_referencia is not null then p.preco_referencia_data end) as preco_atualizado_em,
  p.largura, p.comprimento, p.caracteristica, p.categoria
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
