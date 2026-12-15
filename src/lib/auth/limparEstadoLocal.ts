/**
 * Limpa do aparelho o estado que pertence à conta que está saindo.
 *
 * POR QUE UMA LISTA DO QUE APAGAR (e não "apaga tudo menos X"): o AsyncStorage
 * também guarda o que NÃO pode sumir num logout — a fila de fotos offline
 * (comprovante de entrega que ainda não subiu), limites anti-abuso do login,
 * preferências do aparelho (tema, "Navegar com", onboarding visto) e o
 * contexto do rastreamento. Uma chave nova esquecida aqui só sobrevive ao
 * logout; uma chave nova esquecida numa allowlist seria apagada sem aviso.
 *
 * CONTEXTO DO RASTREAMENTO (`@rotamestre:tracking_context`, PR #629): segue
 * FORA desta lista, e quem o apaga é o `stopBackgroundTracking`, que o
 * `authService.signOut` chama ANTES de chegar aqui, junto com a parada da
 * task. Revisão (24/10/2026): a regra "não pode sumir" valia para esta
 * varredura de chaves, não para o logout. Apagar o contexto SEM parar a task
 * deixaria uma task viva sem contexto, e parar a task SEM apagar o contexto
 * a deixaria religável por quem entrasse depois; o serviço é o único que faz
 * as duas coisas juntas, e quem tem rota em andamento é religado na próxima
 * abertura pelo `useGarantirRastreamentoDaRota`. Pôr a chave aqui duplicaria
 * esse conhecimento e faria a limpeza correr sem a parada.
 *
 * Os nomes são conferidos contra o código por
 * `__tests__/limparEstadoLocal.chaves.test.ts`: renomear uma chave na origem
 * sem atualizar aqui quebra o teste.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import { clearAllCache } from '../cache';
import { lerJsonParaGravar } from '../leituraLocal';
import { logger } from '../logger';
import { invalidarPosicoesEmVoo } from '../motorista/filaPosicoes';
import { limparCacheOtimizacao } from '../route-optimization/cache';

/** Chaves exatas com dado da conta. */
export const CHAVES_DA_CONTA = [
  '@rotamestre:unidade_ativa', // src/hooks/useUnidadeAtiva.ts
  '@rotamestre:conclusao_em_voo', // src/lib/motorista/conclusaoEmVoo.ts
  '@rotamestre:rascunho_incidente', // src/lib/motorista/rascunhoIncidente.ts
  '@rotamestre:offline_data', // chave legada (sem escritor desde 11/2026): fica para limpar instalações antigas
  '@rotamestre:ultimo_usuario', // src/lib/auth/ultimoUsuario.ts
  '@rotamestre:perfil_conhecido', // src/lib/auth/perfilConhecido.ts
  '@rotamestre:rota_guardada', // src/lib/motorista/rotaGuardada.ts
  '@rotamestre:rota_preferida', // src/lib/motorista/rotaPreferida.ts
  '@rotamestre:fila_posicoes', // src/lib/motorista/filaPosicoes.ts
] as const;

/** Prefixos de chaves com dado da conta. */
export const PREFIXOS_DA_CONTA = [
  'gestao_rotas_cache_', // src/hooks/gestao-rotas/useRotasCache.ts
  'route_cache_', // src/hooks/useRouteDirections.ts
  '@timeline_last_seen_', // src/hooks/useTimelineLastSeen.ts
  '@rotamestre:periodo:', // src/hooks/usePeriodoLembrado.ts
] as const;

export async function limparEstadoLocalDoUsuario(): Promise<void> {
  invalidarPosicoesEmVoo(); // insert de GPS em voo não regrava a fila depois
  // Caches com camada em memória: só as funções do próprio módulo zeram o Map.
  // `clearAllCache` cobre as chaves `@cache_*` e já engole a própria falha.
  await clearAllCache();
  try {
    await limparCacheOtimizacao();
  } catch (error) {
    logger.warn('[Logout] Falha ao limpar cache de otimização', error);
  }

  try {
    const chaves = await AsyncStorage.getAllKeys();
    const apagar = chaves.filter(
      (k) =>
        (CHAVES_DA_CONTA as readonly string[]).includes(k) ||
        PREFIXOS_DA_CONTA.some((p) => k.startsWith(p)),
    );
    if (apagar.length > 0) await AsyncStorage.multiRemove(apagar);
  } catch (error) {
    // Não crítico para o logout em si: a sessão já saiu. Fica registrado.
    logger.warn('[Logout] Falha ao limpar estado local da conta', error);
  }
}

// ---------------------------------------------------------------------------
// Exclusão de conta
// ---------------------------------------------------------------------------

const CHAVE_FILA_ACOES = '@rotamestre:fila_acoes_parada'; // src/lib/motorista/filaAcoesParada.ts
const CHAVE_DESCARTES_ACOES = '@rotamestre:fila_acoes_parada_descartes'; // idem
const CHAVE_INDICE_FOTOS = '@rotamestre:offline_photos_index'; // src/lib/offline.ts
const CHAVE_FILA_INCIDENTES = '@rotamestre:fila_incidentes'; // src/lib/motorista/filaIncidentes.ts
const CHAVE_DESCARTES_INCIDENTES = '@rotamestre:fila_incidentes_descartes'; // idem

/**
 * Chaves que misturam pendências de várias contas (a exclusão tira só as de
 * quem sai). Conferidas contra a origem por `limparEstadoLocal.chaves.test.ts`.
 */
