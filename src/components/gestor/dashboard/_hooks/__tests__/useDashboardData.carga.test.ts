/**
 * useDashboardData contra um banco falso que aplica os filtros de verdade
 * (eq/gte/lte/in/is, inclusive em coluna de tabela embutida como
 * `rotas.unidade_id`), em vez de mock que só registra chamadas.
 *
 * Cobre:
 * - "Hoje" sem limite superior incluía rotas de amanhã (gte sem lte).
 * - "Todo o período": teto de 60 dias à frente de hoje.
 * - Recarga concorrente descartada: com carga em voo, a troca de filtro
 *   não rodava (`if (loadingRef.current) return`).
 * - Incidentes contados pelos motoristas da loja, não pela loja da rota.
 * - Erro de carga engolido pelo logger, sem estado.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { getTodayISO, toLocalISODate } from '@/lib/dateUtils';

import { useDashboardData } from '../useDashboardData';

jest.mock('@/hooks/useUser', () => ({
  useUser: () => ({ userData: { id: 'g1', nome: 'Gestor' } }),
}));
jest.mock('@/hooks/useRealtimeRoutes', () => ({
  useRealtimeRoutes: jest.fn(),
}));
jest.mock('@/hooks/useUnidadeAtiva', () => ({
  useUnidadeAtiva: () => ({ unidadeAtiva: 'loja-a', loading: false }),
}));
jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

type Linha = Record<string, unknown>;

const mockTabelas: Record<string, Linha[]> = {};
// Permite segurar a resposta de uma consulta de `rotas` (pela chave do
// filtro de status) para simular carga em voo.
const mockSeguradas: Record<string, Promise<void>> = {};
let mockFalharRotas = false;
// Tabelas cujas consultas devolvem erro (ex.: 'incidentes', 'usuario_unidades').
const mockTabelasComErro = new Set<string>();
// Registro de cada consulta (tabela + colunas pedidas).
const mockConsultas: { tabela: string; colunas: string; head: boolean }[] = [];
// A consulta do mês (só o motorista destaque) devolve erro?
let mockKpiComErro: 'mes' | null = null;

/** Consulta do mês: rotas sem paradas embutidas e sem HEAD. */
const ehConsultaDoMes = (tabela: string, cols?: string, head?: boolean) =>
  tabela === 'rotas' &&
  !head &&
  (cols ?? '').includes('motorista_id') &&
  !(cols ?? '').includes('paradas(');
const consultasDeMes = () =>
  mockConsultas.filter((c) => ehConsultaDoMes(c.tabela, c.colunas, c.head))
    .length;

function mockValor(linha: Linha, coluna: string): unknown {
  return coluna
    .split('.')
    .reduce<unknown>((o, k) => (o as Linha | null)?.[k], linha);
}

function mockQuery(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = [];
  let contar = false;
  let statusFiltrado: string | null = null;
  let kpiDesta: 'mes' | null = null;
  let limite: number | undefined;
  const api = {
    select: (cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (ehConsultaDoMes(tabela, cols, opts?.head)) kpiDesta = 'mes';
      mockConsultas.push({
        tabela,
        colunas: (cols ?? '').replace(/\s+/g, ' '),
        head: !!opts?.head,
      });
      contar = !!opts?.head;
      return api;
    },
    eq: (c: string, v: unknown) => {
      if (tabela === 'rotas' && c === 'status') statusFiltrado = v as string;
      filtros.push((l) => mockValor(l, c) === v);
      return api;
    },
    gte: (c: string, v: string) => {
      filtros.push((l) => String(mockValor(l, c)) >= v);
      return api;
    },
    lte: (c: string, v: string) => {
      filtros.push((l) => String(mockValor(l, c)) <= v);
      return api;
    },
    in: (c: string, vs: unknown[]) => {
      filtros.push((l) => vs.includes(mockValor(l, c)));
      return api;
    },
    is: (c: string, v: unknown) => {
      filtros.push((l) => (mockValor(l, c) ?? null) === v);
      return api;
    },
    order: () => api,
    limit: (n: number) => {
      limite = n;
      return api;
    },
    then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
      const segura =
        tabela === 'rotas' ? mockSeguradas[statusFiltrado ?? 'todas'] : null;
      Promise.resolve(segura)
        .then(() => {
          if (tabela === 'rotas' && mockFalharRotas) {
            return { data: null, error: { message: 'rede' } };
          }
          if (kpiDesta && kpiDesta === mockKpiComErro) {
            return { data: null, error: { message: 'kpi falhou' } };
          }
          if (mockTabelasComErro.has(tabela)) {
            return { data: null, count: null, error: { message: 'falhou' } };
          }
          const linhas = (mockTabelas[tabela] ?? [])
            .filter((l) => filtros.every((f) => f(l)))
            .slice(0, limite);
          return contar
            ? { data: null, count: linhas.length, error: null }
            : { data: linhas, error: null };
        })
        .then(resolve, reject);
    },
  };
  return api;
}

