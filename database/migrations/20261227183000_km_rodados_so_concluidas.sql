-- ============================================================================
-- Migration 97: "Km rodados" soma só as rotas concluídas
-- Date: 2026-12-27
-- Author: Wellinton Ribeiro
-- Purpose:
--   `resumo_desempenho_motorista` alimenta o "Km rodados" de Meu Desempenho e
--   os km do cabeçalho do Histórico. Desde a Migration 55 ela somava
--   `rotas.distancia_total` de TODAS as rotas do período, inclusive canceladas,
--   não executadas e pendentes: o motorista demo aparecia com 37 km sem ter
--   concluído nenhuma rota (visto em 27/12/2026).
--
--   Agora a soma leva FILTER (status = 'concluida'), a mesma regra que o gestor
--   já vê (`vw_performance_motoristas`, Migration 80, e
--   `desempenho_motorista_na_loja`, Migrations 89 e 90) e que a Início do
--   motorista usa ("ontem" e "hoje"). Só `distancia_total` muda: contagens,
--   paradas, tempo médio, período, 42501 e visibilidade são os da Migration 90.
--
--   Alternativas consideradas: (a) corrigir na RPC (escolhida): vale para as
--   duas telas e para o app já publicado, sem versão nova; (b) coluna nova
--   `distancia_concluidas`: o app publicado continuaria errado e o significado
--   ficaria em dobro; (c) somar no app: volta ao corte de 1.000 linhas do
--   PostgREST que a Migration 55 resolveu.
--
--   CREATE OR REPLACE com a mesma assinatura e o mesmo retorno: não há DROP
--   nem mudança de contrato, e a ACL é preservada (reafirmada abaixo).
--
--   Antes de aplicar, confira que o corpo vivo é o da Migration 90:
--     SELECT md5(prosrc) FROM pg_proc WHERE oid =
--       'public.resumo_desempenho_motorista(uuid, integer, date, date)'::regprocedure;
--     esperado: edff0f5218c783e64521df7a03469503
--
--   APLICAR COMO `postgres`.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.resumo_desempenho_motorista(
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
SECURITY DEFINER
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
      -- Km rodados: só rota concluída, a regra da Migration 80 (o km gravado é o
      -- planejado; rota cancelada, não executada ou aberta não foi rodada).
      COALESCE(sum(rv.km) FILTER (WHERE rv.st = 'concluida'), 0)::numeric AS km,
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

ALTER FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) TO authenticated, service_role;

COMMENT ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) IS
  'Migration 97 (sobre a 90): totais de desempenho do motorista (rotas, km só das rotas concluídas, paradas sem partida/chegada, entregas em rotas concluídas, tempo médio). Chama: o próprio motorista ativo ou gestor ativo de loja dele (42501 senão); soma só rotas que a RLS de rotas mostraria a quem chama. Período: p_de/p_ate (intervalo fechado sobre rotas.data) quando um dos dois vier, e p_dias é ignorado; senão p_dias = dias corridos para trás a partir de hoje em America/Sao_Paulo, NULL = desde sempre. tempo_medio_minutos = média de concluida_em - iniciada_em, em minutos, das rotas do conjunto (qualquer status) com as duas marcas e diferença > 0 e < 1440 min (a fórmula de useHistoricoMetrics), sem arredondar; NULL sem rota com tempo.';

COMMIT;

-- Comportamento: database/sondas/20261227183000_sonda_migration97.sql

