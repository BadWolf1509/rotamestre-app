/**
 * Janela "Confirmar local" (nativo): o gestor arrasta o mapa até a porta e
 * confirma; o ponto é o CENTRO do mapa, sob a ponta do `PinoNoCentro`.
 *
 * O centro vem do último `onRegionDidChange` (fim de cada arrasto), começando
 * em `inicial` a cada abertura. O mapa só monta com a janela aberta, e a
 * `key` pelo ponto inicial o remonta (recentrado) se ele mudar.
 *
 * "Confirmar local" só habilita depois do `onDidFinishLoadingMap` do mapa
 * montado: antes disso (ou se o estilo falhar) o gestor não viu ponto nenhum,
 * e confirmar `inicial` (o centro da rua) o gravaria como porta confirmada.
 *
 * A variante web é `ConfirmarLocalModal.web.tsx`.
 */

import * as MapLibreGL from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View, type NativeSyntheticEvent } from 'react-native';

import { DesktopModal } from '@/design-system';
import { OPENFREEMAP_STYLE_URL, toLngLat } from '@/lib/maplibre';
import type { Coordenadas } from '@/types/endereco';
import { StyleSheet, type Theme } from '@/utils/styles';

import { PinoNoCentro } from './PinoNoCentro';
import { ZOOM_CONFIRMAR_LOCAL, type ConfirmarLocalModalProps } from './types';

import type {
  InitialViewState,
  ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';

export function ConfirmarLocalModal({
  visivel,
  endereco,
  inicial,
  onConfirmar,
  onCancelar,
}: ConfirmarLocalModalProps) {
  const { latitude, longitude } = inicial;
  const centroRef = useRef<Coordenadas>({ latitude, longitude });
  const chaveDoMapa = `${latitude},${longitude}`;
  // Chave do mapa que terminou de carregar: o mapa remontado por outro ponto
  // inicial não herda o "carregado" do anterior.
  const [mapaCarregado, setMapaCarregado] = useState<string | null>(null);

  // Cada abertura (ou ponto inicial novo) esquece o arrasto anterior.
  useEffect(() => {
    if (visivel) centroRef.current = { latitude, longitude };
    else setMapaCarregado(null);
  }, [visivel, latitude, longitude]);

  const aoCarregarMapa = useCallback(() => {
    setMapaCarregado(chaveDoMapa);
  }, [chaveDoMapa]);

  const cameraInicial = useMemo<InitialViewState>(
    () => ({
      center: toLngLat({ latitude, longitude }),
      zoom: ZOOM_CONFIRMAR_LOCAL,
    }),
    [latitude, longitude],
  );

  const aoTerminarArrasto = useCallback(
    (evento: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const [lng, lat] = evento.nativeEvent.center;
      centroRef.current = { latitude: lat, longitude: lng };
    },
    [],
  );

  const confirmar = useCallback(() => {
    onConfirmar(centroRef.current);
  }, [onConfirmar]);

  return (
    <DesktopModal
      visible={visivel}
      onClose={onCancelar}
      title="Local da parada"
      maxWidth={560}
      primaryButton={{
        text: 'Confirmar local',
        onPress: confirmar,
        disabled: !visivel || mapaCarregado !== chaveDoMapa,
      }}
      secondaryButton={{ text: 'Cancelar', onPress: onCancelar }}
    >
      <Text style={styles.endereco} numberOfLines={2}>
        {endereco}
      </Text>
      <Text style={styles.instrucao}>Arraste o mapa até a porta</Text>
      <View style={styles.mapa} testID="confirmar-local-mapa">
        {visivel && (
          <MapLibreGL.Map
            key={chaveDoMapa}
            style={styles.mapaPreenchido}
            mapStyle={OPENFREEMAP_STYLE_URL}
            logo={false}
            attribution
            compass={false}
            onRegionDidChange={aoTerminarArrasto}
            onDidFinishLoadingMap={aoCarregarMapa}
          >
            <MapLibreGL.Camera initialViewState={cameraInicial} />
          </MapLibreGL.Map>
        )}
        <PinoNoCentro />
      </View>
    </DesktopModal>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  endereco: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: '600',
    color: theme.colors.text,
  },
  instrucao: {
    marginTop: theme.spacing['1'],
    marginBottom: theme.spacing['3'],
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  mapa: {
    height: 360,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.gray200,
    position: 'relative',
  },
  mapaPreenchido: {
    flex: 1,
  },
}));