// RPC nomes_motoristas_das_rotas (Migration 72): rota_id → nome.
const mockNomesForaDaLoja: Record<string, string> = {};
const mockRpc = jest.fn(
  (_nome: string, { p_rota_ids }: { p_rota_ids: string[] }) =>
    Promise.resolve({
      data: p_rota_ids
        .filter((id) => mockNomesForaDaLoja[id])
        .map((id) => ({ rota_id: id, nome: mockNomesForaDaLoja[id] })),
      error: null,
    }),
);

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => mockQuery(t),
    rpc: (nome: string, args: { p_rota_ids: string[] }) => mockRpc(nome, args),
  },
  isSupabaseConfigured: true,
}));

const hoje = getTodayISO();
/** O período de hoje, como o seletor resolve o atalho "Hoje". */
const SO_HOJE = { de: hoje, ate: hoje };
const amanha = (() => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toLocalISODate(d);
})();

function rota(id: string, data: string, status = 'pendente', loja = 'loja-a') {
  return {
    id,
    data,
    status,
    unidade_id: loja,
    distancia_total: 1,
    motorista_id: 'm1',
    usuarios: { nome: 'Ana' },
    paradas: [],
  };
}

beforeEach(() => {
  mockConsultas.length = 0;
  mockRpc.mockClear();
  for (const k of Object.keys(mockNomesForaDaLoja)) {
    delete mockNomesForaDaLoja[k];
  }
  mockFalharRotas = false;
  mockKpiComErro = null;
  mockTabelasComErro.clear();
  for (const k of Object.keys(mockSeguradas)) delete mockSeguradas[k];
  mockTabelas.rotas = [
    rota('hoje-1', hoje),
    rota('hoje-2', hoje, 'concluida'),
    rota('amanha-1', amanha),
    rota('outra-loja', hoje, 'pendente', 'loja-b'),
  ];
  // Ana (m1) atende as duas lojas; Bia (m2) só a loja A.
  mockTabelas.usuario_unidades = [
    { usuario_id: 'm1', unidade_id: 'loja-a', papel: 'motorista', ativo: true },
    { usuario_id: 'm1', unidade_id: 'loja-b', papel: 'motorista', ativo: true },
    { usuario_id: 'm2', unidade_id: 'loja-a', papel: 'motorista', ativo: true },
  ];
  // A loja vem gravada no incidente (`unidade_id`, Migration 43).
  mockTabelas.incidentes = [
    // da rota da loja A: conta
    {
      id: 'i1',
      status: 'aberto',
      motorista_id: 'm1',
      rota_id: 'hoje-1',
      unidade_id: 'loja-a',
      rotas: { unidade_id: 'loja-a' },
    },
    // da rota da loja B, mesma motorista: NÃO conta na loja A
    {
      id: 'i2',
      status: 'aberto',
      motorista_id: 'm1',
      rota_id: 'outra-loja',
      unidade_id: 'loja-b',
      rotas: { unidade_id: 'loja-b' },
    },
    // sem rota, gravado na loja A: conta
    {
      id: 'i3',
      status: 'aberto',
      motorista_id: 'm2',
      rota_id: null,
      rotas: null,
      unidade_id: 'loja-a',
    },
    // resolvido: não conta
    {
      id: 'i4',
      status: 'resolvido',
      motorista_id: 'm2',
      rota_id: 'hoje-1',
      unidade_id: 'loja-a',
      rotas: { unidade_id: 'loja-a' },
    },
    // sem rota, da Ana (atende A e B), gravado na loja B: NÃO conta na A —
    // o vínculo da motorista com esta loja não traz o incidente da outra
    {
      id: 'i5',
      status: 'aberto',
      motorista_id: 'm1',
      rota_id: null,
      rotas: null,
      unidade_id: 'loja-b',
    },
  ];
});

