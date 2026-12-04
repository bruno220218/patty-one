-- Compras (decisões de 04/12/2026 em docs/compras-perguntas.md), em cima do schema estoque:
--   * Solicitação de compra: qualquer pessoa aprovada pede material (do estoque ou descrito),
--     com quantidade, para quando e, se for para um serviço, a ordem de produção.
--   * Pedido de compra (função Estoque, Gestão, Direção): fornecedor, itens do estoque com valor,
--     data prometida e parcelas (dias após a nota). Fluxo: Rascunho → Aguardando aprovação →
--     (Gestão/Direção) Aprovado ou devolvido ao Rascunho com motivo → Enviado → Recebido parcial /
--     Recebido; Cancelado só sem nada recebido. Solicitações ligadas ficam "Em compra" e viram
--     "Atendida" quando o pedido é todo recebido.
--   * Recebimento: importar o XML da nota NO pedido (receber_pedido_compra) dá a entrada no
--     estoque (importar_nota da 0047), marca o recebido por item e cria a conta a pagar
--     "Fornecedor" com as parcelas do pedido (vencimentos a partir da emissão da nota).
--   * Prazo do fornecedor: média de dias entre o envio do pedido e o primeiro recebimento
--     (v_prazo_fornecedor); "a caminho" por produto (v_compras_a_caminho) para a falta por ordem.
--   * Cotação (opcional): preço e prazo de um fornecedor para um produto, para comparar.
-- Leitura pelas views (pedidos, itens e cotações só para quem vê custo; solicitações, prazo e
-- "a caminho" para toda a equipe); escrita só pelas funções. Depende de 0029, 0046–0058.
-- Pode rodar mais de uma vez.

-- ---------- 1) Quem aprova ----------
create or replace function estoque.pode_aprovar_compra(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_role(_user_id, array['gestor', 'direcao'])
$$;
revoke execute on function estoque.pode_aprovar_compra(uuid) from public, anon;
grant execute on function estoque.pode_aprovar_compra(uuid) to authenticated, service_role;

-- ---------- 2) Tabelas ----------
create table if not exists estoque.pedidos_compra (
  id uuid primary key default gen_random_uuid(),
  numero integer not null unique,
  fornecedor_id uuid not null references public.cadastros (id) on delete restrict,
  empresa_id uuid references public.empresas (id) on delete set null,
  status text not null default 'Rascunho' check (status in ('Rascunho', 'Aguardando aprovação',
    'Aprovado', 'Enviado', 'Recebido parcial', 'Recebido', 'Cancelado')),
  data_prometida date,
  -- Parcelas da conta a pagar: dias depois da emissão da nota (ex.: {28} ou {30,60,90}).
  parcelas_dias integer[] not null default '{28}'
    check (cardinality(parcelas_dias) between 1 and 12 and 0 <= all (parcelas_dias)
      and 365 >= all (parcelas_dias)),
  observacao text,
  motivo_devolucao text,
  motivo_cancelamento text,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  criado_por_nome text not null default '',
  enviado_aprovacao_em timestamptz,
  aprovado_por_nome text,
  aprovado_em timestamptz,
  enviado_em timestamptz,
  recebido_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pedidos_compra_status_idx on estoque.pedidos_compra (status);
create index if not exists pedidos_compra_fornecedor_idx on estoque.pedidos_compra (fornecedor_id);

create table if not exists estoque.pedidos_compra_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references estoque.pedidos_compra (id) on delete cascade,
  produto_id uuid not null references estoque.produtos (id) on delete restrict,
  quantidade numeric(14,3) not null check (quantidade > 0),
  valor_unitario numeric(14,4) not null default 0 check (valor_unitario >= 0),
  recebido numeric(14,3) not null default 0 check (recebido >= 0),
  especificacao text,
  ordem_id uuid references public.ordens_producao (id) on delete set null,
  ordem integer not null default 0
);
create index if not exists pedidos_compra_itens_pedido_idx on estoque.pedidos_compra_itens (pedido_id, ordem);
create index if not exists pedidos_compra_itens_produto_idx on estoque.pedidos_compra_itens (produto_id);

