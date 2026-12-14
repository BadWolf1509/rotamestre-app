-- ============================================================================
-- Migration 93: auditoria da troca de status da rota grava quem fez a ação
-- Date: 2026-12-14
-- Author: Wellinton Ribeiro
-- Purpose: o gatilho `log_rota_status` (função `log_rota_status_change`)
--   gravava `logs.usuario_id = NEW.motorista_id` em toda troca de status,
--   então o cancelamento e a reativação feitos pelo GESTOR apareciam no
--   histórico como se fossem do motorista. Caso real (14/12/2026): a rota
--   1775f475-... foi cancelada pela gestora (conta da Afra, pelo log de acesso
--   da API) e o log `rota_cancelada` ficou no nome do motorista.
--
--   Agora o autor é `auth.uid()` quando há sessão E a pessoa tem perfil em
--   `usuarios` (`logs.usuario_id` tem FK para `usuarios`: um usuário do Auth
--   sem perfil, como um admin do painel, faria o UPDATE da rota falhar). Sem
--   sessão (expiração automática, chave secreta) ou sem perfil, segue o
--   motorista, como antes. `detalhes.alterado_por` guarda o `auth.uid()` cru
--   (null = sem sessão, isto é, sistema), para não confundir sistema com
--   motorista.
--
--   Efeito colateral conhecido: a policy `logs_select` deixa cada um ler os
--   logs com `usuario_id = auth.uid()`; o log de cancelamento feito pelo
--   gestor deixa de ser legível pelo motorista por esse ramo. Nenhuma tela do
--   motorista lê `logs` (a linha do tempo é do gestor, que lê pela loja).
--
--   A deduplicação de 5 s (`prevent_duplicate_log`) compara `usuario_id`;
--   quando o motorista é quem muda o status, o autor continua o mesmo de antes.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.log_rota_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sessao uuid := auth.uid();
  v_autor uuid;
BEGIN
  IF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
    -- Quem fez a ação, se tiver perfil (FK de logs.usuario_id); senão, o
    -- motorista da rota, como antes da Migration 93.
    IF v_sessao IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.usuarios u WHERE u.id = v_sessao) THEN
      v_autor := v_sessao;
    ELSE
      v_autor := NEW.motorista_id;
    END IF;

    INSERT INTO public.logs (rota_id, usuario_id, evento, detalhes)
    VALUES (
      NEW.id,
      v_autor,
      -- Nomes de eventos reconhecidos pela linha do tempo (src/lib/timeline.ts)
      CASE
        WHEN NEW.status = 'em_andamento' AND OLD.status = 'pendente'
          THEN 'motorista_iniciou_rota'
        WHEN NEW.status = 'concluida'
          THEN 'motorista_concluiu_rota'
        WHEN NEW.status = 'cancelada'
          THEN 'rota_cancelada'
        WHEN NEW.status = 'nao_executada'
          THEN 'rota_expirada'
        ELSE 'status_alterado'
      END,
      jsonb_build_object(
        'status_anterior', OLD.status,
        'status_novo', NEW.status,
        'motorista_id', NEW.motorista_id,
        'alterado_por', v_sessao,
        'timestamp', now()
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.log_rota_status_change() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.log_rota_status_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_rota_status_change() TO service_role;

COMMENT ON FUNCTION public.log_rota_status_change() IS
  'Gatilho log_rota_status: grava em logs a troca de status da rota. Autor = auth.uid() com perfil em usuarios; sem sessão ou sem perfil, o motorista da rota. detalhes.alterado_por = auth.uid() cru (null = sistema). Migration 93.';

COMMIT;

-- ROLLBACK:
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.log_rota_status_change()
-- RETURNS trigger
-- LANGUAGE plpgsql
-- SECURITY DEFINER
-- SET search_path TO 'public'
-- AS $$
-- BEGIN
--   IF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
--     INSERT INTO logs (rota_id, usuario_id, evento, detalhes)
--     VALUES (
--       NEW.id,
--       NEW.motorista_id,
--       CASE
--         WHEN NEW.status = 'em_andamento' AND OLD.status = 'pendente'
--           THEN 'motorista_iniciou_rota'
--         WHEN NEW.status = 'concluida'
--           THEN 'motorista_concluiu_rota'
--         WHEN NEW.status = 'cancelada'
--           THEN 'rota_cancelada'
--         WHEN NEW.status = 'nao_executada'
--           THEN 'rota_expirada'
--         ELSE 'status_alterado'
--       END,
--       jsonb_build_object(
--         'status_anterior', OLD.status,
--         'status_novo', NEW.status,
--         'motorista_id', NEW.motorista_id,
--         'timestamp', NOW()
--       )
--     );
--   END IF;
--   RETURN NEW;
-- END;
-- $$;
-- COMMENT ON FUNCTION public.log_rota_status_change() IS NULL;
-- COMMIT;
