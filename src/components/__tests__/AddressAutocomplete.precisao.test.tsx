import { render, fireEvent, act } from '@testing-library/react-native';
import React, { useState } from 'react';

import { geocodingService } from '@/lib/geocoding';
import { buscarLocalConfirmado } from '@/lib/locais/locaisConfirmados';

import { AddressAutocomplete } from '../AddressAutocomplete';

jest.mock('@/lib/geocoding', () => ({
  geocodingService: {
    autocomplete: jest.fn(),
    getCoordinates: jest.fn(),
    resolverSugestao: jest.fn(),
  },
}));

jest.mock('@/lib/locais/locaisConfirmados', () => ({
  buscarLocalConfirmado: jest.fn(),
}));

// Mock do useUnistyles com tema completo inline (jest.mock é hoisted)
jest.mock('@/utils/styles', () => {
  const theme = {
    colors: {
      surface: '#ffffff',
      text: '#000000',
      textSecondary: '#666666',
      border: '#cccccc',
      primary: '#0000ff',
      error: '#ff0000',
      errorLight: '#ffcccc',
      disabled: '#eeeeee',
      gray400: '#9ca3af',
      black: '#000000',
    },
    typography: {
      fontSans: 'NunitoSans-Regular',
      fontSansSemiBold: 'NunitoSans-SemiBold',
      xs: 12,
      sm: 14,
      base: 16,
      xl: 20,
    },
    desktop: {
      input: {
        fontSize: 14,
        height: 36,
      },
    },
    borderRadius: {
      sm: 8,
      md: 12,
      full: 9999,
    },
    spacing: {
      xs: 4,
      sm: 8,
      md: 16,
      lg: 24,
      xl: 32,
    },
    components: {
      input: {
        size: {
          medium: {
            fontSize: 14,
            height: 40,
            paddingHorizontal: 12,
          },
        },
        radius: 6,
      },
    },
  };

  return {
    useUnistyles: () => ({ theme }),
    StyleSheet: {
      create: (stylesFn: (t: typeof theme) => Record<string, unknown>) =>
        stylesFn(theme),
    },
  };
});

const PONTO = { latitude: -7.1, longitude: -34.8 };

const sugestaoGoogle = {
  place_id: 'ChIJabc',
  description: 'Rua Google, Cidade',
  structured_formatting: { main_text: 'Rua Google', secondary_text: 'Cidade' },
  source: 'google',
  needsCoordinates: true,
};

const sugestaoPhoton = {
  place_id: 'osm_N1',
  description: 'Rua Teste, 123',
  structured_formatting: { main_text: 'Rua Teste', secondary_text: '123' },
  coordinates: PONTO,
  source: 'photon',
};

async function escolherSugestao(
  sugestao: unknown,
  props: { unidadeId?: string; onSelectAddress: jest.Mock },
  texto = 'Rua Google 55',
) {
  (geocodingService.autocomplete as jest.Mock).mockResolvedValue([sugestao]);
  const Tela = () => {
    const [value, setValue] = useState('');
    return (
      <AddressAutocomplete
        value={value}
        onChangeText={setValue}
        onSelectAddress={(...args) => {
          props.onSelectAddress(...args);
          setValue(args[0]);
        }}
        unidadeId={props.unidadeId}
      />
    );
  };
  const { getByPlaceholderText, findAllByTestId } = render(<Tela />);
  const input = getByPlaceholderText('Endereço ou CEP');
  fireEvent(input, 'focus');
  fireEvent.changeText(input, texto);
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  const [item] = await findAllByTestId('suggestion-item');
  await act(async () => {
    fireEvent.press(item);
  });
}

