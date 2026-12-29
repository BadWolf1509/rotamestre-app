/**
 * Aviso de uso de bateria "Restrito" (`RUN_ANY_IN_BACKGROUND: ignore`).
 *
 * Com a restrição, o Android descarta o push com o app fora da tela e, durante
 * a rota, mata o serviço de localização (ver `src/lib/restricaoSegundoPlano.ts`).
 * Por isso confere com ou sem rota: quem espera a próxima é justamente quem
 * depende do push (28/12/2026: rota nova e lembrete não apareceram no moto g15).
 *
 * Confere na montagem e a cada volta ao primeiro plano — é assim que o aviso
 * some quando o motorista volta das configurações já sem a restrição, e
 * reaparece se ela voltar sozinha.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import {
  abrirUsoDeBateriaDoApp,
  appComSegundoPlanoRestrito,
} from '@/lib/restricaoSegundoPlano';

interface Opcoes {
  /** Com rota em andamento a restrição corta também a localização. */
  rotaEmAndamento: boolean;
}

export interface BateriaRestrita {
  avisoVisivel: boolean;
  abrirConfiguracoes: () => Promise<void>;
  dispensar: () => void;
}

type Momento = 'em-rota' | 'sem-rota';

export function useBateriaRestrita({
  rotaEmAndamento,
}: Opcoes): BateriaRestrita {
  const momento: Momento = rotaEmAndamento ? 'em-rota' : 'sem-rota';
  const [restrito, setRestrito] = useState(false);
  // Dispensar vale enquanto a tela vive: sem isto, cada volta ao primeiro
  // plano (bloquear/desbloquear a tela já conta) reabriria o aviso. Guarda o
  // momento: "Agora não" antes da rota não cala o aviso da rota, que é outro.
  const [dispensadoEm, setDispensadoEm] = useState<Momento | null>(null);

  const verificar = useCallback(() => {
    const agoraRestrito = appComSegundoPlanoRestrito();
    setRestrito(agoraRestrito);
    // Restrição tirada e posta de novo é outro episódio: volta a avisar.
    if (!agoraRestrito) setDispensadoEm(null);
  }, []);

  useEffect(() => {
    verificar();
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') verificar();
    });
    return () => assinatura.remove();
  }, [momento, verificar]);

  const dispensar = useCallback(() => setDispensadoEm(momento), [momento]);

  const avisoVisivel = restrito && dispensadoEm !== momento;

  return useMemo(
    () => ({
      avisoVisivel,
      abrirConfiguracoes: abrirUsoDeBateriaDoApp,
      dispensar,
    }),
    [avisoVisivel, dispensar],
  );
}
