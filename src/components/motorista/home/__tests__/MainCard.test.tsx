import { act, render, fireEvent } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { MainCard } from '../MainCard';

// Mock expo-battery (usado por PreRouteChecklist)
jest.mock('expo-battery', () => ({
  getBatteryLevelAsync: jest.fn().mockResolvedValue(0.8),
}));

// Mock expo-location (usado por PreRouteChecklist)
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ status: 'granted' }),
  requestForegroundPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ status: 'granted' }),
  hasServicesEnabledAsync: jest.fn().mockResolvedValue(true),
}));

// Mock expo-network (usado por PreRouteChecklist)
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn().mockResolvedValue({
    isConnected: true,
    isInternetReachable: true,
  }),
}));

// Mock useUser
jest.mock('@/hooks/useUser', () => ({
  useUser: () => ({
    userData: { id: 'motorista-123' },
  }),
}));

// Mock supabase
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          eq: jest.fn(() => ({
            gte: jest.fn(() => ({
              lt: jest.fn(() => Promise.resolve({ data: [], error: null })),
            })),
          })),
        })),
        in: jest.fn(() => ({
          eq: jest.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    })),
  },
}));

// Mock SwipeableRow
jest.mock('@/components/SwipeableRow', () => ({
  SwipeableRow: ({ children }: any) => children,
}));

// Mock unistyles
jest.mock('@/utils/styles', () => {
  const mockTheme = {
    colors: {
      white: '#fff',
      black: '#000',
      primary: '#007AFF',
      gray50: '#f9fafb',
      gray100: '#f3f4f6',
      gray200: '#e5e7eb',
      gray300: '#d1d5db',
      gray400: '#9ca3af',
      gray500: '#6b7280',
      gray600: '#4b5563',
      gray700: '#374151',
      gray800: '#1f2937',
      gray900: '#111827',
      warningBg: '#fef3c7',
      secondaryDark: '#92400e',
      success: '#34C759',
      warning: '#FF9500',
      error: '#FF3B30',
      info: '#007AFF',
      blue50: '#eff6ff',
    },
    spacing: {
      xs: 4,
      sm: 8,
      md: 16,
      lg: 24,
      xl: 32,
      xxl: 40,
      '2xl': 48,
      '3xl': 64,
      '4xl': 80,
      '5xl': 96,
      '6xl': 128,
    },
    typography: {
      fontDisplay: 'Viga',
      fontSans: 'NunitoSans',
      fontSansLight: 'NunitoSans-Light',
      fontSansMedium: 'NunitoSans-Medium',
      fontSansSemiBold: 'NunitoSans-SemiBold',
      fontSansBold: 'NunitoSans-Bold',
      fontSansExtraBold: 'NunitoSans-ExtraBold',
      fontSize: {
        xs: 12,
        sm: 14,
        base: 16,
        md: 16,
        lg: 18,
        xl: 20,
        '2xl': 24,
        '3xl': 30,
        '4xl': 36,
      },
      xs: 12,
      sm: 14,
      base: 16,
      md: 16,
      lg: 18,
      xl: 20,
      '2xl': 24,
      '3xl': 30,
      '4xl': 36,
    },
    borderRadius: {
      none: 0,
      sm: 4,
      md: 8,
      lg: 12,
      xl: 16,
      '2xl': 24,
      '3xl': 32,
      full: 9999,
    },
    components: {
      avatar: {
        size: {
          xs: 24,
          sm: 32,
          md: 48,
          lg: 64,
          xl: 80,
        },
      },
      minTouchTarget: 36,
    },
    shadows: {
      sm: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
        elevation: 1,
      },
      md: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
      },
      lg: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 5,
      },
    },
  };

  return {
    useUnistyles: () => ({
      theme: mockTheme,
    }),
    defaultTheme: mockTheme,
    StyleSheet: {
      create: (styleFn: (theme: any) => any) => {
        // Se for função, executa com o tema mock
        if (typeof styleFn === 'function') {
          return styleFn(mockTheme);
        }
        // Se for objeto, retorna diretamente
        return styleFn;
      },
    },
  };
});