describe('AddressAutocomplete: precisão e memória da loja', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    (buscarLocalConfirmado as jest.Mock).mockResolvedValue(null);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('local confirmado na loja: devolve "confirmada" sem chamar o Google', async () => {
    (buscarLocalConfirmado as jest.Mock).mockResolvedValue(PONTO);
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoGoogle, {
      unidadeId: 'u1',
      onSelectAddress,
    });

    expect(buscarLocalConfirmado).toHaveBeenCalledWith(
      'u1',
      expect.stringContaining('Rua Google'),
    );
    expect(geocodingService.resolverSugestao).not.toHaveBeenCalled();
    expect(onSelectAddress).toHaveBeenCalledWith(
      expect.any(String),
      'ChIJabc',
      PONTO,
      undefined,
      'confirmada',
    );
  });

  it('sem memória e Google com número: devolve "exata" e a descrição da porta', async () => {
    (geocodingService.resolverSugestao as jest.Mock).mockResolvedValue({
      coordenadas: PONTO,
      precisao: 'exata',
      descricao: 'Rua Google, 55, Cidade',
    });
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoGoogle, {
      unidadeId: 'u1',
      onSelectAddress,
    });

    expect(geocodingService.resolverSugestao).toHaveBeenCalledWith(
      expect.objectContaining({ place_id: 'ChIJabc' }),
      expect.objectContaining({
        numeroDigitado: '55',
        descricaoComNumero: 'Rua Google, 55, Cidade',
      }),
    );
    expect(onSelectAddress).toHaveBeenCalledWith(
      'Rua Google, 55, Cidade',
      'ChIJabc',
      PONTO,
      undefined,
      'exata',
    );
  });

  it('Google sem coordenada: mantém "sem coordenadas" e sem precisão', async () => {
    (geocodingService.resolverSugestao as jest.Mock).mockResolvedValue(null);
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoGoogle, { onSelectAddress }, 'Rua Google');

    expect(onSelectAddress).toHaveBeenCalledWith(
      'Rua Google, Cidade',
      'ChIJabc',
      undefined,
    );
  });

  it('sem unidadeId: a memória não é consultada', async () => {
    (geocodingService.resolverSugestao as jest.Mock).mockResolvedValue({
      coordenadas: PONTO,
      precisao: 'aproximada',
      descricao: 'Rua Google, Cidade',
    });
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoGoogle, { onSelectAddress }, 'Rua Google');

    expect(buscarLocalConfirmado).not.toHaveBeenCalled();
    expect(onSelectAddress).toHaveBeenCalledWith(
      'Rua Google, Cidade',
      'ChIJabc',
      PONTO,
      undefined,
      'aproximada',
    );
  });

  it('sem unidadeId (sede, onboarding): não enxerta o número digitado na resolução', async () => {
    (geocodingService.resolverSugestao as jest.Mock).mockResolvedValue({
      coordenadas: PONTO,
      precisao: 'aproximada',
      descricao: 'Rua Google, Cidade',
    });
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoGoogle, { onSelectAddress });

    expect(geocodingService.resolverSugestao).toHaveBeenCalledTimes(1);
    const [, opcoes] = (geocodingService.resolverSugestao as jest.Mock).mock
      .calls[0];
    expect(opcoes.numeroDigitado).toBeUndefined();
    expect(opcoes.descricaoComNumero).toBeUndefined();
  });

  it('sugestão do Photon com coordenada: devolve "aproximada"', async () => {
    const onSelectAddress = jest.fn();

    await escolherSugestao(sugestaoPhoton, { onSelectAddress }, 'Rua Teste');

    expect(geocodingService.resolverSugestao).not.toHaveBeenCalled();
    expect(onSelectAddress).toHaveBeenCalledWith(
      'Rua Teste, 123',
      'osm_N1',
      PONTO,
      undefined,
      'aproximada',
    );
  });

  it('com a memória pendente: a lista some e a carga aparece antes da resposta', async () => {
    let resolver: (p: typeof PONTO | null) => void = () => {};
    (buscarLocalConfirmado as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolver = r;
      }),
    );
    (geocodingService.autocomplete as jest.Mock).mockResolvedValue([
      sugestaoGoogle,
    ]);
    const onSelectAddress = jest.fn();
    const TelaComEstado = () => {
      const [value, setValue] = useState('');
      return (
        <AddressAutocomplete
          value={value}
          onChangeText={setValue}
          onSelectAddress={onSelectAddress}
          unidadeId="u1"
        />
      );
    };
    const {
      getByPlaceholderText,
      findAllByTestId,
      queryAllByTestId,
      queryByText,
    } = render(<TelaComEstado />);
    const input = getByPlaceholderText('Endereço ou CEP');
    fireEvent(input, 'focus');
    fireEvent.changeText(input, 'Rua Google');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const [item] = await findAllByTestId('suggestion-item');
    await act(async () => {
      fireEvent.press(item);
    });

    expect(buscarLocalConfirmado).toHaveBeenCalledTimes(1);
    expect(queryAllByTestId('suggestion-item')).toHaveLength(0);
    expect(queryByText('Obtendo localização...')).toBeTruthy();
    expect(onSelectAddress).not.toHaveBeenCalled();

    await act(async () => {
      resolver(PONTO);
    });

    expect(onSelectAddress).toHaveBeenCalledTimes(1);
    expect(onSelectAddress).toHaveBeenCalledWith(
      expect.any(String),
      'ChIJabc',
      PONTO,
      undefined,
      'confirmada',
    );
    expect(queryByText('Obtendo localização...')).toBeNull();
  });
});
