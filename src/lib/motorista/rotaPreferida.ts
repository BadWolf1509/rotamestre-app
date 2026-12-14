/**
 * Rota que o motorista escolheu fazer primeiro ("Fazer esta primeiro"),
 * guardada no aparelho — sobrevive ao Android recriar a Activity.
 *
 * Uma vaga só, com o dono gravado, como `rotaGuardada.ts`: a preferência da
 * conta A nunca vale para a B. Apagada no logout (`CHAVES_DA_CONTA` em
 * `src/lib/auth/limparEstadoLocal.ts`) e preservada pelo "Limpar Cache"
 * (`src/lib/limpezaDeCache.ts`): é escolha do motorista, não cache.
 *
 * Fora do logout, quem a limpa é a carga da rota ativa (`useLoadActiveRoute`),
 * e só com resposta do banco dizendo que ela saiu das pendentes — nunca por
 * falha de rede nem pelo retrato guardado — e por `apagarRotaPreferidaSeFor`,
 * que confere o registro antes: uma escolha nova feita no meio fica.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { lerJsonParaExibir } from '../leituraLocal';
import { logger } from '../logger';
import { criarSerie } from '../serie';

export const CHAVE_ROTA_PREFERIDA = '@rotamestre:rota_preferida';

interface Registro {
  userId: string;
  rotaId: string;
}

// Escritas em série (`serie.ts`): o "confere e apaga" não pode intercalar com
// uma gravação nova e apagá-la.
const emSerie = criarSerie();

/** Preferida de `userId`; null se não há, se é de outra conta ou ilegível. */
export async function lerRotaPreferida(userId: string): Promise<string | null> {
  const registro = await lerJsonParaExibir<Registro | null>(
    CHAVE_ROTA_PREFERIDA,
    null,
    '[RouteStatus] Falha ao ler a rota preferida',
  );
  return registro?.userId === userId && typeof registro.rotaId === 'string'
    ? registro.rotaId
    : null;
}

/** Grava a preferida de `userId`; `null` apaga. Não lança (só avisa). */
export function gravarRotaPreferida(
  userId: string,
  rotaId: string | null,
): Promise<void> {
  return emSerie(async () => {
    try {
      if (rotaId === null) {
        await AsyncStorage.removeItem(CHAVE_ROTA_PREFERIDA);
        return;
      }
      const registro: Registro = { userId, rotaId };
      await AsyncStorage.setItem(
        CHAVE_ROTA_PREFERIDA,
        JSON.stringify(registro),
      );
    } catch (error) {
      // Não crítico: sem a preferência, vale a regra da rota mais antiga.
      logger.warn('[RouteStatus] Falha ao gravar a rota preferida', error);
    }
  });
}

/**
 * Apaga a preferida só se o registro gravado ainda for `{ userId, rotaId }`.
 * Outra rota escolhida no meio, ou registro de outra conta, fica. Não lança.
 */
export function apagarRotaPreferidaSeFor(
  userId: string,
  rotaId: string,
): Promise<void> {
  return emSerie(async () => {
    try {
      const bruto = await AsyncStorage.getItem(CHAVE_ROTA_PREFERIDA);
      if (!bruto) return;
      const registro = JSON.parse(bruto) as Partial<Registro> | null;
      if (registro?.userId !== userId || registro.rotaId !== rotaId) return;
      await AsyncStorage.removeItem(CHAVE_ROTA_PREFERIDA);
    } catch (error) {
      // Não crítico: a preferida que ficou é ignorada pela seleção se a rota
      // não estiver entre as pendentes, e a próxima carga tenta de novo.
      logger.warn('[RouteStatus] Falha ao apagar a rota preferida', error);
    }
  });
}
