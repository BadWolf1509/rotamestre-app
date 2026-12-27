/**
 * Tests for useMotoristaSelection hook
 */

import { renderHook, act, waitFor } from '@testing-library/react-native';

// Mock supabase
const mockSelect = jest.fn();
const mockFrom = jest.fn(() => ({
  select: mockSelect,
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

// Mock useUnidadeAtiva
let mockUnidadeAtiva: string | null = 'unidade-123';
jest.mock('@/hooks/useUnidadeAtiva', () => ({
  useUnidadeAtiva: () => ({
    unidadeAtiva: mockUnidadeAtiva,
  }),
}));

// Mock logger
jest.mock('@/lib/logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
  },
}));

// Rotas em aberto em outra loja: por padrão, ninguém tem.
const mockBuscarRotasEmOutraLoja = jest.fn();
jest.mock('@/lib/gestor/rotasEmOutraLoja', () => ({
  buscarRotasEmOutraLoja: (...a: unknown[]) => mockBuscarRotasEmOutraLoja(...a),
}));

import {
  criarCadeia,
  type ResultadoFalso,
} from '@/__tests__/helpers/cadeiaSupabase';
import * as motoristasDaLoja from '@/lib/gestor/motoristasDaLoja';
import { logger } from '@/lib/logger';

import { useMotoristaSelection } from '../useMotoristaSelection';

// O `select` do from() devolve a cadeia: o hook começa por ele.
const setupSupabaseChain = (finalResult: ResultadoFalso<unknown>) => {
  const chain = criarCadeia(finalResult);
  mockSelect.mockImplementation(() => chain);
  return chain;
};

