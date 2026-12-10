import { criarProjecaoEsquematica } from '../projecaoEsquematica';

describe('criarProjecaoEsquematica', () => {
  it('retorna null quando não há pontos válidos', () => {
    expect(criarProjecaoEsquematica([], 640, 280)).toBeNull();
    expect(
      criarProjecaoEsquematica([{ latitude: NaN, longitude: -34.8 }], 640, 280),
    ).toBeNull();
  });

  it('centraliza quando todos os pontos coincidem sem gerar NaN', () => {
    const proj = criarProjecaoEsquematica(
      [
        { latitude: -7.1, longitude: -34.85 },
        { latitude: -7.1, longitude: -34.85 },
      ],
      640,
      280,
    );
    expect(proj).not.toBeNull();
    expect(proj!({ latitude: -7.1, longitude: -34.85 })).toEqual({
      x: 320,
      y: 140,
    });
  });

  it('preserva orientação norte-sul e leste-oeste dentro da área útil', () => {
    const sulOeste = { latitude: -7.2, longitude: -34.9 };
    const norteLeste = { latitude: -7.0, longitude: -34.8 };
    const proj = criarProjecaoEsquematica([sulOeste, norteLeste], 640, 280, 40);
    expect(proj).not.toBeNull();

    const pSO = proj!(sulOeste);
    const pNL = proj!(norteLeste);

    expect(pNL.x).toBeGreaterThan(pSO.x);
    expect(pNL.y).toBeLessThan(pSO.y); // Norte fica mais alto (menor y em SVG)
    expect(pSO.x).toBeGreaterThanOrEqual(40);
    expect(pNL.x).toBeLessThanOrEqual(600);
    expect(pNL.y).toBeGreaterThanOrEqual(40);
    expect(pSO.y).toBeLessThanOrEqual(240);
  });
});
