/**
 * Carrega a rota ativa do motorista e é DONO desse estado.
 *
 * Prioridade: em_andamento > pendente > concluída (na última 1 h).
 *
 * Quatro regras, cada uma custou um defeito em campo (Onda C, 22/10/2026):
 *
 * 1. **Erro não é "sem rota".** Só a resposta do banco dizendo que não há
 *    linhas limpa a rota. Erro de consulta ou de rede preserva o que está na
 *    tela e vai para `error`; `atualizadoEm` diz de quando são os dados.
 *    Antes, uma queda de rede no meio da rota tirava a rota da tela.
 * 2. **Rota e paradas são aplicadas juntas**, depois das duas consultas. Se as
 *    paradas falham, nada é aplicado — com a lista vazia, `getRouteStatus`
 *    devolvia `ready-to-complete` e a rota podia ser finalizada.
 * 3. **Só a última chamada aplica.** Realtime, polling, ações e telas chamam
 *    isto concorrentemente; uma resposta atrasada não sobrescreve a nova.
 * 4. **Só a carga inicial liga `loading`.** Recarga é revalidação silenciosa:
 *    ligar `loading` trocava a aba Paradas por skeleton e desmontava modais.
 *    E as paradas que não mudaram (id + updated_at) mantêm a identidade, para
 *    não disparar efeitos a cada recarga.
 *
 * E uma quinta (1.14.5): **o processo morre, a rota não.** Cada carga
 * bem-sucedida guarda o retrato no aparelho, por conta
 * (`src/lib/motorista/rotaGuardada.ts`). Reaberto do zero, sem nada em
 * memória, o retrato entra na hora (1.14.12), com `atualizadoEm` = hora em
 * que ele foi lido do banco, e a busca segue por trás; se ela falha, o
 * retrato fica com o erro ("Sem conexão — dados de HH:MM"). Busca que
 * responde sempre vence e regrava, inclusive "sem rota".
 *
 * Fila de rotas (12/2026): o motorista pode ter várias rotas abertas, até de
 * lojas diferentes. A do cartão sai de `selecionarRota`
 * (`src/lib/motorista/selecaoDaRota.ts`), que respeita a preferida
 * ("Fazer esta primeiro", `rotaPreferida.ts`); as demais vão resumidas em
 * `outrasRotas`, com as paradas de todas numa consulta só. A preferida é
 * apagada quando uma resposta APLICADA do banco mostra que ela saiu das
 * pendentes — nunca por falha nem pelo retrato guardado.
 */

import { useCallback, useRef, useState } from 'react';

import { buildRouteData } from '@/context/route-status/calculations';
import type {
  OutraRota,
  ParadaData,
  RotaQueryRow,
  RouteData,
} from '@/context/route-status/types';
import { getTodayISO } from '@/lib/dateUtils';
import { logarFalha } from '@/lib/logarFalha';
import {
  sobreporAcoesPendentes,
  type AcaoParada,
} from '@/lib/motorista/filaAcoesParada';
import {
  aplicarAcoesNaRotaGuardada,
  gravarRotaGuardada,
  lerRotaGuardada,
} from '@/lib/motorista/rotaGuardada';
import {
  apagarRotaPreferidaSeFor,
  gravarRotaPreferida,
  lerRotaPreferida,
} from '@/lib/motorista/rotaPreferida';
import { selecionarRota } from '@/lib/motorista/selecaoDaRota';
import { semRedeConfirmada } from '@/lib/semRede';
import { supabase } from '@/lib/supabase';

interface UseLoadActiveRouteOptions {
  userLoading: boolean;
  motoristaId: string | undefined;
}

interface OpcoesCargaDaRota {
  /**
   * Carga pedida pelo motorista (puxar para atualizar, "Tentar novamente"):
   * a queda OBSERVADA não vale como atalho nem sem dado em memória — ele
   * pediu para ir à rede, e só uma resposta limpa o sinal. O modo avião
   * (NetInfo) continua atalho.
   */
  pedidoDoUsuario?: boolean;
}

