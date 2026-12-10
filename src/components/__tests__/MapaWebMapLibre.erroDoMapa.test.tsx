/**
 * MapaWebMapLibre – erro do mapa (U-1)
 *
 * Um tile, sprite ou glifo que falha não pode trocar o mapa inteiro pela
 * mensagem de erro (e sem volta): só erro de estilo/worker ANTES do `load`
 * derruba. E trocar o `onMapPress` não pode recriar o mapa.
 */

import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { logger } from '@/lib/logger';
import { getOpenFreeMapStyle } from '@/lib/openFreeMapStyle';

jest.mock('@/components/map/hooks/useMotoristaLocationMapLibre', () => ({
  useMotoristaLocationMapLibre: () => ({ location: null }),
}));

jest.mock('@/hooks/useRouteDirections', () => ({
  useRouteDirections: () => ({ routeCoordinates: [] }),
}));

jest.mock('@/lib/openFreeMapStyle', () => ({
  getOpenFreeMapStyle: jest.fn().mockResolvedValue('mock-style-url'),
  installOpenFreeMapMissingImageHandler: jest.fn(() => jest.fn()),
}));

type Handler = (...args: unknown[]) => void;
type CanvasListener = (event: Event) => void;

const mockCanvasListeners = new Map<string, CanvasListener>();

const mockMapa = {
  handlers: new Map<string, Handler>(),
  remove: jest.fn(),
  canvas: {
    style: {} as Record<string, string>,
    addEventListener: jest.fn((evento: string, cb: CanvasListener) => {
      mockCanvasListeners.set(evento, cb);
    }),
    removeEventListener: jest.fn((evento: string) => {
      mockCanvasListeners.delete(evento);
    }),
  },
};
const mockCriarMapa = jest.fn();

jest.mock('maplibre-gl', () => {
  const MockMap = jest.fn().mockImplementation(() => {
    mockCriarMapa();
    return {
      on: jest.fn((evento: string, ...resto: unknown[]) => {
        if (resto.length === 1)
          mockMapa.handlers.set(evento, resto[0] as Handler);
      }),
      off: jest.fn(),
      addControl: jest.fn(),
      remove: mockMapa.remove,
      getLayer: jest.fn(() => undefined),
      getSource: jest.fn(() => undefined),
      addSource: jest.fn(),
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
      removeSource: jest.fn(),
      setPaintProperty: jest.fn(),
      getCanvas: jest.fn(() => mockMapa.canvas),
      fitBounds: jest.fn(),
      flyTo: jest.fn(),
      style: {},
    };
  });
  const lib = {
    Map: MockMap,
    Marker: jest.fn(),
    NavigationControl: jest.fn(),
    LngLatBounds: jest.fn((sw: unknown, ne: unknown) => ({ sw, ne })),
    Popup: jest.fn(),
  };
  return { __esModule: true, default: lib, ...lib };
});

import MapaWebMapLibre from '../MapaWebMapLibre';

const PARADAS = [
  {
    id: 'p1',
    ordem: 1,
    endereco: 'Rua A, 1',
    latitude: -23.55,
    longitude: -46.63,
    status: 'pendente' as const,
    tipo: 'entrega' as const,
    is_checkpoint: true,
  },
];

type Props = Partial<React.ComponentProps<typeof MapaWebMapLibre>>;

function elemento(props: Props = {}) {
  return (
    <MapaWebMapLibre
      paradas={PARADAS}
      onMapPress={jest.fn()}
      onMarkerPress={jest.fn()}
      unidadeNome="Unidade"
      {...props}
    />
  );
}

async function renderizar(props: Props = {}) {
  const tela = render(elemento(props), { createNodeMock: () => ({}) });
  await act(async () => {});
  return tela;
}

const disparar = (evento: string, ...args: unknown[]) =>
  act(() => {
    mockMapa.handlers.get(evento)?.(...args);
  });

const MENSAGEM = 'Erro ao carregar o mapa';

