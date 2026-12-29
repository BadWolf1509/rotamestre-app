import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useBateriaRestrita } from '../useBateriaRestrita';

const mockRestrito = jest.fn<boolean, []>();
const mockAbrir = jest.fn<Promise<void>, []>();
jest.mock('@/lib/restricaoSegundoPlano', () => ({
  appComSegundoPlanoRestrito: () => mockRestrito(),
  abrirUsoDeBateriaDoApp: () => mockAbrir(),
}));

let ouvinteAppState: ((estado: AppStateStatus) => void) | undefined;

function voltarAoApp() {
  act(() => ouvinteAppState?.('active'));
}

describe('useBateriaRestrita', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ouvinteAppState = undefined;
    mockRestrito.mockReturnValue(true);
    mockAbrir.mockResolvedValue();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_, ouvinte) => {
        ouvinteAppState = ouvinte as (estado: AppStateStatus) => void;
        return { remove: jest.fn() };
      });
  });

  it('avisa quando há rota em andamento e a bateria está restrita', () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    expect(result.current.avisoVisivel).toBe(true);
  });

  it('não avisa sem restrição', () => {
    mockRestrito.mockReturnValue(false);
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    expect(result.current.avisoVisivel).toBe(false);
  });

  it('sem rota em andamento também avisa: é quando a rota nova chega por push', () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: false }),
    );
    expect(result.current.avisoVisivel).toBe(true);
  });

  it('some ao voltar das configurações com a restrição tirada', () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    mockRestrito.mockReturnValue(false);
    voltarAoApp();
    expect(result.current.avisoVisivel).toBe(false);
  });

  it('aparece ao voltar ao app se a restrição foi posta com o app aberto', () => {
    mockRestrito.mockReturnValue(false);
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    mockRestrito.mockReturnValue(true);
    voltarAoApp();
    expect(result.current.avisoVisivel).toBe(true);
  });

  it('dispensado, não volta a cada retorno ao app', () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    act(() => result.current.dispensar());
    expect(result.current.avisoVisivel).toBe(false);
    voltarAoApp();
    expect(result.current.avisoVisivel).toBe(false);
  });

  it('dispensado antes da rota, avisa de novo quando ela começa', () => {
    const { result, rerender } = renderHook(
      (props: { rotaEmAndamento: boolean }) => useBateriaRestrita(props),
      { initialProps: { rotaEmAndamento: false } },
    );
    act(() => result.current.dispensar());
    expect(result.current.avisoVisivel).toBe(false);
    rerender({ rotaEmAndamento: true });
    expect(result.current.avisoVisivel).toBe(true);
  });

  it('dispensado, volta a avisar se a restrição saiu e voltou', () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: false }),
    );
    act(() => result.current.dispensar());
    mockRestrito.mockReturnValue(false);
    voltarAoApp();
    mockRestrito.mockReturnValue(true);
    voltarAoApp();
    expect(result.current.avisoVisivel).toBe(true);
  });

  it('o botão abre a tela de bateria do app', async () => {
    const { result } = renderHook(() =>
      useBateriaRestrita({ rotaEmAndamento: true }),
    );
    await act(() => result.current.abrirConfiguracoes());
    expect(mockAbrir).toHaveBeenCalledTimes(1);
  });
});
