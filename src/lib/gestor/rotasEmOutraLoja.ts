/**
 * Rotas em aberto do motorista em OUTRA loja, no dia da rota, para avisar a
 * gestora antes de lançar (RPC `motoristas_com_rota_em_outra_loja`, Migration
 * 94). `data` é a coluna `date` como 'AAAA-MM-DD' — nunca passa por `new Date`.
 */
import { supabase } from '@/lib/supabase';

type LinhaRotasEmOutraLoja = { motorista_id: string; rotas_abertas: number };

function ehLinha(valor: unknown): valor is LinhaRotasEmOutraLoja {
  if (typeof valor !== 'object' || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return (
    typeof v.motorista_id === 'string' && typeof v.rotas_abertas === 'number'
  );
}

/**
 * Devolve `motoristaId -> nº de rotas em aberto em outra loja`; quem não tem
 * fica de fora do mapa. Lança o erro do Supabase: quem chama decide o que
 * fazer (o aviso é de apoio e não deve travar a tela).
 */
export async function buscarRotasEmOutraLoja(
  unidadeId: string,
  motoristaIds: string[],
  data: string,
): Promise<Map<string, number>> {
  if (motoristaIds.length === 0) return new Map();

  const { data: linhas, error } = await supabase.rpc(
    'motoristas_com_rota_em_outra_loja',
    { p_unidade_id: unidadeId, p_motoristas: motoristaIds, p_data: data },
  );
  if (error) throw error;

  // Sem tipos gerados do banco: a linha é conferida em runtime.
  const mapa = new Map<string, number>();
  for (const linha of Array.isArray(linhas) ? linhas : []) {
    if (ehLinha(linha)) mapa.set(linha.motorista_id, linha.rotas_abertas);
  }
  return mapa;
}
