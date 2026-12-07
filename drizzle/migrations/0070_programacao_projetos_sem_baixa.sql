-- Programação de serviços ↔ Projetos do PCP, e serviço sem baixa que segue na programação.
--
--   1) Liberação → projeto: quando o último serviço aberto de uma liberação fica Concluído, ou a
--      liberação é marcada "Já foi feita" na lista A programar, todas as tarefas do projeto dela
--      (liberacoes.project_id) são marcadas como feitas e ele vai para Concluído. "Desfazer" no
--      "Já foi feita" desmarca as tarefas que ele marcou.
--   2) Projeto → programação: quando o projeto fica com todas as tarefas feitas, os serviços abertos
--      (Programado, Em andamento, Aguardando equipe) das liberações dele ficam Concluído. Quando uma
--      tarefa é desmarcada, a liberação volta para A programar (sai a marca "Já foi feita" e os
--      serviços já concluídos deixam de segurá-la fora da lista).
--   3) seguir_servicos_sem_baixa(): serviço de dia que passou ainda Programado/Em andamento fica
--      "Não realizado" (seguiu = true, com a observação) e ganha uma cópia para hoje (domingo vai
--      para segunda) com a mesma equipe, pessoas e situação (continuacao_de aponta o original). Não
--      copia quando o mesmo serviço já está num dia seguinte (os dias de um período). Roda todo
--      dia às 3h05 (Brasília) pelo pg_cron, e sempre que a Programação abre.
-- O aviso de tarefa concluída aos gestores não sai para as tarefas marcadas por aqui.
-- Depende de 0007, 0019, 0062 e 0063. Pode rodar mais de uma vez.

alter table public.programacao_servicos
  add column if not exists continuacao_de uuid references public.programacao_servicos (id) on delete set null,
  add column if not exists seguiu boolean not null default false;
create index if not exists programacao_servicos_continuacao_idx
  on public.programacao_servicos (continuacao_de) where continuacao_de is not null;

-- ---------- Aviso de tarefa concluída: não sai quando a programação conclui o projeto ----------
create or replace function public.notify_task_completed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _actor_name   text;
  _project_name text;
begin
  if old.completed_at is not null or new.completed_at is null then
    return new;
  end if;
  if coalesce(current_setting('patty.sync_projeto', true), '') = 'on' then
    return new;
  end if;

  select coalesce(nullif(new.completed_by_name, ''), p.display_name, 'Alguém da equipe')
    into _actor_name
    from (select 1) as one
    left join public.profiles p on p.id = new.completed_by;

  select name into _project_name from public.projects where id = new.project_id;

  insert into public.notifications (recipient_id, project_id, task_id, actor_name, project_name, task_title)
  select distinct r.user_id, new.project_id, new.id, _actor_name, coalesce(_project_name, ''), new.title
    from public.user_roles r
   where r.role = 'gestor'
     and r.user_id is distinct from new.completed_by;

  return new;
end;
$$;
revoke all on function public.notify_task_completed() from public, anon, authenticated;

-- ---------- 1) Concluir / reabrir o projeto de uma liberação ----------
-- _quando: o instante gravado nas tarefas (reabrir desmarca só as marcadas nesse instante).
create or replace function public.concluir_projeto_da_liberacao(_liberacao uuid, _quando timestamptz default now())
returns void language plpgsql security definer set search_path = public as $$
declare
  v_projeto uuid;
  v_interno text := coalesce(current_setting('app.internal', true), '');
  v_sync text := coalesce(current_setting('patty.sync_projeto', true), '');
begin
  select project_id into v_projeto from public.liberacoes where id = _liberacao;
  if v_projeto is null then return; end if;
  perform set_config('app.internal', 'on', true);
  perform set_config('patty.sync_projeto', 'on', true);
  update public.project_tasks set
    completed_at = _quando,
    completed_by = (select id from public.profiles where id = auth.uid()),
    completed_by_name = coalesce(nullif(public.current_display_name(), ''), 'Programação de serviços')
  where project_id = v_projeto and completed_at is null;
  perform set_config('app.internal', v_interno, true);
  perform set_config('patty.sync_projeto', v_sync, true);
