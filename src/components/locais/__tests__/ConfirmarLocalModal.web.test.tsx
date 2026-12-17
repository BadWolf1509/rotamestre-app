/**
 * @jest-environment ./jest.ambiente-jsdom.js
 */

/**
 * ConfirmarLocalModal.web — o ponto confirmado é `map.getCenter()`.
 *
 * Como no teste do MiniMap.web: o `createNodeMock` dá ao `<div>` um nó, e o
 * evento `load` do maplibre é disparado à mão.
 */

import { clearImmediate, setImmediate } from 'timers';

import { act, fireEvent, render } from '@testing-library/react-native';
import * as maplibregl from 'maplibre-gl';
import React from 'react';

import { logger } from '@/lib/logger';

jest.mock('@/lib/maplibreWorker', () => ({
  configureMaplibreWorker: jest.fn(),
}));

jest.mock('@/lib/openFreeMapStyle', () => ({
  getOpenFreeMapStyle: jest.fn().mockResolvedValue('mock-style-url'),
  installOpenFreeMapMissingImageHandler: jest.fn(() => jest.fn()),
}));

type Handler = (...args: unknown[]) => void;

const mockMapa = {
  handlers: new Map<string, Handler>(),
  instancias: [] as Array<
    Record<string, jest.Mock> & { handlers: Map<string, Handler> }
  >,
  centro: { lng: 0, lat: 0 },
};

jest.mock('maplibre-gl', () => {
  const MockMap = jest.fn().mockImplementation(() => {
    const handlers = new Map<string, Handler>();
    const mapa = {
      handlers,
      on: jest.fn((evento: string, handler: Handler) => {
        handlers.set(evento, handler);
        mockMapa.handlers.set(evento, handler);
      }),
      remove: jest.fn(),
      getCenter: jest.fn(() => mockMapa.centro),
    };
    mockMapa.instancias.push(mapa);
    return mapa;
  });
  const lib = { Map: MockMap };
  return { __esModule: true, default: lib, ...lib };
});

import { ConfirmarLocalModal } from '../ConfirmarLocalModal.web';

import type { ConfirmarLocalModalProps } from '../types';

// O jsdom não tem set/clearImmediate, e o TouchableOpacity do botão do
// DesktopModal anima a opacidade quando `disabled` muda — o helper de
// animação do RN os chama ao soltar o nó animado.
Object.assign(globalThis, { setImmediate, clearImmediate });

const MockMap = maplibregl.Map as unknown as jest.Mock;
const INICIAL = { latitude: -7.115, longitude: -34.863 };
const onConfirmar = jest.fn();
const onCancelar = jest.fn();

function elemento(props: Partial<ConfirmarLocalModalProps> = {}) {
  return (
    <ConfirmarLocalModal
      visivel
      endereco="Rua das Flores, 120 - Centro"
      inicial={INICIAL}
      onConfirmar={onConfirmar}
      onCancelar={onCancelar}
      {...props}
    />
  );
}

async function renderizar(props: Partial<ConfirmarLocalModalProps> = {}) {
  const tela = render(elemento(props), { createNodeMock: () => ({}) });
  // getOpenFreeMapStyle resolve numa microtask.
  await act(async () => {});
  return tela;
}

const mapa = () => mockMapa.instancias[mockMapa.instancias.length - 1];

