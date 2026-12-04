-- Itens no orçamento de Projetos Especiais e liberação ligada ao orçamento (pedido de 04/12/2026).
--   * O orçamento passa a ter itens (orcamentos_itens): Item 1 · Fachada ACM 500 x 100 cm, qtd 1;
--     Item 2 · Letreiro… Cada item tem a sua composição por camadas (as linhas da planilha ganham
--     item_id) e o seu preço. Um orçamento com um item só funciona como antes.
--   * Orçamentos já feitos viram "Item 1" com todas as linhas (nome = informações do orçamento).
--   * Adicionar item (adicionar_item_orcamento_pe) cria o item com o escopo padrão já montado.
--   * Gerar a proposta cria um item da proposta por item do orçamento (vendas_itens.orcamento_item_id),
--     cada um com a sua lista de material para a previsão do estoque.
--   * A liberação de projetos aponta para um orçamento fechado pela Gestão (liberacoes.orcamento_id)
--     e cada linha aponta para um item dele (liberacao_itens.orcamento_item_id). A lista para escolher
--     vem de orcamentos_para_liberacao(), sem custos (o PCP também vê o nome do orçamento ligado).
-- Depende de 0006, 0052 e 0056 (salvar_orcamento_pe com veículo). Pode rodar mais de uma vez.

