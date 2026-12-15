import { supabase } from '@/lib/supabase';

import { buscarRotasEmOutraLoja } from '../rotasEmOutraLoja';

jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: jest.fn() },
}));

const rpc = supabase.rpc as jest.Mock;

beforeEach(() => {
  rpc.mockReset();
});

describe('buscarRotasEmOutraLoja', () => {
  it('chama a RPC com loja, motoristas e data e devolve o mapa', async () => {
    rpc.mockResolvedValue({
      data: [{ motorista_id: 'm1', rotas_abertas: 2 }],
      error: null,
    });

    const mapa = await buscarRotasEmOutraLoja('u1', ['m1', 'm2'], '2026-12-14');

    expect(rpc).toHaveBeenCalledWith('motoristas_com_rota_em_outra_loja', {
      p_unidade_id: 'u1',
      p_motoristas: ['m1', 'm2'],
      p_data: '2026-12-14',
    });
    expect(mapa).toEqual(new Map([['m1', 2]]));
  });

  it('lista vazia devolve mapa vazio sem chamar a RPC', async () => {
    const mapa = await buscarRotasEmOutraLoja('u1', [], '2026-12-14');

    expect(mapa.size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sem linhas (data nula) devolve mapa vazio', async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    const mapa = await buscarRotasEmOutraLoja('u1', ['m1'], '2026-12-14');

    expect(mapa.size).toBe(0);
  });

  it('rejeita com o erro do Supabase', async () => {
    const erro = { message: 'falhou', code: '42501' };
    rpc.mockResolvedValue({ data: null, error: erro });

    await expect(
      buscarRotasEmOutraLoja('u1', ['m1'], '2026-12-14'),
    ).rejects.toBe(erro);
  });
});
