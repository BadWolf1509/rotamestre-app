/**
 * Memória de locais confirmados da loja: o ponto de porta que alguém da loja
 * já confirmou para um endereço, lido e gravado em `locais_confirmados`.
 *
 * O upsert manda SÓ as cinco colunas que `authenticated` pode gravar
 * (`confirmado_por`, `id` e datas ficam por conta do banco; mandá-las dá 42501).
 */
import { logger } from '@/lib/logger';
import { supabase } from '@/lib/supabase';
import type { Coordenadas } from '@/types/endereco';

import { chaveDoLocal } from './localDaParada';

export async function buscarLocalConfirmado(
  unidadeId: string,
  endereco: string,
): Promise<Coordenadas | null> {
  if (!unidadeId) return null;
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
  // numeric pode chegar como string
  const latitude = Number(data.latitude);
  const longitude = Number(data.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

export async function guardarLocalConfirmado(
  unidadeId: string,
  endereco: string,
  coordenadas: Coordenadas,
): Promise<boolean> {
  if (!unidadeId) return false;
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
}