describe('ConfirmarLocalModal (web)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMapa.handlers.clear();
    mockMapa.instancias = [];
    mockMapa.centro = { lng: INICIAL.longitude, lat: INICIAL.latitude };
  });

  it('cria o mapa em zoom 17 centrado no ponto inicial', async () => {
    const tela = await renderizar();

    expect(MockMap).toHaveBeenCalledTimes(1);
    expect(MockMap.mock.calls[0][0]).toMatchObject({
      style: 'mock-style-url',
      center: [INICIAL.longitude, INICIAL.latitude],
      zoom: 17,
    });
    expect(tela.getByTestId('confirmar-local-mapa')).toBeTruthy();
    expect(tela.getByText('Arraste o mapa até a porta')).toBeTruthy();
    expect(tela.getByText('Rua das Flores, 120 - Centro')).toBeTruthy();
  });

  it('mostra o carregando até o evento load', async () => {
    const tela = await renderizar();
    expect(tela.getByTestId('mapa-web-carregando')).toBeTruthy();

    act(() => {
      mockMapa.handlers.get('load')?.();
    });

    expect(tela.queryByTestId('mapa-web-carregando')).toBeNull();
  });

  it('confirma o centro do mapa', async () => {
    const tela = await renderizar();
    act(() => {
      mockMapa.handlers.get('load')?.();
    });
    mockMapa.centro = { lng: -34.8, lat: -7.1 };

    fireEvent.press(tela.getByText('Confirmar local'));

    expect(onConfirmar).toHaveBeenCalledWith({
      latitude: -7.1,
      longitude: -34.8,
    });
  });

  it('com o mapa indisponível, não confirma o ponto que o gestor não viu', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => {});
    const tela = await renderizar();
    act(() => {
      mockMapa.handlers.get('error')?.({ error: new Error('estilo') });
    });
    expect(tela.getByText('Mapa indisponível')).toBeTruthy();

    fireEvent.press(tela.getByText('Confirmar local'));

    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('enquanto o mapa carrega, não confirma', async () => {
    const tela = await renderizar();
    expect(tela.getByTestId('mapa-web-carregando')).toBeTruthy();

    fireEvent.press(tela.getByText('Confirmar local'));

    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('Cancelar chama onCancelar e não confirma', async () => {
    const tela = await renderizar();

    fireEvent.press(tela.getByText('Cancelar'));

    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('fechada, não cria o mapa; ao fechar, remove o mapa', async () => {
    const tela = await renderizar({ visivel: false });
    expect(MockMap).not.toHaveBeenCalled();

    tela.rerender(elemento());
    await act(async () => {});
    expect(MockMap).toHaveBeenCalledTimes(1);

    tela.rerender(elemento({ visivel: false }));
    expect(mapa().remove).toHaveBeenCalled();
  });

  it('fechar antes de o estilo resolver não cria o mapa', async () => {
    const estilo = jest.requireMock<{ getOpenFreeMapStyle: jest.Mock }>(
      '@/lib/openFreeMapStyle',
    );
    let resolver: (valor: string) => void = () => {};
    estilo.getOpenFreeMapStyle.mockReturnValueOnce(
      new Promise<string>((r) => {
        resolver = r;
      }),
    );
    const tela = render(elemento(), { createNodeMock: () => ({}) });

    tela.rerender(elemento({ visivel: false }));
    await act(async () => {
      resolver('mock-style-url');
    });

    expect(MockMap).not.toHaveBeenCalled();
  });

  it('error tardio do mapa anterior não derruba o mapa novo', async () => {
    const tela = await renderizar();
    const mapaA = mapa();

    tela.rerender(elemento({ visivel: false }));
    tela.rerender(elemento());
    await act(async () => {});
    const mapaB = mapa();
    expect(mapaB).not.toBe(mapaA);

    jest.spyOn(logger, 'error').mockImplementation(() => {});
    act(() => {
      mapaA.handlers.get('error')?.({ error: new Error('estilo') });
    });

    expect(mapaB.remove).not.toHaveBeenCalled();
    expect(tela.queryByText('Mapa indisponível')).toBeNull();
    expect(tela.getByTestId('mapa-web-carregando')).toBeTruthy();
  });

  it('ao reabrir com outro ponto, recentra', async () => {
    const tela = await renderizar();
    const outro = { latitude: -7.2, longitude: -34.9 };

    tela.rerender(elemento({ visivel: false, inicial: outro }));
    tela.rerender(elemento({ inicial: outro }));
    await act(async () => {});

    expect(MockMap).toHaveBeenCalledTimes(2);
    expect(MockMap.mock.calls[1][0]).toMatchObject({
      center: [outro.longitude, outro.latitude],
      zoom: 17,
    });
  });
});
