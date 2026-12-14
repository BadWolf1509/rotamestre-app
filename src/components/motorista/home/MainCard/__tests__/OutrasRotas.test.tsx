/**
 * Testes da seção "Outras rotas" da Início do motorista.
 */

import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import type { OutraRota } from '@/context/route-status/types';
import { formatDateBR } from '@/lib/dateUtils';

import { OutrasRotas } from '../OutrasRotas';

const HOJE = '2026-12-14';

/** Qualquer data que a linha pudesse mostrar: dd/mm/aaaa ou o '-' de data inválida. */
const QUALQUER_DATA = /\d{1,2}\/\d{1,2}\/\d{4}|^-$/;

function outraRota(sobrescrever: Partial<OutraRota> = {}): OutraRota {
  return {
    id: 'r2',
    unidade_nome: 'Loja Centro',
    data: HOJE,
    status: 'pendente',
    created_at: '2026-12-14T08:00:00Z',
    totalParadas: 3,
    primeiraParada: 'Rua das Flores, 10',
    ...sobrescrever,
  };
}

describe('OutrasRotas', () => {
  it('lista vazia não desenha nada', () => {
    const { toJSON } = render(<OutrasRotas rotas={[]} hoje={HOJE} />);
    expect(toJSON()).toBeNull();
  });

  it('mostra o cabeçalho, a loja, o total de paradas e a primeira parada', () => {
    const { getByText } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    expect(getByText('Loja Centro')).toBeTruthy();
    expect(getByText('3 paradas')).toBeTruthy();
    expect(getByText('Rua das Flores, 10')).toBeTruthy();
  });

  it('o cabeçalho é a frase "Outras rotas", exibida em maiúsculas pelo estilo', () => {
    const { getByText } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    const cabecalho = getByText('Outras rotas');
    expect(StyleSheet.flatten(cabecalho.props.style).textTransform).toBe(
      'uppercase',
    );
  });

  it('uma parada sai no singular', () => {
    const { getByText } = render(
      <OutrasRotas rotas={[outraRota({ totalParadas: 1 })]} hoje={HOJE} />,
    );
    expect(getByText('1 parada')).toBeTruthy();
  });

  it('sem primeira parada, não desenha o endereço', () => {
    const { queryByText } = render(
      <OutrasRotas rotas={[outraRota({ primeiraParada: null })]} hoje={HOJE} />,
    );
    expect(queryByText('Rua das Flores, 10')).toBeNull();
  });

  it('rota de hoje não mostra data', () => {
    const { queryByText, queryByTestId } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    expect(queryByTestId('outra-rota-data-r2')).toBeNull();
    expect(queryByText(QUALQUER_DATA)).toBeNull();
  });

  it('rota sem data (vale como hoje) não mostra data', () => {
    const { queryByText, queryByTestId } = render(
      <OutrasRotas rotas={[outraRota({ data: null })]} hoje={HOJE} />,
    );
    expect(queryByTestId('outra-rota-data-r2')).toBeNull();
    expect(queryByText(QUALQUER_DATA)).toBeNull();
  });

  it('rota de outro dia mostra a data formatada por formatDateBR', () => {
    const { getByTestId } = render(
      <OutrasRotas rotas={[outraRota({ data: '2026-12-16' })]} hoje={HOJE} />,
    );
    expect(getByTestId('outra-rota-data-r2').props.children).toBe(
      formatDateBR('2026-12-16'),
    );
  });

  it('sem onPreferir, nenhum botão', () => {
    const { queryByText } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    expect(queryByText('Fazer esta primeiro')).toBeNull();
  });

  it('pendente de hoje com onPreferir mostra o botão, e tocar chama onPreferir(id)', async () => {
    const onPreferir = jest.fn();
    const { getByText } = render(
      <OutrasRotas
        rotas={[outraRota({ id: 'r9' })]}
        hoje={HOJE}
        onPreferir={onPreferir}
      />,
    );
    await act(async () => {
      fireEvent.press(getByText('Fazer esta primeiro'));
    });
    expect(onPreferir).toHaveBeenCalledWith('r9');
  });

  it('toque duplo: enquanto a escolha está em andamento, só a primeira chama onPreferir', async () => {
    let concluir: () => void = () => undefined;
    const onPreferir = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          concluir = resolve;
        }),
    );
    const { getByText } = render(
      <OutrasRotas
        rotas={[outraRota({ id: 'r9' })]}
        hoje={HOJE}
        onPreferir={onPreferir}
      />,
    );

    fireEvent.press(getByText('Fazer esta primeiro'));
    fireEvent.press(getByText('Fazer esta primeiro'));
    expect(onPreferir).toHaveBeenCalledTimes(1);

    await act(async () => {
      concluir();
    });
    fireEvent.press(getByText('Fazer esta primeiro'));
    expect(onPreferir).toHaveBeenCalledTimes(2);
  });

  it('pendente sem data e pendente atrasada também mostram o botão', () => {
    const { getAllByText } = render(
      <OutrasRotas
        rotas={[
          outraRota({ id: 'a', data: null }),
          outraRota({ id: 'b', data: '2026-12-10' }),
        ]}
        hoje={HOJE}
        onPreferir={jest.fn()}
      />,
    );
    expect(getAllByText('Fazer esta primeiro')).toHaveLength(2);
  });

  it('pendente de dia futuro não mostra o botão', () => {
    const { queryByText } = render(
      <OutrasRotas
        rotas={[outraRota({ data: '2026-12-15' })]}
        hoje={HOJE}
        onPreferir={jest.fn()}
      />,
    );
    expect(queryByText('Fazer esta primeiro')).toBeNull();
  });

  it('rota em andamento não mostra o botão', () => {
    const { queryByText } = render(
      <OutrasRotas
        rotas={[outraRota({ status: 'em_andamento' })]}
        hoje={HOJE}
        onPreferir={jest.fn()}
      />,
    );
    expect(queryByText('Fazer esta primeiro')).toBeNull();
  });
});
