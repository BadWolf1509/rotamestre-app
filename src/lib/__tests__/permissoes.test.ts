import { Linking, Platform } from 'react-native';

import { logger } from '../logger';
import {
  abrirConfiguracoesDoApp,
  oferecerSaidaParaConfiguracoes,
  pedirPermissao,
  type CopyDePermissao,
} from '../permissoes';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: {
    openURL: jest.fn().mockResolvedValue(true),
    openSettings: jest.fn().mockResolvedValue(undefined),
  },
}));

const COPY: CopyDePermissao = {
  titulo: 'Acesso à câmera',
  mensagemNegada: 'Sem acesso à câmera não é possível registrar o comprovante.',
  mensagemBloqueada:
    'O acesso à câmera está bloqueado. Libere em Configurações.',
};

describe('pedirPermissao', () => {
  it('preserva o canAskAgain que os call sites descartavam', async () => {
    const resultado = await pedirPermissao(async () => ({
      status: 'denied',
      canAskAgain: false,
    }));
    expect(resultado).toEqual({ concedida: false, podePerguntarDeNovo: false });
  });

  it('concedida quando o status é granted', async () => {
    const resultado = await pedirPermissao(async () => ({
      status: 'granted',
      canAskAgain: true,
    }));
    expect(resultado.concedida).toBe(true);
  });

  it('trata canAskAgain ausente como "ainda dá para perguntar"', async () => {
    // Vários mocks do repo devolvem só { status }. A mensagem mais branda é a
    // escolha segura: acusar bloqueio que não existe confunde mais.
    const resultado = await pedirPermissao(async () => ({ status: 'denied' }));
    expect(resultado.podePerguntarDeNovo).toBe(true);
  });

  // No Android, todo `request…PermissionsAsync` abre a activity de permissão
  // do sistema — mesmo já concedida — e o app vai a segundo plano por uma
  // fração de segundo. Se um serviço em primeiro plano tenta iniciar nessa
  // hora, o Android 12+ recusa (rastreamento da navegação, 03/10/2026).
  it('com a consulta já concedida, não abre o pedido do sistema', async () => {
    const solicitar = jest.fn(async () => ({ status: 'granted' }));
    const resultado = await pedirPermissao(solicitar, async () => ({
      status: 'granted',
      canAskAgain: true,
    }));
    expect(resultado.concedida).toBe(true);
    expect(solicitar).not.toHaveBeenCalled();
  });

  it('com a consulta negada, pede ao sistema', async () => {
    const solicitar = jest.fn(async () => ({ status: 'granted' }));
    const resultado = await pedirPermissao(solicitar, async () => ({
      status: 'denied',
      canAskAgain: true,
    }));
    expect(solicitar).toHaveBeenCalledTimes(1);
    expect(resultado.concedida).toBe(true);
  });

  // AN12. Bloqueada (`canAskAgain: false` na consulta), o sistema não mostra
  // mais diálogo: o pedido só devolveria `denied` — e, no Android, ainda
  // abriria a activity de permissão, mandando o app a segundo plano. Quem
  // chama a cada abertura (push no `useUser`) faria isso toda vez.
  it('com a consulta bloqueada, não pede de novo e devolve o bloqueio', async () => {
    const solicitar = jest.fn(async () => ({
      status: 'denied',
      canAskAgain: false,
    }));
    const resultado = await pedirPermissao(solicitar, async () => ({
      status: 'denied',
      canAskAgain: false,
    }));
    expect(solicitar).not.toHaveBeenCalled();
    expect(resultado).toEqual({ concedida: false, podePerguntarDeNovo: false });
  });
});

