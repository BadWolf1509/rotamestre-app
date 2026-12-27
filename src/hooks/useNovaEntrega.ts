import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Platform } from 'react-native';
import { z } from 'zod';

import type {
  DistanciaManualReal,
  EnderecoUnidade,
  MotoristaResumo,
  Parada,
  ParadaFormData,
  ParadaFormDataWithCoords,
  ParadasStatus,
  RotaOtimizadaState,
  RouteDraftValidation,
} from '@/components/gestor/nova-entrega/types';
import type {
  ConfirmarLocalLoteFn,
  ImportParadasFn,
  LocalizarLoteFn,
} from '@/hooks/nova-entrega/useParadasManagement';
import { useToast } from '@/hooks/useToast';
import { useUnidadeAtiva } from '@/hooks/useUnidadeAtiva';
import { useUser } from '@/hooks/useUser';
import { MENSAGEM_CONFIRMAR_LOCAL } from '@/lib/locais/localDaParada';

import {
  useDistanceCalculation,
  useEnderecoUnidade,
  useMotoristaSelection,
  useNovaEntregaDraft,
  useParadasManagement,
  useRouteCreation,
  useRouteOptimization,
} from './nova-entrega';
import {
  encontrarParadaDuplicada,
  validarRascunhoRota,
} from './useNovaEntrega.helpers';

// Exportado para que o teste do FormularioParada monte um form real com a
// mesma validação da tela, em vez de duplicar o schema e testar uma cópia.
export const paradaSchema = z
  .object({
    endereco: z.string().trim().min(5, 'Informe um endereço válido.'),
    tipo: z.enum(['entrega', 'retirada']),
    destinatario: z.string().trim().min(3, 'Informe o nome do destinatário.'),
    telefone: z
      .string()
      .min(1, 'Telefone de contato é obrigatório.')
      .refine((value) => {
        const digits = value.replace(/\D/g, '');
        return digits.length === 10 || digits.length === 11;
      }, 'Telefone deve ter DDD e 10 ou 11 dígitos.'),
    observacoes: z
      .string()
      .max(300, 'As observações devem ter no máximo 300 caracteres.')
      .optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    precisao: z.enum(['exata', 'aproximada', 'confirmada']).optional(),
  })
  .superRefine((value, context) => {
    if (value.latitude == null || value.longitude == null) {
      context.addIssue({
        code: 'custom',
        path: ['endereco'],
        message: 'Selecione um endereço nas sugestões para validá-lo.',
      });
    } else if (value.precisao === 'aproximada') {
      // Pino aproximado (centro da rua) só sai do formulário confirmado no
      // mapa. A causa é a precisão, a mensagem mora em `endereco`: quem
      // confirma limpa o erro (`useLocalDaParada`).
      context.addIssue({
        code: 'custom',
        path: ['endereco'],
        message: MENSAGEM_CONFIRMAR_LOCAL,
      });
    }
  });

