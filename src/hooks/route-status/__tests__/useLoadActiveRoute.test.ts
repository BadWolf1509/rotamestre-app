import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { buildRouteData } from '@/context/route-status/calculations';
import type { ParadaData, RotaQueryRow } from '@/context/route-status/types';
import { logger } from '@/lib/logger';
import {
  gravarRotaGuardada,
  lerRotaGuardada,
} from '@/lib/motorista/rotaGuardada';
import {
  gravarRotaPreferida,
  lerRotaPreferida,
} from '@/lib/motorista/rotaPreferida';
import { supabase } from '@/lib/supabase';

import { useLoadActiveRoute } from '../useLoadActiveRoute';

jest.mock('@/lib/supabase');
jest.mock('@/lib/logger');

// ---------------------------------------------------------------------------
// Supabase falso: cada `from(tabela)` consome a próxima resposta da fila
// daquela tabela. A resposta pode ser um valor, uma Promise (para controlar a
// ordem de chegada) ou um Error (rejeição, como uma queda de rede).
// ---------------------------------------------------------------------------

type Resposta = { data: unknown; error: unknown };
type Item = Resposta | Promise<Resposta> | Error;

let filas: Record<string, Item[]> = {};
/** Métodos chamados em cada consulta, para conferir os filtros. */
let chamadas: { tabela: string; metodo: string; args: unknown[] }[] = [];

function enfileirar(tabela: string, ...itens: Item[]) {
  filas[tabela] = [...(filas[tabela] ?? []), ...itens];
}

function resolver(item: Item | undefined): Promise<Resposta> {
  if (item === undefined) {
    return Promise.reject(new Error('fila vazia no teste'));
  }
  if (item instanceof Error) return Promise.reject(item);
  return Promise.resolve(item);
}

function cadeia(tabela: string) {
  const item = filas[tabela]?.shift();
  const promessa = resolver(item);
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit', 'gte']) {
    c[m] = (...args: unknown[]) => {
      chamadas.push({ tabela, metodo: m, args });
      return c;
    };
  }
  c.maybeSingle = () => promessa;
  c.then = (ok: (v: Resposta) => unknown, falha?: (e: unknown) => unknown) =>
    promessa.then(ok, falha);
  return c;
}

/** Consulta que nunca responde (o banco não deveria nem ser chamado). */
function cadeiaPendurada() {
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit', 'gte']) {
    c[m] = () => c;
  }
  const nunca = new Promise<Resposta>(() => {});
  c.maybeSingle = () => nunca;
  c.then = (ok: (v: Resposta) => unknown) => nunca.then(ok);
  return c;
}

