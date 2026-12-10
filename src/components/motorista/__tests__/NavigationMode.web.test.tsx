/**
 * @jest-environment ./jest.ambiente-jsdom.js
 */

/**
 * NavigationMode.web – o mapa inicializa
 *
 * O efeito que cria o maplibre roda uma vez, no mount, e sai cedo sem
 * `mapContainerRef.current`. Se o `<div>` do mapa só renderiza depois de
 * `mapLoaded`, e `mapLoaded` só vira true no `load` do mapa, o mapa nunca é
 * criado e a tela fica em "Carregando mapa..." para sempre.
 *
 * Aqui o mapa inicializa de verdade: o `createNodeMock` dá ao `<div>` um nó,
 * e o evento `load` do maplibre é disparado à mão (o modelo é o
 * MapaWebMapLibre.camera.test.tsx).
 */

import { act, fireEvent, render } from '@testing-library/react-native';
import * as maplibregl from 'maplibre-gl';
import React from 'react';

import { CORES_SOBRE_O_MAPA } from '@/components/map/coresSobreOMapa';
import { logger } from '@/lib/logger';
import { PREFERENCIAS_PADRAO } from '@/lib/motorista/preferenciasNavegacaoPadrao';

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

jest.mock('@/lib/permissoes', () => ({
  // Sem permissão: o efeito de localização para cedo e não mexe no estado.
  pedirPermissao: jest.fn(() => new Promise(() => {})),
  oferecerSaidaParaConfiguracoes: jest.fn(),
}));

jest.mock('@/hooks/useLocationWatcher', () => ({
  useLocationWatcher: jest.fn(),
}));

jest.mock('@/hooks/useRevalidarPermissaoDeLocalizacao', () => ({
  useRevalidarPermissaoDeLocalizacao: jest.fn(),
}));

// Sem promessa de propósito: na web `abrirNavegacao` é síncrona e devolve
// undefined (`navigation.web.ts`). Um mock com Promise esconderia o `.catch`
// que quebra no navegador; quem chama usa `void`.
jest.mock('@/lib/navigation', () => ({ abrirNavegacao: jest.fn() }));

jest.mock('@/lib/maplibreWorker', () => ({
  configureMaplibreWorker: jest.fn(),
}));

jest.mock('@/lib/openFreeMapStyle', () => ({
  getOpenFreeMapStyle: jest.fn().mockResolvedValue('mock-style-url'),
  installOpenFreeMapMissingImageHandler: jest.fn(() => jest.fn()),
}));

jest.mock('../NavigationInfoPanelWeb', () => ({
  NavigationInfoPanelWeb: () => null,
}));

jest.mock('../NavigationSettings', () => ({
  NavigationSettings: () => null,
}));

const mockShowConfirm = jest.fn((_opcoes: unknown) => new Promise(() => {}));
jest.mock('@/hooks/useAlert', () => ({
  useAlert: () => ({
    showConfirm: mockShowConfirm,
    AlertDialog: () => null,
  }),
}));

const mockParada = (id: string, ordem: number) => ({
  id,
  ordem,
  endereco: `Rua ${id}`,
  latitude: -23.5 - ordem / 100,
  longitude: -46.6 - ordem / 100,
  status: 'pendente' as const,
  tipo: 'entrega' as const,
  is_checkpoint: true,
});

const PARADA_ATUAL = mockParada('p1', 1);
const PROXIMA = mockParada('p2', 2);
const PARADAS = [PARADA_ATUAL, PROXIMA];

// Retorno estável entre renders: só o theme muda de um render para outro.
const mockLogica: { distance: number | null; [chave: string]: unknown } = {
  userLocation: null,
  speed: 0,
  distance: null,
  eta: null,
  isTracking: false,
  setIsTracking: jest.fn(),
  showSettings: false,
  setShowSettings: jest.fn(),
  routePath: [],
  // O hook real devolve as preferências completas (o componente não preenche mais).
  preferences: PREFERENCIAS_PADRAO,
  realParadas: PARADAS,
  startCheckpoint: null,
  endCheckpoint: null,
  currentStopIndex: 0,
  nextStopAfterCurrent: PROXIMA,
  pendingStops: [PROXIMA],
  isEntrega: true,
  isNearDestination: false,
  formatDistance: jest.fn(),
  getSpeedColor: jest.fn(),
  loadPreferences: jest.fn(),
  updateLocationFromCoords: jest.fn(),
};