-- ---------- 1) Itens do orçamento ----------
create table if not exists public.orcamentos_itens (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references public.orcamentos (id) on delete cascade,
  ordem integer not null default 1,
  descricao text not null default '',
  largura_cm numeric(10,2) check (largura_cm is null or largura_cm > 0),
  altura_cm numeric(10,2) check (altura_cm is null or altura_cm > 0),
  quantidade numeric(10,2) not null default 1 check (quantidade > 0),
  observacao text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists orcamentos_itens_idx on public.orcamentos_itens (orcamento_id, ordem);

alter table public.orcamentos_itens enable row level security;
revoke all on public.orcamentos_itens from public, anon;
grant select on public.orcamentos_itens to authenticated;
grant all on public.orcamentos_itens to service_role;
drop policy if exists orcamentos_itens_select on public.orcamentos_itens;
create policy orcamentos_itens_select on public.orcamentos_itens for select to authenticated
  using (estoque.pode_ver_custo(auth.uid()));

alter table public.orcamentos_linhas
  add column if not exists item_id uuid references public.orcamentos_itens (id) on delete cascade;
create index if not exists orcamentos_linhas_item_idx on public.orcamentos_linhas (item_id);

-- Orçamentos já feitos: um item com todas as linhas.
insert into public.orcamentos_itens (orcamento_id, ordem, descricao)
select o.id, 1, left(btrim(o.informacoes), 200)
from public.orcamentos o
where not exists (select 1 from public.orcamentos_itens i where i.orcamento_id = o.id);
update public.orcamentos_linhas l set item_id = (
  select i.id from public.orcamentos_itens i where i.orcamento_id = l.orcamento_id order by i.ordem, i.created_at limit 1)
where l.item_id is null;

-- Linha sem item (quem cria o orçamento, ou uma tela antiga) vai para o primeiro item, criado se
-- faltar; linha com item precisa ser do mesmo orçamento.
create or replace function public.linha_orcamento_item()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.item_id is null then
    select i.id into new.item_id from public.orcamentos_itens i
    where i.orcamento_id = new.orcamento_id order by i.ordem, i.created_at limit 1;
    if new.item_id is null then
      insert into public.orcamentos_itens (orcamento_id, ordem, descricao)
      select o.id, 1, left(btrim(o.informacoes), 200) from public.orcamentos o where o.id = new.orcamento_id
      returning id into new.item_id;
    end if;
  elsif not exists (select 1 from public.orcamentos_itens i
                    where i.id = new.item_id and i.orcamento_id = new.orcamento_id) then
    raise exception 'O item não é deste orçamento.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public.linha_orcamento_item() from public, anon, authenticated;
drop trigger if exists linha_orcamento_item on public.orcamentos_linhas;
create trigger linha_orcamento_item before insert or update of item_id, orcamento_id on public.orcamentos_linhas
  for each row execute function public.linha_orcamento_item();

alter table public.orcamentos_linhas alter column item_id set not null;

alter table public.orcamentos_revisoes add column if not exists itens jsonb not null default '[]';

-- ---------- 2) Funções ----------
create or replace function public.orcamento_pe_custo_item(_item uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select round(coalesce(sum(quantidade * valor_unitario), 0), 2)
  from public.orcamentos_linhas where item_id = _item
$$;
revoke execute on function public.orcamento_pe_custo_item(uuid) from public, anon, authenticated;

-- Nome do item para a proposta e a liberação (sem nome: informações do orçamento).
create or replace function public.orcamento_pe_nome_item(_descricao text, _informacoes text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(btrim(_descricao), ''), nullif(btrim(_informacoes), ''), 'Projeto especial')
$$;

-- Escopo padrão (modelo + mão de obra/deslocamento do catálogo) num item. Igual ao criar_orcamento_pe.
create or replace function public.orcamento_pe_escopo_padrao(_orcamento uuid, _item uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.orcamentos_linhas (orcamento_id, item_id, secao, ordem, descricao, unidade, quantidade,
    valor_unitario, produto_id, observacao)
  select _orcamento, _item, m.secao, m.ordem, m.descricao, coalesce(p.unidade, m.unidade), 0,
    case when m.preco_fixo or p.id is null then m.valor
         else coalesce(public.orcamento_custo_produto(p.id), m.valor) end,
    p.id, m.observacao
  from public.orcamento_modelo m
  left join lateral (
    select pr.id, pr.unidade from estoque.produtos pr
    where pr.ativo and estoque.chave_nome(pr.nome) = estoque.chave_nome(coalesce(m.produto_nome, m.descricao))
    order by pr.codigo limit 1
  ) p on true
  where m.ativo;

  insert into public.orcamentos_linhas (orcamento_id, item_id, secao, ordem, descricao, unidade, quantidade,
    valor_unitario, custo_id, observacao)
  select _orcamento, _item, c.grupo, c.ordem, c.nome, c.unidade, 0, c.valor, c.id, c.dica
  from public.orcamento_custos c
  where c.ativo and c.grupo in ('Mão de obra', 'Deslocamento');
end $$;
revoke execute on function public.orcamento_pe_escopo_padrao(uuid, uuid) from public, anon, authenticated;

-- Novo item no fim, com o escopo padrão montado. Devolve o id.
create or replace function public.adicionar_item_orcamento_pe(_id uuid, _descricao text default '')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orcamentos; v_item uuid;
begin
  if not public.pode_montar_orcamento(auth.uid()) then
    raise exception 'Somente Projetos Especiais e Gestão editam o orçamento.' using errcode = '42501';
  end if;
  select * into o from public.orcamentos where id = _id for update;
  if not found then raise exception 'Orçamento não encontrado.' using errcode = 'P0002'; end if;
  if o.situacao in ('aguardando_aprovacao', 'aprovado') then
    raise exception 'Orçamento travado: não dá para pôr item. Para mudar, "Cliente pediu ajuste" ou a Gestão devolve.'
      using errcode = '23514';
  end if;
  insert into public.orcamentos_itens (orcamento_id, ordem, descricao)
  values (_id, coalesce((select max(ordem) from public.orcamentos_itens where orcamento_id = _id), 0) + 1,
    btrim(coalesce(_descricao, '')))
  returning id into v_item;
  perform public.orcamento_pe_escopo_padrao(_id, v_item);
  update public.orcamentos set updated_at = now() where id = _id;
  return v_item;
end $$;

-- Linhas de um item (usado pelo salvar). Igual à 0056: a linha com veículo tem o R$/km do banco.
create or replace function public.orcamento_pe_inserir_linhas(_orcamento uuid, _item uuid, _linhas jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.orcamentos_linhas (orcamento_id, item_id, secao, ordem, descricao, unidade, quantidade,
    valor_unitario, produto_id, custo_id, veiculo_id, observacao)
  select _orcamento, _item, x->>'secao', n::integer, btrim(x->>'descricao'),
    case when vei.id is not null then 'km' else coalesce(nullif(btrim(x->>'unidade'), ''), 'un') end,
    coalesce(nullif(x->>'quantidade', '')::numeric, 0),
    case when vei.id is not null then coalesce(public.custo_km_veiculo(vei.id), 0)
         else coalesce(nullif(x->>'valor_unitario', '')::numeric, 0) end,
    (select p.id from estoque.produtos p where p.id = nullif(x->>'produto_id', '')::uuid),
    (select c.id from public.orcamento_custos c where c.id = nullif(x->>'custo_id', '')::uuid),
    vei.id,
    nullif(btrim(x->>'observacao'), '')
  from jsonb_array_elements(coalesce(_linhas, '[]')) with ordinality t(x, n)
  left join public.producao_veiculos vei on vei.id = nullif(x->>'veiculo_id', '')::uuid;
end $$;
revoke execute on function public.orcamento_pe_inserir_linhas(uuid, uuid, jsonb) from public, anon, authenticated;

-- Salva cabeçalho + itens com as suas linhas. _dados.itens = [{id?, descricao, largura_cm, altura_cm,
-- quantidade, observacao, linhas: [...]}]: item com id é mantido (a liberação aponta para ele), item
-- que sumiu da lista é apagado. Formato antigo (_dados.linhas, sem itens) só em orçamento de 1 item.
create or replace function public.salvar_orcamento_pe(_id uuid, _dados jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orcamentos; v_sem text; v_linhas jsonb; it jsonb; n_it bigint; v_item uuid;
  v_manter uuid[] := '{}';
begin
  if not public.pode_montar_orcamento(auth.uid()) then
    raise exception 'Somente Projetos Especiais e Gestão editam o orçamento.' using errcode = '42501';
  end if;
  select * into o from public.orcamentos where id = _id for update;
  if not found then raise exception 'Orçamento não encontrado.' using errcode = 'P0002'; end if;
  if o.situacao in ('aguardando_aprovacao', 'aprovado') then
    raise exception 'Orçamento % : não dá para editar. Para mudar, "Cliente pediu ajuste" ou a Gestão devolve.',
      case o.situacao when 'aprovado' then 'fechado pela Gestão' else 'com a Gestão' end using errcode = '23514';
  end if;

  if _dados ? 'itens' then
    if jsonb_typeof(_dados->'itens') <> 'array' or jsonb_array_length(_dados->'itens') = 0 then
      raise exception 'O orçamento precisa de pelo menos um item.' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(_dados->'itens') i
      where coalesce(nullif(i->>'quantidade', '')::numeric, 1) <= 0
         or coalesce(nullif(i->>'largura_cm', '')::numeric, 1) <= 0
         or coalesce(nullif(i->>'altura_cm', '')::numeric, 1) <= 0) then
      raise exception 'Quantidade e medidas do item precisam ser maiores que zero.' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(l), '[]') into v_linhas
    from jsonb_array_elements(_dados->'itens') i, jsonb_array_elements(coalesce(i->'linhas', '[]')) l;
  else
    if _dados ? 'linhas' and (select count(*) from public.orcamentos_itens where orcamento_id = _id) > 1 then
      raise exception 'Este orçamento tem itens: atualize a página antes de salvar.' using errcode = '22023';
    end if;
    v_linhas := coalesce(_dados->'linhas', '[]');
  end if;

  if exists (select 1 from jsonb_array_elements(v_linhas) l where coalesce(btrim(l->>'descricao'), '') = '') then
    raise exception 'Toda linha precisa de um material ou descrição.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_linhas) l
    where coalesce(nullif(l->>'quantidade', '')::numeric, 0) < 0
       or coalesce(nullif(l->>'valor_unitario', '')::numeric, 0) < 0) then
    raise exception 'Quantidade e valor não podem ser negativos.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_linhas) l
    where nullif(l->>'veiculo_id', '') is not null
      and not exists (select 1 from public.producao_veiculos v where v.id = (l->>'veiculo_id')::uuid)) then
    raise exception 'Veículo não encontrado.' using errcode = '22023';
  end if;
  select string_agg(distinct coalesce(nullif(v.apelido, ''), v.placa), ', ') into v_sem
  from jsonb_array_elements(v_linhas) l
  join public.producao_veiculos v on v.id = nullif(l->>'veiculo_id', '')::uuid
  where coalesce(nullif(l->>'quantidade', '')::numeric, 0) > 0 and public.custo_km_veiculo(v.id) is null;
  if v_sem is not null then
    raise exception 'Sem custo por km para %: cadastre o consumo (km/L) do veículo e o preço do combustível em Custos do orçamento.',
      v_sem using errcode = '22023';
  end if;

  update public.orcamentos set
    cliente = btrim(coalesce(_dados->>'cliente', cliente)),
    informacoes = btrim(coalesce(_dados->>'informacoes', informacoes)),
    endereco = btrim(coalesce(_dados->>'endereco', endereco)),
    responsavel = btrim(coalesce(_dados->>'responsavel', responsavel)),
    observacao = btrim(coalesce(_dados->>'observacao', observacao)),
    updated_at = now()
  where id = _id;

  if _dados ? 'itens' then
    for it, n_it in select x, n from jsonb_array_elements(_dados->'itens') with ordinality t(x, n) loop
      v_item := null;
      if nullif(it->>'id', '') is not null then
        update public.orcamentos_itens set
          ordem = n_it,
          descricao = btrim(coalesce(it->>'descricao', '')),
          largura_cm = nullif(it->>'largura_cm', '')::numeric,
          altura_cm = nullif(it->>'altura_cm', '')::numeric,
          quantidade = coalesce(nullif(it->>'quantidade', '')::numeric, 1),
          observacao = btrim(coalesce(it->>'observacao', ''))
        where id = (it->>'id')::uuid and orcamento_id = _id
        returning id into v_item;
      end if;
      if v_item is null then
        insert into public.orcamentos_itens (orcamento_id, ordem, descricao, largura_cm, altura_cm, quantidade, observacao)
        values (_id, n_it, btrim(coalesce(it->>'descricao', '')), nullif(it->>'largura_cm', '')::numeric,
          nullif(it->>'altura_cm', '')::numeric, coalesce(nullif(it->>'quantidade', '')::numeric, 1),
          btrim(coalesce(it->>'observacao', '')))
        returning id into v_item;
      end if;
      v_manter := v_manter || v_item;
      delete from public.orcamentos_linhas where item_id = v_item;
      perform public.orcamento_pe_inserir_linhas(_id, v_item, it->'linhas');
    end loop;
    delete from public.orcamentos_itens where orcamento_id = _id and not (id = any (v_manter));
  elsif _dados ? 'linhas' then
    delete from public.orcamentos_linhas where orcamento_id = _id;
    perform public.orcamento_pe_inserir_linhas(_id,
      (select id from public.orcamentos_itens where orcamento_id = _id order by ordem limit 1), _dados->'linhas');
  end if;
