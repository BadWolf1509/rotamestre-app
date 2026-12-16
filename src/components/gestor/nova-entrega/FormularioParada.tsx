/**
 * FormularioParada - Memoized form component for adding stops
 *
 * Extracted from nova-entrega.tsx to reduce file size.
 * Handles: tipo selection, vinculo, address autocomplete, destinatario, telefone, observacoes
 */

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import {
  Controller,
  Control,
  FieldErrors,
  UseFormWatch,
  UseFormHandleSubmit,
  useWatch,
} from 'react-hook-form';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
} from 'react-native';

import { AddressAutocomplete } from '@/components/AddressAutocomplete';
import { LocalDaParada } from '@/components/locais/LocalDaParada';
import { useLocalDaParada } from '@/hooks/locais/useLocalDaParada';
import { useResponsive } from '@/hooks/useResponsive';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import { maskPhone } from '@/lib/phone';
import type { Coordenadas } from '@/types/endereco';
import { useUnistyles } from '@/utils/styles';

import { novaEntregaStyles as styles } from './styles';

import type { Parada, ParadaFormData, ParadaFormDataWithCoords } from './types';

export interface FormularioParadaProps {
  control: Control<ParadaFormDataWithCoords>;
  errors: FieldErrors<ParadaFormDataWithCoords>;
  setValue: (
    name: 'latitude' | 'longitude' | 'precisao',
    value: number | PrecisaoDoLocal | undefined,
  ) => void;
  /** Estreito de propósito: só o erro de endereço é limpo por aqui. */
  clearErrors: (name: 'endereco') => void;
  handleSubmit: UseFormHandleSubmit<ParadaFormDataWithCoords>;
  watch: UseFormWatch<ParadaFormDataWithCoords>;
  onAddParada: (data: ParadaFormData, vinculoId?: string) => void;
  isLoading: boolean;
  retiradasDisponiveis: Parada[];
  vinculoSelecionado: string;
  setVinculoSelecionado: (id: string) => void;
  /** Coordenadas da unidade para priorizar resultados próximos */
  locationBias?: Coordenadas;
  /**
   * Loja ativa: memória de locais confirmados no autocomplete e destino do
   * ponto confirmado no mapa. Vazio/nulo (ainda carregando) = sem memória.
   */
  unidadeId?: string | null;
  /** Whether the current address has valid coordinates */
  hasValidCoordinates?: boolean;
  isEditing?: boolean;
  onCancelEdit?: () => void;
}

