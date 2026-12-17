import { MENSAGEM_CONFIRMAR_LOCAL } from '@/lib/locais/localDaParada';

import { paradaSchema } from '../useNovaEntrega';

const VALIDA = {
  endereco: 'Avenida Cabo Branco, 500',
  tipo: 'entrega' as const,
  destinatario: 'Loja Teste',
  telefone: '(83) 99955-5555',
  observacoes: '',
  latitude: -7.1487,
  longitude: -34.7952,
};

function mensagensDoEndereco(valores: Record<string, unknown>): string[] {
  const r = paradaSchema.safeParse(valores);
  if (r.success) return [];
  return r.error.issues
    .filter((issue) => issue.path[0] === 'endereco')
    .map((issue) => issue.message);
}

describe('paradaSchema da Nova Rota: precisão do local', () => {
  it('pino aproximado é recusado no endereço com a mensagem de confirmar', () => {
    expect(mensagensDoEndereco({ ...VALIDA, precisao: 'aproximada' })).toEqual([
      MENSAGEM_CONFIRMAR_LOCAL,
    ]);
  });

  it.each(['exata', 'confirmada', undefined])('precisão %s passa', (p) => {
    expect(paradaSchema.safeParse({ ...VALIDA, precisao: p }).success).toBe(
      true,
    );
  });

  it('sem coordenadas a mensagem é a de escolher sugestão, não a de confirmar', () => {
    expect(
      mensagensDoEndereco({
        ...VALIDA,
        latitude: undefined,
        longitude: undefined,
        precisao: 'aproximada',
      }),
    ).toEqual(['Selecione um endereço nas sugestões para validá-lo.']);
  });
});
