/**
 * RouteStatus types and interfaces
 */

import type { MotivoSkip } from '@/constants/skipReasons';
import type { RastreamentoSegundoPlano } from '@/hooks/route-status/useGarantirRastreamentoDaRota';
import type {
  DescarteDeAcao,
  DestinoDaAcao,
} from '@/lib/motorista/filaAcoesParada';
import type { AvisoDeRastreamento } from '@/services/unifiedLocationTracking';

export type RouteStatus =
  | 'no-route'
  | 'pending'
  | 'active'
  | 'last-stop'
  | 'ready-to-complete'
  | 'completed';

export interface RouteData {
  id: string;
  /** Unidade proprietaria da rota; fonte autoritativa para dados tenant-scoped. */
  unidade_id: string;
  status: string;
  unidade_nome: string;
  distancia_total?: number;
  tempo_total?: number;
  polyline?: string | null;
  iniciada_em?: string;
  concluida_em?: string;
  data?: string;
  created_at?: string;
}

export interface ParadaData {
  id: string;
  endereco: string;
  ordem: number;
  status: string;
  tipo: string;
  latitude: number;
  longitude: number;
  destinatario?: string;
  telefone?: string;
  observacoes?: string;
  /** Texto do motorista ao pular (Migration 73); separado da instrução do gestor. */
  observacao_pulo?: string | null;
  motivo_skip?: MotivoSkip;
  foto_url?: string | null;
  /** false = checkpoint de partida/chegada, true/undefined = entrega real */
  is_checkpoint?: boolean;
  /** Timestamp quando a parada foi concluída */
  concluida_em?: string;
  /** Mantido por gatilho no banco; usado para preservar a identidade na recarga */
  updated_at?: string;
}

/**
 * Resumo de uma rota aberta do motorista que NÃO é a do cartão (pode ser de
 * outra loja). Contagem e 1ª parada consideram só paradas reais pendentes.
 */
export interface OutraRota {
  id: string;
  unidade_nome: string;
  /** Coluna `date` (texto AAAA-MM-DD); nula conta como hoje na preferência. */
  data: string | null;
  status: 'pendente' | 'em_andamento';
  created_at: string;
  totalParadas: number;
  /** Endereço da parada pendente de menor `ordem`; null sem nenhuma. */
  primeiraParada: string | null;
}

/** Dados retornados pela query de rotas do Supabase */
export interface RotaQueryRow {
  id: string;
  unidade_id: string;
  status: string;
  distancia_total: number | null;
  tempo_total: number | null;
  polyline: string | null;
  iniciada_em: string | null;
  concluida_em: string | null;
  created_at: string;
  data: string | null;
  // Supabase returns related tables as single object or array depending on relation type
  unidades: { nome: string } | { nome: string }[] | null;
}

export interface RouteStatusContextData {
  routeStatus: RouteStatus;
  route: RouteData | null;
  paradas: ParadaData[];
  currentStop: ParadaData | null;
  nextStop: ParadaData | null;
  progress: {
    completed: number;
    total: number;
    percentage: number;
  };
  /** Quantidade de outras rotas pendentes (além da atual) */
  pendingRoutesCount: number;
  /** Outras rotas abertas do motorista (podem ser de outra loja), para ele escolher a próxima. */
  outrasRotas: OutraRota[];
  /** Marca a rota como a preferida do motorista e recarrega a ativa. */
  preferirRota: (rotaId: string) => Promise<void>;
  /** Só na carga inicial; recargas são silenciosas. */
  loading: boolean;
  /**
   * Erro da última recarga. Com ele, `route`/`paradas` são os de
   * `atualizadoEm` (preservados), nunca apagados por falha de rede.
   */
  error: Error | null;
  /** Epoch (ms) da última carga bem-sucedida; null se nunca carregou. */
  atualizadoEm: number | null;
  refreshRoute: () => Promise<void>;
  /** Devolve o aviso do rastreamento, se houver, para a tela mostrar. */
  startRoute: () => Promise<AvisoDeRastreamento | null>;
  /**
   * `'na_fila'`: sem rede, a ação ficou guardada no aparelho e sobe sozinha
   * (`src/lib/motorista/filaAcoesParada.ts`). `void` só para mocks antigos.
   */
  completeStop: (
    paradaId: string,
    fotoUrl?: string,
  ) => Promise<DestinoDaAcao | void>;
  skipStop: (
    paradaId: string,
    motivo: MotivoSkip,
    observacoes?: string,
  ) => Promise<DestinoDaAcao | void>;
  /** Paradas resolvidas no aparelho que ainda não chegaram ao banco. */
  paradasComEnvioPendente?: ReadonlySet<string>;
  /** Ações da fila descartadas por conflito (parada removida, rota mudou). */
  avisosDeEnvio?: DescarteDeAcao[];
  dispensarAvisosDeEnvio?: () => Promise<void>;
  /**
   * Ações de OUTRA conta guardadas neste aparelho (sobem quando ela entrar).
   * Só o número: nada da outra pessoa chega à tela. 0 depois de dispensado.
   */
  acoesDeOutraConta?: number;
  dispensarAvisoOutraConta?: () => void;
  completeRoute: () => Promise<void>;
  /**
   * Rastreamento em segundo plano da rota em andamento, religado na abertura e
   * na volta ao primeiro plano. Opcional para os mocks de teste que montam o
   * contexto à mão.
   */
  rastreamentoSegundoPlano?: RastreamentoSegundoPlano;
}
