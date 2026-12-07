-- Mídia OOH: a venda marca a ocupação do ponto (decisões de 04/12/2026 em
-- docs/midia-venda-ocupacao.md).
--   * O item "Mídia OOH" aponta para o ponto do cadastro (vendas_itens.ponto_id). Outdoor é
--     vendido por bi-semanas do calendário oficial (vendas_itens.bissemanas = ano*100+número; as
--     datas do item saem do calendário); Front-light, Painel de LED e Empena por datas (de/até).
--   * A ocupação de uma venda não é gravada: sai da situação dela (venda_ocupa):
--       proposta Enviada dentro da validade (ou Aprovada ainda sem pedido) = Reservado;
--       pedido que não está Cancelado = Ocupado; Rascunho, Recusada, Cancelado e proposta vencida
--       não ocupam. Por isso Recusar, Cancelar ou passar a validade liberam sozinhos.
--   * Ocupado bloqueia (outro pedido, ou marcação à mão "Ocupado"); Reservado por outra proposta
--     só avisa (a tela mostra) e o primeiro pedido ganha. Checado no gatilho do item e quando a
--     venda volta de Cancelado/Recusada.
--   * A marcação à mão no Mapeamento continua (permuta, uso interno, venda antiga), mas não muda
--     uma bi-semana ocupada por um pedido.
--   * v_ocupacao_midia junta as duas (uma linha por ponto + bi-semana, Ocupado antes de
--     Reservado), dizendo de qual venda veio; v_ocupacao_vendas lista as vendas uma a uma.
--   * gerar_avisos_midia() (pg_cron diário e quando o app abre): reserva vencendo em até 2 dias
--     (avisa quem fez a proposta) e corte da colagem: a liberação precisa sair 5 dias antes do
--     início da bi-semana; 48 h antes do corte (7 dias antes) avisa o Comercial do pedido sem
--     liberação.
-- Os itens antigos (ponto em texto livre) continuam iguais e não ocupam. Pode rodar mais de uma vez.

-- ---------- 1) Colunas ----------
alter table public.vendas_itens
  add column if not exists ponto_id uuid references public.pontos_midia (id) on delete restrict,
  add column if not exists bissemanas integer[];
create index if not exists vendas_itens_ponto_idx on public.vendas_itens (ponto_id) where ponto_id is not null;

-- Outdoor é por bi-semana; os outros tipos, por datas.
create or replace function public.ponto_por_bissemana(p_ponto uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select lower(t.nome) = 'outdoor' from public.pontos_midia p
    join public.tipos_midia t on t.id = p.tipo_id where p.id = p_ponto), false)
$$;
revoke all on function public.ponto_por_bissemana(uuid) from public, anon;
grant execute on function public.ponto_por_bissemana(uuid) to authenticated, service_role;

