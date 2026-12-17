/**
 * useEditStopForm - Hook para gerenciamento do formulário de editar parada
 *
 * Encapsula:
 * - Formulário (react-hook-form + Zod: `paradaModalSchema`)
 * - Inicialização com dados da parada
 * - Detecção de mudança de endereço (para feedback visual)
 * - Confirmação ao trocar o tipo quando isso solta um vínculo retirada -> entrega
 * - Lógica de salvamento com geocoding, update e notificação
 * - Recálculo de rota apenas se coordenadas realmente mudaram
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';

import { getErrorMessage } from '@/lib/errorMapping';
import { marcarOtimizacaoAlterada } from '@/lib/gestor/otimizacaoRota';
import { STATUS_PARADA_ALTERAVEL } from '@/lib/gestor/paradaEditavel';
import {
  avisoPerdaDeVinculoAoEditarTipo,
  entregasQueDependemDe,
} from '@/lib/gestor/vinculoParada';
import { MENSAGEM_CONFIRMAR_LOCAL } from '@/lib/locais/localDaParada';
import { logger } from '@/lib/logger';
import { photonService } from '@/lib/photon';
import { logParadaAction } from '@/lib/queries/logs';
import {
  recalcularRota,
  notificarMotoristaRotaEditada,
} from '@/lib/routeUtils';
import {
  paradaModalSchema,
  type ParadaModalFormData,
} from '@/lib/schemas/parada';
import { supabase } from '@/lib/supabase';

import { useCamposEnderecoParada } from './useCamposEnderecoParada';

import type { Parada } from './types';

interface EnderecoUnidade {
  latitude: number;
  longitude: number;
}

export interface UseEditStopFormParams {
  visible: boolean;
  parada: Parada | null;
  rotaId: string;
  enderecoUnidade: EnderecoUnidade | null;
  allParadas: Parada[];
  onSave: (result: {
    routeRecalculationFailed: boolean;
    /** Só presente (true) quando o vínculo das entregas dependentes não foi solto. */
    vinculoNaoDesfeito?: boolean;
  }) => void;
  /** O banco mostrou que a tela estava velha (parada já finalizada): recarregue. */
  onDesatualizada?: () => void;
  usuarioId?: string;
  motoristaId?: string | null;
  /** Loja da rota: memória de locais confirmados. Vazio = sem memória. */
  unidadeId?: string;
}

const MENSAGEM_SEM_COORDENADAS =
  'Não foi possível encontrar as coordenadas do endereço';

const VALORES_VAZIOS: ParadaModalFormData = {
  endereco: '',
  tipo: 'entrega',
  destinatario: '',
  telefone: '',
  observacoes: '',
  latitude: undefined,
  longitude: undefined,
  precisao: undefined,
};

/**
 * A parada guardada não traz precisão: sem ela, nada é exigido (o ponto já
 * está em uso), e o `Ajustar no mapa` segue disponível pela coordenada.
 */
function valoresDaParada(parada: Parada | null): ParadaModalFormData {
  if (!parada) return VALORES_VAZIOS;
  return {
    endereco: parada.endereco || '',
    tipo: parada.tipo,
    destinatario: parada.destinatario || '',
    telefone: parada.telefone || '',
    observacoes: parada.observacoes || '',
    latitude: parada.latitude ?? undefined,
    longitude: parada.longitude ?? undefined,
    precisao: undefined,
  };
}

/**
 * O banco guarda campo de texto vazio como `null`; o formulário o normaliza
 * para `''`. Comparar os dois com `!==` dava "mudou" em campo intocado.
 */
function mudou(
  novo: string | null | undefined,
  antigo: string | null | undefined,
): boolean {
  return (novo ?? '') !== (antigo ?? '');
}

/** Campos citados ao motorista, na ordem em que aparecem na mensagem. */
const ROTULOS_CAMPOS_EDITADOS = [
  ['endereco', 'endereço'],
  ['destinatario', 'destinatário'],
  ['telefone', 'telefone'],
  ['observacoes', 'observações'],
  ['tipo', 'tipo'],
] as const;