export const FormularioParada = memo(function FormularioParada({
  control,
  errors,
  setValue,
  clearErrors,
  handleSubmit,
  watch,
  onAddParada,
  isLoading,
  retiradasDisponiveis,
  vinculoSelecionado,
  setVinculoSelecionado,
  locationBias,
  unidadeId = null,
  hasValidCoordinates = false,
  isEditing = false,
  onCancelEdit,
}: FormularioParadaProps) {
  const { theme } = useUnistyles();
  const { isDesktop, isTablet, isMobile } = useResponsive();
  const tipoAtual = watch('tipo');
  // `useWatch` assina ESTE componente (memo): `watch` só re-renderiza quem
  // chamou o `useForm`, e as props iguais barrariam a atualização aqui.
  const [endereco, latitude, longitude, precisao] = useWatch({
    control,
    name: ['endereco', 'latitude', 'longitude', 'precisao'],
  });
  const coordenadas =
    latitude != null && longitude != null ? { latitude, longitude } : undefined;
  const local = useLocalDaParada({ unidadeId, setValue, clearErrors });
  // "Validado" é o selo do pino exato (ou de precisão desconhecida, como a
  // parada em edição). Aproximado e confirmado têm o próprio sinal no
  // `LocalDaParada`: dois selos no mesmo campo diriam coisas diferentes.
  const mostrarValidado =
    hasValidCoordinates &&
    precisao !== 'aproximada' &&
    precisao !== 'confirmada';

  return (
    <View
      style={[
        styles.form,
        isDesktop && styles.formDesktop,
        isTablet && styles.formTablet,
        isMobile && styles.formMobileInner,
      ]}
    >
      {/* Título só aparece em tablet - desktop usa header do DesktopCard, mobile usa MobileCard */}
      {isTablet && <Text style={styles.sectionTitle}>Adicionar Parada</Text>}

      <Controller
        control={control}
        name="tipo"
        render={({ field: { onChange, value } }) => (
          <View
            style={[styles.radioGroup, isDesktop && styles.radioGroupDesktop]}
          >
            <TouchableOpacity
              style={[
                styles.radioButton,
                isDesktop && styles.radioButtonDesktop,
                value === 'entrega' && styles.radioButtonActive,
              ]}
              onPress={() => onChange('entrega')}
              accessibilityLabel="Selecionar tipo entrega"
              accessibilityRole="radio"
              accessibilityState={{ checked: value === 'entrega' }}
            >
              <Ionicons
                name={
                  value === 'entrega' ? 'checkmark-circle' : 'arrow-down-circle'
                }
                size={isDesktop ? 16 : 18}
                color={
                  value === 'entrega'
                    ? theme.colors.white
                    : theme.colors.textSecondary
                }
                style={styles.radioIcon}
              />
              <Text
                style={[
                  styles.radioText,
                  isDesktop && styles.radioTextDesktop,
                  value === 'entrega' && styles.radioTextActive,
                ]}
              >
                Entrega
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.radioButton,
                isDesktop && styles.radioButtonDesktop,
                value === 'retirada' && styles.radioButtonRetiradaActive,
              ]}
              onPress={() => {
                onChange('retirada');
                setVinculoSelecionado('');
              }}
              accessibilityLabel="Selecionar tipo retirada"
              accessibilityRole="radio"
              accessibilityState={{ checked: value === 'retirada' }}
            >
              <Ionicons
                name={
                  value === 'retirada' ? 'checkmark-circle' : 'arrow-up-circle'
                }
                size={isDesktop ? 16 : 18}
                color={
                  value === 'retirada'
                    ? theme.colors.onWarning
                    : theme.colors.textSecondary
                }
                style={styles.radioIcon}
              />
              <Text
                style={[
                  styles.radioText,
                  isDesktop && styles.radioTextDesktop,
                  value === 'retirada' && styles.radioTextRetiradaActive,
                ]}
              >
                Retirada
              </Text>
            </TouchableOpacity>
          </View>
        )}
      />

      {/* Seletor de Vínculo */}
      {tipoAtual === 'entrega' && retiradasDisponiveis.length > 0 && (
        <View
          style={[
            styles.vinculoSection,
            isDesktop && styles.vinculoSectionDesktop,
          ]}
        >
          <Text
            style={[
              styles.vinculoLabel,
              isDesktop && styles.vinculoLabelDesktop,
            ]}
          >
            Vincular a uma retirada? (equipamento locado)
          </Text>
          <Text
            style={[styles.vinculoHint, isDesktop && styles.vinculoHintDesktop]}
          >
            Se esta entrega usa equipamento que será retirado de outro cliente,
            selecione a retirada correspondente
          </Text>
          <View
            style={[
              styles.vinculoOptions,
              isDesktop && styles.vinculoOptionsDesktop,
            ]}
          >
            <TouchableOpacity
              style={[
                styles.vinculoOption,
                isDesktop && styles.vinculoOptionDesktop,
                !vinculoSelecionado && styles.vinculoOptionActive,
              ]}
              onPress={() => setVinculoSelecionado('')}
              accessibilityLabel="Sem vínculo a retirada"
              accessibilityRole="radio"
              accessibilityState={{ checked: !vinculoSelecionado }}
            >
              <Text
                style={[
                  styles.vinculoOptionText,
                  isDesktop && styles.vinculoOptionTextDesktop,
                  !vinculoSelecionado && styles.vinculoOptionTextActive,
                ]}
              >
                Sem vínculo
              </Text>
            </TouchableOpacity>
            {retiradasDisponiveis.map((retirada) => {
              const isSelected = vinculoSelecionado === retirada.id;
              const retiradaNome =
                retirada.destinatario || retirada.endereco.substring(0, 30);
              return (
                <TouchableOpacity
                  key={retirada.id}
                  style={[
                    styles.vinculoOption,
                    isDesktop && styles.vinculoOptionDesktop,
                    isSelected && styles.vinculoOptionActive,
                  ]}
                  onPress={() => setVinculoSelecionado(retirada.id)}
                  accessibilityLabel={`Vincular a retirada: ${retiradaNome}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSelected }}
                >
                  <Text
                    style={[
                      styles.vinculoOptionText,
                      isDesktop && styles.vinculoOptionTextDesktop,
                      isSelected && styles.vinculoOptionTextActive,
                    ]}
                    numberOfLines={2}
                  >
                    {retiradaNome}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Endereço com badge de validação */}
      <View style={styles.fieldWithLabel}>
        <View style={styles.labelRow}>
          <Text
            style={[styles.fieldLabel, isDesktop && styles.fieldLabelDesktop]}
          >
            Endereço *
          </Text>
          {mostrarValidado && (
            <View
              style={[
                styles.validatedBadge,
                isDesktop && styles.validatedBadgeDesktop,
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={isDesktop ? 14 : 16}
                color={theme.colors.success}
              />
              <Text
                style={[
                  styles.validatedText,
                  isDesktop && styles.validatedTextDesktop,
                ]}
              >
                Validado
              </Text>
            </View>
          )}
        </View>
        <Controller
          control={control}
          name="endereco"
          render={({ field: { onChange, ref, value } }) => (
            <AddressAutocomplete
              value={value || ''}
              onChangeText={(text) => {
                if (text !== value) {
                  setValue('latitude', undefined);
                  setValue('longitude', undefined);
                  setValue('precisao', undefined);
                }
                onChange(text);
              }}
              onSelectAddress={(
                address,
                _placeId,
                coordinates,
                _dadosDoEndereco,
                precisaoRecebida,
              ) => {
                // O erro do schema mora em `endereco` (superRefine com
                // path: ['endereco'] em src/hooks/useNovaEntrega.ts), mas quem
                // o causa é a ausência de lat/long. `setValue` sem opções não
                // revalida, e a revalidação assíncrona do `onChange` perde a
                // corrida — o erro ficava preso ao lado do badge verde
                // "Validado", mandando o gestor refazer o que acabara de
                // fazer. Limpar explicitamente é o único caminho determinístico
                // aqui; se o endereço ainda for inválido por outro motivo, o
                // próximo submit reintroduz o erro.
                if (coordinates) {
                  setValue('latitude', coordinates.latitude);
                  setValue('longitude', coordinates.longitude);
                  setValue('precisao', precisaoRecebida);
                }
                onChange(address);
                if (coordinates) {
                  clearErrors('endereco');
                }
              }}
              error={errors.endereco?.message}
              multiline
              locationBias={locationBias}
              unidadeId={unidadeId ?? undefined}
              required
              inputRef={ref}
            />
          )}
        />
        <LocalDaParada
          precisao={precisao}
          endereco={endereco ?? ''}
          coordenadas={coordenadas}
          local={local}
        />
      </View>

      <Controller
        control={control}
        name="destinatario"
        render={({ field: { onBlur, onChange, ref, value } }) => (
          <>
            <Text
              style={[styles.fieldLabel, isDesktop && styles.fieldLabelDesktop]}
            >
              Destinatário *
            </Text>
            <TextInput
              style={[
                styles.input,
                isDesktop && styles.inputDesktop,
                errors.destinatario && styles.inputError,
              ]}
              placeholder="Nome do destinatário"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              ref={ref}
              accessibilityLabel="Campo de nome do destinatário"
              accessibilityHint="Digite o nome completo do destinatário"
            />
            {errors.destinatario && (
              <Text
                style={[styles.errorText, isDesktop && styles.errorTextDesktop]}
                accessibilityLiveRegion="assertive"
              >
                {errors.destinatario.message}
              </Text>
            )}
          </>
        )}
      />

      <Controller
        control={control}
        name="telefone"
        render={({ field: { onBlur, onChange, ref, value } }) => (
          <>
            <Text
              style={[styles.fieldLabel, isDesktop && styles.fieldLabelDesktop]}
            >
              Telefone *
            </Text>
            <TextInput
              style={[
                styles.input,
                isDesktop && styles.inputDesktop,
                errors.telefone && styles.inputError,
              ]}
              placeholder="(00) 00000-0000"
              placeholderTextColor={theme.colors.gray400}
              value={value}
              onChangeText={(text) => onChange(maskPhone(text))}
              onBlur={onBlur}
              ref={ref}
              keyboardType="phone-pad"
              maxLength={15}
              accessibilityLabel="Campo de telefone do destinatário"
              accessibilityHint="Digite o telefone do destinatário com DDD"
            />
            {errors.telefone && (
              <Text
                style={[styles.errorText, isDesktop && styles.errorTextDesktop]}
                accessibilityLiveRegion="assertive"
              >
                {errors.telefone.message}
              </Text>
            )}
          </>
        )}
      />

      <Controller
        control={control}
        name="observacoes"
        render={({ field: { onBlur, onChange, ref, value } }) => (
          <>
            <Text
              style={[styles.fieldLabel, isDesktop && styles.fieldLabelDesktop]}
            >
              Observações
            </Text>
            <TextInput
              style={[
                styles.input,
                isDesktop && styles.inputDesktop,
                styles.textArea,
                isDesktop && styles.textAreaDesktop,
              ]}
              placeholder="Observações (opcional)"
              placeholderTextColor={theme.colors.gray400}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              ref={ref}
              multiline
              numberOfLines={3}
              maxLength={300}
              accessibilityLabel="Campo de observações"
              accessibilityHint="Digite observações adicionais sobre a entrega (máximo 300 caracteres)"
            />
            <Text style={styles.characterCount}>
              {(value || '').length}/300
            </Text>
          </>
        )}
      />

      {isEditing && onCancelEdit && (
        <TouchableOpacity
          style={styles.cancelEditButton}
          onPress={onCancelEdit}
          accessibilityLabel="Cancelar edição da parada"
          accessibilityRole="button"
        >
          <Text style={styles.cancelEditButtonText}>Cancelar edição</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[styles.addButton, isDesktop && styles.addButtonDesktop]}
        onPress={() =>
          handleSubmit((data: ParadaFormData) => {
            onAddParada(data, vinculoSelecionado || undefined);
          })()
        }
        disabled={isLoading}
        accessibilityLabel={
          isEditing ? 'Salvar alterações da parada' : 'Adicionar parada à lista'
        }
        accessibilityRole="button"
        accessibilityState={{ disabled: isLoading }}
      >
        {isLoading ? (
          <ActivityIndicator color={theme.colors.white} />
        ) : (
          <Text
            style={[
              styles.addButtonText,
              isDesktop && styles.addButtonTextDesktop,
            ]}
          >
            {isEditing ? 'Salvar alterações' : '+ Adicionar Parada'}
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
});