describe('useDashboardData — KPI que falha', () => {
  it('consulta do mês com erro: o destaque fica null e os cartões da lista seguem', async () => {
    mockKpiComErro = 'mes';
    mockTabelas.rotas = [
      {
        ...rota('c1', hoje, 'concluida'),
        paradas: [{ id: 'p', status: 'concluida', is_checkpoint: true }],
      },
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque).toBeNull();
    expect(result.current.kpis.totalParadas).toBe(1);
    expect(result.current.kpis.paradasConcluidas).toBe(1);
  });

  it('sem KPIs carregados (comKpis false): o destaque é null; os cartões da lista seguem', async () => {
    const { result } = renderHook(() =>
      useDashboardData({ periodo: SO_HOJE, filters: {}, comKpis: false }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque).toBeNull();
    expect(result.current.kpis.tempoMedioMinutos).toBe(0);
  });

  it('comKpis false→true com a consulta do mês falhando: continua null, não volta a 0', async () => {
    mockKpiComErro = 'mes';
    const { result, rerender } = renderHook(
      ({ comKpis }: { comKpis: boolean }) =>
        useDashboardData({ periodo: SO_HOJE, filters: {}, comKpis }),
      { initialProps: { comKpis: false } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ comKpis: true });

    await waitFor(() => expect(consultasDeMes()).toBe(1));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque).toBeNull();
  });

  it('motorista_id com embed escondido pela RLS não vira "Sem motorista"', async () => {
    mockTabelas.rotas = [
      { ...rota('oculta', hoje), usuarios: null },
      { ...rota('sem', hoje), motorista_id: null, usuarios: null },
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    const nome = (id: string) =>
      result.current.rotas.find((r) => r.id === id)?.motorista_nome;
    expect(nome('oculta')).toBe('Motorista removido da loja');
    expect(nome('sem')).toBe('Sem motorista');
  });

  it("rota oculta com nome devolvido pela RPC mostra 'Nome (fora da loja)'", async () => {
    mockTabelas.rotas = [
      { ...rota('oculta', hoje), motorista_id: 'm9', usuarios: null },
      { ...rota('oculta-sem-nome', hoje), motorista_id: 'm8', usuarios: null },
      rota('visivel', hoje),
    ];
    mockNomesForaDaLoja.oculta = 'Bia';
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    const nome = (id: string) =>
      result.current.rotas.find((r) => r.id === id)?.motorista_nome;
    expect(nome('oculta')).toBe('Bia (fora da loja)');
    expect(nome('oculta-sem-nome')).toBe('Motorista removido da loja');
    expect(nome('visivel')).toBe('Ana');
    // Só as ocultas vão à RPC.
    const ids = mockRpc.mock.calls.flatMap(([, a]) => a.p_rota_ids);
    expect(ids.sort()).toEqual(['oculta', 'oculta-sem-nome']);
  });
});

describe('useDashboardData — motorista destaque fora da loja', () => {
  const concluida = (id: string, motorista: string, nome: string | null) => ({
    ...rota(id, hoje, 'concluida'),
    motorista_id: motorista,
    usuarios: nome ? { nome } : null,
  });

  it("embed escondido pela RLS com nome da RPC: 'Bia (fora da loja)', não 'Desconhecido'", async () => {
    mockTabelas.rotas = [
      concluida('c1', 'm9', null),
      concluida('c2', 'm9', null),
      concluida('c3', 'm1', 'Ana'),
    ];
    mockNomesForaDaLoja.c1 = 'Bia';
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque).toEqual({
      nome: 'Bia (fora da loja)',
      rotasConcluidas: 2,
    });
  });

  it('RPC sem o nome: usa o rótulo de motorista removido da loja', async () => {
    mockTabelas.rotas = [
      concluida('c1', 'm9', null),
      concluida('c2', 'm9', null),
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque?.nome).toBe(
      'Motorista removido da loja',
    );
  });

  it('motorista visível não passa pela RPC por causa do KPI', async () => {
    mockTabelas.rotas = [concluida('c1', 'm1', 'Ana')];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque?.nome).toBe('Ana');
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('useDashboardData — período "hoje"', () => {
  it('com o período de hoje, lista só as rotas de hoje (não as de amanhã)', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rotas.map((r) => r.id).sort()).toEqual([
      'hoje-1',
      'hoje-2',
    ]);
    expect(result.current.todayStats.totalHoje).toBe(2);
  });

  it('o destaque do mês não conta rota futura', async () => {
    const antes = mockTabelas.rotas.filter(
      (r) => r.status === 'concluida' && r.motorista_id === 'm1',
    ).length;
    mockTabelas.rotas.push(rota('c-amanha', amanha, 'concluida'));
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.kpis.motoristaDestaque?.rotasConcluidas).toBe(antes);
  });

  it('o total de hoje sai de contagem HEAD (sem baixar as linhas)', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    const contagensDeRotas = mockConsultas.filter(
      (c) => c.tabela === 'rotas' && c.head && c.colunas === 'id',
    );
    expect(contagensDeRotas).toHaveLength(1);
    expect(
      mockConsultas.some(
        (c) => c.tabela === 'rotas' && !c.head && c.colunas === 'id',
      ),
    ).toBe(false);
    expect(result.current.todayStats.totalHoje).toBe(2);
  });

  it('"Todo o período" tem teto de 60 dias à frente de hoje', async () => {
    const em = (dias: number) => {
      const d = new Date();
      d.setDate(d.getDate() + dias);
      return toLocalISODate(d);
    };
    mockTabelas.rotas.push(
      rota('daqui-30', em(30)),
      rota('daqui-60', em(60)),
      rota('daqui-90', em(90)),
    );
    const { result } = renderHook(() =>
      useDashboardData({ periodo: { de: null, ate: null } }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    const ids = result.current.rotas.map((r) => r.id);
    expect(ids).toContain('daqui-30');
    expect(ids).toContain('daqui-60');
    expect(ids).not.toContain('daqui-90');
  });

  it('com fim explícito (personalizado), o teto não corta o que o gestor pediu', async () => {
    const dLonge = new Date();
    dLonge.setDate(dLonge.getDate() + 90);
    const longe = toLocalISODate(dLonge);
    mockTabelas.rotas.push(rota('daqui-90', longe));
    const { result } = renderHook(() =>
      useDashboardData({ periodo: { de: hoje, ate: longe } }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rotas.map((r) => r.id)).toContain('daqui-90');
  });
});

describe('useDashboardData — taxa de sucesso', () => {
  const par = (id: string, status: string) => ({
    id,
    status,
    is_checkpoint: true,
  });

  it('não conta no denominador as rotas de data futura do período', async () => {
    mockTabelas.rotas = [
      {
        ...rota('hoje-1', hoje, 'concluida'),
        paradas: [par('a', 'concluida')],
      },
      {
        ...rota('amanha-1', amanha),
        paradas: [par('b', 'pendente'), par('c', 'pendente')],
      },
    ];
    const { result } = renderHook(() =>
      useDashboardData({ periodo: { de: hoje, ate: amanha } }),
    );

    await waitFor(() => expect(result.current.rotas).toHaveLength(2));
    // A rota de amanhã segue na lista, mas não puxa a taxa para baixo.
    expect(result.current.kpis.taxaSucesso).toBe(100);
    expect(result.current.kpis.totalParadas).toBe(1);
  });
});

describe('useDashboardData — incidentes abertos', () => {
  it('conta pela loja gravada no incidente, com ou sem rota', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stats.incidentesAbertos).toBe(2);
  });

  // Erro na contagem virava 0 calado: "0 incidentes abertos" é uma
  // afirmação, e falsa. Indisponível = null (a tela mostra "—").
  it('erro na contagem de incidentes da loja: indisponível, não 0', async () => {
    mockTabelasComErro.add('incidentes');
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stats.incidentesAbertos).toBeNull();
  });

  // (o teste "erro ao ler os vínculos dos motoristas" saiu: a contagem não
  // lê mais os vínculos — a loja vem gravada no incidente)
});

