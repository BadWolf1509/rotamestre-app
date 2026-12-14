/**
 * OutrasRotas - as outras rotas do motorista, abaixo da rota da vez na Início.
 *
 * Substitui o antigo selo "+N": em vez de só contar, mostra de que loja é
 * cada rota, quantas paradas tem e por onde começa. Com `onPreferir`, a
 * pendente que já pode ser feita (data de hoje, atrasada ou sem data — sem
 * data vale como hoje) ganha "Fazer esta primeiro". Sem `onPreferir` (rota
 * da vez já iniciada) a lista é só informativa.
 */

import { memo, useRef, useState } from 'react';
import { View } from 'react-native';

import type { OutraRota } from '@/context/route-status/types';
import { Button, Text } from '@/design-system';
import { formatDateBR } from '@/lib/dateUtils';
import { logger } from '@/lib/logger';
import { plural } from '@/lib/plural';

import { styles } from '../MainCard.styles';

interface OutrasRotasProps {
  rotas: OutraRota[];
  /** Dia de hoje em `AAAA-MM-DD` (`getTodayISO`). */
  hoje: string;
  /** Pode devolver a promessa da escolha: até ela acabar, novos toques são ignorados. */
  onPreferir?: (id: string) => void | Promise<void>;
}

/** Coluna `date`: compara o texto `AAAA-MM-DD`, nunca por `new Date()`. */
function podeFazerAgora(rota: OutraRota, hoje: string): boolean {
  return (
    rota.status === 'pendente' && (rota.data === null || rota.data <= hoje)
  );
}

export const OutrasRotas = memo(function OutrasRotas({
  rotas,
  hoje,
  onPreferir,
}: OutrasRotasProps) {
  // Toque duplo não pode gravar a escolha duas vezes: a ref barra o segundo
  // toque no mesmo instante; o estado desabilita o botão (padrão do
  // MainCardActive).
  const ocupadoRef = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const preferir = async (id: string) => {
    if (!onPreferir || ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(true);
    try {
      await onPreferir(id);
    } catch (error) {
      // A escolha não ficou gravada; a rota da vez continua a mesma.
      logger.warn('[OutrasRotas] Falha ao preferir a rota', error);
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  };

  if (rotas.length === 0) return null;

  return (
    <View style={styles.outrasRotasSection} testID="outras-rotas">
      <Text style={[styles.sectionLabel, styles.sectionLabelMaiusculas]}>
        Outras rotas
      </Text>
      {rotas.map((rota) => {
        const mostrarData = rota.data !== null && rota.data !== hoje;
        return (
          <View key={rota.id} style={styles.outraRotaItem}>
            <View style={styles.outraRotaCabecalho}>
              <Text style={styles.outraRotaLoja} numberOfLines={1}>
                {rota.unidade_nome}
              </Text>
              {mostrarData && (
                <Text
                  style={styles.outraRotaDetalhe}
                  testID={`outra-rota-data-${rota.id}`}
                >
                  {formatDateBR(rota.data)}
                </Text>
              )}
            </View>
            <Text style={styles.outraRotaDetalhe}>
              {plural(rota.totalParadas, 'parada', 'paradas')}
            </Text>
            {rota.primeiraParada && (
              <Text style={styles.outraRotaDetalhe} numberOfLines={1}>
                {rota.primeiraParada}
              </Text>
            )}
            {onPreferir && podeFazerAgora(rota, hoje) && (
              <Button
                title="Fazer esta primeiro"
                variant="outline"
                size="small"
                style={styles.outraRotaBotao}
                disabled={ocupado}
                onPress={() => {
                  void preferir(rota.id);
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
});