-- ---------- 2) O que uma venda ocupa ----------
create or replace function public.venda_ocupa(p_venda uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when v.tipo = 'pedido' and v.status <> 'Cancelado' then 'Ocupado'
    when v.tipo = 'proposta' and v.status = 'Enviada'
      and (v.validade is null or v.validade >= (now() at time zone 'America/Sao_Paulo')::date)
      then 'Reservado'
    when v.tipo = 'proposta' and v.status = 'Aprovada'
      and not exists (select 1 from public.vendas p where p.proposta_id = v.id) then 'Reservado'
  end
  from public.vendas v where v.id = p_venda
$$;
revoke all on function public.venda_ocupa(uuid) from public, anon;
grant execute on function public.venda_ocupa(uuid) to authenticated, service_role;

-- Every sale item on a registered point, one row per bi-week it touches (Outdoor: the chosen ones;
-- the others: every bi-week their dates cross), with its own dates.
create or replace view public.v_ocupacao_vendas as
select i.id as item_id, i.venda_id, v.tipo as venda_tipo, v.numero as venda_numero,
  v.proposta_id, c.nome as cliente, i.ponto_id, b.ano, b.numero as bissemana,
  coalesce(case when i.bissemanas is not null then b.inicio end, i.periodo_inicio) as inicio,
  coalesce(case when i.bissemanas is not null then b.fim end, i.periodo_fim) as fim,
  i.bissemanas is not null as por_bissemana,
  public.venda_ocupa(v.id) as status
from public.vendas_itens i
join public.vendas v on v.id = i.venda_id
join public.cadastros c on c.id = v.cadastro_id
join public.calendario_bissemanas b on
  case when i.bissemanas is not null then (b.ano * 100 + b.numero) = any (i.bissemanas)
       else b.inicio <= i.periodo_fim and b.fim >= i.periodo_inicio end
where i.ponto_id is not null and public.venda_ocupa(v.id) is not null
  and public.is_team_member(auth.uid());

-- One row per point + bi-week: Ocupado before Reservado; between equals, the sale before the hand.
create or replace view public.v_ocupacao_midia as
select distinct on (x.ponto_id, x.ano, x.bissemana)
  x.ponto_id, x.ano, x.bissemana, x.status, x.cliente, x.origem, x.venda_id, x.venda_tipo,
  x.venda_numero,
  count(*) over (partition by x.ponto_id, x.ano, x.bissemana) - 1 as outras
from (
  select o.ponto_id, o.ano, o.bissemana, o.status, o.cliente, 'manual'::text as origem,
    null::uuid as venda_id, null::text as venda_tipo, null::integer as venda_numero
  from public.pontos_ocupacao o
  union all
  select ov.ponto_id, ov.ano, ov.bissemana, ov.status, ov.cliente, 'venda', ov.venda_id,
    ov.venda_tipo, ov.venda_numero
  from public.v_ocupacao_vendas ov
) x
where public.is_team_member(auth.uid())
order by x.ponto_id, x.ano, x.bissemana, (x.status = 'Ocupado') desc, (x.origem = 'venda') desc,
  x.venda_numero;

revoke all on public.v_ocupacao_vendas, public.v_ocupacao_midia from public, anon;
grant select on public.v_ocupacao_vendas, public.v_ocupacao_midia to authenticated, service_role;

-- ---------- 3) Conflito ----------
-- What blocks this sale item: other pedidos (Ocupado) on the same point — same bi-week for
-- Outdoor, overlapping dates for the others — and hand-marked "Ocupado" bi-weeks. The sale's own
-- proposta/pedido pair doesn't count.
create or replace function public.ocupacao_bloqueante(p_ponto uuid, p_bissemanas integer[],
  p_inicio date, p_fim date, p_venda uuid)
returns table (descricao text) language sql stable security definer set search_path = public as $$
  with minha as (
    select v.id, v.proposta_id,
      (select p.id from public.vendas p where p.proposta_id = v.id) as pedido_id
    from public.vendas v where v.id = p_venda
  )
  select format('%s nº %s (%s)', case when v.tipo = 'pedido' then 'pedido' else 'proposta' end,
    v.numero, c.nome)
  from public.vendas_itens i
  join public.vendas v on v.id = i.venda_id
  join public.cadastros c on c.id = v.cadastro_id
  cross join minha
  where i.ponto_id = p_ponto and public.venda_ocupa(v.id) = 'Ocupado'
    and v.id <> minha.id and v.id is distinct from minha.proposta_id
    and v.id is distinct from minha.pedido_id
    and (case when p_bissemanas is not null and i.bissemanas is not null
           then i.bissemanas && p_bissemanas
           else i.periodo_inicio <= p_fim and i.periodo_fim >= p_inicio end)
  union all
  select format('marcado à mão como Ocupado na bi-semana %s/%s%s', o.bissemana, o.ano,
    coalesce(' (' || o.cliente || ')', ''))
  from public.pontos_ocupacao o
  join public.calendario_bissemanas b on b.ano = o.ano and b.numero = o.bissemana
  where o.ponto_id = p_ponto and o.status = 'Ocupado'
    and (case when p_bissemanas is not null then (o.ano * 100 + o.bissemana) = any (p_bissemanas)
         else b.inicio <= p_fim and b.fim >= p_inicio end)
$$;
revoke all on function public.ocupacao_bloqueante(uuid, integer[], date, date, uuid) from public, anon, authenticated;

