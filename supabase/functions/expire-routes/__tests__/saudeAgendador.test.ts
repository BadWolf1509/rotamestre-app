// Vigia do agendador do banco. Desde a Migration 94 o lembrete, o aviso final e
// a expiração rodam no pg_cron; o GitHub Actions continua chamando a
// expire-routes (com atraso, mas todo dia útil), e é ela que confere a saúde
// dos jobs. Problema vira HTTP 500, e o workflow abre a issue
// `agendador-falhou`. Sem o vigia, um job parado no banco seria silencioso.
import { readFileSync } from 'fs';
import { join } from 'path';

import { problemasDoAgendador } from '../saudeAgendador';

describe('expire-routes: problemasDoAgendador', () => {
  it('sem linha, o agendador está saudável', () => {
    expect(problemasDoAgendador([])).toEqual([]);
  });

  it('cada linha vira "job: problema"', () => {
    expect(
      problemasDoAgendador([
        { job: 'rotamestre-lembrete', problema: 'ausente' },
        { job: 'rotamestre-expiracao', problema: 'erro_na_ultima_execucao' },
      ]),
    ).toEqual([
      'rotamestre-lembrete: ausente',
      'rotamestre-expiracao: erro_na_ultima_execucao',
    ]);
  });

  it('resposta que não é lista conta como problema (não dá para afirmar saúde)', () => {
    expect(problemasDoAgendador(null)).toEqual([
      'saude_agendador: resposta ilegível',
    ]);
    expect(problemasDoAgendador({} as unknown)).toEqual([
      'saude_agendador: resposta ilegível',
    ]);
  });
});

describe('expire-routes: o vigia no index.ts', () => {
  const fonte = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');

  it('consulta saude_agendador depois da expiração e das limpezas', () => {
    const limpezaPlaces = fonte.indexOf("rpc('limpar_uso_places_antigo')");
    const vigia = fonte.indexOf("rpc('saude_agendador')");
    expect(limpezaPlaces).toBeGreaterThan(-1);
    expect(vigia).toBeGreaterThan(limpezaPlaces);
  });

  it('erro na consulta ou problema encontrado responde 500', () => {
    const vigia = fonte.indexOf("rpc('saude_agendador')");
    const trecho = fonte.slice(vigia, fonte.indexOf('success: true', vigia));
    expect(trecho).toContain('problemasDoAgendador(');
    expect(trecho).toMatch(/status:\s*500/);
  });
});
