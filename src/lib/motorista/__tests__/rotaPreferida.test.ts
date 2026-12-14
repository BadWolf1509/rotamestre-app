import AsyncStorage from '@react-native-async-storage/async-storage';

import { logger } from '@/lib/logger';

import {
  apagarRotaPreferidaSeFor,
  CHAVE_ROTA_PREFERIDA,
  gravarRotaPreferida,
  lerRotaPreferida,
} from '../rotaPreferida';

jest.mock('@/lib/logger');

const memoria = new Map<string, string>();

beforeEach(() => {
  jest.clearAllMocks();
  memoria.clear();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(
    async (k: string) => memoria.get(k) ?? null,
  );
  (AsyncStorage.setItem as jest.Mock).mockImplementation(
    async (k: string, v: string) => {
      memoria.set(k, v);
    },
  );
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(
    async (k: string) => {
      memoria.delete(k);
    },
  );
});

afterAll(() => {
  (AsyncStorage.getItem as jest.Mock).mockImplementation(() =>
    Promise.resolve(null),
  );
  (AsyncStorage.setItem as jest.Mock).mockImplementation(() =>
    Promise.resolve(null),
  );
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(() =>
    Promise.resolve(null),
  );
});

describe('rota preferida (por conta)', () => {
  it('grava e lê a preferida da mesma conta', async () => {
    await gravarRotaPreferida('m1', 'r2');

    expect(await lerRotaPreferida('m1')).toBe('r2');
    expect(JSON.parse(memoria.get(CHAVE_ROTA_PREFERIDA) ?? '')).toEqual({
      userId: 'm1',
      rotaId: 'r2',
    });
  });

  it('outra conta lê null', async () => {
    await gravarRotaPreferida('m1', 'r2');

    expect(await lerRotaPreferida('m2')).toBeNull();
  });

  it('sem nada gravado: null', async () => {
    expect(await lerRotaPreferida('m1')).toBeNull();
  });

  it('gravar null apaga a preferida', async () => {
    await gravarRotaPreferida('m1', 'r2');
    await gravarRotaPreferida('m1', null);

    expect(memoria.has(CHAVE_ROTA_PREFERIDA)).toBe(false);
    expect(await lerRotaPreferida('m1')).toBeNull();
  });

  it('conteúdo corrompido: null e aviso, sem lançar', async () => {
    memoria.set(CHAVE_ROTA_PREFERIDA, '{quebrado');

    expect(await lerRotaPreferida('m1')).toBeNull();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('falha ao gravar não lança (só avisa)', async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(
      new Error('disco cheio'),
    );

    await expect(gravarRotaPreferida('m1', 'r2')).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('apagarRotaPreferidaSeFor (confere antes de apagar)', () => {
  it('apaga quando o registro ainda é desta conta e desta rota', async () => {
    await gravarRotaPreferida('m1', 'r1');
    await apagarRotaPreferidaSeFor('m1', 'r1');

    expect(memoria.has(CHAVE_ROTA_PREFERIDA)).toBe(false);
  });

  it('não apaga se a preferida já é outra rota (escolha nova no meio)', async () => {
    await gravarRotaPreferida('m1', 'r2');
    await apagarRotaPreferidaSeFor('m1', 'r1');

    expect(await lerRotaPreferida('m1')).toBe('r2');
  });

  it('não apaga o registro de outra conta', async () => {
    await gravarRotaPreferida('m2', 'r1');
    await apagarRotaPreferidaSeFor('m1', 'r1');

    expect(await lerRotaPreferida('m2')).toBe('r1');
  });

  it('em série: a gravação nova pedida depois não é apagada', async () => {
    await gravarRotaPreferida('m1', 'r1');
    const apagar = apagarRotaPreferidaSeFor('m1', 'r1');
    const gravar = gravarRotaPreferida('m1', 'r2');
    await Promise.all([apagar, gravar]);

    expect(await lerRotaPreferida('m1')).toBe('r2');
  });

  it('sem nada gravado ou conteúdo corrompido: não lança', async () => {
    await expect(apagarRotaPreferidaSeFor('m1', 'r1')).resolves.toBeUndefined();
    memoria.set(CHAVE_ROTA_PREFERIDA, '{quebrado');
    await expect(apagarRotaPreferidaSeFor('m1', 'r1')).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalled();
  });
});
