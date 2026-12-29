/**
 * Celular deitado: a barra do Android fica na lateral e a altura encolhe.
 *
 * O app é desenhado de borda a borda, então a barra cobre o conteúdo de quem
 * não desconta o inset. O cabeçalho nativo já desconta; o conteúdo da pilha,
 * não: use `conteudoSemBarraLateral` como `contentStyle`.
 */
import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUnistyles } from '@/utils/styles';

/** Abaixo disto (dp) e mais largo que alto, é um celular deitado. */
const ALTURA_MAXIMA_DEITADO = 500;

export function useTelaDeitada() {
  const { width, height } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const { theme } = useUnistyles();
  const fundo = theme.colors.gray50;

  const conteudoSemBarraLateral = useMemo(
    () => ({ paddingLeft: left, paddingRight: right, backgroundColor: fundo }),
    [left, right, fundo],
  );

  return {
    deitada: width > height && height < ALTURA_MAXIMA_DEITADO,
    conteudoSemBarraLateral,
  };
}
