-- Self-checking test of migration 0066 (todo tipo com "outdoor" no nome vende por bi-semana).
-- Run it as one statement: it always ends with an exception "RESULT: ..." so every change is
-- rolled back. Expected:
-- outdoor=t exclusivo=t front=f semPonto=f exclusivoSemBis=blocked
do $$
declare
  co uuid := gen_random_uuid();
  tipo uuid; outd uuid; excl uuid; front uuid; c uuid; emp uuid; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (co, 'co-ot@example.com', '{"display_name":"Comercial OT"}');
  delete from user_roles where user_id = co;
  insert into user_roles (user_id, role) values (co, 'membro'), (co, 'comercial');
  insert into tipos_midia (nome) values ('Outdoor exclusivo teste') returning id into tipo;
  insert into pontos_midia (codigo, nome, tipo_id)
    values ('OT-1', 'Outdoor', (select id from tipos_midia where nome = 'Outdoor')) returning id into outd;
  insert into pontos_midia (codigo, nome, tipo_id) values ('OT-2', 'Exclusivo', tipo) returning id into excl;
  insert into pontos_midia (codigo, nome, tipo_id)
    values ('OT-3', 'Front', (select id from tipos_midia where nome = 'Front-light')) returning id into front;

  out := 'outdoor=' || ponto_por_bissemana(outd)::text::char
    || ' exclusivo=' || ponto_por_bissemana(excl)::text::char
    || ' front=' || ponto_por_bissemana(front)::text::char
    || ' semPonto=' || ponto_por_bissemana(gen_random_uuid())::text::char;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  c := salvar_cadastro('{"nome":"Cliente OT"}'::jsonb);
  select id into emp from empresas where nome = 'Patty Painéis';
  begin
    perform salvar_venda(jsonb_build_object('tipo', 'proposta', 'empresa_id', emp, 'cadastro_id', c,
      'status', 'Rascunho', 'itens', jsonb_build_array(jsonb_build_object('categoria', 'Mídia OOH',
        'descricao', 'Outdoor exclusivo', 'ponto_id', excl))));
    out := out || ' exclusivoSemBis=ALLOWED';
  exception when others then out := out || ' exclusivoSemBis=blocked'; end;

  raise exception 'RESULT: %', out;
end $$;
