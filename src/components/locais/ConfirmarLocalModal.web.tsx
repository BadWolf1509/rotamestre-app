/**
 * Janela "Confirmar local" (web): o gestor arrasta o mapa até a porta e
 * confirma; o ponto é `map.getCenter()`, sob a ponta do `PinoNoCentro`.
 *
 * Mesmo ciclo de vida do mini-mapa web (`MiniMap.web.tsx`): estilo por
 * `getOpenFreeMapStyle()`, `configureMaplibreWorker()` antes do
 * `new maplibregl.Map`, `mapa-web-carregando` até o `load` e `remove()` na
 * limpeza. O mapa só existe com a janela aberta: cada abertura cria um,
 * centrado em `inicial`. "Confirmar local" só habilita depois do `load`:
 * carregando ou com o mapa indisponível, o gestor não viu ponto nenhum, e
 * confirmar `inicial` (o centro da rua) o gravaria como porta confirmada.
 *
 * A variante nativa é `ConfirmarLocalModal.tsx`.
 */

import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import 'maplibre-gl/dist/maplibre-gl.css';

import { DesktopModal } from '@/design-system';
import { logger } from '@/lib/logger';
import { erroNaoFatalDoMapa } from '@/lib/maplibre';
import {
  classificarErroInicializacaoMapa,
  diagnosticoDoErroMapa,
} from '@/lib/maplibreDiagnostico';
import { configureMaplibreWorker } from '@/lib/maplibreWorker';
import {
  getOpenFreeMapStyle,
  installOpenFreeMapMissingImageHandler,
} from '@/lib/openFreeMapStyle';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

import { PinoNoCentro } from './PinoNoCentro';
import { ZOOM_CONFIRMAR_LOCAL, type ConfirmarLocalModalProps } from './types';

const ALTURA_DO_MAPA = 360;

export function ConfirmarLocalModal({
  visivel,
  endereco,
  inicial,
  onConfirmar,
  onCancelar,
}: ConfirmarLocalModalProps) {
  const { theme } = useUnistyles();
  const { latitude, longitude } = inicial;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<maplibregl.Map | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!visivel) return;

    let cancelado = false;
    let carregou = false;
    let removerHandlerDeImagem: (() => void) | null = null;

    const descartarMapa = () => {
      removerHandlerDeImagem?.();
      removerHandlerDeImagem = null;
      mapaRef.current?.remove();
      mapaRef.current = null;
      setCarregado(false);
    };

    const iniciar = async () => {
      try {
        const style = await getOpenFreeMapStyle();
        if (cancelado || !containerRef.current) return;

        configureMaplibreWorker();
        const mapa = new maplibregl.Map({
          container: containerRef.current,
          style,
          center: [longitude, latitude],
          zoom: ZOOM_CONFIRMAR_LOCAL,
          attributionControl: false,
        });
        mapaRef.current = mapa;
        removerHandlerDeImagem = installOpenFreeMapMissingImageHandler(mapa);

        mapa.on('load', () => {
          carregou = true;
          setCarregado(true);
        });

        mapa.on('error', (e) => {
          // Error tardio de um mapa já removido (janela fechada ou reaberta)
          // não pode derrubar o mapa atual.
          if (cancelado || mapaRef.current !== mapa) return;
          // Tile, sprite ou glifo faltando não impedem o mapa; depois do
          // load, nada mais é fatal.
          if (carregou || erroNaoFatalDoMapa(e)) {
            logger.warn('[ConfirmarLocalModal.web] Erro não fatal do mapa:', e);
            return;
          }
          logger.error('[ConfirmarLocalModal.web] Erro do mapa:', e);
          descartarMapa();
          setErro('Mapa indisponível');
        });
      } catch (error) {
        if (cancelado) return;
        const causa = classificarErroInicializacaoMapa(error);
        logger.error(
          `[ConfirmarLocalModal.web] Falha ao criar o mapa (${causa}):`,
          error,
        );
        descartarMapa();
        setErro(diagnosticoDoErroMapa(causa).titulo);
      }
    };

    setErro(null);
    void iniciar();

    return () => {
      cancelado = true;
      descartarMapa();
    };
  }, [visivel, latitude, longitude]);

  const confirmar = useCallback(() => {
    const centro = mapaRef.current?.getCenter();
    if (!centro) return;
    onConfirmar({ latitude: centro.lat, longitude: centro.lng });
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
        disabled: !carregado || erro !== null,
      }}
      secondaryButton={{ text: 'Cancelar', onPress: onCancelar }}
    >
      <Text style={styles.endereco} numberOfLines={2}>
        {endereco}
      </Text>
      <Text style={styles.instrucao}>Arraste o mapa até a porta</Text>
      <View style={styles.mapa} testID="confirmar-local-mapa">
        {/* Ocupa a caixa interna (sem a borda), a mesma em que o pino se
            centra: com 360 px fixos, a borda deixava a ponta 1 px acima. */}
        <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
        {erro ? (
          <View style={styles.sobreposicao}>
            <Text style={styles.textoSobreposicao}>{erro}</Text>
          </View>
        ) : (
          !carregado && (
            <View style={styles.sobreposicao} testID="mapa-web-carregando">
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={styles.textoSobreposicao}>Carregando mapa...</Text>
            </View>
          )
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
    height: ALTURA_DO_MAPA,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.gray200,
    position: 'relative',
  },
  sobreposicao: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.gray100,
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing['2'],
  },
  textoSobreposicao: {
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.gray500,
  },
}));