end $$;

-- Enviar para a Gestão: com mais de um item, todo item precisa de nome e de quantidades.
create or replace function public.enviar_orcamento_pe(_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orcamentos; v_custo numeric; v_rev integer; v_fator numeric; v_falta text;
begin
  if not public.pode_montar_orcamento(auth.uid()) then
    raise exception 'Somente Projetos Especiais e Gestão enviam o orçamento.' using errcode = '42501';
  end if;
  select * into o from public.orcamentos where id = _id for update;
  if not found then raise exception 'Orçamento não encontrado.' using errcode = 'P0002'; end if;
  if o.situacao not in ('em_orcamento', 'devolvido') then
    raise exception 'O orçamento não está com Projetos.' using errcode = '22023';
  end if;
  if btrim(o.cliente) = '' then raise exception 'Preencha o cliente.' using errcode = '22023'; end if;
  v_custo := public.orcamento_pe_custo(_id);
  if v_custo <= 0 then raise exception 'Preencha as quantidades antes de enviar.' using errcode = '22023'; end if;
  if (select count(*) from public.orcamentos_itens where orcamento_id = _id) > 1 then
    select string_agg(ordem::text, ', ' order by ordem) into v_falta
    from public.orcamentos_itens where orcamento_id = _id and btrim(descricao) = '';
    if v_falta is not null then
      raise exception 'Dê um nome ao item %.', v_falta using errcode = '22023';
    end if;
    select string_agg(ordem::text, ', ' order by ordem) into v_falta
    from public.orcamentos_itens i where i.orcamento_id = _id and public.orcamento_pe_custo_item(i.id) <= 0;
    if v_falta is not null then
      raise exception 'Preencha as quantidades do item % (ou tire o item).', v_falta using errcode = '22023';
    end if;
  end if;
  select fator_venda into v_fator from public.orcamento_config;
  v_rev := o.revisao + 1;
  insert into public.orcamentos_revisoes (orcamento_id, numero, custo, venda, linhas, itens, enviada_por, enviada_por_nome)
  values (_id, v_rev, v_custo, round(v_custo / coalesce(v_fator, 0.55), 2),
    coalesce((select jsonb_agg(jsonb_build_object('item', i.ordem, 'secao', l.secao, 'descricao', l.descricao,
      'unidade', l.unidade, 'quantidade', l.quantidade, 'valor_unitario', l.valor_unitario)
      order by i.ordem, l.secao, l.ordem)
      from public.orcamentos_linhas l join public.orcamentos_itens i on i.id = l.item_id
      where l.orcamento_id = _id and l.quantidade > 0), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('item', i.ordem, 'descricao', i.descricao,
      'largura_cm', i.largura_cm, 'altura_cm', i.altura_cm, 'quantidade', i.quantidade,
      'custo', public.orcamento_pe_custo_item(i.id)) order by i.ordem)
      from public.orcamentos_itens i where i.orcamento_id = _id), '[]'),
    auth.uid(), public.current_display_name());
  update public.orcamentos set situacao = 'aguardando_aprovacao', revisao = v_rev, updated_at = now() where id = _id;
  perform public.avisar(public.orcamento_destinos(array['gestor', 'direcao']), 'orcamento_aprovacao',
    '/orcamentos/' || _id, o.numero, o.cliente, 'Orçamento ' || lpad(o.numero::text, 2, '0') || ' · R' || v_rev);
  return v_rev;