create table if not exists estoque.solicitacoes (
  id uuid primary key default gen_random_uuid(),
  numero integer not null unique,
  produto_id uuid references estoque.produtos (id) on delete set null,
  descricao text not null check (length(btrim(descricao)) > 0),
  quantidade numeric(14,3) not null check (quantidade > 0),
  unidade text not null default 'un',
  necessario_ate date,
  ordem_id uuid references public.ordens_producao (id) on delete set null,
  observacao text,
  status text not null default 'Aberta'
    check (status in ('Aberta', 'Em compra', 'Atendida', 'Cancelada')),
  pedido_id uuid references estoque.pedidos_compra (id) on delete set null,
  motivo_cancelamento text,
  solicitado_por uuid default auth.uid() references auth.users (id) on delete set null,
  solicitado_por_nome text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists solicitacoes_status_idx on estoque.solicitacoes (status);
create index if not exists solicitacoes_pedido_idx on estoque.solicitacoes (pedido_id);

create table if not exists estoque.cotacoes (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references estoque.produtos (id) on delete cascade,
  fornecedor_id uuid references public.cadastros (id) on delete set null,
  fornecedor_nome text,
  valor_unitario numeric(14,4) not null check (valor_unitario >= 0),
  prazo_dias integer check (prazo_dias is null or prazo_dias between 0 and 365),
  data date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  observacao text,
  registrado_por_nome text not null default '',
  created_at timestamptz not null default now(),
  check (fornecedor_id is not null or length(btrim(coalesce(fornecedor_nome, ''))) > 0)
);
create index if not exists cotacoes_produto_idx on estoque.cotacoes (produto_id, data desc);

alter table estoque.notas
  add column if not exists pedido_id uuid references estoque.pedidos_compra (id) on delete set null;
alter table public.contas_pagar
  add column if not exists pedido_compra_id uuid references estoque.pedidos_compra (id) on delete set null,
  add column if not exists nota_id uuid references estoque.notas (id) on delete set null;
create index if not exists contas_pagar_pedido_compra_idx on public.contas_pagar (pedido_compra_id)
  where pedido_compra_id is not null;

alter table estoque.pedidos_compra enable row level security;
alter table estoque.pedidos_compra_itens enable row level security;
alter table estoque.solicitacoes enable row level security;
alter table estoque.cotacoes enable row level security;
revoke all on estoque.pedidos_compra, estoque.pedidos_compra_itens, estoque.solicitacoes,
  estoque.cotacoes from public, anon, authenticated;
grant all on estoque.pedidos_compra, estoque.pedidos_compra_itens, estoque.solicitacoes,
  estoque.cotacoes to service_role;

-- ---------- 3) Avisos ----------
alter table public.notifications drop constraint if exists notifications_tipo_check;
alter table public.notifications add constraint notifications_tipo_check
  check (tipo in ('tarefa_concluida', 'liberacao_nova', 'liberacao_reenviada',
                  'liberacao_reprovada', 'liberacao_aprovada', 'liberacao_comentario',
                  'briefing_novo', 'briefing_andamento', 'briefing_concluido',
                  'visita_nova', 'visita_agendada', 'visita_realizada', 'visita_cancelada',
                  'rgb_vencendo', 'rgb_vence_hoje', 'rgb_vencida',
                  'ci_nova', 'ci_vinheta_entrou', 'ci_recusada',
                  'ci_foto_solicitada', 'ci_foto_enviada',
                  'ci_checkout_solicitada', 'ci_checkout_enviada',
                  'prazo_solicitado', 'prazo_definido',
                  'liberacao_pedido_alterado',
                  'ordem_conferencia', 'ordem_aguardando_cliente',
                  'orcamento_aprovacao', 'orcamento_aprovado', 'orcamento_devolvido',
                  'orcamento_ajuste',
                  'compra_solicitada', 'compra_aprovacao', 'compra_aprovada', 'compra_devolvida',
                  'compra_recebida'));

