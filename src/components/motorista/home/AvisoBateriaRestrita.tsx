/**
 * Aviso de que o uso de bateria "Restrito" corta as notificações (sempre) e o
 * acompanhamento da rota (com ela em andamento) quando o app sai da tela.
 * Dispensável e nunca modal, no padrão do
 * `AvisoRastreamentoSegundoPlano`. O botão abre a tela de bateria do próprio
 * app — ver `src/lib/restricaoSegundoPlano.ts`.
 */

import { Alert as AlertInline } from '@/components/Alert';
import { useRouteStatus } from '@/context/RouteStatusContext';
import { useBateriaRestrita } from '@/hooks/motorista/useBateriaRestrita';

export function AvisoBateriaRestrita() {
  const { route } = useRouteStatus();
  const rotaEmAndamento = route?.status === 'em_andamento';
  const aviso = useBateriaRestrita({ rotaEmAndamento });
  if (!aviso.avisoVisivel) return null;

  return (
    <AlertInline
      type="warning"
      title={
        rotaEmAndamento
          ? 'Bateria restrita: o acompanhamento vai parar'
          : 'Bateria restrita: você pode não receber avisos'
      }
      message={`${
        rotaEmAndamento
          ? 'Com o app fora da tela, o Android corta a localização e as notificações.'
          : 'Com o app fechado, o Android pode bloquear os avisos de rota nova e os lembretes.'
      } Na tela que abrir, ative “Permitir o uso em segundo plano” (ou escolha “Sem restrições”).`}
      actionLabel="Ajustar bateria"
      onAction={() => {
        void aviso.abrirConfiguracoes();
      }}
      closeLabel="Agora não"
      onClose={aviso.dispensar}
      testID="aviso-bateria-restrita"
    />
  );
}
