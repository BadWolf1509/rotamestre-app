/**
 * Nova Entrega: antes de abrir a revisão, quem já tem rota em aberto em outra
 * loja no mesmo dia pede confirmação — recusar não abre a revisão.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import React from 'react';

import { logger } from '@/lib/logger';

import NovaEntrega from '../nova-entrega';

const mockShowConfirm = jest.fn();
let mockMotoristas: Array<Record<string, unknown>> = [];

jest.mock('@/hooks/useAlert', () => ({
  useAlert: () => ({ showConfirm: mockShowConfirm, AlertDialog: null }),
}));
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({
    isDesktop: true,
    isMobile: false,
    isTablet: false,
    width: 1280,
  }),
}));
jest.mock('@/hooks/useUnidadeAtiva', () => ({
  useUnidadeAtiva: () => ({ unidadeAtiva: 'loja-a', loading: false }),
}));
const mockBuscarRotasEmOutraLoja = jest.fn();
jest.mock('@/lib/gestor/rotasEmOutraLoja', () => ({
  buscarRotasEmOutraLoja: (...a: unknown[]) => mockBuscarRotasEmOutraLoja(...a),
}));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));
jest.mock('@/hooks/useDesktopHeaderMenu', () => ({
  useDesktopHeaderMenu: () => ({
    userMenuTrigger: null,
    userMenuItems: [],
    logoutModal: null,
  }),
}));

// Os componentes da tela viram stubs: o que importa é a decisão do `openReview`.
jest.mock('@/components/gestor/nova-entrega', () => {
  const { Text: T, TouchableOpacity: Botao } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    FormularioParada: () => null,
    ParadasListAndActions: ({
      onGenerateRoute,
    }: {
      onGenerateRoute: () => void;
    }) => (
      <Botao accessibilityLabel="Gerar rota" onPress={onGenerateRoute}>
        <T>Gerar rota</T>
      </Botao>
    ),
    RouteReviewModal: ({ visible }: { visible: boolean }) =>
      visible ? <T>Revisão aberta</T> : null,
    novaEntregaStyles: {},
  };
});

jest.mock('@/hooks/useNovaEntrega', () => ({
  useNovaEntrega: () => ({
    form: {
      control: {},
      formState: { errors: {} },
      setValue: jest.fn(),
      getValues: jest.fn(),
      clearErrors: jest.fn(),
      handleSubmit: jest.fn(),
      watch: jest.fn(),
    },
    paradas: [],
    motorista: {
      lista: mockMotoristas,
      selecionado: 'm1',
      carregando: false,
    },
    rascunho: {
      hidratando: false,
      salvando: false,
      salvoEm: null,
      erro: null,
    },
    percurso: {
      rotaOtimizada: null,
      ordemManual: false,
      distanciaManualReal: null,
      enderecoUnidade: null,
      carregandoEndereco: false,
    },
    vinculoSelecionado: '',
    dataRota: '2026-12-14',
    setDataRota: jest.fn(),
    isLoading: false,
    retiradasDisponiveis: [],
    paradasStatus: {},
    routeValidation: { erros: [], avisos: [] },
    canGenerateRoute: true,
    editingParada: null,
    toastState: { visible: false, message: '', type: 'info' },
    showToast: jest.fn(),
    hideToast: jest.fn(),
    setVinculoSelecionado: jest.fn(),
    onAddParada: jest.fn(),
    localizarLote: jest.fn(),
    confirmarLocalLote: jest.fn(),
    importParadas: jest.fn(),
    startEditParada: jest.fn(),
    cancelEditParada: jest.fn(),
    removeParada: jest.fn(),
    moveParadaUp: jest.fn(),
    moveParadaDown: jest.fn(),
    reorderParadas: jest.fn(),
    gerarRota: jest.fn(),
    limparFormulario: jest.fn(),
    findDuplicate: jest.fn(),
    userData: { id: 'g1', nome: 'Gestora' },
    unidadeNome: 'Loja A',
  }),
}));

const motorista = (extra: Record<string, unknown> = {}) => ({
  id: 'm1',
  nome: 'Joao',
  email: 'joao@teste.com',
  ativo: true,
  nuncaEntrou: false,
  ...extra,
});

describe('Nova Entrega — rota em aberto em outra loja', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('com rotasEmOutraLoja 1 e confirmação negada, a revisão não abre', async () => {
    mockMotoristas = [motorista({ rotasEmOutraLoja: 1 })];
    mockShowConfirm.mockResolvedValue(false);

    render(<NovaEntrega />);
    fireEvent.press(screen.getByLabelText('Gerar rota'));

    await waitFor(() => {
      expect(mockShowConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Motorista com rota em outra loja',
          confirmText: 'Lançar mesmo assim',
        }),
      );
    });
    expect(screen.queryByText('Revisão aberta')).toBeNull();
  });

  it('com a confirmação aceita, a revisão abre', async () => {
    mockMotoristas = [motorista({ rotasEmOutraLoja: 1 })];
    mockShowConfirm.mockResolvedValue(true);

    render(<NovaEntrega />);
    fireEvent.press(screen.getByLabelText('Gerar rota'));

    expect(await screen.findByText('Revisão aberta')).toBeTruthy();
  });

  it('sem rota em outra loja, abre a revisão sem perguntar', async () => {
    mockMotoristas = [motorista({ rotasEmOutraLoja: 0 })];

    render(<NovaEntrega />);
    fireEvent.press(screen.getByLabelText('Gerar rota'));

    expect(await screen.findByText('Revisão aberta')).toBeTruthy();
    expect(mockShowConfirm).not.toHaveBeenCalled();
    // Contagem já conhecida: não consulta de novo.
    expect(mockBuscarRotasEmOutraLoja).not.toHaveBeenCalled();
  });

  it('contagem ainda não carregada: consulta só esse motorista e, negada a confirmação, não abre', async () => {
    // Janela logo depois de trocar a data (ou no carregamento): sem isso,
    // lançaria sem o aviso.
    mockMotoristas = [motorista({ rotasEmOutraLoja: undefined })];
    mockBuscarRotasEmOutraLoja.mockResolvedValue(new Map([['m1', 1]]));
    mockShowConfirm.mockResolvedValue(false);

    render(<NovaEntrega />);
    fireEvent.press(screen.getByLabelText('Gerar rota'));

    await waitFor(() => {
      expect(mockShowConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Motorista com rota em outra loja' }),
      );
    });
    expect(mockBuscarRotasEmOutraLoja).toHaveBeenCalledWith(
      'loja-a',
      ['m1'],
      '2026-12-14',
    );
    expect(screen.queryByText('Revisão aberta')).toBeNull();
  });

  it('contagem não carregada e consulta falhando: avisa no log e abre a revisão', async () => {
    mockMotoristas = [motorista({ rotasEmOutraLoja: undefined })];
    const erro = new Error('rpc caiu');
    mockBuscarRotasEmOutraLoja.mockRejectedValue(erro);

    render(<NovaEntrega />);
    fireEvent.press(screen.getByLabelText('Gerar rota'));

    expect(await screen.findByText('Revisão aberta')).toBeTruthy();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('outra loja'),
      erro,
    );
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });
});
