-- ============================================================================
-- Migration 94: aviso de rota em outra loja e uma rota em andamento por motorista
-- Date: 2026-12-14
-- Author: Wellinton Ribeiro
-- Purpose: duas mudanças da fila de rotas do motorista (spec
--   docs/superpowers/specs/2026-12-14-fila-de-rotas-do-motorista-design.md,
--   Parte A).
--
--   1. RPC nova `motoristas_com_rota_em_outra_loja(p_unidade_id, p_motoristas,
--      p_data)`: para a gestora de uma loja, diz quais motoristas da lista
--      dela têm rota em aberto em OUTRA loja — `pendente`/`em_andamento` na
--      data pedida, ou `em_andamento` em qualquer data (ele está ocupado
--      agora). Devolve só `motorista_id` e a contagem; nada de loja, data ou
--      parada. Só responde a gestor ativo de `p_unidade_id`, e só conta
--      motoristas com vínculo ativo de motorista nessa loja (a gestora já os
--      vê na lista dela). Teto de 200 ids. Fora disso, devolve vazio, nunca
--      erro. O app do gestor usa a resposta para avisar antes de lançar ou
--      trocar o motorista, e não repetir serviço entre lojas.
--
--   2. `iniciar_rota` (Migration 88) recusa iniciar uma rota pendente quando
--      o mesmo motorista já tem OUTRA rota `em_andamento` (em qualquer loja
--      onde ele tem vínculo ativo — a de loja com vínculo inativo não conta):
--      devolve `situacao_mudou` sem mexer em nada. Não é um retorno novo de
--      propósito: o app publicado só trata `situacao_mudou` e `sem_permissao`
--      como recusa (`useRouteActions.ts`, `startRoute`); qualquer outro texto
--      ele leria como "iniciada". Medido em 14/12/2026: nenhuma sobreposição
--      de rotas em andamento do mesmo motorista em 90 dias. O resto do corpo
--      é o vivo (lido por pg_get_functiondef em 14/12/2026), sem mudança.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. RPC: motoristas com rota em aberto em outra loja
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.motoristas_com_rota_em_outra_loja(
  p_unidade_id uuid,
  p_motoristas uuid[],
  p_data date
)
RETURNS TABLE (motorista_id uuid, rotas_abertas int)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.motorista_id, count(*)::int
    FROM public.rotas r
   WHERE cardinality(p_motoristas) <= 200
     AND r.motorista_id = ANY (p_motoristas)
     AND r.unidade_id <> p_unidade_id
     AND (
       (r.status IN ('pendente', 'em_andamento') AND r.data = p_data)
       OR r.status = 'em_andamento'
     )
     -- Quem pergunta é gestor ativo da loja.
     AND EXISTS (
       SELECT 1 FROM public.usuario_unidades g
        WHERE g.usuario_id = (SELECT auth.uid())
          AND g.unidade_id = p_unidade_id
          AND g.papel::text = 'gestor'
          AND g.ativo = true
     )
     -- O motorista tem vínculo ativo de motorista nessa mesma loja.
     AND EXISTS (
       SELECT 1 FROM public.usuario_unidades v
        WHERE v.usuario_id = r.motorista_id
          AND v.unidade_id = p_unidade_id
          AND v.papel::text = 'motorista'
          AND v.ativo = true
     )
   GROUP BY r.motorista_id;
$$;

ALTER FUNCTION public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date) TO authenticated, service_role;

COMMENT ON FUNCTION public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date) IS
  'Migration 94: para o gestor ativo de p_unidade_id, os motoristas de p_motoristas (até 200, com vínculo ativo de motorista nessa loja) que têm rota em aberto em OUTRA loja: pendente/em_andamento na data p_data, ou em_andamento em qualquer data. Devolve só motorista_id e a contagem (rotas_abertas > 0); fora disso, vazio.';

