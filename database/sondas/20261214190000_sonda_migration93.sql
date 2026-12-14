-- ============================================================================
-- Sonda transacional da Migration 93 (autor do log de troca de status da rota)
-- ============================================================================
-- Banco único = produção, sem pgTAP. Rodar com a Migration 93 já valendo na
-- mesma sessão: depois de aplicá-la, ou, para conferir antes, na MESMA
-- execução que o corpo da migration (sem o BEGIN/COMMIT dela), para que o
-- RAISE do fim desfaça as duas coisas. Sem a migration, saem FALHOU os casos
-- 1 (autor = motorista, não o gestor), 4 (sem alterado_por) e 5 (catálogo);
-- 2 e 3 já saem OK (o autor era o motorista e continua sendo).
--
-- Cenário (não depende de dado real): loja A; gestor GA; motorista M1; um
-- usuário do Auth SEM perfil em `usuarios` (SP). Cada caso usa a sua rota, e
-- o log é achado por rota + evento, nunca por tempo (now() é fixo na
-- transação). O bloco termina SEMPRE em RAISE EXCEPTION, que desfaz tudo.
-- Leia "SONDA M93 (desfeita): N OK | N FALHOU ...".
--
--    1. GA cancela a rota de M1 por cancelar_rota (como authenticated) →
--       log rota_cancelada com usuario_id = GA e alterado_por = GA
--    2. M1 inicia a própria rota (sessão de M1) → motorista_iniciou_rota com
--       usuario_id = M1 e alterado_por = M1
--    3. sem sessão (expiração automática) → rota_expirada com usuario_id = M1
--       (o motorista, como antes) e alterado_por nulo
--    4. sessão de quem não tem perfil (SP) inicia a rota (a Migration 76 só
--       deixa quem não é gestor iniciar ou concluir) → o UPDATE passa sem
--       violar a FK de logs.usuario_id, usuario_id = M1 e alterado_por = SP
--    5. catálogo: log_rota_status_change DEFINER, search_path vazio, dona
--       postgres, sem EXECUTE de PUBLIC/anon/authenticated; COMMENT da M93;
--       gatilho log_rota_status segue AFTER UPDATE em rotas, um só
-- ============================================================================
DO $$
DECLARE
  r text := '';
  v_sufixo text := replace(gen_random_uuid()::text, '-', '');
  v_ua uuid := gen_random_uuid();     -- loja A
  v_ga uuid := gen_random_uuid();     -- gestor de A
  v_m1 uuid := gen_random_uuid();     -- motorista de A
  v_sp uuid := gen_random_uuid();     -- só no Auth, sem perfil
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_r1 uuid := gen_random_uuid();     -- GA cancela
  v_r2 uuid := gen_random_uuid();     -- M1 inicia
  v_r3 uuid := gen_random_uuid();     -- sistema expira
  v_r4 uuid := gen_random_uuid();     -- sessão sem perfil muda
  v_res text;
  v_n int;
  v_autor uuid;
  v_por text;
  v_tem_por boolean;
  v_gat int;
  v_ok_n int;
  v_falhou_n int;
  v_falhas text;
