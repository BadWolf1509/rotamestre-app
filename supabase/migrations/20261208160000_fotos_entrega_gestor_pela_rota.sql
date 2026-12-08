-- ============================================================================
-- Migration 92: bucket fotos-entrega — gestor ativo lê foto pela loja da rota
-- Date: 2026-12-08
-- Author: Wellinton Ribeiro
-- Purpose:
--   A policy de SELECT do bucket (`"fotos-entrega select"`, Migration 65)
--   autoriza o gestor pelo 1º segmento do path (`<loja>/<rota>/<arquivo>`).
--   Motoristas vinculados a múltiplas lojas usando versões anteriores ao
--   PR #513 enviam comprovantes de rotas da loja B para a pasta da loja
--   legada A (`usuarios.unidade_id`), mantendo `<rota_id>` no 2º segmento,
--   `owner` igual ao motorista e `paradas.foto_url` apontando para o objeto.
--   Nesse caso o gestor da loja B (dona da rota) não consegue gerar signed URL.
--
--   Esta migration acrescenta o helper `foto_de_rota_da_minha_loja(text, uuid, text)`
--   (SECURITY DEFINER, `search_path` vazio, dono `postgres`, EXECUTE apenas
--   para `authenticated` e `service_role`):
--     - valida formato UUID dos dois segmentos antes de qualquer cast;
--     - exige que quem chama seja gestor ativo (`uu.ativo = true`,
--       `uu.papel::text = 'gestor'`) da loja dona da rota (`rotas.unidade_id`);
--     - exige que o dono do objeto (`owner` / `owner_id`) seja o motorista da
--       rota ou tenha vínculo em `usuario_unidades` com a loja da rota;
--     - exige que a foto esteja vinculada a uma parada dessa rota em
--       `public.paradas` (`foto_url` ou `foto_comprovante`, path puro ou URL
--       legada terminada em `/<path>`).
--
--   Os demais ramos da policy de SELECT (dono, gestor pelo 1º segmento,
--   `foto_de_rota_minha(name)` do motorista, `perfis` e `incidentes`) e as
--   policies de INSERT e DELETE não mudam, mantendo o upload de versões
--   anteriores do app funcionando sem regressão.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Helper do ramo do gestor pela loja da rota
-- ---------------------------------------------------------------------------

-- p_nome = '<unidade_legada>/<rota>/<arquivo>'; true quando quem chama é
-- gestor ativo da loja dona da rota, o objeto pertence a quem atende a loja
-- da rota (motorista da rota ou vínculo na loja) e uma parada dessa rota
-- referencia o objeto.
CREATE OR REPLACE FUNCTION public.foto_de_rota_da_minha_loja(
  p_nome text,
  p_owner uuid,
  p_owner_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_partes text[] := storage.foldername(p_nome);
BEGIN
  IF array_length(v_partes, 1) IS DISTINCT FROM 2
     OR v_partes[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_partes[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM public.rotas r
      JOIN public.usuario_unidades uu_gestor
        ON uu_gestor.unidade_id = r.unidade_id
       AND uu_gestor.usuario_id = auth.uid()
       AND uu_gestor.ativo = true
       AND uu_gestor.papel::text = 'gestor'
     WHERE r.id = v_partes[2]::uuid
       AND (
         (p_owner IS NOT NULL AND (
           r.motorista_id = p_owner
           OR EXISTS (
             SELECT 1
               FROM public.usuario_unidades uu_dono
              WHERE uu_dono.usuario_id = p_owner
                AND uu_dono.unidade_id = r.unidade_id
           )
         ))
         OR (p_owner_id IS NOT NULL AND (
           r.motorista_id::text = p_owner_id
           OR EXISTS (
             SELECT 1
               FROM public.usuario_unidades uu_dono
              WHERE uu_dono.usuario_id::text = p_owner_id
                AND uu_dono.unidade_id = r.unidade_id
           )
         ))
       )
       AND EXISTS (
         SELECT 1
           FROM public.paradas p
          WHERE p.rota_id = r.id
            AND (
              p.foto_url = p_nome
              OR right(p.foto_url, length(p_nome) + 1) = '/' || p_nome
              OR p.foto_comprovante = p_nome
              OR right(p.foto_comprovante, length(p_nome) + 1) = '/' || p_nome
            )
       )
  );
END;
$$;

ALTER FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) IS
  'true quando o path <loja>/<rota>/<arquivo> pertence a parada da rota no 2º segmento, quem chama é gestor ativo de rotas.unidade_id e o dono do objeto atende a loja da rota. Usada na policy de SELECT do bucket fotos-entrega (Migration 92).';

-- ---------------------------------------------------------------------------
-- 2. Policy de SELECT do bucket
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "fotos-entrega select" ON storage.objects;

CREATE POLICY "fotos-entrega select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'fotos-entrega'
    AND (
      -- (a) próprios uploads
      owner = (SELECT auth.uid())
      OR owner_id = (SELECT auth.uid())::text
      -- (b1) gestor com vínculo ativo de gestor na loja do 1º segmento (TEXT, cast-safe)
      OR (storage.foldername(name))[1] IN (
        SELECT uu.unidade_id::text
        FROM public.usuario_unidades uu
        WHERE uu.usuario_id = (SELECT auth.uid())
          AND uu.ativo = true
          AND uu.papel::text = 'gestor'
      )
      -- (b1b) gestor ativo da loja dona da rota do 2º segmento (comprovantes enviados em pasta legada)
      OR public.foto_de_rota_da_minha_loja(name, owner, owner_id)
      -- (b2) motorista: foto de rota dele (2º segmento), como paradas_select
      OR public.foto_de_rota_minha(name)
      -- (c) avatares: referenciado por linha de usuarios visível ao caller
      --     E essa linha é do dono do objeto (Migration 38).
      OR (
        (storage.foldername(name))[1] = 'perfis'
        AND EXISTS (
          SELECT 1
          FROM public.usuarios u
          WHERE (
              u.foto_url = objects.name
              OR right(u.foto_url, length(objects.name) + 1) = '/' || objects.name
            )
            AND (u.id = objects.owner OR u.id::text = objects.owner_id)
        )
      )
      -- (d) incidentes: referenciado por incidente visível ao caller
      --     E o incidente é do dono do objeto (Migration 38).
      OR (
        (storage.foldername(name))[1] = 'incidentes'
        AND EXISTS (
          SELECT 1
          FROM public.incidentes i
          WHERE (
              i.foto_url = objects.name
              OR right(i.foto_url, length(objects.name) + 1) = '/' || objects.name
            )
            AND (i.motorista_id = objects.owner OR i.motorista_id::text = objects.owner_id)
        )
      )
    )
  );

