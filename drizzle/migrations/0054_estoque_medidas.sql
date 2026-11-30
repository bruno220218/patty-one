-- Estoque: medidas e característica do produto.
--   * produtos.largura e produtos.comprimento (em metros, opcionais): ex. lona 1,06 x 65 m,
--     adesivo 1,27 x 50 m. A largura aparece como subtítulo do nome na tela.
--   * produtos.caracteristica (texto, opcional): ex. 1000x1000, brilho, 3 mm.
--   * O mesmo nome pode repetir quando a largura, o comprimento ou a característica mudam
--     ("Adesivo Fosco" 1,06 e "Adesivo Fosco" 1,27). Igual em tudo continua bloqueado.
--   * salvar_produto e importar_planilha aceitam os campos novos (chave ausente = não mexe);
--     a importação procura o produto pelo nome + as medidas que a linha trouxer.
--   * O registro de alterações (0053) passa a anotar largura, comprimento e característica.
-- Rode depois da 0053. Pode rodar mais de uma vez.

-- ---------- 1) Colunas e unicidade ----------
alter table estoque.produtos
  add column if not exists largura numeric(10,3) check (largura is null or largura > 0),
  add column if not exists comprimento numeric(12,3) check (comprimento is null or comprimento > 0),
  add column if not exists caracteristica text;

drop index if exists estoque.produtos_nome_unico;
create unique index if not exists produtos_nome_medidas_unico on estoque.produtos (
  lower(btrim(nome)), coalesce(largura, 0), coalesce(comprimento, 0),
  lower(coalesce(btrim(caracteristica), ''))
);

-- ---------- 2) Registro de alterações ----------
alter table estoque.alteracoes drop constraint if exists alteracoes_campo_check;
alter table estoque.alteracoes add constraint alteracoes_campo_check
  check (campo in ('criado', 'excluido', 'nome', 'unidade', 'estoque_minimo', 'fornecedor',
    'observacao', 'ativo', 'preco_referencia', 'valor_pago', 'largura', 'comprimento', 'caracteristica'));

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
    ('caracteristica', old.caracteristica, new.caracteristica)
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

-- ---------- 3) Salvar produto: igual à da 0049, mais largura, comprimento e característica ----------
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
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform estoque.exigir_movimentar();
  if v_nome = '' then raise exception 'Escreva o nome do produto.' using errcode = '22023'; end if;
  if v_largura is not null and v_largura <= 0 or v_comprimento is not null and v_comprimento <= 0 then
    raise exception 'Largura e comprimento precisam ser maiores que zero.' using errcode = '22023';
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
      largura, comprimento, caracteristica)
    values (v_setor || '.' || lpad(v_seq::text, 4, '0'), v_setor, v_nome,
      coalesce(nullif(_dados->>'unidade', ''), 'un'),
      nullif(_dados->>'estoque_minimo', '')::numeric,
      nullif(_dados->>'fornecedor_id', '')::uuid, nullif(btrim(_dados->>'fornecedor_nome'), ''),
      nullif(btrim(_dados->>'observacao'), ''), coalesce((_dados->>'ativo')::boolean, true),
      v_preco, case when v_preco is not null
        then coalesce(nullif(_dados->>'preco_referencia_data', '')::date, v_hoje) end,
      v_largura, v_comprimento, v_carac)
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
      updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;