function coordenadaValida(valor: number | undefined): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor);
}

export function useEditStopForm({
  visible,
  parada,
  rotaId,
  enderecoUnidade,
  allParadas,
  onSave,
  onDesatualizada,
  usuarioId,
  motoristaId,
  unidadeId = '',
}: UseEditStopFormParams) {
  const form = useForm<ParadaModalFormData>({
    resolver: zodResolver(paradaModalSchema),
    defaultValues: valoresDaParada(parada),
  });
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    setError: setFieldError,
    clearErrors,
    watch,
    formState: { errors, isSubmitted },
  } = form;

  // UI state (erro geral: parada finalizada, falha do servidor; os de campo
  // vêm do Zod)
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Trocar o tipo desfaz vínculo retirada -> entrega: o gestor confirma antes.
  const [confirmacaoVinculo, setConfirmacaoVinculo] = useState<string | null>(
    null,
  );

  // Initialize form with parada data when modal opens
  useEffect(() => {
    if (visible && parada) {
      reset(valoresDaParada(parada));
      setError(null);
      setConfirmacaoVinculo(null);
    }
  }, [visible, parada, reset]);

  const endereco = watch('endereco');
  const latitude = watch('latitude');
  const longitude = watch('longitude');
  const precisao = watch('precisao');
  const destinatario = watch('destinatario');
  const telefone = watch('telefone');
  const observacoes = watch('observacoes');

  // Check if form has details filled
  const hasDetails = !!(destinatario || telefone || observacoes);

  // Check if coordinates changed (for UI feedback - shows recalculation warning)
  const coordinatesChanged = parada
    ? (latitude ?? null) !== parada.latitude ||
      (longitude ?? null) !== parada.longitude
    : false;

  const coordenadas = useMemo(
    () =>
      coordenadaValida(latitude) && coordenadaValida(longitude)
        ? { latitude, longitude }
        : undefined,
    [latitude, longitude],
  );

  // Seleção do autocomplete e máscara do telefone: iguais às do adicionar.
  const { handleAddressSelect, handlePhoneChange, local } =
    useCamposEnderecoParada(
      { setValue, clearErrors, isSubmitted, unidadeId },
      () => setError(null),
    );

  // Handle address text change (manual typing). Outro texto invalida as
  // coordenadas (senão o endereço novo seria gravado com o ponto do antigo); o
  // salvar geocodifica. Voltar ao texto original restaura o ponto original.
  const handleAddressChange = useCallback(
    (text: string) => {
      setValue('endereco', text, { shouldValidate: isSubmitted });
      setError(null);
      // A precisão era da sugestão ou do ponto confirmado; o original não tem.
      setValue('precisao', undefined);
      if (parada && text === parada.endereco) {
        setValue('latitude', parada.latitude ?? undefined);
        setValue('longitude', parada.longitude ?? undefined);
      } else {
        setValue('latitude', undefined);
        setValue('longitude', undefined);
      }
    },
    [setValue, isSubmitted, parada],
  );

  // Save changes
  const salvar = useCallback(
    async (valores: ParadaModalFormData, vinculoConfirmado: boolean) => {
      if (!parada || !rotaId) return;

      const { endereco: enderecoNovo, tipo } = valores;
      const destinatarioNovo = valores.destinatario ?? '';
      const telefoneNovo = valores.telefone ?? '';
      const observacoesNovas = valores.observacoes ?? '';

      // Trocar o tipo solta o vínculo (da retirada para as entregas dela, ou da
      // entrega para a retirada). O banco não avisa: pede confirmação antes.
      const avisoVinculo = avisoPerdaDeVinculoAoEditarTipo(
        allParadas,
        parada,
        tipo,
      );
      if (avisoVinculo && !vinculoConfirmado) {
        setConfirmacaoVinculo(avisoVinculo);
        return;
      }
      const soltarProprioVinculo =
        tipo === 'retirada' && !!parada.vinculo_parada_id;
      const dependentes =
        parada.tipo === 'retirada' && tipo === 'entrega'
          ? entregasQueDependemDe(allParadas, parada.id)
          : [];

      try {
        setIsSaving(true);
        setError(null);

        // Endereço trocado sem coordenadas (digitado, sem escolher sugestão):
        // geocodifica. Endereço igual ao original mantém o ponto que a parada
        // já tem, mesmo que seja nulo.
        const finalLatitude = valores.latitude;
        const finalLongitude = valores.longitude;

        if (
          enderecoNovo !== parada.endereco &&
          (!coordenadaValida(finalLatitude) ||
            !coordenadaValida(finalLongitude))
        ) {
          // O Photon acha no máximo a rua, não a porta: o ponto vai para o
          // formulário como aproximado e o salvar para aqui até o gestor
          // confirmar no mapa.
          const geocoded = await photonService.geocodeAddress(enderecoNovo);
          if (geocoded?.coordenadas) {
            setValue('latitude', geocoded.coordenadas.latitude);
            setValue('longitude', geocoded.coordenadas.longitude);
            setValue('precisao', 'aproximada');
            setFieldError('endereco', {
              type: 'custom',
              message: MENSAGEM_CONFIRMAR_LOCAL,
            });
          } else {
            setFieldError('endereco', {
              type: 'custom',
              message: MENSAGEM_SEM_COORDENADAS,
            });
          }
          return;
        }

        // Check if coordinates actually changed (more accurate than text comparison)
        const coordinatesChanged =
          (finalLatitude ?? null) !== parada.latitude ||
          (finalLongitude ?? null) !== parada.longitude;

        // Update parada in database. Condicionado a `pendente` e conferindo as
        // linhas afetadas: a tela pode estar velha (o motorista concluiu a
        // parada), e UPDATE de zero linhas não é sucesso. A trava de verdade é o
        // gatilho da Migration 53 (PARADA_CONCLUIDA_IMUTAVEL), que vale para
        // qualquer cliente.
        const { data: atualizadas, error: updateError } = await supabase
          .from('paradas')
          .update({
            endereco: enderecoNovo,
            latitude: finalLatitude ?? null,
            longitude: finalLongitude ?? null,
            destinatario: destinatarioNovo || null,
            telefone: telefoneNovo || null,
            observacoes: observacoesNovas || null,
            tipo,
            ...(soltarProprioVinculo ? { vinculo_parada_id: null } : {}),
          })
          .eq('id', parada.id)
          .eq('status', STATUS_PARADA_ALTERAVEL)
          .select('id');

        if (updateError) {
          const conhecido = getErrorMessage(updateError);
          if (
            conhecido.code === 'STOP_COMPLETED_LOCKED' ||
            conhecido.code === 'STOP_ALREADY_DONE'
          ) {
            setError(conhecido.message);
            onDesatualizada?.();
            return;
          }
          throw updateError;
        }

        if (!atualizadas || atualizadas.length === 0) {
          setError(
            'Esta parada não pode mais ser editada: o motorista já a iniciou ou finalizou, ou ela não existe mais. A tela foi atualizada.',
          );
          onDesatualizada?.();
          return;
        }

        // A retirada virou entrega: as entregas que dependiam dela perdem o
        // vínculo (confirmado acima), num UPDATE só (com `in`). Ele não é atômico com
        // o UPDATE do tipo (seria preciso uma RPC): se falhar, ou não afetar
        // linha nenhuma (RLS), o vínculo ficaria apontando para uma entrega, e
        // o gestor não pode ver só sucesso. A edição vale; o aviso segue em
        // onSave e vira toast.
        let vinculoNaoDesfeito = false;
        if (dependentes.length > 0) {
          const { data: soltas, error: vinculoError } = await supabase
            .from('paradas')
            .update({ vinculo_parada_id: null })
            .in(
              'id',
              dependentes.map((d) => d.id),
            )
            .select('id');
          if (vinculoError || !soltas || soltas.length === 0) {
            vinculoNaoDesfeito = true;
            logger.error(
              'Falha ao soltar o vínculo das entregas',
              vinculoError ?? new Error('UPDATE sem linhas afetadas'),
            );
          }
        }

        // Mudar o local ou o tipo desfaz a otimização, como reordenar. Só
        // destinatário, telefone ou observações não mexem no trajeto.
        if (coordinatesChanged || tipo !== parada.tipo) {
          await marcarOtimizacaoAlterada(rotaId);
        }

        // Only recalculate route if coordinates ACTUALLY changed
        let recalcFailed = false;
        if (coordinatesChanged) {
          const updatedParadas = allParadas.map((p) =>
            p.id === parada.id
              ? {
                  ...p,
                  latitude: finalLatitude ?? null,
                  longitude: finalLongitude ?? null,
                }
              : p,
          );

          const recalcResult = await recalcularRota(
            rotaId,
            updatedParadas,
            enderecoUnidade,
          );
          recalcFailed = !recalcResult.success;
          if (recalcFailed) {
            logger.warn(
              'Recálculo de rota falhou após editar parada:',
              recalcResult.error,
            );
          }
        }

        // Uma só conta de "o que mudou" para o log e para o aviso ao motorista.
        const camposAlterados = {
          endereco: mudou(enderecoNovo, parada.endereco),
          destinatario: mudou(destinatarioNovo, parada.destinatario),
          telefone: mudou(telefoneNovo, parada.telefone),
          observacoes: mudou(observacoesNovas, parada.observacoes),
          tipo: tipo !== parada.tipo,
        };

        // Log the edit
        if (usuarioId) {
          await logParadaAction(
            usuarioId,
            parada.id,
            rotaId,
            'parada_editada',
            {
              campos_alterados: camposAlterados,
              coordenadas_alteradas: coordinatesChanged,
            },
          );
        }

        // Notify motorista about the edit (if assigned)
        if (motoristaId) {
          const camposEditados = ROTULOS_CAMPOS_EDITADOS.filter(
            ([campo]) => camposAlterados[campo],
          ).map(([, rotulo]) => rotulo);

          const mensagem =
            camposEditados.length > 0
              ? `Alterações: ${camposEditados.join(', ')}`
              : 'Uma parada da sua rota foi editada';

          await notificarMotoristaRotaEditada({
            rotaId,
            motoristaId,
            tipo: 'rota_parada_editada',
            titulo: '✏️ Parada editada',
            mensagem,
            paradaId: parada.id,
          });
        }

        onSave({
          routeRecalculationFailed: recalcFailed,
          ...(vinculoNaoDesfeito ? { vinculoNaoDesfeito: true } : {}),
        });
      } catch (err) {
        logger.error('Erro ao salvar parada:', err);
        setError('Erro ao salvar parada. Tente novamente.');
      } finally {
        setIsSaving(false);
      }
    },
    [
      parada,
      rotaId,
      setValue,
      setFieldError,
      enderecoUnidade,
      allParadas,
      usuarioId,
      motoristaId,
      onSave,
      onDesatualizada,
    ],
  );

  const handleSave = useCallback(
    () => handleSubmit((valores) => salvar(valores, false))(),
    [handleSubmit, salvar],
  );

  const confirmarSalvarComVinculo = useCallback(() => {
    setConfirmacaoVinculo(null);
    return handleSubmit((valores) => salvar(valores, true))();
  }, [handleSubmit, salvar]);

  const cancelarConfirmacaoVinculo = useCallback(() => {
    setConfirmacaoVinculo(null);
  }, []);

  return {
    // Formulário (Controller nos modais)
    form,
    control,
    errors,
    endereco,

    // Handlers
    handleAddressSelect,
    handleAddressChange,
    handlePhoneChange,
    handleSave,
    confirmarSalvarComVinculo,
    cancelarConfirmacaoVinculo,

    // Derived state
    coordinatesChanged,
    hasDetails,
    precisao,
    coordenadas,

    // Janela "Confirmar local"
    local,

    // UI state
    isSaving,
    error,
    confirmacaoVinculo,
  };
}