BEGIN
  -- ---------------------------------------------------------------------------
  -- Cenário comum (como postgres)
  -- ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_ga, 'sonda-m93-ga-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_m1, 'sonda-m93-m1-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_sp, 'sonda-m93-sp-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated');

  INSERT INTO public.unidades (id, nome, cidade) VALUES (v_ua, 'Sonda M93 A', 'Sonda');

  INSERT INTO public.usuarios (id, nome, email, papel, unidade_id, ativo) VALUES
    (v_ga, 'Sonda gestor A',     'sonda-m93-ga-' || v_sufixo || '@example.invalid', 'gestor',    v_ua, true),
    (v_m1, 'Sonda motorista M1', 'sonda-m93-m1-' || v_sufixo || '@example.invalid', 'motorista', v_ua, true);

  INSERT INTO public.usuario_unidades (usuario_id, unidade_id, papel, ativo, is_principal) VALUES
    (v_ga, v_ua, 'gestor',    true, true),
    (v_m1, v_ua, 'motorista', true, true);

  INSERT INTO public.rotas (id, unidade_id, motorista_id, status, data) VALUES
    (v_r1, v_ua, v_m1, 'pendente', v_hoje + 2),
    (v_r2, v_ua, v_m1, 'pendente', v_hoje),
    (v_r3, v_ua, v_m1, 'pendente', v_hoje - 1),
    (v_r4, v_ua, v_m1, 'pendente', v_hoje + 3);

  -- ---------------------------------------------------------------------------
  -- 1. cancelamento pelo gestor fica no nome do gestor
  -- ---------------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_res := public.cancelar_rota(v_r1);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(usuario_id::text)::uuid, max(detalhes ->> 'alterado_por')
      INTO v_n, v_autor, v_por
      FROM public.logs WHERE rota_id = v_r1 AND evento = 'rota_cancelada';
    r := r || CASE WHEN v_res = 'cancelada' AND v_n = 1 AND v_autor = v_ga AND v_por = v_ga::text
      THEN ' | 1 OK: cancelamento no nome do gestor'
      ELSE ' | 1 FALHOU: resultado ' || coalesce(v_res, 'nulo') || ', logs ' || v_n
           || ', autor ' || CASE WHEN v_autor = v_m1 THEN 'motorista' WHEN v_autor = v_ga THEN 'gestor' ELSE coalesce(v_autor::text, 'nulo') END
           || ', alterado_por ' || coalesce(v_por, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 2. o motorista inicia a própria rota: autor segue o motorista
  -- ---------------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m1, 'role', 'authenticated')::text, true);
    UPDATE public.rotas SET status = 'em_andamento' WHERE id = v_r2;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(usuario_id::text)::uuid, max(detalhes ->> 'alterado_por')
      INTO v_n, v_autor, v_por
      FROM public.logs WHERE rota_id = v_r2 AND evento = 'motorista_iniciou_rota';
    r := r || CASE WHEN v_n = 1 AND v_autor = v_m1 AND (v_por IS NULL OR v_por = v_m1::text)
      THEN ' | 2 OK: início pelo motorista no nome do motorista'
      ELSE ' | 2 FALHOU: logs ' || v_n || ', autor ' || coalesce(v_autor::text, 'nulo')
           || ', alterado_por ' || coalesce(v_por, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 3. sem sessão (expiração): autor = motorista, alterado_por nulo
  -- ---------------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.rotas SET status = 'nao_executada' WHERE id = v_r3;
    SELECT count(*), max(usuario_id::text)::uuid, max(detalhes ->> 'alterado_por')
      INTO v_n, v_autor, v_por
      FROM public.logs WHERE rota_id = v_r3 AND evento = 'rota_expirada';
    r := r || CASE WHEN v_n = 1 AND v_autor = v_m1 AND v_por IS NULL
      THEN ' | 3 OK: sem sessão fica no motorista, alterado_por nulo'
      ELSE ' | 3 FALHOU: logs ' || v_n || ', autor ' || coalesce(v_autor::text, 'nulo')
           || ', alterado_por ' || coalesce(v_por, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;

  -- ---------------------------------------------------------------------------
  -- 4. sessão sem perfil: não viola a FK; autor = motorista, alterado_por = SP
  -- ---------------------------------------------------------------------------
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sp, 'role', 'authenticated')::text, true);
    UPDATE public.rotas SET status = 'em_andamento' WHERE id = v_r4;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(usuario_id::text)::uuid, max(detalhes ->> 'alterado_por'),
           bool_and(detalhes ? 'alterado_por')
      INTO v_n, v_autor, v_por, v_tem_por
      FROM public.logs WHERE rota_id = v_r4 AND evento = 'motorista_iniciou_rota';
    r := r || CASE WHEN v_n = 1 AND v_autor = v_m1 AND v_por = v_sp::text AND v_tem_por
      THEN ' | 4 OK: sessão sem perfil não quebra o UPDATE e fica registrada'
      ELSE ' | 4 FALHOU: logs ' || v_n || ', autor ' || coalesce(v_autor::text, 'nulo')
           || ', alterado_por ' || coalesce(v_por, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 4 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  PERFORM set_config('request.jwt.claims', '', true);

  -- ---------------------------------------------------------------------------
  -- 5. catálogo
  -- ---------------------------------------------------------------------------
  BEGIN
    SELECT count(*) INTO v_n
      FROM pg_proc p
     WHERE p.oid = 'public.log_rota_status_change()'::regprocedure
       AND p.prosecdef
       AND p.proconfig @> ARRAY['search_path=""']
       AND pg_get_userbyid(p.proowner) = 'postgres'
       AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
       AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
       AND position('Migration 93' in coalesce(obj_description(p.oid, 'pg_proc'), '')) > 0;
    SELECT count(*) INTO v_gat FROM pg_trigger t
     WHERE t.tgrelid = 'public.rotas'::regclass AND NOT t.tgisinternal
       AND t.tgfoid = 'public.log_rota_status_change()'::regprocedure;
    r := r || CASE WHEN v_n = 1 AND v_gat = 1
      THEN ' | 5 OK: catálogo da função e gatilho único'
      ELSE ' | 5 FALHOU: função ' || v_n || ', gatilho ' || v_gat END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 5 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;

  -- ---------------------------------------------------------------------------
  -- Resumo (o detalhe vai no NOTICE; a EXCEPTION desfaz tudo)
  -- ---------------------------------------------------------------------------
  SELECT count(*) INTO v_ok_n FROM regexp_matches(r, '\| \d+ OK:', 'g');
  SELECT count(*) INTO v_falhou_n FROM regexp_matches(r, '\| \d+ FALHOU', 'g');
  SELECT coalesce(string_agg(x[1], ' '), '') INTO v_falhas
    FROM regexp_matches(r, '(\| \d+ FALHOU[^|]*)', 'g') AS x;

  RAISE NOTICE 'SONDA M93 detalhe:%', r;
  RAISE EXCEPTION 'SONDA M93 (desfeita): % OK | % FALHOU %', v_ok_n, v_falhou_n, v_falhas;
END
$$;