create or replace function public.exigir_ponto_livre(p_item public.vendas_itens)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_conflito text; v_ponto text;
begin
  select descricao into v_conflito from public.ocupacao_bloqueante(p_item.ponto_id,
    p_item.bissemanas, p_item.periodo_inicio, p_item.periodo_fim, p_item.venda_id) limit 1;
  if v_conflito is not null then
    select coalesce(codigo || ' — ', '') || nome into v_ponto from public.pontos_midia where id = p_item.ponto_id;
    raise exception 'O ponto % já está ocupado nesse período: %.', v_ponto, v_conflito
      using errcode = '23P01';
  end if;
end $$;
revoke all on function public.exigir_ponto_livre(public.vendas_itens) from public, anon, authenticated;

-- ---------- 4) Gatilhos ----------
create or replace function public.vendas_itens_midia()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record; v public.vendas;
begin
  if new.categoria is distinct from 'Mídia OOH' or new.ponto_id is null then
    new.ponto_id := case when new.categoria = 'Mídia OOH' then new.ponto_id end;
    new.bissemanas := null;
    return new;
  end if;
  select pm.codigo, pm.nome, public.ponto_por_bissemana(pm.id) as por_bissemana into p
  from public.pontos_midia pm where pm.id = new.ponto_id;
  if not found then raise exception 'Ponto não encontrado.' using errcode = '22023'; end if;
  new.ponto := coalesce(p.codigo || ' — ', '') || p.nome;
  if p.por_bissemana then
    new.bissemanas := array(select distinct x from unnest(coalesce(new.bissemanas, '{}')) x order by x);
    if cardinality(new.bissemanas) = 0 then
      raise exception 'Escolha as bi-semanas do ponto %.', new.ponto using errcode = '22023';
    end if;
    if exists (select 1 from unnest(new.bissemanas) x where not exists (
      select 1 from public.calendario_bissemanas b where b.ano * 100 + b.numero = x)) then
      raise exception 'Bi-semana fora do calendário oficial.' using errcode = '22023';
    end if;
    select min(b.inicio), max(b.fim) into new.periodo_inicio, new.periodo_fim
    from public.calendario_bissemanas b where (b.ano * 100 + b.numero) = any (new.bissemanas);
  else
    new.bissemanas := null;
    if new.periodo_inicio is null or new.periodo_fim is null then
      raise exception 'Informe o período (de/até) do ponto %.', new.ponto using errcode = '22023';
    end if;
  end if;
  select * into v from public.vendas where id = new.venda_id;
  if v.status not in ('Recusada', 'Cancelado') then
    perform public.exigir_ponto_livre(new);
  end if;
  return new;
end $$;
drop trigger if exists vendas_itens_midia on public.vendas_itens;
create trigger vendas_itens_midia before insert or update on public.vendas_itens
  for each row execute function public.vendas_itens_midia();

-- A sale coming back from Recusada/Cancelado takes its points again: check them.
create or replace function public.vendas_volta_ocupa()
returns trigger language plpgsql security definer set search_path = public as $$
declare it public.vendas_itens;
begin
  if old.status in ('Recusada', 'Cancelado') and new.status not in ('Recusada', 'Cancelado') then
    for it in select * from public.vendas_itens where venda_id = new.id and ponto_id is not null loop
      perform public.exigir_ponto_livre(it);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists vendas_volta_ocupa on public.vendas;
create trigger vendas_volta_ocupa after update of status on public.vendas
  for each row execute function public.vendas_volta_ocupa();

