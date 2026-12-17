import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { LocalDaParada } from '../LocalDaParada';

jest.mock('../ConfirmarLocalModal', () => ({
  ConfirmarLocalModal: ({ visivel }: { visivel: boolean }) => {
    const { Text } = require('react-native');
    return visivel ? <Text>janela-aberta</Text> : null;
  },
}));

const COORDS = { latitude: -7.1, longitude: -34.8 };

function montar(
  props: Partial<React.ComponentProps<typeof LocalDaParada>> = {},
  janelaAberta = false,
) {
  const local = {
    janelaAberta,
    abrirJanela: jest.fn(),
    fecharJanela: jest.fn(),
    confirmar: jest.fn(),
  };
  const tela = render(
    <LocalDaParada
      precisao="exata"
      endereco="Rua A, 10"
      coordenadas={COORDS}
      local={local}
      {...props}
    />,
  );
  return { ...tela, local };
}

describe('LocalDaParada', () => {
  it('exata mostra só o link Ajustar no mapa', () => {
    const { getByText, queryByText } = montar({ precisao: 'exata' });
    expect(getByText('Ajustar no mapa')).toBeTruthy();
    expect(queryByText('Local confirmado')).toBeNull();
    expect(queryByText('Localização aproximada')).toBeNull();
    expect(queryByText('Confirmar no mapa')).toBeNull();
  });

  it('confirmada mostra o selo e o link', () => {
    const { getByText } = montar({ precisao: 'confirmada' });
    expect(getByText('Local confirmado')).toBeTruthy();
    expect(getByText('Ajustar no mapa')).toBeTruthy();
  });

  it('aproximada mostra o aviso e o botão que abre a janela', () => {
    const { getByText, local } = montar({ precisao: 'aproximada' });
    expect(getByText('Localização aproximada')).toBeTruthy();
    fireEvent.press(getByText('Confirmar no mapa'));
    expect(local.abrirJanela).toHaveBeenCalledTimes(1);
  });

  it('sem coordenadas não renderiza nada, nem a janela', () => {
    const { toJSON } = montar({ coordenadas: undefined }, true);
    expect(toJSON()).toBeNull();
  });

  it('monta a janela quando aberta', () => {
    const { getByText } = montar({}, true);
    expect(getByText('janela-aberta')).toBeTruthy();
  });
});
