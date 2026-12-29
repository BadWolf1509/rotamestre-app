// Guarda estática do index.ts (a função roda em Deno, fora do Jest). Com
// prioridade 'normal' o Android em repouso (Doze) pode segurar a entrega, e o
// lembrete perde a serventia: o das 16:00 saiu assim até 12/2026.
import { readFileSync } from 'fs';
import { join } from 'path';

const fonte = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
const prioridades =
  fonte.match(/const NOTIFICATION_PRIORITY[^=]*= \{([\s\S]*?)\};/)?.[1] ?? '';

describe('send-push-notification: prioridade dos lembretes de rota', () => {
  it.each(['lembrete_rota_pendente', 'lembrete_rota_urgente'])(
    '%s sai com prioridade alta',
    (tipo) => {
      expect(prioridades).toMatch(new RegExp(`\\b${tipo}: 'high'`));
    },
  );

  it('a mensagem à Expo usa a prioridade do tipo', () => {
    expect(fonte).toMatch(/priority: NOTIFICATION_PRIORITY\[tipo\]/);
  });
});
