import { logger } from '@/lib/logger';

import {
  buscarLocalConfirmado,
  guardarLocalConfirmado,
} from '../locaisConfirmados';
import { chaveDoLocal } from '../localDaParada';

const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockSelect = jest.fn();
const mockUpsert = jest.fn();
const mockFrom = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: { from: (...args: unknown[]) => mockFrom(...args) },
}));

jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

const ENDERECO = 'Rua das Flores, 100, Centro, João Pessoa - PB';
const SEM_NUMERO = 'Rua das Flores - Centro, João Pessoa - PB';

beforeEach(() => {
  jest.clearAllMocks();
  const cadeia = { eq: mockEq, maybeSingle: mockMaybeSingle };
  mockEq.mockReturnValue(cadeia);
  mockSelect.mockReturnValue(cadeia);
  mockFrom.mockReturnValue({ select: mockSelect, upsert: mockUpsert });
  mockMaybeSingle.mockResolvedValue({ data: null, error: null });
  mockUpsert.mockResolvedValue({ error: null });
});

describe('buscarLocalConfirmado', () => {
  it('devolve as coordenadas quando a linha existe', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { latitude: -7.1, longitude: -34.8 },
      error: null,
    });
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toEqual({
      latitude: -7.1,
      longitude: -34.8,
    });
    expect(mockFrom).toHaveBeenCalledWith('locais_confirmados');
    expect(mockSelect).toHaveBeenCalledWith('latitude, longitude');
  });

  it('converte numeric que chega como string', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: { latitude: '-7.1000000', longitude: '-34.8000000' },
      error: null,
    });
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toEqual({
      latitude: -7.1,
      longitude: -34.8,
    });
  });

  it('devolve null sem linha', async () => {
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toBeNull();
  });

  it('devolve null e registra aviso quando o client devolve erro', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'falhou' },
    });
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toBeNull();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('filtra por unidade e pela chave normalizada do endereço', async () => {
    await buscarLocalConfirmado('u1', ENDERECO);
    expect(mockEq).toHaveBeenCalledWith('unidade_id', 'u1');
    expect(mockEq).toHaveBeenCalledWith('chave', chaveDoLocal(ENDERECO));
  });

  it('devolve null e avisa quando o client lança', async () => {
    mockMaybeSingle.mockRejectedValue(new Error('rede'));
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toBeNull();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['latitude nula', { latitude: null, longitude: -34.8 }],
    ['longitude vazia', { latitude: -7.1, longitude: '' }],
    ['latitude não numérica', { latitude: 'abc', longitude: -34.8 }],
  ])('devolve null com %s (nunca o ponto falso 0,0)', async (_nome, data) => {
    mockMaybeSingle.mockResolvedValue({ data, error: null });
    await expect(buscarLocalConfirmado('u1', ENDERECO)).resolves.toBeNull();
  });

  it('endereço sem número da porta devolve null sem consultar', async () => {
    // A rua inteira cairia na mesma chave: o ponto de uma casa viraria o de
    // todas as entregas sem número daquela rua.
    await expect(buscarLocalConfirmado('u1', SEM_NUMERO)).resolves.toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('unidadeId vazio devolve null sem consultar', async () => {
    await expect(buscarLocalConfirmado('', ENDERECO)).resolves.toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('guardarLocalConfirmado', () => {
  const coordenadas = { latitude: -7.1, longitude: -34.8 };

  it('faz upsert por unidade+chave e devolve true', async () => {
    await expect(
      guardarLocalConfirmado('u1', ENDERECO, coordenadas),
    ).resolves.toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('locais_confirmados');
    expect(mockUpsert).toHaveBeenCalledWith(expect.any(Object), {
      onConflict: 'unidade_id,chave',
    });
  });

  it('manda exatamente as cinco colunas que o grant permite', async () => {
    await guardarLocalConfirmado('u1', ENDERECO, coordenadas);
    const payload = mockUpsert.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(
      ['chave', 'endereco', 'latitude', 'longitude', 'unidade_id'].sort(),
    );
    expect(payload).toEqual({
      unidade_id: 'u1',
      chave: chaveDoLocal(ENDERECO),
      endereco: ENDERECO,
      latitude: -7.1,
      longitude: -34.8,
    });
  });

  it('devolve false e registra aviso quando o client devolve erro', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'negado' } });
    await expect(
      guardarLocalConfirmado('u1', ENDERECO, coordenadas),
    ).resolves.toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('devolve false e avisa quando o client lança', async () => {
    mockUpsert.mockRejectedValue(new Error('rede'));
    await expect(
      guardarLocalConfirmado('u1', ENDERECO, coordenadas),
    ).resolves.toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('endereço sem número da porta devolve false sem gravar', async () => {
    await expect(
      guardarLocalConfirmado('u1', SEM_NUMERO, coordenadas),
    ).resolves.toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('unidadeId vazio devolve false sem gravar', async () => {
    await expect(
      guardarLocalConfirmado('', ENDERECO, coordenadas),
    ).resolves.toBe(false);
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
