/**
 * Testes da seção "Outras rotas" da Início do motorista.
 */

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import type { OutraRota } from '@/context/route-status/types';
import { formatDateBR } from '@/lib/dateUtils';

import { OutrasRotas } from '../OutrasRotas';

const HOJE = '2026-12-14';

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
    expect(getByText('OUTRAS ROTAS')).toBeTruthy();
    expect(getByText('Loja Centro')).toBeTruthy();
    expect(getByText('3 paradas')).toBeTruthy();
    expect(getByText('Rua das Flores, 10')).toBeTruthy();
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
    const { queryByText } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    expect(queryByText(formatDateBR(HOJE))).toBeNull();
  });

  it('rota sem data (vale como hoje) não mostra data', () => {
    const { queryByText } = render(
      <OutrasRotas rotas={[outraRota({ data: null })]} hoje={HOJE} />,
    );
    expect(queryByText('-')).toBeNull();
  });

  it('rota de outro dia mostra a data formatada por formatDateBR', () => {
    const { getByText } = render(
      <OutrasRotas rotas={[outraRota({ data: '2026-12-16' })]} hoje={HOJE} />,
    );
    expect(getByText(formatDateBR('2026-12-16'))).toBeTruthy();
  });

  it('sem onPreferir, nenhum botão', () => {
    const { queryByText } = render(
      <OutrasRotas rotas={[outraRota()]} hoje={HOJE} />,
    );
    expect(queryByText('Fazer esta primeiro')).toBeNull();
  });

  it('pendente de hoje com onPreferir mostra o botão, e tocar chama onPreferir(id)', () => {
    const onPreferir = jest.fn();
    const { getByText } = render(
      <OutrasRotas
        rotas={[outraRota({ id: 'r9' })]}
        hoje={HOJE}
        onPreferir={onPreferir}
      />,
    );
    fireEvent.press(getByText('Fazer esta primeiro'));
    expect(onPreferir).toHaveBeenCalledWith('r9');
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
