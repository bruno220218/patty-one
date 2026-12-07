-- Liberações tiradas da Programação de serviços: registro no histórico e caminho de volta.
--
--   1) Histórico: marcar "Já foi feita" grava "ja_feita" em liberacao_eventos (com quem marcou);
--      quando a marca sai (Desfazer, "Voltar para a programação" ou o projeto reaberto no PCP)
--      grava "volta_programacao". Feito por gatilho na tabela da marca, então vale para todos os
--      caminhos.
--   2) liberacoes_feitas_programacao(): as liberações que saíram da lista A programar porque foram
--      marcadas "Já foi feita" ou porque todos os serviços delas ficaram Concluído (últimos 120
--      dias), com quando e quem. A tela "Feitas" da Programação usa para voltar com elas para a
--      linha de produção (desfazer a marca e/ou programar de novo).
-- Depende de 0063 e 0070. Pode rodar mais de uma vez.

alter table public.liberacao_eventos drop constraint if exists liberacao_eventos_tipo_check;
alter table public.liberacao_eventos add constraint liberacao_eventos_tipo_check
  check (tipo in ('criada', 'reprovada', 'reenviada', 'aprovada', 'email_enviado', 'comentario',
                  'alteracao_pedido', 'ja_feita', 'volta_programacao'));

create or replace function public.liberacao_dispensada_evento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.liberacao_eventos (liberacao_id, tipo, detalhe, autor, autor_nome)
    values (new.liberacao_id, 'ja_feita', '', new.dispensada_por, new.dispensada_por_nome);
    return new;
  end if;
  -- The liberação itself being deleted (cascade): nothing to record.
  if not exists (select 1 from public.liberacoes where id = old.liberacao_id) then
    return old;
  end if;
  insert into public.liberacao_eventos (liberacao_id, tipo, detalhe, autor, autor_nome)
  values (old.liberacao_id, 'volta_programacao',
          'Estava marcada como já feita desde ' || to_char(old.dispensada_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
          auth.uid(), public.current_display_name());
  return old;
end;
$$;
revoke all on function public.liberacao_dispensada_evento() from public, anon, authenticated;
drop trigger if exists liberacao_dispensada_evento on public.liberacoes_programacao_dispensadas;
create trigger liberacao_dispensada_evento
  after insert or delete on public.liberacoes_programacao_dispensadas
  for each row execute function public.liberacao_dispensada_evento();

create or replace function public.liberacoes_feitas_programacao()
returns table (
  id uuid, numero integer, modelo text, cliente text, cadastro_id uuid, endereco text,
  data_entrega date, horario_instalacao text, observacoes text, servicos text, aprovada_em timestamptz,
  origem text, quando timestamptz, por text
)
language sql stable security invoker set search_path = public as $$
  with feitas as (
    select d.liberacao_id, 'ja_feita'::text as origem, d.dispensada_em as quando,
           d.dispensada_por_nome as por
      from public.liberacoes_programacao_dispensadas d
    union all
    select s.liberacao_id, 'concluida', max(s.updated_at), ''
      from public.programacao_servicos s
     where s.liberacao_id is not null
       and not exists (select 1 from public.liberacoes_programacao_dispensadas d
                        where d.liberacao_id = s.liberacao_id)
     group by s.liberacao_id
    having bool_and(s.status = 'Concluído' or s.seguiu)
       and bool_or(s.status = 'Concluído')
       and max(s.data) >= current_date - 120
  )
  select l.id, l.numero, l.modelo, l.cliente, l.cadastro_id, l.endereco, l.data_entrega,
         l.horario_instalacao, l.observacoes,
         (select string_agg(btrim(i.servico), ' · ' order by i.position)
            from public.liberacao_itens i
           where i.liberacao_id = l.id and btrim(i.servico) <> ''),
         l.decidido_em, f.origem, f.quando, f.por
    from feitas f
    join public.liberacoes l on l.id = f.liberacao_id
   where l.status = 'aprovada'
   order by f.quando desc
   limit 300
$$;
revoke execute on function public.liberacoes_feitas_programacao() from public, anon;
grant execute on function public.liberacoes_feitas_programacao() to authenticated;
