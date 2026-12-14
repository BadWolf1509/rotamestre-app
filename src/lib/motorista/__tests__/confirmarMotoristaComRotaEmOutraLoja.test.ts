import {
  confirmarMotoristaComRotaEmOutraLoja,
  ROTULO_ROTA_EM_OUTRA_LOJA,
} from '../confirmarMotoristaComRotaEmOutraLoja';

describe('confirmarMotoristaComRotaEmOutraLoja', () => {
  it('expõe o rótulo do selo', () => {
    expect(ROTULO_ROTA_EM_OUTRA_LOJA).toBe('Rota em aberto em outra loja');
  });

  it('segue sem perguntar quando não há motorista', async () => {
    const showConfirm = jest.fn();
    await expect(
      confirmarMotoristaComRotaEmOutraLoja(showConfirm, null, 'lancar'),
    ).resolves.toBe(true);
    expect(showConfirm).not.toHaveBeenCalled();
  });

  it.each([undefined, 0])(
    'segue sem perguntar com rotasEmOutraLoja = %s',
    async (rotasEmOutraLoja) => {
      const showConfirm = jest.fn();
      await expect(
        confirmarMotoristaComRotaEmOutraLoja(
          showConfirm,
          { nome: 'Ana', rotasEmOutraLoja },
          'lancar',
        ),
      ).resolves.toBe(true);
      expect(showConfirm).not.toHaveBeenCalled();
    },
  );

  it('com 1 rota pergunta no singular e devolve a resposta', async () => {
    const showConfirm = jest.fn().mockResolvedValue(false);
    await expect(
      confirmarMotoristaComRotaEmOutraLoja(
        showConfirm,
        { nome: 'Ana', rotasEmOutraLoja: 1 },
        'lancar',
      ),
    ).resolves.toBe(false);
    expect(showConfirm).toHaveBeenCalledWith({
      title: 'Motorista com rota em outra loja',
      message:
        'Ana tem 1 rota em aberto em outra loja neste dia. Combine com a outra loja antes de lançar, para não repetir serviço.',
      type: 'warning',
      confirmText: 'Lançar mesmo assim',
    });
  });

  it('com 2 rotas ao trocar usa o plural e "Trocar mesmo assim"', async () => {
    const showConfirm = jest.fn().mockResolvedValue(true);
    await expect(
      confirmarMotoristaComRotaEmOutraLoja(
        showConfirm,
        { nome: 'Ana', rotasEmOutraLoja: 2 },
        'trocar',
      ),
    ).resolves.toBe(true);
    expect(showConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('Ana tem 2 rotas em aberto'),
        confirmText: 'Trocar mesmo assim',
      }),
    );
  });
});
