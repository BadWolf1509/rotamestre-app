-- ============================================================================
-- Sonda transacional da Migration 96 (locais_confirmados)
-- ============================================================================
-- Banco único = produção, sem pgTAP. Rodar com a Migration 96 já valendo:
-- depois de aplicá-la, ou, para conferir antes, com o corpo da migration
-- executado DENTRO deste bloco (EXECUTE no marcador abaixo, numa cópia fora do
-- repositório): o `db query -f` do CLI não roda o arquivo numa transação só, e
-- só o que está dentro do DO é desfeito pelo RAISE do fim. Sem a migration,
-- todos os casos saem FALHOU (a tabela não existe; o erro é capturado em cada
-- caso).
--
-- Cenário (não depende de dado real): lojas A e B; gestor G2, gestor ativo de
-- A e de B; gestor GA, só de A; gestor GB, só de B; motorista M, de A. As
-- chamadas rodam como `authenticated` (SET LOCAL ROLE + claims do JWT). O
-- bloco termina SEMPRE em RAISE EXCEPTION, que desfaz tudo.
--
--    1. G2 grava em A só as 5 colunas → 1 linha, confirmado_por = G2
--    2. GA repete o upsert do app (ON CONFLICT unidade_id,chave, regravando as
--       5 colunas) com o MESMO ponto → 1 linha, confirmado_por segue G2
--    3. GA repete o upsert com ponto novo → latitude nova, confirmado_por = GA
--    4. G2 muda unidade_id de A para B → P0001 LOCAL_CONFIRMADO_IMUTAVEL
--    5. G2 muda a chave → P0001
--    6. G2 grava mandando confirmado_por → 42501 (sem grant na coluna)
--    7. GB: lê 0 linhas de A; UPDATE em A afeta 0; INSERT em A → 42501
--    8. M (motorista de A): lê 0; INSERT em A → 42501
--    9. G2 apaga → 42501 (sem DELETE); anon lê → 42501
--   10. excluir o usuário GA (autor da linha), com a sessão dele → passa e
--       confirmado_por vira NULL (o SET NULL não regrava o auth.uid())
--   11. catálogo: RLS ligado, 3 policies (select/insert/update), sem grant a
--       anon, gatilhos de identidade e de updated_at presentes
-- ============================================================================
DO $sonda$
DECLARE
  r text := '';
  v_sufixo text := replace(gen_random_uuid()::text, '-', '');
  v_ua uuid := gen_random_uuid();
  v_ub uuid := gen_random_uuid();
  v_g2 uuid := gen_random_uuid();
  v_ga uuid := gen_random_uuid();
  v_gb uuid := gen_random_uuid();
  v_m uuid := gen_random_uuid();
  v_chave text := 'rua sonda m96, 430 - centro, joao pessoa - pb';
  v_id uuid;
  v_n int;
  v_n2 int;
  v_por uuid;
  v_lat numeric;
  v_txt text;
  v_ok_n int;
  v_falhou_n int;
  v_falhas text;
