-- Liberações nº 09 a 17 da planilha "12 - LIBERAÇÃO - DEZEMBRO" → Patty One (todas sem pedido, Urgência).
-- Projetos especiais: 09 Shopping do Vale · 11 Chicauto · 12 Darci · 13 Tipo Cópias · 16 Clínica Pixel.
-- Mídia e impressões: 10 Garajão · 14 Moist Skin · 15 Ampliv · 17 Cenibra.
-- Rode no SQL Editor do Supabase, trocando SEU_EMAIL_AQUI pelo e-mail do seu login.
-- Se alguma já existir (mesmo cliente e data), nada é gravado.
do $$
declare
  _email text := 'SEU_EMAIL_AQUI';
  _libs jsonb := $j$[
{"p": "09", "motivo": "Urgência", "modelo": "projeto", "cliente": "SHOPPING DO VALE", "projetista": "VEIO PRONTO", "vendedor": "MEIRE", "data": "2026-12-02", "entrega": "2026-12-04", "classificacao": "PADRÃO", "itens": [{"servico": "PS ADESIVADO", "insumos": "PS 2 MM", "acabamento": "DUPLA FACE", "local": "CANCELAS", "l": 43.5, "a": 30, "q": 4}, {"insumos": "ADESIVO FOSCO", "acabamento": "LAMINAR COM FOSCO"}, {"servico": "ADESIVAÇÃO", "insumos": "ADESIVO BLACKOUT FOSCO", "acabamento": "LAMINAR COM FOSCO", "local": "CANCELAS - ADESIVAR EM CIMA DOS PS EXISTENTES", "l": 43.5, "a": 30, "q": 2}, {"servico": "ADESIVAÇÃO", "insumos": "ADESIVO BLACKOUT FOSCO", "acabamento": "LAMINAR COM FOSCO", "detalhes": "TOTEM MAIOR", "local": "PORTARIA 1", "l": 47, "a": 140, "q": 1}, {"detalhes": "TOTEM MENOR", "local": "01 NA PORTARIA 1 E 03 NA PORTARIA 3", "l": 47, "a": 78, "q": 4}, {"detalhes": "BALCÃO", "local": "PORTARIA 3", "l": 200, "a": 90, "q": 2}]},
{"p": "10", "motivo": "Urgência", "modelo": "midia", "cliente": "GARAJÃO", "projetista": "VEIO PRONTO", "vendedor": "MEIRE", "data": "2026-12-02", "entrega": "2026-12-04", "classificacao": "PADRÃO", "itens": [{"ref": "GARAJ 01", "servico": "IMPRESSÃO EM PAPEL", "insumos": "PAPEL OUTDOOR", "local": "PAREDE DE TIJOLINHO", "l": 270, "a": 300, "q": 1}]},
{"p": "11", "motivo": "Urgência", "modelo": "projeto", "cliente": "CHICAUTO", "projetista": "ALEC", "vendedor": "VITOR", "responsavel": "PATRICK", "data": "2026-12-02", "entrega": "2026-12-22", "classificacao": "PADRÃO", "itens": [{"servico": "PLACA DE FACHADA COM FORRO", "insumos": "ACM FOSCO", "acabamento": "PINTURA", "detalhes": "30 CM DE PROFUNDIDADE\n\n05 SPOTS POR BAIXO DA PLACA"}, {"insumos": "METALON 20 X 30", "acabamento": "APLICAR VERNIZ"}, {"servico": "LETREIRO BACKLIGHT", "insumos": "FILAMENTO 3D", "acabamento": "PINTURA", "detalhes": "Letreiro Backlight, frente em acrilico 3mm adesivado, laterais em PVC 3mm e fundo em PVC 10mm\nCarro - 213 x 65 x 5 cm\nChicauto Tintas - 501 x 42 x 5 cm"}, {"servico": "LETREIRO EM PVC EXPANDIDO", "insumos": "PVC EXPANDIDO 10 MM", "acabamento": "PINTURA", "instalacao": "FITA DUPLA FACE", "detalhes": "Números em PVC10mm"}, {"servico": "ACM ADESIVADO", "insumos": "ADESIVO BLACKOUT FOSCO", "acabamento": "APLICAR VERNIZ", "detalhes": "Placas em PVC 5mm adesivado, fixado nas portas\n02 und - 250 x 30 cm"}]},
{"p": "12", "motivo": "Urgência", "modelo": "projeto", "cliente": "DARCI", "projetista": "VEIO PRONTO", "vendedor": "VITOR", "responsavel": "DARCI", "endereco": "BREJAO - IPABINHA", "data": "2026-12-02", "classificacao": "PADRÃO", "itens": [{"servico": "LETREIRO RETROILUMINADO", "insumos": "PVC EXPANDIDO 05 MM", "acabamento": "PINTURA E ADESIVO", "instalacao": "BARRA ROSCADA", "detalhes": "Logomarca retroiluminada conforme imagem.\nFrente em PVC 5mm, laterais em PVC3mm e detalhes coloridos em adesivo recorte\n90 x 90 x 5 cm\n\no meio nao vai ser vazado. vai ser completo.", "l": 90, "a": 90}, {"insumos": "PVC EXPANDIDO 03 MM"}, {"insumos": "COR LED - QUENTE"}]},
{"p": "13", "motivo": "Urgência", "modelo": "projeto", "cliente": "TIPO COPIAS", "projetista": "VEIO PRONTO", "vendedor": "VITOR", "responsavel": "FABRICIO", "data": "2026-12-03", "itens": [{"ref": "LETREIRO MIB", "servico": "LETREIRO BACKLIGHT", "insumos": "ACRILICO COLORIDO", "detalhes": "LETREIRO MIB\n\n\nCOR VERMELHA EM ACRILICO VERMELHO\n\n\nCOR AMARELA EM PINTURA", "l": 337, "a": 95, "q": 1}, {"insumos": "ACRÍLICO 3 MM", "detalhes": "LATERAIS DO LETREIRO"}, {"insumos": "ACRÍLICO 5 MM", "detalhes": "FRENTE DO LETREIRO"}]},
{"p": "14", "motivo": "Urgência", "modelo": "midia", "cliente": "MOIST SKIN", "projetista": "VEIO PRONTO", "vendedor": "ELIZETE", "data": "2026-12-03", "entrega": "2026-12-11", "classificacao": "PADRÃO", "obs": "Entrega: até dia 11/12", "itens": [{"servico": "IMPRESSÃO EM LONA", "insumos": "LONA FRONT BRILHO", "instalacao": "CLIENTE VEM BUSCAR", "local": "Impressao em lona no tamanho de 105 x 180 cm.\nObservacao: O cliente fara a retirada do material na empresa .", "l": 105, "a": 180, "q": 1}]},
{"p": "15", "motivo": "Urgência", "modelo": "midia", "cliente": "AMPLIV", "projetista": "VEIO PRONTO", "vendedor": "ELIZETE", "data": "2026-12-03", "classificacao": "PADRÃO", "bissemana": "50ª", "itens": [{"ref": "1119", "servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "local": "TITULO: MEGA ATACADÃO", "l": 875, "a": 288, "q": 1}]},
{"p": "16", "motivo": "Urgência", "modelo": "projeto", "cliente": "CLINICA PIXEL", "projetista": "BRUNO", "vendedor": "ELIZETE", "data": "2026-12-03", "classificacao": "PADRÃO", "obs": "Entrega: assim que possível.\nTEREMOS QUE ADAPTAR A ARTE ENVIADA, POIS A CLIENTE MONTOU NO IA PRA NOS ENVIAR. VOU FAZER O BRIEFING.", "itens": [{"ref": "PAINEL FRONT 033", "servico": "LETREIRO BACKLIGHT", "local": "Letreiro Backlight - 120 x 100cm - 2 unidades.\n\nIluminacao de neon nas maquinas de ressonancia por mangueira de led azul\n\nLogo Pixel estilo caixa com iluminacao backlight, sendo frente em acrilico 3mm leitoso, laterais em PVC3mm e\nfundo em PVC10mm", "l": 120, "a": 100, "q": 2}, {"ref": "PAINEL FRONT 033", "local": "Impressao e instalacao de lona por ilhos\nLona - 700x360cm\nPAINEL 033\nDupla face - Comtempla 02 lonas.", "l": 700, "a": 360, "q": 2}]},
{"p": "17", "motivo": "Urgência", "modelo": "midia", "cliente": "CENIBRA", "projetista": "VEIO PRONTO", "vendedor": "MEIRE", "data": "2026-12-03", "entrega": "2026-12-07", "classificacao": "PADRÃO", "itens": [{"servico": "OUTDOOR", "insumos": "PAPEL OUTDOOR", "detalhes": "MODELO SEGURANÇA", "local": "TREVO PARAISO", "l": 880, "a": 290, "q": 1}, {"detalhes": "MODELO SEGURANÇA", "local": "POLICIA FEDERAL", "l": 875, "a": 288, "q": 1}, {"detalhes": "MODELO PLR", "local": "RESTAURANTE", "l": 885, "a": 295, "q": 1}]}
]$j$;
  _uid uuid; _l jsonb; _i jsonb; _pos int; _lib uuid; _num int; _erros text := ''; _feitas text := '';
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then raise exception 'Usuário % não encontrado.', _email; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', _uid::text, true);
  if not public.can_edit_liberacoes(_uid) then
    raise exception 'Este usuário não tem função Comercial/Gestão para criar liberações.';
  end if;

  for _l in select * from jsonb_array_elements(_libs) loop
    if exists (select 1 from public.liberacoes
                where cliente = _l->>'cliente' and data_liberacao = (_l->>'data')::date) then
      _erros := _erros || format(E'\n  nº %s: já existe liberação de %s nesta data.', _l->>'p', _l->>'cliente');
    end if;
  end loop;
  if _erros <> '' then raise exception 'Nada foi gravado:%', _erros; end if;

  -- Contador de números nunca atrás do maior número que já existe.
  perform setval('public.liberacoes_numero_seq',
    greatest(coalesce((select max(numero) from public.liberacoes), 1),
             (select last_value from public.liberacoes_numero_seq)));

  for _l in select * from jsonb_array_elements(_libs) loop
    insert into public.liberacoes
      (modelo, motivo_sem_pedido, cliente, responsavel, endereco, projetista, vendedor,
       classificacao_venda, data_liberacao, data_entrega, bissemana, observacoes)
    values
      (_l->>'modelo', _l->>'motivo', _l->>'cliente', coalesce(_l->>'responsavel', ''),
       coalesce(_l->>'endereco', ''), coalesce(_l->>'projetista', ''), coalesce(_l->>'vendedor', ''),
       coalesce(_l->>'classificacao', ''), (_l->>'data')::date, (_l->>'entrega')::date,
       coalesce(_l->>'bissemana', ''), coalesce(_l->>'obs', ''))
    returning id, numero into _lib, _num;
    _pos := 0;
    for _i in select * from jsonb_array_elements(_l->'itens') loop
      insert into public.liberacao_itens
        (liberacao_id, position, referencia, servico, insumos, acabamento, instalacao, detalhes,
         largura_cm, altura_cm, quantidade, local_instalacao)
      values
        (_lib, _pos, coalesce(_i->>'ref', ''), coalesce(_i->>'servico', ''),
         coalesce(_i->>'insumos', ''), coalesce(_i->>'acabamento', ''),
         coalesce(_i->>'instalacao', ''), coalesce(_i->>'detalhes', ''),
         (_i->>'l')::numeric, (_i->>'a')::numeric, (_i->>'q')::numeric,
         coalesce(_i->>'local', ''));
      _pos := _pos + 1;
    end loop;
    _feitas := _feitas || format(E'\n  planilha %s → nº %s %s', _l->>'p', _num, _l->>'cliente');
  end loop;
  raise notice 'Liberações criadas:%', _feitas;
end $$;

select numero, modelo, cliente, motivo_sem_pedido as motivo, data_liberacao, status
  from public.liberacoes
 where data_liberacao between '2026-12-01' and '2026-12-03'
 order by numero;

