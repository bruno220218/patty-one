-- Liberações aprovadas na programação (Quadro da semana / pipeline):
--   * programacao_servicos.liberacao_id: o serviço programado direto de uma liberação aprovada
--     que não gerou ordens de produção (as antigas, aprovadas com Projeto).
--   * salvar_programacao_lote grava liberacao_id ao criar; ao atualizar, mantém o que já tinha
--     quando a linha não manda (a grade do dia não conhece o campo).
--   * liberacoes_a_programar(): aprovadas sem ordem, sem serviço programado e cujo projeto não
--     está com todas as tarefas concluídas (as com pedido entram pelas ordens de produção).
-- Depende de 0006, 0019 e 0036. Pode rodar mais de uma vez.

alter table public.programacao_servicos
  add column if not exists liberacao_id uuid references public.liberacoes (id) on delete set null;
create index if not exists programacao_servicos_liberacao_idx
  on public.programacao_servicos (liberacao_id) where liberacao_id is not null;

create or replace function public.salvar_programacao_lote(linhas jsonb, excluir uuid[] default '{}')
returns integer language plpgsql security invoker set search_path = public as $$
declare
  l jsonb; v_id uuid; v_data date; v_n integer := 0; v_pos integer := 0;
begin
  if not public.can_gerir_operacao(auth.uid()) then
    raise exception 'Só Gestão e PCP lançam a programação' using errcode = '42501';
  end if;
  if coalesce(array_length(excluir, 1), 0) > 0 then
    delete from public.programacao_servicos where id = any (excluir);
  end if;
  for l in select * from jsonb_array_elements(coalesce(linhas, '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    if nullif(l->>'data', '') is null then raise exception 'Linha %: informe a data', v_pos; end if;
    if btrim(coalesce(l->>'setor', '')) = '' then raise exception 'Linha %: informe o setor', v_pos; end if;
    if btrim(coalesce(l->>'servico', '')) = '' then raise exception 'Linha %: informe o serviço', v_pos; end if;
    v_data := (l->>'data')::date;
    v_id := nullif(l->>'id', '')::uuid;
    if v_id is null then
      insert into public.programacao_servicos (data, data_original, setor, cadastro_id, cliente, produto, servico,
        detalhamento, ponto_id, local, quantidade, equipe_id, lider_id, veiculo_id, ordem_id, hora_inicio, hora_fim,
        status, observacao, posicao, conflito_confirmado, created_by, liberacao_id)
      values (v_data, v_data, l->>'setor', nullif(l->>'cadastro_id', '')::uuid, nullif(btrim(l->>'cliente'), ''),
        nullif(btrim(l->>'produto'), ''), btrim(l->>'servico'), nullif(btrim(l->>'detalhamento'), ''),
        nullif(l->>'ponto_id', '')::uuid, nullif(btrim(l->>'local'), ''),
        coalesce(nullif(l->>'quantidade', '')::numeric, 1), nullif(l->>'equipe_id', '')::uuid,
        nullif(l->>'lider_id', '')::uuid, nullif(l->>'veiculo_id', '')::uuid, nullif(l->>'ordem_id', '')::uuid,
        nullif(l->>'hora_inicio', '')::time, nullif(l->>'hora_fim', '')::time,
        coalesce(nullif(l->>'status', ''), 'Programado'), nullif(btrim(l->>'observacao'), ''),
        coalesce(nullif(l->>'posicao', '')::int, v_pos), coalesce((l->>'conflito_confirmado')::boolean, false), auth.uid(),
        nullif(l->>'liberacao_id', '')::uuid)
      returning id into v_id;
    else
      update public.programacao_servicos set
        reagendamentos = reagendamentos + case when data <> v_data then 1 else 0 end,
        data = v_data, setor = l->>'setor', cadastro_id = nullif(l->>'cadastro_id', '')::uuid,
        cliente = nullif(btrim(l->>'cliente'), ''), produto = nullif(btrim(l->>'produto'), ''),
        servico = btrim(l->>'servico'), detalhamento = nullif(btrim(l->>'detalhamento'), ''),
        ponto_id = nullif(l->>'ponto_id', '')::uuid, local = nullif(btrim(l->>'local'), ''),
        quantidade = coalesce(nullif(l->>'quantidade', '')::numeric, 1), equipe_id = nullif(l->>'equipe_id', '')::uuid,
        lider_id = nullif(l->>'lider_id', '')::uuid, veiculo_id = nullif(l->>'veiculo_id', '')::uuid,
        ordem_id = nullif(l->>'ordem_id', '')::uuid, hora_inicio = nullif(l->>'hora_inicio', '')::time,
        hora_fim = nullif(l->>'hora_fim', '')::time, status = coalesce(nullif(l->>'status', ''), 'Programado'),
        observacao = nullif(btrim(l->>'observacao'), ''), posicao = coalesce(nullif(l->>'posicao', '')::int, v_pos),
        conflito_confirmado = coalesce((l->>'conflito_confirmado')::boolean, false),
        liberacao_id = coalesce(nullif(l->>'liberacao_id', '')::uuid, liberacao_id)
      where id = v_id;
      if not found then raise exception 'Linha %: serviço não encontrado', v_pos; end if;
      delete from public.programacao_servicos_ajudantes where servico_id = v_id;
    end if;
    insert into public.programacao_servicos_ajudantes (servico_id, colaborador_id)
    select distinct v_id, value::uuid from jsonb_array_elements_text(coalesce(l->'ajudantes', '[]'::jsonb))
    where value::uuid is distinct from nullif(l->>'lider_id', '')::uuid;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.salvar_programacao_lote(jsonb, uuid[]) from public, anon;
grant execute on function public.salvar_programacao_lote(jsonb, uuid[]) to authenticated;

create or replace function public.liberacoes_a_programar()
returns table (
  id uuid, numero integer, modelo text, cliente text, cadastro_id uuid, endereco text,
  data_entrega date, horario_instalacao text, observacoes text, servicos text, aprovada_em timestamptz
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.numero, l.modelo, l.cliente, l.cadastro_id, l.endereco, l.data_entrega,
         l.horario_instalacao, l.observacoes,
         (select string_agg(btrim(i.servico), ' · ' order by i.position)
            from public.liberacao_itens i
           where i.liberacao_id = l.id and btrim(i.servico) <> ''),
         l.decidido_em
    from public.liberacoes l
   where l.status = 'aprovada'
     and not exists (select 1 from public.ordens_producao o where o.liberacao_id = l.id)
     and not exists (select 1 from public.programacao_servicos s where s.liberacao_id = l.id)
     and not (
       l.project_id is not null
       and exists (select 1 from public.project_tasks t where t.project_id = l.project_id)
       and not exists (select 1 from public.project_tasks t
                        where t.project_id = l.project_id and t.completed_at is null)
     )
   order by l.data_entrega nulls last, l.numero
   limit 500
$$;
revoke execute on function public.liberacoes_a_programar() from public, anon;
grant execute on function public.liberacoes_a_programar() to authenticated;