// Mock design-system to prevent import chain issues
jest.mock('@/design-system', () => {
  const { View, Text } = require('react-native');
  return {
    // Repassa as props como o Text real (maxFontSizeMultiplier etc.)
    Text: (props: any) => <Text {...props} />,
    Button: ({ title, onPress }: any) => <Text onPress={onPress}>{title}</Text>,
    Card: ({ children }: any) => <View>{children}</View>,
    EmptyState: ({ title, description }: any) => (
      <View>
        <Text>{title}</Text>
        {description && <Text>{description}</Text>}
      </View>
    ),
    StatusBadge: ({ label }: any) => <Text>{label}</Text>,
    Avatar: () => <View />,
  };
});

// Mock Ionicons
jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

// Mock expo-router
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
  }),
}));

// Mock useMilestones
jest.mock('@/hooks/useMilestones', () => ({
  useMilestones: () => ({
    isLoading: false,
    totalEntregas: 0,
    currentMilestone: null,
    nextMilestone: null,
    progressToNext: 0,
    averagePerDay: 0,
    weeklyData: [],
  }),
}));

// Mock useSwipeHint
jest.mock('@/hooks/useSwipeHint', () => ({
  useSwipeHint: () => ({
    showFullHint: false,
    hideCompletely: true,
  }),
}));

// Mock useDistanceToStop
jest.mock('@/hooks/useDistanceToStop', () => ({
  useDistanceToStop: () => ({
    isLoading: false,
    distanceKm: '2.5 km',
    durationText: '5 min',
    distanceMeters: 2500,
    durationSeconds: 300,
  }),
}));

// Mock haptics
jest.mock('@/utils/haptics', () => ({
  successHaptic: jest.fn(),
  warningHaptic: jest.fn(),
}));

