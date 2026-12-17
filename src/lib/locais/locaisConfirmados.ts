/**
 * Memória de locais confirmados da loja: o ponto de porta que alguém da loja
 * já confirmou para um endereço, lido e gravado em `locais_confirmados`.
 *
 * O upsert manda SÓ as cinco colunas que `authenticated` pode gravar
 * (`confirmado_por`, `id` e datas ficam por conta do banco; mandá-las dá 42501).
 *
 * Só endereço com número da porta entra na memória (`temNumeroDaPorta`):
 * sem número, a rua inteira teria um ponto só.
 *
 * Nenhuma das duas funções lança: falha da memória nunca pode travar o
 * cadastro da parada.
 */
import { logger } from '@/lib/logger';
import { supabase } from '@/lib/supabase';
import type { Coordenadas } from '@/types/endereco';

import { chaveDoLocal, temNumeroDaPorta } from './localDaParada';

// numeric pode chegar como string; null/''/texto não viram (0, 0).
function paraNumero(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor !== 'string' || valor.trim() === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

export async function buscarLocalConfirmado(
  unidadeId: string,
  endereco: string,
): Promise<Coordenadas | null> {
  if (!unidadeId || !temNumeroDaPorta(endereco)) return null;
  try {
    const { data, error } = await supabase
      .from('locais_confirmados')
      .select('latitude, longitude')
      .eq('unidade_id', unidadeId)
      .eq('chave', chaveDoLocal(endereco))
      .maybeSingle();
    if (error) {
      logger.warn('Falha ao buscar o local confirmado', error);
      return null;
    }
    if (!data) return null;
    const latitude = paraNumero(data.latitude);
    const longitude = paraNumero(data.longitude);
    if (latitude === null || longitude === null) return null;
    return { latitude, longitude };
  } catch (erro) {
    logger.warn('Falha ao buscar o local confirmado', erro);
    return null;
  }
}

export async function guardarLocalConfirmado(
  unidadeId: string,
  endereco: string,
  coordenadas: Coordenadas,
): Promise<boolean> {
  if (!unidadeId || !temNumeroDaPorta(endereco)) return false;
  try {
    const { error } = await supabase.from('locais_confirmados').upsert(
      {
        unidade_id: unidadeId,
        chave: chaveDoLocal(endereco),
        endereco,
        latitude: coordenadas.latitude,
        longitude: coordenadas.longitude,
      },
      { onConflict: 'unidade_id,chave' },
    );
    if (error) {
      logger.warn('Falha ao guardar o local confirmado', error);
      return false;
    }
    return true;
  } catch (erro) {
    logger.warn('Falha ao guardar o local confirmado', erro);
    return false;
  }
}
