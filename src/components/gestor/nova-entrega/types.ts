/**
 * Tipos compartilhados para os componentes de Nova Entrega
 */

import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import { GoogleDirectionsLeg } from '@/types/google-directions';

export type MotoristaResumo = {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  rotaEmAndamento?: boolean;
  rotasPendentes?: number;
  paradasPendentes?: number;
  /** `true` só quando `usuarios.ultimo_login` é null (nunca fez login). */
  nuncaEntrou?: boolean;
  /** Rotas em aberto em OUTRA loja no dia da rota; ausente = ainda não consultado. */
  rotasEmOutraLoja?: number;
};

export interface ParadaFormData {
  endereco: string;
  tipo: 'entrega' | 'retirada';
  destinatario: string;
  telefone: string;
  observacoes?: string;
}

export interface ParadaFormDataWithCoords extends ParadaFormData {
  latitude?: number;
  longitude?: number;
  /** Ausente = parada sem precisão conhecida (ex.: em edição): não exige nada. */
  precisao?: PrecisaoDoLocal;
}

export interface Parada extends ParadaFormData {
  id: string;
  latitude?: number;
  longitude?: number;
  ordem: number;
  vinculo_parada_id?: string;
}

export interface RotaOtimizadaState {
  distancia_total_metros: number;
  duracao_total_segundos: number;
  /**
   * NÃO é um trecho por parada: com paradas no mesmo ponto, é um por visita
   * (`agruparParadasEmVisitas`), e na otimização com vínculo vem vazio.
   * Nenhuma tela lê hoje; quem passar a ler precisa casar pelos pontos.
   */
  legs: GoogleDirectionsLeg[];
  polyline?: string;
  isEstimated?: boolean;
  /**
   * Distância (km) da ordem em que as paradas estavam ANTES da otimização.
   * null quando o cálculo falhou — o ganho fica desconhecido, mas a
   * otimização acontece normalmente.
   */
  distanciaAntesKm?: number | null;
}

export interface EnderecoUnidade {
  latitude: number;
  longitude: number;
  endereco: string;
}

export interface DistanciaManualReal {
  metros: number;
  segundos: number;
  isEstimated?: boolean;
  polyline?: string;
}

interface SanidadeGeografica {
  maiorDistanciaKm: number;
  paradasDistantes: Parada[];
  requerConfirmacao: boolean;
}

export interface RouteDraftValidation {
  valido: boolean;
  erros: string[];
  avisos: string[];
  sanidadeGeografica: SanidadeGeografica;
}

export interface ParadasStatus {
  texto: string;
  cor: 'default' | 'warning' | 'error';
  icone: 'warning' | 'alert-circle' | null;
}
