import { zodResolver } from '@hookform/resolvers/zod';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';
import React from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet } from 'react-native';

import { paradaSchema } from '@/hooks/useNovaEntrega';
import { defaultTheme } from '@/utils/styles';
import { darkTheme, defaultTheme as lightTheme } from '@/utils/styles.base';

import { FormularioParada } from '../FormularioParada';

import type { ParadaFormDataWithCoords } from '../types';

// Stub do autocomplete: um TextInput comum mais um gatilho que reproduz o
// contrato real de seleção — (endereço, place_id, coordenadas), ver
// src/components/AddressAutocomplete.tsx:290. O componente real tem debounce
// de 1s e chamada de rede, que não têm o que fazer aqui.
jest.mock('@/components/AddressAutocomplete', () => {
  const ReactActual = require('react');
  const { View, TextInput, Text } = require('react-native');
  // Um gatilho por precisão: sem precisão (contrato antigo), aproximada,
  // exata e confirmada (memória da loja).
  const GATILHOS = [
    ['mock-selecionar', undefined],
    ['mock-selecionar-aproximada', 'aproximada'],
    ['mock-selecionar-exata', 'exata'],
    ['mock-selecionar-confirmada', 'confirmada'],
  ];
  return {
    AddressAutocomplete: ({
      value,
      onChangeText,
      onSelectAddress,
      placeholder,
      error,
    }: any) =>
      ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(TextInput, {
          testID: 'mock-endereco',
          placeholder,
          value,
          onChangeText,
        }),
        error ? ReactActual.createElement(Text, null, error) : null,
        ...GATILHOS.map(([testID, precisao]) =>
          ReactActual.createElement(
            Text,
            {
              key: testID,
              testID,
              onPress: () =>
                onSelectAddress(
                  'Avenida Cabo Branco, 500 - Cabo Branco, João Pessoa - PB',
                  'place-cabo-branco',
                  { latitude: -7.1487, longitude: -34.7952 },
                  undefined,
                  precisao,
                ),
            },
            testID,
          ),
        ),
      ),
  };
});

// A janela do mapa vira um botão que confirma um ponto fixo.
jest.mock('@/components/locais/ConfirmarLocalModal', () => ({
  ConfirmarLocalModal: ({ visivel, onConfirmar }: any) => {
    const { Text } = require('react-native');
    return visivel ? (
      <Text
        testID="mock-confirmar-ponto"
        onPress={() => onConfirmar({ latitude: -7.15, longitude: -34.8 })}
      >
        confirmar ponto
      </Text>
    ) : null;
  },
}));

const ERRO_COORDENADAS = 'Selecione um endereço nas sugestões para validá-lo.';

// Monta um formulário real com o schema da tela e liga o FormularioParada nele,
// espelhando o objeto `formProps` de app/gestor/nova-entrega.tsx.
function Harness({ onAddParada = jest.fn() }: { onAddParada?: jest.Mock }) {
  const {
    control,
    formState: { errors },
    setValue,
    clearErrors,
    handleSubmit,
    watch,
  } = useForm<ParadaFormDataWithCoords>({
    resolver: zodResolver(paradaSchema),
    defaultValues: {
      tipo: 'entrega',
      endereco: '',
      destinatario: '',
      telefone: '',
      observacoes: '',
      latitude: undefined,
      longitude: undefined,
      precisao: undefined,
    },
  });

  const latitude = watch('latitude');
  const longitude = watch('longitude');

  return (
    <FormularioParada
      control={control}
      errors={errors}
      setValue={setValue}
      clearErrors={clearErrors}
      handleSubmit={handleSubmit}
      watch={watch}
      onAddParada={onAddParada}
      isLoading={false}
      retiradasDisponiveis={[]}
      vinculoSelecionado=""
      setVinculoSelecionado={jest.fn()}
      hasValidCoordinates={latitude != null && longitude != null}
    />
  );
}

