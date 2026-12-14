/**
 * Rota que o motorista escolheu fazer primeiro ("Fazer esta primeiro"),
 * guardada no aparelho — sobrevive ao Android recriar a Activity.
 *
 * Uma vaga só, com o dono gravado, como `rotaGuardada.ts`: a preferência da
 * conta A nunca vale para a B. Quem a limpa é a carga da rota ativa
 * (`useLoadActiveRoute`), e só com resposta do banco dizendo que ela saiu das
 * pendentes — nunca por falha de rede nem pelo retrato guardado.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { lerJsonParaExibir } from '../leituraLocal';
import { logger } from '../logger';

export const CHAVE_ROTA_PREFERIDA = '@rotamestre:rota_preferida';

interface Registro {
  userId: string;
  rotaId: string;
}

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
export async function gravarRotaPreferida(
  userId: string,
  rotaId: string | null,
): Promise<void> {
  try {
    if (rotaId === null) {
      await AsyncStorage.removeItem(CHAVE_ROTA_PREFERIDA);
      return;
    }
    const registro: Registro = { userId, rotaId };
    await AsyncStorage.setItem(CHAVE_ROTA_PREFERIDA, JSON.stringify(registro));
  } catch (error) {
    // Não crítico: sem a preferência, vale a regra da rota mais antiga.
    logger.warn('[RouteStatus] Falha ao gravar a rota preferida', error);
  }
}
