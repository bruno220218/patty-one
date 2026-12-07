-- Projeto com mais de um checklist.
--
-- Até aqui o projeto recebia as tarefas de um só checklist, na criação (create_project). Projetos
-- maiores precisam de tarefas de vários tipos, e as liberações importadas das planilhas (já
-- aprovadas, sem projeto) não tinham como ganhar um checklist.
--
-- adicionar_checklist_projeto(projeto, checklist): copia as tarefas do checklist para o fim do
-- projeto, todas desmarcadas, como create_project. Vale também para projeto com parâmetros fixos:
-- as tarefas que já estão nele continuam travadas, mas dá para acrescentar outro checklist. A
-- trava do projeto não muda. Só gestão e PCP (can_gerir_checklists), como em create_project.
-- Na tela, criar o projeto com vários checklists = create_project com o primeiro + esta função
-- para os outros (a trava vem do primeiro).

create or replace function public.adicionar_checklist_projeto(_project_id uuid, _checklist_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _base integer;
  _n integer;
begin
  if auth.uid() is null then raise exception 'Faça login para continuar.'; end if;
  if not public.can_gerir_checklists(auth.uid()) then
    raise exception 'Somente gestão ou PCP podem acrescentar checklists ao projeto.';
  end if;
  if not exists (select 1 from public.projects where id = _project_id) then
    raise exception 'Projeto não encontrado.';
  end if;
  if not exists (select 1 from public.checklists where id = _checklist_id) then
    raise exception 'Checklist não encontrado.';
  end if;

  select coalesce(max(position), 0) into _base from public.project_tasks where project_id = _project_id;

  perform set_config('app.internal', 'on', true);
  insert into public.project_tasks (project_id, title, position)
  select _project_id, ct.title, _base + row_number() over (order by ct.position, ct.created_at)
  from public.checklist_tasks ct where ct.checklist_id = _checklist_id;
  get diagnostics _n = row_count;
  update public.projects set source_checklist_id = _checklist_id
  where id = _project_id and source_checklist_id is null;
  perform set_config('app.internal', 'off', true);
  return _n;
end;
$$;

revoke execute on function public.adicionar_checklist_projeto(uuid, uuid) from public, anon;
grant execute on function public.adicionar_checklist_projeto(uuid, uuid) to authenticated;
