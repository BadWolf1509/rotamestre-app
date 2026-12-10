/**
 * MapaEsquematicoWeb - Visualização esquemática 2D local em SVG para fallback
 * quando o mapa WebGL2 (MapLibre) não pode inicializar ou perde o contexto.
 *
 * Não depende de provedor externo de tiles nem de WebGL, mantendo visíveis a
 * geometria da rota, a sede, as paradas clicáveis, a posição ao vivo do
 * motorista e atalhos para abrir no Google Maps.
 */

import { Ionicons } from '@expo/vector-icons';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
} from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import {
  CORES_DE_STATUS_SOBRE_O_MAPA,
  CORES_SOBRE_O_MAPA,
} from '@/components/map/coresSobreOMapa';
import {
  ESPEC_DO_PONTO,
  rotuloAcessivelDoPonto,
  type PontoDaUnidade,
} from '@/components/map/pontosDaUnidade';
import {
  criarProjecaoEsquematica,
  type PontoGeo,
} from '@/components/map/projecaoEsquematica';
import { acaoDoToqueNoPino } from '@/components/map/toqueNoPino';
import {
  montarUrlPosicaoGoogleMaps,
  montarUrlRotaFallbackGoogleMaps,
  type DiagnosticoMapaWeb,
} from '@/lib/maplibreDiagnostico';
import type { PinoPorLocal } from '@/lib/motorista/pinosPorLocal';
import type { MotoristaLocation } from '@/types/notifications';
import type { ParadaMapItem } from '@/types/parada-map';
import { withOpacity } from '@/utils/color';
import { getMarkerFillColor } from '@/utils/mapMarkerColors';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

const SVG_LARGURA = 640;
const SVG_ALTURA = 280;
const SVG_GRADE_PASSO = 40;

const ROTULO_STATUS: Record<string, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  pulada: 'Pulada',
};

interface MapaEsquematicoWebProps {
  diagnostico: DiagnosticoMapaWeb;
  onRetry: () => void;
  paradasComCoord: ParadaMapItem[];
  pontosUnidade: Array<PontoDaUnidade<ParadaMapItem>>;
  pinos: Array<PinoPorLocal<ParadaMapItem>>;
  polylineCoordinates: Array<[number, number]>;
  selectedParadaId?: string | null;
  onMarkerPress?: (paradaId: string) => void;
  onSelectedMarkerPress?: (paradaId: string) => void;
  onMapPress?: () => void;
  motoristaLocation?: MotoristaLocation | null;
  motoristaNome?: string;
  idadeDaPosicao?: string;
  unidadeNome?: string;
}