async function preencherEDispararErro() {
  fireEvent.changeText(
    screen.getByTestId('mock-endereco'),
    'Avenida Cabo Branco, 500',
  );
  fireEvent.changeText(
    screen.getByPlaceholderText('Nome do destinatário'),
    'Loja Teste',
  );
  fireEvent.changeText(
    screen.getByPlaceholderText('(00) 00000-0000'),
    '83999555555',
  );
  fireEvent.press(screen.getByText('+ Adicionar Parada'));
  await waitFor(() => expect(screen.getByText(ERRO_COORDENADAS)).toBeTruthy());
}

describe('FormularioParada — erro de endereço', () => {
  it('exige a seleção de uma sugestão quando o endereço é só digitado', async () => {
    render(<Harness />);
    await preencherEDispararErro();

    expect(screen.getByText(ERRO_COORDENADAS)).toBeTruthy();
    // Sem coordenadas o badge não pode aparecer — é o par honesto do erro.
    expect(screen.queryByText('Validado')).toBeNull();
  });

  it('limpa o erro assim que a sugestão é selecionada', async () => {
    render(<Harness />);
    await preencherEDispararErro();

    fireEvent.press(screen.getByTestId('mock-selecionar'));

    // Regressão: o erro nasce do superRefine em `endereco`, mas quem o causa é
    // a ausência de lat/long — que `setValue` não revalida. O erro ficava preso
    // na tela junto do badge verde "Validado", dois sinais contraditórios no
    // mesmo campo, mandando o gestor refazer o que acabara de fazer.
    await waitFor(() =>
      expect(screen.queryByText(ERRO_COORDENADAS)).toBeNull(),
    );
  });

  it('mostra o badge Validado depois da seleção', async () => {
    render(<Harness />);
    await preencherEDispararErro();

    fireEvent.press(screen.getByTestId('mock-selecionar'));

    await waitFor(() => expect(screen.getByText('Validado')).toBeTruthy());
  });
});

const ERRO_CONFIRMAR = 'Confirme o local no mapa.';

function preencherContato() {
  fireEvent.changeText(
    screen.getByPlaceholderText('Nome do destinatário'),
    'Loja Teste',
  );
  fireEvent.changeText(
    screen.getByPlaceholderText('(00) 00000-0000'),
    '83999555555',
  );
}

function adicionar() {
  fireEvent.press(screen.getByText('+ Adicionar Parada'));
}

describe('FormularioParada — precisão do local', () => {
  it('pino aproximado não salva: pede a confirmação no mapa', async () => {
    const onAddParada = jest.fn();
    render(<Harness onAddParada={onAddParada} />);

    fireEvent.press(screen.getByTestId('mock-selecionar-aproximada'));
    preencherContato();
    adicionar();

    await waitFor(() => expect(screen.getByText(ERRO_CONFIRMAR)).toBeTruthy());
    expect(onAddParada).not.toHaveBeenCalled();
    expect(screen.getByText('Localização aproximada')).toBeTruthy();
    // Aproximado não é "Validado": o aviso do bloco do local fala por ele.
    expect(screen.queryByText('Validado')).toBeNull();
  });

  it.each(['exata', 'confirmada'] as const)(
    'pino %s salva direto',
    async (precisao) => {
      const onAddParada = jest.fn();
      render(<Harness onAddParada={onAddParada} />);

      fireEvent.press(screen.getByTestId(`mock-selecionar-${precisao}`));
      preencherContato();
      adicionar();

      await waitFor(() => expect(onAddParada).toHaveBeenCalledTimes(1));
      expect(onAddParada.mock.calls[0][0]).toMatchObject({ precisao });
      expect(screen.queryByText(ERRO_CONFIRMAR)).toBeNull();
    },
  );

  it('selo: Validado só no exato; confirmado mostra o selo do bloco do local', () => {
    render(<Harness />);

    fireEvent.press(screen.getByTestId('mock-selecionar-exata'));
    expect(screen.getByText('Validado')).toBeTruthy();
    expect(screen.queryByText('Local confirmado')).toBeNull();

    fireEvent.press(screen.getByTestId('mock-selecionar-confirmada'));
    expect(screen.queryByText('Validado')).toBeNull();
    expect(screen.getByText('Local confirmado')).toBeTruthy();
  });

  it('confirmar no mapa libera o salvar e limpa o erro', async () => {
    const onAddParada = jest.fn();
    render(<Harness onAddParada={onAddParada} />);

    fireEvent.press(screen.getByTestId('mock-selecionar-aproximada'));
    preencherContato();
    adicionar();
    await waitFor(() => expect(screen.getByText(ERRO_CONFIRMAR)).toBeTruthy());

    fireEvent.press(screen.getByText('Confirmar no mapa'));
    fireEvent.press(screen.getByTestId('mock-confirmar-ponto'));

    await waitFor(() => expect(screen.queryByText(ERRO_CONFIRMAR)).toBeNull());
    expect(screen.getByText('Local confirmado')).toBeTruthy();

    adicionar();
    await waitFor(() => expect(onAddParada).toHaveBeenCalledTimes(1));
    expect(onAddParada.mock.calls[0][0]).toMatchObject({
      latitude: -7.15,
      longitude: -34.8,
      precisao: 'confirmada',
    });
  });

  it('digitar depois de confirmar volta a bloquear', async () => {
    const onAddParada = jest.fn();
    render(<Harness onAddParada={onAddParada} />);

    fireEvent.press(screen.getByTestId('mock-selecionar-aproximada'));
    fireEvent.press(screen.getByText('Confirmar no mapa'));
    fireEvent.press(screen.getByTestId('mock-confirmar-ponto'));
    await waitFor(() =>
      expect(screen.getByText('Local confirmado')).toBeTruthy(),
    );

    fireEvent.changeText(
      screen.getByTestId('mock-endereco'),
      'Avenida Cabo Branco, 600',
    );
    preencherContato();
    adicionar();

    await waitFor(() =>
      expect(screen.getByText(ERRO_COORDENADAS)).toBeTruthy(),
    );
    expect(onAddParada).not.toHaveBeenCalled();
    expect(screen.queryByText('Local confirmado')).toBeNull();
  });
});

