/**
 * NavigationMode.web.tsx - Modo de navegação para motorista (Web)
 *
 * Migrado de Google Maps para MapLibre GL JS + OpenFreeMap (Jan/2025)
 * - Usa tiles gratuitos do OpenFreeMap
 * - Não requer API key
 */

import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';

import 'maplibre-gl/dist/maplibre-gl.css';

import { CORES_SOBRE_O_MAPA } from '@/components/map/coresSobreOMapa';
import { criarElementoDoPinoDaUnidade } from '@/components/map/elementoDoPinoDaUnidade';
import { pontosDaUnidadeForaDoDestino } from '@/components/map/pontosDaUnidade';
import {
  useNavigationModeLogic,
  type NavigationModeProps,
} from '@/hooks/navigation';
import { useAlert } from '@/hooks/useAlert';
import {
  useLocationWatcher,
  type OpcoesDoWatcher,
} from '@/hooks/useLocationWatcher';
import { useRevalidarPermissaoDeLocalizacao } from '@/hooks/useRevalidarPermissaoDeLocalizacao';
import { logger } from '@/lib/logger';
import { erroNaoFatalDoMapa } from '@/lib/maplibre';
import {
  classificarErroInicializacaoMapa,
  diagnosticoDoErroMapa,
  type CausaErroMapaWeb,
} from '@/lib/maplibreDiagnostico';
import { configureMaplibreWorker } from '@/lib/maplibreWorker';
import { COPY_LOCALIZACAO } from '@/lib/motorista/copyDePermissao';
import { rotuloAppExterno } from '@/lib/motorista/rotuloAppExterno';
import { abrirNavegacao } from '@/lib/navigation';
import {
  getOpenFreeMapStyle,
  installOpenFreeMapMissingImageHandler,
} from '@/lib/openFreeMapStyle';
import { calculateHaversineDistance } from '@/lib/osrm';
import {
  oferecerSaidaParaConfiguracoes,
  pedirPermissao,
} from '@/lib/permissoes';
import { withOpacity } from '@/utils/color';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

import { NavigationInfoPanelWeb } from './NavigationInfoPanelWeb';
import { NavigationSettings } from './NavigationSettings';

const OPCOES_NAVEGACAO_WEB: OpcoesDoWatcher = {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 1000,
  distanceInterval: 5,
};