jest.mock('@/hooks/navigation', () => ({
  useNavigationModeLogic: () => mockLogica,
}));

type Handler = (...args: unknown[]) => void;

const mockMapa = {
  handlers: new Map<string, Handler>(),
  instancias: [] as Array<{ remove: jest.Mock }>,
};

jest.mock('maplibre-gl', () => {
  const MockMap = jest.fn().mockImplementation(() => {
    const instancia = {
      on: jest.fn((evento: string, handler: Handler) => {
        mockMapa.handlers.set(evento, handler);
      }),
      remove: jest.fn(),
      setCenter: jest.fn(),
      flyTo: jest.fn(),
      getLayer: jest.fn(() => undefined),
      getSource: jest.fn(() => undefined),
      addSource: jest.fn(),
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
      removeSource: jest.fn(),
    };
    mockMapa.instancias.push(instancia);
    return instancia;
  });
  const Marker = jest.fn().mockImplementation(() => {
    const marker = {
      setLngLat: jest.fn(() => marker),
      addTo: jest.fn(() => marker),
      remove: jest.fn(),
    };
    return marker;
  });
  const lib = { Map: MockMap, Marker };
  return { __esModule: true, default: lib, ...lib };
});

import { NavigationMode } from '../NavigationMode.web';

const MockMap = maplibregl.Map as unknown as jest.Mock;
const MockMarker = maplibregl.Marker as unknown as jest.Mock;

const onComplete = jest.fn();
const onSkip = jest.fn();
const onExit = jest.fn();

function elemento(paradaAtual = PARADA_ATUAL) {
  return (
    <NavigationMode
      currentStop={paradaAtual}
      nextStop={PROXIMA}
      paradas={PARADAS}
      rotaId="rota-1"
      onComplete={onComplete}
      onSkip={onSkip}
      onExit={onExit}
    />
  );
}

async function renderizarCarregado() {
  const tela = render(elemento(), { createNodeMock: () => ({}) });
  // getOpenFreeMapStyle resolve numa microtask; depois o 'load' do maplibre.
  await act(async () => {});
  act(() => {
    mockMapa.handlers.get('load')?.();
  });
  return tela;
}

// O mock global não é __esModule: `import * as` copiaria o objeto, e o spy
// pegaria na cópia. requireMock devolve o objeto que o componente usa.
const estilos = jest.requireMock<{ useUnistyles: () => { theme: object } }>(
  '@/utils/styles',
);

