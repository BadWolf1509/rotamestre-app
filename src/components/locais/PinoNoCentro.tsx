/**
 * Pino fixo no centro do mapa da janela "Confirmar local", com a PONTA no
 * centro exato: é o centro do mapa que vira o ponto confirmado, então o gestor
 * arrasta o mapa até a porta ficar sob a ponta. Serve às duas variantes
 * (`ConfirmarLocalModal.tsx` e `.web.tsx`).
 *
 * É uma View por cima do mapa com `pointerEvents="none"`, nunca um `<Marker>`:
 * o arrasto tem de chegar ao mapa, e um marcador ficaria preso à coordenada em
 * vez de acompanhar o centro. Cores de `CORES_SOBRE_O_MAPA`: o mapa é sempre
 * claro, e o branco do tema escuro sumiria.
 */

import { View } from 'react-native';

import { CORES_SOBRE_O_MAPA } from '@/components/map/coresSobreOMapa';
import { StyleSheet } from '@/utils/styles';

const CABECA = 28;
const HASTE = 16;
const ALTURA = CABECA + HASTE;

export function PinoNoCentro() {
  return (
    <View
      style={styles.pino}
      pointerEvents="none"
      testID="confirmar-local-pino"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.cabeca}>
        <View style={styles.miolo} />
      </View>
      <View style={styles.haste} />
    </View>
  );
}

const styles = StyleSheet.create({
  pino: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: CABECA,
    height: ALTURA,
    // A base da haste (a ponta) cai no centro do mapa.
    marginLeft: -CABECA / 2,
    marginTop: -ALTURA,
    alignItems: 'center',
  },
  cabeca: {
    width: CABECA,
    height: CABECA,
    borderRadius: CABECA / 2,
    backgroundColor: CORES_SOBRE_O_MAPA.erro,
    borderWidth: 3,
    borderColor: CORES_SOBRE_O_MAPA.branco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miolo: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: CORES_SOBRE_O_MAPA.branco,
  },
  haste: {
    width: 3,
    height: HASTE,
    backgroundColor: CORES_SOBRE_O_MAPA.erro,
  },
});
