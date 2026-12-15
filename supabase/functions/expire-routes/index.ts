/* eslint-disable no-undef */
// Edge Function: Expirar Rotas Pendentes
// Chamada pelo workflow .github/workflows/expire-routes.yml às 22:00 BRT (o
// cron do Actions chega com horas de atraso). Desde a Migration 94 o horário
// certo é do pg_cron (job rotamestre-expiracao); esta chamada é reserva e
// vigia: no fim, confere `saude_agendador()` e responde 500 se um job do
// banco parou.
//
// A decisão de QUAIS rotas expirar é da função SQL `expire_old_pending_routes`,
// não daqui: ela só expira rotas do dia corrente após as 22:00 America/Sao_Paulo
// (migration 20260827190000). Uma execução atrasada do agendador é, portanto,
// inofensiva — ela limpa dias anteriores e deixa o dia corrente em paz.
//
// ATENÇÃO AO ORDENAR O DEPLOY: esta função é fail-closed no CRON_SECRET.
// Configure o segredo ANTES de fazer deploy, senão o endpoint passa a responder
// 500 e a expiração para:
//   1) supabase secrets set CRON_SECRET=<segredo> --project-ref xezslsyxjivunmhhyxtd
//   2) cadastre o MESMO valor como secret CRON_SECRET no repositório GitHub
//   3) supabase functions deploy expire-routes
//
// Deploy: supabase functions deploy expire-routes
// Test:   curl -X POST https://<project>.supabase.co/functions/v1/expire-routes \
//           -H "Authorization: Bearer <anon_key>" -H "x-cron-secret: <segredo>"

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { problemasDoAgendador } from './saudeAgendador.ts';
import { chaveSecreta } from '../_shared/chaves.ts';
import { requireCronSecret } from '../_shared/cronAuth.ts';

interface ExpireResult {
  expired_count: number;
  notifications_sent: number;
}

/** Resposta de `limpar_notificacoes_antigas` (Migration 83). */
interface RetencaoNotificacoes {
  notificacoes_apagadas: number;
  push_logs_apagados: number;
  completa: boolean;
}

Deno.serve(async (req) => {
  // Verificar método
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed. Use POST.' }),
      { status: 405, headers: { 'Content-Type': 'application/json' } },
    );
  }

  // A anon key sozinha não autoriza: ela é pública (vai no bundle web).
  const unauthorized = requireCronSecret(req);
  if (unauthorized) return unauthorized;

  try {
    // Criar cliente Supabase com service_role para bypass RLS
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = chaveSecreta();

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEYS');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Chamar função SQL que expira rotas e notifica gestores
    const { data, error } = await supabase.rpc('expire_old_pending_routes');

    if (error) {
      console.error('Error calling expire_old_pending_routes:', error);
      return new Response(
        // Detalhe só no log acima: o workflow público imprime este corpo.
        JSON.stringify({
          success: false,
          error: 'Falha ao chamar expire_old_pending_routes',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const result = data as ExpireResult[] | null;
    const stats = result?.[0] || { expired_count: 0, notifications_sent: 0 };

    console.log(
      `Expired ${stats.expired_count} routes, sent ${stats.notifications_sent} notifications`,
    );

    // Retenção de motorista_locations (90 dias, Migration 37). Desde a
    // Migration 94 o pg_cron faz a mesma limpeza às 22:00; aqui ela se repete
    // (idempotente) como reserva. Falha na limpeza só vai para o log, não
    // derruba a expiração que já aconteceu.
    let localizacoesApagadas: number | null = null;
    const limpeza = await supabase.rpc('limpar_localizacoes_antigas');
    if (limpeza.error) {
      console.error(
        'Error calling limpar_localizacoes_antigas:',
        limpeza.error,
      );
    } else {
      localizacoesApagadas = limpeza.data as number;
      console.log(`Deleted ${localizacoesApagadas} old driver locations`);
    }

    // Retenção de notificações lidas (90 dias) e logs de push (30 dias),
    // Migration 83. Mesma regra da limpeza acima: falha só vai para o log
    // (inclusive a RPC ainda não existir, antes de a migration ser aplicada).
    let retencaoNotificacoes: RetencaoNotificacoes | null = null;
    const limpezaNotificacoes = await supabase.rpc(
      'limpar_notificacoes_antigas',
    );
    if (limpezaNotificacoes.error) {
      console.error(
        'Error calling limpar_notificacoes_antigas:',
        limpezaNotificacoes.error,
      );
    } else {
      retencaoNotificacoes = limpezaNotificacoes.data as RetencaoNotificacoes;
      console.log(
        `Deleted ${retencaoNotificacoes?.notificacoes_apagadas ?? 0} old read notifications and ${retencaoNotificacoes?.push_logs_apagados ?? 0} old push logs`,
      );
    }

    // Retenção do uso do Google Places (8 dias, Migration 85): a cota só
    // apagava as linhas de quem volta a buscar. Mesma regra: falha só vai
    // para o log (inclusive a RPC ainda não existir).
    let usoPlacesApagados: number | null = null;
    const limpezaPlaces = await supabase.rpc('limpar_uso_places_antigo');
    if (limpezaPlaces.error) {
      console.error(
        'Error calling limpar_uso_places_antigo:',
        limpezaPlaces.error,
      );
    } else {
      usoPlacesApagados = limpezaPlaces.data as number;
      console.log(`Deleted ${usoPlacesApagados} old Places usage rows`);
    }

    // Vigia do agendador do banco (Migration 94). O lembrete, o aviso final e
    // a expiração rodam no pg_cron; este endpoint, que o GitHub Actions ainda
    // chama todo dia útil, é quem percebe um job parado. Problema (ou não
    // conseguir conferir) responde 500, e o workflow abre a issue
    // `agendador-falhou`. O texto leva só nome de job e código do problema:
    // o log do Actions é público.
    const saude = await supabase.rpc('saude_agendador');
    const problemas = saude.error
      ? ['saude_agendador: consulta recusada']
      : problemasDoAgendador(saude.data);
    if (saude.error) {
      console.error('Error calling saude_agendador:', saude.error);
    }
    if (problemas.length > 0) {
      console.error(`Agendador do banco com problema: ${problemas.join('; ')}`);
      return new Response(
        JSON.stringify({
          success: false,
          error: `Agendador do banco com problema: ${problemas.join('; ')}`,
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        expired_count: stats.expired_count,
        notifications_sent: stats.notifications_sent,
        localizacoes_apagadas: localizacoesApagadas,
        notificacoes_apagadas:
          retencaoNotificacoes?.notificacoes_apagadas ?? null,
        push_logs_apagados: retencaoNotificacoes?.push_logs_apagados ?? null,
        uso_places_apagados: usoPlacesApagados,
        executed_at: new Date().toISOString(),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('Unexpected error:', err);
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Erro interno',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
});
