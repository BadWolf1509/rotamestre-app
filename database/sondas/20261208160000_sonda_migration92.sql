-- ============================================================================
-- Sonda transacional da Migration 92 (bucket fotos-entrega: gestor ativo lê
-- foto pela loja da rota quando enviada para a pasta legada de outra loja)
-- ============================================================================
-- Banco único = produção. Rodar com a Migration 92 já valendo na mesma sessão:
-- depois de aplicá-la, ou, para conferir antes, na MESMA execução que o corpo
-- da migration (sem o BEGIN/COMMIT dela), para que o RAISE do fim desfaça
-- tudo. Sem a migration, os casos 1, 2, 3, 11 e 12 saem FALHOU.
--
-- Cenário comum:
--   Lojas A e B; motorista multiunidade M (unidade_id legada = A, vínculos em
--   A e B), motorista C (vínculo em B), usuário X (vínculo só em A, nunca em B),
--   gestor GA (ativo em A), gestor GB (ativo em B), gestor GXB (vínculo
--   inativo em B).
--   Rotas: RA (loja A, motorista M), RB (loja B, motorista M), RB2 (loja B,
--   motorista C).
--   Objetos:
--     o_1 = A/RB/<p1>.jpg       (dono M, ligada em paradas.foto_url da RB)
--     o_2 = A/RB/<p2>.jpg       (dono M, ligada por URL legada em paradas.foto_url da RB)
--     o_3 = A/RB2/<p3>.jpg      (dono M, rota RB2 reatribuída para C e vínculo de M em B inativo)
--     o_4 = B/RB2/<p4>.jpg      (dono C, na loja B)
--     o_5 = A/RB/sem_parada.jpg (dono M, sem parada vinculada)
--     o_6 = A/RB/outro_dono.jpg (dono X, sem vínculo em B, ligada em parada da RB)
--     o_7 = A/RA/<p7>.jpg       (dono M, rota RA da loja A, referenciada numa parada de RB)
--     o_perfil = perfis/perfil_<GA>_1.jpg (dono GA)
--
-- Casos (todos terminam desfeitos pelo RAISE EXCEPTION do fim):
--   1. GB lê A/RB/<p1>.jpg (path puro em pasta legada A, rota em B) → 1
--   2. GB lê A/RB/<p2>.jpg (URL legada em paradas.foto_url, rota em B) → 1
--   3. GB lê A/RB2/<p3>.jpg (rota reatribuída e vínculo de M em B inativo) → 1
--   4. GA não lê B/RB2/<p4>.jpg (rota da loja B em pasta B) → 0
--   5. GB não lê A/RB/sem_parada.jpg (objeto sem parada vinculada) → 0
--   6. GB não lê A/RB/outro_dono.jpg (dono sem vínculo na loja B e não é motorista da rota) → 0
--   7. GB não lê A/RA/<p7>.jpg (2º segmento pertence à loja A) → 0
--   8. GXB (gestor com vínculo inativo em B) não lê A/RB/<p1>.jpg → 0
--   9. C (colega motorista em B, não é dono nem motorista de RB) não lê A/RB/<p1>.jpg → 0
--  10. Comportamentos existentes preservados: GA lê A/RA/<p7>.jpg (1), M lê A/RA/<p7>.jpg (1), GA lê o próprio avatar (1)
--  11. Segurança de formato: foto_de_rota_da_minha_loja responde false sem erro para perfis/x.jpg, zzz/yyy/x.jpg e A/RB/sub/x.jpg
--  12. Catálogo: função DEFINER, search_path vazio, dono postgres, EXECUTE só para authenticated; policy usa os dois helpers
-- ============================================================================
DO $$
DECLARE
  r text := '';
  v_sufixo text := replace(gen_random_uuid()::text, '-', '');
  v_ua uuid := gen_random_uuid();     -- loja A
  v_ub uuid := gen_random_uuid();     -- loja B
  v_m uuid := gen_random_uuid();      -- motorista multiunidade (legada A, também em B)
  v_c uuid := gen_random_uuid();      -- colega motorista em B
  v_x uuid := gen_random_uuid();      -- usuário sem vínculo em B
  v_ga uuid := gen_random_uuid();     -- gestor ativo em A
  v_gb uuid := gen_random_uuid();     -- gestor ativo em B
  v_gxb uuid := gen_random_uuid();    -- gestor inativo em B
  v_ra uuid := gen_random_uuid();     -- rota da loja A
  v_rb uuid := gen_random_uuid();     -- rota da loja B (motorista M)
  v_rb2 uuid := gen_random_uuid();    -- rota da loja B (reatribuída para C)
  v_p1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid();
  v_p3 uuid := gen_random_uuid();
  v_p4 uuid := gen_random_uuid();
  v_p6 uuid := gen_random_uuid();
  v_p7 uuid := gen_random_uuid();
  v_p7_b uuid := gen_random_uuid();
  o_1 text;
  o_2 text;
  o_3 text;
  o_4 text;
  o_5 text;
  o_6 text;
  o_7 text;
  o_perfil text;
  v_n int;
  v_n2 int;
  v_n3 int;
  v_b1 boolean;
  v_b2 boolean;
  v_b3 boolean;
  v_b4 boolean;
