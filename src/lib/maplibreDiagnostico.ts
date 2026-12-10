/**
 * Classificação de falhas do mapa web (MapLibre / WebGL2 / rede) e utilitários
 * de diagnóstico e links externos para fallback operacional.
 */

import { ehPontoDaUnidade } from '@/components/map/pontosDaUnidade';
import { temCoordenadaValida } from '@/lib/motorista/coordenadaValida';

export type CausaErroMapaWeb =
  | 'webgl2_indisponivel'
  | 'estilo_rede'
  | 'contexto_perdido'
  | 'carregamento'
  | 'inicializacao';

export interface DiagnosticoMapaWeb {
  causa: CausaErroMapaWeb;
  titulo: string;
  descricao: string;
  instrucao: string;
}

function extrairNomeEMensagem(error: unknown): {
  name: string;
  message: string;
} {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  if (typeof error === 'object' && error !== null) {
    const obj = error as { name?: unknown; message?: unknown };
    return {
      name: typeof obj.name === 'string' ? obj.name : '',
      message: typeof obj.message === 'string' ? obj.message : '',
    };
  }
  return { name: '', message: typeof error === 'string' ? error : '' };
}

export function classificarErroInicializacaoMapa(
  error: unknown,
): CausaErroMapaWeb {
  const { name, message } = extrairNomeEMensagem(error);

  if (
    name === 'GPUInitializationError' ||
    /webgl2|webgl|failed to initialize webgl/i.test(message)
  ) {
    return 'webgl2_indisponivel';
  }

  if (
    name === 'TypeError' ||
    name === 'SyntaxError' ||
    /openfreemap|style error|failed to fetch|network/i.test(message)
  ) {
    return 'estilo_rede';
  }

  return 'inicializacao';
}

const DIAGNOSTICOS: Record<
  CausaErroMapaWeb,
  Omit<DiagnosticoMapaWeb, 'causa'>
> = {
  webgl2_indisponivel: {
    titulo: 'Mapa interativo indisponível neste navegador',
    descricao:
      'O navegador está sem suporte a WebGL2 (aceleração gráfica desativada ou driver de vídeo bloqueado).',
    instrucao:
      'No Chrome, abra chrome://settings/system, ative "Usar aceleração gráfica quando disponível" e reinicie o navegador.',
  },
  estilo_rede: {
    titulo: 'Não foi possível carregar o mapa pela rede',
    descricao:
      'A conexão com o servidor de mapas foi bloqueada ou interrompida nesta rede.',
    instrucao:
      'Verifique se o firewall ou proxy da rede libera o serviço de mapas e tente novamente.',
  },
  contexto_perdido: {
    titulo: 'O mapa perdeu a conexão gráfica',
    descricao: 'O navegador interrompeu o contexto WebGL do mapa.',
    instrucao: 'Clique em "Tentar novamente" ou recarregue a página.',
  },
  carregamento: {
    titulo: 'Erro ao carregar o mapa',
    descricao: 'Não foi possível carregar o mapa interativo no momento.',
    instrucao:
      'Tente novamente em instantes ou use a visualização alternativa abaixo.',
  },
  inicializacao: {
    titulo: 'Erro ao inicializar o mapa',
    descricao: 'Não foi possível iniciar o mapa interativo neste navegador.',
    instrucao: 'Tente novamente ou recarregue a página.',
  },
};

export function diagnosticoDoErroMapa(
  causa: CausaErroMapaWeb,
): DiagnosticoMapaWeb {
  return {
    causa,
    ...DIAGNOSTICOS[causa],
  };
}

type ParadaFallback = {
  ordem: number;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  is_checkpoint?: boolean | null;
};

const MAX_PARADAS_GOOGLE_MAPS = 9; // 8 waypoints + 1 destino

function formatarPonto(p: {
  latitude?: number | null;
  longitude?: number | null;
}): string {
  return `${p.latitude},${p.longitude}`;
}

export function montarUrlRotaFallbackGoogleMaps(
  paradas: ReadonlyArray<ParadaFallback>,
): string | null {
  const validas = paradas.filter(temCoordenadaValida);
  if (validas.length === 0) return null;

  const unidadeOrdenada = validas
    .filter(ehPontoDaUnidade)
    .sort((a, b) => a.ordem - b.ordem);
  const reaisOrdenadas = validas
    .filter((p) => !ehPontoDaUnidade(p))
    .sort((a, b) => a.ordem - b.ordem);

  if (reaisOrdenadas.length === 0) {
    const sede = unidadeOrdenada[0];
    return `https://www.google.com/maps/search/?api=1&query=${formatarPonto(sede)}`;
  }

  let selecionadas = reaisOrdenadas;
  if (reaisOrdenadas.length > MAX_PARADAS_GOOGLE_MAPS) {
    const pendentes = reaisOrdenadas.filter(
      (p) => p.status !== 'concluida' && p.status !== 'pulada',
    );
    selecionadas =
      pendentes.length > 0
        ? pendentes.slice(0, MAX_PARADAS_GOOGLE_MAPS)
        : reaisOrdenadas.slice(0, MAX_PARADAS_GOOGLE_MAPS);
  }

  const partida = unidadeOrdenada[0];
  if (selecionadas.length === 1 && !partida) {
    return `https://www.google.com/maps/search/?api=1&query=${formatarPonto(selecionadas[0])}`;
  }

  const originParam = partida ? `origin=${formatarPonto(partida)}&` : '';
  const destino = formatarPonto(selecionadas[selecionadas.length - 1]);
  const waypoints = selecionadas.slice(0, -1).map(formatarPonto).join('%7C');
  const waypointsParam = waypoints ? `&waypoints=${waypoints}` : '';

  return `https://www.google.com/maps/dir/?api=1&${originParam}destination=${destino}${waypointsParam}&travelmode=driving`;
}

export function montarUrlPosicaoGoogleMaps(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): string | null {
  if (!temCoordenadaValida({ latitude, longitude })) {
    return null;
  }
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}
