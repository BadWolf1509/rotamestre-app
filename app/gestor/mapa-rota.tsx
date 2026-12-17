/**
 * Mapa da Rota - Página de visualização de rota do gestor
 * Layout otimizado baseado em melhores práticas SaaS 2024/2025
 *
 * Modular architecture:
 * - hooks/useMapaRotaData.ts: Data loading and computed values
 * - hooks/useMapaRotaHandlers.ts: Action handlers
 * - hooks/useMapaRotaModals.ts: Modal state management
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  Platform,
  FlatList,
} from 'react-native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import {
  AcoesRotaMobile,
  ParadaCard,
  ParadaCardCompact,
  ResumoStats,
  ResumoInline,
  BaseInfoContent,
  useHasBaseInfo,
  RouteInfoHeaderCompact,
  PhotoModal,
  MapaRotaSkeleton,
  TimelineCollapsible,
  ChangeDriverModal,
  EditStopModal,
  AddStopModal,
  DraggableStopList,
  badgeDoStatusDaRota,
  styles,
} from '@/components/gestor/mapa-rota';
import type {
  DraggableStopListControl,
  Parada,
} from '@/components/gestor/mapa-rota';
import {
  useFecharModalSemParada,
  useMapaRotaData,
  useMapaRotaHandlers,
  useMapaRotaModals,
} from '@/components/gestor/mapa-rota/hooks';
import { sinalLinhaDoTempo } from '@/components/gestor/mapa-rota/sinalLinhaDoTempo';
import { MapaAdapter } from '@/components/MapaAdapter';
import { getGestorPageMeta } from '@/constants/gestorPageMeta';
import { rotuloDoStatus } from '@/constants/statusConfig';
import {
  Button,
  DesktopCard,
  DesktopModal,
  DesktopPageLayout,
  Dialog,
  SplitView,
  Text,
  Toast,
} from '@/design-system';
import { useDesktopHeaderMenu } from '@/hooks/useDesktopHeaderMenu';
import { useResponsive } from '@/hooks/useResponsive';
import { useToast } from '@/hooks/useToast';
import { useUser } from '@/hooks/useUser';
import { formatDateBR } from '@/lib/dateUtils';
import { formatarDecimal } from '@/lib/formatNumber';
import { nomeMotoristaDaRota } from '@/lib/gestor/consultaRotas';
import { mensagemConfirmarRemocaoParada } from '@/lib/gestor/vinculoParada';
import { useUnistyles } from '@/utils/styles';

// Optimized map height
const OPTIMIZED_MAP_HEIGHT = 480;

export default function MapaRota() {
  const { theme } = useUnistyles();
  const { id } = useLocalSearchParams();
  const router = useRouter();
  // A página é a dona do toast: os hooks recebem o showToast desta instância
  // (cada useToast() é um estado local, e só o desta página é renderizado).
  const { toast, showToast, hideToast } = useToast();
  const { isDesktop } = useResponsive();
  const { userData } = useUser();
  const { userMenuTrigger, userMenuItems, logoutModal } = useDesktopHeaderMenu({
    userName: userData?.nome,
    userImageUrl: userData?.foto_url,
  });

  // Ref for reorder control
  const reorderControlRef = useRef<DraggableStopListControl | null>(null);

  // Constants
  const pageMeta = getGestorPageMeta('mapaRota');

  // Memoized error handler to prevent infinite re-render loop
  const handleDataError = useCallback(() => router.back(), [router]);

  // ===== Data Hook =====
  const {
    loading,
    rota,
    paradas,
    paradasReais,
    pontosBase,
    resumoParadas,
    enderecoUnidade,
    recarregarSilencioso,
  } = useMapaRotaData({
    rotaId: id,
    onError: handleDataError,
    showToast,
  });

  // ===== Handlers Hook =====
  const {
    selectedParadaId,
    fotoSelecionada,
    paradaToRemove,
    paradaToEdit,
    isReordering,
    hasReorderChanges,
    setHasReorderChanges,
    acaoEmVoo,
    listaParadasRef,
    handleMarkerPress,
    handleMapPress,
    handleParadaPress,
    handleImagePress,
    clearFotoSelecionada,
    handleConfirmCancel,
    handleConfirmReactivate,
    handleChangeDriver,
    handleRemoveStopRequest,
    handleConfirmRemoveStop,
    clearParadaToRemove,
    handleEditStop,
    handleEditStopSave,
    clearParadaToEdit,
    handleAddStopSave,
    handleReorderParadas,
  } = useMapaRotaHandlers({
    rotaId: id,
    rota,
    paradas,
    paradasReais,
    enderecoUnidade,
    // Depois de cada ação a tela recarrega sem skeleton (o mapa e os modais
    // ficam montados).
    loadRotaEParadas: recarregarSilencioso,
    showToast,
  });

  // ===== Modal State Hook =====
  const modals = useMapaRotaModals();
  // Os handlers zeram a parada ao recusar o clique (ou quando o motorista a
  // conclui/inicia): a flag do modal acompanha, em vez de ficar presa em true.
  useFecharModalSemParada(
    modals.showRemoveStopModal,
    paradaToRemove,
    modals.closeRemoveStopModal,
  );
  useFecharModalSemParada(
    modals.showEditStopModal,
    paradaToEdit,
    modals.closeEditStopModal,
  );

  // ===== Computed Values =====
  const statusBadgeVariant = useMemo(
    () => badgeDoStatusDaRota(theme.colors, rota?.status),
    [theme.colors, rota?.status],
  );
  const statusLabel = useMemo(
    () => rotuloDoStatus(rota?.status),
    [rota?.status],
  );
  const hasBaseInfo = useHasBaseInfo(pontosBase);
  // Realtime da tela → rebusca do resumo da linha do tempo (ver o helper).
  const sinalTimeline = useMemo(
    () => sinalLinhaDoTempo(rota?.status, paradas),
    [rota?.status, paradas],
  );
  const storedRouteInfo = useMemo(
    () =>
      rota?.distancia_total != null && rota?.tempo_total != null
        ? {
            distanceMeters: rota.distancia_total * 1000,
            durationSeconds: rota.tempo_total * 60,
          }
        : null,
    [rota?.distancia_total, rota?.tempo_total],
  );

  // ===== Loading State =====
  if (loading) {
    return (
      <>
        <MapaRotaSkeleton
          isDesktop={isDesktop}
          userMenuTrigger={userMenuTrigger}
          userMenuItems={userMenuItems}
        />
        {logoutModal}
      </>
    );
  }

  // ===== Empty State (No ID) =====
  if (!id) {
    return (
      <>
        <View style={styles.emptyStateContainer}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.emptyStateBackLink}
            accessibilityLabel="Voltar"
            accessibilityRole="button"
          >
            <Text style={styles.backLinkText}>{'<-'} Voltar</Text>
          </TouchableOpacity>

          <View style={styles.emptyStateContent}>
            <Text style={styles.emptyStateIcon}>*</Text>
            <Text style={styles.emptyStateTitle}>Nenhuma Rota Selecionada</Text>
            <Text style={styles.emptyStateDescription}>
              Você precisa selecionar uma rota para visualizar o mapa e paradas.
            </Text>

            <Button
              title="Ver minhas rotas"
              variant="primary"
              onPress={() => router.push('/gestor/gestao-rotas')}
              style={styles.primaryButton}
              fullWidth
            />

            <Text style={styles.emptyStateOr}>Ou crie uma nova rota:</Text>

            <Button
              title="Nova rota"
              variant="outline"
              onPress={() => router.push('/gestor/nova-entrega')}
              style={styles.secondaryButton}
              fullWidth
            />
          </View>
        </View>
        {logoutModal}
      </>
    );
  }

  // ===== Error State (No Route) =====
  if (!rota) {
    return (
      <>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Rota não encontrada</Text>
          <Button
            title="Voltar"
            variant="primary"
            onPress={() => router.back()}
            style={styles.backButton}
          />
        </View>
        {logoutModal}
      </>
    );
  }

  // Editar/remover parada: o card (desktop ou celular) pede, o modal abre.
  const abrirEditarParada = (parada: Parada) => {
    handleEditStop(parada);
    modals.openEditStopModal();
  };
  const abrirRemoverParada = (parada: Parada) => {
    handleRemoveStopRequest(parada);
    modals.openRemoveStopModal();
  };

  // Linha do tempo e modais das ações valem para os dois layouts (desktop e
  // < 1024 px): funções chamadas nos dois ramos, nunca componente declarado
  // aqui dentro (remontaria a cada render). Toast e logoutModal continuam um
  // por ramo.
  const renderLinhaDoTempo = () => (
    <TimelineCollapsible
      rotaId={id as string}
      rotaCreatedAt={rota.created_at}
      sinalAtualizacao={sinalTimeline}
    />
  );

  const renderModais = () => (
    <>
      <PhotoModal
        visible={!!fotoSelecionada}
        photoUrl={fotoSelecionada}
        onClose={clearFotoSelecionada}
      />

      <Dialog
        visible={modals.showCancelModal}
        variant="confirm"
        title="Cancelar rota"
        message="Tem certeza que deseja cancelar esta rota? Esta ação não pode ser desfeita."
        confirmText="Sim, cancelar"
        cancelText="Não"
        onConfirm={async () => {
          await handleConfirmCancel();
          modals.closeCancelModal();
        }}
        onCancel={modals.closeCancelModal}
        loading={acaoEmVoo}
        type="danger"
        icon="close-circle-outline"
      />

      <Dialog
        visible={modals.showReactivateModal}
        variant="confirm"
        title="Reativar rota"
        message="Deseja reativar esta rota expirada? A rota será reprogramada para hoje e as paradas não concluídas voltarão ao status pendente."
        confirmText="Sim, reativar"
        cancelText="Cancelar"
        onConfirm={async () => {
          await handleConfirmReactivate();
          modals.closeReactivateModal();
        }}
        onCancel={modals.closeReactivateModal}
        loading={acaoEmVoo}
        type="success"
      />

      <ChangeDriverModal
        visible={modals.showChangeDriverModal}
        currentMotoristaId={rota.motorista_id}
        currentMotoristaNome={rota.motorista?.nome}
        currentMotoristaForaDaLojaNome={rota.motorista_fora_da_loja_nome}
        unidadeId={rota.unidade_id || ''}
        rotaData={rota.data}
        onConfirm={async (newId, newNome) => {
          await handleChangeDriver(newId, newNome);
          modals.closeChangeDriverModal();
        }}
        onCancel={modals.closeChangeDriverModal}
        ocupado={acaoEmVoo}
      />

      <Dialog
        visible={modals.showRemoveStopModal && !!paradaToRemove}
        variant="confirm"
        title="Remover parada"
        message={
          paradaToRemove
            ? mensagemConfirmarRemocaoParada(paradas, paradaToRemove)
            : ''
        }
        confirmText="Sim, remover"
        cancelText="Cancelar"
        onConfirm={async () => {
          await handleConfirmRemoveStop();
          modals.closeRemoveStopModal();
        }}
        onCancel={() => {
          modals.closeRemoveStopModal();
          clearParadaToRemove();
        }}
        loading={acaoEmVoo}
        type="danger"
      />

      <EditStopModal
        visible={modals.showEditStopModal && !!paradaToEdit}
        parada={paradaToEdit}
        rotaId={Array.isArray(id) ? id[0] : id || ''}
        enderecoUnidade={enderecoUnidade}
        allParadas={paradasReais}
        onDesatualizada={recarregarSilencioso}
        onSave={async ({ routeRecalculationFailed, vinculoNaoDesfeito }) => {
          await handleEditStopSave(
            routeRecalculationFailed,
            vinculoNaoDesfeito,
          );
          modals.closeEditStopModal();
        }}
        onCancel={() => {
          modals.closeEditStopModal();
          clearParadaToEdit();
        }}
        usuarioId={userData?.id}
        motoristaId={rota?.motorista_id}
        unidadeId={rota.unidade_id || ''}
      />

      <AddStopModal
        visible={modals.showAddStopModal}
        rotaId={Array.isArray(id) ? id[0] : id || ''}
        enderecoUnidade={enderecoUnidade}
        currentParadasCount={paradasReais.length}
        allParadas={paradasReais}
        onSave={async ({ routeRecalculationFailed }) => {
          await handleAddStopSave(routeRecalculationFailed);
          modals.closeAddStopModal();
        }}
        onCancel={modals.closeAddStopModal}
        usuarioId={userData?.id}
        motoristaId={rota?.motorista_id}
        unidadeId={rota.unidade_id || ''}
      />

      <DesktopModal
        visible={modals.showReorderModal}
        onClose={() => {
          if (hasReorderChanges) {
            modals.openReorderConfirmClose();
          } else {
            modals.closeReorderModal();
          }
        }}
        title="Reordenar Paradas"
        maxWidth={500}
        primaryButton={
          Platform.OS === 'web'
            ? {
                text: 'Salvar',
                onPress: () => reorderControlRef.current?.saveChanges(),
                loading: isReordering,
                disabled: !hasReorderChanges,
              }
            : undefined
        }
        secondaryButton={
          Platform.OS === 'web'
            ? {
                text: 'Cancelar',
                onPress: () => {
                  reorderControlRef.current?.cancelChanges();
                  setHasReorderChanges(false);
                },
                disabled: isReordering || !hasReorderChanges,
              }
            : undefined
        }
      >
        <DraggableStopList
          paradas={paradas}
          onReorder={async (newOrder) => {
            await handleReorderParadas(newOrder);
            modals.closeReorderModal();
          }}
          rotaStatus={rota?.status || ''}
          isLoading={isReordering}
          onWebChangesChange={setHasReorderChanges}
          controlRef={reorderControlRef}
        />
      </DesktopModal>

      <Dialog
        visible={modals.showReorderConfirmClose}
        variant="confirm"
        title="Descartar Alterações?"
        message="Você tem alterações não salvas na ordem das paradas. Deseja descartá-las?"
        type="warning"
        confirmText="Descartar"
        cancelText="Voltar"
        onConfirm={() => {
          reorderControlRef.current?.cancelChanges();
          setHasReorderChanges(false);
          modals.closeReorderConfirmClose();
          modals.closeReorderModal();
        }}
        onCancel={modals.closeReorderConfirmClose}
      />
    </>
  );

  // ===== Desktop Layout =====
  if (isDesktop) {
    return (
      <ErrorBoundary>
        <>
          <DesktopPageLayout
            title={pageMeta.title}
            subtitle={pageMeta.subtitle}
            breadcrumbs={pageMeta.breadcrumbs}
            userMenuTrigger={userMenuTrigger}
            userMenuItems={userMenuItems}
            fullWidth
            noPadding
          >
            {/* Compact Header */}
            <RouteInfoHeaderCompact
              rota={rota}
              resumoParadas={resumoParadas}
              onCancelPress={modals.openCancelModal}
              onReactivatePress={modals.openReactivateModal}
              onChangeDriverPress={modals.openChangeDriverModal}
              onAddStopPress={modals.openAddStopModal}
              onReorderPress={modals.openReorderModal}
            />

            {/* Split View: Map | Stops */}
            {paradas.length > 0 ? (
              <SplitView
                left={
                  <DesktopCard
                    title="Mapa"
                    icon="map-outline"
                    iconColor={theme.colors.primary}
                    variant="elevated"
                    noPadding
                  >
                    <View
                      style={{ height: OPTIMIZED_MAP_HEIGHT }}
                      testID="gestor-mapa-view"
                    >
                      <MapaAdapter
                        paradas={paradas}
                        selectedParadaId={selectedParadaId}
                        onMarkerPress={handleMarkerPress}
                        onMapPress={handleMapPress}
                        rotaId={rota?.id}
                        motoristaNome={rota?.motorista?.nome}
                        showMotorista={rota?.status === 'em_andamento'}
                        unidadeNome={rota?.unidade?.nome}
                        polyline={rota?.polyline}
                        storedRouteInfo={storedRouteInfo}
                      />
                    </View>
                  </DesktopCard>
                }
                right={
                  <View style={{ gap: 12, flex: 1 }}>
                    <DesktopCard
                      title="Paradas"
                      icon="list-outline"
                      iconColor={theme.colors.secondary}
                      variant="outlined"
                    >
                      {paradasReais.length === 0 ? (
                        <View style={styles.emptyParadas}>
                          <Text style={styles.emptyParadasText}>
                            Nenhuma entrega ou retirada registrada.
                          </Text>
                        </View>
                      ) : (
                        <FlatList
                          ref={listaParadasRef}
                          style={{ maxHeight: OPTIMIZED_MAP_HEIGHT - 80 }}
                          data={paradasReais}
                          keyExtractor={(parada) => parada.id}
                          showsVerticalScrollIndicator={false}
                          removeClippedSubviews
                          initialNumToRender={10}
                          maxToRenderPerBatch={8}
                          windowSize={11}
                          onScrollToIndexFailed={(info) => {
                            // Cards têm altura variável: rola pro offset estimado e tenta de novo
                            listaParadasRef.current?.scrollToOffset({
                              offset: info.averageItemLength * info.index,
                              animated: true,
                            });
                            setTimeout(() => {
                              if (paradasReais.length > info.index) {
                                listaParadasRef.current?.scrollToIndex({
                                  index: info.index,
                                  viewPosition: 0.3,
                                  animated: true,
                                });
                              }
                            }, 100);
                          }}
                          renderItem={({ item: parada, index }) => (
                            <ParadaCardCompact
                              parada={parada}
                              index={index}
                              onImagePress={handleImagePress}
                              selected={selectedParadaId === parada.id}
                              onPress={handleParadaPress}
                              rotaStatus={rota?.status}
                              onRemove={abrirRemoverParada}
                              onEdit={abrirEditarParada}
                            />
                          )}
                        />
                      )}

                      {paradasReais.length > 0 && (
                        <View style={{ marginTop: 12 }}>
                          <ResumoInline resumoParadas={resumoParadas} />
                        </View>
                      )}
                    </DesktopCard>
                  </View>
                }
                leftFlex={1.2}
                rightFlex={1}
                gap={20}
              />
            ) : (
              <DesktopCard variant="outlined">
                <View style={styles.emptyParadas}>
                  <Text style={styles.emptyParadasText}>
                    Nenhuma parada nesta rota
                  </Text>
                </View>
              </DesktopCard>
            )}

            {/* Collapsible Timeline */}
            <View style={{ marginTop: 16 }}>{renderLinhaDoTempo()}</View>

            {/* Unit Base Points */}
            {hasBaseInfo && (
              <View style={{ marginTop: 16 }}>
                <DesktopCard
                  title="Pontos da Unidade"
                  icon="business-outline"
                  iconColor={theme.colors.secondary}
                  variant="outlined"
                >
                  <BaseInfoContent pontosBase={pontosBase} />
                  <Button
                    title="Ver cadastro da unidade"
                    icon="arrow-forward-outline"
                    iconPosition="right"
                    variant="ghost"
                    onPress={() => router.push('/unidade')}
                    style={styles.baseInfoLink}
                  />
                </DesktopCard>
              </View>
            )}
          </DesktopPageLayout>

          {renderModais()}

          <Toast {...toast} onDismiss={hideToast} />
          {logoutModal}
        </>
      </ErrorBoundary>
    );
  }

  // ===== Mobile Layout =====
  return (
    <ErrorBoundary>
      <>
        <View style={styles.rotaInfo}>
          <Text style={styles.motoristaData}>
            {nomeMotoristaDaRota(
              rota?.motorista?.nome,
              rota?.motorista_id,
              rota?.motorista_fora_da_loja_nome,
            )}{' '}
            {formatDateBR(rota?.data)}
          </Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Status:</Text>
            <View style={[styles.statusBadge, statusBadgeVariant.container]}>
              <Text style={[styles.statusBadgeText, statusBadgeVariant.text]}>
                {statusLabel}
              </Text>
            </View>
          </View>
          {rota.distancia_total != null && rota.distancia_total > 0 ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Distância Total:</Text>
              <Text style={styles.infoValue}>
                {formatarDecimal(rota.distancia_total)} km
              </Text>
            </View>
          ) : null}
        </View>

        <AcoesRotaMobile
          rota={rota}
          onCancelPress={modals.openCancelModal}
          onReactivatePress={modals.openReactivateModal}
          onChangeDriverPress={modals.openChangeDriverModal}
          onAddStopPress={modals.openAddStopModal}
          onReorderPress={modals.openReorderModal}
        />

        {paradas.length > 0 ? (
          // FlatList (não ScrollView): scrollToParada depende de ref.scrollToIndex (useMapaRotaHandlers)
          <FlatList
            ref={listaParadasRef}
            style={styles.scrollView}
            contentContainerStyle={styles.content}
            data={paradasReais}
            keyExtractor={(parada) => parada.id}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={11}
            onScrollToIndexFailed={(info) => {
              // Cards têm altura variável: rola pro offset estimado e tenta de novo
              listaParadasRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: true,
              });
              setTimeout(() => {
                if (paradasReais.length > info.index) {
                  listaParadasRef.current?.scrollToIndex({
                    index: info.index,
                    viewPosition: 0.3,
                    animated: true,
                  });
                }
              }, 100);
            }}
            ListHeaderComponent={
              <>
                <View style={styles.mapContainer} testID="gestor-mapa-view">
                  <MapaAdapter
                    paradas={paradas}
                    selectedParadaId={selectedParadaId}
                    onMarkerPress={handleMarkerPress}
                    onMapPress={handleMapPress}
                    rotaId={rota?.id}
                    motoristaNome={rota?.motorista?.nome}
                    showMotorista={rota?.status === 'em_andamento'}
                    unidadeNome={rota?.unidade?.nome}
                    polyline={rota?.polyline}
                    storedRouteInfo={storedRouteInfo}
                  />
                </View>
                <Text style={styles.paradasTitle}>
                  Paradas ({resumoParadas.total})
                </Text>
              </>
            }
            renderItem={({ item: parada, index }) => (
              <ParadaCard
                parada={parada}
                index={index}
                onImagePress={handleImagePress}
                selected={selectedParadaId === parada.id}
                onPress={handleParadaPress}
                rotaStatus={rota.status}
                onEdit={abrirEditarParada}
                onRemove={abrirRemoverParada}
              />
            )}
            ListFooterComponent={
              <>
                {hasBaseInfo && (
                  <View style={styles.baseInfoCard}>
                    <Text style={styles.baseInfoTitle}>Pontos da Unidade</Text>
                    <BaseInfoContent pontosBase={pontosBase} />
                  </View>
                )}
                <View style={styles.resumo}>
                  <Text style={styles.resumoTitle}>Resumo da Rota</Text>
                  <ResumoStats resumoParadas={resumoParadas} />
                </View>
                <View style={styles.linhaDoTempoMobile}>
                  {renderLinhaDoTempo()}
                </View>
              </>
            }
          />
        ) : (
          <ScrollView style={styles.scrollView}>
            <View style={styles.content}>
              <View style={styles.emptyParadas}>
                <Text style={styles.emptyParadasText}>
                  Nenhuma parada nesta rota
                </Text>
              </View>
              <View style={styles.linhaDoTempoMobile}>
                {renderLinhaDoTempo()}
              </View>
            </View>
          </ScrollView>
        )}

        {renderModais()}

        <Toast {...toast} onDismiss={hideToast} />
        {logoutModal}
      </>
    </ErrorBoundary>
  );
}
