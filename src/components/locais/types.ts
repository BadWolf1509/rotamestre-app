import type { Coordenadas } from '@/types/endereco';

export interface ConfirmarLocalModalProps {
  visivel: boolean;
  /** Endereço mostrado acima do mapa, para o gestor saber onde está. */
  endereco: string;
  /** Onde o mapa abre centrado (zoom 17). */
  inicial: Coordenadas;
  /** Recebe o centro do mapa no momento do toque em "Confirmar local". */
  onConfirmar: (ponto: Coordenadas) => void;
  onCancelar: () => void;
}

/** Zoom de rua: a porta da casa fica distinguível da casa vizinha. */
export const ZOOM_CONFIRMAR_LOCAL = 17;
