/**
 * @jest-environment ./jest.ambiente-jsdom.js
 */

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { pontosDaUnidade } from '@/components/map/pontosDaUnidade';
import { diagnosticoDoErroMapa } from '@/lib/maplibreDiagnostico';
import { montarPinosPorLocal } from '@/lib/motorista/pinosPorLocal';
import type { ParadaMapItem } from '@/types/parada-map';

import { MapaEsquematicoWeb } from '../MapaEsquematicoWeb';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

const PARADAS: ParadaMapItem[] = [
  {
    id: 'sede-ini',
    ordem: 0,
    endereco: 'Av. Principal, 100 - Cabedelo',
    latitude: -7.06699,
    longitude: -34.84979,
    status: 'concluida',
    is_checkpoint: false,
  },
  {
    id: 'p1',
    ordem: 1,
    endereco: 'Rua A, 10 - João Pessoa',
    latitude: -7.1188,
    longitude: -34.8506,
    status: 'em_andamento',
    tipo: 'entrega',
    is_checkpoint: true,
  },
  {
    id: 'p2',
    ordem: 2,
    endereco: 'Rua B, 20 - João Pessoa',
    latitude: -7.1417,
    longitude: -34.8244,
    status: 'pendente',
    tipo: 'retirada',
    is_checkpoint: true,
  },
];

const PONTOS_UNIDADE = pontosDaUnidade(
  PARADAS.filter((p) => p.is_checkpoint === false),
);
const PINOS = montarPinosPorLocal(
  PARADAS.filter((p) => p.is_checkpoint !== false),
);

describe('MapaEsquematicoWeb', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('renderiza diagnóstico, ações externas, SVG esquemático e posição do motorista', () => {
    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    const onRetry = jest.fn();

    const { getByTestId, getByText, getByLabelText } = render(
      <MapaEsquematicoWeb
        diagnostico={diagnosticoDoErroMapa('webgl2_indisponivel')}
        onRetry={onRetry}
        paradasComCoord={PARADAS}
        pontosUnidade={PONTOS_UNIDADE}
        pinos={PINOS}
        polylineCoordinates={[
          [-34.84979, -7.06699],
          [-34.8506, -7.1188],
          [-34.8244, -7.1417],
        ]}
        motoristaLocation={{
          id: 'loc-1',
          motorista_id: 'mot-1',
          rota_id: 'rota-1',
          latitude: -7.1,
          longitude: -34.85,
          timestamp: '2026-12-10T15:00:00Z',
          velocidade: 8,
          precisao: 15,
          heading: 90,
        }}
        motoristaNome="Icaro"
        idadeDaPosicao="há 2 min"
        unidadeNome="Cabedelo"
      />,
    );

    expect(getByTestId('mapa-web-erro-banner')).toBeTruthy();
    expect(getByTestId('mapa-web-esquematico')).toBeTruthy();
    expect(
      getByText('Mapa interativo indisponível neste navegador'),
    ).toBeTruthy();

    fireEvent.press(getByLabelText('Tentar novamente'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.press(getByLabelText('Abrir rota no Google Maps'));
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://www.google.com/maps/dir/'),
      '_blank',
      'noopener,noreferrer',
    );

    fireEvent.press(getByLabelText('Ver motorista (há 2 min)'));
    expect(openSpy).toHaveBeenCalledWith(
      'https://www.google.com/maps/search/?api=1&query=-7.1,-34.85',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('seleciona parada e dispara ações no segundo toque, além de selecionar a sede', () => {
    const onMarkerPress = jest.fn();
    const onSelectedMarkerPress = jest.fn();
    const onMapPress = jest.fn();

    const { getByLabelText, getByTestId, getByText } = render(
      <MapaEsquematicoWeb
        diagnostico={diagnosticoDoErroMapa('estilo_rede')}
        onRetry={jest.fn()}
        paradasComCoord={PARADAS}
        pontosUnidade={PONTOS_UNIDADE}
        pinos={PINOS}
        polylineCoordinates={[]}
        selectedParadaId="p1"
        onMarkerPress={onMarkerPress}
        onSelectedMarkerPress={onSelectedMarkerPress}
        onMapPress={onMapPress}
        unidadeNome="Cabedelo"
      />,
    );

    const parada2 = getByLabelText(
      'Parada 2, Pendente, Rua B, 20 - João Pessoa',
    );
    fireEvent(parada2, 'click', {
      stopPropagation: jest.fn(),
      preventDefault: jest.fn(),
    });
    expect(onMarkerPress).toHaveBeenCalledWith('p2');

    // Parada 1 já estava selecionada -> dispara onSelectedMarkerPress
    const parada1 = getByLabelText(
      'Parada 1, Em andamento, Rua A, 10 - João Pessoa',
    );
    fireEvent(parada1, 'click', {
      stopPropagation: jest.fn(),
      preventDefault: jest.fn(),
    });
    expect(onSelectedMarkerPress).toHaveBeenCalledWith('p1');

    // Detalhe visível para parada selecionada com botão "Ver ações ›"
    expect(getByTestId('mapa-web-esquematico-detalhe')).toBeTruthy();
    fireEvent.press(getByLabelText('Ver ações da parada'));
    expect(onSelectedMarkerPress).toHaveBeenCalledTimes(2);

    // Clicar no pino da unidade mostra detalhe da unidade
    const pinoSede = getByLabelText(
      'Ponto de partida, Av. Principal, 100 - Cabedelo',
    );
    fireEvent(pinoSede, 'click', {
      stopPropagation: jest.fn(),
      preventDefault: jest.fn(),
    });
    expect(onMapPress).toHaveBeenCalled();
    expect(getByText('Ponto de partida · Cabedelo')).toBeTruthy();
  });
});