end $$;

-- Fechado → proposta: um item da proposta por item do orçamento, cada um com a sua lista de material.
-- Gerar de novo troca os itens que vieram do orçamento (os que o Comercial pôs à mão ficam).
alter table public.vendas_itens
  add column if not exists orcamento_item_id uuid references public.orcamentos_itens (id) on delete set null;

create or replace function public.gerar_proposta_orcamento_pe(_id uuid, _cadastro uuid, _empresa uuid,
  _preco text default 'venda')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orcamentos; c public.orcamento_config; v_fator numeric; v_total numeric;
  v_venda uuid; v_item uuid; v_desc text; v_base integer; it public.orcamentos_itens;
begin
  if not public.can_vender(auth.uid()) then
    raise exception 'Só Comercial e Gestão geram a proposta.' using errcode = '42501';
  end if;
  select * into o from public.orcamentos where id = _id for update;
  if not found then raise exception 'Orçamento não encontrado.' using errcode = 'P0002'; end if;
  if o.situacao <> 'aprovado' then
    raise exception 'A Gestão ainda não fechou este orçamento.' using errcode = '23514';
  end if;
  select * into c from public.orcamento_config;
  v_fator := case _preco when 'desconto' then c.fator_desconto when 'sem_nota' then c.fator_sem_nota
    else c.fator_venda end;

  v_venda := o.venda_id;
  if v_venda is not null then
    if exists (select 1 from public.vendas v where v.id = v_venda
      and (v.status in ('Aprovada', 'Recusada') or exists (select 1 from public.vendas p where p.proposta_id = v.id))) then
      raise exception 'A proposta deste orçamento já foi decidida pelo cliente.' using errcode = '22023';
    end if;
    delete from public.vendas_itens where venda_id = v_venda
      and (orcamento_item_id is not null or descricao like 'Projeto especial — orçamento nº%');
    update public.vendas set updated_at = now() where id = v_venda;
  else
    if not exists (select 1 from public.cadastros where id = _cadastro) then
      raise exception 'Escolha o cliente no cadastro.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.empresas where id = _empresa) then
      raise exception 'Escolha a empresa.' using errcode = '22023';
    end if;
    insert into public.vendas (tipo, empresa_id, cadastro_id, status, observacao)
    values ('proposta', _empresa, _cadastro, 'Rascunho', nullif(btrim(concat_ws(E'\n', o.informacoes, o.endereco)), ''))
    returning id into v_venda;
    update public.orcamentos set venda_id = v_venda where id = _id;
  end if;

  v_base := coalesce((select max(ordem) from public.vendas_itens where venda_id = v_venda), 0);
  for it in select * from public.orcamentos_itens where orcamento_id = _id order by ordem, created_at loop
    v_total := round(public.orcamento_pe_custo_item(it.id) / v_fator, 2);
    if v_total <= 0 then continue; end if;
    v_desc := public.orcamento_pe_nome_item(it.descricao, o.informacoes)
      || case when it.largura_cm is not null and it.altura_cm is not null
           then ' (' || trim(to_char(it.largura_cm, 'FM999999990.##'), '.') || ' x '
                || trim(to_char(it.altura_cm, 'FM999999990.##'), '.') || ' cm)' else '' end
      || ' — orçamento nº ' || lpad(o.numero::text, 2, '0') || '/' || o.mes || '/' || o.ano;
    v_base := v_base + 1;
    insert into public.vendas_itens (venda_id, ordem, categoria, descricao, quantidade, valor_unitario, orcamento_item_id)
    values (v_venda, v_base, 'Produção', v_desc, it.quantidade, round(v_total / it.quantidade, 2), it.id)
    returning id into v_item;

    insert into estoque.materiais_item (venda_item_id, produto_id, secao, quantidade, valor_unitario, ordem,
      atualizado_por_nome)
    select v_item, l.produto_id, l.secao, sum(l.quantidade), max(l.valor_unitario), min(l.ordem),
      public.current_display_name()
    from public.orcamentos_linhas l
    where l.item_id = it.id and l.produto_id is not null and l.quantidade > 0
      and l.secao in ('Painel', 'Estrutura', 'Letreiro', 'Pintura', 'Iluminação', 'Outros')
    group by l.produto_id, l.secao;
  end loop;
  update public.orcamentos set updated_at = now() where id = _id;
  return v_venda;
