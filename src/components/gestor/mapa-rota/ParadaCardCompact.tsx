/**
 * ParadaCardCompact - Card compacto de parada para melhor densidade de informação
 * Layout otimizado: Header com endereço completo, Body com detalhes de contato
 */

import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, Platform } from 'react-native';

import { StatusBadge } from '@/components/StatusBadge';
import {
  STOP_STATUS_CONFIG,
  propsDoStatusBadgeDaParada,
  type StatusColorKey,
} from '@/constants/statusConfig';
import { useSignedUrl } from '@/hooks/storage/useSignedUrl';
import { podeAlterarParada } from '@/lib/gestor/paradaEditavel';
import { logger } from '@/lib/logger';
import { telefoneInternacional } from '@/lib/phone';
import { withOpacity } from '@/utils/color';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

import type { Parada } from './types';

/** Cores de status claras demais para o número branco do círculo da ordem. */
const COR_CLARA_DO_CIRCULO: ReadonlySet<StatusColorKey> = new Set([
  'warning',
  'success',
  'info',
]);

interface ParadaCardCompactProps {
  parada: Parada;
  index: number;
  onImagePress: (url: string) => void;
  selected?: boolean;
  onPress?: (id: string) => void;
  /** Status da rota (para controlar exibição de ações de edição) */
  rotaStatus?: string;
  /** Callback para remover a parada */
  onRemove?: (parada: Parada) => void;
  /** Callback para editar a parada */
  onEdit?: (parada: Parada) => void;
}