function deferido() {
  let resolve!: (v: Resposta) => void;
  const promise = new Promise<Resposta>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const rota = (id: string, status = 'em_andamento') => ({
  id,
  unidade_id: 'u1',
  status,
  distancia_total: null,
  tempo_total: null,
  polyline: null,
  iniciada_em: null,
  concluida_em: null,
  created_at: '2026-10-22T10:00:00Z',
  data: '2026-10-22',
  unidades: { nome: 'Loja' },
});

const parada = (id: string, updated_at = 't1', status = 'pendente') => ({
  id,
  endereco: `Rua ${id}`,
  ordem: 1,
  status,
  tipo: 'entrega',
  latitude: 0,
  longitude: 0,
  updated_at,
});

beforeEach(() => {
  filas = {};
  chamadas = [];
  (supabase.from as jest.Mock) = jest.fn((tabela: string) => cadeia(tabela));
});

function montar() {
  return renderHook(() =>
    useLoadActiveRoute({ userLoading: false, motoristaId: 'm1' }),
  );
}

async function montarCarregado(
  rotaInicial = rota('r1'),
  paradasIniciais = [parada('p1'), parada('p2')],
) {
  enfileirar('rotas', { data: [rotaInicial], error: null });
  enfileirar('paradas', { data: paradasIniciais, error: null });
  const hook = montar();
  await act(async () => {
    await hook.result.current.loadActiveRoute();
  });
  return hook;
}

describe('useLoadActiveRoute', () => {
  it('carga inicial: liga loading, aplica rota e paradas e marca atualizadoEm', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    const { result } = montar();

    expect(result.current.loading).toBe(true);
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.route?.id).toBe('r1');
    expect(result.current.paradas.map((p) => p.id)).toEqual(['p1']);
    expect(result.current.error).toBeNull();
    expect(result.current.atualizadoEm).toEqual(expect.any(Number));
  });

  it('erro na consulta de rotas NÃO apaga a rota: preserva e expõe o erro', async () => {
    const { result } = await montarCarregado();
    const atualizadoAntes = result.current.atualizadoEm;

    enfileirar('rotas', { data: null, error: { message: 'offline' } });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.route?.id).toBe('r1');
    expect(result.current.paradas).toHaveLength(2);
    expect(result.current.error).not.toBeNull();
    expect(result.current.atualizadoEm).toBe(atualizadoAntes);
  });

  it('queda de rede (rejeição) NÃO apaga a rota', async () => {
    const { result } = await montarCarregado();

    enfileirar('rotas', new Error('Network request failed'));
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.route?.id).toBe('r1');
    expect(result.current.paradas).toHaveLength(2);
    expect(result.current.error).not.toBeNull();
  });

  it('falha de rede esperada vira warn, não error (nem toast vermelho no dev)', async () => {
    const { result } = await montarCarregado();
    jest.clearAllMocks();

    enfileirar('rotas', new Error('Network request failed'));
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(logger.warn).toHaveBeenCalledWith(
      '[RouteStatus] Erro ao carregar rota',
      expect.any(Error),
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('erro de verdade (schema) continua sendo logger.error', async () => {
    const { result } = await montarCarregado();
    jest.clearAllMocks();

    enfileirar('rotas', {
      data: null,
      error: { message: 'column rotas.foo does not exist', code: '42703' },
    });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(logger.error).toHaveBeenCalledWith(
      '[RouteStatus] Erro ao carregar rota',
      expect.anything(),
    );
  });

  it('erro na consulta de paradas não vira lista vazia (rota "pronta para finalizar")', async () => {
    const { result } = await montarCarregado();

    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: null, error: { message: 'timeout' } });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.paradas).toHaveLength(2);
    expect(result.current.error).not.toBeNull();
  });

  it('erro nas paradas na carga inicial não publica a rota sem paradas', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: null, error: { message: 'timeout' } });
    const { result } = montar();
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.route).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).not.toBeNull();
  });

  it('zero linhas (resposta, não erro) limpa a rota', async () => {
    const { result } = await montarCarregado();

    enfileirar('rotas', { data: [], error: null });
    enfileirar('rotas', { data: null, error: null });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.route).toBeNull();
    expect(result.current.paradas).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('aplica rota e paradas JUNTAS: sem janela de rota nova com paradas velhas', async () => {
    const { result } = await montarCarregado();

    const paradasNovas = deferido();
    enfileirar('rotas', { data: [rota('r2')], error: null });
    enfileirar('paradas', paradasNovas.promise);

    let recarga!: Promise<void>;
    act(() => {
      recarga = result.current.loadActiveRoute();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.route?.id).toBe('r1');

    await act(async () => {
      paradasNovas.resolve({ data: [parada('p9')], error: null });
      await recarga;
    });
    expect(result.current.route?.id).toBe('r2');
    expect(result.current.paradas.map((p) => p.id)).toEqual(['p9']);
  });

  it('resposta fora de ordem não sobrescreve a mais nova', async () => {
    const { result } = await montarCarregado();

    const lenta = deferido();
    enfileirar('rotas', lenta.promise); // chamada A (antiga)
    enfileirar('rotas', { data: [rota('r3')], error: null }); // chamada B (nova)
    enfileirar('paradas', { data: [parada('pB')], error: null });

    let a!: Promise<void>;
    let b!: Promise<void>;
    await act(async () => {
      a = result.current.loadActiveRoute();
      b = result.current.loadActiveRoute();
      await b;
    });
    expect(result.current.route?.id).toBe('r3');

    enfileirar('paradas', { data: [parada('pA')], error: null });
    await act(async () => {
      lenta.resolve({ data: [rota('rVelha')], error: null });
      await a;
    });

    expect(result.current.route?.id).toBe('r3');
    expect(result.current.paradas.map((p) => p.id)).toEqual(['pB']);
  });

  it('recarga é silenciosa: loading não volta a ligar depois da carga inicial', async () => {
    const { result } = await montarCarregado();

    const lenta = deferido();
    enfileirar('rotas', lenta.promise);
    let recarga!: Promise<void>;
    act(() => {
      recarga = result.current.loadActiveRoute();
    });
    expect(result.current.loading).toBe(false);

    await act(async () => {
      lenta.resolve({ data: [rota('r1')], error: null });
      enfileirar('paradas', {
        data: [parada('p1'), parada('p2')],
        error: null,
      });
      await recarga;
    });
    expect(result.current.loading).toBe(false);
  });

  it('preserva a identidade das paradas que não mudaram (id + updated_at)', async () => {
    const { result } = await montarCarregado();
    const antes = result.current.paradas;

    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', {
      data: [parada('p1'), parada('p2', 't2', 'concluida')],
      error: null,
    });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.paradas[0]).toBe(antes[0]);
    expect(result.current.paradas[1]).not.toBe(antes[1]);
    expect(result.current.paradas[1].status).toBe('concluida');
  });

  it('recarga idêntica mantém o MESMO array (não dispara efeitos)', async () => {
    const { result } = await montarCarregado();
    const antes = result.current.paradas;

    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1'), parada('p2')], error: null });
    await act(async () => {
      await result.current.loadActiveRoute();
    });

    expect(result.current.paradas).toBe(antes);
  });

  it('sucesso depois de erro limpa o erro', async () => {
    const { result } = await montarCarregado();
    enfileirar('rotas', new Error('offline'));
    await act(async () => {
      await result.current.loadActiveRoute();
    });
    expect(result.current.error).not.toBeNull();

    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1'), parada('p2')], error: null });
    await act(async () => {
      await result.current.loadActiveRoute();
    });
    await waitFor(() => expect(result.current.error).toBeNull());
  });
});