describe('useDashboardData — recarga concorrente', () => {
  it('trocar o filtro com carga em voo roda a nova carga e descarta a velha', async () => {
    let soltarVelha: () => void = () => {};
    mockSeguradas.todas = new Promise<void>((r) => {
      soltarVelha = r;
    });

    const { result, rerender } = renderHook(
      ({ status }: { status: string | null }) =>
        useDashboardData({ periodo: SO_HOJE, filters: { status } }),
      { initialProps: { status: null as string | null } },
    );

    rerender({ status: 'concluida' });

    await waitFor(() =>
      expect(result.current.rotas.map((r) => r.id)).toEqual(['hoje-2']),
    );

    // A resposta velha (sem filtro) chega depois: não pode sobrescrever.
    await act(async () => {
      soltarVelha();
      await Promise.resolve();
    });
    expect(result.current.rotas.map((r) => r.id)).toEqual(['hoje-2']);
  });
});

describe('useDashboardData — erro de carga', () => {
  it('expõe o erro e "tentar novamente" (onRefresh) recarrega', async () => {
    mockFalharRotas = true;
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.erroCarga).toBeTruthy());
    expect(result.current.dadosDe).toBeNull();

    mockFalharRotas = false;
    await act(async () => {
      await result.current.onRefresh();
    });
    expect(result.current.erroCarga).toBeNull();
    expect(result.current.rotas).toHaveLength(2);
  });

  it('falha numa recarga mantém os dados e diz de quando são', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));
    await waitFor(() => expect(result.current.rotas).toHaveLength(2));

    mockFalharRotas = true;
    await act(async () => {
      await result.current.onRefresh();
    });

    expect(result.current.erroCarga).toBeTruthy();
    expect(result.current.rotas).toHaveLength(2);
    expect(typeof result.current.dadosDe).toBe('number');
  });
});

