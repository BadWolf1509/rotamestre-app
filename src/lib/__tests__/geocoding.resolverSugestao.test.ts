/**
 * resolverSugestao: coordenada + precisão (exata/aproximada) da sugestão
 * escolhida, inclusive a busca com o número digitado (enxerto).
 */

jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

jest.mock('@/lib/viacep', () => ({
  viacepService: {
    searchByCEP: jest.fn(),
    containsCEP: jest.fn(),
    extractCEP: jest.fn(),
    extractNumberFromCEPInput: jest.fn(),
  },
}));

const mockBuscarSugestoes = jest.fn();
const mockGetPlaceDetails = jest.fn();
let mockEsgotadoAte: number | null = null;

jest.mock('@/lib/googlePlaces', () => ({
  googleEsgotadoAte: () => mockEsgotadoAte,
  googlePlacesService: {
    isAvailable: () => true,
    buscarSugestoes: (...args: unknown[]) => mockBuscarSugestoes(...args),
    getPlaceDetails: (...args: unknown[]) => mockGetPlaceDetails(...args),
  },
}));

const mockPhotonGetCoordinates = jest.fn();
jest.mock('@/lib/photon', () => ({
  photonService: {
    getCoordinates: (...args: unknown[]) => mockPhotonGetCoordinates(...args),
  },
}));

import { geocodingService } from '@/lib/geocoding';
import type { UnifiedPlaceSuggestion } from '@/lib/geocoding';

const COORD_GOOGLE = { latitude: -7.1, longitude: -34.8 };
const COORD_PHOTON = { latitude: -7.2, longitude: -34.9 };

function detalhe(numero: string) {
  return {
    logradouro: 'Rua X',
    numero,
    bairro: 'Centro',
    cidade: 'Cidade',
    estado: 'PB',
    cep: '',
    coordenadas: COORD_GOOGLE,
    formatted_address: 'x',
  };
}

function sugestaoGoogle(
  descricao: string,
  placeId = 'place-1',
): UnifiedPlaceSuggestion {
  return {
    place_id: placeId,
    description: descricao,
    structured_formatting: { main_text: descricao, secondary_text: '' },
    source: 'google',
    needsCoordinates: true,
  };
}