-- ---------- 4) Importar planilha: igual à da 0049, com as colunas novas ----------
-- Linha {codigo?, produto, setor, unidade, quantidade, custo, fornecedor, lote, minimo,
-- observacao?, data_preco?, largura?, comprimento?, caracteristica?}.
create or replace function estoque.importar_planilha(_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; i integer := 0; v_prod uuid; v_setor text; v_forn uuid; v_forn_nome text;
  v_qtd numeric; v_custo numeric; v_larg numeric; v_comp numeric; v_carac text;
  criados integer := 0; entradas integer := 0; precos integer := 0;
  erros jsonb := '[]';
begin
  perform estoque.exigir_movimentar();
  for r in select * from jsonb_array_elements(coalesce(_linhas, '[]')) loop
    i := i + 1;
    begin
      v_prod := null;
      v_setor := null;
      v_larg := nullif(btrim(coalesce(r->>'largura', '')), '')::numeric;
      v_comp := nullif(btrim(coalesce(r->>'comprimento', '')), '')::numeric;
      v_carac := nullif(btrim(coalesce(r->>'caracteristica', '')), '');
      if nullif(btrim(r->>'codigo'), '') is not null then
        select id into v_prod from estoque.produtos where codigo = btrim(r->>'codigo');
      end if;
      if v_prod is null then
        select id into v_prod from estoque.produtos
        where lower(btrim(nome)) = lower(regexp_replace(btrim(coalesce(r->>'produto', '')), '\s+', ' ', 'g'))
          and (v_larg is null or largura = v_larg)
          and (v_comp is null or comprimento = v_comp)
          and (v_carac is null or lower(btrim(caracteristica)) = lower(v_carac))
        order by (largura is not distinct from v_larg) desc, (comprimento is not distinct from v_comp) desc,
          (caracteristica is null) = (v_carac is null) desc, codigo
        limit 1;
      end if;
      v_forn_nome := nullif(btrim(r->>'fornecedor'), '');
      v_forn := null;
      if v_forn_nome is not null then
        select (array_agg(id))[1] into v_forn from public.cadastros
        where lower(btrim(nome)) = lower(v_forn_nome) or lower(btrim(razao_social)) = lower(v_forn_nome)
        having count(*) = 1;
      end if;
      v_custo := nullif(btrim(coalesce(r->>'custo', '')), '')::numeric;
      v_qtd := nullif(btrim(coalesce(r->>'quantidade', '')), '')::numeric;
      if v_prod is null then
        select prefixo into v_setor from estoque.setores
        where prefixo = lpad(btrim(coalesce(r->>'setor', '')), 2, '0')
          or lower(nome) = lower(btrim(coalesce(r->>'setor', '')));
        if v_setor is null then
          raise exception 'setor "%" não existe (use 01 a 10 ou o nome)', coalesce(r->>'setor', '');
        end if;
        v_prod := estoque.salvar_produto(null, jsonb_build_object('setor', v_setor,
          'nome', r->>'produto', 'unidade', nullif(r->>'unidade', ''),
          'estoque_minimo', nullif(r->>'minimo', ''), 'observacao', nullif(r->>'observacao', ''),
          'fornecedor_id', v_forn, 'fornecedor_nome', case when v_forn is null then v_forn_nome end,
          'largura', v_larg, 'comprimento', v_comp, 'caracteristica', v_carac));
        criados := criados + 1;
      end if;
      if v_custo is not null and (v_qtd is null or v_qtd <= 0) then
        update estoque.produtos set preco_referencia = v_custo,
          preco_referencia_data = coalesce(nullif(r->>'data_preco', '')::date,
            (now() at time zone 'America/Sao_Paulo')::date),
          updated_at = now()
        where id = v_prod;
        precos := precos + 1;
      end if;
      if v_qtd is not null and v_qtd > 0 then
        perform estoque.registrar_movimento(jsonb_build_object('tipo', 'Entrada',
          'produto_id', v_prod, 'quantidade', v_qtd, 'valor_unitario', v_custo,
          'fornecedor_id', v_forn, 'fornecedor_nome', case when v_forn is null then v_forn_nome end,
          'lote', r->>'lote', 'observacao', 'Importação da planilha'));
        entradas := entradas + 1;
      end if;
    exception when others then
      erros := erros || jsonb_build_object('linha', i, 'produto', r->>'produto', 'erro', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('criados', criados, 'entradas', entradas, 'precos', precos, 'erros', erros);
end $$;

grant execute on function estoque.salvar_produto(uuid, jsonb) to authenticated, service_role;
grant execute on function estoque.importar_planilha(jsonb) to authenticated, service_role;

-- ---------- 5) Leitura: v_produtos da 0053 com as colunas novas no fim ----------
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
  p.largura, p.comprimento, p.caracteristica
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
