-- ============================================================================
-- Sonda transacional da Migration 97 (km rodados só das rotas concluídas)
-- ============================================================================
-- Banco único = produção, sem pgTAP. Rodar depois de aplicar a migration ou,
-- para conferir antes, na MESMA execução que o corpo dela (sem BEGIN/COMMIT).
-- Termina SEMPRE em RAISE EXCEPTION, que desfaz tudo. Sem a migration, os
-- casos 1, 2 e 5 saem FALHOU; 3 e 4 provam o que não pode mudar.
--
-- Cenário (nada de dado real): loja A, gestor G, motoristas M1 e M2.
--   M1: concluída 10 km (hoje) e 20 km (H-5); cancelada 5; não executada 7;
--       em andamento 1; pendente 3; concluída sem distância (NULL)
--   M2 (o caso do motorista demo): cancelada 30 km e não executada 7 km
--
--    1. M1: 30 km no total, 10 km só no dia de hoje; igual para G e para M1,
--       por período e por p_dias
--    2. M2, sem rota concluída: 0 km (não 37, não NULL)
--    3. as outras colunas são idênticas às da Migration 90 (pg_temp)
--    4. 42501 sem sessão e para motorista que pede os números de outro
--    5. catálogo: DEFINER, STABLE, search_path vazio, dono, ACL, COMMENT
-- ============================================================================

-- Versão anterior (corpo da Migration 90), só para comparar.
CREATE FUNCTION pg_temp.resumo_m90(
  p_motorista_id uuid,
  p_dias integer DEFAULT NULL,
  p_de date DEFAULT NULL,
  p_ate date DEFAULT NULL
)
RETURNS TABLE (
  desde date,
  total_rotas integer,
  rotas_concluidas integer,
  rotas_canceladas integer,
  distancia_total numeric,
  total_paradas integer,
  paradas_concluidas integer,
  paradas_puladas integer,
  entregas_em_rotas_concluidas integer,
  tempo_medio_minutos numeric
)
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ativo boolean := public.usuario_atual_ativo();
  v_desde date;
  v_ate date;
BEGIN
  IF v_uid IS NULL OR p_motorista_id IS NULL OR NOT (
    (v_uid = p_motorista_id AND v_ativo)
    OR EXISTS (
      SELECT 1
      FROM public.usuario_unidades g
      JOIN public.usuario_unidades m
        ON m.unidade_id = g.unidade_id
       AND m.usuario_id = p_motorista_id
       AND m.papel = 'motorista'
      WHERE g.usuario_id = v_uid
        AND g.papel = 'gestor' AND g.ativo
    )
  ) THEN
    RAISE EXCEPTION 'Sem permissão para ver os números deste motorista.'
      USING ERRCODE = '42501';
  END IF;

  -- Período: p_de/p_ate (intervalo fechado) vencem p_dias, que é ignorado.
  IF p_de IS NOT NULL OR p_ate IS NOT NULL THEN
    v_desde := p_de;
    v_ate := p_ate;
  ELSIF p_dias IS NOT NULL THEN
    IF p_dias < 0 THEN
      RAISE EXCEPTION 'Período inválido: p_dias não pode ser negativo.'
        USING ERRCODE = '22023';
    END IF;
    v_desde := (now() AT TIME ZONE 'America/Sao_Paulo')::date - p_dias;
  END IF;

  RETURN QUERY
  WITH rv AS (
    SELECT r.id, r.status AS st, r.distancia_total AS km,
           r.iniciada_em AS ini, r.concluida_em AS fim
    FROM public.rotas r
    WHERE r.motorista_id = p_motorista_id
      AND (v_desde IS NULL OR r.data >= v_desde)
      AND (v_ate IS NULL OR r.data <= v_ate)
      AND EXISTS (
        SELECT 1
        FROM public.usuario_unidades uu
        WHERE uu.usuario_id = v_uid AND uu.unidade_id = r.unidade_id AND uu.ativo AND (uu.papel = 'gestor' OR (r.motorista_id = v_uid AND v_ativo))
      )
  ),
  pr AS (
    SELECT p.status AS st, rv.st AS st_rota
    FROM rv
    JOIN public.paradas p ON p.rota_id = rv.id
    WHERE p.is_checkpoint IS DISTINCT FROM false
  ),
  tr AS (
    SELECT
      count(*)::integer AS n,
      (count(*) FILTER (WHERE rv.st = 'concluida'))::integer AS conc,
      (count(*) FILTER (WHERE rv.st = 'cancelada'))::integer AS canc,
      COALESCE(sum(rv.km), 0)::numeric AS km,
      -- A fórmula do cabeçalho do Histórico (useHistoricoMetrics): qualquer
      -- status, as duas marcas, 0 < diferença < 1440 min. Sem arredondar.
      (avg(extract(epoch FROM rv.fim - rv.ini) / 60) FILTER (
        WHERE rv.ini IS NOT NULL
          AND rv.fim IS NOT NULL
          AND rv.fim > rv.ini
          AND rv.fim - rv.ini < interval '1440 minutes'
      ))::numeric AS tempo
    FROM rv
  ),
  tp AS (
    SELECT
      count(*)::integer AS n,
      (count(*) FILTER (WHERE pr.st = 'concluida'))::integer AS conc,
      (count(*) FILTER (WHERE pr.st = 'pulada'))::integer AS pul,
      (count(*) FILTER (WHERE pr.st = 'concluida' AND pr.st_rota = 'concluida'))::integer AS entregas
    FROM pr
  )
  SELECT v_desde, tr.n, tr.conc, tr.canc, tr.km, tp.n, tp.conc, tp.pul, tp.entregas, tr.tempo
  FROM tr CROSS JOIN tp;