describe('geocodingService.resolverSugestao', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEsgotadoAte = null;
    mockPhotonGetCoordinates.mockResolvedValue(COORD_PHOTON);
  });

  it('Google com número no detalhe é exata', async () => {
    mockGetPlaceDetails.mockResolvedValue(detalhe('592'));
    const s = sugestaoGoogle('Rua X, 592 - Centro, Cidade - PB');
    await expect(geocodingService.resolverSugestao(s)).resolves.toEqual({
      coordenadas: COORD_GOOGLE,
      precisao: 'exata',
      descricao: s.description,
    });
  });

  it('Google sem número no detalhe é aproximada', async () => {
    mockGetPlaceDetails.mockResolvedValue(detalhe(''));
    const s = sugestaoGoogle('Rua X, Centro, Cidade - PB');
    await expect(geocodingService.resolverSugestao(s)).resolves.toEqual({
      coordenadas: COORD_GOOGLE,
      precisao: 'aproximada',
      descricao: s.description,
    });
  });

  it('ViaCEP resolve pelo Photon e é aproximada', async () => {
    const s: UnifiedPlaceSuggestion = {
      ...sugestaoGoogle('Rua X, Centro'),
      source: 'viacep',
    };
    await expect(geocodingService.resolverSugestao(s)).resolves.toEqual({
      coordenadas: COORD_PHOTON,
      precisao: 'aproximada',
      descricao: s.description,
    });
    expect(mockGetPlaceDetails).not.toHaveBeenCalled();
  });

  it('detalhe nulo (429) cai no Photon e é aproximada', async () => {
    mockGetPlaceDetails.mockResolvedValue(null);
    const s = sugestaoGoogle('Rua X, 592 - Centro');
    await expect(geocodingService.resolverSugestao(s)).resolves.toEqual({
      coordenadas: COORD_PHOTON,
      precisao: 'aproximada',
      descricao: s.description,
    });
  });

  it('sem coordenada em nenhuma fonte devolve null', async () => {
    mockGetPlaceDetails.mockResolvedValue(null);
    mockPhotonGetCoordinates.mockResolvedValue(null);
    await expect(
      geocodingService.resolverSugestao(sugestaoGoogle('Rua X')),
    ).resolves.toBeNull();
  });

  describe('com o número digitado', () => {
    const opcoes = {
      sessionToken: 'sessao',
      numeroDigitado: '430',
      descricaoComNumero: 'Rua X, 430, Cidade',
    };

    it('nova 1ª sugestão com o número vira exata, com um só detalhe', async () => {
      mockBuscarSugestoes.mockResolvedValue({
        sugestoes: [
          sugestaoGoogle('Rua X, 430 - Centro, Cidade - PB', 'place-430'),
        ],
        falhou: false,
      });
      mockGetPlaceDetails.mockResolvedValue(detalhe('430'));

      const r = await geocodingService.resolverSugestao(
        sugestaoGoogle('Rua X, Centro, Cidade - PB'),
        opcoes,
      );

      expect(r).toEqual({
        coordenadas: COORD_GOOGLE,
        precisao: 'exata',
        descricao: 'Rua X, 430 - Centro, Cidade - PB',
      });
      expect(mockBuscarSugestoes).toHaveBeenCalledWith(
        'Rua X, 430, Cidade',
        'sessao',
        undefined,
      );
      expect(mockGetPlaceDetails).toHaveBeenCalledTimes(1);
      expect(mockGetPlaceDetails).toHaveBeenCalledWith('place-430', 'sessao');
    });

    it('1430 não casa com 430: detalhe da original, aproximada', async () => {
      mockBuscarSugestoes.mockResolvedValue({
        sugestoes: [sugestaoGoogle('Rua X, 1430 - Centro', 'place-1430')],
        falhou: false,
      });
      mockGetPlaceDetails.mockResolvedValue(detalhe(''));

      const original = sugestaoGoogle('Rua X, Centro, Cidade - PB', 'orig');
      const r = await geocodingService.resolverSugestao(original, opcoes);

      expect(r?.precisao).toBe('aproximada');
      expect(r?.descricao).toBe(original.description);
      expect(mockGetPlaceDetails).toHaveBeenCalledTimes(1);
      expect(mockGetPlaceDetails).toHaveBeenCalledWith('orig', 'sessao');
    });

    it('Google esgotado não chama buscarSugestoes', async () => {
      mockEsgotadoAte = Date.now() + 60_000;
      mockGetPlaceDetails.mockResolvedValue(null);

      const r = await geocodingService.resolverSugestao(
        sugestaoGoogle('Rua X, Centro'),
        opcoes,
      );

      expect(mockBuscarSugestoes).not.toHaveBeenCalled();
      expect(r?.precisao).toBe('aproximada');
    });

    it('busca que falha segue com a sugestão original', async () => {
      mockBuscarSugestoes.mockResolvedValue({ sugestoes: [], falhou: true });
      mockGetPlaceDetails.mockResolvedValue(detalhe(''));

      const r = await geocodingService.resolverSugestao(
        sugestaoGoogle('Rua X, Centro'),
        opcoes,
      );

      expect(r?.precisao).toBe('aproximada');
      expect(mockGetPlaceDetails).toHaveBeenCalledTimes(1);
    });

    it('dígito no nome da rua conta como número: sem nova busca, aproximada', async () => {
      // Decisão fixada: "sem número" é "sem dígito". "Rua 7 de Setembro" não
      // faz a busca com o 430, e o detalhe sem número a deixa aproximada.
      mockGetPlaceDetails.mockResolvedValue(detalhe(''));

      const r = await geocodingService.resolverSugestao(
        sugestaoGoogle('Rua 7 de Setembro - Centro', 'rua-7'),
        opcoes,
      );

      expect(mockBuscarSugestoes).not.toHaveBeenCalled();
      expect(mockGetPlaceDetails).toHaveBeenCalledWith('rua-7', 'sessao');
      expect(r?.precisao).toBe('aproximada');
    });

    it('descrição que já tem número não faz nova busca', async () => {
      mockGetPlaceDetails.mockResolvedValue(detalhe('592'));
      await geocodingService.resolverSugestao(
        sugestaoGoogle('Rua X, 592 - Centro'),
        opcoes,
      );
      expect(mockBuscarSugestoes).not.toHaveBeenCalled();
    });
  });
});
