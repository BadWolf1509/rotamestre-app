/**
 * Ponto de porta confirmado de um endereço, por loja.
 *
 * - `exata`: coordenada vinda do geocoder, sem confirmação do gestor.
 * - `aproximada`: coordenada aproximada (ex.: centro da rua), a confirmar.
 * - `confirmada`: ponto marcado no mapa pelo gestor ou motorista.
 */
export type PrecisaoDoLocal = 'exata' | 'aproximada' | 'confirmada';

export const MENSAGEM_CONFIRMAR_LOCAL = 'Confirme o local no mapa.';

const SUFIXO_DE_PAIS = /,\s*(brasil|brazil)$/;
const MARCA_DIACRITICA = /\p{M}/gu;
const ESPACOS = /\s+/g;

/**
 * Chave estável para comparar endereços digitados de formas diferentes.
 * Ignora caixa, acentos, espaços repetidos e o país no fim do texto.
 * Números e demais partes continuam diferenciando os endereços.
 */
export function chaveDoLocal(endereco: string): string {
  return endereco
    .normalize('NFD')
    .replace(MARCA_DIACRITICA, '')
    .toLowerCase()
    .replace(ESPACOS, ' ')
    .trim()
    .replace(SUFIXO_DE_PAIS, '');
}
