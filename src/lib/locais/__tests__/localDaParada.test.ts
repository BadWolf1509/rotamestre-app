import { chaveDoLocal } from '../localDaParada';

describe('chaveDoLocal', () => {
  it('ignora caixa, acento e espaços', () => {
    expect(
      chaveDoLocal('  Av. Rui  Barbosa, 592 - Torre, João Pessoa - PB '),
    ).toBe(chaveDoLocal('av. rui barbosa, 592 - torre, joao pessoa - pb'));
  });

  it('ignora o país no fim', () => {
    const base = 'R. X, 10 - Centro, Cabedelo - PB';
    expect(chaveDoLocal(`${base}, Brasil`)).toBe(chaveDoLocal(base));
    expect(chaveDoLocal(`${base}, Brazil`)).toBe(chaveDoLocal(base));
  });

  it('números diferentes dão chaves diferentes', () => {
    expect(chaveDoLocal('Rua X, 10 - Centro')).not.toBe(
      chaveDoLocal('Rua X, 430 - Centro'),
    );
  });
});