describe('abrirConfiguracoesDoApp', () => {
  afterEach(() => {
    (Platform as { OS: string }).OS = 'android';
    jest.clearAllMocks();
  });

  it('usa openSettings no Android e avisa que agiu', () => {
    (Platform as { OS: string }).OS = 'android';
    const agiu = abrirConfiguracoesDoApp();
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(agiu).toBe(true);
  });

  it('usa app-settings: no iOS e avisa que agiu', () => {
    (Platform as { OS: string }).OS = 'ios';
    const agiu = abrirConfiguracoesDoApp();
    expect(Linking.openURL).toHaveBeenCalledWith('app-settings:');
    expect(agiu).toBe(true);
  });

  it('loga em vez de deixar a promessa solta quando o sistema recusa abrir as configurações', async () => {
    (Platform as { OS: string }).OS = 'android';
    const falha = new Error('sem configurações');
    (Linking.openSettings as jest.Mock).mockRejectedValueOnce(falha);
    const aviso = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    abrirConfiguracoesDoApp();
    // Uma volta do laço de eventos esvazia TODAS as microtarefas: contar
    // `await Promise.resolve()` quebrava se a cadeia ganhasse um passo.
    await new Promise((resolver) => setTimeout(resolver, 0));
    expect(aviso).toHaveBeenCalledWith(
      expect.stringContaining('configurações do app'),
      falha,
    );
    aviso.mockRestore();
  });

  it('não faz nada na web e avisa quem chamou, em vez de um retorno indistinguível de sucesso', () => {
    (Platform as { OS: string }).OS = 'web';
    const agiu = abrirConfiguracoesDoApp();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(Linking.openSettings).not.toHaveBeenCalled();
    expect(agiu).toBe(false);
  });
});

describe('oferecerSaidaParaConfiguracoes', () => {
  afterEach(() => jest.clearAllMocks());

  it('usa a mensagem branda quando ainda dá para perguntar', async () => {
    const showConfirm = jest.fn().mockResolvedValue(false);
    await oferecerSaidaParaConfiguracoes(
      { concedida: false, podePerguntarDeNovo: true },
      COPY,
      showConfirm,
    );
    expect(showConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: COPY.mensagemNegada }),
    );
  });

  it('usa a mensagem de bloqueio quando não dá mais', async () => {
    const showConfirm = jest.fn().mockResolvedValue(false);
    await oferecerSaidaParaConfiguracoes(
      { concedida: false, podePerguntarDeNovo: false },
      COPY,
      showConfirm,
    );
    expect(showConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: COPY.mensagemBloqueada }),
    );
  });

  it('abre as Configurações quando o motorista confirma', async () => {
    const showConfirm = jest.fn().mockResolvedValue(true);
    await oferecerSaidaParaConfiguracoes(
      { concedida: false, podePerguntarDeNovo: false },
      COPY,
      showConfirm,
    );
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  });

  it('não abre nada quando o motorista cancela', async () => {
    const showConfirm = jest.fn().mockResolvedValue(false);
    await oferecerSaidaParaConfiguracoes(
      { concedida: false, podePerguntarDeNovo: false },
      COPY,
      showConfirm,
    );
    expect(Linking.openSettings).not.toHaveBeenCalled();
  });

  it('não pergunta nada quando a permissão foi concedida', async () => {
    const showConfirm = jest.fn().mockResolvedValue(false);
    await oferecerSaidaParaConfiguracoes(
      { concedida: true, podePerguntarDeNovo: true },
      COPY,
      showConfirm,
    );
    expect(showConfirm).not.toHaveBeenCalled();
  });

  describe('na web', () => {
    afterEach(() => {
      (Platform as { OS: string }).OS = 'android';
      jest.clearAllMocks();
    });

    // IMPORTANTE 2: na web, abrirConfiguracoesDoApp() não faz nada - prometer
    // "Abrir Configurações" num botão que não abre nada é o botão morto que
    // este módulo existe para eliminar. O remédio real (o cadeado do
    // navegador) precisa aparecer na mensagem, e o botão não pode prometer
    // uma ação que este módulo sabe de antemão que não vai acontecer.
    it('não promete "Abrir Configurações" - nomeia o cadeado do navegador na mensagem e não chama Linking mesmo se confirmado', async () => {
      (Platform as { OS: string }).OS = 'web';
      const showConfirm = jest.fn().mockResolvedValue(true);

      await oferecerSaidaParaConfiguracoes(
        { concedida: false, podePerguntarDeNovo: true },
        COPY,
        showConfirm,
      );

      expect(showConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmText: 'Entendi',
          message: expect.stringContaining('cadeado'),
        }),
      );
      expect(showConfirm).not.toHaveBeenCalledWith(
        expect.objectContaining({ confirmText: 'Abrir Configurações' }),
      );
      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(Linking.openSettings).not.toHaveBeenCalled();
    });
  });
});
