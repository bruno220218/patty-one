-- Combustível e pedágio no orçamento de Projetos Especiais (pedido de 04/12/2026).
--   * Cada veículo da empresa (producao_veiculos, tela Veículos) ganha o consumo em km por litro e
--     o combustível (Diesel, Gasolina ou Etanol). Quem cadastra veículos (Gestão e PCP) preenche.
--   * O preço do litro de cada combustível fica em orcamento_config (tela Custos do orçamento,
--     Gestão/Direção).
--   * Na camada Deslocamento do orçamento, a linha de combustível escolhe o veículo
--     (orcamentos_linhas.veiculo_id): R$/km = preço do litro ÷ km/L, calculado pelo banco a cada
--     salvamento; a quantidade é a distância (ida e volta).
--   * Pedágio entra no catálogo (grupo Deslocamento): quantidade de passagens × valor de cada uma.
--   * "Deslocamento caminhão/carro" (R$/km fixo) saem dos orçamentos novos (ficam inativos no
--     catálogo; a Gestão pode reativar). Orçamentos já feitos ficam como estão.
-- Depende de 0019, 0050 e 0052. Pode rodar mais de uma vez.

-- ---------- 1) Veículo: consumo e combustível ----------
alter table public.producao_veiculos
  add column if not exists km_por_litro numeric(6,2),
  add column if not exists combustivel text not null default 'Diesel';
alter table public.producao_veiculos drop constraint if exists producao_veiculos_km_por_litro_check;
alter table public.producao_veiculos add constraint producao_veiculos_km_por_litro_check
  check (km_por_litro is null or km_por_litro > 0);
alter table public.producao_veiculos drop constraint if exists producao_veiculos_combustivel_check;
alter table public.producao_veiculos add constraint producao_veiculos_combustivel_check
  check (combustivel in ('Diesel', 'Gasolina', 'Etanol'));

-- ---------- 2) Preço do litro ----------
alter table public.orcamento_config
  add column if not exists preco_diesel numeric(8,3) not null default 0,
  add column if not exists preco_gasolina numeric(8,3) not null default 0,
  add column if not exists preco_etanol numeric(8,3) not null default 0;
alter table public.orcamento_config drop constraint if exists orcamento_config_precos_combustivel_check;
alter table public.orcamento_config add constraint orcamento_config_precos_combustivel_check
  check (preco_diesel >= 0 and preco_gasolina >= 0 and preco_etanol >= 0);

-- R$ por km do veículo (null sem consumo cadastrado ou sem preço do combustível).
create or replace function public.custo_km_veiculo(_veiculo uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select round(case v.combustivel when 'Gasolina' then c.preco_gasolina
                                  when 'Etanol' then c.preco_etanol
                                  else c.preco_diesel end / v.km_por_litro, 4)
  from public.producao_veiculos v cross join public.orcamento_config c
  where v.id = _veiculo and v.km_por_litro > 0
    and case v.combustivel when 'Gasolina' then c.preco_gasolina
                           when 'Etanol' then c.preco_etanol
                           else c.preco_diesel end > 0
$$;
revoke execute on function public.custo_km_veiculo(uuid) from public, anon;
grant execute on function public.custo_km_veiculo(uuid) to authenticated, service_role;

-- ---------- 3) Catálogo: pedágio entra, R$/km fixo sai dos orçamentos novos ----------
-- Só na primeira vez (quando o pedágio entra): rodar de novo não desfaz uma reativação da Gestão.
with novo as (
  insert into public.orcamento_custos (grupo, nome, unidade, valor, dica, ordem) values
    ('Deslocamento', 'Pedágio', 'un', 0, 'Passagens (ida e volta) × valor de cada pedágio', 10)
  on conflict do nothing
  returning id
)
update public.orcamento_custos set ativo = false
where grupo = 'Deslocamento' and nome in ('Deslocamento caminhão', 'Deslocamento carro')
  and exists (select 1 from novo);

-- ---------- 4) Linha do orçamento com veículo ----------
alter table public.orcamentos_linhas
  add column if not exists veiculo_id uuid references public.producao_veiculos (id) on delete set null;

-- Igual à 0052, mais o veículo: a linha com veículo tem o R$/km calculado aqui.
create or replace function public.salvar_orcamento_pe(_id uuid, _dados jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orcamentos; v_sem text;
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
  if exists (select 1 from jsonb_array_elements(coalesce(_dados->'linhas', '[]')) l
    where coalesce(btrim(l->>'descricao'), '') = '') then
    raise exception 'Toda linha precisa de um material ou descrição.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(_dados->'linhas', '[]')) l
    where coalesce(nullif(l->>'quantidade', '')::numeric, 0) < 0
       or coalesce(nullif(l->>'valor_unitario', '')::numeric, 0) < 0) then
    raise exception 'Quantidade e valor não podem ser negativos.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(_dados->'linhas', '[]')) l
    where nullif(l->>'veiculo_id', '') is not null
      and not exists (select 1 from public.producao_veiculos v where v.id = (l->>'veiculo_id')::uuid)) then
    raise exception 'Veículo não encontrado.' using errcode = '22023';
  end if;
  select string_agg(distinct coalesce(nullif(v.apelido, ''), v.placa), ', ') into v_sem
  from jsonb_array_elements(coalesce(_dados->'linhas', '[]')) l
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
  if _dados ? 'linhas' then
    delete from public.orcamentos_linhas where orcamento_id = _id;
    insert into public.orcamentos_linhas (orcamento_id, secao, ordem, descricao, unidade, quantidade,
      valor_unitario, produto_id, custo_id, veiculo_id, observacao)
    select _id, x->>'secao', n::integer, btrim(x->>'descricao'),
      case when vei.id is not null then 'km' else coalesce(nullif(btrim(x->>'unidade'), ''), 'un') end,
      coalesce(nullif(x->>'quantidade', '')::numeric, 0),
      case when vei.id is not null then coalesce(public.custo_km_veiculo(vei.id), 0)
           else coalesce(nullif(x->>'valor_unitario', '')::numeric, 0) end,
      (select p.id from estoque.produtos p where p.id = nullif(x->>'produto_id', '')::uuid),
      (select c.id from public.orcamento_custos c where c.id = nullif(x->>'custo_id', '')::uuid),
      vei.id,
      nullif(btrim(x->>'observacao'), '')
    from jsonb_array_elements(_dados->'linhas') with ordinality t(x, n)
    left join public.producao_veiculos vei on vei.id = nullif(x->>'veiculo_id', '')::uuid;
  end if;
end $$;

notify pgrst, 'reload schema';
