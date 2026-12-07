-- Mídia OOH: todo tipo com "outdoor" no nome vende por bi-semana (0066).
-- A importação dos pontos do SIGE (0060/0061) criou tipos como "Outdoor exclusivo"; a 0065 só
-- tratava como Outdoor o tipo chamado exatamente "Outdoor", então esses pontos caíam na venda
-- por datas. Agora a regra é a mesma da tela (produtoPorBissemana): o nome contém "outdoor".
create or replace function public.ponto_por_bissemana(p_ponto uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select lower(t.nome) like '%outdoor%' from public.pontos_midia p
    join public.tipos_midia t on t.id = p.tipo_id where p.id = p_ponto), false)
$$;
revoke all on function public.ponto_por_bissemana(uuid) from public, anon;
grant execute on function public.ponto_por_bissemana(uuid) to authenticated, service_role;
