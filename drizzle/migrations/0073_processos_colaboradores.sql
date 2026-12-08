-- Processos dos colaboradores: em qual processo da empresa cada pessoa trabalha.
--
--   producao_processos            → a lista (Externa, Serralheria, Financeiro…). `programacao` diz
--                                   se quem é desse processo aparece para a Programação de serviços.
--   producao_colaborador_processos → os processos de cada colaborador (pode ser mais de um).
--
-- Na programação (pessoal livre, escolher líder e ajudantes) só aparece quem tem pelo menos um
-- processo marcado "Entra na programação". Quem ainda não tem processo nenhum continua
-- aparecendo, para nada sumir antes de o cadastro ser feito.
-- A lista começa com os setores da Produção (entram na programação) e com Comercial, Criação,
-- PCP, Financeiro e Administrativo (não entram). Tudo editável na tela.
-- Todos aprovados leem; Gestão e PCP alteram (can_gerir_operacao). Pode rodar mais de uma vez.

create table if not exists public.producao_processos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(btrim(nome)) > 0),
  programacao boolean not null default true,
  posicao integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.producao_processos (nome, programacao, posicao)
select s.nome, true, s.posicao from public.producao_setores s
on conflict (nome) do nothing;

insert into public.producao_processos (nome, programacao, posicao) values
  ('Comercial', false, 201), ('Criação', false, 202), ('PCP', false, 203),
  ('Financeiro', false, 204), ('Administrativo', false, 205)
on conflict (nome) do nothing;

create table if not exists public.producao_colaborador_processos (
  colaborador_id uuid not null references public.producao_colaboradores (id) on delete cascade,
  processo_id uuid not null references public.producao_processos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (colaborador_id, processo_id)
);
create index if not exists producao_colaborador_processos_processo_idx
  on public.producao_colaborador_processos (processo_id, colaborador_id);

alter table public.producao_processos enable row level security;
revoke all on public.producao_processos from public, anon, authenticated;
grant select, insert, update, delete on public.producao_processos to authenticated;
grant all on public.producao_processos to service_role;
drop policy if exists equipe_le on public.producao_processos;
create policy equipe_le on public.producao_processos for select to authenticated
  using (public.is_team_member(auth.uid()));
drop policy if exists gestao_pcp_altera on public.producao_processos;
create policy gestao_pcp_altera on public.producao_processos for all to authenticated
  using (public.can_gerir_operacao(auth.uid())) with check (public.can_gerir_operacao(auth.uid()));

alter table public.producao_colaborador_processos enable row level security;
revoke all on public.producao_colaborador_processos from public, anon, authenticated;
grant select, insert, delete on public.producao_colaborador_processos to authenticated;
grant all on public.producao_colaborador_processos to service_role;
drop policy if exists equipe_le on public.producao_colaborador_processos;
create policy equipe_le on public.producao_colaborador_processos for select to authenticated
  using (public.is_team_member(auth.uid()));
drop policy if exists gestao_pcp_altera on public.producao_colaborador_processos;
create policy gestao_pcp_altera on public.producao_colaborador_processos for all to authenticated
  using (public.can_gerir_operacao(auth.uid())) with check (public.can_gerir_operacao(auth.uid()));

-- Salva os processos de um colaborador de uma vez (tira os que saíram, põe os novos).
create or replace function public.salvar_processos_colaborador(p_colaborador uuid, p_processos uuid[])
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.can_gerir_operacao(auth.uid()) then
    raise exception 'Somente Gestão e PCP alteram os processos.' using errcode = '42501';
  end if;
  delete from public.producao_colaborador_processos
   where colaborador_id = p_colaborador
     and not (processo_id = any (coalesce(p_processos, '{}')));
  insert into public.producao_colaborador_processos (colaborador_id, processo_id)
  select p_colaborador, x from unnest(coalesce(p_processos, '{}')) as x
  on conflict do nothing;
end;
$$;
revoke execute on function public.salvar_processos_colaborador(uuid, uuid[]) from public, anon;
grant execute on function public.salvar_processos_colaborador(uuid, uuid[]) to authenticated;