describe('NavigationMode.web – mapa inicializa', () => {
  const base = estilos.useUnistyles();

  beforeEach(() => {
    jest.clearAllMocks();
    mockMapa.handlers.clear();
    mockMapa.instancias = [];
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
    jest.spyOn(logger, 'error').mockImplementation(() => {});
    // O real devolve um proxy NOVO de theme a cada render, com
    // theme.colors estável (ver PR #596).
    jest
      .spyOn(estilos, 'useUnistyles')
      .mockImplementation(
        () => ({ ...base, theme: { ...base.theme } }) as never,
      );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('cria o mapa no container e sai do "Carregando mapa..." no load', async () => {
    const tela = await renderizarCarregado();

    expect(MockMap).toHaveBeenCalledTimes(1);
    expect(MockMap.mock.calls[0][0].container).toBeTruthy();
    expect(tela.queryByText('Carregando mapa...')).toBeNull();
  });

  it('mostra "Carregando mapa..." enquanto o load não chega', async () => {
    const tela = render(elemento(), { createNodeMock: () => ({}) });
    await act(async () => {});

    expect(tela.getByText('Carregando mapa...')).toBeTruthy();
  });

  it('não recria os marcadores das paradas num re-render', async () => {
    const tela = await renderizarCarregado();
    const marcadoresNoLoad = MockMarker.mock.calls.length;
    expect(marcadoresNoLoad).toBeGreaterThan(0);

    tela.rerender(elemento());

    expect(MockMarker.mock.calls.length).toBe(marcadoresNoLoad);
  });

  it('sai de "Carregando mapa..." com GPUInitializationError e permite tentar novamente', async () => {
    const gpuError = new Error('WebGL2 is required');
    gpuError.name = 'GPUInitializationError';
    MockMap.mockImplementationOnce(() => {
      throw gpuError;
    });

    const tela = render(elemento(), { createNodeMock: () => ({}) });
    await act(async () => {});

    expect(tela.queryByTestId('navegacao-web-carregando')).toBeNull();
    expect(tela.getByTestId('navegacao-web-erro')).toBeTruthy();
    expect(
      tela.getByText('Mapa interativo indisponível neste navegador'),
    ).toBeTruthy();

    await act(async () => {
      fireEvent.press(tela.getByLabelText('Tentar novamente'));
    });

    expect(MockMap).toHaveBeenCalledTimes(2);
    expect(tela.queryByTestId('navegacao-web-erro')).toBeNull();
  });

  it('erro fatal antes do load remove a instância e exibe erro, mas erro de tile mantém o mapa', async () => {
    const tela = render(elemento(), { createNodeMock: () => ({}) });
    await act(async () => {});

    act(() => {
      mockMapa.handlers.get('error')?.({
        sourceId: 'openmaptiles',
        tile: {},
        error: new Error('404'),
      });
    });
    expect(tela.queryByTestId('navegacao-web-erro')).toBeNull();

    act(() => {
      mockMapa.handlers.get('error')?.({ error: new Error('style') });
    });
    expect(mockMapa.instancias[0].remove).toHaveBeenCalledTimes(1);
    expect(tela.getByTestId('navegacao-web-erro')).toBeTruthy();
    expect(tela.getByText('Erro ao carregar o mapa')).toBeTruthy();
  });
});

describe('NavigationMode.web – aviso de chegada', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMapa.handlers.clear();
    mockLogica.distance = null;
  });

  afterAll(() => {
    mockLogica.distance = null;
  });

  // Cada posição nova dentro do raio muda a distância e re-dispara o efeito.
  // Sem a guarda por parada (a do nativo, `chegadaAnunciadaPara` em
  // locationTracking.ts), o "Chegou ao Destino!" reabria a cada leitura.
  it('avisa uma vez por parada, mesmo com várias posições dentro do raio', async () => {
    mockLogica.distance = 20;
    const tela = await renderizarCarregado();
    mockLogica.distance = 15;
    tela.rerender(elemento());
    mockLogica.distance = 8;
    tela.rerender(elemento());

    expect(mockShowConfirm).toHaveBeenCalledTimes(1);
  });

  it('avisa de novo depois de sair e voltar ao raio', async () => {
    mockLogica.distance = 20;
    const tela = await renderizarCarregado();
    mockLogica.distance = 200;
    tela.rerender(elemento());
    mockLogica.distance = 10;
    tela.rerender(elemento());

    expect(mockShowConfirm).toHaveBeenCalledTimes(2);
  });

  it('avisa a próxima parada ao chegar nela', async () => {
    mockLogica.distance = 20;
    const tela = await renderizarCarregado();
    mockLogica.distance = 12;
    tela.rerender(elemento(PROXIMA));

    expect(mockShowConfirm).toHaveBeenCalledTimes(2);
  });
});

