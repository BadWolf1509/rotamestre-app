-- ============================================================================
-- Sonda transacional da Migration 94 (agendador no pg_cron)
-- ============================================================================
-- Banco único = produção, sem pgTAP. Rodar com a Migration 94 já valendo na
-- mesma sessão: depois de aplicá-la, ou, para conferir antes, na MESMA
-- execução que o corpo da migration (sem o BEGIN/COMMIT dela), para que o
-- RAISE do fim desfaça tudo — inclusive lembretes, expirações, limpezas e as
-- requisições de push enfileiradas no pg_net (a fila é transacional).
-- Sem a migration, os 7 casos saem FALHOU.
--
-- Casos:
--   1. a extensão pg_cron está instalada;
--   2. os três jobs existem, ativos, com horário e comando esperados, e o
--      relógio do pg_cron é UTC/GMT;
--   3. 'lembrete' e 'aviso_final' devolvem routes_found e reminders_sent;
--   4. 'expiracao' devolve a expiração e as quatro limpezas;
--   5. ação desconhecida é recusada;
--   6. só o dono executa executar_agendador; saude_agendador só para a chave
--      secreta (service_role);
--   7. saude_agendador: vazia com tudo em ordem; aponta 'ausente' quando um
--      job sai da agenda e 'erro_na_ultima_execucao' quando a última
--      execução registrada terminou em erro.
-- ============================================================================
DO $$
DECLARE
  r text := '';
  v jsonb;
  v2 jsonb;
  n integer;
  v_tz text;
  v_job bigint;
  v_lista text;
BEGIN
  -- 1. extensão
  BEGIN
    SELECT count(*) INTO n FROM pg_extension WHERE extname = 'pg_cron';
    r := r || CASE WHEN n = 1 THEN ' | 1 OK: pg_cron instalado'
                   ELSE ' | 1 FALHOU: pg_cron ausente' END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 1 FALHOU: ' || SQLERRM;
  END;

  -- 2. jobs e relógio
  BEGIN
    EXECUTE $q$
      SELECT count(*) FROM cron.job
       WHERE active
         AND ((jobname = 'rotamestre-lembrete' AND schedule = '0 19 * * 1-5'
               AND command = 'SELECT public.executar_agendador(''lembrete'')')
           OR (jobname = 'rotamestre-aviso-final' AND schedule = '0 23 * * 1-5'
               AND command = 'SELECT public.executar_agendador(''aviso_final'')')
           OR (jobname = 'rotamestre-expiracao' AND schedule = '0 1 * * 2-6'
               AND command = 'SELECT public.executar_agendador(''expiracao'')'))
    $q$ INTO n;
    v_tz := coalesce(current_setting('cron.timezone', true), 'GMT');
    r := r || CASE WHEN n = 3 AND upper(v_tz) IN ('GMT', 'UTC')
                   THEN ' | 2 OK: 3 jobs, relógio ' || v_tz
                   ELSE ' | 2 FALHOU: jobs=' || n || ' relógio=' || v_tz END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 2 FALHOU: ' || SQLERRM;
  END;

  -- 3. lembrete e aviso final
  BEGIN
    EXECUTE $q$SELECT public.executar_agendador('lembrete')$q$ INTO v;
    EXECUTE $q$SELECT public.executar_agendador('aviso_final')$q$ INTO v2;
    r := r || CASE WHEN v ? 'routes_found' AND v ? 'reminders_sent'
                    AND v2 ? 'routes_found' AND v2 ? 'reminders_sent'
                   THEN ' | 3 OK: lembrete ' || v::text || ' final ' || v2::text
                   ELSE ' | 3 FALHOU: ' || coalesce(v::text, 'null') || ' ' || coalesce(v2::text, 'null') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 3 FALHOU: ' || SQLERRM;
  END;

  -- 4. expiração e limpezas
  BEGIN
    EXECUTE $q$SELECT public.executar_agendador('expiracao')$q$ INTO v;
    r := r || CASE WHEN v ?& ARRAY['expired_count', 'notifications_sent',
                                   'localizacoes_apagadas', 'notificacoes',
                                   'uso_places_apagados', 'historico_cron_apagado']
                    AND NOT (v ? 'erros')
                   THEN ' | 4 OK: expiracao com as 4 limpezas'
                   ELSE ' | 4 FALHOU: ' || coalesce(v::text, 'null') END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 4 FALHOU: ' || SQLERRM;
  END;

  -- 5. ação desconhecida
  BEGIN
    BEGIN
      EXECUTE $q$SELECT public.executar_agendador('qualquer')$q$ INTO v;
      r := r || ' | 5 FALHOU: ação desconhecida aceita';
    EXCEPTION WHEN raise_exception THEN
      r := r || CASE WHEN SQLERRM LIKE 'executar_agendador: ação%'
                     THEN ' | 5 OK: ação desconhecida recusada'
                     ELSE ' | 5 FALHOU: ' || SQLERRM END;
    END;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 5 FALHOU: ' || SQLERRM;
  END;

  -- 6. permissões
  BEGIN
    IF NOT has_function_privilege('anon', 'public.executar_agendador(text)', 'execute')
       AND NOT has_function_privilege('authenticated', 'public.executar_agendador(text)', 'execute')
       AND NOT has_function_privilege('service_role', 'public.executar_agendador(text)', 'execute')
       AND NOT has_function_privilege('anon', 'public.saude_agendador()', 'execute')
       AND NOT has_function_privilege('authenticated', 'public.saude_agendador()', 'execute')
       AND has_function_privilege('service_role', 'public.saude_agendador()', 'execute')
    THEN
      r := r || ' | 6 OK: permissões';
    ELSE
      r := r || ' | 6 FALHOU: permissões';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 6 FALHOU: ' || SQLERRM;
  END;

  -- 7. saúde
  BEGIN
    EXECUTE $q$SELECT count(*) FROM public.saude_agendador()$q$ INTO n;
    IF n <> 0 THEN
      r := r || ' | 7 FALHOU: saudável deu ' || n || ' linhas';
    ELSE
      -- Última execução do lembrete com erro (linha fictícia, desfeita no fim).
      EXECUTE $q$SELECT jobid FROM cron.job WHERE jobname = 'rotamestre-lembrete'$q$ INTO v_job;
      EXECUTE $q$
        INSERT INTO cron.job_run_details
          (jobid, runid, job_pid, database, username, command, status,
           return_message, start_time, end_time)
        VALUES ($1, -94, 0, current_database(), current_user, 'sonda', 'failed',
                'sonda M94', now(), now())
      $q$ USING v_job;
      -- Aviso final fora da agenda.
      EXECUTE $q$SELECT cron.unschedule('rotamestre-aviso-final')$q$;
      EXECUTE $q$
        SELECT string_agg(job || '=' || problema, ',' ORDER BY job)
          FROM public.saude_agendador()
      $q$ INTO v_lista;
      r := r || CASE WHEN v_lista = 'rotamestre-aviso-final=ausente,rotamestre-lembrete=erro_na_ultima_execucao'
                     THEN ' | 7 OK: saude ' || v_lista
                     ELSE ' | 7 FALHOU: saude ' || coalesce(v_lista, 'vazia') END;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    r := r || ' | 7 FALHOU: ' || SQLERRM;
  END;

  RAISE EXCEPTION 'SONDA M94 (desfeita)%', r;
END $$;