-- ----------------------------------------------------------------------------
-- 2. iniciar_rota: uma rota em andamento por motorista
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.iniciar_rota(p_rota_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_iniciada_em timestamptz;
  v_agora timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'sem_permissao';
  END IF;

  -- Só trava a rota de quem pode iniciá-la: o motorista dela, ativo, com
  -- vínculo ativo na loja da rota.
  SELECT r.status, r.iniciada_em
    INTO v_status, v_iniciada_em
    FROM public.rotas r
   WHERE r.id = p_rota_id
     AND r.motorista_id = auth.uid()
     AND (SELECT public.usuario_atual_ativo())
     AND EXISTS (
       SELECT 1 FROM public.usuario_unidades uu
        WHERE uu.usuario_id = auth.uid()
          AND uu.unidade_id = r.unidade_id
          AND uu.ativo = true
     )
   FOR NO KEY UPDATE OF r;

  IF NOT FOUND THEN
    RETURN 'sem_permissao';
  END IF;

  IF v_status NOT IN ('pendente', 'em_andamento') THEN
    RETURN 'situacao_mudou';
  END IF;

  -- Migration 94: uma rota em andamento por motorista. Outra rota dele já em
  -- andamento (em qualquer loja onde ele tem vínculo ativo) recusa o início
  -- desta, sem mexer em nada. Rota de loja cujo vínculo está inativo não
  -- conta: o motorista não a vê nem consegue concluí-la, e ela o travaria.
  -- 'situacao_mudou' porque o app publicado lê qualquer outro texto como
  -- "iniciada"; com ele, recarrega e mostra a rota em andamento.
  -- Serializa os inícios do motorista: em READ COMMITTED, dois inícios simultâneos de rotas diferentes passariam os dois pelo EXISTS.
  PERFORM pg_advisory_xact_lock(hashtextextended('iniciar_rota:' || auth.uid()::text, 0));
  IF v_status = 'pendente' AND EXISTS (
    SELECT 1 FROM public.rotas o
     WHERE o.motorista_id = auth.uid()
       AND o.id <> p_rota_id
       AND o.status = 'em_andamento'
       AND EXISTS (
         SELECT 1 FROM public.usuario_unidades ou
          WHERE ou.usuario_id = auth.uid()
            AND ou.unidade_id = o.unidade_id
            AND ou.ativo = true
       )
  ) THEN
    RETURN 'situacao_mudou';
  END IF;

  -- Trava as paradas antes de mexer (a ordem de finalizar_rota).
  PERFORM 1 FROM public.paradas p WHERE p.rota_id = p_rota_id FOR NO KEY UPDATE;

  IF v_status = 'pendente' THEN
    UPDATE public.rotas
       SET status = 'em_andamento',
           iniciada_em = v_agora
     WHERE id = p_rota_id;
    v_iniciada_em := v_agora;
  END IF;

  -- Partida (ordem 0, fora das paradas reais): concluída, se ainda pendente.
  UPDATE public.paradas
     SET status = 'concluida',
         concluida_em = coalesce(v_iniciada_em, v_agora)
   WHERE rota_id = p_rota_id
     AND is_checkpoint = false
     AND ordem = 0
     AND status = 'pendente';

  -- 1ª parada real pendente em andamento, se nenhuma real já estiver.
  IF NOT EXISTS (
    SELECT 1 FROM public.paradas p
     WHERE p.rota_id = p_rota_id
       AND p.is_checkpoint IS DISTINCT FROM false
       AND p.status = 'em_andamento'
  ) THEN
    UPDATE public.paradas
       SET status = 'em_andamento'
     WHERE id = (
       SELECT p.id FROM public.paradas p
        WHERE p.rota_id = p_rota_id
          AND p.is_checkpoint IS DISTINCT FROM false
          AND p.status = 'pendente'
        ORDER BY p.ordem
        LIMIT 1
     )
       AND status = 'pendente';
  END IF;

  IF v_status = 'em_andamento' THEN
    RETURN 'ja_iniciada';
  END IF;

  RETURN 'iniciada';
END;
$$;

ALTER FUNCTION public.iniciar_rota(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.iniciar_rota(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iniciar_rota(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.iniciar_rota(uuid) IS
  'Migration 88: o motorista da rota (cadastro ativo, vínculo ativo na loja) inicia a rota pendente numa transação: rota em_andamento com iniciada_em, partida concluída e 1ª parada real em andamento. Idempotente: rota já em andamento devolve ja_iniciada e completa o que faltar. Migration 94: com outra rota do mesmo motorista em andamento numa loja onde ele tem vínculo ativo, a pendente não inicia (situacao_mudou). Devolve iniciada | ja_iniciada | situacao_mudou | sem_permissao.';

COMMIT;

-- ROLLBACK:
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date);
-- CREATE OR REPLACE FUNCTION public.iniciar_rota(p_rota_id uuid)
--  RETURNS text
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO ''
-- AS $function$
-- DECLARE
--   v_status text;
--   v_iniciada_em timestamptz;
--   v_agora timestamptz := now();
-- BEGIN
--   IF auth.uid() IS NULL THEN
--     RETURN 'sem_permissao';
--   END IF;
--
--   -- Só trava a rota de quem pode iniciá-la: o motorista dela, ativo, com
--   -- vínculo ativo na loja da rota.
--   SELECT r.status, r.iniciada_em
--     INTO v_status, v_iniciada_em
--     FROM public.rotas r
--    WHERE r.id = p_rota_id
--      AND r.motorista_id = auth.uid()
--      AND (SELECT public.usuario_atual_ativo())
--      AND EXISTS (
--        SELECT 1 FROM public.usuario_unidades uu
--         WHERE uu.usuario_id = auth.uid()
--           AND uu.unidade_id = r.unidade_id
--           AND uu.ativo = true
--      )
--    FOR NO KEY UPDATE OF r;
--
--   IF NOT FOUND THEN
--     RETURN 'sem_permissao';
--   END IF;
--
--   IF v_status NOT IN ('pendente', 'em_andamento') THEN
--     RETURN 'situacao_mudou';
--   END IF;
--
--   -- Trava as paradas antes de mexer (a ordem de finalizar_rota).
--   PERFORM 1 FROM public.paradas p WHERE p.rota_id = p_rota_id FOR NO KEY UPDATE;
--
--   IF v_status = 'pendente' THEN
--     UPDATE public.rotas
--        SET status = 'em_andamento',
--            iniciada_em = v_agora
--      WHERE id = p_rota_id;
--     v_iniciada_em := v_agora;
--   END IF;
--
--   -- Partida (ordem 0, fora das paradas reais): concluída, se ainda pendente.
--   UPDATE public.paradas
--      SET status = 'concluida',
--          concluida_em = coalesce(v_iniciada_em, v_agora)
--    WHERE rota_id = p_rota_id
--      AND is_checkpoint = false
--      AND ordem = 0
--      AND status = 'pendente';
--
--   -- 1ª parada real pendente em andamento, se nenhuma real já estiver.
--   IF NOT EXISTS (
--     SELECT 1 FROM public.paradas p
--      WHERE p.rota_id = p_rota_id
--        AND p.is_checkpoint IS DISTINCT FROM false
--        AND p.status = 'em_andamento'
--   ) THEN
--     UPDATE public.paradas
--        SET status = 'em_andamento'
--      WHERE id = (
--        SELECT p.id FROM public.paradas p
--         WHERE p.rota_id = p_rota_id
--           AND p.is_checkpoint IS DISTINCT FROM false
--           AND p.status = 'pendente'
--         ORDER BY p.ordem
--         LIMIT 1
--      )
--        AND status = 'pendente';
--   END IF;
--
--   IF v_status = 'em_andamento' THEN
--     RETURN 'ja_iniciada';
--   END IF;
--
--   RETURN 'iniciada';
-- END;
-- $function$;
-- ALTER FUNCTION public.iniciar_rota(uuid) OWNER TO postgres;
-- REVOKE ALL ON FUNCTION public.iniciar_rota(uuid) FROM PUBLIC, anon;
-- GRANT EXECUTE ON FUNCTION public.iniciar_rota(uuid) TO authenticated, service_role;
-- COMMENT ON FUNCTION public.iniciar_rota(uuid) IS
--   'Migration 88: o motorista da rota (cadastro ativo, vínculo ativo na loja) inicia a rota pendente numa transação: rota em_andamento com iniciada_em, partida concluída e 1ª parada real em andamento. Idempotente: rota já em andamento devolve ja_iniciada e completa o que faltar. Devolve iniciada | ja_iniciada | situacao_mudou | sem_permissao.';
-- COMMIT;
