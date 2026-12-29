import { useCallback, useState, useMemo } from 'react';
import { View, ActivityIndicator, TouchableOpacity } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MapaAdapter } from '@/components/MapaAdapter';
import { ModaisDaParada } from '@/components/motorista/ModaisDaParada';
import { ParadaBottomSheet } from '@/components/motorista/ParadaBottomSheet';
import type { MotivoSkip } from '@/constants/skipReasons';
import { getEstadoDaCarga } from '@/context/route-status/calculations';
import { useRouteStatus, type ParadaData } from '@/context/RouteStatusContext';
import { Text } from '@/design-system';
import { useAcoesDaParada } from '@/hooks/motorista/useAcoesDaParada';
import { useAlert } from '@/hooks/useAlert';
import { useTelaDeitada } from '@/hooks/useTelaDeitada';
import { agruparPorLocal } from '@/lib/motorista/visitaNoLocal';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

function MapaMotoristaContent() {
  const { theme } = useUnistyles();
  const { deitada } = useTelaDeitada();
  const { showWarning, showSuccess, showError, AlertDialog } = useAlert();

  // Usar contexto como fonte única de dados (com realtime automático)
  const {
    route,
    paradas,
    loading,
    error,
    atualizadoEm,
    routeStatus,
    refreshRoute,
    skipStop,
  } = useRouteStatus();

  // Estados locais de UI apenas
  const [selectedParadaId, setSelectedParadaId] = useState<string | null>(null);
  const [bottomSheetVisible, setBottomSheetVisible] = useState(false);
  const [paradaParaConcluir, setParadaParaConcluir] =
    useState<ParadaData | null>(null);
  const [paradaParaPular, setParadaParaPular] = useState<ParadaData | null>(
    null,
  );
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pendente' | 'em_andamento' | 'concluida'
  >('all');

  // 1º toque no pino: só seleciona (balão). Abrir o sheet junto punha o
  // fundo escuro do modal por cima do mapa e do próprio balão.
  const handleMarkerPress = useCallback((paradaId: string) => {
    setSelectedParadaId(paradaId);
  }, []);

  // Toque no pino já selecionado (ou no balão dele): abre as ações.
  const handleSelectedMarkerPress = useCallback((paradaId: string) => {
    setSelectedParadaId(paradaId);
    setBottomSheetVisible(true);
  }, []);

  // Handler para tap no mapa (fora dos marcadores) - fecha bottom sheet
  const handleMapPress = useCallback(() => {
    setBottomSheetVisible(false);
    setSelectedParadaId(null);
  }, []);

  // Parada selecionada (objeto completo)
  const selectedParada = useMemo(() => {
    if (!selectedParadaId) return null;
    return paradas.find((p) => p.id === selectedParadaId) || null;
  }, [selectedParadaId, paradas]);

  // Serviços sob o mesmo pino (entrega + retirada no local): o sheet lista
  // todos, não só a principal. Mesmo agrupamento dos pinos, sem checkpoint.
  const servicosNoLocal = useMemo(() => {
    if (!selectedParadaId) return undefined;
    const reais = paradas.filter((p) => p.is_checkpoint !== false);
    return agruparPorLocal(reais).find((g) =>
      g.some((p) => p.id === selectedParadaId),
    );
  }, [selectedParadaId, paradas]);

  // Conclusão em sequência (entrega + retirada no mesmo local) e pulo da
  // visita: a mesma regra da Início e de Paradas.
  const { sequencia, pularVisita, aoConcluirComSucesso } = useAcoesDaParada({
    paradas,
    skipStop,
    refreshRoute,
    showSuccess,
    showError,
    abrirConclusao: setParadaParaConcluir,
    paradaEmConclusao: paradaParaConcluir,
  });

  const storedRouteInfo = useMemo(
    () =>
      route?.distancia_total != null && route?.tempo_total != null
        ? {
            distanceMeters: route.distancia_total * 1000,
            durationSeconds: route.tempo_total * 60,
          }
        : null,
    [route?.distancia_total, route?.tempo_total],
  );

  // Fechar bottom sheet (a seleção e o balão continuam)
  const handleCloseBottomSheet = useCallback(() => {
    setBottomSheetVisible(false);
  }, []);

  // Concluir pela aba Mapa abre o MESMO fluxo com foto das outras telas.
  // Até 02/10/2026 isto chamava `completeStop(parada.id)` direto — concluía
  // sem comprovante e sem nem oferecer a câmera, a única porta do app assim.
  // Nota: Aceita tipo genérico para compatibilidade com ParadaBottomSheet
  const handleMarkComplete = useCallback(
    (parada: { id: string }) => {
      // Validar se a rota foi iniciada
      if (route?.status !== 'em_andamento') {
        showWarning(
          'Rota não iniciada',
          'Você precisa iniciar a rota antes de concluir paradas.',
        );
        return;
      }

      // A parada vem do contexto (objeto completo), não do bottom sheet: o
      // fluxo de conclusão precisa do `ParadaData` inteiro.
      const completa = paradas.find((p) => p.id === parada.id);
      if (completa) sequencia.iniciar(completa);
    },
    [route?.status, paradas, showWarning, sequencia],
  );

  // Pular pela aba Mapa: o mesmo motivo estruturado e a mesma ação
  // (`skipStop`, com a fila offline) da Início e da aba Paradas. Antes o
  // sheet só tinha "Concluir", e pular exigia trocar de aba.
  const handleSkip = useCallback(
    (parada: { id: string }) => {
      if (route?.status !== 'em_andamento') {
        showWarning(
          'Rota não iniciada',
          'Você precisa iniciar a rota antes de pular paradas.',
        );
        return;
      }
      const completa = paradas.find((p) => p.id === parada.id);
      if (completa) setParadaParaPular(completa);
    },
    [route?.status, paradas, showWarning],
  );

  const handleConfirmSkip = async (
    motivo: MotivoSkip,
    observacoes?: string,
    incluirOutros?: boolean,
  ) => {
    const parada = paradaParaPular;
    if (!parada) return;
    setParadaParaPular(null);
    await pularVisita(parada, motivo, observacoes, incluirOutros);
  };

  // Spinner só na primeira carga. `completeStop` recarrega a rota e liga o
  // `loading` no meio da conclusão: trocar a tela aqui desmontava o
  // StopCompletionFlow, perdia o alerta de sucesso (e o onSuccess da sequência)
  // e o remontava do zero com a parada já concluída. Achado no moto g15.
  if (loading && paradas.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.loadingText}>Carregando mapa...</Text>
      </View>
    );
  }

  // Falha antes da primeira carga: não é "não há rota" (ver getEstadoDaCarga).
  if (
    getEstadoDaCarga({
      route,
      loading,
      error: error ?? null,
      atualizadoEm: atualizadoEm ?? null,
    }) === 'sem-conexao'
  ) {
    return (
      <View
        testID="motorista-mapa-sem-conexao"
        style={{ flex: 1, backgroundColor: theme.colors.gray50 }}
      >
        <EmptyState
          emoji="📡"
          title="Sem conexão"
          description="Não foi possível carregar a sua rota. Confira o sinal e tente de novo."
          actionLabel="Tentar novamente"
          onActionPress={refreshRoute}
          fullScreen
        />
      </View>
    );
  }

  if (routeStatus === 'no-route' || paradas.length === 0) {
    return (
      <View
        testID="motorista-mapa-empty"
        style={{ flex: 1, backgroundColor: theme.colors.gray50 }}
      >
        <EmptyState
          emoji="🗺️"
          title="Nenhuma rota para visualizar"
          description="Quando houver uma rota ativa, você poderá visualizar todas as paradas no mapa"
          fullScreen
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header Info. Deitado, a altura é do mapa: sem ele sobravam ~100 dp. */}
      {!deitada && (
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{route?.unidade_nome}</Text>
          <Text style={styles.headerSubtitle}>
            {
              paradas.filter(
                (p) => p.status === 'concluida' && p.is_checkpoint !== false,
              ).length
            }{' '}
            de {paradas.filter((p) => p.is_checkpoint !== false).length} paradas
            concluídas
          </Text>
        </View>
      )}

      {/* Filtros de status */}
      <View style={styles.filterContainer}>
        <TouchableOpacity
          style={[
            styles.filterChip,
            statusFilter === 'all' && styles.filterChipActive,
          ]}
          onPress={() => setStatusFilter('all')}
        >
          <Text
            style={[
              styles.filterChipText,
              statusFilter === 'all' && styles.filterChipTextActive,
            ]}
          >
            Todas
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.filterChip,
            statusFilter === 'pendente' && styles.filterChipActivePendente,
          ]}
          onPress={() => setStatusFilter('pendente')}
        >
          <View
            style={[
              styles.filterDot,
              { backgroundColor: theme.colors.warning },
            ]}
          />
          <Text
            style={[
              styles.filterChipText,
              statusFilter === 'pendente' && {
                color: theme.colors.warningText,
              },
            ]}
          >
            Pendentes
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.filterChip,
            statusFilter === 'em_andamento' && styles.filterChipActiveAndamento,
          ]}
          onPress={() => setStatusFilter('em_andamento')}
        >
          <View
            style={[
              styles.filterDot,
              { backgroundColor: theme.colors.primary },
            ]}
          />
          <Text
            style={[
              styles.filterChipText,
              statusFilter === 'em_andamento' && {
                color: theme.colors.primaryDark,
              },
            ]}
          >
            Andamento
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.filterChip,
            statusFilter === 'concluida' && styles.filterChipActiveConcluida,
          ]}
          onPress={() => setStatusFilter('concluida')}
        >
          <View
            style={[
              styles.filterDot,
              { backgroundColor: theme.colors.success },
            ]}
          />
          <Text
            style={[
              styles.filterChipText,
              statusFilter === 'concluida' && {
                color: theme.colors.successDark,
              },
            ]}
          >
            Concluídas
          </Text>
        </TouchableOpacity>
      </View>

      {/* Mapa usando MapaAdapter (funciona em web e mobile) */}
      <View style={styles.mapContainer} testID="motorista-mapa-view">
        <MapaAdapter
          paradas={paradas}
          selectedParadaId={selectedParadaId}
          onMarkerPress={handleMarkerPress}
          onSelectedMarkerPress={handleSelectedMarkerPress}
          onMapPress={handleMapPress}
          statusFilter={statusFilter}
          unidadeNome={route?.unidade_nome}
          polyline={route?.polyline}
          storedRouteInfo={storedRouteInfo}
        />
      </View>

      {/* Bottom Sheet de detalhes da parada */}
      <ParadaBottomSheet
        parada={selectedParada}
        servicosNoLocal={servicosNoLocal}
        visible={bottomSheetVisible}
        onClose={handleCloseBottomSheet}
        onMarkComplete={handleMarkComplete}
        onSkip={handleSkip}
      />

      <ModaisDaParada
        paradas={paradas}
        contexto={sequencia.contexto}
        conclusao={{
          parada: paradaParaConcluir,
          visible: paradaParaConcluir !== null,
          onClose: () => setParadaParaConcluir(null),
          onSuccess: aoConcluirComSucesso,
        }}
        pulo={{
          parada: paradaParaPular,
          onConfirm: handleConfirmSkip,
          onCancel: () => setParadaParaPular(null),
        }}
      />
      {AlertDialog}
    </View>
  );
}

