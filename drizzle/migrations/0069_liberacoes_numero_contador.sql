-- Número da liberação sempre pelo contador do banco.
--
-- Até aqui a tela "Nova liberação" calculava o número (maior + 1) e o gravava direto, sem passar
-- pelo contador liberacoes_numero_seq, que ficou para trás: em 07/12/2026 uma carga de liberações
-- da planilha tentou o nº 70, que já existia (duplicate key liberacoes_numero_key).
--
-- Agora o app não manda mais o número de uma liberação nova (o padrão da coluna usa o contador).
-- Quem digita um número à mão (o campo Nº continua editável) ou uma importação que grava o número
-- também mantém o contador em dia: depois de gravar, ele vai para o maior número usado.

create or replace function public.liberacoes_acerta_contador()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.numero is not null then
    perform setval('public.liberacoes_numero_seq',
      greatest(new.numero, (select last_value from public.liberacoes_numero_seq)));
  end if;
  return null;
end;
$$;

revoke execute on function public.liberacoes_acerta_contador() from public, anon, authenticated;

drop trigger if exists liberacoes_numero_contador on public.liberacoes;
create trigger liberacoes_numero_contador
  after insert or update of numero on public.liberacoes
  for each row execute function public.liberacoes_acerta_contador();

-- Acerta o contador agora (nunca volta para trás).
select setval('public.liberacoes_numero_seq',
  greatest(coalesce((select max(numero) from public.liberacoes), 1),
           (select last_value from public.liberacoes_numero_seq)));