describe('FormularioParada — seletor de tipo', () => {
  it('com Entrega ativa, Retirada fica neutra e Entrega marcada', () => {
    render(<Harness />);
    const entrega = screen.getByRole('radio', {
      name: 'Selecionar tipo entrega',
    });
    const retirada = screen.getByRole('radio', {
      name: 'Selecionar tipo retirada',
    });

    expect(entrega.props.accessibilityState.checked).toBe(true);
    expect(retirada.props.accessibilityState.checked).toBe(false);

    const estilo = StyleSheet.flatten(retirada.props.style);
    expect(estilo.borderColor).toBe(defaultTheme.colors.gray300);
    expect(estilo.backgroundColor).toBe(defaultTheme.colors.background);
    expect(StyleSheet.flatten(entrega.props.style).backgroundColor).toBe(
      defaultTheme.colors.primary,
    );
  });

  it('ao escolher Retirada, ela ganha o fundo warning', () => {
    render(<Harness />);
    fireEvent.press(screen.getByText('Retirada'));
    const retirada = screen.getByRole('radio', {
      name: 'Selecionar tipo retirada',
    });
    expect(retirada.props.accessibilityState.checked).toBe(true);
    expect(StyleSheet.flatten(retirada.props.style).backgroundColor).toBe(
      defaultTheme.colors.warning,
    );
  });
});

describe('FormularioParada — contraste da Retirada selecionada', () => {
  const luminancia = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a: string, b: string) => {
    const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };

  it('o texto do botão ativo tem pelo menos 4,5:1 sobre o fundo warning', () => {
    render(<Harness />);
    fireEvent.press(screen.getByText('Retirada'));
    const cor = StyleSheet.flatten(screen.getByText('Retirada').props.style)
      .color as string;
    expect(cor).toBe(defaultTheme.colors.onWarning);
    expect(contraste(cor, defaultTheme.colors.warning)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it.each([
    ['claro', lightTheme],
    ['escuro', darkTheme],
  ])(
    'token onWarning no tema %s passa de 4,5:1 sobre warning',
    (_nome, tema) => {
      const valor = contraste(tema.colors.onWarning, tema.colors.warning);
      expect(valor).toBeGreaterThanOrEqual(4.5);
    },
  );
});