describe('MapaWebMapLibre – erro do mapa', () => {
  beforeEach(() => {
    mockMapa.handlers.clear();
    mockCanvasListeners.clear();
    mockMapa.remove.mockClear();
    mockMapa.canvas.addEventListener.mockClear();
    mockMapa.canvas.removeEventListener.mockClear();
    mockCriarMapa.mockReset();
    (getOpenFreeMapStyle as jest.Mock).mockResolvedValue('mock-style-url');
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
    jest.spyOn(logger, 'error').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('erro de tile depois do load mantém o mapa', async () => {
    const { queryByText } = await renderizar();
    disparar('load');

    disparar('error', {
      sourceId: 'openmaptiles',
      tile: {},
      error: new Error('404'),
    });

    expect(queryByText(MENSAGEM)).toBeNull();
    expect(mockMapa.remove).not.toHaveBeenCalled();
  });

  it('erro qualquer depois do load não derruba o mapa', async () => {
    const { queryByText } = await renderizar();
    disparar('load');

    disparar('error', { error: new Error('qualquer coisa') });

    expect(queryByText(MENSAGEM)).toBeNull();
  });

  it.each([
    ['tile', { sourceId: 'openmaptiles', tile: {}, error: new Error('404') }],
    ['sprite', { error: new Error('Could not load sprite.json') }],
    ['glifo', { error: new Error('glyphs 0-255.pbf failed') }],
  ])('erro de %s antes do load não mostra a mensagem', async (_t, evento) => {
    const { queryByText } = await renderizar();

    disparar('error', evento);

    expect(queryByText(MENSAGEM)).toBeNull();
  });

  it('erro de estilo antes do load mostra a mensagem, remove a instância uma vez e exibe o esquemático', async () => {
    const { getByText, getByTestId, unmount } = await renderizar();

    disparar('error', { error: new Error('style') });

    expect(getByText(MENSAGEM)).toBeTruthy();
    expect(getByTestId('mapa-web-esquematico')).toBeTruthy();
    expect(mockMapa.remove).toHaveBeenCalledTimes(1);

    unmount();
    expect(mockMapa.remove).toHaveBeenCalledTimes(1);
  });

  it('GPUInitializationError exibe diagnóstico de WebGL2, fallback esquemático e permite tentar novamente', async () => {
    const gpuError = new Error('WebGL2 is required to display this map');
    gpuError.name = 'GPUInitializationError';
    mockCriarMapa.mockImplementationOnce(() => {
      throw gpuError;
    });

    const { getByText, getByTestId, getByLabelText, queryByTestId } =
      await renderizar();

    expect(
      getByText('Mapa interativo indisponível neste navegador'),
    ).toBeTruthy();
    expect(getByText(/chrome:\/\/settings\/system/)).toBeTruthy();
    expect(getByTestId('mapa-web-esquematico')).toBeTruthy();
    expect(mockCriarMapa).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.press(getByLabelText('Tentar novamente'));
    });

    expect(mockCriarMapa).toHaveBeenCalledTimes(2);
    expect(queryByTestId('mapa-web-erro-banner')).toBeNull();
  });

  it('falha de rede ao buscar estilo exibe diagnóstico de rede', async () => {
    (getOpenFreeMapStyle as jest.Mock).mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );

    const { getByText, getByTestId } = await renderizar();

    expect(
      getByText('Não foi possível carregar o mapa pela rede'),
    ).toBeTruthy();
    expect(getByTestId('mapa-web-esquematico')).toBeTruthy();
  });

  it('webglcontextlost no canvas descarta a instância e exibe diagnóstico de contexto perdido', async () => {
    const { getByText, getByTestId } = await renderizar();
    disparar('load');

    const listener = mockCanvasListeners.get('webglcontextlost');
    expect(listener).toBeDefined();

    act(() => {
      listener?.({ preventDefault: jest.fn() } as unknown as Event);
    });

    expect(mockMapa.remove).toHaveBeenCalledTimes(1);
    expect(getByText('O mapa perdeu a conexão gráfica')).toBeTruthy();
    expect(getByTestId('mapa-web-esquematico')).toBeTruthy();
  });

  it('trocar o onMapPress não recria o mapa e o clique usa o mais novo', async () => {
    const primeiro = jest.fn();
    const segundo = jest.fn();
    const { rerender } = await renderizar({ onMapPress: primeiro });

    rerender(elemento({ onMapPress: segundo }));
    await act(async () => {});

    expect(mockCriarMapa).toHaveBeenCalledTimes(1);
    expect(mockMapa.remove).not.toHaveBeenCalled();

    disparar('click');
    expect(primeiro).not.toHaveBeenCalled();
    expect(segundo).toHaveBeenCalledTimes(1);
  });
});
