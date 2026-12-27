/**
 * Bloco sob o campo de endereço: mostra a precisão do pino e leva à janela
 * "Confirmar local". Sem coordenadas não há o que confirmar: nada é desenhado.
 */

import { View } from 'react-native';

import type { useLocalDaParada } from '@/hooks/locais/useLocalDaParada';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import type { Coordenadas } from '@/types/endereco';
import { StyleSheet, type Theme } from '@/utils/styles';

import { ConfirmarLocalModal } from './ConfirmarLocalModal';
import { PrecisaoDoPino } from './PrecisaoDoPino';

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
  if (!coordenadas) return null;

  return (
    <View style={styles.container}>
      <PrecisaoDoPino precisao={precisao} onAbrirMapa={local.abrirJanela} />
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
}));