describe('useMotoristaSelection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUnidadeAtiva = 'unidade-123';
    mockBuscarRotasEmOutraLoja.mockResolvedValue(new Map());
  });

  describe('initialization', () => {
    it('should initialize with empty motoristas', async () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.motoristas).toEqual([]);
    });

    it('should initialize motoristaSelecionado as empty string', () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      expect(result.current.motoristaSelecionado).toBe('');
    });

    it('should provide setMotoristaSelecionado function', () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      expect(typeof result.current.setMotoristaSelecionado).toBe('function');
    });

    it('should provide reload function', () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      expect(typeof result.current.reload).toBe('function');
    });
  });

  describe('loading motoristas', () => {
    it('should load motoristas from unidade', async () => {
      const mockMotoristas = [
        {
          usuario_id: 'user-1',
          usuarios: {
            id: 'user-1',
            nome: 'Carlos',
            email: 'carlos@test.com',
            ativo: true,
          },
        },
        {
          usuario_id: 'user-2',
          usuarios: {
            id: 'user-2',
            nome: 'Ana',
            email: 'ana@test.com',
            ativo: true,
          },
        },
      ];

      setupSupabaseChain({ data: mockMotoristas, error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.motoristas).toHaveLength(2);
      // Should be sorted by name
      expect(result.current.motoristas[0].nome).toBe('Ana');
      expect(result.current.motoristas[1].nome).toBe('Carlos');
    });

    it('should filter out inactive motoristas', async () => {
      const mockMotoristas = [
        {
          usuario_id: 'user-1',
          usuarios: {
            id: 'user-1',
            nome: 'Carlos',
            email: 'carlos@test.com',
            ativo: true,
          },
        },
        {
          usuario_id: 'user-2',
          usuarios: {
            id: 'user-2',
            nome: 'Ana',
            email: 'ana@test.com',
            ativo: false,
          },
        },
      ];

      setupSupabaseChain({ data: mockMotoristas, error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.motoristas).toHaveLength(1);
      expect(result.current.motoristas[0].nome).toBe('Carlos');
    });

    it('should filter out null usuarios', async () => {
      const mockMotoristas = [
        {
          usuario_id: 'user-1',
          usuarios: {
            id: 'user-1',
            nome: 'Carlos',
            email: 'carlos@test.com',
            ativo: true,
          },
        },
        { usuario_id: 'user-2', usuarios: null },
      ];

      setupSupabaseChain({ data: mockMotoristas, error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.motoristas).toHaveLength(1);
    });

    it('marca nuncaEntrou só quando ultimo_login é null', async () => {
      const mockMotoristas = [
        {
          usuario_id: 'user-1',
          usuarios: {
            id: 'user-1',
            nome: 'Ana',
            email: 'ana@test.com',
            ativo: true,
            ultimo_login: null,
          },
        },
        {
          usuario_id: 'user-2',
          usuarios: {
            id: 'user-2',
            nome: 'Beto',
            email: 'beto@test.com',
            ativo: true,
            ultimo_login: '2026-10-01T10:00:00Z',
          },
        },
      ];
      setupSupabaseChain({ data: mockMotoristas, error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const [ana, beto] = result.current.motoristas;
      expect(ana.nuncaEntrou).toBe(true);
      expect(beto.nuncaEntrou).toBe(false);
      expect(mockSelect.mock.calls[0][0]).toContain('ultimo_login');
    });

    it('should not load when unidadeAtiva is null', async () => {
      mockUnidadeAtiva = null;

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockFrom).not.toHaveBeenCalled();
      expect(result.current.motoristas).toEqual([]);
    });

    it('should handle database error', async () => {
      const mockOnError = jest.fn();
      setupSupabaseChain({ data: null, error: new Error('Database error') });

      const { result } = renderHook(() => useMotoristaSelection(mockOnError));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockOnError).toHaveBeenCalledWith(
        'Não foi possível carregar os motoristas',
      );
    });

    it('should set isLoading to true while loading', async () => {
      let resolvePromise: (value: any) => void;
      const controlledPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });

      // Fica local: resolve por uma promessa controlada pelo teste.
      const chain: any = {
        select: jest.fn(() => chain),
        eq: jest.fn(() => chain),
        then: (resolve: any) => controlledPromise.then(resolve),
      };
      mockSelect.mockImplementation(() => chain);

      const { result } = renderHook(() => useMotoristaSelection());

      // isLoading should be true
      expect(result.current.isLoading).toBe(true);

      // Resolve the promise
      await act(async () => {
        resolvePromise!({ data: [], error: null });
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('setMotoristaSelecionado', () => {
    it('should update motoristaSelecionado', async () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.setMotoristaSelecionado('motorista-123');
      });

      expect(result.current.motoristaSelecionado).toBe('motorista-123');
    });
  });

  describe('reload', () => {
    it('should reload motoristas', async () => {
      setupSupabaseChain({ data: [], error: null });

      const { result } = renderHook(() => useMotoristaSelection());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Clear mock to check reload
      mockFrom.mockClear();

      // Setup new data
      const newMotoristas = [
        {
          usuario_id: 'user-1',
          usuarios: {
            id: 'user-1',
            nome: 'Novo',
            email: 'novo@test.com',
            ativo: true,
          },
        },
      ];
      setupSupabaseChain({ data: newMotoristas, error: null });

      await act(async () => {
        await result.current.reload();
      });

      expect(mockFrom).toHaveBeenCalledWith('usuario_unidades');
    });
  });

  // Depois de criar uma rota a tela continua montada: o cartão do motorista
  // seguia com "0 rotas pendentes" ao montar a próxima.
  describe('atualizarEmSilencio', () => {
    const vinculo = {
      usuario_id: 'user-1',
      usuarios: {
        id: 'user-1',
        nome: 'Ana',
        email: 'ana@test.com',
        ativo: true,
      },
    };
    let rotas: unknown[];
    let falha: boolean;

    beforeEach(() => {
      rotas = [];
      falha = false;
      mockFrom.mockImplementation(((tabela: string) => ({
        select: () =>
          criarCadeia(
            falha
              ? { data: null, error: { message: 'sem rede' } }
              : {
                  data:
                    tabela === 'usuario_unidades'
                      ? [vinculo]
                      : tabela === 'rotas'
                        ? rotas
                        : [],
                  error: null,
                },
          ),
      })) as never);
    });
    afterEach(() => {
      mockFrom.mockImplementation(() => ({ select: mockSelect }));
    });

    async function montar(onError?: (m: string) => void) {
      mockBuscarRotasEmOutraLoja.mockResolvedValue(new Map([['user-1', 1]]));
      const carregando: boolean[] = [];
      const view = renderHook(() => {
        const r = useMotoristaSelection(onError, '2026-12-27');
        carregando.push(r.isLoading);
        return r;
      });
      await waitFor(() =>
        expect(view.result.current.motoristas[0]).toMatchObject({
          rotasPendentes: 0,
          rotasEmOutraLoja: 1,
        }),
      );
      carregando.length = 0;
      return { ...view, carregando };
    }

    it('traz a rota nova sem mostrar carregamento nem perder a outra loja', async () => {
      const { result, carregando } = await montar();
      rotas = [{ id: 'r1', motorista_id: 'user-1', status: 'pendente' }];

      await act(async () => {
        await result.current.atualizarEmSilencio();
      });

      expect(result.current.motoristas[0]).toMatchObject({
        rotasPendentes: 1,
        rotasEmOutraLoja: 1,
      });
      expect(carregando).not.toContain(true);
    });

    it('falha mantém a lista atual, sem toast de erro', async () => {
      const onError = jest.fn();
      const { result } = await montar(onError);
      falha = true;

      await act(async () => {
        await result.current.atualizarEmSilencio();
      });

      expect(result.current.motoristas).toHaveLength(1);
      expect(onError).not.toHaveBeenCalled();
    });
  });

  describe('rotas em aberto em outra loja', () => {
    const vinculos = [
      {
        usuario_id: 'user-1',
        usuarios: {
          id: 'user-1',
          nome: 'Ana',
          email: 'ana@test.com',
          ativo: true,
        },
      },
      {
        usuario_id: 'user-2',
        usuarios: {
          id: 'user-2',
          nome: 'Beto',
          email: 'beto@test.com',
          ativo: true,
        },
      },
    ];

    function adiavel() {
      let resolver: (v: Map<string, number>) => void = () => {};
      const promessa = new Promise<Map<string, number>>((r) => {
        resolver = r;
      });
      return { promessa, resolver };
    }

    const contagem = (
      motoristas: Array<{ id: string; rotasEmOutraLoja?: number }>,
    ) => Object.fromEntries(motoristas.map((m) => [m.id, m.rotasEmOutraLoja]));

    it('marca 1 para o motorista devolvido pelo mapa e 0 para os demais', async () => {
      setupSupabaseChain({ data: vinculos, error: null });
      mockBuscarRotasEmOutraLoja.mockResolvedValue(new Map([['user-2', 1]]));

      const { result } = renderHook(() =>
        useMotoristaSelection(undefined, '2026-12-14'),
      );

      await waitFor(() => {
        expect(contagem(result.current.motoristas)).toEqual({
          'user-1': 0,
          'user-2': 1,
        });
      });
      expect(mockBuscarRotasEmOutraLoja).toHaveBeenCalledWith(
        'unidade-123',
        ['user-1', 'user-2'],
        '2026-12-14',
      );
    });

    it('trocar a data consulta de novo sem recarregar a lista de motoristas', async () => {
      setupSupabaseChain({ data: vinculos, error: null });
      const espiaLista = jest.spyOn(
        motoristasDaLoja,
        'buscarMotoristasAtivosDaLoja',
      );
      mockBuscarRotasEmOutraLoja.mockImplementation(
        (_u: string, _ids: string[], data: string) =>
          Promise.resolve(
            data === '2026-12-15' ? new Map([['user-1', 2]]) : new Map(),
          ),
      );

      const { result, rerender } = renderHook(
        ({ data }: { data: string }) => useMotoristaSelection(undefined, data),
        { initialProps: { data: '2026-12-14' } },
      );
      await waitFor(() => {
        expect(contagem(result.current.motoristas)).toEqual({
          'user-1': 0,
          'user-2': 0,
        });
      });

      rerender({ data: '2026-12-15' });

      await waitFor(() => {
        expect(contagem(result.current.motoristas)).toEqual({
          'user-1': 2,
          'user-2': 0,
        });
      });
      expect(mockBuscarRotasEmOutraLoja).toHaveBeenLastCalledWith(
        'unidade-123',
        ['user-1', 'user-2'],
        '2026-12-15',
      );
      expect(espiaLista).toHaveBeenCalledTimes(1);
      espiaLista.mockRestore();
    });

    it('descarta a resposta da data antiga que chega depois da nova', async () => {
      setupSupabaseChain({ data: vinculos, error: null });
      const antiga = adiavel();
      mockBuscarRotasEmOutraLoja.mockImplementation(
        (_u: string, _ids: string[], data: string) =>
          data === '2026-12-14'
            ? antiga.promessa
            : Promise.resolve(new Map([['user-2', 1]])),
      );

      const { result, rerender } = renderHook(
        ({ data }: { data: string }) => useMotoristaSelection(undefined, data),
        { initialProps: { data: '2026-12-14' } },
      );
      await waitFor(() => {
        expect(mockBuscarRotasEmOutraLoja).toHaveBeenCalledWith(
          'unidade-123',
          ['user-1', 'user-2'],
          '2026-12-14',
        );
      });

      rerender({ data: '2026-12-15' });
      await waitFor(() => {
        expect(contagem(result.current.motoristas)).toEqual({
          'user-1': 0,
          'user-2': 1,
        });
      });

      // A resposta da data anterior chega por último e não pode vencer.
      await act(async () => {
        antiga.resolver(new Map([['user-1', 5]]));
        await antiga.promessa;
      });

      expect(contagem(result.current.motoristas)).toEqual({
        'user-1': 0,
        'user-2': 1,
      });
    });

    it('falha na consulta só avisa no log: contagem fica 0 e onError não é chamado', async () => {
      setupSupabaseChain({ data: vinculos, error: null });
      const erro = new Error('rpc caiu');
      mockBuscarRotasEmOutraLoja.mockRejectedValue(erro);
      const onError = jest.fn();

      const { result } = renderHook(() =>
        useMotoristaSelection(onError, '2026-12-14'),
      );

      await waitFor(() => {
        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining('outra loja'),
          erro,
        );
      });
      expect(contagem(result.current.motoristas)).toEqual({
        'user-1': 0,
        'user-2': 0,
      });
      expect(onError).not.toHaveBeenCalled();
    });
  });
});