end $$;

-- ---------- 3) Liberação ligada ao orçamento ----------
alter table public.liberacoes
  add column if not exists orcamento_id uuid references public.orcamentos (id) on delete set null;
alter table public.liberacao_itens
  add column if not exists orcamento_item_id uuid references public.orcamentos_itens (id) on delete set null;
create index if not exists liberacoes_orcamento_idx on public.liberacoes (orcamento_id) where orcamento_id is not null;

-- Só liberação de projetos, e só orçamento fechado pela Gestão (ao escolher ou trocar).
create or replace function public.guard_liberacao_orcamento()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.orcamento_id is not null and (tg_op = 'INSERT' or new.orcamento_id is distinct from old.orcamento_id) then
    if new.modelo <> 'projeto' then
      raise exception 'Só a liberação de projetos é ligada a um orçamento.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.orcamentos where id = new.orcamento_id and situacao = 'aprovado') then
      raise exception 'Escolha um orçamento fechado pela Gestão.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_liberacao_orcamento() from public, anon, authenticated;
drop trigger if exists liberacoes_guard_orcamento on public.liberacoes;
create trigger liberacoes_guard_orcamento before insert or update of orcamento_id, modelo on public.liberacoes
  for each row execute function public.guard_liberacao_orcamento();

-- O item escolhido na linha precisa ser do orçamento da liberação.
create or replace function public.guard_liberacao_item_orcamento()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.orcamento_item_id is not null and not exists (
    select 1 from public.liberacoes l join public.orcamentos_itens i on i.orcamento_id = l.orcamento_id
    where l.id = new.liberacao_id and i.id = new.orcamento_item_id) then
    raise exception 'O item escolhido não é do orçamento desta liberação.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.guard_liberacao_item_orcamento() from public, anon, authenticated;
