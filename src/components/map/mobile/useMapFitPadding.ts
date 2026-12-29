/**
 * Padding usado nos `fitBounds` do mapa mobile.
 *
 * A coluna de FABs (ajustar, centralizar, navegar) flutua sobre o canto
 * inferior direito do mapa. Os dois `fitBounds` existentes usavam
 * `right: 50` escrito a mao, menor que a largura real da coluna — entao
 * marcadores proximos da borda direita nasciam ATRAS dos botoes. Foi assim que
 * a parada 2 apareceu escondida no teste em aparelho (moto g15, build 3026).
 *
 * O valor sai dos mesmos tokens que dimensionam os botoes, para nao voltar a
 * divergir quando alguem mudar o tamanho do FAB.
 */

import { useMemo } from 'react';

import { useUnistyles } from '@/utils/styles';

/** Área do mapa medida pelo layout (dp). */
export interface AreaDoMapa {
  largura: number;
  altura: number;
}

/**
 * Quanto do lado do mapa a folga pode ocupar. Deitado, sem o teto não sobra
 * área útil e o `fitBounds` nativo não acha zoom que sirva.
 */
const FRACAO_MAXIMA_DA_FOLGA = 0.5;

/**
 * Abaixo desta altura (dp) a coluna de três FABs (~200 dp com a borda) não
 * cabe, e os botões vão para uma linha.
 */
const ALTURA_MINIMA_DA_COLUNA = 220;

export function mapaBaixo(area?: AreaDoMapa | null): boolean {
  return !!area && area.altura > 0 && area.altura < ALTURA_MINIMA_DA_COLUNA;
}

/**
 * Corta a folga que passa do teto. A de `antes` tem preferência: em cima fica
 * o corpo do pino, que é ancorado na ponta de baixo.
 */
function limitar(
  antes: number,
  depois: number,
  lado: number | undefined,
): [number, number] {
  if (!lado) return [antes, depois];
  const teto = Math.floor(lado * FRACAO_MAXIMA_DA_FOLGA);
  const primeira = Math.min(antes, teto);
  return [primeira, Math.min(depois, teto - primeira)];
}

export interface MapFitPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function useMapFitPadding(area?: AreaDoMapa | null): MapFitPadding {
  const { theme } = useUnistyles();
  // Memo pelos VALORES: o `theme` do Unistyles é um objeto novo a cada render
  // no aparelho, e um padding novo a cada render re-agendava o fitBounds de
  // useMobileMapCamera, devolvendo o mapa à visão geral (PR #594).
  const toque = theme.components.minTouchTarget;
  const fab = theme.spacing['14'];
  const folga = theme.spacing['4'];
  const margem = theme.spacing['12'];
  const largura = area?.largura;
  const altura = area?.altura;
  const baixo = mapaBaixo(area);
  const vao = theme.spacing['3'];

  return useMemo(() => {
    // O maior dos dois botoes define a largura da coluna.
    const larguraColuna = Math.max(toque, fab);
    // `fabContainer` encosta a coluna a `spacing[4]` da borda; a folga extra
    // impede que o marcador fique colado no botao.
    const ladoDosBotoes = larguraColuna + folga * 2;
    // Em linha: os três botões e os dois vãos entre eles.
    const larguraDosBotoes = baixo
      ? toque * 2 + fab + vao * 2 + folga * 2
      : ladoDosBotoes;
    const [top, bottom] = limitar(margem, ladoDosBotoes, altura);
    const [left, right] = limitar(margem, larguraDosBotoes, largura);
    return { top, right, bottom, left };
  }, [toque, fab, folga, margem, vao, baixo, largura, altura]);
}