function localToday(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

/** Seleção de motorista da rota. */
export interface MotoristaDaNovaEntrega {
  lista: MotoristaResumo[];
  selecionado: string;
  carregando: boolean;
  selecionar: (id: string) => void;
}

/** Salvamento do rascunho no servidor. */
interface RascunhoDaNovaEntrega {
  hidratando: boolean;
  salvando: boolean;
  salvoEm: string | null;
  erro: string | null;
}

/** Percurso: otimização, distância e sede da loja. */
export interface PercursoDaNovaEntrega {
  rotaOtimizada: RotaOtimizadaState | null;
  ordemManual: boolean;
  distanciaManualReal: DistanciaManualReal | null;
  calculandoReal: boolean;
  otimizando: boolean;
  enderecoUnidade: EnderecoUnidade | null;
  carregandoEndereco: boolean;
  otimizar: () => Promise<void>;
}

export interface UseNovaEntregaReturn {
  form: ReturnType<typeof useForm<ParadaFormDataWithCoords>>;
  paradas: Parada[];
  motorista: MotoristaDaNovaEntrega;
  rascunho: RascunhoDaNovaEntrega;
  percurso: PercursoDaNovaEntrega;
  vinculoSelecionado: string;
  dataRota: string;
  setDataRota: (date: string) => void;
  isLoading: boolean;
  retiradasDisponiveis: Parada[];
  paradasStatus: ParadasStatus;
  routeValidation: RouteDraftValidation;
  canGenerateRoute: boolean;
  editingParada: Parada | null;
  toastState: ReturnType<typeof useToast>['toast'];
  showToast: ReturnType<typeof useToast>['showToast'];
  hideToast: () => void;
  setVinculoSelecionado: (id: string) => void;
  onAddParada: (
    data: ParadaFormData,
    vinculoId?: string,
    allowDuplicate?: boolean,
  ) => Promise<boolean>;
  localizarLote: LocalizarLoteFn;
  confirmarLocalLote: ConfirmarLocalLoteFn;
  importParadas: ImportParadasFn;
  startEditParada: (index: number) => void;
  cancelEditParada: () => void;
  removeParada: (index: number) => void;
  moveParadaUp: (index: number) => void;
  moveParadaDown: (index: number) => void;
  reorderParadas: (data: Parada[]) => boolean | void;
  gerarRota: () => Promise<boolean>;
  limparFormulario: () => void;
  findDuplicate: (data: ParadaFormData) => Parada | null;
  userData: ReturnType<typeof useUser>['userData'];
  unidadeNome: string;
}

export function useNovaEntrega(): UseNovaEntregaReturn {
  const { userData } = useUser();
  const { unidadeAtiva, unidadeAtivaData } = useUnidadeAtiva();
  const { toast: toastState, showToast, hideToast } = useToast();
  const [paradas, setParadas] = useState<Parada[]>([]);
  const [vinculoSelecionado, setVinculoSelecionado] = useState('');
  const [editingParadaId, setEditingParadaId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [dataRota, setDataRota] = useState(localToday);

  const form = useForm<ParadaFormDataWithCoords>({
    resolver: zodResolver(paradaSchema),
    defaultValues: {
      tipo: 'entrega',
      endereco: '',
      destinatario: '',
      telefone: '',
      observacoes: '',
      latitude: undefined,
      longitude: undefined,
      precisao: undefined,
    },
    shouldFocusError: true,
  });

  const handleError = useCallback(
    (message: string) => showToast(message, 'error', 5000),
    [showToast],
  );
  const { enderecoUnidade, isLoading: isLoadingEndereco } =
    useEnderecoUnidade(handleError);
  const {
    motoristas,
    motoristaSelecionado,
    setMotoristaSelecionado,
    isLoading: isLoadingMotoristas,
    reload: recarregarMotoristas,
    atualizarEmSilencio: atualizarMotoristas,
  } = useMotoristaSelection(handleError, dataRota);

  const routeOptimization = useRouteOptimization({
    paradas,
    enderecoUnidade,
    showToast,
  });
  const {
    rotaOtimizada,
    setRotaOtimizada,
    ordemManual,
    setOrdemManual,
    isOptimizing,
    resetOptimization,
  } = routeOptimization;

  const {
    distanciaManualReal,
    isCalculandoReal,
    calculationError,
    resetDistanciaReal,
  } = useDistanceCalculation({
    paradas,
    enderecoUnidade,
    rotaOtimizada,
    ordemManual,
  });

  const resetStopForm = useCallback(() => {
    form.reset();
    setVinculoSelecionado('');
    setEditingParadaId(null);
  }, [form]);

  const paradasManagement = useParadasManagement({
    paradas,
    setParadas,
    rotaOtimizada,
    enderecoUnidade,
    unidadeId: unidadeAtiva,
    onOrdemManualChange: setOrdemManual,
    onRotaOtimizadaReset: () => setRotaOtimizada(null),
    onDistanciaManualRealReset: resetDistanciaReal,
    showToast,
    onFormReset: resetStopForm,
  });

  const draftPayload = useMemo(
    () => ({
      paradas,
      motoristaSelecionado,
      dataRota,
      rotaOtimizada,
      ordemManual,
    }),
    [dataRota, motoristaSelecionado, ordemManual, paradas, rotaOtimizada],
  );

  const restoreDraft = useCallback(
    (draft: typeof draftPayload | null) => {
      setParadas(draft?.paradas ?? []);
      setMotoristaSelecionado(draft?.motoristaSelecionado ?? '');
      setDataRota(draft?.dataRota ?? localToday());
      setRotaOtimizada(draft?.rotaOtimizada ?? null);
      setOrdemManual(draft?.ordemManual ?? false);
      resetStopForm();
      resetDistanciaReal();
    },
    [
      resetDistanciaReal,
      resetStopForm,
      setMotoristaSelecionado,
      setOrdemManual,
      setRotaOtimizada,
    ],
  );

  const {
    isHydrating: isDraftHydrating,
    isSaving: isDraftSaving,
    lastSavedAt: draftLastSavedAt,
    saveError: draftSaveError,
    clearDraft,
  } = useNovaEntregaDraft({
    userId: userData?.id ?? null,
    unidadeId: unidadeAtiva,
    payload: draftPayload,
    onRestore: restoreDraft,
  });

  const coreRouteValidation = useMemo(
    () =>
      validarRascunhoRota({
        paradas,
        motoristaId: motoristaSelecionado,
        dataRota,
        enderecoUnidade,
      }),
    [dataRota, enderecoUnidade, motoristaSelecionado, paradas],
  );

  const routeValidation = useMemo((): RouteDraftValidation => {
    const erros = [...coreRouteValidation.erros];
    if (coreRouteValidation.valido) {
      const routeMetrics =
        rotaOtimizada && !ordemManual ? rotaOtimizada : distanciaManualReal;

      if (routeMetrics?.isEstimated) {
        erros.push(
          'O percurso disponível é apenas uma estimativa. Recalcule antes de criar.',
        );
      } else if (isCalculandoReal) {
        erros.push('Aguarde o cálculo da distância e do tempo da rota.');
      } else if (!routeMetrics) {
        erros.push(
          calculationError ||
            'Calcule a distância e o tempo da rota antes de continuar.',
        );
      }
    }

    return {
      ...coreRouteValidation,
      valido: erros.length === 0,
      erros,
    };
  }, [
    calculationError,
    coreRouteValidation,
    distanciaManualReal,
    isCalculandoReal,
    ordemManual,
    rotaOtimizada,
  ]);

  const clearAfterSuccess = useCallback(
    (_rotaId: string) => {
      setParadas([]);
      setMotoristaSelecionado('');
      // A tela continua montada para a próxima rota: sem reler, o motorista
      // que acabou de receber esta seguia com "0 rotas pendentes".
      void atualizarMotoristas();
      setDataRota(localToday());
      resetOptimization();
      resetDistanciaReal();
      resetStopForm();
      clearDraft().catch(() => {
        // O RPC também remove o rascunho; esta chamada é apenas sincronização local.
      });
    },
    [
      atualizarMotoristas,
      clearDraft,
      resetDistanciaReal,
      resetOptimization,
      resetStopForm,
      setMotoristaSelecionado,
    ],
  );

  // O banco recusou o motorista escolhido: a seleção não vale mais e a lista
  // na tela está velha. O recarregamento zera a seleção; limpar aqui cobre o
  // intervalo até a lista nova chegar.
  const aoMotoristaIndisponivel = useCallback(() => {
    setMotoristaSelecionado('');
    void recarregarMotoristas();
  }, [recarregarMotoristas, setMotoristaSelecionado]);

  const { gerarRota } = useRouteCreation({
    paradas,
    enderecoUnidade,
    rotaOtimizada,
    distanciaManualReal,
    ordemManual,
    motoristaSelecionado,
    unidadeAtiva,
    unidadeNome: unidadeAtivaData?.nome || 'Base',
    dataRota,
    isLoading: routeLoading || paradasManagement.isLoading,
    setIsLoading: setRouteLoading,
    showToast,
    onSuccess: clearAfterSuccess,
    onMotoristaIndisponivel: aoMotoristaIndisponivel,
  });

  const onAddParada = useCallback(
    (data: ParadaFormData, vinculoId?: string, allowDuplicate = false) =>
      paradasManagement.onAddParada(
        data,
        vinculoId,
        editingParadaId ?? undefined,
        allowDuplicate,
      ),
    [editingParadaId, paradasManagement],
  );

  const startEditParada = useCallback(
    (index: number) => {
      const parada = paradas[index];
      if (!parada) return;
      setEditingParadaId(parada.id);
      setVinculoSelecionado(parada.vinculo_parada_id ?? '');
      form.reset({
        tipo: parada.tipo,
        endereco: parada.endereco,
        destinatario: parada.destinatario,
        telefone: parada.telefone,
        observacoes: parada.observacoes ?? '',
        latitude: parada.latitude,
        longitude: parada.longitude,
      });
    },
    [form, paradas],
  );

  const cancelEditParada = useCallback(() => resetStopForm(), [resetStopForm]);

  const otimizarRota = useCallback(async () => {
    const reordered = await routeOptimization.otimizarRota();
    if (reordered) setParadas(reordered);
  }, [routeOptimization]);

  const limparFormulario = useCallback(() => {
    const motoristaAnterior = motoristaSelecionado;
    const dataAnterior = dataRota;
    const rotaAnterior = rotaOtimizada;
    const ordemManualAnterior = ordemManual;
    paradasManagement.clearParadas(() => {
      setMotoristaSelecionado(motoristaAnterior);
      setDataRota(dataAnterior);
      setRotaOtimizada(rotaAnterior);
      setOrdemManual(ordemManualAnterior);
    });
    setMotoristaSelecionado('');
    setDataRota(localToday());
    resetStopForm();
  }, [
    dataRota,
    motoristaSelecionado,
    ordemManual,
    paradasManagement,
    resetStopForm,
    rotaOtimizada,
    setMotoristaSelecionado,
    setOrdemManual,
    setRotaOtimizada,
  ]);

  const findDuplicate = useCallback(
    (data: ParadaFormData) =>
      encontrarParadaDuplicada(paradas, data, editingParadaId ?? undefined),
    [editingParadaId, paradas],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || paradas.length === 0) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [paradas.length]);

  useEffect(() => {
    if (
      isLoadingMotoristas ||
      !motoristaSelecionado ||
      motoristas.some((motorista) => motorista.id === motoristaSelecionado)
    ) {
      return;
    }

    setMotoristaSelecionado('');
    showToast(
      'O motorista salvo no rascunho não está mais disponível nesta unidade.',
      'info',
      5000,
    );
  }, [
    isLoadingMotoristas,
    motoristaSelecionado,
    motoristas,
    setMotoristaSelecionado,
    showToast,
  ]);

  const unidadeNome = unidadeAtivaData?.nome || userData?.unidades?.nome || '';
  const editingParada =
    paradas.find((parada) => parada.id === editingParadaId) ?? null;
  const isLoading = routeLoading || paradasManagement.isLoading;
  const canGenerateRoute =
    routeValidation.valido && !isLoading && !isDraftHydrating;

  return {
    form,
    paradas,
    motorista: {
      lista: motoristas,
      selecionado: motoristaSelecionado,
      carregando: isLoadingMotoristas,
      selecionar: setMotoristaSelecionado,
    },
    rascunho: {
      hidratando: isDraftHydrating,
      salvando: isDraftSaving,
      salvoEm: draftLastSavedAt,
      erro: draftSaveError,
    },
    percurso: {
      rotaOtimizada,
      ordemManual,
      distanciaManualReal,
      calculandoReal: isCalculandoReal,
      otimizando: isOptimizing,
      enderecoUnidade,
      carregandoEndereco: isLoadingEndereco,
      otimizar: otimizarRota,
    },
    vinculoSelecionado,
    dataRota,
    setDataRota,
    isLoading,
    retiradasDisponiveis: paradasManagement.retiradasDisponiveis,
    paradasStatus: paradasManagement.paradasStatus,
    routeValidation,
    canGenerateRoute,
    editingParada,
    toastState,
    showToast,
    hideToast,
    setVinculoSelecionado,
    onAddParada,
    localizarLote: paradasManagement.localizarLote,
    confirmarLocalLote: paradasManagement.confirmarLocalLote,
    importParadas: paradasManagement.importParadas,
    startEditParada,
    cancelEditParada,
    removeParada: paradasManagement.removeParada,
    moveParadaUp: paradasManagement.moveParadaUp,
    moveParadaDown: paradasManagement.moveParadaDown,
    reorderParadas: paradasManagement.reorderParadas,
    gerarRota,
    limparFormulario,
    findDuplicate,
    userData,
    unidadeNome,
  };
}
