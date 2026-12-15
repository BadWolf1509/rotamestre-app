/**
 * RouteStatusProvider - Orchestrates route status hooks
 *
 * Orquestrador: junta a carga da rota, a fila de ações offline, o realtime e o
 * rastreamento. A regra de negócio mora nos hooks de `src/hooks/route-status`
 * e nas funções puras de `./calculations`; o valor do contexto é memoizado e
 * as ações vêm com identidade estável.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useFilaAcoesParada } from '@/hooks/motorista/useFilaAcoesParada';
import {
  useCompletarPartidaPendente,
  useGarantirRastreamentoDaRota,
  useLoadActiveRoute,
  useRouteActions,
  useRouteRealtimeSubscription,
} from '@/hooks/route-status';
import { useAuth } from '@/hooks/useAuth';
import { useUser } from '@/hooks/useUser';
import { logger } from '@/lib/logger';
import {
  acoesQueSubiram,
  sobreporAcoesPendentes,
} from '@/lib/motorista/filaAcoesParada';
import { solicitarEnvioFila } from '@/lib/offline';

import {
  getRouteStatus,
  getProgress,
  getCurrentStop,
  getNextStop,
} from './calculations';

import type { RouteStatusContextData } from './types';

// `null` = fora do provider. Um default `{}` fazia `useRouteStatus()` devolver
// campos undefined em silêncio, em vez de acusar a montagem errada.
const RouteStatusContext = createContext<RouteStatusContextData | null>(null);

export function RouteStatusProvider({ children }: { children: ReactNode }) {
  const { userData, loading: userLoading } = useUser();
  const { session } = useAuth();
  const motoristaId = userData?.id;

  // Data loading: o hook é dono do estado (erro preserva, recarga silenciosa)
  const {
    route,
    paradas: paradasDoBanco,
    pendingRoutesCount,
    outrasRotas,
    preferirRota,
    loading,
    error,
    atualizadoEm,
    confirmadoPeloBanco,
    loadActiveRoute,
    aplicarAcoesEnviadas,
  } = useLoadActiveRoute({ userLoading, motoristaId });

  // Concluir/pular feitos sem rede ficam na fila do aparelho
  // (`src/lib/motorista/filaAcoesParada.ts`). A tela já os mostra resolvidos
  // (o motorista segue para a próxima) e sabe quais ainda não subiram.
  const filaDeAcoes = useFilaAcoesParada(motoristaId);
  const { paradas, pendentes: paradasComEnvioPendente } = useMemo(
    () => sobreporAcoesPendentes(paradasDoBanco, filaDeAcoes.acoes, route?.id),
    [paradasDoBanco, filaDeAcoes.acoes, route?.id],
  );

  // Envio do que ficou no aparelho (fotos antes das ações, sempre pelo mesmo
  // caminho, `solicitarEnvioFila`): ao abrir o app/entrar na conta e ao voltar
  // ao primeiro plano. A volta da rede fica com `setupOfflineSync`.
  const enviarFila = useCallback(() => {
    solicitarEnvioFila().catch((e) =>
      logger.warn('[RouteStatus] Falha ao enviar a fila de paradas', e),
    );
  }, []);
  useEffect(() => {
    if (!motoristaId) return;
    enviarFila();
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') enviarFila();
    });
    return () => assinatura.remove();
  }, [motoristaId, enviarFila]);

  // Puxar para atualizar também tenta enviar (sem esperar: foto pode demorar;
  // quando a fila encolher, o efeito abaixo recarrega).
  //
  // `refreshRoute` é sempre um pedido do motorista (puxar, "Tentar
  // novamente", depois de concluir/relatar): a queda observada não o
  // responde com SEM_REDE na hora. A marca fica AQUI, e não nas telas,
  // porque `onAction={refreshRoute}` repassaria o evento do toque como
  // opção; as cargas automáticas (inicial, realtime, fila) seguem sem ela.
  const atualizarRota = useCallback(async () => {
    enviarFila();
    await loadActiveRoute({ pedidoDoUsuario: true });
  }, [enviarFila, loadActiveRoute]);

  // A fila encolheu (enviada ou descartada): o banco mudou, recarrega.
  // A sobreposição some junto com a fila; o que SUBIU entra antes no estado
  // base (memória + retrato), senão uma recarga que falhe devolveria a
  // parada a "pendente" (revisão final da 1.14.5, Minor 3). Descartada não
  // entra: o banco tem outra decisão, e a recarga a traz.
  const filaAnterior = useRef({ motoristaId, acoes: filaDeAcoes.acoes });
  useEffect(() => {
    const anterior = filaAnterior.current;
    filaAnterior.current = { motoristaId, acoes: filaDeAcoes.acoes };
    if (filaDeAcoes.acoes.length >= anterior.acoes.length) return;
    // Troca de conta também esvazia a lista: nada subiu.
    if (anterior.motoristaId === motoristaId) {
      aplicarAcoesEnviadas(
        acoesQueSubiram(
          anterior.acoes,
          filaDeAcoes.acoes,
          filaDeAcoes.descartes,
        ),
        route?.id,
      );
    }
    void loadActiveRoute();
    // Rodar por outra dependência é inofensivo: sem encolher, sai no início.
  }, [
    filaDeAcoes.acoes,
    filaDeAcoes.descartes,
    motoristaId,
    route?.id,
    loadActiveRoute,
    aplicarAcoesEnviadas,
  ]);

  // Route actions (start, complete stop, skip, complete route)
  const { startRoute, completeStop, skipStop, completeRoute } = useRouteActions(
    {
      route,
      paradas,
      userData: userData ? { id: userData.id, nome: userData.nome } : null,
      loadActiveRoute,
    },
  );

  // Só a resposta do banco decide: o retrato do aparelho (que entra na hora na
  // abertura) pode mostrar `pendente` uma rota que o banco já iniciou.
  const cargaConfirmada = !loading && !error && confirmadoPeloBanco;

  // Religa o rastreamento em segundo plano que uma reinstalação apagou, e o
  // desliga quando o banco diz que a rota não está mais em andamento
  const rastreamentoSegundoPlano = useGarantirRastreamentoDaRota({
    route,
    motorista: userData ? { id: userData.id, nome: userData.nome } : null,
    cargaConfirmada,
  });

  // Partida pendente numa rota já em andamento (início interrompido pela
  // rede depois do 1º passo): conclui, uma vez por rota
  useCompletarPartidaPendente({
    route,
    paradas: paradasDoBanco,
    cargaConfirmada,
    loadActiveRoute,
  });

  // Realtime subscription
  useRouteRealtimeSubscription({
    motoristaId,
    rotaId: route?.id,
    accessToken: session?.access_token,
    loadActiveRoute,
  });

  // Initial load
  useEffect(() => {
    void loadActiveRoute();
  }, [loadActiveRoute]);

  const contextValue = useMemo<RouteStatusContextData>(
    () => ({
      routeStatus: getRouteStatus(route, paradas),
      route,
      paradas,
      currentStop: getCurrentStop(paradas),
      nextStop: getNextStop(paradas),
      progress: getProgress(paradas),
      pendingRoutesCount,
      outrasRotas,
      preferirRota,
      loading,
      error,
      atualizadoEm,
      refreshRoute: atualizarRota,
      startRoute,
      completeStop,
      skipStop,
      completeRoute,
      rastreamentoSegundoPlano,
      paradasComEnvioPendente,
      avisosDeEnvio: filaDeAcoes.descartes,
      dispensarAvisosDeEnvio: filaDeAcoes.dispensarDescartes,
      acoesDeOutraConta: filaDeAcoes.acoesDeOutraConta,
      dispensarAvisoOutraConta: filaDeAcoes.dispensarAvisoOutraConta,
    }),
    [
      route,
      paradas,
      pendingRoutesCount,
      outrasRotas,
      preferirRota,
      loading,
      error,
      atualizadoEm,
      atualizarRota,
      startRoute,
      completeStop,
      skipStop,
      completeRoute,
      rastreamentoSegundoPlano,
      paradasComEnvioPendente,
      filaDeAcoes.descartes,
      filaDeAcoes.dispensarDescartes,
      filaDeAcoes.acoesDeOutraConta,
      filaDeAcoes.dispensarAvisoOutraConta,
    ],
  );

  return (
    <RouteStatusContext.Provider value={contextValue}>
      {children}
    </RouteStatusContext.Provider>
  );
}

export function useRouteStatus(): RouteStatusContextData {
  const context = useContext(RouteStatusContext);

  if (!context) {
    throw new Error('useRouteStatus must be used within RouteStatusProvider');
  }

  return context;
}

/**
 * Leitura opcional, para quem monta nos dois layouts (o menu lateral aparece
 * no do gestor, que não tem o provider): devolve `null` em vez de lançar.
 */
export function useRouteStatusSeHouver(): RouteStatusContextData | null {
  return useContext(RouteStatusContext);
}