-- ROLLBACK:
-- (volta ao corpo da Migration 90, que soma os km de todas as rotas)
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- CREATE OR REPLACE FUNCTION public.resumo_desempenho_motorista(
--   p_motorista_id uuid,
--   p_dias integer DEFAULT NULL,
--   p_de date DEFAULT NULL,
--   p_ate date DEFAULT NULL
-- )
-- RETURNS TABLE (
--   desde date,
--   total_rotas integer,
--   rotas_concluidas integer,
--   rotas_canceladas integer,
--   distancia_total numeric,
--   total_paradas integer,
--   paradas_concluidas integer,
--   paradas_puladas integer,
--   entregas_em_rotas_concluidas integer,
--   tempo_medio_minutos numeric
-- )
-- LANGUAGE plpgsql
-- STABLE
-- SECURITY DEFINER
-- SET search_path = ''
-- AS $$
-- DECLARE
--   v_uid uuid := auth.uid();
--   v_ativo boolean := public.usuario_atual_ativo();
--   v_desde date;
--   v_ate date;
-- BEGIN
--   IF v_uid IS NULL OR p_motorista_id IS NULL OR NOT (
--     (v_uid = p_motorista_id AND v_ativo)
--     OR EXISTS (
--       SELECT 1
--       FROM public.usuario_unidades g
--       JOIN public.usuario_unidades m
--         ON m.unidade_id = g.unidade_id
--        AND m.usuario_id = p_motorista_id
--        AND m.papel = 'motorista'
--       WHERE g.usuario_id = v_uid
--         AND g.papel = 'gestor' AND g.ativo
--     )
--   ) THEN
--     RAISE EXCEPTION 'Sem permissão para ver os números deste motorista.'
--       USING ERRCODE = '42501';
--   END IF;
--
--   -- Período: p_de/p_ate (intervalo fechado) vencem p_dias, que é ignorado.
--   IF p_de IS NOT NULL OR p_ate IS NOT NULL THEN
--     v_desde := p_de;
--     v_ate := p_ate;
--   ELSIF p_dias IS NOT NULL THEN
--     IF p_dias < 0 THEN
--       RAISE EXCEPTION 'Período inválido: p_dias não pode ser negativo.'
--         USING ERRCODE = '22023';
--     END IF;
--     v_desde := (now() AT TIME ZONE 'America/Sao_Paulo')::date - p_dias;
--   END IF;
--
--   RETURN QUERY
--   WITH rv AS (
--     SELECT r.id, r.status AS st, r.distancia_total AS km,
--            r.iniciada_em AS ini, r.concluida_em AS fim
--     FROM public.rotas r
--     WHERE r.motorista_id = p_motorista_id
--       AND (v_desde IS NULL OR r.data >= v_desde)
--       AND (v_ate IS NULL OR r.data <= v_ate)
--       AND EXISTS (
--         SELECT 1
--         FROM public.usuario_unidades uu
--         WHERE uu.usuario_id = v_uid AND uu.unidade_id = r.unidade_id AND uu.ativo AND (uu.papel = 'gestor' OR (r.motorista_id = v_uid AND v_ativo))
--       )
--   ),
--   pr AS (
--     SELECT p.status AS st, rv.st AS st_rota
--     FROM rv
--     JOIN public.paradas p ON p.rota_id = rv.id
--     WHERE p.is_checkpoint IS DISTINCT FROM false
--   ),
--   tr AS (
--     SELECT
--       count(*)::integer AS n,
--       (count(*) FILTER (WHERE rv.st = 'concluida'))::integer AS conc,
--       (count(*) FILTER (WHERE rv.st = 'cancelada'))::integer AS canc,
--       COALESCE(sum(rv.km), 0)::numeric AS km,
--       -- A fórmula do cabeçalho do Histórico (useHistoricoMetrics): qualquer
--       -- status, as duas marcas, 0 < diferença < 1440 min. Sem arredondar.
--       (avg(extract(epoch FROM rv.fim - rv.ini) / 60) FILTER (
--         WHERE rv.ini IS NOT NULL
--           AND rv.fim IS NOT NULL
--           AND rv.fim > rv.ini
--           AND rv.fim - rv.ini < interval '1440 minutes'
--       ))::numeric AS tempo
--     FROM rv
--   ),
--   tp AS (
--     SELECT
--       count(*)::integer AS n,
--       (count(*) FILTER (WHERE pr.st = 'concluida'))::integer AS conc,
--       (count(*) FILTER (WHERE pr.st = 'pulada'))::integer AS pul,
--       (count(*) FILTER (WHERE pr.st = 'concluida' AND pr.st_rota = 'concluida'))::integer AS entregas
--     FROM pr
--   )
--   SELECT v_desde, tr.n, tr.conc, tr.canc, tr.km, tp.n, tp.conc, tp.pul, tp.entregas, tr.tempo
--   FROM tr CROSS JOIN tp;
-- END;
-- $$;
-- ALTER FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) OWNER TO postgres;
-- REVOKE ALL ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) FROM PUBLIC, anon;
-- GRANT EXECUTE ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) TO authenticated, service_role;
-- COMMENT ON FUNCTION public.resumo_desempenho_motorista(uuid, integer, date, date) IS
--   'Migration 90 (sobre a 55): totais de desempenho do motorista (rotas, km, paradas sem partida/chegada, entregas em rotas concluídas, tempo médio). Chama: o próprio motorista ativo ou gestor ativo de loja dele (42501 senão); soma só rotas que a RLS de rotas mostraria a quem chama. Período: p_de/p_ate (intervalo fechado sobre rotas.data) quando um dos dois vier, e p_dias é ignorado; senão p_dias = dias corridos para trás a partir de hoje em America/Sao_Paulo, NULL = desde sempre. tempo_medio_minutos = média de concluida_em - iniciada_em, em minutos, das rotas do conjunto (qualquer status) com as duas marcas e diferença > 0 e < 1440 min (a fórmula de useHistoricoMetrics), sem arredondar; NULL sem rota com tempo.';
-- COMMIT;
