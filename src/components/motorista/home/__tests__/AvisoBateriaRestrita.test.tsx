import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { AvisoBateriaRestrita } from '../AvisoBateriaRestrita';

jest.mock('@/components/Alert', () => ({
  Alert: ({
    title,
    message,
    actionLabel,
    onAction,
    onClose,
    testID,
  }: {
    title?: string;
    message: string;
    actionLabel?: string;
    onAction?: () => void;
    onClose?: () => void;
    testID?: string;
  }) => {
    const { Pressable, Text, View } = require('react-native');
    return (
      <View testID={testID}>
        <Text>{title}</Text>
        <Text>{message}</Text>
        <Pressable onPress={onAction}>
          <Text>{actionLabel}</Text>
        </Pressable>
        <Pressable onPress={onClose}>
          <Text>fechar</Text>
        </Pressable>
      </View>
    );
  },
}));

let mockStatusRota: string | undefined;
jest.mock('@/context/RouteStatusContext', () => ({
  useRouteStatus: () => ({
    route: mockStatusRota ? { status: mockStatusRota } : null,
  }),
}));

const mockAviso = {
  avisoVisivel: true,
  abrirConfiguracoes: jest.fn(),
  dispensar: jest.fn(),
};
const mockUseBateriaRestrita = jest.fn(
  (_: { rotaEmAndamento: boolean }) => mockAviso,
);
jest.mock('@/hooks/motorista/useBateriaRestrita', () => ({
  useBateriaRestrita: (opcoes: { rotaEmAndamento: boolean }) =>
    mockUseBateriaRestrita(opcoes),
}));

describe('AvisoBateriaRestrita', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStatusRota = 'em_andamento';
    mockAviso.avisoVisivel = true;
  });

  it('com a rota em andamento, fala do acompanhamento', () => {
    const { getByText } = render(<AvisoBateriaRestrita />);
    expect(mockUseBateriaRestrita).toHaveBeenLastCalledWith({
      rotaEmAndamento: true,
    });
    expect(getByText(/o acompanhamento vai parar/)).toBeTruthy();
    expect(getByText(/corta a localização e as notificações/)).toBeTruthy();
  });

  it.each([['pendente'], [undefined]])(
    'com a rota %s, fala dos avisos de rota nova e dos lembretes',
    (status) => {
      mockStatusRota = status;
      const { getByText, queryByText } = render(<AvisoBateriaRestrita />);
      expect(mockUseBateriaRestrita).toHaveBeenLastCalledWith({
        rotaEmAndamento: false,
      });
      expect(getByText(/você pode não receber avisos/)).toBeTruthy();
      expect(getByText(/avisos de rota nova e os lembretes/)).toBeTruthy();
      expect(queryByText(/acompanhamento/)).toBeNull();
    },
  );

  it('não aparece sem restrição', () => {
    mockAviso.avisoVisivel = false;
    const { queryByTestId } = render(<AvisoBateriaRestrita />);
    expect(queryByTestId('aviso-bateria-restrita')).toBeNull();
  });

  it('o botão leva às configurações de bateria do app', () => {
    const { getByText } = render(<AvisoBateriaRestrita />);
    fireEvent.press(getByText('Ajustar bateria'));
    expect(mockAviso.abrirConfiguracoes).toHaveBeenCalledTimes(1);
  });

  it('pode ser dispensado', () => {
    const { getByText } = render(<AvisoBateriaRestrita />);
    fireEvent.press(getByText('fechar'));
    expect(mockAviso.dispensar).toHaveBeenCalledTimes(1);
  });
});
