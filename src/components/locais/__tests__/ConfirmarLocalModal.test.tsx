/**
 * ConfirmarLocalModal (nativo) — o ponto confirmado é o centro do mapa.
 *
 * O mock do `@maplibre/maplibre-react-native` (jest.setup.js) desenha o `Map`
 * como uma View com testID `map-view` e repassa as props: o
 * `onRegionDidChange` é disparado à mão, como o SDK faz ao fim do arrasto, e o
 * `onDidFinishLoadingMap`, como o SDK faz quando o mapa carrega.
 */

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { ConfirmarLocalModal } from '../ConfirmarLocalModal';

import type { ConfirmarLocalModalProps } from '../types';

const INICIAL = { latitude: -7.115, longitude: -34.863 };

function renderizar(props: Partial<ConfirmarLocalModalProps> = {}) {
  const onConfirmar = jest.fn();
  const onCancelar = jest.fn();
  const tela = render(
    <ConfirmarLocalModal
      visivel
      endereco="Rua das Flores, 120 - Centro"
      inicial={INICIAL}
      onConfirmar={onConfirmar}
      onCancelar={onCancelar}
      {...props}
    />,
  );
  return { ...tela, onConfirmar, onCancelar };
}

function carregarMapa(tela: ReturnType<typeof render>) {
  fireEvent(tela.getByTestId('map-view'), 'didFinishLoadingMap', {
    nativeEvent: null,
  });
}

function arrastarAte(
  tela: ReturnType<typeof render>,
  centro: [number, number],
) {
  fireEvent(tela.getByTestId('map-view'), 'regionDidChange', {
    nativeEvent: {
      center: centro,
      zoom: 17,
      bearing: 0,
      pitch: 0,
      bounds: [0, 0, 0, 0],
      animated: false,
      userInteraction: true,
    },
  });
}

describe('ConfirmarLocalModal (nativo)', () => {
  it('mostra o endereço, a instrução e o mapa', () => {
    const tela = renderizar();

    expect(tela.getByText('Rua das Flores, 120 - Centro')).toBeTruthy();
    expect(tela.getByText('Arraste o mapa até a porta')).toBeTruthy();
    expect(tela.getByTestId('confirmar-local-mapa')).toBeTruthy();
  });

  it('centra o mapa em zoom 17 no ponto inicial', () => {
    const tela = renderizar();

    expect(tela.getByTestId('map-camera').props.initialViewState).toEqual({
      center: [INICIAL.longitude, INICIAL.latitude],
      zoom: 17,
    });
  });

  it('enquanto o mapa não carregou, não confirma o ponto que o gestor não viu', () => {
    const tela = renderizar();

    fireEvent.press(tela.getByText('Confirmar local'));

    expect(tela.onConfirmar).not.toHaveBeenCalled();
  });

  it('com o mapa carregado e sem arrastar, confirma o ponto inicial', () => {
    const tela = renderizar();
    carregarMapa(tela);

    fireEvent.press(tela.getByText('Confirmar local'));

    expect(tela.onConfirmar).toHaveBeenCalledWith(INICIAL);
  });

  it('depois de arrastar, confirma o centro do mapa', () => {
    const tela = renderizar();
    carregarMapa(tela);

    arrastarAte(tela, [-34.8, -7.1]);
    fireEvent.press(tela.getByText('Confirmar local'));

    expect(tela.onConfirmar).toHaveBeenCalledWith({
      latitude: -7.1,
      longitude: -34.8,
    });
  });

  it('Cancelar chama onCancelar e não confirma', () => {
    const tela = renderizar();

    arrastarAte(tela, [-34.8, -7.1]);
    fireEvent.press(tela.getByText('Cancelar'));

    expect(tela.onCancelar).toHaveBeenCalledTimes(1);
    expect(tela.onConfirmar).not.toHaveBeenCalled();
  });

  it('fechada, não monta o mapa', () => {
    const tela = renderizar({ visivel: false });

    expect(tela.queryByTestId('map-view')).toBeNull();
  });

  it('ao reabrir com outro ponto, recentra e esquece o arrasto anterior', () => {
    const tela = renderizar();
    carregarMapa(tela);
    arrastarAte(tela, [-34.8, -7.1]);

    const outro = { latitude: -7.2, longitude: -34.9 };
    const props = {
      endereco: 'Outra rua',
      onConfirmar: tela.onConfirmar,
      onCancelar: tela.onCancelar,
    };
    tela.rerender(
      <ConfirmarLocalModal {...props} visivel={false} inicial={outro} />,
    );
    tela.rerender(<ConfirmarLocalModal {...props} visivel inicial={outro} />);
    fireEvent.press(tela.getByText('Confirmar local'));
    expect(tela.onConfirmar).not.toHaveBeenCalled();
    carregarMapa(tela);

    expect(tela.getByTestId('map-camera').props.initialViewState).toEqual({
      center: [outro.longitude, outro.latitude],
      zoom: 17,
    });
    fireEvent.press(tela.getByText('Confirmar local'));
    expect(tela.onConfirmar).toHaveBeenCalledWith(outro);
  });
});