end;
$$;
revoke execute on function public.concluir_projeto_da_liberacao(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.reabrir_projeto_da_liberacao(_liberacao uuid, _quando timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_projeto uuid;
  v_interno text := coalesce(current_setting('app.internal', true), '');
  v_sync text := coalesce(current_setting('patty.sync_projeto', true), '');
begin
  select project_id into v_projeto from public.liberacoes where id = _liberacao;
  if v_projeto is null then return; end if;
  perform set_config('app.internal', 'on', true);
  perform set_config('patty.sync_projeto', 'on', true);
  update public.project_tasks set completed_at = null, completed_by = null, completed_by_name = null
  where project_id = v_projeto and completed_at = _quando;
  perform set_config('app.internal', v_interno, true);
  perform set_config('patty.sync_projeto', v_sync, true);
end;
$$;
revoke execute on function public.reabrir_projeto_da_liberacao(uuid, timestamptz) from public, anon, authenticated;

-- Serviço de liberação ficou Concluído: se era o último aberto dela, conclui o projeto.
create or replace function public.programacao_conclui_projeto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('patty.sync_projeto', true), '') = 'on' then return new; end if;
  if new.status = 'Concluído' and old.status is distinct from 'Concluído' and new.liberacao_id is not null
     and not exists (select 1 from public.programacao_servicos s
                      where s.liberacao_id = new.liberacao_id and s.id <> new.id
                        and s.status in ('Programado', 'Em andamento', 'Aguardando equipe')) then
    perform public.concluir_projeto_da_liberacao(new.liberacao_id);
  end if;
  return new;
end;
$$;
revoke all on function public.programacao_conclui_projeto() from public, anon, authenticated;
drop trigger if exists programacao_conclui_projeto on public.programacao_servicos;
create trigger programacao_conclui_projeto after update of status on public.programacao_servicos
  for each row execute function public.programacao_conclui_projeto();

-- "Já foi feita" conclui o projeto; "Desfazer" desmarca as tarefas que ele marcou.
create or replace function public.dispensar_liberacao_programacao(_liberacao uuid, _desfazer boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_quando timestamptz;
begin
  if not public.can_gerir_operacao(auth.uid()) then
    raise exception 'Só Gestão e PCP mexem na programação' using errcode = '42501';
  end if;
  if _desfazer then
    delete from public.liberacoes_programacao_dispensadas where liberacao_id = _liberacao
      returning dispensada_em into v_quando;
    if v_quando is not null then
      perform public.reabrir_projeto_da_liberacao(_liberacao, v_quando);
    end if;
    return;
  end if;
  if not exists (select 1 from public.liberacoes where id = _liberacao and status = 'aprovada') then
    raise exception 'Liberação aprovada não encontrada';
  end if;
  insert into public.liberacoes_programacao_dispensadas (liberacao_id, dispensada_por, dispensada_por_nome)
  values (_liberacao, auth.uid(), public.current_display_name())
  on conflict (liberacao_id) do nothing
  returning dispensada_em into v_quando;
  if v_quando is not null then
    perform public.concluir_projeto_da_liberacao(_liberacao, v_quando);
  end if;
end;
$$;
revoke execute on function public.dispensar_liberacao_programacao(uuid, boolean) from public, anon;
grant execute on function public.dispensar_liberacao_programacao(uuid, boolean) to authenticated;

-- ---------- 2) Projeto concluído / reaberto na aba Projetos ----------
create or replace function public.projeto_atualiza_programacao()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sync text := coalesce(current_setting('patty.sync_projeto', true), '');
begin
  if v_sync = 'on' then return new; end if;
  if old.completed_at is null and new.completed_at is not null then
    if not exists (select 1 from public.project_tasks t
                    where t.project_id = new.project_id and t.completed_at is null) then
      perform set_config('patty.sync_projeto', 'on', true);
      update public.programacao_servicos s set status = 'Concluído'
        from public.liberacoes l
       where l.project_id = new.project_id and s.liberacao_id = l.id
         and s.status in ('Programado', 'Em andamento', 'Aguardando equipe');
      perform set_config('patty.sync_projeto', v_sync, true);
    end if;
  elsif old.completed_at is not null and new.completed_at is null then
    delete from public.liberacoes_programacao_dispensadas d
     using public.liberacoes l
     where l.project_id = new.project_id and d.liberacao_id = l.id;
  end if;
  return new;
end;
$$;
revoke all on function public.projeto_atualiza_programacao() from public, anon, authenticated;
drop trigger if exists project_tasks_atualiza_programacao on public.project_tasks;
create trigger project_tasks_atualiza_programacao after update of completed_at on public.project_tasks
  for each row execute function public.projeto_atualiza_programacao();

-- A programar: fora quem tem serviço aberto ou pendente; quem só tem serviços concluídos (ou
-- "Já foi feita") volta se o projeto dela foi reaberto.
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
     and not exists (select 1 from public.programacao_servicos s
                      where s.liberacao_id = l.id and s.status <> 'Concluído' and not s.seguiu)
     and not exists (select 1 from public.liberacoes_programacao_dispensadas d where d.liberacao_id = l.id)
     and case
       when exists (select 1 from public.programacao_servicos s where s.liberacao_id = l.id)
         -- Já executada: só volta com o projeto reaberto.
         then l.project_id is not null
              and exists (select 1 from public.project_tasks t
                           where t.project_id = l.project_id and t.completed_at is null)
       else not (
         l.project_id is not null
         and exists (select 1 from public.project_tasks t where t.project_id = l.project_id)
         and not exists (select 1 from public.project_tasks t
                          where t.project_id = l.project_id and t.completed_at is null)
       )
     end
   order by l.data_entrega nulls last, l.numero
   limit 500
$$;
revoke execute on function public.liberacoes_a_programar() from public, anon;
grant execute on function public.liberacoes_a_programar() to authenticated;

-- ---------- 3) Serviço sem baixa segue na programação ----------
create or replace function public.seguir_servicos_sem_baixa()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_alvo date;
  s public.programacao_servicos;
  v_novo uuid;
  v_n integer := 0;