-- Pessoas com alguma das funções, sem cair na gestão quando ninguém tem (avisar() tira quem age).
create or replace function estoque.pessoas(_roles text[])
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct user_id), '{}') from public.user_roles where role::text = any (_roles)
$$;
revoke execute on function estoque.pessoas(text[]) from public, anon, authenticated;

-- ---------- 4) Leitura ----------
create or replace view estoque.v_solicitacoes as
select s.id, s.numero, s.produto_id, p.codigo, coalesce(p.nome, s.descricao) as material, s.descricao,
  s.quantidade, coalesce(p.unidade, s.unidade) as unidade, s.necessario_ate, s.ordem_id,
  o.numero as ordem_numero, s.observacao, s.status, s.pedido_id, pc.numero as pedido_numero,
  s.motivo_cancelamento, s.solicitado_por, s.solicitado_por_nome, s.created_at, s.updated_at
from estoque.solicitacoes s
left join estoque.produtos p on p.id = s.produto_id
left join public.ordens_producao o on o.id = s.ordem_id
left join estoque.pedidos_compra pc on pc.id = s.pedido_id
where public.is_team_member(auth.uid());

create or replace view estoque.v_pedidos_compra as
select pc.id, pc.numero, pc.fornecedor_id, f.nome as fornecedor, coalesce(f.celular, f.telefone) as fornecedor_telefone,
  pc.empresa_id, pc.status, pc.data_prometida, pc.parcelas_dias, pc.observacao, pc.motivo_devolucao,
  pc.motivo_cancelamento, pc.criado_por, pc.criado_por_nome, pc.enviado_aprovacao_em,
  pc.aprovado_por_nome, pc.aprovado_em, pc.enviado_em, pc.recebido_em, pc.created_at, pc.updated_at,
  coalesce(t.total, 0)::numeric(14,2) as total, coalesce(t.itens, 0)::integer as itens,
  coalesce(t.pendentes, 0)::integer as itens_pendentes
from estoque.pedidos_compra pc
join public.cadastros f on f.id = pc.fornecedor_id
left join lateral (
  select sum(i.quantidade * i.valor_unitario) as total, count(*) as itens,
    count(*) filter (where i.recebido < i.quantidade) as pendentes
  from estoque.pedidos_compra_itens i where i.pedido_id = pc.id
) t on true
where estoque.pode_ver_custo(auth.uid()) or estoque.pode_movimentar(auth.uid());

create or replace view estoque.v_pedidos_compra_itens as
select i.id, i.pedido_id, i.produto_id, p.codigo, p.nome as produto, p.unidade, i.quantidade,
  i.valor_unitario, i.recebido, i.especificacao, i.ordem_id, o.numero as ordem_numero, i.ordem
from estoque.pedidos_compra_itens i
join estoque.produtos p on p.id = i.produto_id
left join public.ordens_producao o on o.id = i.ordem_id
where estoque.pode_ver_custo(auth.uid()) or estoque.pode_movimentar(auth.uid());

create or replace view estoque.v_cotacoes as
select c.id, c.produto_id, p.codigo, p.nome as produto, p.unidade, c.fornecedor_id,
  coalesce(f.nome, c.fornecedor_nome) as fornecedor, c.valor_unitario, c.prazo_dias, c.data,
  c.observacao, c.registrado_por_nome, c.created_at
from estoque.cotacoes c
join estoque.produtos p on p.id = c.produto_id
left join public.cadastros f on f.id = c.fornecedor_id
where estoque.pode_ver_custo(auth.uid()) or estoque.pode_movimentar(auth.uid());

-- Prazo médio de cada fornecedor (os 10 últimos pedidos com envio e recebimento).
create or replace view estoque.v_prazo_fornecedor as
select x.fornecedor_id, count(*)::integer as pedidos,
  round(avg(x.dias), 1) as prazo_medio_dias, max(x.dias) as prazo_maximo_dias
from (
  select pc.fornecedor_id,
    ((pc.recebido_em at time zone 'America/Sao_Paulo')::date
      - (pc.enviado_em at time zone 'America/Sao_Paulo')::date) as dias,
    row_number() over (partition by pc.fornecedor_id order by pc.recebido_em desc) as n
  from estoque.pedidos_compra pc
  where pc.enviado_em is not null and pc.recebido_em is not null and pc.recebido_em >= pc.enviado_em
) x
where x.n <= 10 and public.is_team_member(auth.uid())
group by x.fornecedor_id;