export default function MapaMotorista() {
  return (
    <ErrorBoundary>
      <MapaMotoristaContent />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.gray50,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.gray50,
  },
  loadingText: {
    marginTop: 10,
    fontSize: theme.typography.sm,
    color: theme.colors.gray500,
  },
  header: {
    backgroundColor: theme.colors.white,
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray200,
    zIndex: 10,
  },
  headerTitle: {
    fontSize: theme.typography.lg,
    fontWeight: 'bold',
    color: theme.colors.gray900,
  },
  headerSubtitle: {
    fontSize: theme.typography.sm,
    color: theme.colors.gray500,
    marginTop: 4,
  },
  mapContainer: {
    flex: 1,
    marginHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
  },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    gap: 8,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray200,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.gray100,
    gap: 6,
  },
  filterChipActive: {
    backgroundColor: theme.colors.primary,
  },
  filterChipActivePendente: {
    backgroundColor: theme.colors.warningBg,
    borderWidth: 1,
    borderColor: theme.colors.warning,
  },
  filterChipActiveAndamento: {
    backgroundColor: theme.colors.infoBg,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  filterChipActiveConcluida: {
    backgroundColor: theme.colors.successBg,
    borderWidth: 1,
    borderColor: theme.colors.success,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.gray600,
  },
  filterChipTextActive: {
    color: theme.colors.white,
  },
  filterDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
}));
