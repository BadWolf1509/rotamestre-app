import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import {
  FormularioParada,
  ParadasListAndActions,
  RouteReviewModal,
  novaEntregaStyles as styles,
} from '@/components/gestor/nova-entrega';
import { getGestorPageMeta } from '@/constants/gestorPageMeta';
import {
  DesktopCard,
  DesktopPageLayout,
  MobileCard,
  MobileLoading,
  Toast,
} from '@/design-system';
import { useAlert } from '@/hooks/useAlert';
import { useDesktopHeaderMenu } from '@/hooks/useDesktopHeaderMenu';
import { useNovaEntrega } from '@/hooks/useNovaEntrega';
import { mensagemParadaDuplicada } from '@/hooks/useNovaEntrega.helpers';
import { useResponsive } from '@/hooks/useResponsive';
import { useUnidadeAtiva } from '@/hooks/useUnidadeAtiva';
import { buscarRotasEmOutraLoja } from '@/lib/gestor/rotasEmOutraLoja';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import { logger } from '@/lib/logger';
import { confirmarMotoristaComRotaEmOutraLoja } from '@/lib/motorista/confirmarMotoristaComRotaEmOutraLoja';
import { confirmarMotoristaNuncaEntrou } from '@/lib/motorista/confirmarMotoristaNuncaEntrou';
import { plural } from '@/lib/plural';
import { useUnistyles } from '@/utils/styles';