BEGIN
  o_1 := v_ua || '/' || v_rb || '/' || v_p1 || '_1.jpg';
  o_2 := v_ua || '/' || v_rb || '/' || v_p2 || '_2.jpg';
  o_3 := v_ua || '/' || v_rb2 || '/' || v_p3 || '_3.jpg';
  o_4 := v_ub || '/' || v_rb2 || '/' || v_p4 || '_4.jpg';
  o_5 := v_ua || '/' || v_rb || '/sem_parada.jpg';
  o_6 := v_ua || '/' || v_rb || '/outro_dono.jpg';
  o_7 := v_ua || '/' || v_ra || '/' || v_p7 || '_7.jpg';
  o_perfil := 'perfis/perfil_' || v_ga || '_1.jpg';

  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_m,   'sonda-m92-m-'   || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_c,   'sonda-m92-c-'   || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_x,   'sonda-m92-x-'   || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_ga,  'sonda-m92-ga-'  || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_gb,  'sonda-m92-gb-'  || v_sufixo || '@example.invalid', 'authenticated', 'authenticated'),
    (v_gxb, 'sonda-m92-gxb-' || v_sufixo || '@example.invalid', 'authenticated', 'authenticated');

  INSERT INTO public.unidades (id, nome, cidade) VALUES
    (v_ua, 'Sonda M92 A', 'Sonda'),
    (v_ub, 'Sonda M92 B', 'Sonda');

  INSERT INTO public.usuarios (id, nome, email, papel, unidade_id, ativo, foto_url) VALUES
    (v_m,   'Sonda M92 M',   'sonda-m92-m-'   || v_sufixo || '@example.invalid', 'motorista', v_ua, true, NULL),
    (v_c,   'Sonda M92 C',   'sonda-m92-c-'   || v_sufixo || '@example.invalid', 'motorista', v_ub, true, NULL),
    (v_x,   'Sonda M92 X',   'sonda-m92-x-'   || v_sufixo || '@example.invalid', 'motorista', v_ua, true, NULL),
    (v_ga,  'Sonda M92 GA',  'sonda-m92-ga-'  || v_sufixo || '@example.invalid', 'gestor',    v_ua, true, o_perfil),
    (v_gb,  'Sonda M92 GB',  'sonda-m92-gb-'  || v_sufixo || '@example.invalid', 'gestor',    v_ub, true, NULL),
    (v_gxb, 'Sonda M92 GXB', 'sonda-m92-gxb-' || v_sufixo || '@example.invalid', 'gestor',    v_ub, true, NULL);

  INSERT INTO public.usuario_unidades (usuario_id, unidade_id, papel, ativo, is_principal) VALUES
    (v_m,   v_ua, 'motorista', true,  true),
    (v_m,   v_ub, 'motorista', true,  false),
    (v_c,   v_ub, 'motorista', true,  true),
    (v_x,   v_ua, 'motorista', true,  true),
    (v_ga,  v_ua, 'gestor',    true,  true),
    (v_gb,  v_ub, 'gestor',    true,  true),
    (v_gxb, v_ub, 'gestor',    false, false);

  INSERT INTO public.rotas (id, unidade_id, motorista_id, status) VALUES
    (v_ra,  v_ua, v_m, 'em_andamento'),
    (v_rb,  v_ub, v_m, 'em_andamento'),
    (v_rb2, v_ub, v_c, 'concluida');

  -- Simula vínculo anterior de M em B desativado após o envio em RB2
  UPDATE public.usuario_unidades SET ativo = false
   WHERE usuario_id = v_m AND unidade_id = v_ub;

  INSERT INTO public.paradas (id, rota_id, ordem, endereco, latitude, longitude, tipo, status, foto_url) VALUES
    (v_p1,   v_rb,  1, 'Rua 1', -7.1195, -34.8450, 'entrega',  'concluida', o_1),
    (v_p2,   v_rb,  2, 'Rua 2', -7.1195, -34.8450, 'retirada', 'concluida', 'https://example.invalid/storage/v1/object/public/fotos-entrega/' || o_2),
    (v_p6,   v_rb,  3, 'Rua 3', -7.1195, -34.8450, 'entrega',  'concluida', o_6),
    (v_p7_b, v_rb,  4, 'Rua 4', -7.1195, -34.8450, 'entrega',  'concluida', o_7),
    (v_p3,   v_rb2, 1, 'Rua 5', -7.1195, -34.8450, 'entrega',  'concluida', o_3),
    (v_p4,   v_rb2, 2, 'Rua 6', -7.1195, -34.8450, 'retirada', 'concluida', o_4),
    (v_p7,   v_ra,  1, 'Rua 7', -7.1195, -34.8450, 'entrega',  'concluida', o_7);

  -- Restaura vínculo de M em B para a maior parte dos testes (mantendo o_3 sem M como motorista_id de RB2)
  UPDATE public.usuario_unidades SET ativo = true
   WHERE usuario_id = v_m AND unidade_id = v_ub;

  INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES
    ('fotos-entrega', o_1,      v_m,  v_m::text),
    ('fotos-entrega', o_2,      v_m,  v_m::text),
    ('fotos-entrega', o_3,      v_m,  v_m::text),
    ('fotos-entrega', o_4,      v_c,  v_c::text),
    ('fotos-entrega', o_5,      v_m,  v_m::text),
    ('fotos-entrega', o_6,      v_x,  v_x::text),
    ('fotos-entrega', o_7,      v_m,  v_m::text),
    ('fotos-entrega', o_perfil, v_ga, v_ga::text);

  -- 1. GB lê A/RB/<p1>.jpg
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_1;
    r := r || CASE WHEN v_n = 1
      THEN ' | 1 OK: gestor de B lê foto da rota de B salva na pasta A (1)'
      ELSE ' | 1 FALHOU: gestor de B lê ' || v_n || ' de 1' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 2. GB lê A/RB/<p2>.jpg (URL legada em paradas.foto_url)
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_2;
    r := r || CASE WHEN v_n = 1
      THEN ' | 2 OK: gestor de B lê foto referenciada por URL legada (1)'
      ELSE ' | 2 FALHOU: gestor de B lê ' || v_n || ' de 1' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 3. GB lê A/RB2/<p3>.jpg mesmo com rota reatribuída e vínculo de M em B inativo
  UPDATE public.usuario_unidades SET ativo = false
   WHERE usuario_id = v_m AND unidade_id = v_ub;
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_3;
    r := r || CASE WHEN v_n = 1
      THEN ' | 3 OK: gestor de B lê foto de rota reatribuída/vínculo inativo do motorista (1)'
      ELSE ' | 3 FALHOU: gestor de B lê ' || v_n || ' de 1' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 4. GA não lê B/RB2/<p4>.jpg
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_4;
    r := r || CASE WHEN v_n = 0
      THEN ' | 4 OK: gestor de A não lê foto de rota da loja B (0)'
      ELSE ' | 4 FALHOU: gestor de A lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 4 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 5. GB não lê A/RB/sem_parada.jpg
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_5;
    r := r || CASE WHEN v_n = 0
      THEN ' | 5 OK: gestor de B não lê objeto sem parada vinculada (0)'
      ELSE ' | 5 FALHOU: gestor de B lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 5 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 6. GB não lê A/RB/outro_dono.jpg (dono X não atende B)
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_6;
    r := r || CASE WHEN v_n = 0
      THEN ' | 6 OK: gestor de B não lê objeto cujo dono não atende a loja B (0)'
      ELSE ' | 6 FALHOU: gestor de B lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 6 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 7. GB não lê A/RA/<p7>.jpg mesmo referenciada em parada de RB
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_7;
    r := r || CASE WHEN v_n = 0
      THEN ' | 7 OK: gestor de B não lê foto cujo 2º segmento pertence à loja A (0)'
      ELSE ' | 7 FALHOU: gestor de B lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 7 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 8. GXB (gestor inativo em B) não lê A/RB/<p1>.jpg
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gxb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_1;
    r := r || CASE WHEN v_n = 0
      THEN ' | 8 OK: gestor com vínculo inativo em B não lê foto da rota de B (0)'
      ELSE ' | 8 FALHOU: gestor inativo em B lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 8 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 9. C (colega motorista em B) não lê A/RB/<p1>.jpg
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_1;
    r := r || CASE WHEN v_n = 0
      THEN ' | 9 OK: colega motorista em B não lê foto de rota de outro motorista (0)'
      ELSE ' | 9 FALHOU: colega motorista lê ' || v_n END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 9 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 10. Comportamentos existentes preservados
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ga, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_7;
    SELECT count(*) INTO v_n3 FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_perfil;
  EXCEPTION WHEN OTHERS THEN
    v_n := -1;
    v_n3 := -1;
  END;
  RESET ROLE;

  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_m, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n2 FROM storage.objects
     WHERE bucket_id = 'fotos-entrega' AND name = o_7;
  EXCEPTION WHEN OTHERS THEN
    v_n2 := -1;
  END;
  RESET ROLE;

  r := r || CASE WHEN v_n = 1 AND v_n2 = 1 AND v_n3 = 1
    THEN ' | 10 OK: leitura padrão de gestor, motorista e avatar preservada (1, 1, 1)'
    ELSE ' | 10 FALHOU: ga_rota=' || v_n || ', m_rota=' || v_n2 || ', ga_perfil=' || v_n3 END;

  -- 11. Segurança de formato em foto_de_rota_da_minha_loja
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_gb, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v_b1 := public.foto_de_rota_da_minha_loja('perfis/x.jpg', v_m, v_m::text);
    v_b2 := public.foto_de_rota_da_minha_loja('zzz/yyy/x.jpg', v_m, v_m::text);
    v_b3 := public.foto_de_rota_da_minha_loja(v_ua || '/' || v_rb || '/sub/x.jpg', v_m, v_m::text);
    v_b4 := public.foto_de_rota_da_minha_loja(o_1, v_m, v_m::text);
    r := r || CASE WHEN v_b1 IS FALSE AND v_b2 IS FALSE AND v_b3 IS FALSE AND v_b4 IS TRUE
      THEN ' | 11 OK: foto_de_rota_da_minha_loja responde false fora do formato e true para a rota da loja'
      ELSE ' | 11 FALHOU: perfis ' || COALESCE(v_b1::text, 'NULL')
        || ', zzz ' || COALESCE(v_b2::text, 'NULL')
        || ', subpasta ' || COALESCE(v_b3::text, 'NULL')
        || ', rota ' || COALESCE(v_b4::text, 'NULL') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 11 FALHOU: erro inesperado (' || SQLSTATE || ' ' || SQLERRM || ')';
  END;
  RESET ROLE;

  -- 12. Catálogo
  PERFORM set_config('request.jwt.claims', '', true);
  SELECT count(*) INTO v_n FROM pg_proc
   WHERE oid = to_regprocedure('public.foto_de_rota_da_minha_loja(text, uuid, text)')
     AND pg_get_userbyid(proowner) = 'postgres'
     AND prosecdef
     AND proconfig = ARRAY['search_path=""']
     AND has_function_privilege('authenticated', oid, 'EXECUTE')
     AND NOT has_function_privilege('anon', oid, 'EXECUTE');
  SELECT v_n + count(*) INTO v_n FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects'
     AND policyname = 'fotos-entrega select'
     AND roles = '{authenticated}'
     AND qual NOT ILIKE '%minhas_unidades_com_acesso%'
     AND qual NOT ILIKE '%get_my_unidade_ids%'
     AND qual ILIKE '%foto_de_rota_minha%'
     AND qual ILIKE '%foto_de_rota_da_minha_loja%';
  r := r || CASE WHEN v_n = 2
    THEN ' | 12 OK: função DEFINER, search_path vazio, dono postgres, EXECUTE só para authenticated; policy com os dois helpers'
    ELSE ' | 12 FALHOU: ' || v_n || ' de 2 conferências de catálogo' END;

  RAISE EXCEPTION 'SONDA M92 (desfeita):%', r;
END
$$;