COMMIT;

-- ============================================================================
-- Conferência (só SELECT), depois de aplicar:
-- 1. a policy de SELECT cita foto_de_rota_minha e foto_de_rota_da_minha_loja
-- SELECT policyname, roles,
--        qual ILIKE '%minhas_unidades_com_acesso%' OR qual ILIKE '%get_my_unidade_ids%' AS por_loja,
--        qual ILIKE '%foto_de_rota_minha%' AS rota_motorista,
--        qual ILIKE '%foto_de_rota_da_minha_loja%' AS rota_gestor
--   FROM pg_policies
--  WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fotos-entrega select';
-- 2. helper: DEFINER, search_path vazio, dono postgres, sem EXECUTE para anon
-- SELECT proname, prosecdef, proconfig, pg_get_userbyid(proowner) AS dono,
--        has_function_privilege('anon', oid, 'EXECUTE') AS anon,
--        has_function_privilege('authenticated', oid, 'EXECUTE') AS authenticated
--   FROM pg_proc WHERE oid = 'public.foto_de_rota_da_minha_loja(text, uuid, text)'::regprocedure;
-- ============================================================================

-- ROLLBACK:
-- -- Restaura a policy da Migration 65 e remove a função nova. A policy volta
-- -- antes de a função sair, porque a policy depende dela.
-- BEGIN;
-- DROP POLICY IF EXISTS "fotos-entrega select" ON storage.objects;
-- CREATE POLICY "fotos-entrega select" ON storage.objects
--   FOR SELECT TO authenticated
--   USING (
--     bucket_id = 'fotos-entrega'
--     AND (
--       owner = (SELECT auth.uid())
--       OR owner_id = (SELECT auth.uid())::text
--       OR (storage.foldername(name))[1] IN (
--         SELECT uu.unidade_id::text
--         FROM public.usuario_unidades uu
--         WHERE uu.usuario_id = (SELECT auth.uid())
--           AND uu.ativo = true
--           AND uu.papel::text = 'gestor'
--       )
--       OR public.foto_de_rota_minha(name)
--       OR (
--         (storage.foldername(name))[1] = 'perfis'
--         AND EXISTS (
--           SELECT 1
--           FROM public.usuarios u
--           WHERE (
--               u.foto_url = objects.name
--               OR right(u.foto_url, length(objects.name) + 1) = '/' || objects.name
--             )
--             AND (u.id = objects.owner OR u.id::text = objects.owner_id)
--         )
--       )
--       OR (
--         (storage.foldername(name))[1] = 'incidentes'
--         AND EXISTS (
--           SELECT 1
--           FROM public.incidentes i
--           WHERE (
--               i.foto_url = objects.name
--               OR right(i.foto_url, length(objects.name) + 1) = '/' || objects.name
--             )
--             AND (i.motorista_id = objects.owner OR i.motorista_id::text = objects.owner_id)
--         )
--       )
--     )
--   );
-- DROP FUNCTION IF EXISTS public.foto_de_rota_da_minha_loja(text, uuid, text);
-- COMMIT;
