/**
 * Os avisos da Início do motorista se dispensam por texto, à esquerda.
 *
 * O botão flutuante (Navegar) fica no canto inferior direito e cobria o "×"
 * do aviso de bateria (moto g15, 27/12/2026). Aviso novo nessa tela com
 * `onClose` precisa de `closeLabel`.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const RAIZ = join(__dirname, '..', '..', '..', '..', '..');
const ARQUIVOS = [
  'app/motorista/_screens/inicio.tsx',
  'src/components/motorista/home/AvisoBateriaRestrita.tsx',
  'src/components/motorista/home/AvisoRastreamentoSegundoPlano.tsx',
  'src/components/motorista/home/AvisosDaFilaDeParadas.tsx',
  'src/components/motorista/home/AvisosDaFilaDeIncidentes.tsx',
];

describe('avisos da Início do motorista', () => {
  it.each(ARQUIVOS)('%s: todo aviso dispensável tem closeLabel', (arquivo) => {
    const fonte = readFileSync(join(RAIZ, arquivo), 'utf8');
    const avisos = fonte.split('<AlertInline').slice(1);
    const dispensaveis = avisos.filter((a) =>
      a.slice(0, a.indexOf('testID=')).includes('onClose='),
    );

    expect(dispensaveis.length).toBeGreaterThan(0);
    dispensaveis.forEach((aviso) =>
      expect(aviso.slice(0, aviso.indexOf('testID='))).toContain('closeLabel='),
    );
  });
});