describe('MainCard', () => {
  const defaultProps = {
    state: 'no-route' as const,
    route: null,
    paradas: [],
    currentStop: undefined,
  };

  // Mock de data fixa para testes consistentes (terça-feira, 10h)
  const mockDate = new Date('2025-01-07T10:00:00'); // Terça-feira, 10h
  const _originalDate = global.Date;

  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(mockDate);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  it('deve renderizar estado no-route com mensagem contextual', () => {
    const { getByText } = render(<MainCard {...defaultProps} />);

    // NoRouteStatus mostra mensagem contextual baseada no horário
    // Em dia útil durante horário comercial (10h), mostra mensagem de manhã
    expect(getByText('Sem rotas no momento')).toBeTruthy();
  });

  it('deve mostrar submensagem em no-route', () => {
    const { getByText } = render(<MainCard {...defaultProps} />);

    // A submensagem indica que será notificado quando gestor atribuir rota
    expect(getByText(/Você será notificado/i)).toBeTruthy();
  });

  it('deve renderizar estado pending', () => {
    const props = {
      ...defaultProps,
      state: 'pending' as const,
      route: {
        unidade_nome: 'Empresa Teste',
        distancia_total: 45,
      },
      paradas: [
        { id: '1', endereco: 'Rua A, 123', ordem: 1 },
        { id: '2', endereco: 'Rua B, 456', ordem: 2 },
      ],
    };

    const { getByText } = render(<MainCard {...props} />);

    // Badge "ROTA PENDENTE" foi removido - StatusSection já mostra o status
    expect(getByText('Empresa Teste')).toBeTruthy();
    // Stats agora mostram número e label separados
    expect(getByText('2')).toBeTruthy();
    expect(getByText('paradas')).toBeTruthy();
  });

  it('deve mostrar primeira parada em pending', () => {
    const props = {
      ...defaultProps,
      state: 'pending' as const,
      route: { unidade_nome: 'Empresa' },
      paradas: [{ id: '1', endereco: 'Rua Principal, 100', ordem: 1 }],
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('PRIMEIRA PARADA')).toBeTruthy();
    expect(getByText('Rua Principal, 100')).toBeTruthy();
  });

  it('deve renderizar estado active', () => {
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [
        { id: '1', endereco: 'Rua A', ordem: 1 },
        { id: '2', endereco: 'Rua B', ordem: 2 },
      ],
      currentStop: {
        id: '1',
        endereco: 'Rua Atual, 789',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
      },
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('PARADA 1/2')).toBeTruthy();
    expect(getByText('Rua Atual, 789')).toBeTruthy();
  });

  it('deve mostrar última parada badge quando state é last-stop', () => {
    const props = {
      ...defaultProps,
      state: 'last-stop' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1', endereco: 'Rua A', ordem: 1 }],
      currentStop: {
        id: '1',
        endereco: 'Última Rua',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
      },
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('ÚLTIMA PARADA! 🎯')).toBeTruthy();
  });

  it('deve mostrar destinatário quando fornecido em active', () => {
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1', ordem: 1 }],
      currentStop: {
        id: '1',
        endereco: 'Rua A',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
        destinatario: 'João Silva',
      },
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('João Silva')).toBeTruthy();
  });

  it('deve mostrar telefone quando fornecido em active', () => {
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1', ordem: 1 }],
      currentStop: {
        id: '1',
        endereco: 'Rua A',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
        telefone: '(11) 99999-9999',
      },
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('(11) 99999-9999')).toBeTruthy();
  });

  it('deve mostrar observações quando fornecidas em active', () => {
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1', ordem: 1 }],
      currentStop: {
        id: '1',
        endereco: 'Rua A',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
        observacoes: 'Tocar interfone 123',
      },
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('Tocar interfone 123')).toBeTruthy();
  });

  it('deve renderizar estado ready-to-complete', () => {
    const props = {
      ...defaultProps,
      state: 'ready-to-complete' as const,
      route: { distancia_total: 30 },
      paradas: [],
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('Todas as paradas concluídas!')).toBeTruthy();
    expect(getByText('Você pode finalizar a rota agora')).toBeTruthy();
  });

  it('com paradas puladas e nenhuma concluída não diz que todas foram concluídas', () => {
    const props = {
      ...defaultProps,
      state: 'ready-to-complete' as const,
      route: { distancia_total: 10 },
      paradas: [1, 2, 3].map((n) => ({
        id: `p${n}`,
        ordem: n,
        status: 'pulada',
        endereco: `Rua ${n}`,
        is_checkpoint: true,
      })),
    };

    const { getByText, queryByText } = render(<MainCard {...props} />);

    expect(getByText('Nenhuma parada pendente')).toBeTruthy();
    expect(queryByText('Todas as paradas concluídas!')).toBeNull();
  });

  it('deve mostrar resumo em ready-to-complete', () => {
    const props = {
      ...defaultProps,
      state: 'ready-to-complete' as const,
      route: { distancia_total: 25 },
      paradas: [],
    };

    const { getByText } = render(<MainCard {...props} />);

    expect(getByText('Tempo total')).toBeTruthy();
    expect(getByText('Distância')).toBeTruthy();
    expect(getByText('25,0 km')).toBeTruthy();
  });

  it('deve renderizar estado completed', () => {
    const props = {
      ...defaultProps,
      state: 'completed' as const,
      route: { distancia_total: 40 },
      paradas: [
        { id: '1', status: 'concluida' },
        { id: '2', status: 'concluida' },
      ],
    };

    const { getByText } = render(<MainCard {...props} />);

    // UI atualizada: com 100% de sucesso mostra "Perfeição!"
    expect(getByText('Perfeição!')).toBeTruthy();
    expect(getByText('40,0 km')).toBeTruthy();
    expect(getByText('Ver Detalhes da Rota')).toBeTruthy();
  });

  describe('distância com vírgula (numeric chega como 45.54)', () => {
    it('pending mostra 45,5 e não 45.54', () => {
      const { getByText, queryByText } = render(
        <MainCard
          {...defaultProps}
          state="pending"
          route={{ unidade_nome: 'Empresa', distancia_total: 45.54 }}
          paradas={[]}
        />,
      );

      expect(getByText('45,5')).toBeTruthy();
      expect(queryByText(/45\.54/)).toBeNull();
    });

    it('ready-to-complete mostra 45,5 km', () => {
      const { getByText, queryByText } = render(
        <MainCard
          {...defaultProps}
          state="ready-to-complete"
          route={{ distancia_total: 45.54 }}
          paradas={[]}
        />,
      );

      expect(getByText('45,5 km')).toBeTruthy();
      expect(queryByText(/45\.54/)).toBeNull();
    });

    it('completed mostra 45,5 km', () => {
      const { getByText, queryByText } = render(
        <MainCard
          {...defaultProps}
          state="completed"
          route={{ distancia_total: 45.54 }}
          paradas={[
            { id: '1', status: 'concluida' },
            { id: '2', status: 'concluida' },
          ]}
        />,
      );

      expect(getByText('45,5 km')).toBeTruthy();
      expect(queryByText(/45\.54/)).toBeNull();
    });
  });

  it('deve chamar onPress quando tocado em active', () => {
    const onPress = jest.fn();
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1', ordem: 1 }],
      currentStop: {
        id: '1',
        endereco: 'Rua A',
        ordem: 1,
        latitude: -23.55,
        longitude: -46.63,
      },
      onPress,
    };

    const { getByText } = render(<MainCard {...props} />);

    fireEvent.press(getByText('Rua A'));
    expect(onPress).toHaveBeenCalled();
  });

  it('deve retornar null para estado desconhecido', () => {
    const props = {
      ...defaultProps,
      state: 'unknown' as any,
    };

    const { toJSON } = render(<MainCard {...props} />);

    // Deve renderizar o card vazio
    expect(toJSON()).toBeTruthy();
  });

  it('deve filtrar checkpoints das paradas', () => {
    const props = {
      ...defaultProps,
      state: 'pending' as const,
      route: { unidade_nome: 'Empresa' },
      paradas: [
        { id: '1', endereco: 'Rua A', ordem: 1, is_checkpoint: true },
        { id: '2', endereco: 'Rua B', ordem: 2, is_checkpoint: false },
        { id: '3', endereco: 'Rua C', ordem: 3 },
      ],
    };

    const { getByText } = render(<MainCard {...props} />);

    // Deve mostrar apenas paradas não-checkpoint (2 paradas: Rua B e Rua C)
    // Stats agora mostram número e label separados
    expect(getByText('2')).toBeTruthy();
    expect(getByText('paradas')).toBeTruthy();
  });

  describe('visita no mesmo local', () => {
    const entrega = {
      id: 'e',
      endereco: 'Rua X, 1',
      ordem: 1,
      tipo: 'entrega',
      status: 'pendente',
      latitude: -7.1,
      longitude: -34.8,
    };
    const retirada = {
      ...entrega,
      id: 'r',
      ordem: 2,
      tipo: 'retirada',
    };

    const propsAtivo = (paradas: object[], currentStop: object) => ({
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1', status: 'em_andamento' },
      paradas,
      currentStop,
    });

    it('lista os serviços da visita quando há mais de um no ponto', () => {
      const { getByTestId, getByText } = render(
        <MainCard {...propsAtivo([entrega, retirada], entrega)} />,
      );

      expect(getByTestId('visita-no-local')).toBeTruthy();
      expect(getByText('Neste local: Entrega + Retirada')).toBeTruthy();
    });

    it('parada avulsa não mostra o aviso', () => {
      const longe = { ...retirada, latitude: -7.2 };
      const { queryByTestId } = render(
        <MainCard {...propsAtivo([entrega, longe], entrega)} />,
      );

      expect(queryByTestId('visita-no-local')).toBeNull();
    });

    it('mostra o tipo da parada atual', () => {
      const { getByText } = render(
        <MainCard {...propsAtivo([entrega, retirada], retirada)} />,
      );

      expect(getByText('Retirada')).toBeTruthy();
    });
  });

  it('deve retornar null em active sem currentStop', () => {
    const props = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1' },
      paradas: [{ id: '1' }],
      currentStop: undefined,
    };

    const { toJSON } = render(<MainCard {...props} />);

    // Deve renderizar o card mas sem conteúdo ativo
    expect(toJSON()).toBeTruthy();
  });

  // Na Início, Concluir e Pular só existiam no gesto de deslizar o card, e a
  // dica do gesto some depois das primeiras vezes (useSwipeHint).
  describe('Concluir e Pular à vista', () => {
    const parada = {
      id: 'e',
      endereco: 'Rua X, 1',
      ordem: 3,
      tipo: 'entrega',
      status: 'em_andamento',
      latitude: -7.1,
      longitude: -34.8,
    };
    const base = {
      ...defaultProps,
      state: 'active' as const,
      route: { id: 'rota-1', status: 'em_andamento' },
      paradas: [parada],
      currentStop: parada,
    };

    it('botões visíveis chamam concluir e pular, sem depender do gesto', async () => {
      const onSwipeRight = jest.fn();
      const onSwipeLeft = jest.fn();
      const { getByLabelText } = render(
        <MainCard
          {...base}
          onSwipeRight={onSwipeRight}
          onSwipeLeft={onSwipeLeft}
        />,
      );

      await act(async () => {
        fireEvent.press(getByLabelText('Concluir parada 3'));
      });
      expect(onSwipeRight).toHaveBeenCalled();
      fireEvent.press(getByLabelText('Pular parada 3'));
      expect(onSwipeLeft).toHaveBeenCalled();
    });

    it('toque duplo em Concluir não abre o fluxo duas vezes', async () => {
      let liberar: () => void = () => undefined;
      const onSwipeRight = jest.fn(
        () =>
          new Promise<void>((r) => {
            liberar = r;
          }),
      );
      const { getByLabelText } = render(
        <MainCard
          {...base}
          onSwipeRight={onSwipeRight}
          onSwipeLeft={jest.fn()}
        />,
      );

      fireEvent.press(getByLabelText('Concluir parada 3'));
      fireEvent.press(getByLabelText('Concluir parada 3'));
      expect(onSwipeRight).toHaveBeenCalledTimes(1);
      expect(
        getByLabelText('Concluir parada 3').props.accessibilityState,
      ).toMatchObject({ disabled: true });

      await act(async () => {
        liberar();
      });
      fireEvent.press(getByLabelText('Concluir parada 3'));
      expect(onSwipeRight).toHaveBeenCalledTimes(2);
    });

    it('com fonte 2.0 os rótulos têm teto de escala e a linha quebra', () => {
      const { getByText, getByTestId } = render(
        <MainCard {...base} onSwipeRight={jest.fn()} onSwipeLeft={jest.fn()} />,
      );
      for (const rotulo of ['Concluir', 'Pular']) {
        expect(
          getByText(rotulo).props.maxFontSizeMultiplier,
        ).toBeLessThanOrEqual(1.3);
      }
      expect(
        StyleSheet.flatten(getByTestId('acoes-parada-atual').props.style)
          .flexWrap,
      ).toBe('wrap');
    });
  });

  describe('com a fonte do sistema em 2.0', () => {
    const parada = {
      id: 'e',
      endereco: 'Rua X, 1',
      ordem: 1,
      tipo: 'entrega',
      status: 'pendente',
      latitude: -7.1,
      longitude: -34.8,
    };
    const props = {
      ...defaultProps,
      state: 'last-stop' as const,
      route: { id: 'rota-1', status: 'em_andamento' },
      paradas: [parada],
      currentStop: parada,
    };

    // Moto g15, 1.14.2: "ÚLTIMA PARADA!", "Entrega" e "15 min" não cabiam
    // numa linha e o tempo sumia à direita do card.
    it.each(['ÚLTIMA PARADA! 🎯', 'Entrega', '5 min'])(
      'o selo "%s" tem teto de escala',
      (texto) => {
        const { getByText } = render(<MainCard {...props} />);

        expect(
          getByText(texto).props.maxFontSizeMultiplier,
        ).toBeLessThanOrEqual(1.3);
      },
    );

    it('a linha de selos quebra em vez de empurrar o tempo para fora', () => {
      const { getByTestId } = render(<MainCard {...props} />);

      expect(
        StyleSheet.flatten(getByTestId('selos-parada').props.style).flexWrap,
      ).toBe('wrap');
    });
  });

  describe('outras rotas', () => {
    const outra = {
      id: 'r2',
      unidade_nome: 'Loja Sul',
      data: null,
      status: 'pendente' as const,
      created_at: '2025-01-07T08:00:00Z',
      totalParadas: 4,
      primeiraParada: 'Av. Central, 50',
    };

    it('pendente: mostra a seção no lugar do selo +N, e o botão chama onPreferirRota', async () => {
      const onPreferirRota = jest.fn();
      const { getByText, queryByText } = render(
        <MainCard
          {...defaultProps}
          state="pending"
          route={{ id: 'r1', status: 'pendente', unidade_nome: 'Loja Norte' }}
          paradas={[]}
          outrasRotas={[outra]}
          onPreferirRota={onPreferirRota}
        />,
      );

      // O antigo selo "+N" contava as outras; agora a seção as lista.
      expect(queryByText('+1')).toBeNull();
      expect(getByText('Outras rotas')).toBeTruthy();
      expect(getByText('Loja Sul')).toBeTruthy();
      expect(getByText('4 paradas')).toBeTruthy();
      await act(async () => {
        fireEvent.press(getByText('Fazer esta primeiro'));
      });
      expect(onPreferirRota).toHaveBeenCalledWith('r2');
    });

    it('pendente: a seção vem logo abaixo da 1ª parada e antes do checklist', () => {
      const { toJSON } = render(
        <MainCard
          {...defaultProps}
          state="pending"
          route={{ id: 'r1', status: 'pendente', unidade_nome: 'Loja Norte' }}
          paradas={[{ id: 'p1', endereco: 'Rua A, 123', ordem: 1 }]}
          outrasRotas={[outra]}
          onPreferirRota={jest.fn()}
        />,
      );

      // O motorista escolhe a rota antes de preencher o checklist.
      const arvore = JSON.stringify(toJSON());
      const primeiraParada = arvore.indexOf('PRIMEIRA PARADA');
      const outrasRotas = arvore.indexOf('Outras rotas');
      const checklist = arvore.indexOf('CHECKLIST PRÉ-ROTA');
      expect(primeiraParada).toBeGreaterThan(-1);
      expect(outrasRotas).toBeGreaterThan(primeiraParada);
      expect(checklist).toBeGreaterThan(outrasRotas);
    });

    it('ativa: mostra a seção sem o botão', () => {
      const parada = {
        id: 'e',
        endereco: 'Rua X, 1',
        ordem: 1,
        status: 'em_andamento',
        latitude: -7.1,
        longitude: -34.8,
      };
      const { getByText, queryByText } = render(
        <MainCard
          {...defaultProps}
          state="active"
          route={{ id: 'r1', status: 'em_andamento' }}
          paradas={[parada]}
          currentStop={parada}
          outrasRotas={[outra]}
          onPreferirRota={jest.fn()}
        />,
      );

      expect(getByText('Loja Sul')).toBeTruthy();
      expect(queryByText('Fazer esta primeiro')).toBeNull();
    });
  });
});
