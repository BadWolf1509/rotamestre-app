/**
 * Iniciar a rota mostra UM diálogo.
 *
 * POR QUE EXISTE. Sem "Permitir o tempo todo", o início abria o aviso nativo
 * "Rastreamento Limitado" e, em seguida, o "Rota Iniciada" da tela: um ficava
 * sobre o outro (moto g15, 27/12/2026). O aviso agora volta do `startRoute` e
 * entra no mesmo diálogo.
 */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import MotoristaInicio from '../inicio';

const mockShowSuccess = jest.fn();
const mockShowWarning = jest.fn();
const mockStartRoute = jest.fn();

jest.mock('@/hooks/useAlert', () => ({
  useAlert: () => ({
    showWarning: (...a: unknown[]) => mockShowWarning(...a),
    showSuccess: (...a: unknown[]) => mockShowSuccess(...a),
    showError: jest.fn(),
    AlertDialog: null,
  }),
}));
jest.mock('@/context/RouteStatusContext', () => ({
  useRouteStatus: () => ({
    routeStatus: 'pending',
    route: { id: 'rota-1', status: 'pendente', unidade_id: 'u-1' },
    paradas: [],
    currentStop: null,
    nextStop: null,
    progress: { completed: 0, total: 1 },
    outrasRotas: [],
    preferirRota: jest.fn(),
    refreshRoute: jest.fn(),
    startRoute: mockStartRoute,
    skipStop: jest.fn(),
    completeRoute: jest.fn(),
  }),
}));
jest.mock('@/components/motorista/home/StartRouteButton', () => {
  const { Pressable: P, Text: T } = jest.requireActual('react-native');
  return {
    StartRouteButton: (props: { onPress: () => void }) => (
      <P onPress={props.onPress}>
        <T>iniciar</T>
      </P>
    ),
  };
});

// Stubs sem papel no teste.
jest.mock('@/services/locationTracking', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('@/lib/navigation', () => ({ abrirNavegacao: jest.fn() }));
jest.mock('@/components/motorista/NavigationMode', () => ({
  NavigationMode: () => null,
}));
jest.mock('@/components/motorista/ModaisDaParada', () => ({
  ModaisDaParada: () => null,
}));
jest.mock('@/components/motorista/home/MainCard', () => ({
  MainCard: () => null,
}));
jest.mock('@/components/motorista/home/MiniMap', () => ({
  MiniMap: () => null,
}));
jest.mock('@/components/motorista/home/StatusSection', () => ({
  StatusSection: () => null,
}));
jest.mock('@/components/IncidentReportWizard', () => ({
  IncidentReportWizard: () => null,
}));
jest.mock('@/components/SwipeOnboarding', () => ({
  SwipeOnboarding: () => null,
  hasSeenSwipeOnboarding: jest.fn().mockResolvedValue(true),
}));
jest.mock('@/design-system', () => ({
  Dialog: () => null,
  SupportModal: () => null,
}));
jest.mock('@/hooks/motorista/useRestaurarConclusaoEmVoo', () => ({
  useRestaurarConclusaoEmVoo: jest.fn(),
}));
jest.mock('@/hooks/motorista/useRestaurarRascunhoIncidente', () => ({
  useRestaurarRascunhoIncidente: jest.fn(),
}));
jest.mock('@/hooks/useRevalidarPermissaoDeLocalizacao', () => ({
  useRevalidarPermissaoDeLocalizacao: jest.fn(),
}));
jest.mock('@/hooks/useLocationWatcher', () => ({
  useLocationWatcher: jest.fn(),
}));
jest.mock('@/hooks/useUser', () => ({
  useUser: () => ({ userData: { id: 'motorista-1', nome: 'Teste' } }),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ status: 'granted', canAskAgain: true }),
  requestForegroundPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ status: 'granted', canAskAgain: true }),
  getCurrentPositionAsync: jest
    .fn()
    .mockResolvedValue({ coords: { latitude: -7.1, longitude: -34.8 } }),
  Accuracy: { Balanced: 3, High: 4 },
}));

describe('Início do motorista: aviso ao iniciar a rota', () => {
  beforeEach(() => jest.clearAllMocks());

  it('com o rastreamento limitado, junta os dois textos num diálogo', async () => {
    mockStartRoute.mockResolvedValue({
      titulo: 'Rastreamento Limitado',
      mensagem: 'Ative "Sempre" nas configurações.',
      botao: 'Entendi',
    });
    const { getByText } = render(<MotoristaInicio />);

    fireEvent.press(getByText('iniciar'));

    await waitFor(() => expect(mockShowWarning).toHaveBeenCalledTimes(1));
    const [titulo, mensagem] = mockShowWarning.mock.calls[0];
    expect(titulo).toBe('Rota Iniciada');
    expect(mensagem).toContain('Boa viagem!');
    expect(mensagem).toContain('Ative "Sempre" nas configurações.');
    expect(mockShowSuccess).not.toHaveBeenCalled();
  });

  it('sem aviso, segue o "Rota Iniciada" de sempre', async () => {
    mockStartRoute.mockResolvedValue(null);
    const { getByText } = render(<MotoristaInicio />);

    fireEvent.press(getByText('iniciar'));

    await waitFor(() =>
      expect(mockShowSuccess).toHaveBeenCalledWith(
        'Rota Iniciada',
        'Boa viagem! Dirija com segurança.',
      ),
    );
    expect(mockShowWarning).not.toHaveBeenCalled();
  });
});
