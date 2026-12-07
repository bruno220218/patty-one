-- Link da equipe (Programação): o PCP manda pelo WhatsApp um link do dia de uma equipe (ou de um
-- líder, quando o serviço não tem equipe). Quem abre não precisa de login: vê só os serviços
-- daquele dia e daquela equipe, marca Em andamento / Concluído / Não realizado (com motivo) e
-- manda fotos (vão para o Drive na pasta do serviço). Tudo passa por funções que conferem o
-- link; a tabela não é lida direto por ninguém. O link vale até 3 dias depois do dia.
-- Depende de 0019 e 0010. Pode rodar mais de uma vez.

create table if not exists public.programacao_links (
  token text primary key check (length(token) >= 40),
  data date not null,
  equipe_id uuid references public.producao_equipes (id) on delete cascade,
  lider_id uuid references public.producao_colaboradores (id) on delete cascade,
  titulo text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  check (equipe_id is not null or lider_id is not null)
);
create index if not exists programacao_links_dia_idx on public.programacao_links (data, equipe_id, lider_id);
alter table public.programacao_links enable row level security;
revoke all on public.programacao_links from public, anon, authenticated;
grant all on public.programacao_links to service_role;

-- Gestão/PCP: o link do dia da equipe (o mesmo enquanto valer).
create or replace function public.criar_link_programacao(_data date, _equipe uuid default null, _lider uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_token text;
  v_titulo text;
begin
  if not public.can_gerir_operacao(auth.uid()) then
    raise exception 'Só Gestão e PCP enviam a programação' using errcode = '42501';
  end if;
  if _data is null or (_equipe is null and _lider is null) then
    raise exception 'Informe o dia e a equipe';
  end if;
  if _equipe is not null then _lider := null; end if;
  select token into v_token from public.programacao_links
   where data = _data and equipe_id is not distinct from _equipe and lider_id is not distinct from _lider
     and expira_em > now()
   order by criado_em desc limit 1;
  if v_token is not null then return v_token; end if;
  if _equipe is not null then
    select nome into v_titulo from public.producao_equipes where id = _equipe;
  else
    select nome into v_titulo from public.producao_colaboradores where id = _lider;
  end if;
  if v_titulo is null then raise exception 'Equipe não encontrada'; end if;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.programacao_links (token, data, equipe_id, lider_id, titulo, expira_em)
  values (v_token, _data, _equipe, _lider, v_titulo, (_data + 4)::timestamp at time zone 'America/Sao_Paulo');
  return v_token;
end;
$$;
revoke execute on function public.criar_link_programacao(date, uuid, uuid) from public, anon;
grant execute on function public.criar_link_programacao(date, uuid, uuid) to authenticated;

-- Internal: the valid link, or an error.
create or replace function public.link_programacao_valido(_token text)
returns public.programacao_links language plpgsql stable security definer set search_path = public as $$
declare v public.programacao_links;
begin
  select * into v from public.programacao_links where token = _token;
  if not found or v.expira_em <= now() then
    raise exception 'Este link não vale mais. Peça um novo ao PCP.' using errcode = 'P0002';
  end if;
  return v;
end;
$$;
revoke execute on function public.link_programacao_valido(text) from public, anon, authenticated;

-- Internal: whether the service belongs to the link's day and team.
create or replace function public.servico_do_link(_link public.programacao_links, _servico uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.programacao_servicos s
     where s.id = _servico and s.data = _link.data
       and (case when _link.equipe_id is not null then s.equipe_id = _link.equipe_id
                 else s.equipe_id is null and s.lider_id = _link.lider_id end)
  )
$$;
revoke execute on function public.servico_do_link(public.programacao_links, uuid) from public, anon, authenticated;

create or replace function public.link_programacao_ver(_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.programacao_links;
begin
  v := public.link_programacao_valido(_token);
  return jsonb_build_object(
    'data', v.data,
    'titulo', v.titulo,
    'expira_em', v.expira_em,
    'servicos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'setor', s.setor,
        'cliente', coalesce(s.cliente, c.nome, ''),
        'produto', coalesce(s.produto, ''),
        'servico', s.servico,
        'detalhamento', coalesce(s.detalhamento, ''),
        'local', coalesce(s.local, ''),
        'quantidade', s.quantidade,
        'hora_inicio', s.hora_inicio,
        'hora_fim', s.hora_fim,
        'status', s.status,
        'observacao', coalesce(s.observacao, ''),
        'lider', coalesce(l.nome, ''),
        'ajudantes', coalesce((select jsonb_agg(pc.nome order by pc.nome)
                                 from public.programacao_servicos_ajudantes a
                                 join public.producao_colaboradores pc on pc.id = a.colaborador_id
                                where a.servico_id = s.id), '[]'::jsonb),
        'veiculo', coalesce(nullif(concat_ws(' — ', nullif(btrim(ve.apelido), ''), ve.placa), ''), ''),
        'ponto', case when p.id is null then null else jsonb_build_object(
                   'codigo', p.codigo, 'nome', p.nome, 'latitude', p.latitude, 'longitude', p.longitude,
                   'endereco', concat_ws(', ', p.endereco, p.bairro, p.cidade)) end,
        'fotos', coalesce((select jsonb_agg(jsonb_build_object('url', an.url, 'nome', an.nome)
                                             order by an.created_at)
                             from public.anexos an
                            where an.entidade = 'programacao' and an.entidade_id = s.id), '[]'::jsonb)
      ) order by s.hora_inicio nulls last, s.setor, s.posicao)
        from public.programacao_servicos s
        left join public.cadastros c on c.id = s.cadastro_id
        left join public.producao_colaboradores l on l.id = s.lider_id
        left join public.producao_veiculos ve on ve.id = s.veiculo_id
        left join public.pontos_midia p on p.id = s.ponto_id
       where s.data = v.data
         and (case when v.equipe_id is not null then s.equipe_id = v.equipe_id
                   else s.equipe_id is null and s.lider_id = v.lider_id end)
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.link_programacao_ver(text) from public;
grant execute on function public.link_programacao_ver(text) to anon, authenticated;

create or replace function public.link_programacao_status(_token text, _servico uuid, _status text, _motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.programacao_links;
  v_nota text;
begin
  v := public.link_programacao_valido(_token);
  if _status not in ('Em andamento', 'Concluído', 'Não realizado') then
    raise exception 'Situação inválida';
  end if;
  if not public.servico_do_link(v, _servico) then
    raise exception 'Serviço não encontrado neste link';
  end if;
  if _status = 'Não realizado' and btrim(coalesce(_motivo, '')) = '' then
    raise exception 'Conte o motivo de não ter sido feito';
  end if;
  v_nota := nullif(btrim(coalesce(_motivo, '')), '');
  if v_nota is not null then
    v_nota := format('[%s %s] %s', v.titulo,
                     to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), left(v_nota, 1000));
  end if;
  update public.programacao_servicos set
    status = _status,
    observacao = case when v_nota is null then observacao
                      else concat_ws(E'\n', nullif(observacao, ''), v_nota) end
  where id = _servico;
end;
$$;
revoke execute on function public.link_programacao_status(text, uuid, text, text) from public;
grant execute on function public.link_programacao_status(text, uuid, text, text) to anon, authenticated;

-- Drive folder name of the service ("2026-12-08 - Cliente - Serviço"), for the upload ticket.
create or replace function public.link_programacao_pasta(_token text, _servico uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v public.programacao_links;
  r record;
begin
  v := public.link_programacao_valido(_token);
  if not public.servico_do_link(v, _servico) then
    raise exception 'Serviço não encontrado neste link';
  end if;
  select data, cliente, servico into r from public.programacao_servicos where id = _servico;
  return concat_ws(' - ', r.data::text, nullif(r.cliente, ''), r.servico);
end;
$$;
revoke execute on function public.link_programacao_pasta(text, uuid) from public;
grant execute on function public.link_programacao_pasta(text, uuid) to anon, authenticated;

create or replace function public.link_programacao_anexar(
  _token text, _servico uuid, _url text, _nome text, _drive_id text default '', _tamanho bigint default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.programacao_links;
  v_id uuid;
begin
  v := public.link_programacao_valido(_token);
  if not public.servico_do_link(v, _servico) then
    raise exception 'Serviço não encontrado neste link';
  end if;
  if _url !~* '^https://(drive|docs)\.google\.com/' then
    raise exception 'Link de foto inválido';
  end if;
  insert into public.anexos (entidade, entidade_id, url, nome, tipo, drive_id, tamanho)
  values ('programacao', _servico, _url, left(coalesce(nullif(btrim(_nome), ''), 'foto'), 200), 'foto',
          coalesce(_drive_id, ''), _tamanho)
  returning id into v_id;
  update public.anexos set created_by_nome = left('Link da equipe — ' || v.titulo, 200) where id = v_id;
end;
$$;
revoke execute on function public.link_programacao_anexar(text, uuid, text, text, text, bigint) from public;
grant execute on function public.link_programacao_anexar(text, uuid, text, text, text, bigint) to anon, authenticated;