export interface EstadoDaRotaAtiva {
  route: RouteData | null;
  paradas: ParadaData[];
  pendingRoutesCount: number;
  /** As outras rotas abertas do motorista (fora a do cartão), resumidas. */
  outrasRotas: OutraRota[];
  /** Verdadeiro só até a primeira carga terminar (com sucesso ou erro). */
  loading: boolean;
  /** Erro da última recarga; os dados na tela são os de `atualizadoEm`. */
  error: Error | null;
  /** Epoch (ms) da última carga bem-sucedida; null se nunca carregou. */
  atualizadoEm: number | null;
  /**
   * Os dados em memória vieram de uma resposta do banco nesta sessão — não do
   * retrato guardado no aparelho. Quem DECIDE pela rota (desligar o
   * rastreamento, concluir a partida) exige isto, além de `!loading && !error`:
   * o retrato pode estar velho (rota `pendente` que o banco já iniciou).
   */
  confirmadoPeloBanco: boolean;
  loadActiveRoute: (opcoes?: OpcoesCargaDaRota) => Promise<void>;
  /**
   * "Fazer esta primeiro": grava a preferida e recarrega. Não inicia nada —
   * iniciar continua só pelo `startRoute`, sobre a rota do cartão.
   */
  preferirRota: (rotaId: string) => Promise<void>;
  /**
   * Ações de parada que já subiram (a fila esvaziou) entram no estado base
   * (memória e retrato guardado), até uma carga fresca trazer o banco.
   */
  aplicarAcoesEnviadas: (
    acoes: AcaoParada[],
    rotaId: string | null | undefined,
  ) => void;
}

const CAMPOS_DA_ROTA = `
  id,
  unidade_id,
  status,
  distancia_total,
  tempo_total,
  polyline,
  iniciada_em,
  concluida_em,
  created_at,
  data,
  unidades (nome)
`;

const SEM_REDE = 'Sem conexão com a internet';

type Snapshot = {
  route: RouteData | null;
  paradas: ParadaData[];
  pendingRoutesCount: number;
  outrasRotas: OutraRota[];
};

type Busca = {
  snapshot: Snapshot;
  /**
   * Preferida lida para esta busca que o banco mostrou fora das pendentes
   * (iniciada, concluída, cancelada, expirada). Quem aplica a resposta a
   * apaga; resposta descartada (chamada antiga) não apaga nada.
   */
  preferidaSaiuDasAbertas: string | null;
};

type ParadaDeOutraRota = { rota_id: string; endereco: string; ordem: number };

/** Paradas que não mudaram (mesmo id e updated_at) mantêm o objeto anterior. */
function preservarIdentidade(
  anteriores: ParadaData[],
  novas: ParadaData[],
): ParadaData[] {
  if (anteriores.length === 0) return novas;
  const porId = new Map(anteriores.map((p) => [p.id, p]));
  let todasIguais = anteriores.length === novas.length;

  const resultado = novas.map((nova, i) => {
    const antiga = porId.get(nova.id);
    const igual =
      antiga !== undefined &&
      antiga.updated_at !== undefined &&
      antiga.updated_at === nova.updated_at;
    if (!igual || anteriores[i] !== antiga) todasIguais = false;
    return igual ? antiga : nova;
  });

  return todasIguais ? anteriores : resultado;
}

function comoErro(valor: unknown): Error {
  if (valor instanceof Error) return valor;
  const mensagem =
    typeof valor === 'object' && valor !== null && 'message' in valor
      ? String((valor as { message: unknown }).message)
      : 'Falha ao carregar a rota';
  return new Error(mensagem);
}

async function buscarParadas(rotaId: string): Promise<ParadaData[]> {
  const { data, error } = await supabase
    .from('paradas')
    .select('*')
    .eq('rota_id', rotaId)
    .order('ordem');
  if (error) throw comoErro(error);
  return (data ?? []) as ParadaData[];
}

/**
 * Resumo das outras rotas com UMA consulta a `paradas` para todas: só reais
 * (`is_checkpoint` nulo ou verdadeiro) e pendentes. Lança em erro (regra 2:
 * nada é aplicado pela metade).
 *
 * Teto: o PostgREST corta a resposta no `max_rows` do projeto (1000 no
 * padrão do Supabase), sem erro. São até 9 rotas; passando do teto, as
 * contagens sairiam menores, nunca uma falha.
 */
