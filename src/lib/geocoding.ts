/**
 * Geocoding Service - ViaCEP + Google
 *
 * Serviço unificado de geocodificação que combina:
 * 1. ViaCEP (gratuito) - Quando usuário digita um CEP
 * 2. Google Places (pago) - Para busca de endereços por texto
 *
 * Estratégia simplificada:
 * - CEP é detectado automaticamente e resolvido via ViaCEP (gratuito)
 * - Busca por texto usa Google Places (cobertura completa no Brasil)
 * - Photon: geocodificação reversa, coords de CEP e fallback quando o Google
 *   falha (429 do teto diário por usuário, erro, timeout) — na busca por
 *   texto e na coordenada da sugestão do Google
 *
 * @example
 * ```ts
 * import { geocodingService } from '@/lib/geocoding';
 *
 * // Autocomplete de endereço
 * const suggestions = await geocodingService.autocomplete('Rua Antonio Leite');
 *
 * // Busca por CEP
 * const suggestions = await geocodingService.autocomplete('58068-504');
 * ```
 */

import {
  googleEsgotadoAte,
  googlePlacesService,
  GooglePlaceSuggestion,
} from '@/lib/googlePlaces';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import { logger } from '@/lib/logger';
import { photonService, PhotonPlaceSuggestion } from '@/lib/photon';
import { gerarUuid } from '@/lib/uuid';
import { viacepService, ViaCEPPlaceSuggestion } from '@/lib/viacep';

import type { PlaceSuggestion } from './google-shared';
import type { Coordenadas, EnderecoGeocodificado } from '../types/endereco';

// ============================================================================
// TYPES
// ============================================================================

/**
 * Fonte do resultado de geocodificação
 */
type GeocodingSource = 'google' | 'viacep' | 'photon';

/**
 * Sugestão unificada com metadados de fonte
 */
export interface UnifiedPlaceSuggestion extends PlaceSuggestion {
  coordinates?: Coordenadas;
  source: GeocodingSource;
  cep?: string;
  /** Cidade e UF que a própria fonte trouxe (Photon): dispensam o details. */
  cidade?: string;
  estado?: string;
  /** Indica se precisa de chamada extra para obter coordenadas */
  needsCoordinates?: boolean;
}

/**
 * Estatísticas de uso do serviço (para monitoramento de custos)
 */
export interface GeocodingStats {
  googleCalls: number;
  viacepCalls: number;
}

// ============================================================================
// STATISTICS (in-memory, resets on app restart)
// ============================================================================

const stats: GeocodingStats = {
  googleCalls: 0,
  viacepCalls: 0,
};

// ============================================================================
// ENDEREÇO DA SUGESTÃO ESCOLHIDA
// ============================================================================

/**
 * O place_id é do Google? Os ids sintéticos do ViaCEP (`cep_…`) e do Photon
 * (`osm_…`) não são, e o details do Google não os resolve — chamar assim
 * gasta a cota diária sem preencher nada.
 */
export function ehPlaceIdDoGoogle(placeId: string): boolean {
  return (
    placeId.length > 0 &&
    !placeId.startsWith('cep_') &&
    !placeId.startsWith('osm_')
  );
}

/** O que a sugestão escolhida (Photon) já sabe do endereço. */
export interface DadosDeEnderecoDaSugestao {
  cidade?: string;
  /** UF (sigla). */
  estado?: string;
  cep?: string;
}

/** Cidade, UF e CEP prontos para os campos; vazio quando não se sabe. */
export interface EnderecoDaSugestao {
  cidade: string;
  estado: string;
  cep: string;
}

/**
 * Cidade, UF e CEP de uma sugestão do Photon, sem passar pelo Google.
 * Cidade e UF do Photon valem como vieram (o ViaCEP nem é chamado). Faltando
 * algum, o ViaCEP completa pelo CEP da sugestão; sem CEP, ficam vazios para o
 * gestor preencher.
 */
export async function completarEnderecoDaSugestao(
  dados: DadosDeEnderecoDaSugestao = {},
): Promise<EnderecoDaSugestao> {
  const resultado: EnderecoDaSugestao = {
    cidade: dados.cidade ?? '',
    estado: dados.estado ?? '',
    cep: dados.cep ?? '',
  };
  if ((resultado.cidade && resultado.estado) || !resultado.cep) {
    return resultado;
  }

  const porCep = await viacepService.searchByCEP(resultado.cep);
  if (!porCep) return resultado;

  return {
    ...resultado,
    cidade: resultado.cidade || porCep.cidade || '',
    estado: resultado.estado || porCep.uf || '',
  };
}

