/**
 * IncidentReportWizard - Wizard de 4 passos para reportar incidentes
 * Usa DesktopModal para consistência em todas as plataformas
 *
 * Passos:
 * 1. Categoria - Seleção do tipo de problema
 * 2. Foto - Upload opcional de foto do incidente
 * 3. Descrição - Texto descritivo do problema
 * 4. Revisão - Confirmação antes de enviar
 *
 * Features:
 * - Upload de foto (câmera ou galeria)
 * - Geolocalização automática (se sem endereço)
 * - Validação por passo
 * - Feedback visual de progresso
 * - Confirmação ao fechar
 * - Memoizado para evitar re-renders
 */

import * as ImagePicker from 'expo-image-picker';
import { useState, useCallback, useEffect, useRef, memo } from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';

import {
  DesktopModal,
  Dialog,
  StepIndicator,
  type Step,
} from '@/design-system';
import { useAlert } from '@/hooks/useAlert';
import { useIncidentSubmit } from '@/hooks/useIncidentSubmit';
import { useResponsive } from '@/hooks/useResponsive';
import { logger } from '@/lib/logger';
import {
  COPY_CAMERA_INCIDENTE,
  COPY_GALERIA_INCIDENTE,
} from '@/lib/motorista/copyDePermissao';
import {
  lerRascunhoIncidente,
  limparRascunhoIncidente,
  salvarRascunhoIncidente,
} from '@/lib/motorista/rascunhoIncidente';
import {
  oferecerSaidaParaConfiguracoes,
  pedirPermissao,
} from '@/lib/permissoes';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

import {
  CategoryStep,
  PhotoStep,
  DescriptionStep,
  ReviewStep,
  type IncidentReport,
} from './incident-wizard';

interface IncidentReportWizardProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (report: IncidentReport) => void;
  paradaId?: string;
  rotaId?: string;
  motoristaId: string;
  endereco?: string;
}

/**
 * Sem rede, o reporte vai para a fila do aparelho (`filaIncidentes.ts`) e sobe
 * sozinho pelo envio da fila (`solicitarEnvioFila`): não precisa refazer.
 */
const MENSAGEM_INCIDENTE_NA_FILA =
  'Sem internet: o reporte ficou salvo no aparelho e será enviado quando a conexão voltar.';
const MENSAGEM_INCIDENTE_NA_FILA_SEM_FOTO =
  'Sem internet: o reporte ficou salvo no aparelho, mas sem a foto, que não pôde ser guardada. Ele será enviado quando a conexão voltar.';

const STEPS: Step[] = [
  { id: 'category', title: 'Tipo de Problema' },
  { id: 'photo', title: 'Foto (Opcional)' },
  { id: 'description', title: 'Descrição' },
  { id: 'review', title: 'Revisar e Enviar' },
];

