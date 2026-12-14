// Guarda estática da Migration 94 (o agendador de lembrete, aviso final e
// expiração passa a rodar no pg_cron do próprio banco). O comportamento se
// prova com a sonda (`database/sondas/20261214220000_sonda_migration94.sql`);
// esta guarda fixa as invariantes estruturais e a paridade das duas pastas.
//
// Por que existe: o cron do GitHub Actions chegava com 14–15 h de atraso, e a
// janela de horário da Migration 83 (15–17h e 19–22h em São Paulo) devolvia 0.
// Nenhum lembrete saiu de 09/11 a 14/12/2026.
import {
  CAMINHO_DOC,
  carregarMigration,
  itExisteNasDuasPastas,
  ler,
  lerSonda,
} from './_helpers/migration';

const ARQUIVO = '20261214220000_agendador_pg_cron.sql';

const m = carregarMigration(ARQUIVO);
const { executavel, rollback } = m;
const sonda = lerSonda('20261214220000_sonda_migration94.sql');

const corpoDe = (assinatura: string): string => {
  const i = executavel.indexOf(assinatura);
  return i < 0 ? '' : executavel.slice(i, executavel.indexOf('$$;', i) + 3);
};

const executar = corpoDe(
  'CREATE OR REPLACE FUNCTION public.executar_agendador(p_acao text)',
);
const saude = corpoDe('CREATE OR REPLACE FUNCTION public.saude_agendador()');

// Horário em UTC (o pg_cron do Supabase roda em GMT; São Paulo não tem horário
// de verão): 16:00, 20:00 e 22:00 de segunda a sexta em São Paulo, dentro das
// janelas da Migration 83.
const JOBS: Array<[string, string, string]> = [
  ['rotamestre-lembrete', '0 19 * * 1-5', 'lembrete'],
  ['rotamestre-aviso-final', '0 23 * * 1-5', 'aviso_final'],
  ['rotamestre-expiracao', '0 1 * * 2-6', 'expiracao'],
];

describe('Migration 94: agendador no pg_cron', () => {
  itExisteNasDuasPastas(m);

  it('roda numa transação só e liga o pg_cron', () => {
    expect(executavel).toMatch(/^\s*BEGIN;/m);
    expect(executavel).toMatch(/^\s*COMMIT;/m);
    expect(executavel).toMatch(
      /CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;/,
    );
  });

  it.each(JOBS)('agenda %s em "%s" chamando a ação %s', (nome, cron, acao) => {
    expect(executavel).toContain(
      `cron.schedule('${nome}', '${cron}', 'SELECT public.executar_agendador(''${acao}'')')`,
    );
  });

  it('executar_agendador: DEFINER, search_path vazio, dono postgres, sem EXECUTE para a API', () => {
    expect(executar).not.toBe('');
    expect(executar).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(executavel).toContain(
      'ALTER FUNCTION public.executar_agendador(text) OWNER TO postgres;',
    );
    expect(executavel).toContain(
      'REVOKE ALL ON FUNCTION public.executar_agendador(text) FROM PUBLIC, anon, authenticated, service_role;',
    );
  });

  it('executar_agendador chama as mesmas funções que as Edge Functions chamavam', () => {
    expect(executar).toMatch(/public\.remind_pending_routes\('normal'\)/);
    expect(executar).toMatch(/public\.remind_pending_routes\('final'\)/);
    expect(executar).toMatch(/public\.expire_old_pending_routes\(false\)/);
    for (const limpeza of [
      'public.limpar_localizacoes_antigas()',
      'public.limpar_notificacoes_antigas()',
      'public.limpar_uso_places_antigo()',
    ]) {
      expect(executar).toContain(limpeza);
    }
    // Histórico do próprio pg_cron não cresce sem limite.
    expect(executar).toMatch(/DELETE FROM cron\.job_run_details/);
  });

  it('limpeza que dá erro não desfaz a expiração (cada uma no seu bloco)', () => {
    const expira = executar.indexOf('public.expire_old_pending_routes(false)');
    const posExpira = executar.slice(expira);
    // Quatro limpezas, cada uma protegida por EXCEPTION WHEN OTHERS.
    expect(posExpira.match(/EXCEPTION WHEN OTHERS THEN/g)).toHaveLength(4);
    // A expiração em si não é engolida: vem antes do primeiro bloco protegido.
    expect(expira).toBeGreaterThan(-1);
    expect(executar.slice(0, expira)).not.toMatch(/EXCEPTION WHEN OTHERS/);
  });

  it('ação desconhecida é recusada (o pg_cron registra o erro)', () => {
    expect(executar).toMatch(/RAISE EXCEPTION 'executar_agendador: ação/);
  });

  it('saude_agendador: DEFINER, search_path vazio, só a chave secreta executa', () => {
    expect(saude).not.toBe('');
    expect(saude).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(executavel).toContain(
      'ALTER FUNCTION public.saude_agendador() OWNER TO postgres;',
    );
    expect(executavel).toContain(
      'REVOKE ALL ON FUNCTION public.saude_agendador() FROM PUBLIC, anon, authenticated;',
    );
    expect(executavel).toContain(
      'GRANT EXECUTE ON FUNCTION public.saude_agendador() TO service_role;',
    );
  });

  it('saude_agendador aponta job ausente, última execução com erro e falta de execução recente', () => {
    for (const [nome] of JOBS) expect(saude).toContain(`'${nome}'`);
    expect(saude).toContain("'ausente'");
    expect(saude).toContain("'erro_na_ultima_execucao'");
    expect(saude).toContain("'sem_execucao_recente'");
    expect(saude).toMatch(/interval '4 days'/);
  });

  it('o rollback desagenda os três jobs e apaga as duas funções', () => {
    for (const [nome] of JOBS) {
      expect(rollback).toContain(`cron.unschedule('${nome}')`);
    }
    expect(rollback).toMatch(/DROP FUNCTION IF EXISTS public\.executar_agendador\(text\)/);
    expect(rollback).toMatch(/DROP FUNCTION IF EXISTS public\.saude_agendador\(\)/);
  });

  it('a sonda cobre jobs, ações, recusa, permissões e saúde, e termina em RAISE', () => {
    for (let caso = 1; caso <= 7; caso++) {
      expect(sonda).toMatch(new RegExp(`' \\| ${caso} OK:`));
    }
    expect(sonda).toMatch(/RAISE EXCEPTION 'SONDA M94 \(desfeita\)/);
  });

  it('MIGRATIONS.md registra a Migration 94 com o arquivo', () => {
    const doc = ler(CAMINHO_DOC);
    expect(doc).toMatch(/### .*Migration 94/);
    expect(doc).toContain(ARQUIVO);
  });

  it('texto neutro nos arquivos públicos', () => {
    const doc = ler(CAMINHO_DOC);
    const i = doc.search(/### .*Migration 94: /);
    const entrada = i < 0 ? '' : doc.slice(i);
    const publicos = [m.sql, sonda, entrada].join('\n').toLowerCase();
    for (const termo of [
      'vaza',
      'ataque',
      'atacante',
      'brecha',
      'explor',
      'vulnerab',
      'falha',
    ]) {
      expect(publicos).not.toContain(termo);
    }
  });
});