export const CHAVES_PENDENCIAS_POR_CONTA = [
  CHAVE_FILA_ACOES,
  CHAVE_DESCARTES_ACOES,
  CHAVE_INDICE_FOTOS,
  CHAVE_FILA_INCIDENTES,
  CHAVE_DESCARTES_INCIDENTES,
] as const;

type ComDono = { motoristaId?: string };
type FotoComDono = { userId?: string; semDono?: boolean; localPath?: string };
type IncidenteComDono = ComDono & { fotoLocal?: string };

/**
 * Excluir a conta apaga tudo do aparelho, MENOS as pendências de OUTRAS
 * contas: concluir/pular feitos sem rede (e seus avisos), as fotos de
 * comprovante que ainda não subiram e os incidentes reportados sem rede (e
 * seus avisos). Elas sobem quando a dona entrar; um
 * `AsyncStorage.clear()` cru as perderia sem aviso.
 *
 * Fotos: as de quem sai são apagadas de vez — índice E arquivo (a conta não
 * existe mais; o comprovante não tem para onde subir). Ficam as de outra
 * conta, as `semDono` e as legadas sem dono gravado: estas, como em
 * `fotoEDe` (`src/lib/offline.ts`), podem ser de qualquer um.
 *
 * `usuarioId` null (a sessão não respondeu a tempo): não dá para saber o que
 * é de quem sai, então TODAS as pendências ficam — sobra lixo, não se perde
 * comprovante alheio.
 *
 * POR QUE GUARDAR E REGRAVAR (e não apagar chave a chave): o resto do
 * aparelho deve mesmo sumir numa exclusão; só estas chaves misturam
 * dados de várias contas, e é só delas que se tira o que é de quem sai.
 */
export async function limparAparelhoAoExcluirConta(
  usuarioId: string | null,
): Promise<void> {
  invalidarPosicoesEmVoo(); // insert de GPS em voo não regrava a fila depois
  const ilegiveis: string[] = [];
  // null = a leitura FALHOU (OFF-4): a chave pode estar inteira, com
  // pendências de outras contas. Ela não é apagada nem regravada.
  const lerLista = async <T>(chave: string): Promise<T[] | null> => {
    try {
      return await lerJsonParaGravar<T[]>(chave, []);
    } catch (error) {
      logger.warn('[ExcluirConta] Falha ao ler pendências do aparelho', error);
      ilegiveis.push(chave);
      return null;
    }
  };
  const deQuemSai = (dono: string | undefined) =>
    usuarioId !== null && dono === usuarioId;

  const acoes = (await lerLista<ComDono>(CHAVE_FILA_ACOES))?.filter(
    (a) => !deQuemSai(a.motoristaId),
  );
  const descartes = (
    await lerLista<{ acao?: ComDono }>(CHAVE_DESCARTES_ACOES)
  )?.filter((d) => !deQuemSai(d.acao?.motoristaId));
  const todasAsFotos = await lerLista<FotoComDono>(CHAVE_INDICE_FOTOS);
  const fotos = todasAsFotos?.filter((f) => !deQuemSai(f.userId));
  const fotosDeQuemSai = todasAsFotos?.filter((f) => deQuemSai(f.userId)) ?? [];
  const todosIncidentes = await lerLista<IncidenteComDono>(
    CHAVE_FILA_INCIDENTES,
  );
  const incidentes = todosIncidentes?.filter((i) => !deQuemSai(i.motoristaId));
  const fotosDeIncidenteDeQuemSai = (todosIncidentes ?? [])
    .filter((i) => deQuemSai(i.motoristaId))
    .map((i) => i.fotoLocal);
  const descartesIncidentes = (
    await lerLista<{ incidente?: IncidenteComDono }>(CHAVE_DESCARTES_INCIDENTES)
  )?.filter((d) => !deQuemSai(d.incidente?.motoristaId));

  // Com uma chave ilegível, apaga todas as OUTRAS (multiRemove) em vez do
  // `clear()`. Alternativa descartada: lançar antes de limpar — a conta já
  // foi excluída no servidor, e o erro quebraria o fluxo de sucesso deixando
  // no aparelho tudo da conta excluída. Sem nem listar as chaves, não apaga
  // nada: sobra lixo, não se perde comprovante alheio.
  if (ilegiveis.length === 0) {
    await AsyncStorage.clear();
  } else {
    try {
      const todas = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(
        todas.filter((k) => !ilegiveis.includes(k)),
      );
    } catch (error) {
      logger.warn('[ExcluirConta] Falha ao limpar o aparelho', error);
      return;
    }
  }

  const guardar: [string, unknown[] | undefined][] = [
    [CHAVE_FILA_ACOES, acoes],
    [CHAVE_DESCARTES_ACOES, descartes],
    [CHAVE_INDICE_FOTOS, fotos],
    [CHAVE_FILA_INCIDENTES, incidentes],
    [CHAVE_DESCARTES_INCIDENTES, descartesIncidentes],
  ];
  for (const [chave, lista] of guardar) {
    if (lista && lista.length > 0) {
      await AsyncStorage.setItem(chave, JSON.stringify(lista));
    }
  }

  if (Platform.OS === 'web') return; // web não guarda arquivo de foto
  const arquivos = [
    ...fotosDeQuemSai.map((f) => f.localPath),
    ...fotosDeIncidenteDeQuemSai,
  ];
  for (const caminho of arquivos) {
    if (!caminho) continue;
    try {
      await FileSystem.deleteAsync(caminho, { idempotent: true });
    } catch (error) {
      // Não crítico: a conta já foi excluída; sobra um arquivo órfão.
      logger.warn('[ExcluirConta] Falha ao apagar foto local', error);
    }
  }
}
