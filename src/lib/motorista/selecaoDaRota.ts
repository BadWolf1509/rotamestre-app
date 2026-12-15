/**
 * Qual das rotas abertas do motorista vai para o cartão da Início.
 *
 * Regra: `em_andamento` vence sempre. Sem rota em andamento, a preferida
 * ("Fazer esta primeiro") vence se for pendente com `data <= hoje` — data
 * nula conta como hoje. Senão, a mais antiga: `data`, depois `created_at`,
 * com data nula no fim (o mesmo ORDER BY do banco, `NULLS LAST`).
 *
 * Só rota de hoje (ou atrasada que ainda não expirou) pode ser preferida:
 * preferir a de amanhã deixaria a de hoje para trás até expirar.
 *
 * `outrasPendentes` mantém o significado de `pendingRoutesCount`: quantas
 * pendentes existem além da selecionada.
 */
import type { RotaQueryRow } from '@/context/route-status/types';

interface SelecaoDaRota {
  selecionada: RotaQueryRow;
  /** As demais abertas, na ordem da regra. */
  outras: RotaQueryRow[];
  outrasPendentes: number;
}

function compararPelaRegra(a: RotaQueryRow, b: RotaQueryRow): number {
  // Datas em texto AAAA-MM-DD comparam como texto; nunca por `new Date()`.
  if (a.data !== b.data) {
    if (a.data === null) return 1;
    if (b.data === null) return -1;
    return a.data < b.data ? -1 : 1;
  }
  if (a.created_at === b.created_at) return 0;
  return a.created_at < b.created_at ? -1 : 1;
}

/** `ativas` não pode ser vazia: sem rota aberta, quem chama nem seleciona. */
export function selecionarRota(
  ativas: RotaQueryRow[],
  preferidaId: string | null,
  hoje: string,
): SelecaoDaRota {
  if (ativas.length === 0) {
    throw new Error('selecionarRota: nenhuma rota aberta para selecionar');
  }
  const ordenadas = [...ativas].sort(compararPelaRegra);
  const pendentes = ordenadas.filter((r) => r.status === 'pendente');

  const emAndamento = ordenadas.find((r) => r.status === 'em_andamento');
  const preferida =
    preferidaId === null
      ? undefined
      : pendentes.find((r) => r.id === preferidaId && (r.data ?? hoje) <= hoje);
  const selecionada = emAndamento ?? preferida ?? pendentes[0] ?? ordenadas[0];

  return {
    selecionada,
    outras: ordenadas.filter((r) => r !== selecionada),
    outrasPendentes: pendentes.filter((r) => r !== selecionada).length,
  };
}
