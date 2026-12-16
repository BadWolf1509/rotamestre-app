/**
 * Parada (Stop) Schema
 *
 * Zod schema for route stop validation.
 */

import { z } from 'zod';

import { soDigitos, telefoneComDDD } from '../documentos';
import { MENSAGEM_CONFIRMAR_LOCAL } from '../locais/localDaParada';
import { phoneSchema } from '../phone';
import { enderecoSchema, observacoesSchema } from './basic';

/**
 * Route stop schema
 */
export const paradaSchema = z.object({
  endereco: enderecoSchema,
  tipo: z.enum(['entrega', 'retirada']),
  destinatario: z
    .string()
    .min(1, 'Nome do destinatário é obrigatório')
    .max(100, 'Nome muito longo')
    .trim(),
  telefone: phoneSchema,
  observacoes: observacoesSchema,
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

/**
 * Formulário dos modais de adicionar e editar parada de uma rota existente.
 *
 * Difere do da Nova Entrega (`paradaSchema` de useNovaEntrega) de propósito:
 * - destinatário e telefone são opcionais, como os modais sempre foram — exigir
 *   travaria a edição de parada antiga sem esses campos. Telefone preenchido
 *   tem de ter DDD e 10 ou 11 dígitos;
 * - coordenadas NÃO são exigidas aqui. O salvar geocodifica o endereço digitado
 *   (Photon): achou, grava o ponto como `aproximada` e pede a confirmação sem
 *   salvar; não achou, pendura o erro em `endereco` com setError. Quem limpa é
 *   `clearErrors('endereco')` ao escolher uma sugestão ou confirmar no mapa
 *   (erro cruzado: a causa é lat/long, a mensagem mora em endereço);
 * - sem transform no telefone: a máscara digitada chega intacta ao banco.
 *
 * Pino `aproximada` (sugestão sem porta, ou o Photon no salvar) recusa com
 * `MENSAGEM_CONFIRMAR_LOCAL` em `endereco` até o gestor confirmar no mapa.
 * Precisão ausente (parada antiga, endereço inalterado) não exige nada.
 */
export const paradaModalSchema = z
  .object({
    endereco: z.string().trim().min(5, 'Informe um endereço válido.'),
    tipo: z.enum(['entrega', 'retirada']),
    destinatario: z.string().trim().optional(),
    telefone: z
      .string()
      .optional()
      .refine(
        (valor) => !soDigitos(valor) || telefoneComDDD(valor),
        'Telefone deve ter DDD e 10 ou 11 dígitos.',
      ),
    observacoes: z
      .string()
      .max(300, 'As observações devem ter no máximo 300 caracteres.')
      .optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    precisao: z.enum(['exata', 'aproximada', 'confirmada']).optional(),
  })
  .superRefine((valor, contexto) => {
    if (valor.precisao === 'aproximada') {
      contexto.addIssue({
        code: 'custom',
        path: ['endereco'],
        message: MENSAGEM_CONFIRMAR_LOCAL,
      });
    }
  });

export type ParadaModalFormData = z.infer<typeof paradaModalSchema>;