// DP-7: cada evento de realtime rodava as 5 consultas, inclusive as duas de
// KPI da semana e do mês (as mais pesadas). Agora o evento atualiza só o que
// muda com rota/parada (a lista e o "hoje"); KPIs e incidentes ficam para a
// carga inicial, a troca de filtro e o refresh manual.
describe('useDashboardData — eventos de realtime', () => {
  const realtimeMock = () =>
    jest.requireMock('@/hooks/useRealtimeRoutes')
      .useRealtimeRoutes as jest.Mock;
  /** O `onRouteUpdate` do último render (já com o debounce do hook). */
  const dispararEvento = () => {
    const chamadas = realtimeMock().mock.calls;
    return chamadas[chamadas.length - 1][0].onRouteUpdate();
  };
  const consultasDeKpi = () =>
    mockConsultas.filter((c) => ehConsultaDoMes(c.tabela, c.colunas, c.head))
      .length;
  const consultasDeIncidentes = () =>
    mockConsultas.filter((c) => c.tabela === 'incidentes').length;

  it('evento atualiza a lista e o "hoje" sem refazer KPIs nem incidentes', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));
    await waitFor(() => expect(result.current.rotas).toHaveLength(2));
    const kpisAntes = consultasDeKpi();
    const incidentesAntes = consultasDeIncidentes();
    expect(kpisAntes).toBe(1);

    mockTabelas.rotas.push({
      ...rota('hoje-3', hoje, 'concluida'),
      paradas: [{ id: 'p', status: 'concluida', is_checkpoint: true }],
    });
    await act(async () => {
      await dispararEvento();
    });

    await waitFor(() => expect(result.current.rotas).toHaveLength(3));
    expect(result.current.todayStats.totalHoje).toBe(3);
    // Derivados da lista acompanham o evento.
    expect(result.current.kpis.totalParadas).toBe(1);
    expect(result.current.kpis.taxaSucesso).toBe(100);
    // KPIs de semana/mês e incidentes: só na carga completa.
    expect(consultasDeKpi()).toBe(kpisAntes);
    expect(consultasDeIncidentes()).toBe(incidentesAntes);
    // O evento não liga o "atualizando" da tela.
    expect(result.current.refreshing).toBe(false);
  });

  it('refresh manual refaz os KPIs', async () => {
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));
    await waitFor(() => expect(result.current.rotas).toHaveLength(2));
    const concluidasAntes =
      result.current.kpis.motoristaDestaque?.rotasConcluidas ?? 0;
    mockTabelas.rotas.push(rota('hoje-3', hoje, 'concluida'));

    await act(async () => {
      await result.current.onRefresh();
    });

    expect(consultasDeKpi()).toBe(2);
    expect(result.current.kpis.motoristaDestaque?.rotasConcluidas).toBe(
      concluidasAntes + 1,
    );
  });

  it('evento com a carga completa em voo não descarta os KPIs dela', async () => {
    mockTabelas.rotas.push(rota('c-hoje', hoje, 'concluida'));
    let soltar: () => void = () => {};
    mockSeguradas.todas = new Promise<void>((r) => {
      soltar = r;
    });
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await act(async () => {
      void dispararEvento();
      soltar();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() =>
      expect(result.current.kpis.motoristaDestaque).not.toBeNull(),
    );
    expect(result.current.rotas).toHaveLength(3);
  });
});