async function resumirOutrasRotas(
  outras: RotaQueryRow[],
): Promise<OutraRota[]> {
  if (outras.length === 0) return [];
  const { data, error } = await supabase
    .from('paradas')
    .select('rota_id, endereco, ordem')
    .in(
      'rota_id',
      outras.map((r) => r.id),
    )
    .eq('status', 'pendente')
    .or('is_checkpoint.is.null,is_checkpoint.eq.true')
    .order('ordem');
  if (error) throw comoErro(error);

  const porRota = new Map<
    string,
    { total: number; primeira: ParadaDeOutraRota | null }
  >();
  for (const parada of (data ?? []) as ParadaDeOutraRota[]) {
    const atual = porRota.get(parada.rota_id) ?? { total: 0, primeira: null };
    atual.total += 1;
    if (atual.primeira === null || parada.ordem < atual.primeira.ordem) {
      atual.primeira = parada;
    }
    porRota.set(parada.rota_id, atual);
  }

  return outras.map((rota) => {
    const resumo = porRota.get(rota.id);
    return {
      id: rota.id,
      unidade_nome: buildRouteData(rota).unidade_nome,
      data: rota.data,
      status: rota.status === 'em_andamento' ? 'em_andamento' : 'pendente',
      created_at: rota.created_at,
      totalParadas: resumo?.total ?? 0,
      primeiraParada: resumo?.primeira?.endereco ?? null,
    };
  });
}

/** Mesmo conteúdo: mantém a lista anterior (não dispara efeitos à toa). */
function mesmasOutrasRotas(a: OutraRota[], b: OutraRota[]): boolean {
  return (
    a.length === b.length &&
    a.every((x, i) => {
      const y = b[i];
      return (
        x.id === y.id &&
        x.unidade_nome === y.unidade_nome &&
        x.data === y.data &&
        x.status === y.status &&
        x.created_at === y.created_at &&
        x.totalParadas === y.totalParadas &&
        x.primeiraParada === y.primeiraParada
      );
    })
  );
}

/** Consulta o banco. Lança em erro; devolve `route: null` só sem linhas. */
async function buscarSnapshot(motoristaId: string): Promise<Busca> {
  const [{ data: rotasAtivas, error: errorAtivas }, preferidaId] =
    await Promise.all([
      supabase
        .from('rotas')
        .select(CAMPOS_DA_ROTA)
        .eq('motorista_id', motoristaId)
        .in('status', ['pendente', 'em_andamento'])
        .order('data', { ascending: true })
        .order('created_at', { ascending: true })
        .limit(10),
      lerRotaPreferida(motoristaId),
    ]);

  if (errorAtivas) throw comoErro(errorAtivas);

  const ativas = (rotasAtivas ?? []) as RotaQueryRow[];
  // Limitação do `.limit(10)`: uma preferida além das 10 primeiras (por data,
  // depois created_at) não vem na resposta e é tratada como fora das abertas.
  const preferidaSaiuDasAbertas =
    preferidaId !== null &&
    !ativas.some((r) => r.id === preferidaId && r.status === 'pendente')
      ? preferidaId
      : null;

  if (ativas.length > 0) {
    const { selecionada, outras, outrasPendentes } = selecionarRota(
      ativas,
      preferidaId,
      getTodayISO(),
    );

    // As duas consultas saem juntas; a da selecionada primeiro.
    const [paradas, outrasRotas] = await Promise.all([
      buscarParadas(selecionada.id),
      resumirOutrasRotas(outras),
    ]);
    return {
      snapshot: {
        route: buildRouteData(selecionada),
        paradas,
        pendingRoutesCount: outrasPendentes,
        outrasRotas,
      },
      preferidaSaiuDasAbertas,
    };
  }

  // Sem rota ativa: a última concluída na última hora (celebração).
  const umaHoraAtras = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: rotaConcluida, error: errorConcluida } = await supabase
    .from('rotas')
    .select(CAMPOS_DA_ROTA)
    .eq('motorista_id', motoristaId)
    .eq('status', 'concluida')
    .gte('concluida_em', umaHoraAtras)
    .order('concluida_em', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (errorConcluida) throw comoErro(errorConcluida);

  if (rotaConcluida) {
    const concluida = rotaConcluida as RotaQueryRow;
    const paradas = await buscarParadas(concluida.id);
    return {
      snapshot: {
        route: buildRouteData(concluida),
        paradas,
        pendingRoutesCount: 0,
        outrasRotas: [],
      },
      preferidaSaiuDasAbertas,
    };
  }

  return {
    snapshot: {
      route: null,
      paradas: [],
      pendingRoutesCount: 0,
      outrasRotas: [],
    },
    preferidaSaiuDasAbertas,
  };
}

