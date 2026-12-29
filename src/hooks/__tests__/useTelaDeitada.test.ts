/**
 * Celular deitado (moto g15, 29/12/2026): a barra do Android cobria botões do
 * Perfil e o mapa ficava maior que o espaço dele.
 */
import { renderHook } from '@testing-library/react-native';

const mockJanela = { width: 412, height: 915, scale: 1, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockJanela,
}));
const mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

import { mapMobileStyles } from '@/components/map/mobile/styles';

import { useTelaDeitada } from '../useTelaDeitada';

describe('useTelaDeitada', () => {
  it.each([
    ['celular em pé', 412, 915, false],
    ['celular deitado', 915, 412, true],
    ['tablet deitado', 1280, 800, false],
  ])('%s', (_nome, width, height, esperado) => {
    Object.assign(mockJanela, { width, height });
    const { result } = renderHook(() => useTelaDeitada());
    expect(result.current.deitada).toBe(esperado);
  });

  it.each([
    [48, 0],
    [0, 48],
  ])('o conteúdo desconta a barra lateral (%s, %s)', (left, right) => {
    Object.assign(mockInsets, { left, right });
    const { result } = renderHook(() => useTelaDeitada());
    expect(result.current.conteudoSemBarraLateral).toMatchObject({
      paddingLeft: left,
      paddingRight: right,
    });
  });

  it('o mapa não impõe altura mínima maior que o espaço dele', () => {
    expect(mapMobileStyles.container).not.toHaveProperty('minHeight');
  });
});
