// Guarda estática da Migration 97: "Km rodados" (Meu Desempenho e Histórico)
// soma só rota concluída, e nada mais muda em relação à Migration 90. O
// comportamento se prova com a sonda.
import {
  CAMINHO_DOC,
  carregarMigration,
  itExisteNasDuasPastas,
  ler,
  lerSonda,
  semComentarios,
} from './_helpers/migration';

const ARQUIVO = '20261227183000_km_rodados_so_concluidas.sql';
const RESUMO = 'public.resumo_desempenho_motorista(uuid, integer, date, date)';
const SOMA_ANTIGA = 'COALESCE(sum(rv.km), 0)::numeric AS km';
const SOMA_NOVA =
  "COALESCE(sum(rv.km) FILTER (WHERE rv.st = 'concluida'), 0)::numeric AS km";

const m = carregarMigration(ARQUIVO);
const m90 = carregarMigration('20261110120000_periodo_desempenho.sql');
const sonda = lerSonda('20261227183000_sonda_migration97.sql');

/** Da assinatura ao `$$;` final, sem comentário e com espaços normalizados. */
const funcaoEm = (sql: string): string => {
  const i = sql.indexOf('FUNCTION public.resumo_desempenho_motorista(\n');
  expect(i).toBeGreaterThan(-1);
  return semComentarios(sql.slice(i, sql.indexOf('$$;', i)))
    .replace(/\s+/g, ' ')
    .trim();
};

describe('Migration 97: km rodados só das rotas concluídas', () => {
  itExisteNasDuasPastas(m);

  it('é a função da Migration 90 com uma única diferença: o FILTER dos km', () => {
    const anterior = funcaoEm(m90.executavel);
    expect(anterior).toContain(SOMA_ANTIGA);
    expect(funcaoEm(m.executavel)).toBe(
      anterior.replace(SOMA_ANTIGA, SOMA_NOVA),
    );
  });

  it('troca sem DROP, numa transação com lock_timeout', () => {
    expect(m.executavel).toMatch(
      /^\s*BEGIN;\s+SET LOCAL lock_timeout = '3s';\s+CREATE OR REPLACE FUNCTION/m,
    );
    expect(m.executavel).toMatch(/^COMMIT;/m);
    expect(m.executavel).not.toMatch(/\bDROP\b/);
  });

  it('dono, ACL e COMMENT', () => {
    for (const trecho of [
      `ALTER FUNCTION ${RESUMO} OWNER TO postgres;`,
      `REVOKE ALL ON FUNCTION ${RESUMO} FROM PUBLIC, anon;`,
      `GRANT EXECUTE ON FUNCTION ${RESUMO} TO authenticated, service_role;`,
    ]) {
      expect(m.executavel).toContain(trecho);
      expect(m.rollback).toContain(trecho);
    }
    expect(m.executavel).toMatch(
      /'Migration 97[^']*km só das rotas concluídas/,
    );
  });

  it('o rollback restaura a função da Migration 90', () => {
    expect(funcaoEm(m.rollback)).toBe(funcaoEm(m90.executavel));
  });

  it('sonda desfeita pelo RAISE e registro no MIGRATIONS.md', () => {
    expect(sonda).toMatch(/RAISE EXCEPTION 'SONDA M97 \(desfeita\)/);
    expect(sonda).not.toMatch(/^\s*COMMIT;/m);
    const doc = ler(CAMINHO_DOC);
    expect(doc).toMatch(/### (⏳|✅) Migration 97:/);
    expect(doc).toContain(ARQUIVO);
  });
});