/** Resultado de `resolverSugestao`: o ponto e o quanto ele vale. */
export interface SugestaoResolvida {
  coordenadas: Coordenadas;
  /** `exata`: o Google conhece o número; `aproximada`: ponto da via ou do CEP. */
  precisao: Extract<PrecisaoDoLocal, 'exata' | 'aproximada'>;
  descricao: string;
}

/** Sugestão já com o ponto e o quanto ele vale. */
type SugestaoComCoordenadas = UnifiedPlaceSuggestion & {
  coordinates: Coordenadas;
  precisao: SugestaoResolvida['precisao'];
};

export interface OpcoesResolverSugestao {
  sessionToken?: string;
  /** Número que a pessoa digitou, quando a sugestão escolhida não o traz. */
  numeroDigitado?: string;
  /** Consulta com o número enxertado (ex.: "Rua X, 430, Cidade"). */
  descricaoComNumero?: string;
  locationBias?: Coordenadas;
}

/** O número aparece isolado no texto (430 não casa com 1430)? */
function contemNumeroIsolado(texto: string, numero: string): boolean {
  const escapado = numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\D)${escapado}(?!\\d)`).test(texto);
}

// ============================================================================
// CONFIGURATION
// ============================================================================

interface GeocodingConfig {
  /** Habilitar detecção automática de CEP */
  enableCEPDetection: boolean;
}

const defaultConfig: GeocodingConfig = {
  enableCEPDetection: true,
};

let config: GeocodingConfig = { ...defaultConfig };

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Converte GooglePlaceSuggestion para UnifiedPlaceSuggestion
 */
function fromGoogle(suggestion: GooglePlaceSuggestion): UnifiedPlaceSuggestion {
  return {
    place_id: suggestion.place_id,
    description: suggestion.description,
    structured_formatting: suggestion.structured_formatting,
    coordinates: suggestion.coordinates,
    source: 'google',
    needsCoordinates: !suggestion.coordinates, // Google autocomplete não retorna coords
  };
}

/**
 * Converte PhotonPlaceSuggestion (fallback do Google) para
 * UnifiedPlaceSuggestion — o Photon já devolve a coordenada.
 */
function fromPhoton(suggestion: PhotonPlaceSuggestion): UnifiedPlaceSuggestion {
  return {
    place_id: suggestion.place_id,
    description: suggestion.description,
    structured_formatting: suggestion.structured_formatting,
    coordinates: suggestion.coordinates,
    source: 'photon',
    needsCoordinates: false,
    ...(suggestion.cidade ? { cidade: suggestion.cidade } : {}),
    ...(suggestion.estado ? { estado: suggestion.estado } : {}),
    ...(suggestion.cep ? { cep: suggestion.cep } : {}),
  };
}

/**
 * Converte ViaCEPPlaceSuggestion para UnifiedPlaceSuggestion
 * @param suggestion - Sugestão do ViaCEP
 * @param numero - Número do endereço (opcional, extraído do input do usuário)
 */
function fromViaCEP(
  suggestion: ViaCEPPlaceSuggestion,
  numero?: string,
): UnifiedPlaceSuggestion {
  // Se tem número, adicionar à descrição
  let description = suggestion.description;
  let mainText = suggestion.structured_formatting.main_text;

  if (numero) {
    // Adiciona número após o logradouro (antes da primeira vírgula)
    const commaIndex = description.indexOf(',');
    if (commaIndex > 0) {
      description =
        description.slice(0, commaIndex) +
        ', ' +
        numero +
        description.slice(commaIndex);
    } else {
      description = description + ', ' + numero;
    }
    // Adiciona número ao texto principal também
    mainText = mainText + ', ' + numero;
  }

  return {
    place_id: suggestion.place_id + (numero ? `_${numero}` : ''),
    description,
    structured_formatting: {
      main_text: mainText,
      secondary_text: suggestion.structured_formatting.secondary_text,
    },
    source: 'viacep',
    cep: suggestion.cep,
    needsCoordinates: true, // ViaCEP não fornece coordenadas
  };
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Serviço híbrido de geocodificação.
 * Combina Photon (gratuito) + Google (fallback) + ViaCEP (para CEPs).
 */
export const geocodingService = {
  /**
   * Autocomplete de endereços (ViaCEP + Google)
   *
   * Estratégia de busca:
   * 1. Se for CEP → busca via ViaCEP (gratuito, dados dos Correios)
   * 2. Caso contrário → Google Places (cobertura completa no Brasil)
   *
   * @param input - Texto digitado pelo usuário
   * @param locationBias - Coordenadas para priorizar resultados próximos
   * @param sessionToken - Sessão de cobrança do Places: o mesmo token nas
   *   consultas de uma digitação e no detalhe da sugestão escolhida faz o
   *   Google cobrar a sessão, não cada consulta (ver `AddressAutocomplete`).
   * @returns Lista de sugestões unificadas
   */
  async autocomplete(
    input: string,
    locationBias?: Coordenadas,
    sessionToken?: string,
  ): Promise<UnifiedPlaceSuggestion[]> {
    if (!input || input.length < 3) {
      return [];
    }

    // 1. Detectar se contém CEP (pode ter número junto: "58068-504, 100")
    if (config.enableCEPDetection && viacepService.containsCEP(input)) {
      const cep = viacepService.extractCEP(input);
      if (cep) {
        stats.viacepCalls++;
        const cepResult = await viacepService.searchByCEP(cep);
        if (cepResult) {
          // Extrair número se o usuário digitou (ex: "58068-504, 100")
          const numero = viacepService.extractNumberFromCEPInput(input);
          logger.info('[Geocoding] Resultado via CEP', { cep, numero });
          return [fromViaCEP(cepResult, numero || undefined)];
        }
      }
    }

    // 2. Buscar via Google Places
    if (!googlePlacesService.isAvailable()) {
      logger.warn(
        '[Geocoding] Google Places não disponível (API key não configurada)',
      );
      return [];
    }

    // Google esgotado até a meia-noite (429 já avisado): direto ao Photon,
    // sem chamar o Google e sem repetir o aviso a cada tecla.
    const googleEsgotado = googleEsgotadoAte() !== null;
    if (!googleEsgotado) {
      stats.googleCalls++;
      logger.info('[Geocoding] Buscando via Google Places', { input });

      const { sugestoes, falhou } = await googlePlacesService.buscarSugestoes(
        input,
        sessionToken,
        locationBias,
      );
      if (!falhou) {
        return sugestoes.map(fromGoogle);
      }

      // 3. Google falhou (429 do teto diário, erro, timeout): Photon, gratuito.
      // Sem resultado do Google não é falha e não chega aqui.
      logger.warn('[Geocoding] Google Places falhou; buscando no Photon', {
        input,
      });
    }
    try {
      const photonResults = await photonService.autocompleteAddress(
        input,
        locationBias,
      );
      return photonResults.map(fromPhoton);
    } catch (error) {
      logger.warn('[Geocoding] Photon também falhou', error);
      return [];
    }
  },

  /**
   * Coordenada e precisão da sugestão escolhida.
   *
   * - Google com número no detalhe → `exata`.
   * - Google sem número, ViaCEP, Photon (e o fallback dele) → `aproximada`.
   * - Com `numeroDigitado` e a sugestão sem número: uma nova busca no Google
   *   com o número enxertado; se a 1ª sugestão dela o contém, o detalhe é o
   *   dela (e pode ser `exata`). Sempre um único `getPlaceDetails`.
   *
   * @returns null quando nenhuma fonte devolve coordenada
   */
  async resolverSugestao(
    suggestion: UnifiedPlaceSuggestion,
    opcoes: OpcoesResolverSugestao = {},
  ): Promise<SugestaoResolvida | null> {
    const { sessionToken, numeroDigitado, descricaoComNumero, locationBias } =
      opcoes;

    // Já traz coordenada (Photon): vale como aproximada, sem custo.
    if (suggestion.coordinates) {
      return {
        coordenadas: suggestion.coordinates,
        precisao: 'aproximada',
        descricao: suggestion.description,
      };
    }

    if (suggestion.source === 'google') {
      let alvo = suggestion;

      const semNumero = !/\d/.test(suggestion.description);
      if (
        numeroDigitado &&
        descricaoComNumero &&
        semNumero &&
        googleEsgotadoAte() === null
      ) {
        stats.googleCalls++;
        const { sugestoes, falhou } = await googlePlacesService.buscarSugestoes(
          descricaoComNumero,
          sessionToken,
          locationBias,
        );
        const primeira = falhou ? undefined : sugestoes[0];
        if (
          primeira &&
          contemNumeroIsolado(primeira.description, numeroDigitado)
        ) {
          alvo = fromGoogle(primeira);
        }
      }

      const details = await googlePlacesService.getPlaceDetails(
        alvo.place_id,
        sessionToken,
      );
      if (details?.coordenadas) {
        return {
          coordenadas: details.coordenadas,
          precisao: details.numero ? 'exata' : 'aproximada',
          descricao: alvo.description,
        };
      }
      // Detalhe sem coordenada (429 do teto diário, erro): Photon pela
      // descrição da sugestão original. Com o Google esgotado o aviso do 429
      // já saiu; não repete.
      if (googleEsgotadoAte() === null) {
        logger.warn(
          '[Geocoding] Detalhe do Google sem coordenada; tentando Photon',
          { place_id: alvo.place_id },
        );
      }
      const coordsPhoton = await photonService.getCoordinates(
        suggestion.description,
      );
      return coordsPhoton
        ? {
            coordenadas: coordsPhoton,
            precisao: 'aproximada',
            descricao: suggestion.description,
          }
        : null;
    }

    // ViaCEP: geocodifica o endereço via Photon.
    if (suggestion.source === 'viacep') {
      const coords = await photonService.getCoordinates(suggestion.description);
      return coords
        ? {
            coordenadas: coords,
            precisao: 'aproximada',
            descricao: suggestion.description,
          }
        : null;
    }

    return null;
  },

  /**
   * Obtém coordenadas para uma sugestão (sem a precisão: veja
   * `resolverSugestao`).
   *
   * @param suggestion - Sugestão a geocodificar
   * @param sessionToken - Token da sessão de digitação que produziu a sugestão
   *   (fecha a sessão de cobrança do Places)
   * @returns Coordenadas ou null
   */
  async getCoordinates(
    suggestion: UnifiedPlaceSuggestion,
    sessionToken?: string,
  ): Promise<Coordenadas | null> {
    const resolvida = await this.resolverSugestao(suggestion, { sessionToken });
    return resolvida?.coordenadas ?? null;
  },

  /**
   * Autocomplete com coordenadas garantidas
   *
   * Faz autocomplete e já resolve coordenadas para o primeiro resultado.
   * Mais conveniente, mas pode ser mais lento/caro.
   *
   * @param input - Texto digitado
   * @param locationBias - Bias de localização
   * @returns Primeira sugestão com coordenadas e a precisão delas, ou null
   */
  async autocompleteWithCoordinates(
    input: string,
    locationBias?: Coordenadas,
  ): Promise<SugestaoComCoordenadas | null> {
    // Uma sessão do Places por endereço: a consulta e o detalhe da 1ª
    // sugestão saem cobrados juntos.
    const sessaoPlaces = gerarUuid();
    const suggestions = await this.autocomplete(
      input,
      locationBias,
      sessaoPlaces,
    );

    if (suggestions.length === 0) {
      return null;
    }

    const first = suggestions[0];

    const resolvida = await this.resolverSugestao(first, {
      sessionToken: sessaoPlaces,
    });

    if (!resolvida) {
      return null;
    }

    return {
      ...first,
      coordinates: resolvida.coordenadas,
      needsCoordinates: false,
      precisao: resolvida.precisao,
    };
  },

  /**
   * Geocodifica um endereço (texto → coordenadas)
   *
   * @param address - Endereço em texto
   * @returns Endereço geocodificado ou null
   */
  async geocode(address: string): Promise<EnderecoGeocodificado | null> {
    if (!googlePlacesService.isAvailable()) {
      logger.warn('[Geocoding] Google Places não disponível');
      return null;
    }

    stats.googleCalls++;
    const googleSuggestion =
      await googlePlacesService.autocompleteWithCoordinates(address);

    if (googleSuggestion?.coordinates) {
      return {
        logradouro: '',
        numero: '',
        bairro: '',
        cidade: '',
        estado: '',
        cep: '',
        coordenadas: googleSuggestion.coordinates,
        formatted_address: googleSuggestion.description,
      };
    }

    return null;
  },

  /**
   * Geocodificação reversa (coordenadas → endereço)
   */
  async reverseGeocode(coords: Coordenadas): Promise<string | null> {
    return photonService.reverseGeocode(coords);
  },

  // ===========================================================================
  // CONFIGURATION & STATS
  // ===========================================================================

  /**
   * Configura o serviço
   */
  configure(newConfig: Partial<GeocodingConfig>): void {
    config = { ...config, ...newConfig };
    logger.info('[Geocoding] Configuração atualizada', config);
  },

  /**
   * Retorna configuração atual
   */
  getConfig(): GeocodingConfig {
    return { ...config };
  },

  /**
   * Retorna estatísticas de uso
   */
  getStats(): GeocodingStats {
    return { ...stats };
  },

  /**
   * Reseta estatísticas
   */
  resetStats(): void {
    stats.googleCalls = 0;
    stats.viacepCalls = 0;
  },

  /**
   * Verifica se Google Places está disponível
   */
  isGoogleAvailable(): boolean {
    return googlePlacesService.isAvailable();
  },
};

// Export types
export type { GeocodingConfig };
