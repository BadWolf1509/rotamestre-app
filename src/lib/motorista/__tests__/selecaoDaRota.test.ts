import type { RotaQueryRow } from '@/context/route-status/types';

import { selecionarRota } from '../selecaoDaRota';

const HOJE = '2026-12-14';

function rota(
  id: string,
  status: 'pendente' | 'em_andamento',
  data: string | null,
  created_at = '2026-12-14T08:00:00Z',
): RotaQueryRow {
  return {
    id,
    unidade_id: 'u1',
    status,
    distancia_total: null,
    tempo_total: null,
    polyline: null,
    iniciada_em: null,
    concluida_em: null,
    created_at,
    data,
    unidades: { nome: 'Loja' },
  };
}

describe('selecionarRota', () => {
  it('em andamento vence a preferida', () => {
    const ativas = [
      rota('a', 'pendente', '2026-12-13'),
      rota('b', 'em_andamento', HOJE),
      rota('c', 'pendente', HOJE),
    ];

    const r = selecionarRota(ativas, 'c', HOJE);

    expect(r.selecionada.id).toBe('b');
    expect(r.outras.map((o) => o.id)).toEqual(['a', 'c']);
    expect(r.outrasPendentes).toBe(2);
  });

  it('preferida pendente com data <= hoje vence a mais antiga', () => {
    const ativas = [
      rota('antiga', 'pendente', '2026-12-13'),
      rota('preferida', 'pendente', HOJE),
    ];

    const r = selecionarRota(ativas, 'preferida', HOJE);

    expect(r.selecionada.id).toBe('preferida');
    expect(r.outras.map((o) => o.id)).toEqual(['antiga']);
    expect(r.outrasPendentes).toBe(1);
  });

  it('preferida com data nula conta como hoje (decisão R4)', () => {
    const ativas = [
      rota('antiga', 'pendente', '2026-12-13'),
      rota('sem-data', 'pendente', null),
    ];

    expect(selecionarRota(ativas, 'sem-data', HOJE).selecionada.id).toBe(
      'sem-data',
    );
  });

  it('preferida com data futura é ignorada', () => {
    const ativas = [
      rota('hoje', 'pendente', HOJE),
      rota('amanha', 'pendente', '2026-12-15'),
    ];

    const r = selecionarRota(ativas, 'amanha', HOJE);

    expect(r.selecionada.id).toBe('hoje');
    expect(r.outras.map((o) => o.id)).toEqual(['amanha']);
  });

  it('preferida ausente cai na regra: data, depois created_at', () => {
    const ativas = [
      rota('hoje-tarde', 'pendente', HOJE, '2026-12-14T15:00:00Z'),
      rota('hoje-cedo', 'pendente', HOJE, '2026-12-14T07:00:00Z'),
      rota('ontem', 'pendente', '2026-12-13', '2026-12-13T20:00:00Z'),
    ];

    const r = selecionarRota(ativas, 'nao-existe', HOJE);

    expect(r.selecionada.id).toBe('ontem');
    expect(r.outras.map((o) => o.id)).toEqual(['hoje-cedo', 'hoje-tarde']);
  });

  it('sem preferida, data nula vai para o fim (como o ORDER BY do banco)', () => {
    const ativas = [
      rota('sem-data', 'pendente', null),
      rota('x', 'pendente', HOJE),
    ];

    expect(selecionarRota(ativas, null, HOJE).selecionada.id).toBe('x');
  });

  it('outrasPendentes = pendentes menos a selecionada quando ela é pendente', () => {
    const ativas = [
      rota('a', 'pendente', HOJE),
      rota('b', 'pendente', HOJE),
      rota('c', 'pendente', HOJE),
    ];

    expect(selecionarRota(ativas, 'b', HOJE).outrasPendentes).toBe(2);
    expect(selecionarRota(ativas, null, HOJE).outrasPendentes).toBe(2);
  });

  it('outrasPendentes conta todas as pendentes quando a selecionada está em andamento', () => {
    const ativas = [
      rota('a', 'em_andamento', HOJE),
      rota('b', 'pendente', HOJE),
    ];

    expect(selecionarRota(ativas, null, HOJE).outrasPendentes).toBe(1);
  });

  it('lista vazia lança: quem chama decide antes que não há rota ativa', () => {
    expect(() => selecionarRota([], null, HOJE)).toThrow();
  });
});
