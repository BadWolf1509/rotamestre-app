import { chaveDoLocal, temNumeroDaPorta } from '../localDaParada';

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

describe('temNumeroDaPorta', () => {
  it.each([
    'Rua Alfredo Nóbrega, 14 - Loteamento Nazareth, Cabedelo - PB',
    'Poço Cabedelo - Rua Alfredo Chaves - Loteamento Leonor, 264, Cabedelo - PB',
    'Granja Mata D´água, 32, Alhandra - PB',
    'AVENIDA RUI BARBOSA, 592, TORRE, JOAO PESSOA, PB, 58040-490',
    'Rua X, 12-A - Centro, João Pessoa - PB',
    'Rua X, 120B, João Pessoa - PB',
    'Rua X, 430',
  ])('com número: %s', (endereco) => {
    expect(temNumeroDaPorta(endereco)).toBe(true);
  });

  it.each([
    "Rua Coronel Estevão d'Ávila Lins - Cruz das Armas, João Pessoa - PB",
    'Rua Humberto Madruga do Nascimento, Costa do Sol, João Pessoa, PB',
    'BR-230 - Conj. Esplanada, João Pessoa - PB',
    'Paróquia Maria Mãe de Deus - Rua Golfo de Áden - Intermares, Cabedelo - PB',
    'AVENIDA RUI BARBOSA, TORRE, JOAO PESSOA, PB, 58040-490',
    'Rua 7 de Setembro - Centro, João Pessoa - PB',
    'Rua X, s/n - Centro, João Pessoa - PB',
    '',
  ])('sem número: %s', (endereco) => {
    expect(temNumeroDaPorta(endereco)).toBe(false);
  });
});