-- ---------- 5) salvar_venda e converter_proposta levam ponto_id e bissemanas ----------
-- Igual à 0051, mais as duas colunas no item.
create or replace function public.salvar_venda(dados jsonb, venda_uuid uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_tipo text;
  item jsonb;
  i integer := 0;
  v_item uuid;
  v_mantidos uuid[] := '{}';
  v_antes jsonb;
  v_bis integer[];
begin
  if venda_uuid is null and not public.can_vender(auth.uid()) then
    raise exception 'Só comercial e gestão criam propostas e pedidos' using errcode = '42501';
  end if;
  if venda_uuid is not null and not public.pode_editar_venda(auth.uid(), venda_uuid) then
    raise exception 'Só comercial e gestão alteram propostas e pedidos (Projetos, só o orçamento em andamento)'
      using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(dados->'itens', '[]'::jsonb)) = 0 then
    raise exception 'Inclua pelo menos um item';
  end if;
  if venda_uuid is null then
    insert into public.vendas (tipo, empresa_id, cadastro_id, vendedor, status, validade,
      condicoes_pagamento, observacao, desconto)
    values (dados->>'tipo', (dados->>'empresa_id')::uuid, (dados->>'cadastro_id')::uuid,
      nullif(btrim(dados->>'vendedor'), ''), dados->>'status', nullif(dados->>'validade', '')::date,
      nullif(btrim(dados->>'condicoes_pagamento'), ''), nullif(btrim(dados->>'observacao'), ''),
      coalesce((dados->>'desconto')::numeric, 0))
    returning id into v_id;
  else
    select tipo into v_tipo from public.vendas where id = venda_uuid for update;
    if not found then raise exception 'Documento não encontrado'; end if;
    if exists (select 1 from public.liberacoes where venda_id = venda_uuid) then
      v_antes := public.foto_pedido(venda_uuid);
    end if;
    update public.vendas set
      empresa_id = (dados->>'empresa_id')::uuid,
      cadastro_id = (dados->>'cadastro_id')::uuid,
      vendedor = nullif(btrim(dados->>'vendedor'), ''),
      status = dados->>'status',
      validade = case when v_tipo = 'proposta' then nullif(dados->>'validade', '')::date end,
      condicoes_pagamento = nullif(btrim(dados->>'condicoes_pagamento'), ''),
      observacao = nullif(btrim(dados->>'observacao'), ''),
      desconto = coalesce((dados->>'desconto')::numeric, 0)
    where id = venda_uuid
    returning id into v_id;

    select coalesce(array_agg(distinct vi.id), '{}') into v_mantidos
      from jsonb_array_elements(dados->'itens') e
      join public.vendas_itens vi
        on vi.venda_id = v_id
       and vi.id::text = nullif(e->>'id', '');
    delete from public.vendas_itens where venda_id = v_id and not (id = any (v_mantidos));
  end if;

  for item in select * from jsonb_array_elements(dados->'itens') loop
    i := i + 1;
    if coalesce(btrim(item->>'descricao'), '') = '' then
      raise exception 'Item % sem descrição', i;
    end if;
    v_bis := case when jsonb_typeof(item->'bissemanas') = 'array'
      then array(select (x)::integer from jsonb_array_elements_text(item->'bissemanas') x) end;
    v_item := null;
    if (nullif(item->>'id', '') is not null) and (item->>'id')::text = any (v_mantidos::text[]) then
      v_item := (item->>'id')::uuid;
      v_mantidos := array_remove(v_mantidos, v_item);
    end if;
    if v_item is not null then
      update public.vendas_itens set
        ordem = i,
        categoria = item->>'categoria',
        descricao = btrim(item->>'descricao'),
        ponto = nullif(btrim(item->>'ponto'), ''),
        ponto_id = nullif(item->>'ponto_id', '')::uuid,
        bissemanas = v_bis,
        periodo_inicio = nullif(item->>'periodo_inicio', '')::date,
        periodo_fim = nullif(item->>'periodo_fim', '')::date,
        quantidade = coalesce((item->>'quantidade')::numeric, 1),
        valor_unitario = coalesce((item->>'valor_unitario')::numeric, 0),
        desconto = coalesce((item->>'desconto')::numeric, 0)
      where id = v_item;
    else
      insert into public.vendas_itens (venda_id, ordem, categoria, descricao, ponto, ponto_id,
        bissemanas, periodo_inicio, periodo_fim, quantidade, valor_unitario, desconto)
      values (v_id, i, item->>'categoria', btrim(item->>'descricao'), nullif(btrim(item->>'ponto'), ''),
        nullif(item->>'ponto_id', '')::uuid, v_bis,
        nullif(item->>'periodo_inicio', '')::date, nullif(item->>'periodo_fim', '')::date,
        coalesce((item->>'quantidade')::numeric, 1), coalesce((item->>'valor_unitario')::numeric, 0),
        coalesce((item->>'desconto')::numeric, 0));
    end if;
  end loop;

  if v_antes is not null then
    perform public.registrar_alteracao_pedido(v_id, v_antes);
  end if;
  return v_id;
end;
$$;
revoke all on function public.salvar_venda(jsonb, uuid) from public, anon;
grant execute on function public.salvar_venda(jsonb, uuid) to authenticated;