describe('NavigationMode.web – tema escuro', () => {
  const PALETA = Object.values(CORES_SOBRE_O_MAPA) as string[];
  const escuro = jest.requireActual('@/utils/styles.base').darkTheme;
  const c = escuro.colors;
  // Tokens do escuro que a paleta clara não tem: se algum aparecer no HTML, o
  // marcador voltou a ler o tema (o estilo do mapa é sempre claro).
  const TOKENS_ESCUROS = [
    c.white,
    c.black,
    c.gray200,
    c.gray400,
    c.warning,
    c.error,
    c.info,
    c.success,
    c.primary,
  ].filter((valor: string) => !PALETA.includes(valor));

  let espiaoTema: jest.SpyInstance;

  const original = {
    routePath: mockLogica.routePath,
    startCheckpoint: mockLogica.startCheckpoint,
    endCheckpoint: mockLogica.endCheckpoint,
    pendingStops: mockLogica.pendingStops,
    userLocation: mockLogica.userLocation,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockMapa.handlers.clear();
    espiaoTema = jest
      .spyOn(estilos, 'useUnistyles')
      .mockReturnValue({ theme: escuro } as never);
    // Cobre todos os desenhos: checkpoints, pino não-próximo e seta do motorista.
    mockLogica.startCheckpoint = mockParada('ini', 0);
    mockLogica.endCheckpoint = mockParada('fim', 9);
    mockLogica.pendingStops = [PROXIMA, mockParada('p3', 3)];
    mockLogica.userLocation = {
      latitude: -23.5,
      longitude: -46.6,
      heading: 90,
    };
  });

  afterEach(() => {
    Object.assign(mockLogica, original);
    espiaoTema.mockRestore();
  });

  it('os tokens escuros de fato diferem da paleta (a asserção não é vazia)', () => {
    expect(TOKENS_ESCUROS.length).toBeGreaterThan(0);
  });

  it('nenhum marcador usa token do tema escuro', async () => {
    await renderizarCarregado();
    const html = MockMarker.mock.calls
      .map((chamada) => chamada[0].element.outerHTML)
      .join('\n')
      .toLowerCase();

    for (const token of TOKENS_ESCUROS) {
      expect(html).not.toContain(token.toLowerCase());
    }
    expect(html).toContain(CORES_SOBRE_O_MAPA.erro); // destino de entrega
    expect(html).toContain(CORES_SOBRE_O_MAPA.proxima); // próxima parada
    expect(html).toContain(CORES_SOBRE_O_MAPA.apagada); // parada não-próxima
    expect(html).toContain('data-tipo="partida"'); // pino da unidade
    expect(html).toContain(CORES_SOBRE_O_MAPA.usuario); // seta do motorista
  });

  // U8-4: a bolinha sem rumo tinha o azul do Google fixo, diferente da seta
  // com rumo (`CORES_SOBRE_O_MAPA.usuario`).
  it('bolinha do motorista sem rumo usa a cor do usuário da paleta', async () => {
    mockLogica.userLocation = { latitude: -23.5, longitude: -46.6 };
    await renderizarCarregado();
    const html = MockMarker.mock.calls
      .map((chamada) => chamada[0].element.outerHTML)
      .join('\n')
      .toLowerCase();

    expect(html).not.toContain('#4285f4');
    expect(html).toContain(CORES_SOBRE_O_MAPA.usuario.toLowerCase());
  });

  it('linha da rota usa a cor da marca da paleta clara', async () => {
    mockLogica.routePath = [
      { latitude: -23.5, longitude: -46.6 },
      { latitude: -23.6, longitude: -46.7 },
    ];
    await renderizarCarregado();

    const mapa = MockMap.mock.results[0].value;
    const camada = mapa.addLayer.mock.calls[0][0];
    expect(camada.paint['line-color']).toBe(CORES_SOBRE_O_MAPA.marca);
  });
});

describe('NavigationMode.web — pino da unidade', () => {
  const SEDE_INI = { ...mockParada('ini', 0), is_checkpoint: false };
  const SEDE_FIM = {
    ...mockParada('fim', 9),
    latitude: SEDE_INI.latitude,
    longitude: SEDE_INI.longitude,
    is_checkpoint: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockMapa.handlers.clear();
    mockLogica.startCheckpoint = SEDE_INI;
    mockLogica.endCheckpoint = SEDE_FIM;
  });
  afterEach(() => {
    mockLogica.startCheckpoint = null;
    mockLogica.endCheckpoint = null;
  });

  function tiposDosPinos() {
    return MockMarker.mock.calls
      .map((c) => (c[0] as { element?: HTMLElement }).element?.dataset.tipo)
      .filter(Boolean);
  }

  it('partida e chegada no mesmo lugar: um pino de sede', async () => {
    await renderizarCarregado();
    expect(tiposDosPinos()).toEqual(['sede']);
  });

  it('voltando à sede (parada atual = chegada), nenhum pino da unidade', async () => {
    render(elemento(SEDE_FIM), { createNodeMock: () => ({}) });
    await act(async () => {});
    act(() => {
      mockMapa.handlers.get('load')?.();
    });
    expect(tiposDosPinos()).toEqual([]);
  });
});