BEGIN
  -- @@MIGRATION@@ (pré-aplicação: o corpo da migration entra aqui, numa cópia)

  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_g2, 'sonda-m96-g2-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_ga, 'sonda-m96-ga-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_gb, 'sonda-m96-gb-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_m,  'sonda-m96-m-'  || v_sufixo || '@example.invalid', 'authenticated', 'authenticated');

  INSERT INTO public.unidades (id, nome, cidade) VALUES
    (v_ua, 'Sonda M96 A', 'Sonda'),
    (v_ub, 'Sonda M96 B', 'Sonda');

  INSERT INTO public.usuarios (id, nome, email, papel, unidade_id, ativo) VALUES
    (v_g2, 'Sonda gestor A+B', 'sonda-m96-g2-' || v_sufixo || '@example.invalid', 'gestor',    v_ua, true),
    (v_ga, 'Sonda gestor A',   'sonda-m96-ga-' || v_sufixo || '@example.invalid', 'gestor',    v_ua, true),
    (v_gb, 'Sonda gestor B',   'sonda-m96-gb-' || v_sufixo || '@example.invalid', 'gestor',    v_ub, true),
    (v_m,  'Sonda motorista',  'sonda-m96-m-'  || v_sufixo || '@example.invalid', 'motorista', v_ua, true);

  INSERT INTO public.usuario_unidades (usuario_id, unidade_id, papel, ativo, is_principal) VALUES
    (v_g2, v_ua, 'gestor',    true, true),
    (v_g2, v_ub, 'gestor',    true, false),
    (v_ga, v_ua, 'gestor',    true, true),
    (v_gb, v_ub, 'gestor',    true, true),
    (v_m,  v_ua, 'motorista', true, true);

  -- 1. G2 grava em A
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    INSERT INTO public.locais_confirmados (unidade_id, chave, endereco, latitude, longitude)
    VALUES (v_ua, v_chave, 'Rua Sonda M96, 430', -7.1, -34.8)
    RETURNING id INTO v_id;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(confirmado_por::text)::uuid INTO v_n, v_por
      FROM public.locais_confirmados WHERE unidade_id = v_ua;
    r := r || CASE WHEN v_n = 1 AND v_por = v_g2
      THEN ' | 1 OK: gestor grava, autor = sessão'
      ELSE ' | 1 FALHOU: linhas ' || v_n || ', autor ' || coalesce(v_por::text, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 2. GA repete o upsert com o mesmo ponto
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    INSERT INTO public.locais_confirmados AS t (unidade_id, chave, endereco, latitude, longitude)
    VALUES (v_ua, v_chave, 'Rua Sonda M96, 430', -7.1, -34.8)
    ON CONFLICT (unidade_id, chave) DO UPDATE SET
      unidade_id = EXCLUDED.unidade_id, chave = EXCLUDED.chave, endereco = EXCLUDED.endereco,
      latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(confirmado_por::text)::uuid INTO v_n, v_por
      FROM public.locais_confirmados WHERE unidade_id = v_ua;
    r := r || CASE WHEN v_n = 1 AND v_por = v_g2
      THEN ' | 2 OK: upsert sem mudança mantém o autor'
      ELSE ' | 2 FALHOU: linhas ' || v_n || ', autor ' || coalesce(v_por::text, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 3. GA repete o upsert com ponto novo
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    INSERT INTO public.locais_confirmados AS t (unidade_id, chave, endereco, latitude, longitude)
    VALUES (v_ua, v_chave, 'Rua Sonda M96, 430', -7.2, -34.8)
    ON CONFLICT (unidade_id, chave) DO UPDATE SET
      unidade_id = EXCLUDED.unidade_id, chave = EXCLUDED.chave, endereco = EXCLUDED.endereco,
      latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(confirmado_por::text)::uuid, max(latitude) INTO v_n, v_por, v_lat
      FROM public.locais_confirmados WHERE unidade_id = v_ua;
    r := r || CASE WHEN v_n = 1 AND v_por = v_ga AND v_lat = -7.2
      THEN ' | 3 OK: upsert com ponto novo corrige e troca o autor'
      ELSE ' | 3 FALHOU: linhas ' || v_n || ', autor ' || coalesce(v_por::text, 'nulo')
           || ', lat ' || coalesce(v_lat::text, 'nula') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 4. G2 move a linha de A para B
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    UPDATE public.locais_confirmados SET unidade_id = v_ub WHERE id = v_id;
    RESET ROLE;
    r := r || ' | 4 FALHOU: mudança de loja passou';
  EXCEPTION WHEN OTHERS THEN
    r := r || CASE WHEN SQLSTATE = 'P0001' AND SQLERRM = 'LOCAL_CONFIRMADO_IMUTAVEL'
      THEN ' | 4 OK: mudança de loja recusada'
      ELSE ' | 4 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')' END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 5. G2 muda a chave
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    UPDATE public.locais_confirmados SET chave = 'outra chave sonda' WHERE id = v_id;
    RESET ROLE;
    r := r || ' | 5 FALHOU: mudança de chave passou';
  EXCEPTION WHEN OTHERS THEN
    r := r || CASE WHEN SQLSTATE = 'P0001'
      THEN ' | 5 OK: mudança de chave recusada'
      ELSE ' | 5 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')' END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 6. G2 manda confirmado_por
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    INSERT INTO public.locais_confirmados (unidade_id, chave, endereco, latitude, longitude, confirmado_por)
    VALUES (v_ua, 'chave sonda autor', 'x', -7.1, -34.8, v_gb);
    RESET ROLE;
    r := r || ' | 6 FALHOU: confirmado_por aceito do cliente';
  EXCEPTION WHEN OTHERS THEN
    r := r || CASE WHEN SQLSTATE = '42501'
      THEN ' | 6 OK: confirmado_por recusado do cliente'
      ELSE ' | 6 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')' END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 7. GB (outra loja)
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.locais_confirmados WHERE unidade_id = v_ua;
    UPDATE public.locais_confirmados SET latitude = 0 WHERE unidade_id = v_ua;
    GET DIAGNOSTICS v_n2 = ROW_COUNT;
    v_txt := 'passou';
    BEGIN
      INSERT INTO public.locais_confirmados (unidade_id, chave, endereco, latitude, longitude)
      VALUES (v_ua, 'chave sonda gb', 'x', -7.1, -34.8);
    EXCEPTION WHEN OTHERS THEN
      v_txt := SQLSTATE;
    END;
    RESET ROLE;
    r := r || CASE WHEN v_n = 0 AND v_n2 = 0 AND v_txt = '42501'
      THEN ' | 7 OK: gestor de outra loja não lê, não altera, não grava'
      ELSE ' | 7 FALHOU: lê ' || v_n || ', altera ' || v_n2 || ', insert ' || v_txt END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 7 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 8. motorista da loja
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.locais_confirmados WHERE unidade_id = v_ua;
    v_txt := 'passou';
    BEGIN
      INSERT INTO public.locais_confirmados (unidade_id, chave, endereco, latitude, longitude)
      VALUES (v_ua, 'chave sonda m', 'x', -7.1, -34.8);
    EXCEPTION WHEN OTHERS THEN
      v_txt := SQLSTATE;
    END;
    RESET ROLE;
    r := r || CASE WHEN v_n = 0 AND v_txt = '42501'
      THEN ' | 8 OK: motorista não lê nem grava'
      ELSE ' | 8 FALHOU: lê ' || v_n || ', insert ' || v_txt END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 8 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 9. DELETE pelo gestor e leitura por anon
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_g2, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_txt := 'passou';
    BEGIN
      DELETE FROM public.locais_confirmados WHERE id = v_id;
    EXCEPTION WHEN OTHERS THEN
      v_txt := SQLSTATE;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    SET LOCAL ROLE anon;
    v_por := NULL;
    BEGIN
      SELECT count(*) INTO v_n FROM public.locais_confirmados;
      v_txt := v_txt || '/passou';
    EXCEPTION WHEN OTHERS THEN
      v_txt := v_txt || '/' || SQLSTATE;
    END;
    RESET ROLE;
    r := r || CASE WHEN v_txt = '42501/42501'
      THEN ' | 9 OK: sem DELETE para gestor e sem leitura para anon'
      ELSE ' | 9 FALHOU: delete/anon ' || v_txt END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 9 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 10. excluir o autor (GA), com a sessão dele ativa
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    DELETE FROM public.usuario_unidades WHERE usuario_id = v_ga;
    DELETE FROM public.usuarios WHERE id = v_ga;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT count(*), max(confirmado_por::text) INTO v_n, v_txt
      FROM public.locais_confirmados WHERE id = v_id;
    r := r || CASE WHEN v_n = 1 AND v_txt IS NULL
      THEN ' | 10 OK: excluir o autor zera confirmado_por e mantém o ponto'
      ELSE ' | 10 FALHOU: linhas ' || v_n || ', autor ' || coalesce(v_txt, 'nulo') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 10 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  PERFORM set_config('request.jwt.claims', '', true);

  -- 11. catálogo
  BEGIN
    SELECT count(*) INTO v_n FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'locais_confirmados'
       AND policyname IN ('locais_confirmados_select', 'locais_confirmados_insert', 'locais_confirmados_update');
    SELECT count(*) INTO v_n2 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'locais_confirmados';
    r := r || CASE WHEN v_n = 3 AND v_n2 = 3
                    AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.locais_confirmados'::regclass)
                    AND NOT has_table_privilege('anon', 'public.locais_confirmados', 'SELECT')
                    AND NOT has_table_privilege('authenticated', 'public.locais_confirmados', 'DELETE')
                    AND NOT has_column_privilege('authenticated', 'public.locais_confirmados', 'confirmado_por', 'INSERT')
                    AND (SELECT count(*) FROM pg_trigger
                          WHERE tgrelid = 'public.locais_confirmados'::regclass
                            AND tgname IN ('tr_locais_confirmados_identidade', 'tr_locais_confirmados_updated_at')) = 2
      THEN ' | 11 OK: RLS, 3 policies, grants e gatilhos'
      ELSE ' | 11 FALHOU: policies ' || v_n || '/' || v_n2 END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 11 FALHOU: erro (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;

  SELECT count(*) INTO v_ok_n FROM regexp_matches(r, '\| \d+ OK:', 'g');
  SELECT count(*) INTO v_falhou_n FROM regexp_matches(r, '\| \d+ FALHOU', 'g');
  SELECT coalesce(string_agg(x[1], ' '), '') INTO v_falhas
    FROM regexp_matches(r, '(\| \d+ FALHOU[^|]*)', 'g') AS x;

  RAISE NOTICE 'SONDA M96 detalhe:%', r;
  RAISE EXCEPTION 'SONDA M96 (desfeita): % OK | % FALHOU %', v_ok_n, v_falhou_n, v_falhas;
END
$sonda$;