drop trigger if exists liberacao_itens_guard_orcamento on public.liberacao_itens;
create trigger liberacao_itens_guard_orcamento before insert or update of orcamento_item_id, liberacao_id
  on public.liberacao_itens
  for each row execute function public.guard_liberacao_item_orcamento();

-- Orçamentos para escolher na liberação (sem custos): os fechados pela Gestão, para quem edita
-- liberações, mais o _incluir (o já ligado, para qualquer um da equipe ver o nome e os itens).
-- pedido_id = pedido que nasceu da proposta do orçamento (para sugerir na liberação).
create or replace function public.orcamentos_para_liberacao(_incluir uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'numero', o.numero, 'mes', o.mes, 'ano', o.ano, 'cliente', o.cliente,
    'endereco', o.endereco, 'situacao', o.situacao,
    'pedido_id', (select p.id from public.vendas p where p.proposta_id = o.venda_id
                  order by p.created_at desc limit 1),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'ordem', i.ordem, 'descricao', public.orcamento_pe_nome_item(i.descricao, o.informacoes),
        'largura_cm', i.largura_cm, 'altura_cm', i.altura_cm, 'quantidade', i.quantidade) order by i.ordem)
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

revoke execute on function public.adicionar_item_orcamento_pe(uuid, text) from public, anon;
grant execute on function public.adicionar_item_orcamento_pe(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
