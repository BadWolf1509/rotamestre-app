import { act, renderHook } from '@testing-library/react-native';

import { guardarLocalConfirmado } from '@/lib/locais/locaisConfirmados';

import { useLocalDaParada } from '../useLocalDaParada';

jest.mock('@/lib/locais/locaisConfirmados', () => ({
  guardarLocalConfirmado: jest.fn(),
}));

const guardar = guardarLocalConfirmado as jest.Mock;
const PONTO = { latitude: -7.1, longitude: -34.8 };

function montar(unidadeId: string | null = 'u1') {
  const setValue = jest.fn();
  const clearErrors = jest.fn();
  const hook = renderHook(() =>
    useLocalDaParada({ unidadeId, setValue, clearErrors }),
  );
  return { ...hook, setValue, clearErrors };
}

describe('useLocalDaParada', () => {
  beforeEach(() => {
    guardar.mockReset();
    guardar.mockResolvedValue(true);
  });

  it('abre e fecha a janela', () => {
    const { result } = montar();
    expect(result.current.janelaAberta).toBe(false);
    act(() => result.current.abrirJanela());
    expect(result.current.janelaAberta).toBe(true);
    act(() => result.current.fecharJanela());
    expect(result.current.janelaAberta).toBe(false);
  });

  it('confirmar preenche o formulário, fecha a janela e guarda na memória', async () => {
    const { result, setValue, clearErrors } = montar();
    act(() => result.current.abrirJanela());
    await act(async () => {
      await result.current.confirmar('Rua A, 10', PONTO);
    });
    expect(setValue).toHaveBeenCalledWith('latitude', PONTO.latitude);
    expect(setValue).toHaveBeenCalledWith('longitude', PONTO.longitude);
    expect(setValue).toHaveBeenCalledWith('precisao', 'confirmada');
    expect(clearErrors).toHaveBeenCalledWith('endereco');
    expect(result.current.janelaAberta).toBe(false);
    expect(guardar).toHaveBeenCalledWith('u1', 'Rua A, 10', PONTO);
  });

  it('falha ao guardar não desfaz o que já foi aplicado', async () => {
    guardar.mockResolvedValue(false);
    const { result, setValue } = montar();
    await act(async () => {
      await result.current.confirmar('Rua A, 10', PONTO);
    });
    expect(setValue).toHaveBeenCalledWith('precisao', 'confirmada');
    expect(setValue).not.toHaveBeenCalledWith('latitude', undefined);
    expect(result.current.janelaAberta).toBe(false);
  });

  it('sem unidade não chama guardar, mas aplica no formulário', async () => {
    const { result, setValue } = montar(null);
    await act(async () => {
      await result.current.confirmar('Rua A, 10', PONTO);
    });
    expect(guardar).not.toHaveBeenCalled();
    expect(setValue).toHaveBeenCalledWith('precisao', 'confirmada');
  });
});