export function NavigationMode({
  currentStop,
  nextStop,
  paradas,
  rotaId,
  onComplete,
  onSkip,
  onExit,
}: NavigationModeProps) {
  const { theme } = useUnistyles();
  const { showConfirm, AlertDialog } = useAlert();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [erroMapa, setErroMapa] = useState<CausaErroMapaWeb | null>(null);
  const [tentativaInit, setTentativaInit] = useState(0);

  // Use shared navigation logic hook
  const {
    userLocation,
    speed,
    distance: distanceToStop,
    eta,
    isTracking,
    setIsTracking,
    showSettings,
    setShowSettings,
    routePath,
    preferences,
    realParadas,
    startCheckpoint,
    endCheckpoint,
    currentStopIndex,
    nextStopAfterCurrent,
    pendingStops,
    isEntrega,
    isNearDestination,
    formatDistance,
    getSpeedColor,
    loadPreferences,
    updateLocationFromCoords,
  } = useNavigationModeLogic({
    currentStop,
    nextStop,
    paradas,
    rotaId,
  });

  const { proximityRadius, showSpeedometer } = preferences;

  // Calculate map center based on user location and destination
  const mapCenter = useMemo(() => {
    if (!userLocation || !currentStop) {
      return currentStop
        ? ([currentStop.longitude, currentStop.latitude] as [number, number])
        : ([-46.6333, -23.5505] as [number, number]); // São Paulo default
    }

    const distance = calculateHaversineDistance(
      userLocation.latitude,
      userLocation.longitude,
      currentStop.latitude,
      currentStop.longitude,
    );

    // If close, center between both points
    if (distance < 1000) {
      return [
        (userLocation.longitude + currentStop.longitude) / 2,
        (userLocation.latitude + currentStop.latitude) / 2,
      ] as [number, number];
    }

    // If far, focus on user
    return [userLocation.longitude, userLocation.latitude] as [number, number];
  }, [userLocation, currentStop]);

  const handleRetryMapa = useCallback(() => {
    setErroMapa(null);
    setMapLoaded(false);
    setTentativaInit((n) => n + 1);
  }, []);

  // Initialize MapLibre map (only once on mount or explicit retry)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    // Capture initial center value
    const initialCenter = mapCenter;
    let cancelled = false;
    let carregou = false;
    let mapInstance: maplibregl.Map | null = null;
    let removeMissingImageHandler: (() => void) | null = null;
    let removeContextLostListener: (() => void) | null = null;
    const markers = markersRef.current;

    const descartarMapa = () => {
      if (removeContextLostListener) {
        removeContextLostListener();
        removeContextLostListener = null;
      }
      if (removeMissingImageHandler) {
        removeMissingImageHandler();
        removeMissingImageHandler = null;
      }
      markers.forEach((marker) => marker.remove());
      markers.clear();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
      mapRef.current = null;
      setMapLoaded(false);
    };

    const initializeMap = async () => {
      try {
        const style = await getOpenFreeMapStyle();
        if (cancelled || !mapContainerRef.current) return;

        configureMaplibreWorker();
        mapInstance = new maplibregl.Map({
          container: mapContainerRef.current,
          style,
          center: initialCenter,
          zoom: 15,
        });
        removeMissingImageHandler =
          installOpenFreeMapMissingImageHandler(mapInstance);

        const canvas = mapInstance.getCanvas?.();
        if (canvas && typeof canvas.addEventListener === 'function') {
          const handleContextLost = (event: Event) => {
            event.preventDefault();
            if (cancelled) return;
            logger.error('[NavigationMode.web] WebGL context lost');
            descartarMapa();
            setErroMapa('contexto_perdido');
          };
          canvas.addEventListener('webglcontextlost', handleContextLost);
          removeContextLostListener = () => {
            canvas.removeEventListener('webglcontextlost', handleContextLost);
          };
        }

        mapInstance.on('load', () => {
          carregou = true;
          setMapLoaded(true);
        });

        mapInstance.on('error', (e) => {
          if (carregou || erroNaoFatalDoMapa(e)) {
            logger.warn('[NavigationMode.web] Erro não fatal do mapa:', e);
            return;
          }
          logger.error('[NavigationMode.web] Map error:', e);
          descartarMapa();
          setErroMapa('carregamento');
        });

        mapRef.current = mapInstance;
      } catch (error) {
        if (cancelled) return;
        const causa = classificarErroInicializacaoMapa(error);
        logger.error(
          `[NavigationMode.web] Failed to initialize map (${causa}):`,
          error,
        );
        descartarMapa();
        setErroMapa(causa);
      }
    };

    void initializeMap();

    return () => {
      cancelled = true;
      descartarMapa();
    };
    // Map initialization runs only once on mount (or explicit retry) - mapCenter
    // is captured at init time and updated separately via the setCenter effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tentativaInit]);

  // Update map center when user location changes
  useEffect(() => {
    if (!mapRef.current || !mapLoaded || !userLocation) return;
    mapRef.current.setCenter([userLocation.longitude, userLocation.latitude]);
  }, [userLocation, mapLoaded]);

  // Create/update user location marker
  useEffect(() => {
    if (!mapRef.current || !mapLoaded || !userLocation) return;

    // Remove old marker
    userMarkerRef.current?.remove();

    // Create user marker element
    const el = document.createElement('div');
    const hasHeading = userLocation.heading !== undefined;

    if (hasHeading) {
      el.innerHTML = `
        <div style="
          width: 32px;
          height: 32px;
          border-radius: 16px;
          background: ${CORES_SOBRE_O_MAPA.branco};
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 2px 4px rgba(0,0,0,0.25);
          transform: rotate(${userLocation.heading}deg);
        ">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="${CORES_SOBRE_O_MAPA.usuario}">
            <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71L12 2z"/>
          </svg>
        </div>
      `;
    } else {
      el.innerHTML = `
        <div style="
          width: 24px;
          height: 24px;
          border-radius: 12px;
          background: ${CORES_SOBRE_O_MAPA.usuario}4d;
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <div style="
            width: 12px;
            height: 12px;
            border-radius: 6px;
            background: ${CORES_SOBRE_O_MAPA.usuario};
            border: 2px solid ${CORES_SOBRE_O_MAPA.branco};
          "></div>
        </div>
      `;
    }

    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([userLocation.longitude, userLocation.latitude])
      .addTo(mapRef.current);
  }, [userLocation, mapLoaded]);

  // Create/update destination and stop markers
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;

    // Clear existing markers
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current.clear();

    // Current destination marker
    const destEl = document.createElement('div');
    const destColor = isEntrega
      ? CORES_SOBRE_O_MAPA.erro
      : CORES_SOBRE_O_MAPA.proxima;
    destEl.innerHTML = `
      <div style="
        width: 36px;
        height: 36px;
        border-radius: 18px;
        background: ${destColor};
        border: 3px solid ${CORES_SOBRE_O_MAPA.branco};
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
      ">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="${CORES_SOBRE_O_MAPA.branco}">
          ${
            isEntrega
              ? '<path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zm-7-2l4-4-4-4v3H8v2h4v3z"/>'
              : '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>'
          }
        </svg>
      </div>
    `;
    const destMarker = new maplibregl.Marker({ element: destEl })
      .setLngLat([currentStop.longitude, currentStop.latitude])
      .addTo(mapRef.current);
    markersRef.current.set('current', destMarker);

    // Other pending stops
    pendingStops.forEach((parada) => {
      const isNext = nextStopAfterCurrent?.id === parada.id;
      const el = document.createElement('div');
      el.innerHTML = `
        <div style="
          width: ${isNext ? '28px' : '24px'};
          height: ${isNext ? '28px' : '24px'};
          border-radius: ${isNext ? '14px' : '12px'};
          background: ${isNext ? CORES_SOBRE_O_MAPA.proxima : CORES_SOBRE_O_MAPA.apagada};
          border: 2px solid ${CORES_SOBRE_O_MAPA.branco};
          display: flex;
          align-items: center;
          justify-content: center;
          color: ${CORES_SOBRE_O_MAPA.branco};
          font-size: ${isNext ? '11px' : '10px'};
          font-weight: 600;
          ${isNext ? `box-shadow: 0 1px 3px ${CORES_SOBRE_O_MAPA.proxima}80;` : ''}
        ">
          ${parada.ordem}
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([parada.longitude, parada.latitude])
        .addTo(mapRef.current!);
      markersRef.current.set(parada.id, marker);
    });

    // Pinos da unidade: sede, ou partida e chegada (pontosDaUnidade). O que
    // contém a parada atual sai: ela já é o destino desenhado.
    pontosDaUnidadeForaDoDestino(
      startCheckpoint,
      endCheckpoint,
      currentStop.id,
    ).forEach((ponto) => {
      const marker = new maplibregl.Marker({
        element: criarElementoDoPinoDaUnidade(ponto, 28),
      })
        .setLngLat([ponto.ponto.longitude, ponto.ponto.latitude])
        .addTo(mapRef.current!);
      markersRef.current.set(`unidade-${ponto.ponto.id}`, marker);
    });
  }, [
    currentStop,
    pendingStops,
    nextStopAfterCurrent,
    startCheckpoint,
    endCheckpoint,
    isEntrega,
    mapLoaded,
  ]);

  // Add/update route polyline
  useEffect(() => {
    if (!mapRef.current || !mapLoaded || routePath.length < 2) return;

    const map = mapRef.current;
    const sourceId = 'route-source';
    const layerId = 'route-layer';

    // Remove existing route
    if (map.getLayer(layerId)) map.removeLayer(layerId);
    if (map.getSource(sourceId)) map.removeSource(sourceId);

    // Add route
    map.addSource(sourceId, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: routePath.map((c) => [c.longitude, c.latitude]),
        },
      },
    });

    map.addLayer({
      id: layerId,
      type: 'line',
      source: sourceId,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': CORES_SOBRE_O_MAPA.marca,
        'line-width': 4,
        'line-opacity': 1,
      },
    });

    return () => {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [routePath, mapLoaded]);

  // Recenter map on user location
  const recenterMap = useCallback(() => {
    if (mapRef.current && userLocation) {
      mapRef.current.flyTo({
        center: [userLocation.longitude, userLocation.latitude],
        zoom: 16,
      });
    }
  }, [userLocation]);

  const handleArrival = useCallback(async () => {
    const confirmed = await showConfirm({
      title: 'Chegou ao Destino!',
      message: `Você chegou em: ${currentStop.endereco}`,
      confirmText: 'Concluir',
      cancelText: 'Pular',
      onCancel: onSkip,
    });

    if (confirmed) {
      onComplete();
    }
  }, [currentStop, onComplete, onSkip, showConfirm]);

  // Parada cuja chegada já foi avisada — cada posição dentro do raio re-dispara
  // o efeito, e sem isto o diálogo reabria a cada leitura (o nativo tem a
  // mesma guarda, `chegadaAnunciadaPara` em locationTracking.ts).
  const chegadaAvisadaParaRef = useRef<string | null>(null);

  const checkProximityAndAutoAdvance = useCallback(
    (distance: number) => {
      // Só se chega aqui com "Navegar com: Mapa do RotaMestre" — o aviso de
      // chegada é parte do modo, não de uma chave à parte.
      if (distance >= proximityRadius) {
        // Saiu do raio: uma nova chegada volta a ser avisada.
        chegadaAvisadaParaRef.current = null;
        return;
      }
      if (chegadaAvisadaParaRef.current === currentStop.id) return;
      chegadaAvisadaParaRef.current = currentStop.id;
      // `handleArrival` aguarda o diálogo de chegada e só então chama
      // `onComplete`. Se rejeitar, a parada não é concluída e a chegada já foi
      // marcada como avisada em `chegadaAvisadaParaRef` — o aviso não volta.
      handleArrival().catch((erro) => {
        logger.warn('[NavigationMode.web] Falha ao avisar a chegada', erro);
      });
    },
    [currentStop.id, handleArrival, proximityRadius],
  );

  const [temPermissaoDeLocalizacao, setTemPermissaoDeLocalizacao] =
    useState(false);

  useEffect(() => {
    let cancelado = false;

    (async () => {
      const resultado = await pedirPermissao(
        () => Location.requestForegroundPermissionsAsync(),
        () => Location.getForegroundPermissionsAsync(),
      );
      if (cancelado) return;

      setTemPermissaoDeLocalizacao(resultado.concedida);
      if (!resultado.concedida) {
        await oferecerSaidaParaConfiguracoes(
          resultado,
          COPY_LOCALIZACAO,
          showConfirm,
        );
        return;
      }

      setIsTracking(true);
      try {
        const location = await Location.getCurrentPositionAsync({});
        if (cancelado) return;
        updateLocationFromCoords(
          {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            heading: location.coords.heading,
          },
          location.coords.speed,
        );
      } catch (error) {
        logger.warn(
          '[NavigationMode.web] Erro ao obter posição inicial',
          error,
        );
      }
      // O try/catch acima cobre só a posição inicial. O `pedirPermissao` e o
      // `oferecerSaidaParaConfiguracoes`, antes dele, ficam de fora.
    })().catch((erro) => {
      logger.warn('[NavigationMode.web] Falha ao checar a localização', erro);
    });

    return () => {
      cancelado = true;
      setIsTracking(false);
    };
  }, [showConfirm, setIsTracking, updateLocationFromCoords]);

  useRevalidarPermissaoDeLocalizacao(setTemPermissaoDeLocalizacao);

  useLocationWatcher({
    enabled: temPermissaoDeLocalizacao,
    options: OPCOES_NAVEGACAO_WEB,
    onLocation: (location) =>
      updateLocationFromCoords(
        {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading,
        },
        location.coords.speed,
      ),
  });

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  useEffect(() => {
    if (distanceToStop !== null) {
      checkProximityAndAutoAdvance(distanceToStop);
    }
  }, [distanceToStop, checkProximityAndAutoAdvance]);

  // Inject CSS keyframes for pulse animation
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const styleId = 'nav-mode-pulse-keyframes';
    if (document.getElementById(styleId)) return;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      @keyframes pip-pulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.15); }
      }
    `;
    document.head.appendChild(style);

    return () => {
      const existingStyle = document.getElementById(styleId);
      if (existingStyle) existingStyle.remove();
    };
  }, []);

  const openExternalNavigation = () => {
    void abrirNavegacao({
      latitude: currentStop.latitude,
      longitude: currentStop.longitude,
      endereco: currentStop.endereco,
    });
  };

  const diagnosticoMapa = erroMapa ? diagnosticoDoErroMapa(erroMapa) : null;

  return (
    <View style={styles.container}>
      {/* MapLibre Map */}
      <View style={styles.mapContainer}>
        {/* O container existe desde o primeiro render: o efeito que cria o
            mapa roda só no mount e sai cedo sem ele. O loading é overlay, e não
            um early return — que deixava o mapa sem container e a tela em
            "Carregando mapa..." para sempre. */}
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

        {!mapLoaded && !erroMapa && (
          <View style={styles.loadingOverlay} testID="navegacao-web-carregando">
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Carregando mapa...</Text>
          </View>
        )}

        {diagnosticoMapa && (
          <View style={styles.errorOverlay} testID="navegacao-web-erro">
            <View style={styles.errorCard}>
              <Ionicons
                name="warning-outline"
                size={28}
                color={theme.colors.warningDark}
              />
              <Text style={styles.errorTitle}>{diagnosticoMapa.titulo}</Text>
              <Text style={styles.errorDescription}>
                {diagnosticoMapa.descricao}
              </Text>
              <Text style={styles.errorInstruction}>
                {diagnosticoMapa.instrucao}
              </Text>
              <View style={styles.errorActions}>
                <TouchableOpacity
                  style={styles.errorPrimaryButton}
                  onPress={handleRetryMapa}
                  accessibilityRole="button"
                  accessibilityLabel="Tentar novamente"
                >
                  <Text style={styles.errorPrimaryButtonText}>
                    Tentar novamente
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.errorSecondaryButton}
                  onPress={openExternalNavigation}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir no ${rotuloAppExterno(preferences.preferredNavApp)}`}
                >
                  <Text style={styles.errorSecondaryButtonText}>
                    Abrir no {rotuloAppExterno(preferences.preferredNavApp)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.topButton} onPress={onExit}>
            <Ionicons name="close" size={24} color={theme.colors.white} />
          </TouchableOpacity>

          {isTracking && (
            <View style={styles.trackingBadge}>
              <View style={styles.trackingDot} />
              <Text style={styles.trackingText}>Rastreando</Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.topButton}
            onPress={() => setShowSettings(true)}
          >
            <Ionicons
              name="settings-outline"
              size={24}
              color={theme.colors.white}
            />
          </TouchableOpacity>
        </View>

        {/* Recenter Button */}
        {userLocation && !erroMapa && (
          <TouchableOpacity
            style={styles.recenterButton}
            onPress={recenterMap}
            activeOpacity={0.8}
          >
            <Ionicons name="locate" size={22} color={theme.colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Info Panel */}
      <NavigationInfoPanelWeb
        realParadas={realParadas}
        currentStop={currentStop}
        nextStop={nextStop}
        currentStopIndex={currentStopIndex}
        isEntrega={isEntrega}
        isNearDestination={isNearDestination}
        distanceToStop={distanceToStop}
        eta={eta}
        speed={speed}
        showSpeedometer={showSpeedometer}
        formatDistance={formatDistance}
        getSpeedColor={getSpeedColor}
        onSkip={onSkip}
        onComplete={onComplete}
        onOpenExternalNavigation={openExternalNavigation}
        rotuloAppExterno={rotuloAppExterno(preferences.preferredNavApp)}
      />

      {/* Settings Modal */}
      {showSettings && (
        <View style={styles.settingsOverlay}>
          <NavigationSettings
            visible={showSettings}
            onClose={() => setShowSettings(false)}
          />
        </View>
      )}
      {AlertDialog}
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.black,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.gray50,
  },
  loadingText: {
    marginTop: theme.spacing['4'],
    fontSize: theme.typography.fontSize.base,
    color: theme.colors.gray600,
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing['6'],
  },
  errorCard: {
    maxWidth: 420,
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['5'],
    alignItems: 'center',
    gap: theme.spacing['2.5'],
  },
  errorTitle: {
    fontSize: theme.typography.fontSize.base,
    fontWeight: '700',
    color: theme.colors.text,
    textAlign: 'center',
  },
  errorDescription: {
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  errorInstruction: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.spacing['2.5'],
    marginTop: theme.spacing['2'],
  },
  errorPrimaryButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing['4'],
    paddingVertical: theme.spacing['2.5'],
    borderRadius: theme.borderRadius.md,
  },
  errorPrimaryButtonText: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.white,
  },
  errorSecondaryButton: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: theme.spacing['4'],
    paddingVertical: theme.spacing['2.5'],
    borderRadius: theme.borderRadius.md,
  },
  errorSecondaryButtonText: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  mapContainer: {
    flex: 1,
    backgroundColor: theme.colors.gray100,
    position: 'relative',
  },
  topBar: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trackingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: withOpacity(theme.colors.success, 0.9),
    paddingHorizontal: theme.spacing['4'],
    paddingVertical: 6,
    borderRadius: theme.borderRadius.xl,
  },
  trackingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.white,
  },
  trackingText: {
    color: theme.colors.white,
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
  },
  recenterButton: {
    position: 'absolute',
    right: 16,
    bottom: 280,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: theme.colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  settingsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
}));
