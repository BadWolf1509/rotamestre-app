/**
 * Texto do "Pular" sobre o fundo âmbar: legível nos dois temas (WCAG AA).
 *
 * O botão usava `warningDark`, que no tema escuro é marrom sobre marrom.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import { darkTheme, defaultTheme } from '@/utils/styles.base';

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

describe('contraste do botão "Pular"', () => {
  it.each([
    ['claro', defaultTheme],
    ['escuro', darkTheme],
  ])('tema %s: warningText sobre warningBg >= 4,5:1', (_nome, tema) => {
    expect(
      contraste(tema.colors.warningText, tema.colors.warningBg),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    'home/MainCard/MainCardActive.tsx',
    'ParadaCard/ParadaCardActions.tsx',
    'NavigationInfoPanel.tsx',
    'NavigationInfoPanelWeb.tsx',
  ])('%s usa warningText no "Pular"', (arquivo) => {
    const fonte = readFileSync(join(__dirname, '..', arquivo), 'utf8');
    const icone = fonte.indexOf('arrow-forward-circle-outline');
    expect(fonte.slice(icone, icone + 120)).toContain('colors.warningText');
  });
});
