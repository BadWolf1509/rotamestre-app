-- ============================================================================
-- Migration 94: lembrete, aviso final e expiração rodam no pg_cron do banco
-- Date: 2026-12-14
-- Author: Wellinton Ribeiro
-- Purpose:
--   O agendador era o cron do GitHub Actions (`expire-routes.yml`), que chama
--   as Edge Functions `remind-routes` e `expire-routes`. Em dezembro de 2026
--   ele chegava com 14–15 h de atraso (eram 7–9 h em novembro): o lembrete
--   das 16:00 rodava perto das 07:00 do dia seguinte. A janela da Migration 83
--   (lembrete 15:00–17:00, aviso final 19:00–22:00, em America/Sao_Paulo)
--   devolve 0 fora do horário, então nenhum lembrete saiu de 09/11 a 14/12 —
--   30 execuções seguidas com `routes_found: 0`. A expiração seguia certa,
--   porque tolera atraso.
--
--   Agora o próprio banco dispara, pelo pg_cron, no horário:
--     rotamestre-lembrete     '0 19 * * 1-5'  16:00 seg–sex em São Paulo
--     rotamestre-aviso-final  '0 23 * * 1-5'  20:00 seg–sex
--     rotamestre-expiracao    '0 1 * * 2-6'   22:00 seg–sex
--   (o pg_cron do Supabase roda em GMT; São Paulo não tem horário de verão).
--   Os jobs chamam `executar_agendador(acao)`, que chama as MESMAS funções que
--   as Edge Functions chamavam. O push sai pelo gatilho de `notificacoes`
--   (`trigger_send_push_notification`), então não há HTTP nem segredo novo.
--
--   `saude_agendador()` devolve uma linha por job com problema (ausente,
--   erro na última execução, ou sem execução com sucesso em 4 dias). A Edge
--   Function `expire-routes`, que o GitHub Actions segue chamando todo dia
--   útil, consulta essa função e responde 500 quando há linha: o workflow
--   abre a issue `agendador-falhou`. Sem esse vigia, um job parado no banco
--   não seria percebido por ninguém.
--
--   Repetição: o GitHub ainda chama a `expire-routes`, que expira e limpa de
--   novo. Tudo é idempotente (expira só pendente do dia anterior ou depois
--   das 22:00; limpa por idade). O lembrete repetido no mesmo dia também não
--   sai duas vezes (Migration 83: um aviso por rota, tipo e dia).
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- ----------------------------------------------------------------------------
-- executar_agendador(acao): o que cada job faz
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.executar_agendador(p_acao text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_resultado jsonb;
  v_erros jsonb := '{}'::jsonb;
  v_n integer;
  v_j jsonb;
BEGIN
  IF p_acao = 'lembrete' THEN
    SELECT jsonb_build_object('routes_found', l.routes_found,
                              'reminders_sent', l.reminders_sent)
      INTO v_resultado
      FROM public.remind_pending_routes('normal') AS l;
    RETURN coalesce(v_resultado,
                    jsonb_build_object('routes_found', 0, 'reminders_sent', 0));

  ELSIF p_acao = 'aviso_final' THEN
    SELECT jsonb_build_object('routes_found', l.routes_found,
                              'reminders_sent', l.reminders_sent)
      INTO v_resultado
      FROM public.remind_pending_routes('final') AS l;
    RETURN coalesce(v_resultado,
                    jsonb_build_object('routes_found', 0, 'reminders_sent', 0));

  ELSIF p_acao = 'expiracao' THEN
    -- A expiração não é engolida: erro aqui é erro do job.
    SELECT jsonb_build_object('expired_count', e.expired_count,
                              'notifications_sent', e.notifications_sent)
      INTO v_resultado
      FROM public.expire_old_pending_routes(false) AS e;
    v_resultado := coalesce(v_resultado,
                            jsonb_build_object('expired_count', 0,
                                               'notifications_sent', 0));

    -- Limpezas de retenção: cada uma no seu bloco, para que um erro numa
    -- delas não desfaça a expiração nem as outras (mesma regra da Edge
    -- Function, que só registrava no log).
    BEGIN
      v_n := public.limpar_localizacoes_antigas();
      v_resultado := v_resultado || jsonb_build_object('localizacoes_apagadas', v_n);
    EXCEPTION WHEN OTHERS THEN
      v_erros := v_erros || jsonb_build_object('localizacoes', SQLERRM);
      RAISE WARNING 'executar_agendador: limpar_localizacoes_antigas: %', SQLERRM;
    END;

    BEGIN
      v_j := public.limpar_notificacoes_antigas();
      v_resultado := v_resultado || jsonb_build_object('notificacoes', v_j);
    EXCEPTION WHEN OTHERS THEN
      v_erros := v_erros || jsonb_build_object('notificacoes', SQLERRM);
      RAISE WARNING 'executar_agendador: limpar_notificacoes_antigas: %', SQLERRM;
    END;

    BEGIN
      v_n := public.limpar_uso_places_antigo();
      v_resultado := v_resultado || jsonb_build_object('uso_places_apagados', v_n);
    EXCEPTION WHEN OTHERS THEN
      v_erros := v_erros || jsonb_build_object('uso_places', SQLERRM);
      RAISE WARNING 'executar_agendador: limpar_uso_places_antigo: %', SQLERRM;
    END;

    -- Histórico do próprio pg_cron: 30 dias bastam para o vigia (4 dias).
    BEGIN
      DELETE FROM cron.job_run_details
       WHERE end_time < now() - interval '30 days';
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_resultado := v_resultado || jsonb_build_object('historico_cron_apagado', v_n);
    EXCEPTION WHEN OTHERS THEN
      v_erros := v_erros || jsonb_build_object('historico_cron', SQLERRM);
      RAISE WARNING 'executar_agendador: historico do pg_cron: %', SQLERRM;
    END;

    IF v_erros <> '{}'::jsonb THEN
      v_resultado := v_resultado || jsonb_build_object('erros', v_erros);
    END IF;
    RETURN v_resultado;

  ELSE
    RAISE EXCEPTION 'executar_agendador: ação desconhecida (%)', p_acao
      USING HINT = 'Use lembrete, aviso_final ou expiracao.';
  END IF;
END;
$$;

ALTER FUNCTION public.executar_agendador(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.executar_agendador(text) FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.executar_agendador(text) IS
  'Migration 94: corpo dos jobs do pg_cron. lembrete = remind_pending_routes(normal); aviso_final = remind_pending_routes(final); expiracao = expire_old_pending_routes(false) + limpezas de retenção (cada uma protegida) + histórico do pg_cron com mais de 30 dias. EXECUTE só do dono (postgres, que é quem o pg_cron usa).';

-- ----------------------------------------------------------------------------
-- saude_agendador(): o vigia, chamado pela Edge Function expire-routes
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saude_agendador()
RETURNS TABLE(job text, problema text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_nome text;
  v_jobid bigint;
  v_status text;
BEGIN
  FOREACH v_nome IN ARRAY ARRAY['rotamestre-lembrete',
                                'rotamestre-aviso-final',
                                'rotamestre-expiracao']
  LOOP
    v_jobid := NULL;
    v_status := NULL;

    SELECT j.jobid INTO v_jobid
      FROM cron.job j
     WHERE j.jobname = v_nome AND j.active;

    IF v_jobid IS NULL THEN
      job := v_nome;
      problema := 'ausente';
      RETURN NEXT;
      CONTINUE;
    END IF;

    SELECT d.status INTO v_status
      FROM cron.job_run_details d
     WHERE d.jobid = v_jobid
       AND d.status IN ('succeeded', 'failed')
     ORDER BY d.start_time DESC
     LIMIT 1;

    IF v_status = 'failed' THEN
      job := v_nome;
      problema := 'erro_na_ultima_execucao';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- 4 dias cobrem o fim de semana (sexta 16:00 → segunda 16:00 = 3 dias).
    -- Antes de 19/12/2026 os jobs recém-criados ainda não têm 4 dias de
    -- história, e a falta de execução não é sinal de nada.
    IF now() > timestamptz '2026-12-19 00:00:00+00'
       AND NOT EXISTS (
         SELECT 1
           FROM cron.job_run_details d
          WHERE d.jobid = v_jobid
            AND d.status = 'succeeded'
            AND d.start_time > now() - interval '4 days'
       )
    THEN
      job := v_nome;
      problema := 'sem_execucao_recente';
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

ALTER FUNCTION public.saude_agendador() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.saude_agendador() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saude_agendador() TO service_role;

COMMENT ON FUNCTION public.saude_agendador() IS
  'Migration 94: uma linha por job do pg_cron com problema (ausente, erro_na_ultima_execucao, sem_execucao_recente em 4 dias). Vazia = saudável. Chamada pela Edge Function expire-routes com a chave secreta; o 500 dela vira issue agendador-falhou no GitHub.';

-- ----------------------------------------------------------------------------
-- Os três jobs (cron.schedule com o mesmo nome atualiza em vez de duplicar)
-- ----------------------------------------------------------------------------
SELECT cron.schedule('rotamestre-lembrete', '0 19 * * 1-5', 'SELECT public.executar_agendador(''lembrete'')');
SELECT cron.schedule('rotamestre-aviso-final', '0 23 * * 1-5', 'SELECT public.executar_agendador(''aviso_final'')');
SELECT cron.schedule('rotamestre-expiracao', '0 1 * * 2-6', 'SELECT public.executar_agendador(''expiracao'')');

COMMIT;

-- ROLLBACK:
-- BEGIN;
-- SELECT cron.unschedule('rotamestre-lembrete');
-- SELECT cron.unschedule('rotamestre-aviso-final');
-- SELECT cron.unschedule('rotamestre-expiracao');
-- DROP FUNCTION IF EXISTS public.saude_agendador();
-- DROP FUNCTION IF EXISTS public.executar_agendador(text);
-- COMMIT;
-- (A extensão pg_cron pode ficar. Ao desfazer, devolva também os jobs
-- remind-routes e final-warning-routes ao .github/workflows/expire-routes.yml
-- e tire a consulta a saude_agendador da Edge Function expire-routes.)
