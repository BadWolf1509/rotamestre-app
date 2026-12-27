/**
 * Localização de UM endereço da importação em lote da nova rota.
 *
 * O lote antigo geocodificava pelo Photon sem viés e aceitava o 1º resultado
 * às cegas: "Rua Exemplo, 100" sem cidade virava a homônima de outro estado.
 * Aqui o caminho principal é o mesmo do cadastro manual — o roteador
 * (`geocodingService`: Google Places com viés pela sede; CEP pelo ViaCEP) —
 * e o Photon fica só como fallback quando o roteador não devolve nada.
 * O resultado não vira parada: volta para o gestor conferir (texto colado →
 * endereço encontrado, distância da sede, fonte e precisão do ponto).
 *
 * A precisão segue a regra do cadastro manual (`resolverSugestao`), com uma
 * trava a mais: aqui ninguém escolheu a sugestão, então o Google só vale como
 * `exata` se a porta achada for a que foi colada.
 */
import { distanceInMeters } from '@/hooks/useNovaEntrega.helpers';
import { geocodingService } from '@/lib/geocoding';
import { buscarLocalConfirmado } from '@/lib/locais/locaisConfirmados';
import {
  chaveDoLocal,
  numeroDaPorta,
  type PrecisaoDoLocal,
} from '@/lib/locais/localDaParada';
import { logger } from '@/lib/logger';
import { photonService } from '@/lib/photon';
import type { Coordenadas, EnderecoGeocodificado } from '@/types/endereco';

/** Acima desta distância da sede a linha ganha aviso na conferência. */
export const DISTANCIA_CONFERIR_LOTE_KM = 30;

/** `loja`: ponto que alguém da loja já confirmou (`locais_confirmados`). */
export type FonteEnderecoLote = 'google' | 'viacep' | 'photon' | 'loja';

export interface EnderecoLoteResolvido {
  enderecoEncontrado: string;
  latitude: number;
  longitude: number;
  fonte: FonteEnderecoLote;
  /** `aproximada` pede a confirmação no mapa antes de virar parada. */
  precisao: PrecisaoDoLocal;
  distanciaSedeKm: number | null;
}

type EnderecoAchado = Omit<EnderecoLoteResolvido, 'distanciaSedeKm'>;

function montarEnderecoPhoton(resultado: EnderecoGeocodificado): string {
  if (resultado.formatted_address?.trim()) return resultado.formatted_address;
  return [
    resultado.logradouro,
    resultado.numero,
    resultado.bairro,
    resultado.cidade,
    resultado.estado,
  ]
    .filter((parte) => parte?.trim())
    .join(', ');
}

export function distanciaDaSedeKm(
  coordenadas: Coordenadas,
  sede: Coordenadas | null,
): number | null {
  if (!sede) return null;
  return distanceInMeters(coordenadas, sede) / 1000;
}

/** A porta colada é a do endereço achado? Sem número colado, não há conflito. */
function mesmaPorta(colado: string, achado: string): boolean {
  const numeroColado = numeroDaPorta(colado);
  return numeroColado === null || numeroColado === numeroDaPorta(achado);
}

async function viaMemoriaDaLoja(
  unidadeId: string | null,
  endereco: string,
): Promise<EnderecoAchado | null> {
  if (!unidadeId) return null;
  const ponto = await buscarLocalConfirmado(unidadeId, endereco);
  if (!ponto) return null;
  return {
    enderecoEncontrado: endereco,
    latitude: ponto.latitude,
    longitude: ponto.longitude,
    fonte: 'loja',
    precisao: 'confirmada',
  };
}

async function viaRoteador(
  endereco: string,
  sede: Coordenadas | null,
): Promise<EnderecoAchado | null> {
  try {
    const sugestao = await geocodingService.autocompleteWithCoordinates(
      endereco,
      sede ?? undefined,
    );
    if (!sugestao?.coordinates) return null;
    return {
      enderecoEncontrado: sugestao.description,
      latitude: sugestao.coordinates.latitude,
      longitude: sugestao.coordinates.longitude,
      fonte: sugestao.source,
      precisao: mesmaPorta(endereco, sugestao.description)
        ? sugestao.precisao
        : 'aproximada',
    };
  } catch (error) {
    // Places fora do ar não pode derrubar o lote: o Photon ainda tenta.
    logger.warn(
      '[localizarEnderecoLote] Roteador falhou; tentando Photon',
      error,
    );
    return null;
  }
}

async function viaPhoton(endereco: string): Promise<EnderecoAchado | null> {
  try {
    const resultado = await photonService.geocodeAddress(endereco);
    if (!resultado) return null;
    return {
      enderecoEncontrado: montarEnderecoPhoton(resultado) || endereco,
      latitude: resultado.coordenadas.latitude,
      longitude: resultado.coordenadas.longitude,
      fonte: 'photon',
      precisao: 'aproximada',
    };
  } catch (error) {
    logger.warn('[localizarEnderecoLote] Photon falhou', error);
    return null;
  }
}

async function localizar(
  endereco: string,
  sede: Coordenadas | null,
  unidadeId: string | null,
): Promise<EnderecoAchado | null> {
  // Memória da loja primeiro, como no cadastro manual: o ponto confirmado vale
  // mais que qualquer geocodificação e poupa a chamada ao Google.
  const daLoja = await viaMemoriaDaLoja(unidadeId, endereco);
  if (daLoja) return daLoja;

  const achado =
    (await viaRoteador(endereco, sede)) ?? (await viaPhoton(endereco));
  if (!achado) return null;

  // O cadastro manual guarda pela descrição do Google, não pelo texto colado.
  const { enderecoEncontrado } = achado;
  if (
    chaveDoLocal(enderecoEncontrado) === chaveDoLocal(endereco) ||
    !mesmaPorta(endereco, enderecoEncontrado)
  ) {
    return achado;
  }
  return (await viaMemoriaDaLoja(unidadeId, enderecoEncontrado)) ?? achado;
}

export async function localizarEnderecoLote(
  endereco: string,
  sede: Coordenadas | null,
  unidadeId: string | null,
): Promise<EnderecoLoteResolvido | null> {
  const achado = await localizar(endereco, sede, unidadeId);
  if (!achado) return null;

  return { ...achado, distanciaSedeKm: distanciaDaSedeKm(achado, sede) };
}
