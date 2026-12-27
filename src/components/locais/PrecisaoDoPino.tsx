/**
 * O quanto o pino vale e o caminho para o mapa: aviso com "Confirmar no mapa"
 * quando é aproximado; senão o selo de confirmado (se for) e "Ajustar no mapa".
 *
 * Só desenha; a janela "Confirmar local" é de quem usa. A conferência do lote
 * mostra um destes por linha, com uma janela só para todas.
 */

import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';

import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

export interface PrecisaoDoPinoProps {
  precisao?: PrecisaoDoLocal;
  onAbrirMapa: () => void;
  desabilitado?: boolean;
  /** Distingue os botões para o leitor de tela numa lista ("linha 2"). */
  identificacao?: string;
}

export function PrecisaoDoPino({
  precisao,
  onAbrirMapa,
  desabilitado = false,
  identificacao,
}: PrecisaoDoPinoProps) {
  const { theme } = useUnistyles();
  const rotuloConfirmar = identificacao && `Confirmar ${identificacao} no mapa`;
  const rotuloAjustar = identificacao && `Ajustar ${identificacao} no mapa`;

  return (
    <>
      {precisao === 'aproximada' ? (
        <View style={styles.aviso}>
          <View style={styles.linha}>
            <Ionicons name="warning" size={16} color={theme.colors.warning} />
            <Text style={styles.avisoTexto}>Localização aproximada</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onAbrirMapa}
            disabled={desabilitado}
            accessibilityLabel={rotuloConfirmar}
            style={styles.botao}
          >
            <Text style={styles.botaoTexto}>Confirmar no mapa</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.linha}>
          {precisao === 'confirmada' && (
            <View style={styles.selo}>
              <Ionicons
                name="checkmark-circle"
                size={16}
                color={theme.colors.success}
              />
              <Text style={styles.seloTexto}>Local confirmado</Text>
            </View>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onAbrirMapa}
            disabled={desabilitado}
            accessibilityLabel={rotuloAjustar}
            style={styles.link}
          >
            <Text style={styles.linkTexto}>Ajustar no mapa</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['2'],
  },
  aviso: {
    gap: theme.spacing['2'],
    padding: theme.spacing['3'],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.warning,
    backgroundColor: theme.colors.warning + '20',
  },
  avisoTexto: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.text,
  },
  botao: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['3'],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
  },
  botaoTexto: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.white,
  },
  selo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
  },
  seloTexto: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.success,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkTexto: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.primary,
  },
}));
