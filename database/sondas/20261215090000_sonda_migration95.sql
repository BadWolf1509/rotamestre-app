-- ============================================================================
-- Sonda transacional da Migration 95 (rota em outra loja e trava do início)
-- ============================================================================
-- Banco único = produção, sem pgTAP. Rodar com a Migration 95 já valendo na
-- mesma sessão: depois de aplicá-la, ou, para conferir antes, na MESMA
-- execução que o corpo da migration (sem o BEGIN/COMMIT dela), para que o
-- RAISE do fim desfaça as duas coisas. Sem a migration, saem FALHOU os casos
-- 1 a 5 e 7 (a RPC nova não existe; o erro é capturado em cada caso), o 6
-- (a segunda rota inicia em vez de ser recusada) e o 8 (o controle, com o
-- vínculo em B ativo, inicia em vez de ser recusado).
--
-- Cenário (não depende de dado real): lojas A e B; gestor GA, gestor ativo de
-- A; gestor GB, só de B; motorista M, com vínculo ativo de motorista em A e em
-- B; motorista X, só de B. Rotas e paradas nascem como postgres, sem sessão;
-- as trocas de status e de data entre os casos também (fora dos blocos de
-- caso, para valer mesmo quando um caso sai FALHOU). As chamadas rodam como
-- `authenticated` (SET LOCAL ROLE + claims do JWT). Linhas achadas por id,
-- nunca por tempo (`now()` é fixo na transação). O bloco termina SEMPRE em
-- RAISE EXCEPTION, que desfaz tudo. Leia o resultado na mensagem
-- "SONDA M95 (desfeita): N OK | N FALHOU ..." (o detalhe sai antes num
-- RAISE NOTICE; a API corta mensagens de erro em ~1.200 caracteres).
--
-- A resposta da RPC é lida como texto 'M=1' / 'X=1' (vazio = nenhuma linha).
--
--    1. GA, p_data = hoje, lista [M, X]: M tem rota pendente de hoje em B →
--       'M=1' (X não tem vínculo em A e não aparece)
--    2. a rota de M em B passa para amanhã → nada para p_data = hoje; 'M=1'
--       para p_data = amanhã
--    3. a rota de amanhã vai para hoje+5 e M ganha rota em_andamento de ontem
--       em B → 'M=1' para p_data = amanhã (em andamento conta em qualquer data)
--    4. a em andamento de B é concluída; com rotas de M pendentes de hoje na
--       própria loja A, uma concluida e uma cancelada de hoje em B → vazio
--    5. recortes: GA com p_data = hoje+5 → 'M=1' (controle); GB pedindo pela
--       loja A → vazio; GA pedindo X (sem vínculo em A) → vazio; 200 ids → 'M=1';
--       201 ids → vazio; anon → sem EXECUTE (42501)
--    6. iniciar_rota por M: sem outra em andamento → 'iniciada'; outra rota
--       pendente com a primeira em andamento → 'situacao_mudou', rota e
--       paradas inalteradas; de novo na primeira → 'ja_iniciada'
--    7. catálogo: as duas funções DEFINER, search_path vazio, dona postgres;
--       a nova STABLE, sem EXECUTE de PUBLIC/anon e com EXECUTE de
--       authenticated; COMMENT da Migration 95 nas duas
--    8. trava só conta rota de loja com vínculo ativo: a 1ª rota de A é
--       concluída e a de M em B (hoje+5) vai para em_andamento; com o vínculo
--       de M em B ativo, iniciar a 2ª de A → 'situacao_mudou' (controle); com o
--       vínculo de M em B inativo → 'iniciada'
--    9. sanidade: nenhuma rota dos motoristas da sonda fora das dela
-- ============================================================================
DO $$
DECLARE
  r text := '';
  v_sufixo text := replace(gen_random_uuid()::text, '-', '');
  v_ua uuid := gen_random_uuid();     -- loja A
  v_ub uuid := gen_random_uuid();     -- loja B
  v_ga uuid := gen_random_uuid();     -- gestor de A
  v_gb uuid := gen_random_uuid();     -- gestor só de B
  v_m uuid := gen_random_uuid();      -- motorista de A e de B
  v_x uuid := gen_random_uuid();      -- motorista só de B
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_rb1 uuid := gen_random_uuid();    -- M em B, pendente (hoje → amanhã → hoje+5; em_andamento no caso 8)
  v_rb_and uuid := gen_random_uuid(); -- M em B, ontem (vira em_andamento, depois concluida)
  v_rb_conc uuid := gen_random_uuid();-- M em B, hoje, concluida
  v_rb_canc uuid := gen_random_uuid();-- M em B, hoje, cancelada
  v_rx uuid := gen_random_uuid();     -- X em B, pendente de hoje
  v_ra1 uuid := gen_random_uuid();    -- M em A, pendente de hoje (inicia no caso 6)
  v_ra2 uuid := gen_random_uuid();    -- M em A, pendente de hoje (recusada no caso 6, inicia no 8)
  v_rotas uuid[];
  v_200 uuid[];
  v_201 uuid[];
  v_res text;
  v_res2 text;
  v_res3 text;
  v_a text;
  v_b text;
  v_c text;
  v_d text;
  v_e text;
  v_status text;
  v_status2 text;
  v_iniciada timestamptz;
  v_iniciada2 timestamptz;
  v_sit text;
  v_sit2 text;
  v_n int;
  v_n2 int;
  v_ok_n int;
  v_falhou_n int;
  v_falhas text;