function abrirUrlExterna(url: string) {
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function MapaEsquematicoWeb({
  diagnostico,
  onRetry,
  paradasComCoord,
  pontosUnidade,
  pinos,
  polylineCoordinates,
  selectedParadaId,
  onMarkerPress,
  onSelectedMarkerPress,
  onMapPress,
  motoristaLocation,
  motoristaNome,
  idadeDaPosicao,
  unidadeNome,
}: MapaEsquematicoWebProps) {
  const { theme } = useUnistyles();
  const [pontoUnidadeSelecionadoId, setPontoUnidadeSelecionadoId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (selectedParadaId) {
      setPontoUnidadeSelecionadoId(null);
    }
  }, [selectedParadaId]);

  const urlRotaGoogleMaps = useMemo(
    () => montarUrlRotaFallbackGoogleMaps(paradasComCoord),
    [paradasComCoord],
  );

  const urlMotoristaGoogleMaps = useMemo(
    () =>
      montarUrlPosicaoGoogleMaps(
        motoristaLocation?.latitude,
        motoristaLocation?.longitude,
      ),
    [motoristaLocation?.latitude, motoristaLocation?.longitude],
  );

  const pontosParaProjecao = useMemo<PontoGeo[]>(() => {
    const pontos: PontoGeo[] = [];

    for (const [lng, lat] of polylineCoordinates) {
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        pontos.push({ latitude: lat, longitude: lng });
      }
    }
    for (const ponto of pontosUnidade) {
      if (ponto.ponto.latitude != null && ponto.ponto.longitude != null) {
        pontos.push({
          latitude: ponto.ponto.latitude,
          longitude: ponto.ponto.longitude,
        });
      }
    }
    for (const pino of pinos) {
      if (pino.principal.latitude != null && pino.principal.longitude != null) {
        pontos.push({
          latitude: pino.principal.latitude,
          longitude: pino.principal.longitude,
        });
      }
    }
    if (
      motoristaLocation &&
      Number.isFinite(motoristaLocation.latitude) &&
      Number.isFinite(motoristaLocation.longitude)
    ) {
      pontos.push({
        latitude: motoristaLocation.latitude,
        longitude: motoristaLocation.longitude,
      });
    }

    return pontos;
  }, [polylineCoordinates, pontosUnidade, pinos, motoristaLocation]);

  const projecao = useMemo(
    () => criarProjecaoEsquematica(pontosParaProjecao, SVG_LARGURA, SVG_ALTURA),
    [pontosParaProjecao],
  );

  const trajetoSvg = useMemo(() => {
    if (!projecao) return null;

    if (polylineCoordinates.length >= 2) {
      const coords = polylineCoordinates
        .map(([lng, lat]) => projecao({ latitude: lat, longitude: lng }))
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
      return { points: coords, estimado: false };
    }

    const ordenadas = [...paradasComCoord]
      .filter((p) => p.latitude != null && p.longitude != null)
      .sort((a, b) => a.ordem - b.ordem);
    if (ordenadas.length < 2) return null;

    const coords = ordenadas
      .map((p) =>
        projecao({
          latitude: p.latitude as number,
          longitude: p.longitude as number,
        }),
      )
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    return { points: coords, estimado: true };
  }, [projecao, polylineCoordinates, paradasComCoord]);

  const pontoUnidadeSelecionado = useMemo(() => {
    if (!pontoUnidadeSelecionadoId) return null;
    return (
      pontosUnidade.find((p) => p.ponto.id === pontoUnidadeSelecionadoId) ??
      null
    );
  }, [pontoUnidadeSelecionadoId, pontosUnidade]);

  const pinoSelecionado = useMemo(() => {
    if (!selectedParadaId) return null;
    return (
      pinos.find((pino) =>
        pino.membros.some((m) => m.id === selectedParadaId),
      ) ?? null
    );
  }, [selectedParadaId, pinos]);

  const handleSelecionarPino = useCallback(
    (pino: PinoPorLocal<ParadaMapItem>) => {
      setPontoUnidadeSelecionadoId(null);
      const acao = acaoDoToqueNoPino(
        pino.membros,
        selectedParadaId,
        onSelectedMarkerPress != null,
      );
      if (acao === 'abrir-acoes') {
        onSelectedMarkerPress?.(pino.principal.id);
      } else {
        onMarkerPress?.(pino.principal.id);
      }
    },
    [selectedParadaId, onSelectedMarkerPress, onMarkerPress],
  );

  const handleSelecionarUnidade = useCallback(
    (ponto: PontoDaUnidade<ParadaMapItem>) => {
      setPontoUnidadeSelecionadoId(ponto.ponto.id);
      onMapPress?.();
    },
    [onMapPress],
  );

  const handleFundoClick = useCallback(() => {
    setPontoUnidadeSelecionadoId(null);
    onMapPress?.();
  }, [onMapPress]);

  const handleKeyActivate = useCallback(
    (event: KeyboardEvent<SVGGElement>, acao: () => void) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      acao();
    },
    [],
  );

  const motoristaProjetado = useMemo(() => {
    if (
      !projecao ||
      !motoristaLocation ||
      !Number.isFinite(motoristaLocation.latitude) ||
      !Number.isFinite(motoristaLocation.longitude)
    ) {
      return null;
    }
    return projecao({
      latitude: motoristaLocation.latitude,
      longitude: motoristaLocation.longitude,
    });
  }, [projecao, motoristaLocation]);

  const textoBotaoMotorista = idadeDaPosicao
    ? `Ver motorista (${idadeDaPosicao})`
    : 'Ver motorista no Maps';

  const rotuloMotoristaSvg = useMemo(() => {
    const base = motoristaNome?.trim() || 'Motorista';
    const curto = base.length > 18 ? `${base.slice(0, 17)}…` : base;
    return idadeDaPosicao ? `${curto} · ${idadeDaPosicao}` : curto;
  }, [motoristaNome, idadeDaPosicao]);

  return (
    <View style={styles.container}>
      <View style={styles.banner} testID="mapa-web-erro-banner">
        <View style={styles.bannerHeader}>
          <Ionicons
            name="warning-outline"
            size={18}
            color={theme.colors.warningDark}
          />
          <View style={styles.bannerTexts}>
            <Text style={styles.bannerTitle}>{diagnostico.titulo}</Text>
            <Text style={styles.bannerDescription}>
              {diagnostico.descricao} {diagnostico.instrucao}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Tentar novamente"
          >
            <Ionicons
              name="refresh-outline"
              size={14}
              color={theme.colors.white}
            />
            <Text style={styles.primaryButtonText}>Tentar novamente</Text>
          </TouchableOpacity>

          {urlRotaGoogleMaps && (
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => abrirUrlExterna(urlRotaGoogleMaps)}
              accessibilityRole="button"
              accessibilityLabel="Abrir rota no Google Maps"
            >
              <Ionicons
                name="map-outline"
                size={14}
                color={theme.colors.primary}
              />
              <Text style={styles.secondaryButtonText}>
                Abrir rota no Google Maps
              </Text>
            </TouchableOpacity>
          )}

          {urlMotoristaGoogleMaps && (
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => abrirUrlExterna(urlMotoristaGoogleMaps)}
              accessibilityRole="button"
              accessibilityLabel={textoBotaoMotorista}
            >
              <Ionicons
                name="navigate-outline"
                size={14}
                color={theme.colors.primary}
              />
              <Text style={styles.secondaryButtonText}>
                {textoBotaoMotorista}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {projecao ? (
        <View style={styles.canvasWrapper} testID="mapa-web-esquematico">
          <svg
            viewBox={`0 0 ${SVG_LARGURA} ${SVG_ALTURA}`}
            width="100%"
            height="100%"
            role="img"
            aria-label="Visualização simplificada da rota"
            style={{ display: 'block', minHeight: 220, maxHeight: 280 }}
            onClick={handleFundoClick}
          >
            <defs>
              <pattern
                id="esquematico-grid"
                width={SVG_GRADE_PASSO}
                height={SVG_GRADE_PASSO}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${SVG_GRADE_PASSO} 0 L 0 0 0 ${SVG_GRADE_PASSO}`}
                  fill="none"
                  stroke={CORES_SOBRE_O_MAPA.contorno}
                  strokeWidth={1}
                />
              </pattern>
            </defs>

            <rect
              width={SVG_LARGURA}
              height={SVG_ALTURA}
              fill={CORES_SOBRE_O_MAPA.fundoEsquematico}
            />
            <rect
              width={SVG_LARGURA}
              height={SVG_ALTURA}
              fill="url(#esquematico-grid)"
            />

            {/* Indicador de norte */}
            <text
              x={SVG_LARGURA - 18}
              y={22}
              textAnchor="end"
              fontSize={11}
              fontWeight="700"
              fill={CORES_SOBRE_O_MAPA.textoSecundario}
            >
              N ↑
            </text>

            {/* Trajeto */}
            {trajetoSvg && (
              <polyline
                points={trajetoSvg.points}
                fill="none"
                stroke={CORES_SOBRE_O_MAPA.marca}
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={trajetoSvg.estimado ? 0.55 : 0.85}
                strokeDasharray={trajetoSvg.estimado ? '6 6' : undefined}
              />
            )}

            {/* Pinos da unidade (sede, partida, chegada) */}
            {pontosUnidade.map((ponto) => {
              const coord = projecao({
                latitude: ponto.ponto.latitude as number,
                longitude: ponto.ponto.longitude as number,
              });
              const tamanho = 28;
              const metade = tamanho / 2;
              const selecionado = pontoUnidadeSelecionadoId === ponto.ponto.id;

              return (
                <g
                  key={`${ponto.tipo}-${ponto.ponto.id}`}
                  transform={`translate(${coord.x.toFixed(1)}, ${coord.y.toFixed(1)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={rotuloAcessivelDoPonto(ponto)}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelecionarUnidade(ponto);
                  }}
                  onKeyDown={(e) =>
                    handleKeyActivate(e, () => handleSelecionarUnidade(ponto))
                  }
                >
                  {selecionado && (
                    <rect
                      x={-metade - 4}
                      y={-metade - 4}
                      width={tamanho + 8}
                      height={tamanho + 8}
                      rx={8}
                      fill="none"
                      stroke={CORES_SOBRE_O_MAPA.sede}
                      strokeWidth={2}
                      strokeOpacity={0.5}
                    />
                  )}
                  <rect
                    x={-metade}
                    y={-metade}
                    width={tamanho}
                    height={tamanho}
                    rx={6}
                    fill={CORES_SOBRE_O_MAPA.sede}
                    stroke={CORES_SOBRE_O_MAPA.branco}
                    strokeWidth={2}
                  />
                  <g transform="translate(-8, -8) scale(0.667)">
                    <path
                      d={ESPEC_DO_PONTO[ponto.tipo].svgPath}
                      fill={CORES_SOBRE_O_MAPA.branco}
                    />
                  </g>
                </g>
              );
            })}

            {/* Pinos das paradas */}
            {pinos.map((pino) => {
              const coord = projecao({
                latitude: pino.principal.latitude as number,
                longitude: pino.principal.longitude as number,
              });
              const selecionado = pino.membros.some(
                (m) => m.id === selectedParadaId,
              );
              const cor = getMarkerFillColor(
                pino.principal.status,
                CORES_DE_STATUS_SOBRE_O_MAPA,
              );
              const raio = selecionado ? 17 : 14;
              const statusTexto =
                ROTULO_STATUS[pino.principal.status] ?? pino.principal.status;

              return (
                <g
                  key={pino.principal.id}
                  transform={`translate(${coord.x.toFixed(1)}, ${coord.y.toFixed(1)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Parada ${pino.rotulo}, ${statusTexto}, ${pino.principal.endereco}`}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelecionarPino(pino);
                  }}
                  onKeyDown={(e) =>
                    handleKeyActivate(e, () => handleSelecionarPino(pino))
                  }
                >
                  {selecionado && (
                    <circle
                      r={raio + 4}
                      fill="none"
                      stroke={cor}
                      strokeWidth={2.5}
                      strokeOpacity={0.45}
                    />
                  )}
                  <circle
                    r={raio}
                    fill={cor}
                    stroke={CORES_SOBRE_O_MAPA.branco}
                    strokeWidth={2.5}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={pino.rotulo.length > 2 ? 10 : 12}
                    fontWeight="700"
                    fill={CORES_SOBRE_O_MAPA.branco}
                  >
                    {pino.rotulo}
                  </text>
                </g>
              );
            })}

            {/* Posição ao vivo do motorista */}
            {motoristaProjetado && (
              <g
                transform={`translate(${motoristaProjetado.x.toFixed(1)}, ${motoristaProjetado.y.toFixed(1)})`}
                aria-label={rotuloMotoristaSvg}
              >
                <circle
                  r={16}
                  fill={withOpacity(CORES_SOBRE_O_MAPA.marca, 0.24)}
                />
                <circle
                  r={7}
                  fill={CORES_SOBRE_O_MAPA.marca}
                  stroke={CORES_SOBRE_O_MAPA.branco}
                  strokeWidth={2.5}
                />
                <rect
                  x={-72}
                  y={12}
                  width={144}
                  height={18}
                  rx={6}
                  fill={CORES_SOBRE_O_MAPA.branco}
                  stroke={CORES_SOBRE_O_MAPA.contorno}
                  strokeWidth={1}
                />
                <text
                  x={0}
                  y={21}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={10}
                  fontWeight="600"
                  fill={CORES_SOBRE_O_MAPA.sombra}
                >
                  {rotuloMotoristaSvg}
                </text>
              </g>
            )}
          </svg>
        </View>
      ) : (
        <View style={styles.emptyCanvas}>
          <Ionicons
            name="location-outline"
            size={24}
            color={theme.colors.gray400}
          />
          <Text style={styles.emptyCanvasText}>
            Sem coordenadas suficientes para desenhar o trajeto.
          </Text>
        </View>
      )}

      {pontoUnidadeSelecionado ? (
        <View style={styles.footerBar} testID="mapa-web-esquematico-detalhe">
          <View style={styles.footerDetails}>
            <Text style={styles.footerTitle} numberOfLines={1}>
              {ESPEC_DO_PONTO[pontoUnidadeSelecionado.tipo].titulo}
              {unidadeNome ? ` · ${unidadeNome}` : ''}
            </Text>
            <Text style={styles.footerAddress} numberOfLines={1}>
              {pontoUnidadeSelecionado.ponto.endereco}
            </Text>
          </View>
        </View>
      ) : pinoSelecionado ? (
        <View style={styles.footerBar} testID="mapa-web-esquematico-detalhe">
          <View style={styles.footerDetails}>
            <Text style={styles.footerTitle} numberOfLines={1}>
              {pinoSelecionado.membros.length > 1
                ? `Paradas ${pinoSelecionado.rotulo}`
                : `Parada ${pinoSelecionado.principal.ordem}`}{' '}
              ·{' '}
              {ROTULO_STATUS[pinoSelecionado.principal.status] ??
                pinoSelecionado.principal.status}
            </Text>
            <Text style={styles.footerAddress} numberOfLines={1}>
              {pinoSelecionado.principal.endereco}
            </Text>
          </View>
          {onSelectedMarkerPress && (
            <TouchableOpacity
              style={styles.detailActionButton}
              onPress={() =>
                onSelectedMarkerPress(pinoSelecionado.principal.id)
              }
              accessibilityRole="button"
              accessibilityLabel="Ver ações da parada"
            >
              <Text style={styles.detailActionText}>Ver ações ›</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.footerBar}>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: CORES_SOBRE_O_MAPA.sede },
                ]}
              />
              <Text style={styles.legendText}>Sede</Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: CORES_DE_STATUS_SOBRE_O_MAPA.successDark },
                ]}
              />
              <Text style={styles.legendText}>Concluída</Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: CORES_DE_STATUS_SOBRE_O_MAPA.primary },
                ]}
              />
              <Text style={styles.legendText}>Em andamento</Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: CORES_DE_STATUS_SOBRE_O_MAPA.warningDark },
                ]}
              />
              <Text style={styles.legendText}>Pendente</Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: CORES_DE_STATUS_SOBRE_O_MAPA.gray500 },
                ]}
              />
              <Text style={styles.legendText}>Pulada</Text>
            </View>
            {motoristaLocation && (
              <View style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: CORES_SOBRE_O_MAPA.marca },
                  ]}
                />
                <Text style={styles.legendText}>Motorista</Text>
              </View>
            )}
          </View>
          <Text style={styles.simplifiedLabel}>Visualização simplificada</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    flex: 1,
    width: '100%',
    minHeight: 400,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  banner: {
    backgroundColor: theme.colors.warningLight,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: theme.spacing['3'],
    paddingVertical: theme.spacing['2.5'],
    gap: theme.spacing['2'],
  },
  bannerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing['2'],
  },
  bannerTexts: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '700',
    color: theme.colors.onWarning,
  },
  bannerDescription: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.onWarning,
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing['2'],
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing['2.5'],
    paddingVertical: theme.spacing['1.5'],
    borderRadius: theme.borderRadius.sm,
  },
  primaryButtonText: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.white,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: theme.spacing['2.5'],
    paddingVertical: theme.spacing['1.5'],
    borderRadius: theme.borderRadius.sm,
  },
  secondaryButtonText: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  canvasWrapper: {
    flex: 1,
    minHeight: 220,
    backgroundColor: CORES_SOBRE_O_MAPA.fundoEsquematico,
  },
  emptyCanvas: {
    flex: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing['2'],
    padding: theme.spacing['4'],
    backgroundColor: theme.colors.surface,
  },
  emptyCanvasText: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.spacing['2'],
    paddingHorizontal: theme.spacing['3'],
    paddingVertical: theme.spacing['2'],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  footerDetails: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  footerTitle: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '700',
    color: theme.colors.text,
  },
  footerAddress: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  detailActionButton: {
    paddingHorizontal: theme.spacing['2'],
    paddingVertical: theme.spacing['1'],
  },
  detailActionText: {
    fontSize: theme.typography.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing['2.5'],
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing['1'],
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  simplifiedLabel: {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
}));