export default function NovaEntrega() {
  const { theme } = useUnistyles();
  const { isDesktop, isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const pageMeta = getGestorPageMeta('novaRota');
  const { showConfirm, AlertDialog } = useAlert();
  // Mesma fonte da loja que o `useMotoristaSelection` usa (provider único).
  const { unidadeAtiva } = useUnidadeAtiva();
  const [reviewVisible, setReviewVisible] = useState(false);
  const [hasValidCoordinates, setHasValidCoordinates] = useState(false);

  const novaEntrega = useNovaEntrega();
  const {
    form,
    paradas,
    motorista,
    rascunho,
    percurso,
    vinculoSelecionado,
    dataRota,
    setDataRota,
    isLoading,
    retiradasDisponiveis,
    paradasStatus,
    routeValidation,
    canGenerateRoute,
    editingParada,
    toastState,
    showToast,
    hideToast,
    setVinculoSelecionado,
    onAddParada,
    localizarLote,
    confirmarLocalLote,
    importParadas,
    startEditParada,
    cancelEditParada,
    removeParada,
    moveParadaUp,
    moveParadaDown,
    reorderParadas,
    gerarRota,
    limparFormulario,
    findDuplicate,
    userData,
    unidadeNome,
  } = novaEntrega;

  const { lista: motoristas, selecionado: motoristaSelecionado } = motorista;
  const {
    rotaOtimizada,
    ordemManual,
    distanciaManualReal,
    enderecoUnidade,
    carregandoEndereco: isLoadingEndereco,
  } = percurso;
  const {
    hidratando: isDraftHydrating,
    salvando: isDraftSaving,
    salvoEm: draftLastSavedAt,
    erro: draftSaveError,
  } = rascunho;
  const isLoadingMotoristas = motorista.carregando;

  const { userMenuTrigger, userMenuItems, logoutModal } = useDesktopHeaderMenu({
    userName: userData?.nome,
    userImageUrl: userData?.foto_url,
  });

  const selectedDriver = useMemo(
    () =>
      motoristas.find((motorista) => motorista.id === motoristaSelecionado) ??
      null,
    [motoristaSelecionado, motoristas],
  );

  const setFormCoordinate = useCallback(
    (
      name: 'latitude' | 'longitude' | 'precisao',
      value: number | PrecisaoDoLocal | undefined,
    ) => {
      if (name === 'precisao') {
        form.setValue(name, typeof value === 'string' ? value : undefined);
        return;
      }
      // Coordenada é sempre número: o texto só serve à precisão (acima).
      if (typeof value === 'string') return;
      form.setValue(name, value, { shouldValidate: true });
      const latitude = name === 'latitude' ? value : form.getValues('latitude');
      const longitude =
        name === 'longitude' ? value : form.getValues('longitude');
      setHasValidCoordinates(latitude != null && longitude != null);
    },
    [form],
  );

  const handleAddParada = useCallback(
    async (data: Parameters<typeof onAddParada>[0], linkId?: string) => {
      const duplicate = findDuplicate(data);
      let allowDuplicate = false;
      if (duplicate) {
        allowDuplicate = await showConfirm({
          title: 'Possível parada duplicada',
          message: mensagemParadaDuplicada(duplicate),
          type: 'warning',
          confirmText: 'Adicionar mesmo assim',
        });
        if (!allowDuplicate) return;
      }

      const saved = await onAddParada(data, linkId, allowDuplicate);
      if (saved) setHasValidCoordinates(false);
    },
    [findDuplicate, onAddParada, showConfirm],
  );

  const handleEdit = useCallback(
    (index: number) => {
      startEditParada(index);
      setHasValidCoordinates(true);
    },
    [startEditParada],
  );

  const handleCancelEdit = useCallback(() => {
    cancelEditParada();
    setHasValidCoordinates(false);
  }, [cancelEditParada]);

  const handleRemove = useCallback(
    async (index: number) => {
      const stop = paradas[index];
      if (!stop) return;
      const linkedCount = paradas.filter(
        (parada) => parada.vinculo_parada_id === stop.id,
      ).length;

      if (linkedCount > 0) {
        const confirmed = await showConfirm({
          title: 'Remover retirada vinculada?',
          message: `${plural(linkedCount, 'entrega depende', 'entregas dependem')} desta retirada. Ao remover, os vínculos serão desfeitos. Você ainda poderá usar “Desfazer”.`,
          type: 'warning',
          confirmText: 'Remover e desvincular',
        });
        if (!confirmed) return;
      }

      removeParada(index);
      if (editingParada?.id === stop.id) handleCancelEdit();
    },
    [editingParada?.id, handleCancelEdit, paradas, removeParada, showConfirm],
  );

  const handleClear = useCallback(async () => {
    const confirmed = await showConfirm({
      title: 'Descartar todo o rascunho?',
      message:
        'Todas as paradas, o motorista e a data serão removidos. Você poderá desfazer por alguns segundos.',
      type: 'warning',
      confirmText: 'Limpar rascunho',
    });
    if (confirmed) {
      limparFormulario();
      setHasValidCoordinates(false);
    }
  }, [limparFormulario, showConfirm]);

  // Logo depois de trocar a data (ou no carregamento) a contagem do seletor
  // ainda é `undefined`: busca só a desse motorista, com a mesma loja e a mesma
  // data do hook, para o aviso não ser pulado. Falha vira 0 — o aviso nunca
  // bloqueia o lançamento.
  const comContagemDeOutraLoja = useCallback(
    async (driver: typeof selectedDriver) => {
      if (!driver || driver.rotasEmOutraLoja !== undefined || !unidadeAtiva) {
        return driver;
      }
      try {
        const mapa = await buscarRotasEmOutraLoja(
          unidadeAtiva,
          [driver.id],
          dataRota,
        );
        return { ...driver, rotasEmOutraLoja: mapa.get(driver.id) ?? 0 };
      } catch (erro) {
        logger.warn(
          '[NovaEntrega] Rotas em outra loja indisponíveis na revisão',
          erro,
        );
        return { ...driver, rotasEmOutraLoja: 0 };
      }
    },
    [dataRota, unidadeAtiva],
  );

  const openReview = useCallback(async () => {
    if (!canGenerateRoute) {
      showToast(
        routeValidation.erros[0] || 'Revise os dados da rota.',
        'error',
        5000,
      );
      return;
    }
    // Antes da revisão, para o gestor poder trocar de motorista sem passar por ela.
    const seguir = await confirmarMotoristaNuncaEntrou(
      showConfirm,
      selectedDriver,
      'lancar',
    );
    if (!seguir) return;
    // Rota em aberto em outra loja no mesmo dia: combinar antes de lançar.
    const seguirOutraLoja = await confirmarMotoristaComRotaEmOutraLoja(
      showConfirm,
      await comContagemDeOutraLoja(selectedDriver),
      'lancar',
    );
    if (!seguirOutraLoja) return;
    setReviewVisible(true);
  }, [
    canGenerateRoute,
    comContagemDeOutraLoja,
    routeValidation.erros,
    selectedDriver,
    showConfirm,
    showToast,
  ]);

  const confirmRoute = useCallback(async () => {
    const success = await gerarRota();
    if (success) setReviewVisible(false);
  }, [gerarRota]);

  const pageSubtitle = unidadeNome || pageMeta.subtitle || 'Carregando...';
  const draftStatus = draftSaveError
    ? draftSaveError
    : isDraftSaving
      ? 'Salvando rascunho...'
      : draftLastSavedAt
        ? 'Rascunho salvo automaticamente'
        : paradas.length > 0
          ? 'Rascunho aguardando sincronização'
          : '';

  if (isLoadingMotoristas || isLoadingEndereco || isDraftHydrating) {
    return (
      <>
        <MobileLoading
          message={
            isDraftHydrating
              ? 'Restaurando seu rascunho...'
              : 'Carregando dados...'
          }
        />
        {logoutModal}
      </>
    );
  }

  const listProps = {
    paradas,
    paradasStatus,
    motorista,
    percurso,
    isLoading,
    isDesktop,
    dataRota,
    canGenerateRoute,
    validationErrors: routeValidation.erros,
    onMoveUp: moveParadaUp,
    onMoveDown: moveParadaDown,
    onRemove: handleRemove,
    onEdit: handleEdit,
    onReorder: reorderParadas,
    onLocalizarLote: localizarLote,
    onConfirmarLocalLote: confirmarLocalLote,
    onImport: importParadas,
    onChangeDataRota: setDataRota,
    onGenerateRoute: openReview,
  };

  const formProps = {
    control: form.control,
    errors: form.formState.errors,
    setValue: setFormCoordinate,
    clearErrors: form.clearErrors,
    handleSubmit: form.handleSubmit,
    watch: form.watch,
    onAddParada: handleAddParada,
    isLoading,
    retiradasDisponiveis,
    vinculoSelecionado,
    setVinculoSelecionado,
    locationBias: enderecoUnidade ?? undefined,
    unidadeId: unidadeAtiva,
    hasValidCoordinates,
    isEditing: editingParada != null,
    onCancelEdit: handleCancelEdit,
  };

  const overlays = (
    <>
      <Toast {...toastState} onDismiss={hideToast} />
      <RouteReviewModal
        visible={reviewVisible}
        paradas={paradas}
        motorista={selectedDriver}
        unidadeNome={unidadeNome}
        enderecoUnidade={enderecoUnidade}
        dataRota={dataRota}
        rotaOtimizada={rotaOtimizada}
        ordemManual={ordemManual}
        distanciaManualReal={distanciaManualReal}
        validation={routeValidation}
        isLoading={isLoading}
        onClose={() => setReviewVisible(false)}
        onConfirm={confirmRoute}
      />
      {AlertDialog}
      {logoutModal}
    </>
  );

  if (isDesktop) {
    return (
      <ErrorBoundary>
        <DesktopPageLayout
          title={pageMeta.title}
          subtitle={
            draftStatus ? `${pageSubtitle} · ${draftStatus}` : pageSubtitle
          }
          breadcrumbs={pageMeta.breadcrumbs}
          userMenuTrigger={userMenuTrigger}
          userMenuItems={userMenuItems}
          loading={isLoadingMotoristas}
          loadingText="Carregando dados..."
        >
          <View style={styles.twoColumnLayout}>
            <View style={styles.formColumn}>
              <DesktopCard
                title={editingParada ? 'Editar Parada' : 'Adicionar Parada'}
                icon={editingParada ? 'create-outline' : 'add-circle-outline'}
                iconColor={theme.colors.primary}
                variant="outlined"
              >
                <FormularioParada {...formProps} />
              </DesktopCard>
            </View>
            <View style={styles.previewColumn}>
              <DesktopCard
                title="Paradas Adicionadas"
                subtitle={paradasStatus.texto}
                icon="list-outline"
                iconColor={
                  paradasStatus.cor === 'error'
                    ? theme.colors.error
                    : paradasStatus.cor === 'warning'
                      ? theme.colors.warning
                      : theme.colors.secondary
                }
                variant="elevated"
                actions={
                  <TouchableOpacity
                    style={[
                      styles.clearCardButton,
                      styles.clearCardButtonDesktop,
                      paradas.length === 0 && styles.clearCardButtonDisabled,
                    ]}
                    onPress={handleClear}
                    disabled={paradas.length === 0}
                    accessibilityLabel="Descartar rascunho e todas as paradas"
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={theme.colors.primary}
                    />
                    <Text
                      style={[
                        styles.clearCardButtonText,
                        styles.clearCardButtonTextDesktop,
                      ]}
                    >
                      Limpar rascunho
                    </Text>
                  </TouchableOpacity>
                }
              >
                <ParadasListAndActions {...listProps} />
              </DesktopCard>
            </View>
          </View>
        </DesktopPageLayout>
        {overlays}
      </ErrorBoundary>
    );
  }

  if (isTablet) {
    return (
      <ErrorBoundary>
        <ScrollView
          style={styles.scrollView}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingBottom: Math.max(20, insets.bottom + 20),
          }}
        >
          <View style={styles.tabletContainer}>
            {draftStatus && (
              <Text
                style={styles.draftStatus}
                accessibilityLiveRegion="polite"
                accessibilityRole={draftSaveError ? 'alert' : undefined}
              >
                {draftStatus}
              </Text>
            )}
            <View style={styles.twoColumnLayout}>
              <View style={styles.formColumn}>
                <MobileCard
                  title={editingParada ? 'Editar Parada' : 'Adicionar Parada'}
                  variant="bordered"
                >
                  <FormularioParada {...formProps} />
                </MobileCard>
              </View>
              <View style={styles.previewColumn}>
                <MobileCard
                  title="Paradas Adicionadas"
                  subtitle={paradasStatus.texto}
                  variant="bordered"
                >
                  {paradas.length > 0 && (
                    <TouchableOpacity
                      style={styles.clearCardButton}
                      onPress={handleClear}
                      accessibilityLabel="Descartar rascunho e todas as paradas"
                      accessibilityRole="button"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={theme.colors.primary}
                      />
                      <Text style={styles.clearCardButtonText}>
                        Limpar rascunho
                      </Text>
                    </TouchableOpacity>
                  )}
                  <ParadasListAndActions {...listProps} />
                </MobileCard>
              </View>
            </View>
          </View>
        </ScrollView>
        {overlays}
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ScrollView
        style={styles.scrollView}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingBottom: Math.max(120, insets.bottom + 110),
        }}
      >
        <View style={styles.content}>
          {draftStatus && (
            <Text
              style={styles.draftStatus}
              accessibilityLiveRegion="polite"
              accessibilityRole={draftSaveError ? 'alert' : undefined}
            >
              {draftStatus}
            </Text>
          )}
          <MobileCard
            title={editingParada ? 'Editar Parada' : 'Adicionar Parada'}
            variant="bordered"
          >
            <FormularioParada {...formProps} />
          </MobileCard>
          <MobileCard
            title="Paradas Adicionadas"
            subtitle={paradasStatus.texto}
            variant="bordered"
          >
            {paradas.length > 0 && (
              <TouchableOpacity
                style={styles.clearCardButton}
                onPress={handleClear}
                accessibilityLabel="Descartar rascunho e todas as paradas"
                accessibilityRole="button"
              >
                <Ionicons
                  name="trash-outline"
                  size={16}
                  color={theme.colors.primary}
                />
                <Text style={styles.clearCardButtonText}>Limpar rascunho</Text>
              </TouchableOpacity>
            )}
            <ParadasListAndActions {...listProps} hideGenerateButton />
          </MobileCard>
        </View>
      </ScrollView>

      {paradas.length > 0 && (
        <View
          style={[
            styles.mobileActionBar,
            { paddingBottom: Math.max(insets.bottom, 10) },
          ]}
        >
          <View style={styles.mobileActionSummary}>
            <Text style={styles.mobileActionCount}>
              {plural(paradas.length, 'parada', 'paradas')}
            </Text>
            <Text style={styles.mobileActionHint} numberOfLines={1}>
              {routeValidation.erros[0] || 'Pronta para revisão'}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.mobileReviewButton,
              !canGenerateRoute && styles.mobileReviewButtonDisabled,
            ]}
            onPress={openReview}
            disabled={!canGenerateRoute}
            accessibilityRole="button"
            accessibilityLabel={
              isLoading
                ? 'Criando rota'
                : canGenerateRoute
                  ? `Revisar rota com ${plural(paradas.length, 'parada', 'paradas')}`
                  : routeValidation.erros[0] || 'Rota ainda não pode ser criada'
            }
            accessibilityState={{ disabled: !canGenerateRoute }}
          >
            {isLoading ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <Text style={styles.mobileReviewButtonText}>Revisar</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
      {overlays}
    </ErrorBoundary>
  );
}
