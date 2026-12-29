/**
 * Rota cancelada ou não executada não vai mais ser feita: suas paradas e seus
 * km saem dos totais do período na Início do gestor (desktop e celular).
 *
 * São totais do PLANEJADO (pendente e em andamento contam). Km RODADOS é outra
 * conta, só com rota `concluida`, somada no banco (Migrations 80, 90 e 97).
 */
export function rotaQueConta(rota: { status: string }): boolean {
  return rota.status !== 'cancelada' && rota.status !== 'nao_executada';
}