-- Igual à 0048, mais as duas colunas.
create or replace function public.converter_proposta(proposta_uuid uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  p public.vendas;
  novo uuid;
begin
  if not public.can_vender(auth.uid()) then
    raise exception 'Só comercial e gestão geram pedidos' using errcode = '42501';
  end if;
  select * into p from public.vendas where id = proposta_uuid and tipo = 'proposta' for update;
  if p.id is null then raise exception 'Proposta não encontrada'; end if;
  if p.status = 'Recusada' then raise exception 'Proposta recusada não pode virar pedido'; end if;
  if exists (select 1 from public.vendas where proposta_id = p.id) then
    raise exception 'Esta proposta já gerou um pedido';
  end if;
  insert into public.vendas (tipo, empresa_id, cadastro_id, vendedor, status, condicoes_pagamento,
    observacao, desconto, proposta_id)
  values ('pedido', p.empresa_id, p.cadastro_id, p.vendedor, 'Aberto', p.condicoes_pagamento,
    p.observacao, p.desconto, p.id)
  returning id into novo;
  insert into public.vendas_itens (venda_id, ordem, categoria, descricao, ponto, ponto_id, bissemanas,
    periodo_inicio, periodo_fim, quantidade, valor_unitario, desconto)
  select novo, ordem, categoria, descricao, ponto, ponto_id, bissemanas, periodo_inicio, periodo_fim,
    quantidade, valor_unitario, desconto
  from public.vendas_itens where venda_id = p.id order by ordem;
  update public.vendas set status = 'Aprovada' where id = p.id;
  perform estoque.copiar_lista_proposta(novo);
  return novo;
end;
$$;
revoke all on function public.converter_proposta(uuid) from public, anon;
grant execute on function public.converter_proposta(uuid) to authenticated;

-- The Colagem order (0042) finds the point by the item text; the item now reads "CÓDIGO — Nome".
create or replace function public.ponto_do_texto(p_texto text)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select case when count(*) = 1 then (array_agg(id))[1] end
  from public.pontos_midia
  where nullif(btrim(p_texto), '') is not null
    and (lower(btrim(codigo)) = lower(btrim(p_texto)) or lower(btrim(nome)) = lower(btrim(p_texto))
      or lower(btrim(p_texto)) = lower(btrim(codigo) || ' — ' || btrim(nome)));
$$;
revoke all on function public.ponto_do_texto(text) from public, anon, authenticated;

-- ---------- 6) Marcação à mão não mexe no que um pedido ocupa ----------
-- Igual à 0022, mais a trava.
create or replace function public.marcar_ocupacao(p_ponto uuid, p_ano integer, p_bissemana integer,
  p_status text, p_cliente text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_nome text; v_pedido integer;
begin
  if not public.can_marcar_ocupacao(auth.uid()) then
    raise exception 'Só Comercial e Gestão reservam ou ocupam bi-semanas' using errcode = '42501';
  end if;
  if p_status not in ('Livre', 'Reservado', 'Ocupado') then
    raise exception 'Situação inválida';
  end if;
  if not exists (select 1 from public.calendario_bissemanas where ano = p_ano and numero = p_bissemana) then
    raise exception 'Bi-semana fora do calendário';
  end if;
  if not exists (select 1 from public.pontos_midia where id = p_ponto) then
    raise exception 'Ponto não encontrado';
  end if;
  select ov.venda_numero into v_pedido from public.v_ocupacao_vendas ov
  where ov.ponto_id = p_ponto and ov.ano = p_ano and ov.bissemana = p_bissemana
    and ov.status = 'Ocupado' limit 1;
  if v_pedido is not null then
    raise exception 'Esta bi-semana está ocupada pelo pedido nº %: mude pela venda.', v_pedido
      using errcode = '23514';
  end if;
  if p_status = 'Livre' then
    delete from public.pontos_ocupacao where ponto_id = p_ponto and ano = p_ano and bissemana = p_bissemana;
    return 'Livre';
  end if;
  select display_name into v_nome from public.profiles where id = auth.uid();
  insert into public.pontos_ocupacao (ponto_id, ano, bissemana, status, cliente, updated_by, updated_by_nome)
  values (p_ponto, p_ano, p_bissemana, p_status, nullif(btrim(p_cliente), ''), auth.uid(), v_nome)
  on conflict (ponto_id, ano, bissemana) do update set
    status = excluded.status,
    cliente = coalesce(excluded.cliente, public.pontos_ocupacao.cliente),
    updated_by = excluded.updated_by,
    updated_by_nome = excluded.updated_by_nome;
  return p_status;
end;
$$;
revoke all on function public.marcar_ocupacao(uuid, integer, integer, text, text) from public, anon;
grant execute on function public.marcar_ocupacao(uuid, integer, integer, text, text) to authenticated;

-- ---------- 7) Avisos: reserva vencendo e corte da colagem ----------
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
                  'compra_recebida',
                  'midia_reserva_vencendo', 'midia_corte'));

