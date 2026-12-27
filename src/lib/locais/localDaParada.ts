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

/**
 * Número da porta logo depois de uma vírgula: 1 a 5 dígitos, com letra ou
 * complemento opcional ("14", "120B", "12-A"), seguido de " - ", "," ou do fim.
 * O CEP (", 58040-490") e o dígito do nome da via ("BR-230", "Rua 7 de
 * Setembro") não contam.
 */
const NUMERO_DA_PORTA =
  /,\s*(\d{1,5})[a-z]?(?!\d)(?!-\d{3}\b)(?:-[a-z])?\s*(?:-|,|$)/i;

/** Os dígitos do número da porta ("12-A" → "12"), ou null sem número. */
export function numeroDaPorta(endereco: string): string | null {
  return NUMERO_DA_PORTA.exec(endereco)?.[1] ?? null;
}

/**
 * O endereço identifica uma porta? Sem número, a chave é a da rua inteira, e
 * o ponto confirmado de uma casa viraria o de todas as entregas sem número
 * daquela rua — por isso a memória de locais só vale com número.
 */
export function temNumeroDaPorta(endereco: string): boolean {
  return numeroDaPorta(endereco) !== null;
}