describe('useDashboardData — estados das paradas (linha de paradas)', () => {
  it('pede a ordem e devolve paradas_status pela ordem, sem partida e chegada', async () => {
    mockTabelas.rotas = [
      {
        ...rota('r1', hoje, 'em_andamento'),
        // Fora de ordem de propósito: a ordem é a de `paradas.ordem`.
        paradas: [
          { id: 'c', status: 'pendente', is_checkpoint: false, ordem: 5 },
          { id: 'p3', status: 'pulada', is_checkpoint: true, ordem: 3 },
          { id: 'p1', status: 'concluida', is_checkpoint: true, ordem: 1 },
          { id: 'b', status: 'concluida', is_checkpoint: false, ordem: 0 },
          { id: 'p4', status: 'pendente', is_checkpoint: null, ordem: 4 },
          { id: 'p2', status: 'em_andamento', is_checkpoint: true, ordem: 2 },
        ],
      },
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.rotas).toHaveLength(1));
    const [r1] = result.current.rotas;
    expect(r1.paradas_status).toEqual([
      'concluida',
      'em_andamento',
      'pulada',
      'pendente',
    ]);
    expect(r1.total_paradas).toBe(4);
    expect(r1.paradas_concluidas).toBe(1);

    const lista = mockConsultas.find(
      (c) => c.tabela === 'rotas' && c.colunas.includes('paradas('),
    );
    expect(lista?.colunas).toMatch(
      /paradas\(\s*id,\s*status,\s*is_checkpoint,\s*ordem\s*\)/,
    );
  });

  it('rota só com partida e chegada: paradas_status vazio', async () => {
    mockTabelas.rotas = [
      {
        ...rota('r1', hoje),
        paradas: [
          { id: 'b', status: 'pendente', is_checkpoint: false, ordem: 0 },
          { id: 'c', status: 'pendente', is_checkpoint: false, ordem: 1 },
        ],
      },
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.rotas).toHaveLength(1));
    expect(result.current.rotas[0].paradas_status).toEqual([]);
    expect(result.current.rotas[0].total_paradas).toBe(0);
  });
});

