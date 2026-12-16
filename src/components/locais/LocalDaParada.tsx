/**
 * Bloco sob o campo de endereço: mostra a precisão do pino e leva à janela
 * "Confirmar local". Sem coordenadas não há o que confirmar: nada é desenhado.
 */

import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';

import type { useLocalDaParada } from '@/hooks/locais/useLocalDaParada';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import type { Coordenadas } from '@/types/endereco';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

import { ConfirmarLocalModal } from './ConfirmarLocalModal';

export interface LocalDaParadaProps {
  precisao?: PrecisaoDoLocal;
  endereco: string;
  coordenadas?: Coordenadas;
  local: ReturnType<typeof useLocalDaParada>;
}

export function LocalDaParada({
  precisao,
  endereco,
  coordenadas,
  local,
}: LocalDaParadaProps) {
  const { theme } = useUnistyles();
  if (!coordenadas) return null;

  const aproximada = precisao === 'aproximada';

  return (
    <View style={styles.container}>
      {aproximada ? (
        <View style={styles.aviso}>
          <View style={styles.linha}>
            <Ionicons name="warning" size={16} color={theme.colors.warning} />
            <Text style={styles.avisoTexto}>Localização aproximada</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={local.abrirJanela}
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
            onPress={local.abrirJanela}
            style={styles.link}
          >
            <Text style={styles.linkTexto}>Ajustar no mapa</Text>
          </TouchableOpacity>
        </View>
      )}
      <ConfirmarLocalModal
        visivel={local.janelaAberta}
        endereco={endereco}
        inicial={coordenadas}
        onConfirmar={(ponto) => void local.confirmar(endereco, ponto)}
        onCancelar={local.fecharJanela}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    marginTop: theme.spacing['2'],
  },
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