BEGIN
  v_rotas := ARRAY[v_rb1, v_rb_and, v_rb_conc, v_rb_canc, v_rx, v_ra1, v_ra2];

  -- ---------------------------------------------------------------------------
  -- Cenário comum (como postgres)
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_ga, 'sonda-m95-ga-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_gb, 'sonda-m95-gb-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_m,  'sonda-m95-m-'  || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_x,  'sonda-m95-x-'  || v_sufixo || '@example.invalid', 'authenticated', 'authenticated');

  INSERT INTO public.unidades (id, nome, cidade) VALUES
    (v_ua, 'Sonda M95 A', 'Sonda'),
    (v_ub, 'Sonda M95 B', 'Sonda');

  INSERT INTO public.usuarios (id, nome, email, papel, unidade_id, ativo) VALUES
    (v_ga, 'Sonda gestor A',    'sonda-m95-ga-' || v_sufixo || '@example.invalid', 'gestor',    v_ua, true),
    (v_gb, 'Sonda gestor B',    'sonda-m95-gb-' || v_sufixo || '@example.invalid', 'gestor',    v_ub, true),
    (v_m,  'Sonda motorista M', 'sonda-m95-m-'  || v_sufixo || '@example.invalid', 'motorista', v_ua, true),
    (v_x,  'Sonda motorista X', 'sonda-m95-x-'  || v_sufixo || '@example.invalid', 'motorista', v_ub, true);

  INSERT INTO public.usuario_unidades (usuario_id, unidade_id, papel, ativo, is_principal) VALUES
    (v_ga, v_ua, 'gestor',    true, true),
    (v_gb, v_ub, 'gestor',    true, true),
    (v_m,  v_ua, 'motorista', true, true),
    (v_m,  v_ub, 'motorista', true, false),
    (v_x,  v_ub, 'motorista', true, true);

  INSERT INTO public.rotas (id, unidade_id, motorista_id, status, data) VALUES
    (v_rb1,     v_ub, v_m, 'pendente', v_hoje),
    (v_rb_and,  v_ub, v_m, 'pendente', v_hoje - 1),
    (v_rb_conc, v_ub, v_m, 'pendente', v_hoje),
    (v_rb_canc, v_ub, v_m, 'pendente', v_hoje),
    (v_rx,      v_ub, v_x, 'pendente', v_hoje),
    (v_ra1,     v_ua, v_m, 'pendente', v_hoje),
    (v_ra2,     v_ua, v_m, 'pendente', v_hoje);

  -- Partida (0), uma parada real (1) e chegada (2) nas rotas da loja A.
  INSERT INTO public.paradas (rota_id, tipo, endereco, latitude, longitude, ordem, status, is_checkpoint)
  SELECT rid, 'entrega', 'Sonda M95 ' || o, -7.1, -34.8, o, 'pendente', o = 1
    FROM unnest(ARRAY[v_ra1, v_ra2]) AS rid,
         generate_series(0, 2) AS o;

  -- Concluida e cancelada de hoje em B (como postgres, sem sessão).
  UPDATE public.rotas SET status = 'concluida', concluida_em = now() WHERE id = v_rb_conc;
  UPDATE public.rotas SET status = 'cancelada' WHERE id = v_rb_canc;

  -- ---------------------------------------------------------------------------
  -- 1. rota pendente de hoje em B conta para p_data = hoje
  -- ---------------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_a
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m, v_x], v_hoje) f;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    r := r || CASE WHEN v_a = 'M=1'
      THEN ' | 1 OK: pendente de hoje em B conta (M=1), X fora'
      ELSE ' | 1 FALHOU: resposta [' || coalesce(v_a, 'nula') || ']' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 2. a rota passa para amanhã: conta para amanhã, não para hoje
  -- ---------------------------------------------------------------------------
  UPDATE public.rotas SET data = v_hoje + 1 WHERE id = v_rb1;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_a
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje) f;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_b
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje + 1) f;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    r := r || CASE WHEN v_a = '' AND v_b = 'M=1'
      THEN ' | 2 OK: rota de amanhã não conta para hoje e conta para amanhã'
      ELSE ' | 2 FALHOU: hoje [' || coalesce(v_a, 'nula') || '], amanhã [' || coalesce(v_b, 'nula') || ']' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 3. em andamento de ontem em B conta em qualquer data
  -- ---------------------------------------------------------------------------
  UPDATE public.rotas SET data = v_hoje + 5 WHERE id = v_rb1;
  UPDATE public.rotas SET status = 'em_andamento', iniciada_em = now() WHERE id = v_rb_and;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_a
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje + 1) f;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    r := r || CASE WHEN v_a = 'M=1'
      THEN ' | 3 OK: em andamento de ontem em B conta para amanhã'
      ELSE ' | 3 FALHOU: resposta [' || coalesce(v_a, 'nula') || ']' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 4. própria loja, concluida e cancelada não contam
  -- ---------------------------------------------------------------------------
  UPDATE public.rotas SET status = 'concluida', concluida_em = now() WHERE id = v_rb_and;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_a
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje) f;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    -- Pré-condição: as rotas que não podem contar existem com a data pedida.
    SELECT count(*) INTO v_n FROM public.rotas
     WHERE id IN (v_ra1, v_ra2, v_rb_conc, v_rb_canc) AND data = v_hoje;
    r := r || CASE WHEN v_a = '' AND v_n = 4
      THEN ' | 4 OK: própria loja, concluida e cancelada não contam'
      ELSE ' | 4 FALHOU: resposta [' || coalesce(v_a, 'nula') || '], rotas de hoje ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 4 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 5. recortes: outra gestora, motorista sem vínculo, teto de ids, anon
  -- ---------------------------------------------------------------------------
  v_200 := array_append(ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 199)), v_m);
  v_201 := array_append(ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 200)), v_m);
  BEGIN
    -- GA, controle: a pendente de hoje+5 em B conta.
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_a
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje + 5) f;
    -- GA pedindo X, que não tem vínculo em A (X tem pendente de hoje em B).
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_c
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_x], v_hoje) f;
    -- Teto: 200 ids passam, 201 não.
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_d
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, v_200, v_hoje + 5) f;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_e
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, v_201, v_hoje + 5) f;
    RESET ROLE;
    -- GB pelos motoristas da loja A.
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT coalesce(string_agg(CASE f.motorista_id WHEN v_m THEN 'M' WHEN v_x THEN 'X' ELSE 'outro' END
                               || '=' || f.rotas_abertas, ',' ORDER BY f.motorista_id), '')
      INTO v_b
      FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje + 5) f;
    RESET ROLE;
    -- anon não executa.
    v_res := 'executou';
    BEGIN
      PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      SET LOCAL ROLE anon;
      PERFORM 1 FROM public.motoristas_com_rota_em_outra_loja(v_ua, ARRAY[v_m], v_hoje + 5);
    EXCEPTION WHEN insufficient_privilege THEN
      v_res := 'recusado';
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    r := r || CASE WHEN v_a = 'M=1' AND v_b = '' AND v_c = '' AND v_d = 'M=1' AND v_e = '' AND v_res = 'recusado'
      THEN ' | 5 OK: só gestor da loja, só motorista com vínculo nela, teto de 200 ids, anon sem EXECUTE'
      ELSE ' | 5 FALHOU: controle [' || coalesce(v_a, 'nula') || '], GB [' || coalesce(v_b, 'nula')
           || '], X [' || coalesce(v_c, 'nula') || '], 200 ids [' || coalesce(v_d, 'nula')
           || '], 201 ids [' || coalesce(v_e, 'nula') || '], anon ' || coalesce(v_res, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 5 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 6. iniciar_rota: uma rota em andamento por motorista
  -- ---------------------------------------------------------------------------
  BEGIN
    -- Pré-condição: M não tem nenhuma rota em andamento.
    SELECT count(*) INTO v_n2 FROM public.rotas
     WHERE motorista_id = v_m AND status = 'em_andamento';
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_res := public.iniciar_rota(v_ra1);
    v_res2 := public.iniciar_rota(v_ra2);
    v_res3 := public.iniciar_rota(v_ra1);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT status, iniciada_em INTO v_status, v_iniciada FROM public.rotas WHERE id = v_ra1;
    SELECT string_agg(ordem || ':' || status, ',' ORDER BY ordem) INTO v_sit
      FROM public.paradas WHERE rota_id = v_ra1;
    SELECT status, iniciada_em INTO v_status2, v_iniciada2 FROM public.rotas WHERE id = v_ra2;
    SELECT string_agg(ordem || ':' || status, ',' ORDER BY ordem) INTO v_sit2
      FROM public.paradas WHERE rota_id = v_ra2;
    r := r || CASE WHEN v_n2 = 0
                    AND v_res = 'iniciada' AND v_status = 'em_andamento' AND v_iniciada = now()
                    AND v_sit = '0:concluida,1:em_andamento,2:pendente'
                    AND v_res2 = 'situacao_mudou' AND v_status2 = 'pendente' AND v_iniciada2 IS NULL
                    AND v_sit2 = '0:pendente,1:pendente,2:pendente'
                    AND v_res3 = 'ja_iniciada'
      THEN ' | 6 OK: inicia a 1ª, recusa a 2ª (situacao_mudou, nada muda), ja_iniciada na 1ª'
      ELSE ' | 6 FALHOU: em andamento antes ' || v_n2
           || ', 1ª ' || coalesce(v_res, 'nulo') || '/' || coalesce(v_status, 'nula') || '/' || coalesce(v_sit, 'nenhuma')
           || ', 2ª ' || coalesce(v_res2, 'nulo') || '/' || coalesce(v_status2, 'nula') || '/' || coalesce(v_sit2, 'nenhuma')
           || ', de novo ' || coalesce(v_res3, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 6 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 7. catálogo
  -- ---------------------------------------------------------------------------
  BEGIN
    SELECT count(*) INTO v_n
      FROM pg_proc p
     WHERE p.oid = 'public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date)'::regprocedure
       AND p.prosecdef
       AND p.provolatile = 's'
       AND p.proconfig = ARRAY['search_path=""']
       AND pg_get_userbyid(p.proowner) = 'postgres'
       AND p.proacl IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
       AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
       AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
       AND position('Migration 95' in coalesce(obj_description(p.oid, 'pg_proc'), '')) > 0;
    SELECT count(*) INTO v_n2
      FROM pg_proc p
     WHERE p.oid = 'public.iniciar_rota(uuid)'::regprocedure
       AND p.prosecdef
       AND p.proconfig = ARRAY['search_path=""']
       AND pg_get_userbyid(p.proowner) = 'postgres'
       AND p.prorettype = 'text'::regtype
       AND p.proacl IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
       AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
       AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
       AND position('Migration 95' in coalesce(obj_description(p.oid, 'pg_proc'), '')) > 0;
    r := r || CASE WHEN v_n = 1 AND v_n2 = 1
      THEN ' | 7 OK: catálogo das duas funções (DEFINER, search_path vazio, dono, ACL, COMMENT)'
      ELSE ' | 7 FALHOU: RPC nova ' || v_n || ', iniciar_rota ' || v_n2 END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 7 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;

  -- ---------------------------------------------------------------------------
  -- 8. a trava só conta rota de loja onde o motorista tem vínculo ativo
  -- ---------------------------------------------------------------------------
  -- Como postgres, fora do bloco do caso: a 1ª rota de A é concluída (paradas
  -- antes) e a de M em B vai para em_andamento.
  UPDATE public.paradas SET status = 'concluida' WHERE rota_id = v_ra1;
  UPDATE public.rotas SET status = 'concluida', concluida_em = now() WHERE id = v_ra1;
  UPDATE public.rotas SET status = 'em_andamento', iniciada_em = now() WHERE id = v_rb1;
  BEGIN
    -- Controle: com o vínculo de M em B ativo, a rota de B trava o início.
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_res := public.iniciar_rota(v_ra2);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    -- O vínculo de M em B fica inativo (como postgres).
    UPDATE public.usuario_unidades SET ativo = false
     WHERE usuario_id = v_m AND unidade_id = v_ub;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_res2 := public.iniciar_rota(v_ra2);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT status INTO v_status FROM public.rotas WHERE id = v_rb1;
    SELECT status INTO v_status2 FROM public.rotas WHERE id = v_ra2;
    r := r || CASE WHEN v_res = 'situacao_mudou' AND v_res2 = 'iniciada'
                    AND v_status = 'em_andamento' AND v_status2 = 'em_andamento'
      THEN ' | 8 OK: rota em andamento em B trava com vínculo ativo (controle) e não trava com vínculo inativo'
      ELSE ' | 8 FALHOU: vínculo ativo ' || coalesce(v_res, 'nulo')
           || ', vínculo inativo ' || coalesce(v_res2, 'nulo')
           || ', rota de B ' || coalesce(v_status, 'nula') || ', 2ª de A ' || coalesce(v_status2, 'nula') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 8 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- Sanidade: nenhuma rota dos motoristas da sonda fora das dela.
  SELECT count(*) INTO v_n FROM public.rotas
   WHERE motorista_id IN (v_m, v_x) AND id <> ALL (v_rotas);
  IF v_n <> 0 THEN
    r := r || ' | 9 FALHOU: ' || v_n || ' rota(s) dos motoristas da sonda fora das dela';
  END IF;

  -- ---------------------------------------------------------------------------
  -- Resumo (o detalhe vai no NOTICE; a EXCEPTION desfaz tudo)
  -- ---------------------------------------------------------------------------
  SELECT count(*) INTO v_ok_n FROM regexp_matches(r, '\| \d+ OK:', 'g');
  SELECT count(*) INTO v_falhou_n FROM regexp_matches(r, '\| \d+ FALHOU', 'g');
  SELECT coalesce(string_agg(x[1], ' '), '') INTO v_falhas
    FROM regexp_matches(r, '(\| \d+ FALHOU[^|]*)', 'g') AS x;

  RAISE NOTICE 'SONDA M95 detalhe:%', r;
  RAISE EXCEPTION 'SONDA M95 (desfeita): % OK | % FALHOU %', v_ok_n, v_falhou_n, v_falhas;
END
$$;