// G8-1: o desktop não mostra KPIs de semana/mês nem o total de hoje, então
// `comKpis: false` não paga essas consultas (as duas de `rotas` com
// `iniciada_em`, a contagem HEAD de hoje e a RPC de nomes do destaque).
describe('useDashboardData — comKpis', () => {
  const consultasDeKpi = () =>
    mockConsultas.filter((c) => ehConsultaDoMes(c.tabela, c.colunas, c.head))
      .length;
  const contagensDeHoje = () =>
    mockConsultas.filter(
      (c) => c.tabela === 'rotas' && c.head && c.colunas === 'id',
    ).length;

  it('false: só lista e incidentes; sem KPIs, sem total de hoje, sem RPC de nomes', async () => {
    mockTabelas.rotas = [
      { ...rota('c1', hoje, 'concluida'), motorista_id: 'm9', usuarios: null },
    ];
    const { result } = renderHook(() =>
      useDashboardData({ periodo: SO_HOJE, comKpis: false }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rotas).toHaveLength(1);
    expect(result.current.stats.incidentesAbertos).toBe(2);
    expect(consultasDeKpi()).toBe(0);
    expect(contagensDeHoje()).toBe(0);
    // A RPC que a lista usa (motorista fora da loja) roda uma vez; a do
    // destaque do mês não: nenhuma chamada além da da lista.
    expect(mockRpc).toHaveBeenCalledTimes(1);
    // Derivados da lista continuam.
    expect(result.current.kpis.totalParadas).toBe(0);
  });

  it('true (padrão) busca os KPIs; mudar de false para true recarrega com eles', async () => {
    const { result, rerender } = renderHook(
      ({ comKpis }: { comKpis: boolean }) =>
        useDashboardData({ periodo: SO_HOJE, comKpis }),
      { initialProps: { comKpis: false } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(consultasDeKpi()).toBe(0);

    rerender({ comKpis: true });

    await waitFor(() => expect(consultasDeKpi()).toBe(1));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.todayStats.totalHoje).toBe(2);
  });

  it('evento de realtime com comKpis false não consulta o total de hoje', async () => {
    const { result } = renderHook(() =>
      useDashboardData({ periodo: SO_HOJE, comKpis: false }),
    );
    await waitFor(() => expect(result.current.rotas).toHaveLength(2));

    const chamadas = (
      jest.requireMock('@/hooks/useRealtimeRoutes')
        .useRealtimeRoutes as jest.Mock
    ).mock.calls;
    await act(async () => {
      await chamadas[chamadas.length - 1][0].onRouteUpdate();
    });

    expect(contagensDeHoje()).toBe(0);
  });
});

describe('useDashboardData: km total', () => {
  it('soma os km do período sem as rotas canceladas e não executadas', async () => {
    mockTabelas.rotas = [
      { ...rota('r1', hoje, 'concluida'), distancia_total: 10 },
      { ...rota('r2', hoje, 'em_andamento'), distancia_total: 5 },
      { ...rota('r3', hoje, 'pendente'), distancia_total: 2 },
      { ...rota('r4', hoje, 'cancelada'), distancia_total: 30 },
      { ...rota('r5', hoje, 'nao_executada'), distancia_total: 7 },
    ];
    const { result } = renderHook(() => useDashboardData({ periodo: SO_HOJE }));

    await waitFor(() => expect(result.current.stats.total).toBe(5));
    expect(result.current.stats.distanciaTotal).toBe(17);
  });
});