function IncidentReportWizardComponent({
  visible,
  onClose,
  onSubmit,
  paradaId,
  rotaId,
  motoristaId,
  endereco,
}: IncidentReportWizardProps) {
  const { theme } = useUnistyles();
  const { isDesktop } = useResponsive();
  const { width: screenWidth } = useWindowDimensions();
  const { showConfirm, AlertDialog } = useAlert();

  // Hook de submissão com retry automático
  const {
    submit: submitIncident,
    isSubmitting,
    uploadProgress,
    uploadRetryCount,
    reset: resetSubmit,
  } = useIncidentSubmit();

  // Wizard state
  const [currentStep, setCurrentStep] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [description, setDescription] = useState('');
  const [photoUri, setPhotoUri] = useState<string>('');
  const [manualEndereco, setManualEndereco] = useState('');

  // Modal states
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  // Registrado ou guardado sem a foto (upload ou cópia falhou): o sucesso avisa.
  const [fotoPerdida, setFotoPerdida] = useState(false);
  // Sem rede: ficou na fila do aparelho (filaIncidentes.ts); o sucesso diz.
  const [enfileirado, setEnfileirado] = useState(false);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Photo display states (for retry functionality)
  const [isPhotoLoading, setIsPhotoLoading] = useState(false);
  const [hasPhotoError, setHasPhotoError] = useState(false);
  const [photoRetryCount, setPhotoRetryCount] = useState(0);

  // Calcular largura da imagem baseado na tela
  const imageWidth = isDesktop ? 400 : screenWidth - 80;

  // Restaura o rascunho que a recriacao da Activity interrompeu, e recupera a
  // foto pendente quando foi a camera que provocou a recriacao. Ver
  // `src/lib/motorista/rascunhoIncidente.ts`.
  //
  // So no Android: o bug e da recriacao de Activity e `getPendingResultAsync`
  // nao existe nas outras plataformas.
  const rascunhoJaRestaurado = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (!visible || rascunhoJaRestaurado.current) return;

    let cancelado = false;

    const restaurar = async () => {
      const rascunho = await lerRascunhoIncidente();
      if (cancelado || !rascunho) return;

      // Rascunho de outra parada perdeu o sentido — e adotar a descricao de
      // outro reporte seria pior que perde-la.
      if (rascunho.paradaId !== paradaId) {
        await limparRascunhoIncidente();
        return;
      }

      rascunhoJaRestaurado.current = true;
      setCurrentStep(rascunho.passo);
      setSelectedCategory(rascunho.categoria);
      setDescription(rascunho.descricao);
      if (rascunho.fotoUri) setPhotoUri(rascunho.fotoUri);

      await limparRascunhoIncidente();

      if (!rascunho.seletorAberto) return;

      try {
        const pendente = await ImagePicker.getPendingResultAsync();
        if (cancelado || !pendente || 'code' in pendente) return;
        if (pendente.canceled || !pendente.assets?.[0]) return;
        setPhotoUri(pendente.assets[0].uri);
      } catch (error) {
        // Nao-critico: sem a foto recuperada o motorista tira outra. O wizard
        // ja voltou no passo certo, com categoria e descricao, que e o caro.
        logger.warn('[IncidentWizard] Falha ao recuperar foto pendente', error);
      }
    };

    void restaurar();

    return () => {
      cancelado = true;
    };
  }, [visible, paradaId]);

  const resetWizard = useCallback(() => {
    void limparRascunhoIncidente();
    setCurrentStep(0);
    setSelectedCategory('');
    setDescription('');
    setPhotoUri('');
    setManualEndereco('');
    resetSubmit();
  }, [resetSubmit]);

  const handleClose = useCallback(() => {
    // Se já preencheu algo, pedir confirmação
    if (selectedCategory || description || photoUri) {
      setShowConfirmClose(true);
    } else {
      resetWizard();
      onClose();
    }
  }, [selectedCategory, description, photoUri, resetWizard, onClose]);

  const confirmClose = useCallback(() => {
    setShowConfirmClose(false);
    resetWizard();
    onClose();
  }, [resetWizard, onClose]);

  const handleNext = useCallback(() => {
    if (currentStep === 0 && !selectedCategory) {
      setErrorMessage('Selecione o tipo de problema');
      setShowErrorModal(true);
      return;
    }
    if (currentStep === 2 && description.length < 20) {
      setErrorMessage('A descrição deve ter pelo menos 20 caracteres');
      setShowErrorModal(true);
      return;
    }

    if (currentStep < STEPS.length - 1) {
      setCurrentStep((prev) => prev + 1);
    }
  }, [currentStep, selectedCategory, description]);

  const handleBack = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep]);

  const takePhoto = useCallback(async () => {
    const permissao = await pedirPermissao(
      () => ImagePicker.requestCameraPermissionsAsync(),
      () => ImagePicker.getCameraPermissionsAsync(),
    );
    if (!permissao.concedida) {
      await oferecerSaidaParaConfiguracoes(
        permissao,
        COPY_CAMERA_INCIDENTE,
        showConfirm,
      );
      return;
    }

    // Antes de abrir a camera, e nao depois: se o Android recriar a Activity
    // enquanto ela esta aberta, nao existe "depois" neste componente.
    //
    // Sem parada/rota nao ha identidade estavel para religar o rascunho: e
    // preferivel nao salvar a arriscar restaurar a descricao noutro contexto.
    if (paradaId && rotaId) {
      await salvarRascunhoIncidente({
        paradaId,
        rotaId,
        passo: currentStep,
        categoria: selectedCategory,
        descricao: description,
        fotoUri: photoUri,
        seletorAberto: true,
        em: Date.now(),
      });
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    // Chegou aqui = a Activity sobreviveu e o resultado veio inline.
    await limparRascunhoIncidente();

    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  }, [
    showConfirm,
    paradaId,
    rotaId,
    currentStep,
    selectedCategory,
    description,
    photoUri,
  ]);

  const pickImage = useCallback(async () => {
    const permissao = await pedirPermissao(
      () => ImagePicker.requestMediaLibraryPermissionsAsync(),
      () => ImagePicker.getMediaLibraryPermissionsAsync(),
    );
    if (!permissao.concedida) {
      await oferecerSaidaParaConfiguracoes(
        permissao,
        COPY_GALERIA_INCIDENTE,
        showConfirm,
      );
      return;
    }

    // Mesma razao de `takePhoto`: o Android pode recriar a Activity enquanto o
    // seletor esta aberto, e sem parada/rota nao ha identidade estavel para
    // religar o rascunho.
    if (paradaId && rotaId) {
      await salvarRascunhoIncidente({
        paradaId,
        rotaId,
        passo: currentStep,
        categoria: selectedCategory,
        descricao: description,
        fotoUri: photoUri,
        seletorAberto: true,
        em: Date.now(),
      });
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    // Chegou aqui = a Activity sobreviveu e o resultado veio inline.
    await limparRascunhoIncidente();

    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  }, [
    showConfirm,
    paradaId,
    rotaId,
    currentStep,
    selectedCategory,
    description,
    photoUri,
  ]);

  const removePhoto = useCallback(() => {
    setPhotoUri('');
    setIsPhotoLoading(false);
    setHasPhotoError(false);
    setPhotoRetryCount(0);
  }, []);

  // Photo display handlers (for preview with retry)
  const handlePhotoLoad = useCallback(() => {
    setIsPhotoLoading(false);
    setHasPhotoError(false);
  }, []);

  const handlePhotoError = useCallback(() => {
    setIsPhotoLoading(false);
    setHasPhotoError(true);
  }, []);

  const handlePhotoRetry = useCallback(() => {
    setPhotoRetryCount((prev) => prev + 1);
    setIsPhotoLoading(true);
    setHasPhotoError(false);
  }, []);

  // Gerar URI com cache-busting para retry
  const displayPhotoUri =
    photoRetryCount > 0 ? `${photoUri}?retry=${photoRetryCount}` : photoUri;

  const handleSubmit = useCallback(async () => {
    const result = await submitIncident({
      category: selectedCategory,
      description,
      photoUri: photoUri || undefined,
      paradaId,
      rotaId,
      motoristaId,
      endereco: endereco || manualEndereco || undefined,
    });

    if (result.success) {
      // Registrado ou guardado na fila: o reporte está resolvido, e o
      // rascunho em voo não pode ser religado por um restore pós-câmera.
      await limparRascunhoIncidente();
      setFotoPerdida(result.fotoPerdida === true);
      setEnfileirado(result.enfileirado === true);
      setShowSuccessModal(true);
    } else {
      setErrorMessage(
        result.error || 'Não foi possível enviar o reporte. Tente novamente.',
      );
      setShowErrorModal(true);
    }
  }, [
    submitIncident,
    selectedCategory,
    description,
    photoUri,
    paradaId,
    rotaId,
    motoristaId,
    endereco,
    manualEndereco,
  ]);

  const handleSuccessConfirm = useCallback(() => {
    setShowSuccessModal(false);
    const report: IncidentReport = {
      category: selectedCategory,
      description,
      photoUri,
      paradaId,
      rotaId,
      motoristaId,
      endereco: endereco || manualEndereco || 'Localização não informada',
      timestamp: new Date().toISOString(),
    };
    resetWizard();
    onSubmit(report);
    onClose();
  }, [
    selectedCategory,
    description,
    photoUri,
    paradaId,
    rotaId,
    motoristaId,
    endereco,
    manualEndereco,
    resetWizard,
    onSubmit,
    onClose,
  ]);

  const handleCategorySelect = useCallback((value: string) => {
    setSelectedCategory(value);
  }, []);

  const handleDescriptionChange = useCallback((text: string) => {
    setDescription(text);
  }, []);

  const handleManualEnderecoChange = useCallback((text: string) => {
    setManualEndereco(text);
  }, []);

  // Render current step content
  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <CategoryStep
            selectedCategory={selectedCategory}
            onSelectCategory={handleCategorySelect}
            isDesktop={isDesktop}
          />
        );
      case 1:
        return (
          <PhotoStep
            photoUri={photoUri}
            isPhotoLoading={isPhotoLoading}
            hasPhotoError={hasPhotoError}
            onTakePhoto={takePhoto}
            onPickImage={pickImage}
            onRemovePhoto={removePhoto}
            onPhotoLoad={handlePhotoLoad}
            onPhotoError={handlePhotoError}
            onPhotoRetry={handlePhotoRetry}
            onSkip={handleNext}
            displayPhotoUri={displayPhotoUri}
            imageWidth={imageWidth}
            isDesktop={isDesktop}
          />
        );
      case 2:
        return (
          <DescriptionStep
            description={description}
            onDescriptionChange={handleDescriptionChange}
            isDesktop={isDesktop}
          />
        );
      case 3:
        return (
          <ReviewStep
            selectedCategory={selectedCategory}
            description={description}
            photoUri={photoUri}
            endereco={endereco}
            manualEndereco={manualEndereco}
            onManualEnderecoChange={handleManualEnderecoChange}
            isSubmitting={isSubmitting}
            uploadProgress={uploadProgress}
            uploadRetryCount={uploadRetryCount}
            isDesktop={isDesktop}
          />
        );
      default:
        return null;
    }
  };

  // Determine if next button should be disabled
  const isNextDisabled =
    (currentStep === 0 && !selectedCategory) ||
    (currentStep === 2 && description.length < 20);

  // Determine button configuration
  const getPrimaryButton = () => {
    if (currentStep < STEPS.length - 1) {
      return {
        text: 'Próximo',
        onPress: handleNext,
        disabled: isNextDisabled,
      };
    }
    return {
      text: 'Enviar Reporte',
      onPress: handleSubmit,
      loading: isSubmitting,
      color: theme.colors.success,
    };
  };

  const getSecondaryButton = () => {
    if (currentStep > 0) {
      return {
        text: 'Voltar',
        onPress: handleBack,
        disabled: isSubmitting,
      };
    }
    return undefined;
  };

  return (
    <>
      <DesktopModal
        visible={visible}
        onClose={handleClose}
        title="Reportar Problema"
        maxWidth={600}
        primaryButton={getPrimaryButton()}
        secondaryButton={getSecondaryButton()}
      >
        <View style={styles.container} accessibilityLiveRegion="polite">
          <StepIndicator
            steps={STEPS}
            currentStep={currentStep}
            accessibilityLabel={`Passo ${currentStep + 1} de ${STEPS.length}: ${STEPS[currentStep]?.title}`}
          />

          <ScrollView
            style={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {renderStepContent()}
          </ScrollView>
        </View>
      </DesktopModal>

      {/* Modal de confirmação para fechar */}
      <Dialog
        visible={showConfirmClose}
        variant="confirm"
        title="Cancelar Reporte"
        message="Tem certeza que deseja cancelar o reporte do incidente? As informações preenchidas serão perdidas."
        confirmText="Sim, cancelar"
        cancelText="Continuar editando"
        type="warning"
        onConfirm={confirmClose}
        onCancel={() => setShowConfirmClose(false)}
      />

      {/* Modal de sucesso */}
      <Dialog
        visible={showSuccessModal}
        variant="alert"
        title={enfileirado ? 'Reporte guardado' : 'Incidente Reportado'}
        message={mensagemDeSucesso(enfileirado, fotoPerdida)}
        confirmText="OK"
        type="info"
        onConfirm={handleSuccessConfirm}
      />

      {/* Modal de erro */}
      <Dialog
        visible={showErrorModal}
        variant="alert"
        title="Atenção"
        message={errorMessage}
        confirmText="OK"
        type="warning"
        onConfirm={() => setShowErrorModal(false)}
      />
      {AlertDialog}
    </>
  );
}

/** Texto do sucesso: na fila do aparelho, sem a foto, ou registrado. */
function mensagemDeSucesso(enfileirado: boolean, fotoPerdida: boolean) {
  if (enfileirado) {
    return fotoPerdida
      ? MENSAGEM_INCIDENTE_NA_FILA_SEM_FOTO
      : MENSAGEM_INCIDENTE_NA_FILA;
  }
  return fotoPerdida
    ? 'Problema registrado, mas a foto não foi enviada.'
    : 'O problema foi registrado e será analisado pela gestão.';
}

// Memoizar componente para evitar re-renders desnecessários
export const IncidentReportWizard = memo(IncidentReportWizardComponent);

const styles = StyleSheet.create((_theme: Theme) => ({
  container: {
    flex: 1,
  },
  scrollContent: {
    flex: 1,
  },
}));
