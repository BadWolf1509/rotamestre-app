/**
 * Hook para gerenciar seleção de motoristas
 * Carrega lista de motoristas da unidade ativa
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';

import type { MotoristaResumo } from '@/components/gestor/nova-entrega/types';
import { useUnidadeAtiva } from '@/hooks/useUnidadeAtiva';
import { buscarMotoristasAtivosDaLoja } from '@/lib/gestor/motoristasDaLoja';
import { buscarRotasEmOutraLoja } from '@/lib/gestor/rotasEmOutraLoja';
import { logger } from '@/lib/logger';
import { supabase } from '@/lib/supabase';

export interface UseMotoristaSelectionReturn {
  motoristas: MotoristaResumo[];
  motoristaSelecionado: string;
  setMotoristaSelecionado: (id: string) => void;
  isLoading: boolean;
  reload: () => Promise<void>;
  /** Relê a lista e as contagens sem esvaziar a tela (falha mantém a atual). */
  atualizarEmSilencio: () => Promise<void>;
}

/**
 * `dataRota` ('AAAA-MM-DD', coluna `date` — nunca passa por `new Date`) liga a
 * contagem de rotas em aberto do motorista em OUTRA loja nesse dia.
 */
export function useMotoristaSelection(
  onError?: (message: string) => void,
  dataRota?: string,
): UseMotoristaSelectionReturn {
  const { unidadeAtiva } = useUnidadeAtiva();

  const [motoristas, setMotoristas] = useState<MotoristaResumo[]>([]);
  const [motoristaSelecionado, setMotoristaSelecionado] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  // Contador de requisição: só a carga MAIS RECENTE escreve no estado (troca de
  // loja com carga lenta não deixa a resposta da anterior vencer).
  const requisicaoRef = useRef(0);

  const carregar = useCallback(
    async (silencioso: boolean) => {
      const minha = ++requisicaoRef.current;
      const vigente = () => minha === requisicaoRef.current;

      if (!unidadeAtiva) {
        setMotoristas([]);
        setIsLoading(false);
        return;
      }

      try {
        if (!silencioso) {
          setIsLoading(true);
          setMotoristas([]);
        }
        const ativos = await buscarMotoristasAtivosDaLoja(unidadeAtiva);
        if (!vigente()) return;

        const activeDrivers: MotoristaResumo[] = ativos.map(
          ({ ultimo_login, telefone: _telefone, ...u }) => ({
            ...u,
            nuncaEntrou: ultimo_login === null,
          }),
        );
        if (activeDrivers.length === 0) {
          setMotoristas([]);
          return;
        }

        // A lista básica continua utilizável mesmo se o resumo de carga falhar.
        // Em silêncio fica a atual até o resumo novo chegar: a básica zeraria as
        // contagens na tela, inclusive a de outra loja, que não é relida aqui.
        if (!silencioso) setMotoristas(activeDrivers);
        try {
          const driverIds = activeDrivers.map((driver) => driver.id);
          const { data: activeRoutes, error: routesError } = await supabase
            .from('rotas')
            .select('id, motorista_id, status')
            .eq('unidade_id', unidadeAtiva)
            .in('motorista_id', driverIds)
            .in('status', ['pendente', 'em_andamento']);

          if (routesError) throw routesError;
          if (!vigente()) return;

          const routeRows = (activeRoutes || []) as Array<{
            id: string;
            motorista_id: string;
            status: 'pendente' | 'em_andamento';
          }>;
          const routeIds = routeRows.map((route) => route.id);
          let pendingStops: Array<{ rota_id: string }> = [];
          if (routeIds.length > 0) {
            const { data: stopsData, error: stopsError } = await supabase
              .from('paradas')
              .select('rota_id')
              .in('rota_id', routeIds)
              .eq('status', 'pendente')
              .or('is_checkpoint.is.null,is_checkpoint.eq.true');
            if (stopsError) throw stopsError;
            pendingStops = (stopsData || []) as Array<{ rota_id: string }>;
          }
          if (!vigente()) return;

          // Por `prev`: a contagem de outra loja pode ter chegado antes deste
          // resumo, e os ids não mudam aqui (a consulta dela não roda de novo).
          setMotoristas((prev) => {
            const emOutraLoja = new Map(
              prev.map((m) => [m.id, m.rotasEmOutraLoja] as const),
            );
            return activeDrivers.map((driver) => {
              const driverRoutes = routeRows.filter(
                (route) => route.motorista_id === driver.id,
              );
              const driverRouteIds = new Set(
                driverRoutes.map((route) => route.id),
              );
              return {
                ...driver,
                rotasEmOutraLoja: emOutraLoja.get(driver.id),
                rotaEmAndamento: driverRoutes.some(
                  (route) => route.status === 'em_andamento',
                ),
                rotasPendentes: driverRoutes.filter(
                  (route) => route.status === 'pendente',
                ).length,
                paradasPendentes: pendingStops.filter((stop) =>
                  driverRouteIds.has(stop.rota_id),
                ).length,
              };
            });
          });
        } catch (workloadError) {
          if (!vigente()) return;
          logger.warn(
            '[useMotoristaSelection] Resumo de carga indisponível',
            workloadError,
          );
        }
      } catch (error) {
        if (!vigente()) return;
        if (silencioso) {
          logger.warn(
            '[useMotoristaSelection] Lista de motoristas não atualizada',
            error,
          );
          return;
        }
        logger.error(
          '[useMotoristaSelection] Erro ao carregar motoristas',
          error,
        );
        onError?.('Não foi possível carregar os motoristas');
      } finally {
        // Só a carga mais recente encerra o carregamento.
        if (vigente()) setIsLoading(false);
      }
    },
    [onError, unidadeAtiva],
  );

  const loadMotoristas = useCallback(() => carregar(false), [carregar]);
  const atualizarEmSilencio = useCallback(() => carregar(true), [carregar]);

  useEffect(() => {
    setMotoristaSelecionado('');
    // Disparo proposital, sem espera: o carregador trata o próprio erro (try/catch com log).
    void loadMotoristas();
  }, [loadMotoristas]);

  // String de ids ordenados (não o array): o resumo de carga regrava a lista
  // com os mesmos motoristas, e isso não deve consultar de novo.
  const idsDosMotoristas = useMemo(
    () =>
      motoristas
        .map((m) => m.id)
        .sort()
        .join(','),
    [motoristas],
  );
  // Contador próprio: trocar a data (ou a loja) não recarrega a lista, e a
  // resposta da data anterior que chega depois não pode vencer.
  const requisicaoOutraLojaRef = useRef(0);

  useEffect(() => {
    const minha = ++requisicaoOutraLojaRef.current;
    const vigente = () => minha === requisicaoOutraLojaRef.current;
    if (!unidadeAtiva || !dataRota || !idsDosMotoristas) return;

    // A contagem da data anterior não vale para a nova enquanto ela não chega.
    setMotoristas((prev) =>
      prev.some((m) => m.rotasEmOutraLoja !== undefined)
        ? prev.map((m) => ({ ...m, rotasEmOutraLoja: undefined }))
        : prev,
    );

    const aplicar = (contar: (id: string) => number) =>
      setMotoristas((prev) =>
        prev.map((m) => ({ ...m, rotasEmOutraLoja: contar(m.id) })),
      );

    buscarRotasEmOutraLoja(unidadeAtiva, idsDosMotoristas.split(','), dataRota)
      .then((mapa) => {
        if (vigente()) aplicar((id) => mapa.get(id) ?? 0);
      })
      .catch((erro: unknown) => {
        if (!vigente()) return;
        // O aviso é apoio, não bloqueio: sem toast de erro, contagem zerada.
        logger.warn(
          '[useMotoristaSelection] Rotas em outra loja indisponíveis',
          erro,
        );
        aplicar(() => 0);
      });
  }, [unidadeAtiva, dataRota, idsDosMotoristas]);

  return {
    motoristas,
    motoristaSelecionado,
    setMotoristaSelecionado,
    isLoading,
    reload: loadMotoristas,
    atualizarEmSilencio,
  };
}
