/**
 * MapaWebMapLibre - Mapa web usando MapLibre GL JS + OpenFreeMap
 *
 * Alternativa gratuita ao Google Maps para web.
 * Usa tiles do OpenFreeMap (gratuitos, sem API key).
 *
 * Features:
 * - Markers customizados para paradas; partida/chegada no pino da unidade
 *   (`pontosDaUnidade`), um só de sede quando coincidem
 * - Polyline para rota (via OSRM)
 * - InfoWindow com detalhes da parada
 * - Tracking de motorista em tempo real
 * - Fit bounds automático
 *
 * @see https://maplibre.org/maplibre-gl-js/docs/
 * @see https://openfreemap.org/
 */

import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, ActivityIndicator, Text, TouchableOpacity } from 'react-native';

import {
  CORES_DE_STATUS_SOBRE_O_MAPA,
  CORES_SOBRE_O_MAPA,
} from '@/components/map/coresSobreOMapa';
import { criarElementoDoPinoDaUnidade } from '@/components/map/elementoDoPinoDaUnidade';
import { useIdadeDaPosicao } from '@/components/map/hooks/useIdadeDaPosicao';
import { useMotoristaLocationMapLibre } from '@/components/map/hooks/useMotoristaLocationMapLibre';
import { MapaEsquematicoWeb } from '@/components/map/MapaEsquematicoWeb';
import {
  ehPontoDaUnidade,
  ESPEC_DO_PONTO,
  pontoQueContem,
  pontosDaUnidade,
  type PontoDaUnidade,
} from '@/components/map/pontosDaUnidade';
import { acaoDoToqueNoPino } from '@/components/map/toqueNoPino';
import { useRouteDirections } from '@/hooks/useRouteDirections';
import { logger } from '@/lib/logger';
import { erroNaoFatalDoMapa } from '@/lib/maplibre';
import {
  classificarErroInicializacaoMapa,
  diagnosticoDoErroMapa,
  type CausaErroMapaWeb,
} from '@/lib/maplibreDiagnostico';
import { configureMaplibreWorker } from '@/lib/maplibreWorker';
import {
  montarPinosPorLocal,
  type PinoPorLocal,
} from '@/lib/motorista/pinosPorLocal';
import { rotuloTipoParada } from '@/lib/motorista/rotuloTipoParada';
import {
  getOpenFreeMapStyle,
  installOpenFreeMapMissingImageHandler,
} from '@/lib/openFreeMapStyle';
import { escapeHtml } from '@/lib/utils';
import type {
  MapaAdapterProps,
  ParadaMapItem as Parada,
} from '@/types/parada-map';
import { withOpacity } from '@/utils/color';
import { getMarkerColorExpression } from '@/utils/mapMarkerColors';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

// maplibre-gl v6 precisa do web worker servido de public/ (ver maplibreWorker.ts).
configureMaplibreWorker();

// Default center (Brasília)
const DEFAULT_CENTER: [number, number] = [-47.8822, -15.7942];
const DEFAULT_ZOOM = 13;

