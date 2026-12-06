-- "Já foi feita" no Quadro da semana: a gestão/PCP tira da lista "A programar" uma liberação
-- aprovada que já foi executada (as antigas, aprovadas com Projeto, que nunca terão serviço
-- programado). Fica numa tabela à parte (não mexe na liberação nem passa pelos gatilhos dela),
-- com quem marcou e quando; "Desfazer" apaga a marca.
-- Depende de 0062. Pode rodar mais de uma vez.

create table if not exists public.liberacoes_programacao_dispensadas (
  liberacao_id uuid primary key references public.liberacoes (id) on delete cascade,
  dispensada_por uuid default auth.uid() references auth.users (id) on delete set null,
  dispensada_por_nome text not null default '',
  dispensada_em timestamptz not null default now()
);
alter table public.liberacoes_programacao_dispensadas enable row level security;
revoke all on public.liberacoes_programacao_dispensadas from public, anon, authenticated;
grant select on public.liberacoes_programacao_dispensadas to authenticated;
grant all on public.liberacoes_programacao_dispensadas to service_role;
drop policy if exists equipe_le on public.liberacoes_programacao_dispensadas;
create policy equipe_le on public.liberacoes_programacao_dispensadas for select to authenticated
  using (public.is_team_member(auth.uid()));

create or replace function public.dispensar_liberacao_programacao(_liberacao uuid, _desfazer boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_gerir_operacao(auth.uid()) then
    raise exception 'Só Gestão e PCP mexem na programação' using errcode = '42501';
  end if;
  if _desfazer then
    delete from public.liberacoes_programacao_dispensadas where liberacao_id = _liberacao;
    return;
  end if;
  if not exists (select 1 from public.liberacoes where id = _liberacao and status = 'aprovada') then
    raise exception 'Liberação aprovada não encontrada';
  end if;
  insert into public.liberacoes_programacao_dispensadas (liberacao_id, dispensada_por, dispensada_por_nome)
  values (_liberacao, auth.uid(), public.current_display_name())
  on conflict (liberacao_id) do nothing;
end;
$$;
revoke execute on function public.dispensar_liberacao_programacao(uuid, boolean) from public, anon;
grant execute on function public.dispensar_liberacao_programacao(uuid, boolean) to authenticated;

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
     and not exists (select 1 from public.liberacoes_programacao_dispensadas d where d.liberacao_id = l.id)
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