// ---------------------------------------------------------------------------
// Rota guardada no aparelho (reabrir do zero sem rede, 1.14.5)
// ---------------------------------------------------------------------------

describe('useLoadActiveRoute: rota guardada para reabrir sem rede', () => {
  const memoria = new Map<string, string>();

  beforeEach(() => {
    memoria.clear();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(
      async (k: string) => memoria.get(k) ?? null,
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (k: string, v: string) => {
        memoria.set(k, v);
      },
    );
  });

  afterAll(() => {
    (AsyncStorage.getItem as jest.Mock).mockImplementation(() =>
      Promise.resolve(null),
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(() =>
      Promise.resolve(null),
    );
  });

  function montarPara(motoristaId: string) {
    return renderHook(() =>
      useLoadActiveRoute({ userLoading: false, motoristaId }),
    );
  }

  async function carregar(hook: ReturnType<typeof montarPara>) {
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });
  }

  /** Grava como se uma sessão anterior (outro processo) tivesse carregado. */
  async function guardarDeSessaoAnterior(
    motoristaId: string,
    guardadoEm: number,
    rotaGuardada = rota('r1'),
    paradasGuardadas = [parada('p1'), parada('p2')],
  ) {
    await gravarRotaGuardada(motoristaId, {
      route: buildRouteData(rotaGuardada as RotaQueryRow),
      paradas: paradasGuardadas as ParadaData[],
      pendingRoutesCount: 1,
      guardadoEm,
    });
  }

  it('reaberto do zero com a busca falhando: mostra a rota guardada com a hora dela', async () => {
    await guardarDeSessaoAnterior('m1', 1_761_276_480_000);
    enfileirar('rotas', new Error('Network request failed'));

    const hook = montarPara('m1');
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.paradas.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(hook.result.current.pendingRoutesCount).toBe(1);
    expect(hook.result.current.error).not.toBeNull();
    expect(hook.result.current.atualizadoEm).toBe(1_761_276_480_000);
    expect(hook.result.current.loading).toBe(false);
  });

  it('erro de consulta (não rejeição) também usa o guardado', async () => {
    await guardarDeSessaoAnterior('m1', 123);
    enfileirar('rotas', { data: null, error: { message: 'Failed to fetch' } });

    const hook = montarPara('m1');
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.atualizadoEm).toBe(123);
  });

  it('sem retrato guardado: segue sem rota e sem hora (mensagem atual)', async () => {
    enfileirar('rotas', new Error('Network request failed'));

    const hook = montarPara('m1');
    await carregar(hook);

    expect(hook.result.current.route).toBeNull();
    expect(hook.result.current.error).not.toBeNull();
    expect(hook.result.current.atualizadoEm).toBeNull();
  });

  it('retrato de outra conta é ignorado', async () => {
    await guardarDeSessaoAnterior('outra-conta', 123);
    enfileirar('rotas', new Error('Network request failed'));

    const hook = montarPara('m1');
    await carregar(hook);

    expect(hook.result.current.route).toBeNull();
    expect(hook.result.current.paradas).toEqual([]);
    expect(hook.result.current.atualizadoEm).toBeNull();
  });

  it('busca fresca bem-sucedida grava o retrato da conta', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });

    const hook = montarPara('m1');
    await carregar(hook);

    const lido = await lerRotaGuardada('m1');
    expect(lido?.route?.id).toBe('r1');
    expect(lido?.paradas.map((p) => p.id)).toEqual(['p1']);
    expect(lido?.guardadoEm).toBe(hook.result.current.atualizadoEm);
  });

  it('com rede, o fresco vence o guardado e o substitui', async () => {
    await guardarDeSessaoAnterior('m1', 123, rota('r-velha'), [
      parada('p-velha'),
    ]);
    enfileirar('rotas', { data: [rota('r-nova')], error: null });
    enfileirar('paradas', { data: [parada('p-nova')], error: null });

    const hook = montarPara('m1');
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r-nova');
    expect(hook.result.current.paradas.map((p) => p.id)).toEqual(['p-nova']);
    const lido = await lerRotaGuardada('m1');
    expect(lido?.route?.id).toBe('r-nova');
    expect(lido?.paradas.map((p) => p.id)).toEqual(['p-nova']);
  });

  it('rota finalizada no servidor ("sem rota" fresco) substitui o guardado', async () => {
    await guardarDeSessaoAnterior('m1', 123);
    enfileirar('rotas', { data: [], error: null });
    enfileirar('rotas', { data: null, error: null });
    const online = montarPara('m1');
    await carregar(online);
    expect(online.result.current.route).toBeNull();
    online.unmount();

    // Reabre do zero sem rede: não ressuscita a rota finalizada.
    enfileirar('rotas', new Error('Network request failed'));
    const offline = montarPara('m1');
    await carregar(offline);

    expect(offline.result.current.route).toBeNull();
    expect(offline.result.current.paradas).toEqual([]);
  });

  it('falha depois de uma carga fresca nesta sessão mantém o que está na memória', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    const hook = montarPara('m1');
    await carregar(hook);
    const atualizadoEm = hook.result.current.atualizadoEm;

    // O disco muda por fora; a memória desta sessão é mais confiável.
    await guardarDeSessaoAnterior('m1', 1, rota('r-disco'));
    enfileirar('rotas', new Error('Network request failed'));
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.atualizadoEm).toBe(atualizadoEm);
  });

  it('troca de conta sem passar por "sem usuário": a rota de A não fica para B', async () => {
    enfileirar('rotas', { data: [rota('r-de-A')], error: null });
    enfileirar('paradas', { data: [parada('p-de-A')], error: null });
    const hook = renderHook(
      ({ id }: { id: string }) =>
        useLoadActiveRoute({ userLoading: false, motoristaId: id }),
      { initialProps: { id: 'conta-a' } },
    );
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });
    expect(hook.result.current.route?.id).toBe('r-de-A');

    hook.rerender({ id: 'conta-b' });
    enfileirar('rotas', new Error('Network request failed'));
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });

    expect(hook.result.current.route).toBeNull();
    expect(hook.result.current.paradas).toEqual([]);
    expect(hook.result.current.atualizadoEm).toBeNull();
  });

  it('sair da conta zera também a hora dos dados', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    const hook = renderHook(
      ({ id }: { id: string | undefined }) =>
        useLoadActiveRoute({ userLoading: false, motoristaId: id }),
      { initialProps: { id: 'm1' as string | undefined } },
    );
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });
    expect(hook.result.current.atualizadoEm).not.toBeNull();

    hook.rerender({ id: undefined });
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });

    expect(hook.result.current.route).toBeNull();
    expect(hook.result.current.atualizadoEm).toBeNull();
  });

  it('o guardado lido tarde não sobrescreve uma busca mais nova', async () => {
    await guardarDeSessaoAnterior('m1', 123, rota('r-velha'));
    const hook = montarPara('m1');

    // A leitura do disco da chamada A (antes da busca) fica pendurada até B
    // aplicar; A não chega a consultar o banco.
    let soltarLeitura!: () => void;
    (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(
      (k: string) =>
        new Promise((r) => {
          soltarLeitura = () => r(memoria.get(k) ?? null);
        }),
    );
    enfileirar('rotas', { data: [rota('r-nova')], error: null }); // B
    enfileirar('paradas', { data: [parada('p-nova')], error: null });

    let a!: Promise<void>;
    await act(async () => {
      a = hook.result.current.loadActiveRoute();
      // Deixa A chegar à leitura do disco antes de B começar. Espera pela
      // leitura em si, não por um número fixo de microtarefas: com contagem
      // fixa, um await a mais no caminho (o NetInfo) fazia A nem chegar ao
      // disco e o teste passava sem testar nada.
      for (let i = 0; i < 50 && !soltarLeitura; i++) await Promise.resolve();
      expect(soltarLeitura).toBeDefined();
      await hook.result.current.loadActiveRoute();
    });
    expect(hook.result.current.route?.id).toBe('r-nova');

    await act(async () => {
      soltarLeitura();
      await a;
    });
    expect(hook.result.current.route?.id).toBe('r-nova');
    expect(hook.result.current.error).toBeNull();
  });
  // Reaberto do zero em modo avião (1.14.5, Tarefa 3): a busca ficava
  // pendurada até o timeout de 15 s do cliente (e o getSession do supabase-js,
  // preso no refresh, antes dela). Com o NetInfo afirmando "sem rede", o
  // retrato aparece na hora, pelo mesmo atalho do portão de autenticação.
  describe('NetInfo sem rede', () => {
    const fetchNetInfo = NetInfo.fetch as jest.Mock;

    afterEach(() => {
      fetchNetInfo.mockReset();
      fetchNetInfo.mockResolvedValue({ isConnected: true, type: 'wifi' });
      jest.useRealTimers();
    });

    it('desconectado: rota guardada na hora, sem consultar o banco', async () => {
      await guardarDeSessaoAnterior('m1', 123);
      fetchNetInfo.mockResolvedValue({ isConnected: false, type: 'none' });
      jest.useFakeTimers();
      const consultas = jest.fn(() => cadeiaPendurada());
      (supabase.from as jest.Mock) = consultas;

      const hook = montarPara('m1');
      // Nenhum avanço de relógio.
      await act(async () => {
        await hook.result.current.loadActiveRoute();
      });

      expect(consultas).not.toHaveBeenCalled();
      expect(hook.result.current.route?.id).toBe('r1');
      expect(hook.result.current.atualizadoEm).toBe(123);
      expect(hook.result.current.error).not.toBeNull();
      expect(hook.result.current.loading).toBe(false);
    });

    it('desconectado com a rota desta sessão na memória: mantém a memória', async () => {
      await guardarDeSessaoAnterior('m1', 123, rota('r-velha'));
      enfileirar('rotas', { data: [rota('r-nova')], error: null });
      enfileirar('paradas', { data: [parada('p1')], error: null });
      const hook = montarPara('m1');
      await carregar(hook);
      const atualizadoAntes = hook.result.current.atualizadoEm;

      fetchNetInfo.mockResolvedValue({ isConnected: false, type: 'none' });
      await carregar(hook);

      expect(hook.result.current.route?.id).toBe('r-nova');
      expect(hook.result.current.atualizadoEm).toBe(atualizadoAntes);
      expect(hook.result.current.error).not.toBeNull();
    });

    // Rede fraca ou Wi-Fi sem internet: o NetInfo diz "conectado" e não prova
    // nada, e a busca leva o retry inteiro do postgrest-js para desistir. Medido
    // na 1.14.11 (03/11, moto g15): 26,5 s de esqueleto com a rota no aparelho.
    // O guardado entra na hora e a busca segue por trás.
    it('conectado + busca pendurada: guardado na hora, e a busca segue', async () => {
      await guardarDeSessaoAnterior('m1', 123);
      const pendurada = deferido();
      enfileirar('rotas', pendurada.promise);

      const hook = montarPara('m1');
      let carga!: Promise<void>;
      await act(async () => {
        carga = hook.result.current.loadActiveRoute();
        for (let i = 0; i < 20; i++) await Promise.resolve();
      });

      expect(supabase.from).toHaveBeenCalledWith('rotas');
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.route?.id).toBe('r1');
      expect(hook.result.current.paradas.map((p) => p.id)).toEqual([
        'p1',
        'p2',
      ]);
      expect(hook.result.current.atualizadoEm).toBe(123);

      await act(async () => {
        pendurada.resolve({ data: null, error: { message: 'timeout' } });
        await carga;
      });
      expect(hook.result.current.route?.id).toBe('r1');
      expect(hook.result.current.atualizadoEm).toBe(123);
      expect(hook.result.current.error).not.toBeNull();
    });

    it('conectado + busca lenta que responde: o fresco substitui o guardado', async () => {
      await guardarDeSessaoAnterior('m1', 123, rota('r-velha'), [
        parada('p-velha'),
      ]);
      const pendurada = deferido();
      enfileirar('rotas', pendurada.promise);
      enfileirar('paradas', { data: [parada('p-nova')], error: null });

      const hook = montarPara('m1');
      let carga!: Promise<void>;
      await act(async () => {
        carga = hook.result.current.loadActiveRoute();
        for (let i = 0; i < 20; i++) await Promise.resolve();
      });
      expect(hook.result.current.route?.id).toBe('r-velha');

      await act(async () => {
        pendurada.resolve({ data: [rota('r-nova')], error: null });
        await carga;
      });
      expect(hook.result.current.route?.id).toBe('r-nova');
      expect(hook.result.current.paradas.map((p) => p.id)).toEqual(['p-nova']);
      expect(hook.result.current.error).toBeNull();
      expect(hook.result.current.atualizadoEm).not.toBe(123);
    });

    // O retrato do disco não confirma nada: com ele, `cargaConfirmada` (do
    // provider) desligava o rastreamento de uma rota que o retrato mostrava
    // `pendente` mas o banco já tinha em andamento.
    it('retrato na tela não é dado confirmado pelo banco; a resposta é', async () => {
      await guardarDeSessaoAnterior('m1', 123, rota('r1', 'pendente'));
      const pendurada = deferido();
      enfileirar('rotas', pendurada.promise);
      enfileirar('paradas', { data: [parada('p1')], error: null });

      const hook = montarPara('m1');
      let carga!: Promise<void>;
      await act(async () => {
        carga = hook.result.current.loadActiveRoute();
        for (let i = 0; i < 20; i++) await Promise.resolve();
      });
      expect(hook.result.current.route?.id).toBe('r1');
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.confirmadoPeloBanco).toBe(false);

      await act(async () => {
        pendurada.resolve({ data: [rota('r1')], error: null });
        await carga;
      });
      expect(hook.result.current.confirmadoPeloBanco).toBe(true);
    });

    it('retrato com a busca falhando segue sem confirmação', async () => {
      await guardarDeSessaoAnterior('m1', 123);
      enfileirar('rotas', new Error('Network request failed'));

      const hook = montarPara('m1');
      await carregar(hook);

      expect(hook.result.current.route?.id).toBe('r1');
      expect(hook.result.current.confirmadoPeloBanco).toBe(false);
    });

    it('conectado + busca lenta que diz "sem rota": limpa o guardado da tela', async () => {
      await guardarDeSessaoAnterior('m1', 123);
      const pendurada = deferido();
      enfileirar('rotas', pendurada.promise);
      enfileirar('rotas', { data: null, error: null });

      const hook = montarPara('m1');
      let carga!: Promise<void>;
      await act(async () => {
        carga = hook.result.current.loadActiveRoute();
        for (let i = 0; i < 20; i++) await Promise.resolve();
      });
      expect(hook.result.current.route?.id).toBe('r1');

      await act(async () => {
        pendurada.resolve({ data: [], error: null });
        await carga;
      });
      expect(hook.result.current.route).toBeNull();
      expect(hook.result.current.paradas).toEqual([]);
    });
  });
});

