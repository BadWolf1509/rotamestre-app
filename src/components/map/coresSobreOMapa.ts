import { defaultTheme } from '@/utils/styles.base';

const claro = defaultTheme.colors;

/**
 * Cores fixas para o que fica SOBRE o mapa (pinos, chip, botões, rota
 * desenhada).
 *
 * O estilo do mapa é sempre claro, mas `colors.white`/`colors.black` do tema
 * se invertem no escuro (`white` vira cinza-escuro): a borda dos pinos sumia e o
 * número saía escuro. Por isso nada aqui vem do tema ativo: é a paleta clara,
 * a mesma em que o mapa é desenhado. Vale para o mini-mapa da Início, o modo
 * navegação (nativo e web), o mapa do gestor (web e nativo) e o
 * `MotoristaMarker`. No mapa nativo do gestor o BALÃO (`ParadaCallout`,
 * `CheckpointCallout`) é cartão de interface e segue o tema.
 */
export const CORES_SOBRE_O_MAPA = {
  branco: claro.white,
  sombra: claro.black,
  marca: claro.primary,
  // Pino da sede/partida/chegada (`pontosDaUnidade`): azul-marinho da marca,
  // fora da escala de status — verde, laranja, `primary`, cinza e vermelho já
  // dizem concluída, pendente, em andamento, pulada e não executada.
  sede: claro.primaryDark,
  proxima: claro.warning,
  pendente: claro.gray500,
  concluida: claro.success,
  usuario: claro.info,
  erro: claro.error,
  // Modo navegação: contorno do checkpoint e pino de parada não-próxima.
  contorno: claro.gray200,
  apagada: claro.gray400,
  // Fundo claro do mapa esquemático fallback, independente do tema escuro.
  fundoEsquematico: claro.gray50,
  // Texto do popup do mapa web: o popup do MapLibre tem fundo sempre branco.
  // Sem cor própria, o texto herda a da página, que no escuro é clara e some;
  // o `textSecondary` do escuro (#d1d5db) também.
  texto: claro.text,
  textoSecundario: claro.textSecondary,
} as const;

/**
 * Cores de status dos pinos (`getMarkerColorExpression`), da paleta clara:
 * no escuro, as variantes mudam (primary vira #7a9bdf) e perdem o contraste
 * com o número branco do pino.
 */
export const CORES_DE_STATUS_SOBRE_O_MAPA = {
  primary: claro.primary,
  successDark: claro.successDark,
  warningDark: claro.warningDark,
  errorDark: claro.errorDark,
  gray500: claro.gray500,
} as const;
