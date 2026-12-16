-- ============================================================================
-- Migration 96: locais_confirmados
-- Date: 2026-12-15
-- Author: Wellinton Ribeiro
-- Purpose: o app lembra, por loja, o ponto de porta que o gestor confirmou
--   para cada endereço (chave normalizada do endereço -> latitude/longitude).
--   Só gestor com vínculo ativo na loja lê, grava e corrige; não há DELETE
--   (a linha some junto com a loja, pelo ON DELETE CASCADE).
-- ============================================================================

BEGIN;

-- 1. Tabela
CREATE TABLE IF NOT EXISTS public.locais_confirmados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unidade_id uuid NOT NULL REFERENCES public.unidades(id) ON DELETE CASCADE,
  chave text NOT NULL CHECK (length(chave) BETWEEN 3 AND 500),
  endereco text NOT NULL,
  latitude numeric NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  confirmado_por uuid DEFAULT auth.uid() REFERENCES public.usuarios(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT locais_confirmados_unidade_chave_key UNIQUE (unidade_id, chave)
);

-- 2. Índices (o UNIQUE já cobre unidade_id; falta a FK de confirmado_por)
CREATE INDEX IF NOT EXISTS idx_locais_confirmados_confirmado_por
  ON public.locais_confirmados (confirmado_por);

-- 3. updated_at: reaproveita a função das demais tabelas
DROP TRIGGER IF EXISTS tr_locais_confirmados_updated_at ON public.locais_confirmados;
CREATE TRIGGER tr_locais_confirmados_updated_at
  BEFORE UPDATE ON public.locais_confirmados
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 4. RLS: só gestor com vínculo ativo na loja; sem policy de DELETE
ALTER TABLE public.locais_confirmados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS locais_confirmados_select ON public.locais_confirmados;
CREATE POLICY locais_confirmados_select ON public.locais_confirmados
  FOR SELECT TO authenticated
  USING (public.current_user_is_gestor_of_unidade(unidade_id));

DROP POLICY IF EXISTS locais_confirmados_insert ON public.locais_confirmados;
CREATE POLICY locais_confirmados_insert ON public.locais_confirmados
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_gestor_of_unidade(unidade_id));

DROP POLICY IF EXISTS locais_confirmados_update ON public.locais_confirmados;
CREATE POLICY locais_confirmados_update ON public.locais_confirmados
  FOR UPDATE TO authenticated
  USING (public.current_user_is_gestor_of_unidade(unidade_id))
  WITH CHECK (public.current_user_is_gestor_of_unidade(unidade_id));

-- 5. Privilégios: nada a anon, sem DELETE
REVOKE ALL ON public.locais_confirmados FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.locais_confirmados TO authenticated;
GRANT ALL ON public.locais_confirmados TO service_role;

COMMENT ON TABLE public.locais_confirmados IS
  'Ponto de porta confirmado pelo gestor, por loja e por endereço (chave normalizada). Só gestor ativo da loja acessa; sem DELETE.';

COMMIT;

-- ROLLBACK:
-- BEGIN;
-- DROP TABLE IF EXISTS public.locais_confirmados;
-- COMMIT;