export function useLoadActiveRoute({
  userLoading,
  motoristaId,
}: UseLoadActiveRouteOptions): EstadoDaRotaAtiva {
  const [route, setRoute] = useState<RouteData | null>(null);
  const [paradas, setParadas] = useState<ParadaData[]>([]);
  const [pendingRoutesCount, setPendingRoutesCount] = useState(0);
  const [outrasRotas, setOutrasRotas] = useState<OutraRota[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null);
  const [confirmadoPeloBanco, setConfirmadoPeloBanco] = useState(false);

  // Guarda de sequência: só a resposta da chamada mais recente é aplicada.
  const ultimaChamadaRef = useRef(0);
  // Conta cujos dados estão em memória (busca fresca ou retrato guardado).
  // Com dado em memória, uma falha só o marca como velho (regra 1); o retrato
  // do disco só entra quando a memória está vazia para esta conta.
  const carregadoParaRef = useRef<string | null>(null);

  const loadActiveRoute = useCallback(
    async (opcoes?: OpcoesCargaDaRota) => {
      const chamada = ++ultimaChamadaRef.current;

      // Aguardar carregamento completo do userData antes de fazer queries
      if (userLoading || !motoristaId) {
        if (!userLoading && !motoristaId) {
          carregadoParaRef.current = null;
          setRoute(null);
          setParadas([]);
          setPendingRoutesCount(0);
          setOutrasRotas([]);
          setError(null);
          setAtualizadoEm(null);
          setConfirmadoPeloBanco(false);
          setLoading(false);
        }
        return;
      }

      try {
        // Sem rede confirmada (modo avião), a busca só falharia depois de o
        // supabase-js esperar o refresh preso e do timeout de 15 s do cliente:
        // falha já, e o retrato guardado entra na hora. NetInfo "conectado" não
        // prova rede — aí a busca segue e o guardado só entra se ela falhar.
        //
        // Com dado desta conta em memória, a queda OBSERVADA não vale como
        // atalho: sem ir à rede, nenhuma resposta limparia o sinal, e recarga e
        // "Tentar novamente" ficariam inertes até 20 s depois da volta da rede.
        // Se a busca falhar, a memória fica (regra 1). Na carga inicial vale o
        // atalho completo, e o retrato entra na hora — salvo se o motorista
        // pediu a carga (`pedidoDoUsuario`): sem isso, puxar para atualizar
        // sem nada em memória voltava SEM_REDE na hora por até 20 s.
        const temDadoEmMemoria = carregadoParaRef.current === motoristaId;
        const ignorarQuedaObservada =
          temDadoEmMemoria || opcoes?.pedidoDoUsuario === true;

        // Sem dado em memória (reaberto do zero), o retrato guardado entra
        // ANTES da busca, e ela segue por trás: resposta vence e substitui,
        // falha deixa o retrato com o erro. Antes, o retrato só entrava na
        // falha — com Wi-Fi sem internet o NetInfo diz "conectado", a busca
        // leva o retry inteiro do postgrest-js, e a Início ficou 26,5 s no
        // esqueleto (1.14.11, moto g15), embora a rota estivesse no aparelho.
        // Mesmo modelo do perfil na abertura (`perfilDaAberturaPara`).
        if (!temDadoEmMemoria) {
          const guardado = await lerRotaGuardada(motoristaId);
          if (chamada !== ultimaChamadaRef.current) return;
          if (guardado) {
            carregadoParaRef.current = motoristaId;
            setRoute(guardado.route);
            setParadas(guardado.paradas);
            setPendingRoutesCount(guardado.pendingRoutesCount);
            setOutrasRotas(guardado.outrasRotas ?? []);
            setAtualizadoEm(guardado.guardadoEm);
            setConfirmadoPeloBanco(false);
            setLoading(false);
          }
        }

        if (await semRedeConfirmada({ ignorarQuedaObservada })) {
          throw new Error(SEM_REDE);
        }
        const { snapshot, preferidaSaiuDasAbertas } =
          await buscarSnapshot(motoristaId);
        if (chamada !== ultimaChamadaRef.current) return;

        const agora = Date.now();
        carregadoParaRef.current = motoristaId;
        // Tudo no mesmo tick: o React agrupa, e a tela nunca vê rota nova com
        // paradas velhas.
        setRoute(snapshot.route);
        setParadas((anteriores) =>
          preservarIdentidade(anteriores, snapshot.paradas),
        );
        setPendingRoutesCount(snapshot.pendingRoutesCount);
        setOutrasRotas((anteriores) =>
          mesmasOutrasRotas(anteriores, snapshot.outrasRotas)
            ? anteriores
            : snapshot.outrasRotas,
        );
        setError(null);
        setAtualizadoEm(agora);
        setConfirmadoPeloBanco(true);
        // Sem await: a tela não espera o disco. `gravarRotaGuardada` não lança.
        void gravarRotaGuardada(motoristaId, {
          ...snapshot,
          guardadoEm: agora,
        });
        // A preferida só serve para escolher a próxima a iniciar: saiu das
        // pendentes nesta resposta aplicada, sai do aparelho — se o registro
        // ainda for ela (uma escolha nova feita no meio fica). Não lança.
        if (preferidaSaiuDasAbertas !== null) {
          void apagarRotaPreferidaSeFor(motoristaId, preferidaSaiuDasAbertas);
        }
      } catch (erro) {
        if (chamada !== ultimaChamadaRef.current) return;
        // Crítico, mas com fallback: o estado anterior fica na tela, marcado
        // como desatualizado pelo `error`.
        // Falha de rede (inclusive o `SEM_REDE` daqui) é esperada: vira warn.
        logarFalha('[RouteStatus] Erro ao carregar rota', erro);

        // Memória sem dado desta conta (reaberto do zero, ou dado de outra
        // conta): vale o retrato guardado; sem retrato, nada — nunca o que
        // estava na memória para outra conta. Qualquer falha conta, não só
        // "rede": é a mesma regra 1 de quem tem o dado em memória, e classificar
        // a mensagem do erro seria frágil.
        if (carregadoParaRef.current !== motoristaId) {
          const guardado = await lerRotaGuardada(motoristaId);
          if (chamada !== ultimaChamadaRef.current) return;
          carregadoParaRef.current = guardado ? motoristaId : null;
          setRoute(guardado?.route ?? null);
          setParadas((anteriores) =>
            guardado
              ? guardado.paradas
              : anteriores.length === 0
                ? anteriores
                : [],
          );
          setPendingRoutesCount(guardado?.pendingRoutesCount ?? 0);
          setOutrasRotas(guardado?.outrasRotas ?? []);
          setAtualizadoEm(guardado?.guardadoEm ?? null);
          setConfirmadoPeloBanco(false);
        }
        setError(comoErro(erro));
      } finally {
        if (chamada === ultimaChamadaRef.current) setLoading(false);
      }
    },
    [userLoading, motoristaId],
  );

  // Sem tocar em `error`/`atualizadoEm`: os dados continuam sendo os daquela
  // hora, só sem a volta a "pendente" de uma ação que o banco já aceitou.
  const aplicarAcoesEnviadas = useCallback(
    (acoes: AcaoParada[], rotaId: string | null | undefined) => {
      if (!motoristaId || acoes.length === 0) return;
      setParadas(
        (anteriores) =>
          sobreporAcoesPendentes(anteriores, acoes, rotaId).paradas,
      );
      void aplicarAcoesNaRotaGuardada(motoristaId, acoes);
    },
    [motoristaId],
  );

  const preferirRota = useCallback(
    async (rotaId: string) => {
      if (!motoristaId) return;
      // Invalida já a carga em voo: ela leu a preferida ANTERIOR e, se
      // aplicada depois desta gravação, apagaria a nova como "saiu das
      // abertas". A recarga logo abaixo é que aplica.
      ++ultimaChamadaRef.current;
      await gravarRotaPreferida(motoristaId, rotaId);
      await loadActiveRoute({ pedidoDoUsuario: true });
    },
    [motoristaId, loadActiveRoute],
  );

  return {
    route,
    paradas,
    pendingRoutesCount,
    outrasRotas,
    loading,
    error,
    atualizadoEm,
    confirmadoPeloBanco,
    loadActiveRoute,
    preferirRota,
    aplicarAcoesEnviadas,
  };
}