begin
  if auth.uid() is not null and not public.is_team_member(auth.uid()) then
    raise exception 'Sem acesso à programação' using errcode = '42501';
  end if;
  -- Two people opening the board at once don't copy twice.
  perform pg_advisory_xact_lock(hashtext('seguir_servicos_sem_baixa'));
  v_alvo := case when extract(isodow from v_hoje) = 7 then v_hoje + 1 else v_hoje end;

  for s in
    select * from public.programacao_servicos
     where data < v_hoje and status in ('Programado', 'Em andamento')
     order by data, posicao
  loop
    -- The same service already on a later day (a period's next day, or a copy): no new copy.
    if not exists (
      select 1 from public.programacao_servicos r
       where r.id <> s.id and r.data > s.data
         and r.servico = s.servico
         and r.ordem_id is not distinct from s.ordem_id
         and r.liberacao_id is not distinct from s.liberacao_id
         and r.cliente is not distinct from s.cliente
         and r.equipe_id is not distinct from s.equipe_id
         and r.lider_id is not distinct from s.lider_id
    ) then
      insert into public.programacao_servicos (data, data_original, setor, cadastro_id, cliente, produto, servico,
        detalhamento, ponto_id, local, quantidade, equipe_id, lider_id, veiculo_id, ordem_id, hora_inicio, hora_fim,
        status, observacao, posicao, reagendamentos, conflito_confirmado, created_by, liberacao_id, continuacao_de)
      values (v_alvo, s.data_original, s.setor, s.cadastro_id, s.cliente, s.produto, s.servico,
        s.detalhamento, s.ponto_id, s.local, s.quantidade, s.equipe_id, s.lider_id, s.veiculo_id, s.ordem_id,
        s.hora_inicio, s.hora_fim, s.status, s.observacao, s.posicao, s.reagendamentos + 1,
        s.conflito_confirmado, s.created_by, s.liberacao_id, s.id)
      returning id into v_novo;
      insert into public.programacao_servicos_ajudantes (servico_id, colaborador_id)
      select v_novo, a.colaborador_id from public.programacao_servicos_ajudantes a where a.servico_id = s.id;
      v_n := v_n + 1;
    end if;
    update public.programacao_servicos set
      status = 'Não realizado',
      seguiu = true,
      observacao = concat_ws(' · ', nullif(btrim(coalesce(observacao, '')), ''),
        'Sem baixa em ' || to_char(s.data, 'DD/MM') || ': seguiu na programação')
    where id = s.id;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.seguir_servicos_sem_baixa() from public, anon;
grant execute on function public.seguir_servicos_sem_baixa() to authenticated, service_role;

-- Todo dia às 3h05 (Brasília) quando o pg_cron estiver ligado; senão, quando a Programação abre.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'seguir-servicos-sem-baixa';
  perform cron.schedule('seguir-servicos-sem-baixa', '5 6 * * *', 'select public.seguir_servicos_sem_baixa()');
exception when others then
  raise notice 'pg_cron indisponível (%): os serviços seguem quando a Programação abre.', sqlerrm;
end $$;

notify pgrst, 'reload schema';
