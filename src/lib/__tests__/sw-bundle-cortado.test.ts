/**
 * @jest-environment node
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { runInNewContext } from 'vm';

const RAIZ = join(__dirname, '..', '..', '..');
const SW = readFileSync(join(RAIZ, 'public', 'sw.js'), 'utf8');
const ORIGEM = 'https://app.exemplo.test';
const BUNDLE = `${ORIGEM}/_expo/static/js/web/index-abc.js`;

type Corpo = { ok: boolean; inteiro: boolean; tipo: string };

/** Resposta mínima: `inteiro: false` imita a conexão cortada no meio do corpo. */
function resposta({ ok = true, inteiro = true } = {}) {
  const r = {
    ok,
    inteiro,
    tipo: 'rede',
    headers: { get: () => 'application/javascript' },
    clone: () => r,
    arrayBuffer: () =>
      inteiro
        ? Promise.resolve(new ArrayBuffer(8))
        : Promise.reject(new TypeError('Failed to fetch')),
  };
  return r;
}

function montarSw(respostasDaRede: (() => Promise<Corpo>)[]) {
  const guardados = new Map<string, Corpo>();
  const ouvintes: Record<string, (evento: unknown) => void> = {};
  const put = jest.fn(async (req: { url: string }, res: Corpo) => {
    guardados.set(req.url, res);
  });
  const fetchFalso = jest.fn(() => respostasDaRede.shift()!());

  runInNewContext(SW, {
    self: {
      location: { origin: ORIGEM },
      addEventListener: (tipo: string, fn: (evento: unknown) => void) => {
        ouvintes[tipo] = fn;
      },
    },
    caches: {
      match: async (req: { url: string }) => guardados.get(req.url),
      open: async () => ({ put }),
    },
    fetch: fetchFalso,
    Response: { error: () => ({ ok: false, inteiro: true, tipo: 'erro' }) },
    URL,
    setTimeout: (fn: () => void) => setImmediate(fn),
  });

  const pedir = async (url = BUNDLE) => {
    let respondido: Promise<Corpo> | undefined;
    const pendentes: Promise<unknown>[] = [];
    ouvintes.fetch({
      request: { url, method: 'GET', mode: 'no-cors' },
      respondWith: (p: Promise<Corpo>) => {
        respondido = p;
      },
      waitUntil: (p: Promise<unknown>) => pendentes.push(p),
    });
    const final = await respondido!;
    await Promise.all(pendentes);
    return final;
  };

  return { pedir, fetchFalso, put };
}

describe('public/sw.js – bundle com download cortado', () => {
  it('tenta de novo quando o corpo vem cortado e entrega o arquivo inteiro', async () => {
    const { pedir, fetchFalso, put } = montarSw([
      async () => resposta({ inteiro: false }),
      async () => resposta(),
    ]);

    const final = await pedir();

    expect(final.inteiro).toBe(true);
    expect(fetchFalso).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('depois de três cortes devolve erro de rede e não guarda nada', async () => {
    const { pedir, fetchFalso, put } = montarSw([
      async () => resposta({ inteiro: false }),
      async () => Promise.reject(new TypeError('Failed to fetch')),
      async () => resposta({ inteiro: false }),
    ]);

    const final = await pedir();

    expect(final.tipo).toBe('erro');
    expect(fetchFalso).toHaveBeenCalledTimes(3);
    expect(put).not.toHaveBeenCalled();
  });

  it('serve do cache sem ir à rede na segunda abertura', async () => {
    const { pedir, fetchFalso } = montarSw([async () => resposta()]);

    await pedir();
    const final = await pedir();

    expect(final.inteiro).toBe(true);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it('entrega o arquivo mesmo quando a gravação no cache falha', async () => {
    const { pedir, put } = montarSw([async () => resposta()]);
    put.mockRejectedValueOnce(new Error('QuotaExceededError'));

    await expect(pedir()).resolves.toMatchObject({ ok: true, inteiro: true });
  });

  it('não insiste nem guarda quando o servidor responde 404', async () => {
    const { pedir, fetchFalso, put } = montarSw([
      async () => resposta({ ok: false }),
    ]);

    expect((await pedir()).ok).toBe(false);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
  });
});