describe('useLoadActiveRoute: outras rotas e rota preferida', () => {
  const memoria = new Map<string, string>();

  beforeEach(() => {
    memoria.clear();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(
      async (k: string) => memoria.get(k) ?? null,
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (k: string, v: string) => {
        memoria.set(k, v);
      },
    );
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(
      async (k: string) => {
        memoria.delete(k);
      },
    );
  });

  afterAll(() => {
    (AsyncStorage.getItem as jest.Mock).mockImplementation(() =>
      Promise.resolve(null),
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(() =>
      Promise.resolve(null),
    );
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(() =>
      Promise.resolve(null),
    );
  });

  const rotaDe = (
    id: string,
    status: string,
    nome: string,
    data: string | null = '2026-10-22',
  ) => ({ ...rota(id, status), data, unidades: { nome } });

  const paradaDe = (rotaId: string, endereco: string, ordem: number) => ({
    rota_id: rotaId,
    endereco,
    ordem,
  });

  async function carregar(hook: ReturnType<typeof montar>) {
    await act(async () => {
      await hook.result.current.loadActiveRoute();
    });
  }

  const chamadasA = (tabela: string) =>
    (supabase.from as jest.Mock).mock.calls.filter(([t]) => t === tabela)
      .length;

  it('monta outrasRotas com UMA consulta a paradas para todas as outras', async () => {
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'em_andamento', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
        rotaDe('r3', 'pendente', 'Loja C', null),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    enfileirar('paradas', {
      data: [paradaDe('r2', 'Rua B2', 2), paradaDe('r2', 'Rua B1', 1)],
      error: null,
    });

    const hook = montar();
    await carregar(hook);

    expect(chamadasA('paradas')).toBe(2);
    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.pendingRoutesCount).toBe(2);
    expect(hook.result.current.outrasRotas).toEqual([
      {
        id: 'r2',
        unidade_nome: 'Loja B',
        data: '2026-10-22',
        status: 'pendente',
        created_at: '2026-10-22T10:00:00Z',
        totalParadas: 2,
        primeiraParada: 'Rua B1',
      },
      {
        id: 'r3',
        unidade_nome: 'Loja C',
        data: null,
        status: 'pendente',
        created_at: '2026-10-22T10:00:00Z',
        totalParadas: 0,
        primeiraParada: null,
      },
    ]);
  });

  it('a consulta das outras pede só paradas reais e pendentes, por ordem', async () => {
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'em_andamento', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    enfileirar('paradas', { data: [], error: null });

    const hook = montar();
    await carregar(hook);

    const daOutra = chamadas.filter(
      (c) =>
        c.tabela === 'paradas' && c.metodo === 'in' && c.args[0] === 'rota_id',
    );
    expect(daOutra).toHaveLength(1);
    expect(daOutra[0].args[1]).toEqual(['r2']);
    expect(chamadas).toEqual(
      expect.arrayContaining([
        { tabela: 'paradas', metodo: 'eq', args: ['status', 'pendente'] },
        {
          tabela: 'paradas',
          metodo: 'or',
          args: ['is_checkpoint.is.null,is_checkpoint.eq.true'],
        },
      ]),
    );
  });

  it('sem outras rotas: nenhuma consulta extra e outrasRotas vazia', async () => {
    enfileirar('rotas', { data: [rota('r1')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });

    const hook = montar();
    await carregar(hook);

    expect(chamadasA('paradas')).toBe(1);
    expect(hook.result.current.outrasRotas).toEqual([]);
  });

  it('falha na consulta das outras não aplica nada: rota, paradas e outrasRotas anteriores ficam', async () => {
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'em_andamento', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', {
      data: [parada('p1'), parada('p2')],
      error: null,
    });
    enfileirar('paradas', { data: [paradaDe('r2', 'Rua B1', 1)], error: null });
    const hook = montar();
    await carregar(hook);
    const outrasAntes = hook.result.current.outrasRotas;
    expect(outrasAntes.map((o) => o.id)).toEqual(['r2']);

    // Recarga com rota e paradas novas, mas a consulta das outras falha.
    enfileirar('rotas', {
      data: [
        rotaDe('r9', 'em_andamento', 'Loja A'),
        rotaDe('r3', 'pendente', 'Loja C'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p9')], error: null });
    enfileirar('paradas', { data: null, error: { message: 'timeout' } });
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.paradas.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(hook.result.current.outrasRotas).toBe(outrasAntes);
    expect(hook.result.current.error).not.toBeNull();
  });

  it('preferirRota: carga em voo com a preferida antiga não aplica nem apaga a nova', async () => {
    // Gravação da preferida segurada, para a resposta velha chegar no meio.
    let soltarGravacao!: () => void;
    const gravacaoSegura = new Promise<void>((r) => {
      soltarGravacao = r;
    });
    let segurar = false;
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (k: string, v: string) => {
        if (segurar && k === '@rotamestre:rota_preferida') {
          await gravacaoSegura;
        }
        memoria.set(k, v);
      },
    );

    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'pendente', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    enfileirar('paradas', { data: [], error: null });
    const hook = montar();
    await carregar(hook);
    await gravarRotaPreferida('m1', 'r1');

    // Carga em voo: leu a preferida r1 e espera o banco.
    const lenta = deferido();
    enfileirar('rotas', lenta.promise);
    let velha!: Promise<void>;
    await act(async () => {
      velha = hook.result.current.loadActiveRoute();
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });

    // O motorista escolhe r2; a gravação fica presa.
    segurar = true;
    let escolha!: Promise<void>;
    await act(async () => {
      escolha = hook.result.current.preferirRota('r2');
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });

    // Chega a resposta velha: r1 saiu das pendentes, r3 (mais antiga) entra.
    enfileirar('paradas', { data: [parada('p3')], error: null });
    enfileirar('paradas', { data: [], error: null });
    await act(async () => {
      lenta.resolve({
        data: [
          rotaDe('r3', 'pendente', 'Loja C', '2026-10-21'),
          rotaDe('r2', 'pendente', 'Loja B'),
        ],
        error: null,
      });
      await velha;
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });
    expect(hook.result.current.route?.id).toBe('r1');

    // A gravação termina e a recarga da escolha aplica.
    enfileirar('rotas', {
      data: [
        rotaDe('r3', 'pendente', 'Loja C', '2026-10-21'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p2')], error: null });
    enfileirar('paradas', { data: [], error: null });
    await act(async () => {
      soltarGravacao();
      await escolha;
    });

    expect(hook.result.current.route?.id).toBe('r2');
    await waitFor(async () => {
      expect(await lerRotaPreferida('m1')).toBe('r2');
    });
  });

  it('preferida pendente (data <= hoje) é a selecionada', async () => {
    await gravarRotaPreferida('m1', 'r2');
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'pendente', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p2')], error: null });
    enfileirar('paradas', { data: [], error: null });

    const hook = montar();
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r2');
    expect(hook.result.current.pendingRoutesCount).toBe(1);
    expect(hook.result.current.outrasRotas.map((o) => o.id)).toEqual(['r1']);
    expect(await lerRotaPreferida('m1')).toBe('r2');
  });

  it('preferida que saiu das abertas é apagada', async () => {
    await gravarRotaPreferida('m1', 'r-velha');
    enfileirar('rotas', { data: [rota('r1', 'pendente')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });

    const hook = montar();
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    await waitFor(async () => {
      expect(await lerRotaPreferida('m1')).toBeNull();
    });
  });

  it('preferida que foi iniciada (em andamento) também é apagada', async () => {
    await gravarRotaPreferida('m1', 'r1');
    enfileirar('rotas', { data: [rota('r1', 'em_andamento')], error: null });
    enfileirar('paradas', { data: [parada('p1')], error: null });

    const hook = montar();
    await carregar(hook);

    await waitFor(async () => {
      expect(await lerRotaPreferida('m1')).toBeNull();
    });
  });

  it('"sem rota" vindo do banco também apaga a preferida', async () => {
    await gravarRotaPreferida('m1', 'r1');
    enfileirar('rotas', { data: [], error: null });
    enfileirar('rotas', { data: null, error: null });

    const hook = montar();
    await carregar(hook);

    await waitFor(async () => {
      expect(await lerRotaPreferida('m1')).toBeNull();
    });
  });

  it('falha de rede NÃO apaga a preferida (nem com o retrato guardado na tela)', async () => {
    await gravarRotaPreferida('m1', 'r2');
    await gravarRotaGuardada('m1', {
      route: buildRouteData(rota('r1') as RotaQueryRow),
      paradas: [parada('p1')] as ParadaData[],
      pendingRoutesCount: 0,
      guardadoEm: 1,
    });
    enfileirar('rotas', new Error('Network request failed'));

    const hook = montar();
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(await lerRotaPreferida('m1')).toBe('r2');
  });

  it('preferirRota grava a preferência e recarrega', async () => {
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'pendente', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    enfileirar('paradas', { data: [], error: null });
    const hook = montar();
    await carregar(hook);
    expect(hook.result.current.route?.id).toBe('r1');

    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'pendente', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p2')], error: null });
    enfileirar('paradas', { data: [], error: null });
    await act(async () => {
      await hook.result.current.preferirRota('r2');
    });

    expect(await lerRotaPreferida('m1')).toBe('r2');
    expect(hook.result.current.route?.id).toBe('r2');
    expect(hook.result.current.outrasRotas.map((o) => o.id)).toEqual(['r1']);
  });

  it('o retrato gravado leva outrasRotas', async () => {
    enfileirar('rotas', {
      data: [
        rotaDe('r1', 'em_andamento', 'Loja A'),
        rotaDe('r2', 'pendente', 'Loja B'),
      ],
      error: null,
    });
    enfileirar('paradas', { data: [parada('p1')], error: null });
    enfileirar('paradas', {
      data: [paradaDe('r2', 'Rua B1', 1)],
      error: null,
    });

    const hook = montar();
    await carregar(hook);

    await waitFor(async () => {
      const guardado = await lerRotaGuardada('m1');
      expect(guardado?.outrasRotas?.map((o) => o.id)).toEqual(['r2']);
    });
  });

  it('retrato guardado sem outrasRotas (versão anterior) entra com outrasRotas: []', async () => {
    memoria.set(
      '@rotamestre:rota_guardada',
      JSON.stringify({
        userId: 'm1',
        retrato: {
          route: buildRouteData(rota('r1') as RotaQueryRow),
          paradas: [parada('p1')],
          pendingRoutesCount: 0,
          guardadoEm: 1,
        },
      }),
    );
    enfileirar('rotas', new Error('Network request failed'));

    const hook = montar();
    await carregar(hook);

    expect(hook.result.current.route?.id).toBe('r1');
    expect(hook.result.current.outrasRotas).toEqual([]);
  });
});
