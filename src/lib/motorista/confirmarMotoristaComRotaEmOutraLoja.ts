/**
 * Confirmação antes de dar rota a quem já tem rota em aberto em outra loja no
 * mesmo dia: o serviço pode ser repetido se as lojas não combinarem.
 */
import { plural } from '@/lib/plural';

import type { ShowConfirmFn } from './confirmarMotoristaNuncaEntrou';

export const ROTULO_ROTA_EM_OUTRA_LOJA = 'Rota em aberto em outra loja';

/** `true` = pode seguir (nada a avisar, ou a gestora confirmou). */
export async function confirmarMotoristaComRotaEmOutraLoja(
  showConfirm: ShowConfirmFn,
  motorista: { nome: string; rotasEmOutraLoja?: number } | null | undefined,
  acao: 'lancar' | 'trocar',
): Promise<boolean> {
  const rotas = motorista?.rotasEmOutraLoja ?? 0;
  if (!motorista || rotas <= 0) return true;
  return showConfirm({
    title: 'Motorista com rota em outra loja',
    message: `${motorista.nome} tem ${plural(rotas, 'rota', 'rotas')} em aberto em outra loja neste dia. Combine com a outra loja antes de lançar, para não repetir serviço.`,
    type: 'warning',
    confirmText:
      acao === 'lancar' ? 'Lançar mesmo assim' : 'Trocar mesmo assim',
  });
}