export const ParadaCardCompact = React.memo<ParadaCardCompactProps>(
  ({
    parada,
    index: _index,
    onImagePress,
    selected,
    onPress,
    rotaStatus,
    onRemove,
    onEdit,
  }) => {
    const { theme } = useUnistyles();
    const [imageError, setImageError] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const { url: fotoUrl } = useSignedUrl(parada.foto_url);

    useEffect(() => {
      setImageError(false);
    }, [fotoUrl]);

    const handlePhonePress = useCallback(() => {
      if (parada.telefone) {
        const phoneNumber = parada.telefone.replace(/\D/g, '');
        // `openURL` rejeita quando não há app para o esquema. Sem tratamento, o
        // toque não faz nada e não deixa rastro de por quê.
        Linking.openURL(`tel:${phoneNumber}`).catch((erro) => {
          logger.warn('[ParadaCardCompact] Falha ao abrir o discador', erro);
        });
      }
    }, [parada.telefone]);

    const handleWhatsAppPress = useCallback(() => {
      const formattedPhone = telefoneInternacional(parada.telefone);
      if (formattedPhone) {
        Linking.openURL(`https://wa.me/${formattedPhone}`).catch((erro) => {
          logger.warn('[ParadaCardCompact] Falha ao abrir o WhatsApp', erro);
        });
      }
    }, [parada.telefone]);

    const handleCardPress = useCallback(() => {
      onPress?.(parada.id);
      setExpanded((prev) => !prev);
    }, [onPress, parada.id]);

    // Rótulo, ícone e cor do status vêm da config central (nada de abreviação)
    const status =
      STOP_STATUS_CONFIG[parada.status as keyof typeof STOP_STATUS_CONFIG] ||
      STOP_STATUS_CONFIG.pendente;
    const selo = propsDoStatusBadgeDaParada(parada.status, theme.colors);
    const statusColor = selo.color;
    const hasPhoto = !!fotoUrl && !imageError;
    const showPhotoPlaceholder = parada.status === 'concluida' && !hasPhoto;
    const tipoIcon = parada.tipo === 'entrega' ? 'cube' : 'swap-horizontal';
    const tipoColor =
      parada.tipo === 'entrega' ? theme.colors.info : theme.colors.warning;

    return (
      <View style={[styles.card, selected && styles.cardSelected]}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleCardPress}
          style={styles.cardContent}
        >
          {/* Badge de ordem com cor do status */}
          <View style={[styles.orderBadge, { backgroundColor: statusColor }]}>
            <Text
              style={[
                styles.orderText,
                COR_CLARA_DO_CIRCULO.has(status.colorKey) &&
                  styles.orderTextSobreCorClara,
              ]}
            >
              {parada.ordem}
            </Text>
          </View>

          {/* Conteúdo principal - Endereço completo */}
          <View style={styles.mainContent}>
            <Text style={styles.address} numberOfLines={2}>
              {parada.endereco}
            </Text>
          </View>

          {/* Ícone do tipo (entrega/retirada) */}
          <View
            style={[
              styles.typeIconContainer,
              { backgroundColor: `${tipoColor}15` },
            ]}
          >
            <Ionicons name={tipoIcon} size={16} color={tipoColor} />
          </View>

          {/* Status */}
          <StatusBadge
            label={selo.label}
            color={selo.color}
            textColor={selo.textColor}
            variant="soft"
            size="sm"
            icon={selo.icon}
            testID="parada-status-badge"
            containerStyle={styles.statusBadge}
          />

          {/* Chevron para expandir */}
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.colors.gray400}
            style={styles.chevron}
          />
        </TouchableOpacity>

        {/* Área expandida com detalhes */}
        {expanded && (
          <View style={styles.expandedContent}>
            {/* Destinatário */}
            {parada.destinatario && (
              <View style={styles.detailRow}>
                <Ionicons
                  name="person-outline"
                  size={14}
                  color={theme.colors.gray500}
                />
                <Text style={styles.detailText}>{parada.destinatario}</Text>
              </View>
            )}

            {/* Telefone */}
            {parada.telefone && (
              <View style={styles.detailRow}>
                <Ionicons
                  name="call-outline"
                  size={14}
                  color={theme.colors.gray500}
                />
                <Text style={styles.detailText}>{parada.telefone}</Text>
              </View>
            )}

            {/* Observações */}
            {parada.observacoes && (
              <View style={styles.detailRow}>
                <Ionicons
                  name="document-text-outline"
                  size={14}
                  color={theme.colors.gray500}
                />
                <Text style={styles.detailText}>{parada.observacoes}</Text>
              </View>
            )}

            {/* Texto do motorista no pulo (Migration 73); a linha acima é do gestor */}
            {parada.status === 'pulada' && parada.observacao_pulo ? (
              <View style={styles.detailRow}>
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={14}
                  color={theme.colors.warning}
                />
                <Text style={styles.detailText}>
                  {`Motorista: ${parada.observacao_pulo}`}
                </Text>
              </View>
            ) : null}

            {/* Ações de comunicação */}
            {(parada.telefone || hasPhoto) && (
              <View style={styles.actions}>
                {parada.telefone && (
                  <>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={handlePhonePress}
                    >
                      <Ionicons
                        name="call"
                        size={16}
                        color={theme.colors.primary}
                      />
                      <Text style={styles.actionText}>Ligar</Text>
                    </TouchableOpacity>
                    {Platform.OS !== 'web' && (
                      <TouchableOpacity
                        style={styles.actionButton}
                        onPress={handleWhatsAppPress}
                      >
                        <Ionicons
                          name="logo-whatsapp"
                          size={16}
                          color={theme.colors.whatsapp}
                        />
                        <Text
                          style={[
                            styles.actionText,
                            { color: theme.colors.whatsapp },
                          ]}
                        >
                          WhatsApp
                        </Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
                {hasPhoto && (
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => onImagePress(fotoUrl!)}
                  >
                    <Ionicons
                      name="image"
                      size={16}
                      color={theme.colors.info}
                    />
                    <Text
                      style={[styles.actionText, { color: theme.colors.info }]}
                    >
                      Ver foto
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Thumbnail da foto (se houver) */}
            {hasPhoto && (
              <TouchableOpacity
                style={styles.photoContainer}
                onPress={() => onImagePress(fotoUrl!)}
              >
                <Image
                  source={{ uri: fotoUrl ?? undefined }}
                  style={styles.photo}
                  onError={() => setImageError(true)}
                />
              </TouchableOpacity>
            )}

            {/* Indicador de foto ausente */}
            {showPhotoPlaceholder && (
              <View style={styles.noPhotoIndicator}>
                <Ionicons
                  name="camera-outline"
                  size={20}
                  color={theme.colors.gray400}
                />
                <Text style={styles.noPhotoText}>Sem foto registrada</Text>
              </View>
            )}

            {/* Ações de Edição (apenas para paradas pendentes em rotas editáveis) */}
            {podeAlterarParada(parada.status, rotaStatus) && (
              <View style={styles.editActions}>
                {onEdit && (
                  <TouchableOpacity
                    style={styles.editActionButton}
                    onPress={() => onEdit(parada)}
                    accessibilityRole="button"
                    accessibilityLabel="Editar parada"
                  >
                    <Ionicons
                      name="create-outline"
                      size={16}
                      color={theme.colors.secondary}
                    />
                    <Text
                      style={[
                        styles.actionText,
                        { color: theme.colors.secondary },
                      ]}
                    >
                      Editar
                    </Text>
                  </TouchableOpacity>
                )}
                {onRemove && (
                  <TouchableOpacity
                    style={[styles.editActionButton, styles.removeButton]}
                    onPress={() => onRemove(parada)}
                    accessibilityRole="button"
                    accessibilityLabel="Remover parada"
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={theme.colors.error}
                    />
                    <Text
                      style={[styles.actionText, { color: theme.colors.error }]}
                    >
                      Remover
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}
      </View>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.parada.id === nextProps.parada.id &&
      prevProps.parada.status === nextProps.parada.status &&
      prevProps.parada.foto_url === nextProps.parada.foto_url &&
      prevProps.parada.endereco === nextProps.parada.endereco &&
      prevProps.parada.tipo === nextProps.parada.tipo &&
      prevProps.parada.destinatario === nextProps.parada.destinatario &&
      prevProps.parada.telefone === nextProps.parada.telefone &&
      prevProps.parada.observacoes === nextProps.parada.observacoes &&
      prevProps.parada.motivo_skip === nextProps.parada.motivo_skip &&
      prevProps.parada.observacao_pulo === nextProps.parada.observacao_pulo &&
      prevProps.parada.concluida_em === nextProps.parada.concluida_em &&
      prevProps.index === nextProps.index &&
      prevProps.selected === nextProps.selected &&
      prevProps.rotaStatus === nextProps.rotaStatus
    );
  },
);

ParadaCardCompact.displayName = 'ParadaCardCompact';

const styles = StyleSheet.create((theme: Theme) => ({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray100,
    overflow: 'hidden',
  },
  cardSelected: {
    borderColor: theme.colors.primary,
    borderWidth: 2,
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.sm + 2,
    gap: theme.spacing.sm,
  },
  orderBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderText: {
    color: theme.colors.white,
    fontSize: theme.typography.fontSize.xs + 1,
    fontWeight: '700',
  },
  // Branco sobre warning, success e info fica abaixo de 4,5:1 (2,1 a 3,7:1
  // no tema claro, e o escuro clareia essas cores): número escuro.
  orderTextSobreCorClara: {
    color: theme.colors.onWarning,
  },
  mainContent: {
    flex: 1,
    gap: theme.spacing['0.5'],
  },
  row1: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  address: {
    flex: 1,
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.gray900,
  },
  statusBadge: {
    // O badge tem alignSelf flex-start; aqui ele centraliza na linha do cartão
    alignSelf: 'center',
  },
  row2: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  recipient: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.gray600,
    maxWidth: 120,
  },
  phoneLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['0.5'],
  },
  phoneText: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  typeTag: {
    paddingHorizontal: theme.spacing['1.5'],
    paddingVertical: theme.spacing['0.5'],
    borderRadius: theme.borderRadius.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  typeTagEntrega: {
    backgroundColor: theme.colors.infoBg,
  },
  typeTagRetirada: {
    backgroundColor: theme.colors.warningBg,
  },
  typeTagText: {
    fontSize: theme.typography.fontSize.xs, // Min readable (WCAG AA)
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  typeTagTextEntrega: {
    color: theme.colors.info,
  },
  typeTagTextRetirada: {
    color: theme.colors.warning,
  },
  thumbnail: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.sm,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: withOpacity(theme.colors.black, 0.5),
    padding: theme.spacing['0.5'],
    borderTopLeftRadius: theme.borderRadius.xs,
  },
  typeIconContainer: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoContainer: {
    marginTop: theme.spacing.xs,
    borderRadius: theme.borderRadius.md,
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: 120,
    borderRadius: theme.borderRadius.md,
  },
  noPhotoIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.sm,
    backgroundColor: theme.colors.gray50,
    borderRadius: theme.borderRadius.sm,
    marginTop: theme.spacing.xs,
  },
  noPhotoText: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.gray400,
  },
  chevron: {
    marginLeft: theme.spacing.xs,
  },
  expandedContent: {
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.md,
    paddingTop: theme.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray100,
    gap: theme.spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
  },
  detailText: {
    flex: 1,
    fontSize: theme.typography.fontSize.xs + 1,
    color: theme.colors.gray700,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    backgroundColor: theme.colors.gray50,
    borderRadius: theme.borderRadius.sm,
  },
  actionText: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  editActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray100,
  },
  editActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray200,
  },
  removeButton: {
    borderColor: `${theme.colors.error}30`,
    backgroundColor: `${theme.colors.error}05`,
  },
}));