-- O que já foi comprado e ainda não chegou, por produto (sem valores).
create or replace view estoque.v_compras_a_caminho as
select i.produto_id, sum(i.quantidade - i.recebido)::numeric(14,3) as quantidade,
  min(pc.data_prometida) as chega_em,
  array_agg(distinct pc.numero order by pc.numero) as pedidos
from estoque.pedidos_compra_itens i
join estoque.pedidos_compra pc on pc.id = i.pedido_id
where pc.status in ('Aprovado', 'Enviado', 'Recebido parcial') and i.recebido < i.quantidade
  and public.is_team_member(auth.uid())
group by i.produto_id;

revoke all on estoque.v_solicitacoes, estoque.v_pedidos_compra, estoque.v_pedidos_compra_itens,
  estoque.v_cotacoes, estoque.v_prazo_fornecedor, estoque.v_compras_a_caminho from public, anon;
grant select on estoque.v_solicitacoes, estoque.v_pedidos_compra, estoque.v_pedidos_compra_itens,
  estoque.v_cotacoes, estoque.v_prazo_fornecedor, estoque.v_compras_a_caminho
  to authenticated, service_role;

-- ---------- 5) Solicitações ----------
-- _dados: {produto_id?, descricao?, quantidade, unidade?, necessario_ate?, ordem_id?, observacao?}
create or replace function estoque.abrir_solicitacao(_dados jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_prod uuid := nullif(_dados->>'produto_id', '')::uuid;
  v_desc text := nullif(btrim(_dados->>'descricao'), '');
  v_qtd numeric := nullif(_dados->>'quantidade', '')::numeric;
  v_ordem uuid := nullif(_dados->>'ordem_id', '')::uuid;
  v_un text; v_num integer; v_id uuid;
begin
  if not public.is_team_member(auth.uid()) then
    raise exception 'Só a equipe aprovada pede material.' using errcode = '42501';
  end if;
  if v_prod is not null then
    select coalesce(v_desc, nome), unidade into v_desc, v_un from estoque.produtos where id = v_prod;
    if not found then raise exception 'Produto não encontrado.' using errcode = '22023'; end if;
  end if;
  if v_desc is null then
    raise exception 'Escolha o material do estoque ou descreva o que precisa.' using errcode = '22023';
  end if;
  if coalesce(v_qtd, 0) <= 0 then
    raise exception 'Informe a quantidade.' using errcode = '22023';
  end if;
  if v_ordem is not null and not exists (select 1 from public.ordens_producao where id = v_ordem) then
    raise exception 'Ordem de produção não encontrada.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('estoque.solicitacoes.numero'));
  select coalesce(max(numero), 0) + 1 into v_num from estoque.solicitacoes;
  insert into estoque.solicitacoes (numero, produto_id, descricao, quantidade, unidade, necessario_ate,
    ordem_id, observacao, solicitado_por_nome)
  values (v_num, v_prod, v_desc, v_qtd,
    coalesce(v_un, nullif(btrim(_dados->>'unidade'), ''), 'un'),
    nullif(_dados->>'necessario_ate', '')::date, v_ordem, nullif(btrim(_dados->>'observacao'), ''),
    public.current_display_name())
  returning id into v_id;
  perform public.avisar(estoque.pessoas(array['estoque']), 'compra_solicitada', '/compras?aba=solicitacoes',
    v_num, v_desc, trim(both ' ' from to_char(v_qtd, 'FM999999990.###') || ' ' || coalesce(v_un, '')));
  return v_id;
end $$;

-- Quem pediu (enquanto Aberta) ou o Estoque/Gestão cancela; Em compra sai do pedido antes.
create or replace function estoque.cancelar_solicitacao(_id uuid, _motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare s estoque.solicitacoes;
begin
  select * into s from estoque.solicitacoes where id = _id for update;
  if not found then raise exception 'Solicitação não encontrada.' using errcode = 'P0002'; end if;
  if not (estoque.pode_movimentar(auth.uid()) or s.solicitado_por = auth.uid()) then
    raise exception 'Só quem pediu ou o Estoque cancela.' using errcode = '42501';
  end if;
  if s.status <> 'Aberta' then
    raise exception 'Só uma solicitação aberta é cancelada (esta está %).', s.status using errcode = '22023';
  end if;
  if coalesce(btrim(_motivo), '') = '' then
    raise exception 'Escreva o motivo.' using errcode = '22023';
  end if;
  update estoque.solicitacoes set status = 'Cancelada', motivo_cancelamento = btrim(_motivo),
    updated_at = now() where id = _id;
end $$;

-- ---------- 6) Pedido de compra ----------
-- _dados: {fornecedor_id, empresa_id?, data_prometida?, parcelas_dias?: [28], observacao?,
--   itens: [{produto_id, quantidade, valor_unitario, especificacao?, ordem_id?}],
--   solicitacoes?: [id]}  — troca os itens; as solicitações listadas ficam "Em compra" (sem a
--   chave "solicitacoes", as já ligadas ao pedido continuam como estão).
create or replace function estoque.salvar_pedido_compra(_id uuid, _dados jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p estoque.pedidos_compra; v_id uuid := _id; v_num integer;
  v_forn uuid := nullif(_dados->>'fornecedor_id', '')::uuid;
  v_parc integer[];
  v_itens jsonb := coalesce(_dados->'itens', '[]');
  v_sol uuid[] := coalesce(array(select (x)::uuid from jsonb_array_elements_text(coalesce(_dados->'solicitacoes', '[]')) x), '{}');
begin
  perform estoque.exigir_movimentar();
  if v_forn is null or not exists (select 1 from public.cadastros where id = v_forn) then
    raise exception 'Escolha o fornecedor.' using errcode = '22023';
  end if;
  select coalesce(array_agg((x)::integer order by n), '{28}') into v_parc
  from jsonb_array_elements_text(coalesce(_dados->'parcelas_dias', '[28]')) with ordinality t(x, n);
  if exists (select 1 from jsonb_array_elements(v_itens) l
    where not exists (select 1 from estoque.produtos pr where pr.id = nullif(l->>'produto_id', '')::uuid)) then
    raise exception 'Escolha o material do estoque em todas as linhas.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_itens) l
    where coalesce(nullif(l->>'quantidade', '')::numeric, 0) <= 0
       or coalesce(nullif(l->>'valor_unitario', '')::numeric, 0) < 0) then
    raise exception 'Informe a quantidade (e valor não negativo) de cada item.' using errcode = '22023';
  end if;
  if exists (select 1 from estoque.solicitacoes s where s.id = any (v_sol)
    and not (s.status = 'Aberta' or (s.status = 'Em compra' and s.pedido_id is not distinct from _id))) then
    raise exception 'Uma das solicitações já está em outro pedido ou foi encerrada.' using errcode = '22023';
  end if;

  if _id is null then
    perform pg_advisory_xact_lock(hashtext('estoque.pedidos_compra.numero'));
    select coalesce(max(numero), 0) + 1 into v_num from estoque.pedidos_compra;
    insert into estoque.pedidos_compra (numero, fornecedor_id, empresa_id, data_prometida, parcelas_dias,
      observacao, criado_por_nome)
    values (v_num, v_forn, nullif(_dados->>'empresa_id', '')::uuid, nullif(_dados->>'data_prometida', '')::date,
      v_parc, nullif(btrim(_dados->>'observacao'), ''), public.current_display_name())
    returning id into v_id;
  else
    select * into p from estoque.pedidos_compra where id = _id for update;
    if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
    if p.status <> 'Rascunho' then
      raise exception 'O pedido % está %: só o rascunho é editado.', p.numero, p.status using errcode = '23514';
    end if;
    update estoque.pedidos_compra set fornecedor_id = v_forn,
      empresa_id = nullif(_dados->>'empresa_id', '')::uuid,
      data_prometida = nullif(_dados->>'data_prometida', '')::date, parcelas_dias = v_parc,
      observacao = nullif(btrim(_dados->>'observacao'), ''), updated_at = now()
    where id = _id;
  end if;

  delete from estoque.pedidos_compra_itens where pedido_id = v_id;
  insert into estoque.pedidos_compra_itens (pedido_id, produto_id, quantidade, valor_unitario,
    especificacao, ordem_id, ordem)
  select v_id, (x->>'produto_id')::uuid, (x->>'quantidade')::numeric,
    coalesce(nullif(x->>'valor_unitario', '')::numeric, 0), nullif(btrim(x->>'especificacao'), ''),
    (select o.id from public.ordens_producao o where o.id = nullif(x->>'ordem_id', '')::uuid), n::integer
  from jsonb_array_elements(v_itens) with ordinality t(x, n);

  if _dados ? 'solicitacoes' then
    update estoque.solicitacoes set status = 'Aberta', pedido_id = null, updated_at = now()
    where pedido_id = v_id and not (id = any (v_sol));
    update estoque.solicitacoes set status = 'Em compra', pedido_id = v_id, updated_at = now()
    where id = any (v_sol);
  end if;
  return v_id;
end $$;

create or replace function estoque.enviar_pedido_aprovacao(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p estoque.pedidos_compra; v_total numeric; v_forn text;
begin
  perform estoque.exigir_movimentar();
  select * into p from estoque.pedidos_compra where id = _id for update;
  if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
  if p.status <> 'Rascunho' then
    raise exception 'O pedido não está em rascunho.' using errcode = '22023';
  end if;
  if not exists (select 1 from estoque.pedidos_compra_itens where pedido_id = _id) then
    raise exception 'Coloque pelo menos um item.' using errcode = '22023';
  end if;
  if exists (select 1 from estoque.pedidos_compra_itens where pedido_id = _id and valor_unitario <= 0) then
    raise exception 'Informe o valor de todos os itens antes de mandar para aprovação.' using errcode = '22023';
  end if;
  select sum(quantidade * valor_unitario) into v_total from estoque.pedidos_compra_itens where pedido_id = _id;
  select nome into v_forn from public.cadastros where id = p.fornecedor_id;
  update estoque.pedidos_compra set status = 'Aguardando aprovação', enviado_aprovacao_em = now(),
    motivo_devolucao = null, updated_at = now() where id = _id;
  perform public.avisar(estoque.pessoas(array['gestor', 'direcao']), 'compra_aprovacao',
    '/compras/' || _id, p.numero, v_forn, 'R$ ' || to_char(v_total, 'FM999G999G990D00'));
end $$;

create or replace function estoque.decidir_pedido_compra(_id uuid, _aprovar boolean, _motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p estoque.pedidos_compra; v_forn text;
begin
  if not estoque.pode_aprovar_compra(auth.uid()) then
    raise exception 'Só a Gestão ou a Direção aprova pedidos de compra.' using errcode = '42501';
  end if;
  select * into p from estoque.pedidos_compra where id = _id for update;
  if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
  if p.status <> 'Aguardando aprovação' then
    raise exception 'O pedido não está aguardando aprovação.' using errcode = '22023';
  end if;
  if not _aprovar and coalesce(btrim(_motivo), '') = '' then
    raise exception 'Escreva o motivo para o comprador revisar.' using errcode = '22023';
  end if;
  select nome into v_forn from public.cadastros where id = p.fornecedor_id;
  if _aprovar then
    update estoque.pedidos_compra set status = 'Aprovado', aprovado_por_nome = public.current_display_name(),
      aprovado_em = now(), updated_at = now() where id = _id;
  else
    update estoque.pedidos_compra set status = 'Rascunho', motivo_devolucao = btrim(_motivo),
      updated_at = now() where id = _id;
  end if;
  perform public.avisar(array[p.criado_por], case when _aprovar then 'compra_aprovada' else 'compra_devolvida' end,
    '/compras/' || _id, p.numero, v_forn,
    case when _aprovar then 'Pode enviar ao fornecedor' else btrim(_motivo) end);
end $$;

create or replace function estoque.marcar_pedido_enviado(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p estoque.pedidos_compra;
begin
  perform estoque.exigir_movimentar();
  select * into p from estoque.pedidos_compra where id = _id for update;
  if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
  if p.status <> 'Aprovado' then
    raise exception 'Só um pedido aprovado é enviado ao fornecedor.' using errcode = '22023';
  end if;
  update estoque.pedidos_compra set status = 'Enviado', enviado_em = now(), updated_at = now() where id = _id;
end $$;

create or replace function estoque.cancelar_pedido_compra(_id uuid, _motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare p estoque.pedidos_compra;
begin
  perform estoque.exigir_movimentar();
  select * into p from estoque.pedidos_compra where id = _id for update;
  if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
  if p.status in ('Recebido parcial', 'Recebido', 'Cancelado')
     or exists (select 1 from estoque.pedidos_compra_itens where pedido_id = _id and recebido > 0) then
    raise exception 'Este pedido já tem recebimento (ou já está cancelado).' using errcode = '22023';
  end if;
  if coalesce(btrim(_motivo), '') = '' then
    raise exception 'Escreva o motivo do cancelamento.' using errcode = '22023';
  end if;
  update estoque.pedidos_compra set status = 'Cancelado', motivo_cancelamento = btrim(_motivo),
    updated_at = now() where id = _id;
  update estoque.solicitacoes set status = 'Aberta', pedido_id = null, updated_at = now()
  where pedido_id = _id and status = 'Em compra';
end $$;

-- ---------- 7) Recebimento pela nota ----------
-- _nota: o mesmo JSON de importar_nota (0047); o fornecedor é o do pedido. Distribui o que entrou
-- de cada produto pelos itens do pedido com aquele produto, marca o status e cria a conta a pagar
-- "Fornecedor" com as parcelas do pedido (valor da nota; sem valor na nota, a soma das entradas).
create or replace function estoque.receber_pedido_compra(_pedido uuid, _nota jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p estoque.pedidos_compra; v_nota uuid; n estoque.notas; r record; it record;
  v_resto numeric; v_usa numeric; v_valor numeric; v_base date; v_qtd_parc integer;
  v_parcela numeric; v_soma numeric := 0; i integer; v_forn text;
begin
  perform estoque.exigir_movimentar();
  select * into p from estoque.pedidos_compra where id = _pedido for update;
  if not found then raise exception 'Pedido de compra não encontrado.' using errcode = 'P0002'; end if;
  if p.status not in ('Aprovado', 'Enviado', 'Recebido parcial') then
    raise exception 'O pedido % está %: só pedido aprovado ou enviado recebe nota.', p.numero, p.status
      using errcode = '22023';
  end if;
  v_nota := estoque.importar_nota(coalesce(_nota, '{}') || jsonb_build_object('fornecedor_id', p.fornecedor_id));
  update estoque.notas set pedido_id = _pedido where id = v_nota returning * into n;

  for r in select m.produto_id, sum(m.quantidade) as qtd, sum(m.quantidade * coalesce(m.valor_unitario, 0)) as valor
    from estoque.movimentos m where m.nota_id = v_nota group by m.produto_id loop
    v_resto := r.qtd;
    for it in select i2.id, i2.quantidade - i2.recebido as falta from estoque.pedidos_compra_itens i2
      where i2.pedido_id = _pedido and i2.produto_id = r.produto_id and i2.recebido < i2.quantidade
      order by i2.ordem loop
      exit when v_resto <= 0;
      v_usa := least(v_resto, it.falta);
      update estoque.pedidos_compra_itens set recebido = recebido + v_usa where id = it.id;
      v_resto := v_resto - v_usa;
    end loop;
    v_soma := v_soma + r.valor;
  end loop;

  update estoque.pedidos_compra set
    status = case when exists (select 1 from estoque.pedidos_compra_itens
      where pedido_id = _pedido and recebido < quantidade) then 'Recebido parcial' else 'Recebido' end,
    enviado_em = coalesce(enviado_em, now()),
    recebido_em = coalesce(recebido_em, now()), updated_at = now()
  where id = _pedido returning * into p;
  if p.status = 'Recebido' then
    update estoque.solicitacoes set status = 'Atendida', updated_at = now()
    where pedido_id = _pedido and status = 'Em compra';
  end if;

  -- Conta a pagar: parcelas iguais (a última fecha o centavo), vencimento = emissão + dias.
  v_valor := round(coalesce(n.valor_total, v_soma), 2);
  if v_valor > 0 then
    v_base := coalesce(n.emissao, (now() at time zone 'America/Sao_Paulo')::date);
    v_qtd_parc := cardinality(p.parcelas_dias);
    v_parcela := round(v_valor / v_qtd_parc, 2);
    for i in 1 .. v_qtd_parc loop
      insert into public.contas_pagar (categoria, descricao, vencimento, valor, cadastro_id, empresa_id,
        pedido_compra_id, nota_id, observacao)
      values ('Fornecedor',
        format('Pedido de compra nº %s · NF-e %s%s', p.numero, coalesce(n.numero, 's/n'),
          case when v_qtd_parc > 1 then format(' (%s/%s)', i, v_qtd_parc) else '' end),
        v_base + p.parcelas_dias[i],
        case when i = v_qtd_parc then v_valor - v_parcela * (v_qtd_parc - 1) else v_parcela end,
        p.fornecedor_id, p.empresa_id, _pedido, v_nota, 'Criada no recebimento do pedido de compra');
    end loop;
  end if;

  select nome into v_forn from public.cadastros where id = p.fornecedor_id;
  perform public.avisar(estoque.pessoas(array['financeiro']) || array[p.criado_por], 'compra_recebida',
    '/compras/' || _pedido, p.numero, v_forn,
    format('NF-e %s · %s', coalesce(n.numero, 's/n'),
      case when v_valor > 0 then 'conta a pagar de R$ ' || to_char(v_valor, 'FM999G999G990D00') || ' criada'
           else 'sem valor na nota' end));
  return v_nota;
end $$;

-- ---------- 8) Cotações ----------
create or replace function estoque.salvar_cotacao(_dados jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_forn uuid := nullif(_dados->>'fornecedor_id', '')::uuid;
begin
  perform estoque.exigir_movimentar();
  if not exists (select 1 from estoque.produtos where id = nullif(_dados->>'produto_id', '')::uuid) then
    raise exception 'Escolha o material.' using errcode = '22023';
  end if;
  if v_forn is null and coalesce(btrim(_dados->>'fornecedor_nome'), '') = '' then
    raise exception 'Escolha ou escreva o fornecedor.' using errcode = '22023';
  end if;
  if nullif(_dados->>'valor_unitario', '') is null or (_dados->>'valor_unitario')::numeric < 0 then
    raise exception 'Informe o valor.' using errcode = '22023';
  end if;
  insert into estoque.cotacoes (produto_id, fornecedor_id, fornecedor_nome, valor_unitario, prazo_dias,
    data, observacao, registrado_por_nome)
  values ((_dados->>'produto_id')::uuid, v_forn,
    case when v_forn is null then btrim(_dados->>'fornecedor_nome') end,
    (_dados->>'valor_unitario')::numeric, nullif(_dados->>'prazo_dias', '')::integer,
    coalesce(nullif(_dados->>'data', '')::date, (now() at time zone 'America/Sao_Paulo')::date),
    nullif(btrim(_dados->>'observacao'), ''), public.current_display_name())
  returning id into v_id;
  return v_id;
end $$;

create or replace function estoque.excluir_cotacao(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform estoque.exigir_movimentar();
  delete from estoque.cotacoes where id = _id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'estoque.abrir_solicitacao(jsonb)', 'estoque.cancelar_solicitacao(uuid, text)',
    'estoque.salvar_pedido_compra(uuid, jsonb)', 'estoque.enviar_pedido_aprovacao(uuid)',
    'estoque.decidir_pedido_compra(uuid, boolean, text)', 'estoque.marcar_pedido_enviado(uuid)',
    'estoque.cancelar_pedido_compra(uuid, text)', 'estoque.receber_pedido_compra(uuid, jsonb)',
    'estoque.salvar_cotacao(jsonb)', 'estoque.excluir_cotacao(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