function toNumber(value: number | null): number | null {
  if (value == null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Botão do popup que abre as ações da parada (paridade com a dica "Toque
 * para ver ações" do balão nativo). O clique é ligado em `openPopup` pelo
 * `data-acao`.
 */
export function htmlBotaoVerAcoes(cor: string): string {
  return `<button type="button" data-acao="ver-acoes" style="margin-top: 6px; padding: 0; border: none; background: none; cursor: pointer; font-size: 13px; font-weight: 600; color: ${cor};">Ver ações ›</button>`;
}

/**
 * HTML do popup. O popup do MapLibre tem fundo sempre branco: as cores vêm
 * de CORES_SOBRE_O_MAPA, não do tema ativo (no escuro, o texto secundário
 * #d1d5db sumia no branco).
 */
function createPopupContent(
  parada: Parada,
  pontoDaUnidade: PontoDaUnidade<Parada> | null,
  unidadeNome: string | undefined,
  comAcoes: boolean,
): string {
  if (pontoDaUnidade) {
    const { titulo, subtitulo } = ESPEC_DO_PONTO[pontoDaUnidade.tipo];
    return `
      <div style="padding: 8px; max-width: 250px; font-family: system-ui, -apple-system, sans-serif; color: ${CORES_SOBRE_O_MAPA.texto};">
        <strong style="font-size: 14px;">${titulo}</strong>
        <p style="margin: 4px 0; font-size: 12px; color: ${CORES_SOBRE_O_MAPA.textoSecundario};">${subtitulo}</p>
        ${unidadeNome ? `<p style="margin: 4px 0; font-size: 12px;"><strong>Unidade:</strong> ${escapeHtml(unidadeNome)}</p>` : ''}
        <p style="margin: 4px 0; font-size: 12px;">${escapeHtml(parada.endereco)}</p>
      </div>
    `;
  }

  const tipoLabel = parada.tipo === 'entrega' ? '📦 Entrega' : '📤 Retirada';

  return `
    <div style="padding: 8px; max-width: 280px; font-family: system-ui, -apple-system, sans-serif; color: ${CORES_SOBRE_O_MAPA.texto};">
      <strong style="font-size: 14px;">Parada ${escapeHtml(String(parada.ordem))}</strong>
      <span style="margin-left: 8px; font-size: 12px; color: ${CORES_SOBRE_O_MAPA.textoSecundario};">${tipoLabel}</span>
      <p style="margin: 4px 0; font-size: 12px; color: ${CORES_SOBRE_O_MAPA.textoSecundario};">${STATUS_LABEL[parada.status] || escapeHtml(parada.status)}</p>
      <p style="margin: 4px 0; font-size: 12px;">${escapeHtml(parada.endereco)}</p>
      ${parada.destinatario ? `<p style="margin: 4px 0; font-size: 12px;"><strong>Destinatário:</strong> ${escapeHtml(parada.destinatario)}</p>` : ''}
      ${parada.telefone ? `<p style="margin: 4px 0; font-size: 12px;"><strong>Telefone:</strong> ${escapeHtml(parada.telefone)}</p>` : ''}
      ${comAcoes ? htmlBotaoVerAcoes(CORES_SOBRE_O_MAPA.marca) : ''}
    </div>
  `;
}

const STATUS_LABEL: Record<string, string> = {
  pendente: '🟡 Pendente',
  em_andamento: '🔵 Em andamento',
  concluida: '✅ Concluída',
  pulada: '⏭️ Pulada',
};

/**
 * Popup do pino que reúne vários serviços do mesmo local: um endereço,
 * uma linha por serviço.
 */
export function createGrupoPopupContent(
  membros: Parada[],
  textSecondary: string,
  /** Cor do "Ver ações"; sem ela, o popup não oferece as ações. */
  corAcoes?: string,
): string {
  const ordens = membros.map((m) => m.ordem);
  const titulo = `Paradas ${ordens.slice(0, -1).join(', ')} e ${ordens[ordens.length - 1]}`;
  const linhas = membros
    .map((m) => {
      const tipo = rotuloTipoParada(m.tipo ?? '').titulo;
      const status = STATUS_LABEL[m.status] || escapeHtml(m.status);
      return `<p style="margin: 4px 0; font-size: 12px;"><strong>${escapeHtml(String(m.ordem))} · ${escapeHtml(tipo)}</strong> <span style="color: ${textSecondary};">${status}</span></p>`;
    })
    .join('');
  const destinatarios = [
    ...new Set(membros.map((m) => m.destinatario).filter(Boolean)),
  ] as string[];

  return `
    <div style="padding: 8px; max-width: 280px; font-family: system-ui, -apple-system, sans-serif; color: ${CORES_SOBRE_O_MAPA.texto};">
      <strong style="font-size: 14px;">${escapeHtml(titulo)}</strong>
      <p style="margin: 4px 0; font-size: 12px;">${escapeHtml(membros[0].endereco)}</p>
      ${linhas}
      ${destinatarios.length ? `<p style="margin: 4px 0; font-size: 12px;"><strong>Destinatário:</strong> ${destinatarios.map((d) => escapeHtml(d)).join(', ')}</p>` : ''}
      ${corAcoes ? htmlBotaoVerAcoes(corAcoes) : ''}
    </div>
  `;
}

/**
 * Câmera da seleção. O popup abre ACIMA do pino; com o pino no centro do mapa,
 * ele era cortado no topo em telas baixas. O offset (px, positivo = para
 * baixo) põe o pino abaixo do centro, como o padding do balão no nativo.
 */
export function opcoesDoFlyToDaSelecao(
  center: [number, number],
): maplibregl.FlyToOptions {
  return { center, zoom: 15, duration: 500, offset: [0, 120] };
}

/**
 * Features do GeoJSON: um pino por local nas paradas. Partida e chegada não
 * entram — são o pino da unidade, um `Marker` HTML (ver `pontosDaUnidade`).
 */
export function montarFeaturesDosMarcadores(
  pinos: Array<PinoPorLocal<Parada>>,
  selectedParadaId: string | null | undefined,
) {
  return pinos.map(({ principal, membros, rotulo }) => ({
    type: 'Feature' as const,
    geometry: {
      type: 'Point' as const,
      coordinates: [
        principal.longitude as number,
        principal.latitude as number,
      ],
    },
    properties: {
      id: principal.id,
      status: principal.status,
      ordem: principal.ordem,
      label: rotulo,
      is_selected: membros.some((m) => m.id === selectedParadaId),
    },
  }));
}

export default function MapaWebMapLibre({
  paradas,
  selectedParadaId,
  onMarkerPress,
  onSelectedMarkerPress,
  onMapPress,
  statusFilter = 'all',
  rotaId,
  motoristaNome,
  showMotorista = false,
  unidadeNome,
  polyline,
  storedRouteInfo,
}: MapaAdapterProps) {
  // Só a UI sobre a tela (carregando) lê o tema; o que é desenhado sobre o
  // mapa usa CORES_SOBRE_O_MAPA. Nunca ponha `theme` em deps de efeito: o
  // proxy é NOVO a cada render (useProxifiedUnistyles).
  const { theme } = useUnistyles();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const motoristaMarkerRef = useRef<maplibregl.Marker | null>(null);
  // Elementos do marcador do motorista que o relógio da idade atualiza.
  const motoristaElementoRef = useRef<HTMLDivElement | null>(null);
  const motoristaIdadeRef = useRef<HTMLSpanElement | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [erroMapa, setErroMapa] = useState<CausaErroMapaWeb | null>(null);
  const [tentativaInit, setTentativaInit] = useState(0);

  // Lidos dentro de handlers do maplibre registrados em efeitos. O clique no
  // pino dispara antes o 'click' do mapa (onMapPress limpa a seleção); a ref
  // ainda guarda a seleção de ANTES desse clique, que é o que a decisão do
  // toque precisa. O listener do "Ver ações" lê a callback atual pela ref.
  const selectedParadaIdRef = useRef(selectedParadaId);
  const onSelectedMarkerPressRef = useRef(onSelectedMarkerPress);
  const onMapPressRef = useRef(onMapPress);
  useEffect(() => {
    selectedParadaIdRef.current = selectedParadaId;
    onSelectedMarkerPressRef.current = onSelectedMarkerPress;
    onMapPressRef.current = onMapPress;
  }, [selectedParadaId, onSelectedMarkerPress, onMapPress]);
  const temAcoes = onSelectedMarkerPress != null;

  // Live driver location — hook called unconditionally (rules of hooks).
  // Pass rotaId only when showMotorista=true to gate Supabase subscription.
  const { location: motoristaLocation } = useMotoristaLocationMapLibre(
    showMotorista ? rotaId : undefined,
  );

  // Paradas with valid coordinates
  const paradasComCoord = useMemo(() => {
    return paradas
      .map((p) => {
        const latitude = toNumber(p.latitude);
        const longitude = toNumber(p.longitude);
        if (latitude == null || longitude == null) return null;
        return { ...p, latitude, longitude };
      })
      .filter(Boolean) as Parada[];
  }, [paradas]);

  // Separate real paradas from checkpoints
  const paradasReais = useMemo(
    () => paradasComCoord.filter((p) => !ehPontoDaUnidade(p)),
    [paradasComCoord],
  );

  // Partida e chegada: um pino de sede quando coincidem (100% das rotas em
  // 08/11/2026), um de cada quando não.
  const pontosUnidade = useMemo(
    () => pontosDaUnidade(paradasComCoord.filter(ehPontoDaUnidade)),
    [paradasComCoord],
  );

  // Filtered paradas by status
  const paradasFiltradas = useMemo(() => {
    if (statusFilter === 'all') return paradasReais;
    return paradasReais.filter((p) => p.status === statusFilter);
  }, [paradasReais, statusFilter]);

  // Área das paradas como texto: realtime e refetch entregam um array NOVO
  // com as mesmas paradas, e re-enquadrar nisso devolvia o mapa à visão geral,
  // perdendo o pan/zoom do usuário (a mesma classe do PR #594 no nativo).
  const chaveDosLimites = useMemo(() => {
    if (paradasComCoord.length === 0) return null;

    const lngs = paradasComCoord
      .map((p) => p.longitude!)
      .filter(Number.isFinite);
    const lats = paradasComCoord
      .map((p) => p.latitude!)
      .filter(Number.isFinite);
    if (lngs.length === 0 || lats.length === 0) return null;

    const minLng = Math.min(...lngs);
    const minLat = Math.min(...lats);
    const maxLng = Math.max(...lngs);
    const maxLat = Math.max(...lats);

    if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite)) return null;

    return [minLng, minLat, maxLng, maxLat].join(',');
  }, [paradasComCoord]);

  // Só muda de identidade quando a área muda de fato.
  const bounds = useMemo(() => {
    if (chaveDosLimites == null) return null;
    const [minLng, minLat, maxLng, maxLat] = chaveDosLimites
      .split(',')
      .map(Number);
    return new maplibregl.LngLatBounds([minLng, minLat], [maxLng, maxLat]);
  }, [chaveDosLimites]);

  const {
    routeCoordinates,
    error: routeError,
    refetch: refetchRoute,
  } = useRouteDirections(paradasComCoord, {
    encodedPolyline: polyline,
    storedRouteInfo,
  });

  const polylineCoordinates = useMemo(() => {
    return routeCoordinates
      .map((coord) => [coord.longitude, coord.latitude] as [number, number])
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  }, [routeCoordinates]);

  const pinos = useMemo(
    () => montarPinosPorLocal(paradasFiltradas),
    [paradasFiltradas],
  );

  const paradaLookup = useMemo(() => {
    const map = new Map<string, Parada>();
    paradasComCoord.forEach((parada) => {
      map.set(parada.id, parada);
    });
    return map;
  }, [paradasComCoord]);

  // Qualquer serviço do local (não só a principal) leva ao mesmo pino.
  const pinoPorParadaId = useMemo(() => {
    const map = new Map<string, PinoPorLocal<Parada>>();
    pinos.forEach((pino) => {
      pino.membros.forEach((m) => map.set(m.id, pino));
    });
    return map;
  }, [pinos]);

  const markerFeatures = useMemo(
    () => montarFeaturesDosMarcadores(pinos, selectedParadaId),
    [pinos, selectedParadaId],
  );

  // Open popup for a parada (ou para o pino da unidade)
  const openPopup = useCallback(
    (
      parada: Parada,
      membros: Parada[] = [parada],
      pontoDaUnidade: PontoDaUnidade<Parada> | null = null,
    ) => {
      if (
        !mapRef.current ||
        parada.latitude == null ||
        parada.longitude == null
      )
        return;

      // Close existing popup
      if (popupRef.current) {
        popupRef.current.remove();
      }

      popupRef.current = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: false,
        maxWidth: '300px',
      })
        .setLngLat([parada.longitude, parada.latitude])
        .setHTML(
          membros.length > 1 && !pontoDaUnidade
            ? createGrupoPopupContent(
                membros,
                CORES_SOBRE_O_MAPA.textoSecundario,
                temAcoes ? CORES_SOBRE_O_MAPA.marca : undefined,
              )
            : createPopupContent(
                parada,
                pontoDaUnidade,
                unidadeNome,
                temAcoes && !pontoDaUnidade,
              ),
        )
        .addTo(mapRef.current);

      popupRef.current
        .getElement()
        ?.querySelector('[data-acao="ver-acoes"]')
        ?.addEventListener('click', () =>
          onSelectedMarkerPressRef.current?.(parada.id),
        );
    },
    [unidadeNome, temAcoes],
  );

  const handleRetry = useCallback(() => {
    setErroMapa(null);
    setMapLoaded(false);
    setTentativaInit((n) => n + 1);
  }, []);

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    let cancelled = false;
    let mapInstance: maplibregl.Map | null = null;
    let removeMissingImageHandler: (() => void) | null = null;
    let removeContextLostListener: (() => void) | null = null;
    let carregou = false;

    const descartarInstancia = () => {
      if (removeContextLostListener) {
        removeContextLostListener();
        removeContextLostListener = null;
      }
      if (removeMissingImageHandler) {
        removeMissingImageHandler();
        removeMissingImageHandler = null;
      }
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
      popupRef.current = null;
      motoristaMarkerRef.current = null;
      motoristaElementoRef.current = null;
      motoristaIdadeRef.current = null;
      mapRef.current = null;
      setMapLoaded(false);
    };

    const initializeMap = async () => {
      try {
        const style = await getOpenFreeMapStyle();
        if (cancelled || !mapContainerRef.current) return;

        mapInstance = new maplibregl.Map({
          container: mapContainerRef.current,
          style,
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          // OpenFreeMap style JSON triggers non-blocking style validation warnings.
          // Disable validation to keep console clean in dev.
          validateStyle: false,
        });
        removeMissingImageHandler =
          installOpenFreeMapMissingImageHandler(mapInstance);

        const canvas = mapInstance.getCanvas?.();
        if (canvas && typeof canvas.addEventListener === 'function') {
          const handleContextLost = (event: Event) => {
            event.preventDefault();
            if (cancelled) return;
            logger.error('[MapaWebMapLibre] WebGL context lost');
            descartarInstancia();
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
          logger.info('[MapaWebMapLibre] Map loaded successfully');
        });

        mapInstance.on('error', (e) => {
          // Tile, sprite, glifo ou imagem faltando não impedem o mapa, antes
          // ou depois do load; depois do load, nada mais é fatal.
          if (carregou || erroNaoFatalDoMapa(e)) {
            logger.warn('[MapaWebMapLibre] Erro não fatal do mapa:', e);
            return;
          }
          // Antes do load (estilo, worker), o mapa não vai aparecer.
          logger.error('[MapaWebMapLibre] Map error:', e);
          descartarInstancia();
          setErroMapa('carregamento');
        });

        mapInstance.on('click', () => {
          if (popupRef.current) {
            popupRef.current.remove();
            popupRef.current = null;
          }
          onMapPressRef.current?.();
        });

        // Add navigation controls
        mapInstance.addControl(new maplibregl.NavigationControl(), 'top-right');

        mapRef.current = mapInstance;
      } catch (error) {
        if (cancelled) return;
        const causa = classificarErroInicializacaoMapa(error);
        logger.error(
          `[MapaWebMapLibre] Failed to initialize map (${causa}):`,
          error,
        );
        descartarInstancia();
        setErroMapa(causa);
      }
    };

    void initializeMap();

    return () => {
      cancelled = true;
      descartarInstancia();
    };
    // onMapPress vem por ref: depender dele recriaria o mapa a cada callback
    // nova do pai.
  }, [tentativaInit]);

  // Add/update route polyline
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;

    const map = mapRef.current;
    if (!(map as unknown as { style?: unknown }).style) return;
    const sourceId = 'route-source';
    const layerId = 'route-layer';

    // Remove existing route if any
    if (map.getLayer(layerId)) {
      map.removeLayer(layerId);
    }
    if (map.getSource(sourceId)) {
      map.removeSource(sourceId);
    }

    if (polylineCoordinates.length < 2) return;

    // Add route source
    map.addSource(sourceId, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: polylineCoordinates,
        },
      },
    });

    // Add route layer
    map.addLayer({
      id: layerId,
      type: 'line',
      source: sourceId,
      layout: {
        'line-join': 'round',
        'line-cap': 'round',
      },
      paint: {
        'line-color': CORES_SOBRE_O_MAPA.marca,
        'line-width': 4,
        'line-opacity': 0.8,
      },
    });

    return () => {
      if (!(map as unknown as { style?: unknown }).style) return;
      if (map.getLayer(layerId)) {
        map.removeLayer(layerId);
      }
      if (map.getSource(sourceId)) {
        map.removeSource(sourceId);
      }
    };
  }, [mapLoaded, polylineCoordinates]);

  // Create markers as layers to avoid drift with zoom/scaling
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;

    const map = mapRef.current;
    if (!(map as unknown as { style?: unknown }).style) return;

    const sourceId = 'paradas-source';
    const circleLayerId = 'paradas-circle';
    const labelLayerId = 'paradas-label';

    const data = {
      type: 'FeatureCollection' as const,
      features: markerFeatures,
    };

    // Cores de status da paleta clara (variantes escuras, contraste WCAG com o
    // número branco), não do tema ativo: o estilo do mapa é sempre claro.
    const circleColorExpression = getMarkerColorExpression(
      CORES_DE_STATUS_SOBRE_O_MAPA,
    ) as maplibregl.ExpressionSpecification;

    // Radius: regular 16, selected 20
    const circleRadiusExpression: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['get', 'is_selected'], true],
      20,
      16,
    ];

    // Stroke width: selected 4px, default 3px for depth
    const circleStrokeWidthExpression: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['get', 'is_selected'], true],
      4,
      3,
    ];

    // Subtle blur for selected markers (shadow effect)
    const circleBlurExpression: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['get', 'is_selected'], true],
      0.4,
      0,
    ];

    if (map.getSource(sourceId)) {
      void (map.getSource(sourceId) as maplibregl.GeoJSONSource).setData(data);
    } else {
      map.addSource(sourceId, {
        type: 'geojson',
        data,
      });
    }

    if (!map.getLayer(circleLayerId)) {
      map.addLayer({
        id: circleLayerId,
        type: 'circle',
        source: sourceId,
        paint: {
          'circle-color': circleColorExpression,
          'circle-radius': circleRadiusExpression,
          'circle-stroke-color': CORES_SOBRE_O_MAPA.branco,
          'circle-stroke-width': circleStrokeWidthExpression,
          'circle-blur': circleBlurExpression,
        },
      });
    } else {
      map.setPaintProperty(
        circleLayerId,
        'circle-color',
        circleColorExpression,
      );
      map.setPaintProperty(
        circleLayerId,
        'circle-radius',
        circleRadiusExpression,
      );
      map.setPaintProperty(
        circleLayerId,
        'circle-stroke-width',
        circleStrokeWidthExpression,
      );
      map.setPaintProperty(circleLayerId, 'circle-blur', circleBlurExpression);
    }

    if (!map.getLayer(labelLayerId)) {
      map.addLayer({
        id: labelLayerId,
        type: 'symbol',
        source: sourceId,
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 13,
          // Use a single font stack available in the OpenFreeMap sprites
          // to avoid 404s for combined font stacks.
          'text-font': ['Noto Sans Bold'],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': CORES_SOBRE_O_MAPA.branco,
          'text-halo-color': withOpacity(CORES_SOBRE_O_MAPA.sombra, 0.3),
          'text-halo-width': 0.8,
        },
      });
    }

    const handleMarkerClick = (e: maplibregl.MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const id = feature?.properties?.id as string | undefined;
      if (!id) return;

      const pino = pinoPorParadaId.get(id);
      const parada = pino?.principal ?? paradaLookup.get(id);
      if (!parada) return;

      const acao = acaoDoToqueNoPino(
        pino?.membros ?? [parada],
        selectedParadaIdRef.current,
        onSelectedMarkerPressRef.current != null,
      );
      if (acao === 'abrir-acoes') {
        onSelectedMarkerPressRef.current?.(parada.id);
      } else {
        onMarkerPress?.(parada.id);
      }
      openPopup(parada, pino?.membros);
    };

    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = 'pointer';
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = '';
    };

    map.on('click', circleLayerId, handleMarkerClick);
    map.on('click', labelLayerId, handleMarkerClick);
    map.on('mouseenter', circleLayerId, handleMouseEnter);
    map.on('mouseleave', circleLayerId, handleMouseLeave);
    map.on('mouseenter', labelLayerId, handleMouseEnter);
    map.on('mouseleave', labelLayerId, handleMouseLeave);

    return () => {
      map.off('click', circleLayerId, handleMarkerClick);
      map.off('click', labelLayerId, handleMarkerClick);
      map.off('mouseenter', circleLayerId, handleMouseEnter);
      map.off('mouseleave', circleLayerId, handleMouseLeave);
      map.off('mouseenter', labelLayerId, handleMouseEnter);
      map.off('mouseleave', labelLayerId, handleMouseLeave);
    };
  }, [
    mapLoaded,
    markerFeatures,
    onMarkerPress,
    openPopup,
    paradaLookup,
    pinoPorParadaId,
  ]);

  // Enquadra as paradas quando o mapa carrega e de novo só se a área mudar
  // (selecionar, re-render e refetch não devolvem o mapa à visão geral).
  useEffect(() => {
    if (!bounds || !mapRef.current || !mapLoaded) return;
    mapRef.current.fitBounds(bounds, {
      padding: 50,
      maxZoom: 15,
      duration: 500,
    });
  }, [mapLoaded, bounds]);

  // Pinos da unidade (sede, ou partida e chegada): `Marker` HTML, porque a
  // fonte do estilo não tem glifo de ícone. Recriados quando os pontos mudam.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    const marcadores = pontosUnidade.map((ponto) =>
      new maplibregl.Marker({
        element: criarElementoDoPinoDaUnidade(ponto, 28, () => {
          // O pino barra a propagação, então o 'click' do mapa (que limpava a
          // seleção) não chega: avisa aqui. Sem isso a parada selecionada
          // seguia acesa e o próximo toque nela abria as ações direto.
          onMapPressRef.current?.();
          openPopup(ponto.ponto, ponto.membros, ponto);
        }),
      })
        .setLngLat([ponto.ponto.longitude!, ponto.ponto.latitude!])
        .addTo(map),
    );

    return () => {
      marcadores.forEach((m) => m.remove());
    };
  }, [mapLoaded, pontosUnidade, openPopup]);

  // Seleção resolvida a cada render; o efeito abaixo só age quando o
  // CONTEÚDO dela muda, não quando um refetch entrega objetos novos.
  const selecao = useMemo(() => {
    if (!selectedParadaId) return null;
    const parada = paradasComCoord.find((p) => p.id === selectedParadaId);
    if (!parada) return null;

    // Partida ou chegada: o pino que a contém (a sede, quando coincidem).
    const ponto = pontoQueContem(pontosUnidade, parada.id) ?? null;
    if (ponto) {
      return { alvo: ponto.ponto, membros: ponto.membros, ponto };
    }
    const pino = pinoPorParadaId.get(parada.id);
    const alvo = pino?.principal ?? parada;
    const membros = pino?.membros ?? [alvo];
    return { alvo, membros, ponto: null };
  }, [selectedParadaId, paradasComCoord, pontosUnidade, pinoPorParadaId]);
  const selecaoRef = useRef(selecao);
  useEffect(() => {
    selecaoRef.current = selecao;
  }, [selecao]);
  // Popup reabre se a seleção ou o conteúdo mostrado mudar (ex.: status pelo
  // realtime, ordem ao reordenar). O id selecionado entra porque serviços do
  // mesmo local dividem o pino (e o alvo).
  const chaveDoPopup = selecao
    ? [
        selectedParadaId,
        selecao.alvo.id,
        selecao.alvo.latitude,
        selecao.alvo.longitude,
        selecao.ponto?.tipo ?? '',
        ...selecao.membros.map(
          (m) =>
            `${m.id}:${m.ordem}:${m.tipo}:${m.status}:${m.destinatario ?? ''}:${m.telefone ?? ''}:${m.endereco}`,
        ),
      ].join('|')
    : null;
  // A câmera só voa quando a seleção ou a posição dela muda.
  const chaveDoVoo = selecao
    ? `${selectedParadaId}:${selecao.alvo.latitude},${selecao.alvo.longitude}`
    : null;

  // Handle selected parada: popup
  useEffect(() => {
    const atual = selecaoRef.current;
    if (!chaveDoPopup || !atual || !mapRef.current || !mapLoaded) return;
    openPopup(atual.alvo, atual.membros, atual.ponto);
  }, [chaveDoPopup, mapLoaded, openPopup]);

  // Handle selected parada: pan to marker
  useEffect(() => {
    const alvo = selecaoRef.current?.alvo;
    if (!chaveDoVoo || !alvo || !mapRef.current || !mapLoaded) return;
    if (alvo.latitude != null && alvo.longitude != null) {
      mapRef.current.flyTo(
        opcoesDoFlyToDaSelecao([alvo.longitude, alvo.latitude]),
      );
    }
  }, [chaveDoVoo, mapLoaded]);

  // "há 12 min": idade da posição, recalculada por um relógio de 30 s.
  const idadeDaPosicao = useIdadeDaPosicao(motoristaLocation?.timestamp);

  // Render live motorista marker as a DOM Marker.
  // On first render: creates the element and marker, stores it in motoristaMarkerRef.
  // On subsequent location changes: reuses the existing marker via setLngLat (no re-create).
  // When location becomes null: removes the marker and clears the ref.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (!motoristaLocation) {
      motoristaMarkerRef.current?.remove();
      motoristaMarkerRef.current = null;
      motoristaElementoRef.current = null;
      motoristaIdadeRef.current = null;
      return;
    }

    const lngLat: [number, number] = [
      motoristaLocation.longitude,
      motoristaLocation.latitude,
    ];

    if (motoristaMarkerRef.current) {
      // Existing marker — just move it, no DOM re-create
      motoristaMarkerRef.current.setLngLat(lngLat);
      return;
    }

    // First render — create element + marker. Cores de CORES_SOBRE_O_MAPA: o
    // mapa é sempre claro, e o tema (que nem entra nas dependências) se
    // inverteria no escuro.
    const el = document.createElement('div');
    el.className = 'motorista-marker';
    el.setAttribute('role', 'img');
    el.style.cssText = `position:relative;width:20px;height:20px;border-radius:50%;background:${CORES_SOBRE_O_MAPA.marca};border:3px solid ${CORES_SOBRE_O_MAPA.branco};box-shadow:0 0 0 2px rgba(0,0,0,0.2);cursor:pointer;`;
    // A idade fica abaixo do ponto, fora do fluxo: o centro do ponto segue
    // sendo a coordenada (âncora "center" do Marker).
    const idade = document.createElement('span');
    idade.className = 'motorista-marker-idade';
    idade.style.cssText = `position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:4px;padding:1px 6px;border-radius:8px;background:${CORES_SOBRE_O_MAPA.branco};color:${CORES_SOBRE_O_MAPA.sombra};font:600 11px/16px sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.25);pointer-events:none;`;
    el.appendChild(idade);
    motoristaElementoRef.current = el;
    motoristaIdadeRef.current = idade;

    motoristaMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat(lngLat)
      .addTo(map);
  }, [mapLoaded, motoristaLocation]);

  // Texto da idade e rótulo acessível: só o texto muda, o marcador fica.
  useEffect(() => {
    const el = motoristaElementoRef.current;
    const idade = motoristaIdadeRef.current;
    if (!el || !idade) return;
    idade.textContent = idadeDaPosicao;
    idade.style.display = idadeDaPosicao ? '' : 'none';
    const nome = motoristaNome ? `Motorista: ${motoristaNome}` : 'Motorista';
    el.setAttribute(
      'aria-label',
      idadeDaPosicao ? `${nome}, posição ${idadeDaPosicao}` : nome,
    );
  }, [idadeDaPosicao, motoristaNome, motoristaLocation, mapLoaded]);

  // Unmount cleanup: remove the motorista marker if it exists
  useEffect(() => {
    return () => {
      motoristaMarkerRef.current?.remove();
      motoristaMarkerRef.current = null;
      motoristaElementoRef.current = null;
      motoristaIdadeRef.current = null;
    };
  }, []);

  if (erroMapa) {
    return (
      <MapaEsquematicoWeb
        diagnostico={diagnosticoDoErroMapa(erroMapa)}
        onRetry={handleRetry}
        paradasComCoord={paradasComCoord}
        pontosUnidade={pontosUnidade}
        pinos={pinos}
        polylineCoordinates={polylineCoordinates}
        selectedParadaId={selectedParadaId}
        onMarkerPress={onMarkerPress}
        onSelectedMarkerPress={onSelectedMarkerPress}
        onMapPress={onMapPress}
        motoristaLocation={motoristaLocation}
        motoristaNome={motoristaNome}
        idadeDaPosicao={idadeDaPosicao}
        unidadeNome={unidadeNome}
      />
    );
  }

  return (
    <View style={styles.container}>
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: '100%',
          minHeight: 400,
        }}
      />
      {!mapLoaded && (
        // O testID é o gancho dos testes: `mapLoaded` só vira true no evento
        // `load` do maplibre, então a ausência deste nó significa que o mapa
        // terminou de carregar de verdade. Sem ele, o único sinal seria o texto
        // do rótulo — e screenshot não serve, porque os testes mascaram o mapa.
        <View style={styles.loadingOverlay} testID="mapa-web-carregando">
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Carregando mapa...</Text>
        </View>
      )}
      {routeError && polylineCoordinates.length < 2 && (
        <TouchableOpacity
          style={styles.routeErrorBadge}
          onPress={() => void refetchRoute()}
          accessibilityRole="button"
          accessibilityLabel={`${routeError} Tentar novamente`}
        >
          <Text style={styles.routeErrorText}>
            Trajeto indisponível · Tentar novamente
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 400,
    position: 'relative',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.disabled,
  },
  loadingText: {
    marginTop: theme.spacing['2.5'],
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  routeErrorBadge: {
    position: 'absolute',
    top: theme.spacing['3'],
    left: theme.spacing['3'],
    maxWidth: 260,
    backgroundColor: withOpacity(theme.colors.error, 0.94),
    paddingHorizontal: theme.spacing['3'],
    paddingVertical: theme.spacing['2'],
    borderRadius: theme.borderRadius.md,
  },
  routeErrorText: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.white,
    textAlign: 'center',
  },
}));