END;
$$;

DO $$
DECLARE
  r text := '';
  v_s text := replace(gen_random_uuid()::text, '-', '');
  v_ua uuid := gen_random_uuid();
  v_g uuid := gen_random_uuid();
  v_m1 uuid := gen_random_uuid();
  v_m2 uuid := gen_random_uuid();
  v_r1 uuid := gen_random_uuid();
  v_r2 uuid := gen_random_uuid();
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_agora timestamptz := now();
  v_quem uuid;
  v_m uuid;
  v_dias integer;
  v_a numeric;
  v_b numeric;
  v_c numeric;
  v_novo text;
  v_antigo text;
  v_dif text;
  v_e1 text;
  v_e2 text;
  v_n int;
  v_ok_n int;
  v_falhou_n int;
  v_falhas text;
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_g,  'sonda-m97-g-'  || v_s || '@example.invalid', 'authenticated', 'authenticated'),
    (v_m1, 'sonda-m97-m1-' || v_s || '@example.invalid', 'authenticated', 'authenticated'),
    (v_m2, 'sonda-m97-m2-' || v_s || '@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.unidades (id, nome, cidade) VALUES (v_ua, 'Sonda M97', 'Sonda');
  INSERT INTO public.usuarios (id, nome, email, papel, unidade_id, ativo) VALUES
    (v_g,  'Sonda gestor',       'sonda-m97-g-'  || v_s || '@example.invalid', 'gestor',    v_ua, true),
    (v_m1, 'Sonda motorista M1', 'sonda-m97-m1-' || v_s || '@example.invalid', 'motorista', v_ua, true),
    (v_m2, 'Sonda motorista M2', 'sonda-m97-m2-' || v_s || '@example.invalid', 'motorista', v_ua, true);
  INSERT INTO public.usuario_unidades (usuario_id, unidade_id, papel, ativo, is_principal) VALUES
    (v_g,  v_ua, 'gestor',    true, true),
    (v_m1, v_ua, 'motorista', true, true),
    (v_m2, v_ua, 'motorista', true, true);

  INSERT INTO public.rotas (id, unidade_id, motorista_id, status, data, distancia_total, iniciada_em, concluida_em) VALUES
    (v_r1, v_ua, v_m1, 'concluida', v_hoje, 10.00, v_agora - interval '60 minutes', v_agora),
    (gen_random_uuid(), v_ua, v_m1, 'concluida', v_hoje - 5, 20.00, v_agora - interval '30 minutes', v_agora),
    (v_r2, v_ua, v_m1, 'cancelada', v_hoje, 5.00, NULL, NULL),
    (gen_random_uuid(), v_ua, v_m1, 'nao_executada', v_hoje - 1, 7.00, NULL, NULL),
    (gen_random_uuid(), v_ua, v_m1, 'em_andamento', v_hoje, 1.00, v_agora - interval '10 minutes', NULL),
    (gen_random_uuid(), v_ua, v_m1, 'pendente', v_hoje, 3.00, NULL, NULL),
    (gen_random_uuid(), v_ua, v_m1, 'concluida', v_hoje - 2, NULL, v_agora - interval '45 minutes', v_agora),
    (gen_random_uuid(), v_ua, v_m2, 'cancelada', v_hoje, 30.00, NULL, NULL),
    (gen_random_uuid(), v_ua, v_m2, 'nao_executada', v_hoje - 1, 7.00, NULL, NULL);
  INSERT INTO public.paradas (rota_id, tipo, endereco, latitude, longitude, ordem, status, is_checkpoint) VALUES
    (v_r1, 'entrega', 'Partida',  -7.1, -34.8, 0, 'concluida', false),
    (v_r1, 'entrega', 'Rua 1, 1', -7.2, -34.8, 1, 'concluida', true),
    (v_r1, 'entrega', 'Rua 1, 2', -7.3, -34.8, 2, 'pulada',    true),
    (v_r2, 'entrega', 'Rua 2, 1', -7.4, -34.8, 1, 'pendente',  true);

  -- 1. M1: só as concluídas
  BEGIN
    v_dif := '';
    FOREACH v_quem IN ARRAY ARRAY[v_g, v_m1] LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', v_quem, 'role', 'authenticated')::text, true);
      SET LOCAL ROLE authenticated;
      SELECT x.distancia_total INTO v_a FROM public.resumo_desempenho_motorista(v_m1) x;
      SELECT x.distancia_total INTO v_b FROM public.resumo_desempenho_motorista(p_motorista_id => v_m1, p_de => v_hoje, p_ate => v_hoje) x;
      SELECT x.distancia_total INTO v_c FROM public.resumo_desempenho_motorista(v_m1, 0) x;
      RESET ROLE;
      IF (v_a, v_b, v_c) IS DISTINCT FROM (30.00, 10.00, 10.00) THEN
        v_dif := v_dif || format(' [%s: total %s, hoje %s, p_dias 0 %s]',
          CASE WHEN v_quem = v_g THEN 'G' ELSE 'M1' END, v_a, v_b, v_c);
      END IF;
    END LOOP;
    r := r || CASE WHEN v_dif = '' THEN ' | 1 OK: 30 km no total e 10 km hoje, para G e M1'
      ELSE ' | 1 FALHOU:' || v_dif END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 2. M2: nenhuma concluída
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT x.distancia_total INTO v_a FROM public.resumo_desempenho_motorista(v_m2) x;
    RESET ROLE;
    r := r || CASE WHEN v_a = 0 THEN ' | 2 OK: sem rota concluída, 0 km'
      ELSE ' | 2 FALHOU: ' || coalesce(v_a::text, 'nulo') || ' km sem rota concluída' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 3. as outras colunas não mudam
  BEGIN
    v_dif := '';
    FOREACH v_m IN ARRAY ARRAY[v_m1, v_m2] LOOP
      FOREACH v_dias IN ARRAY ARRAY[0, 7, NULL]::integer[] LOOP
        PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g, 'role', 'authenticated')::text, true);
        SELECT row(x.desde, x.total_rotas, x.rotas_concluidas, x.rotas_canceladas, x.total_paradas, x.paradas_concluidas, x.paradas_puladas, x.entregas_em_rotas_concluidas, x.tempo_medio_minutos)::text
          INTO v_antigo FROM pg_temp.resumo_m90(v_m, v_dias) x;
        SET LOCAL ROLE authenticated;
        SELECT row(x.desde, x.total_rotas, x.rotas_concluidas, x.rotas_canceladas, x.total_paradas, x.paradas_concluidas, x.paradas_puladas, x.entregas_em_rotas_concluidas, x.tempo_medio_minutos)::text
          INTO v_novo FROM public.resumo_desempenho_motorista(v_m, v_dias) x;
        RESET ROLE;
        IF v_novo IS DISTINCT FROM v_antigo THEN
          v_dif := v_dif || format(' [dias=%s: antes %s, agora %s]', coalesce(v_dias::text, 'NULL'), v_antigo, v_novo);
        END IF;
      END LOOP;
    END LOOP;
    r := r || CASE WHEN v_dif = '' THEN ' | 3 OK: contagens, paradas e tempo médio iguais aos da Migration 90'
      ELSE ' | 3 FALHOU:' || v_dif END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 4. recusa
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM * FROM public.resumo_desempenho_motorista(v_m1);
      v_e1 := 'sem erro';
    EXCEPTION WHEN OTHERS THEN v_e1 := SQLSTATE;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM * FROM public.resumo_desempenho_motorista(v_m1);
      v_e2 := 'sem erro';
    EXCEPTION WHEN OTHERS THEN v_e2 := SQLSTATE;
    END;
    RESET ROLE;
    r := r || CASE WHEN v_e1 = '42501' AND v_e2 = '42501' THEN ' | 4 OK: 42501 sem sessão e para outro motorista'
      ELSE ' | 4 FALHOU: sem sessão ' || v_e1 || ', outro motorista ' || v_e2 END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 4 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 5. catálogo
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.resumo_desempenho_motorista(uuid, integer, date, date)')
     AND p.prosecdef AND p.provolatile = 's'
     AND p.proconfig = ARRAY['search_path=""']
     AND pg_get_userbyid(p.proowner) = 'postgres'
     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
     AND has_function_privilege('service_role', p.oid, 'EXECUTE')
     AND obj_description(p.oid, 'pg_proc') LIKE 'Migration 97%';
  r := r || CASE WHEN v_n = 1 THEN ' | 5 OK: catálogo'
    ELSE ' | 5 FALHOU: DEFINER/STABLE/search_path/dono/ACL/COMMENT' END;

  SELECT count(*) INTO v_ok_n FROM regexp_matches(r, '\| \d+ OK:', 'g');
  SELECT count(*) INTO v_falhou_n FROM regexp_matches(r, '\| \d+ FALHOU', 'g');
  SELECT coalesce(string_agg(x[1], ' '), '') INTO v_falhas
    FROM regexp_matches(r, '(\| \d+ FALHOU[^|]*)', 'g') AS x;
  RAISE NOTICE 'SONDA M97 detalhe:%', r;
  RAISE EXCEPTION 'SONDA M97 (desfeita): % OK | % FALHOU %', v_ok_n, v_falhou_n, v_falhas;
END
$$;
