/**
 * Estado da janela "Confirmar local" de um formulário de parada e o que
 * acontece ao confirmar: o formulário é atualizado ANTES de gravar na memória
 * de locais da loja, e a falha da gravação (já logada dentro de
 * `guardarLocalConfirmado`) nunca desfaz o que o gestor acabou de confirmar.
 */

import { useCallback, useState } from 'react';

import { guardarLocalConfirmado } from '@/lib/locais/locaisConfirmados';
import type { PrecisaoDoLocal } from '@/lib/locais/localDaParada';
import type { Coordenadas } from '@/types/endereco';

export interface UseLocalDaParadaParams {
  unidadeId: string | null;
  setValue: (
    campo: 'latitude' | 'longitude' | 'precisao',
    valor: number | PrecisaoDoLocal | undefined,
  ) => void;
  clearErrors: (campo: 'endereco') => void;
}

export function useLocalDaParada({
  unidadeId,
  setValue,
  clearErrors,
}: UseLocalDaParadaParams) {
  const [janelaAberta, setJanelaAberta] = useState(false);

  const abrirJanela = useCallback(() => setJanelaAberta(true), []);
  const fecharJanela = useCallback(() => setJanelaAberta(false), []);

  const confirmar = useCallback(
    async (endereco: string, ponto: Coordenadas) => {
      setValue('latitude', ponto.latitude);
      setValue('longitude', ponto.longitude);
      setValue('precisao', 'confirmada');
      // O erro do schema mora em `endereco`, mas a causa são lat/lng: ver
      // "Erro cruzado em form" no CLAUDE.md.
      clearErrors('endereco');
      setJanelaAberta(false);
      if (unidadeId) await guardarLocalConfirmado(unidadeId, endereco, ponto);
    },
    [unidadeId, setValue, clearErrors],
  );

  return { janelaAberta, abrirJanela, fecharJanela, confirmar };
}