create table if not exists public.midia_avisos (
  venda_id uuid not null references public.vendas (id) on delete cascade,
  tipo text not null,
  referencia date not null,
  created_at timestamptz not null default now(),
  primary key (venda_id, tipo, referencia)
);
alter table public.midia_avisos enable row level security;
revoke all on public.midia_avisos from public, anon, authenticated;

create or replace function public.gerar_avisos_midia(p_hoje date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  hoje date := coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date);
  r record; n integer := 0;
begin
  -- Reserva vencendo: proposta Enviada com ponto do cadastro e validade em até 2 dias.
  for r in
    select v.id, v.numero, v.validade, v.created_by, c.nome as cliente
    from public.vendas v join public.cadastros c on c.id = v.cadastro_id
    where v.tipo = 'proposta' and v.status = 'Enviada' and v.validade between hoje and hoje + 2
      and exists (select 1 from public.vendas_itens i where i.venda_id = v.id and i.ponto_id is not null)
  loop
    insert into public.midia_avisos (venda_id, tipo, referencia) values (r.id, 'reserva', r.validade)
    on conflict do nothing;
    if found then
      perform public.avisar(array[r.created_by], 'midia_reserva_vencendo', '/comercial/' || r.id,
        r.numero, r.cliente, format('A reserva dos pontos cai depois de %s se não virar pedido',
          to_char(r.validade, 'DD/MM')));
      n := n + 1;
    end if;
  end loop;

  -- Corte da colagem: Outdoor de um pedido sem liberação, bi-semana começando em 5 a 7 dias.
  for r in
    select distinct on (v.id, b.inicio) v.id, v.numero, v.created_by, p.created_by as proposta_por,
      c.nome as cliente, b.inicio, b.numero as bissemana, b.ano
    from public.vendas v
    join public.cadastros c on c.id = v.cadastro_id
    left join public.vendas p on p.id = v.proposta_id
    join public.vendas_itens i on i.venda_id = v.id and i.bissemanas is not null
    join public.calendario_bissemanas b on (b.ano * 100 + b.numero) = any (i.bissemanas)
    where v.tipo = 'pedido' and v.status not in ('Cancelado', 'Concluído')
      and b.inicio between hoje + 5 and hoje + 7
      and not exists (select 1 from public.liberacoes l where l.venda_id = v.id)
    order by v.id, b.inicio
  loop
    insert into public.midia_avisos (venda_id, tipo, referencia) values (r.id, 'corte', r.inicio)
    on conflict do nothing;
    if found then
      perform public.avisar(array[r.created_by, r.proposta_por], 'midia_corte', '/comercial/' || r.id,
        r.numero, r.cliente, format('A colagem começa em %s: a liberação precisa sair até %s',
          to_char(r.inicio, 'DD/MM'), to_char(r.inicio - 5, 'DD/MM')));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.gerar_avisos_midia(date) from public, anon;
grant execute on function public.gerar_avisos_midia(date) to authenticated, service_role;

-- Todo dia às 7h (Brasília) quando o pg_cron estiver ligado; senão, quando alguém abre o app.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'avisos-midia';
  perform cron.schedule('avisos-midia', '0 10 * * *', 'select public.gerar_avisos_midia()');
exception when others then
  raise notice 'pg_cron indisponível (%): os avisos saem quando alguém abre o app.', sqlerrm;
end $$;

notify pgrst, 'reload schema';
