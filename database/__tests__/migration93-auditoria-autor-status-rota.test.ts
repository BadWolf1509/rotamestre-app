// Guarda estática da Migration 93 (o log de troca de status da rota grava
// quem fez a ação, não sempre o motorista). O comportamento se prova com a
// sonda (`database/sondas/20261214190000_sonda_migration93.sql`), que monta
// gestor, motorista, sessão sem perfil e expiração sem sessão. Esta guarda
// garante as invariantes estruturais e a paridade entre as duas pastas.
import {
  CAMINHO_DOC,
  carregarMigration,
  itExisteNasDuasPastas,
  ler,
  lerSonda,
} from './_helpers/migration';

const ARQUIVO = '20261214190000_auditoria_autor_status_rota.sql';

const m = carregarMigration(ARQUIVO);
const { executavel, rollback } = m;
const sonda = lerSonda('20261214190000_sonda_migration93.sql');

const inicio = executavel.indexOf(
  'CREATE OR REPLACE FUNCTION public.log_rota_status_change()',
);
const corpo =
  inicio < 0
    ? ''
    : executavel.slice(inicio, executavel.indexOf('$$;', inicio) + 3);

describe('Migration 93: autor do log de troca de status da rota', () => {
  itExisteNasDuasPastas(m);

  it('roda numa transação só', () => {
    expect(executavel).toMatch(/^\s*BEGIN;/m);
    expect(executavel).toMatch(/^\s*COMMIT;/m);
  });

  it('a função é DEFINER, search_path vazio, dona postgres, sem EXECUTE para a API', () => {
    expect(corpo).not.toBe('');
    expect(corpo).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(executavel).toContain(
      'ALTER FUNCTION public.log_rota_status_change() OWNER TO postgres;',
    );
    expect(executavel).toContain(
      'REVOKE ALL ON FUNCTION public.log_rota_status_change() FROM PUBLIC, anon, authenticated;',
    );
  });

  it('o autor vem de auth.uid() só quando a pessoa tem perfil; senão, o motorista', () => {
    expect(corpo).toMatch(/v_sessao uuid := auth\.uid\(\)/);
    expect(corpo).toMatch(
      /EXISTS \(SELECT 1 FROM public\.usuarios u WHERE u\.id = v_sessao\)/,
    );
    expect(corpo).toMatch(/v_autor := v_sessao;/);
    expect(corpo).toMatch(/v_autor := NEW\.motorista_id;/);
    // O defeito: usuario_id direto do motorista no VALUES.
    expect(corpo).not.toMatch(/VALUES\s*\(\s*NEW\.id,\s*NEW\.motorista_id/);
    expect(corpo).toMatch(/VALUES\s*\(\s*NEW\.id,\s*v_autor,/);
  });

  it('mantém os nomes de evento da linha do tempo e grava alterado_por', () => {
    for (const evento of [
      'motorista_iniciou_rota',
      'motorista_concluiu_rota',
      'rota_cancelada',
      'rota_expirada',
      'status_alterado',
    ]) {
      expect(corpo).toContain(`'${evento}'`);
    }
    expect(corpo).toMatch(/'alterado_por', v_sessao/);
    expect(corpo).toMatch(/'motorista_id', NEW\.motorista_id/);
    expect(corpo).toContain('INSERT INTO public.logs');
  });

  it('não recria o gatilho (evita gatilho duplicado em rotas)', () => {
    expect(executavel).not.toMatch(/CREATE (OR REPLACE )?TRIGGER/i);
    expect(executavel).not.toMatch(/DROP TRIGGER/i);
  });

  it('o rollback restaura o autor = motorista', () => {
    expect(rollback).toMatch(/VALUES\s*\(\s*NEW\.id,\s*NEW\.motorista_id/);
  });

  it('a sonda cobre gestor, motorista, sistema, sessão sem perfil e catálogo, e termina em RAISE', () => {
    expect(sonda).toContain('public.cancelar_rota(v_r1)');
    expect(sonda).toMatch(/' \| 1 OK:/);
    expect(sonda).toMatch(/' \| 2 OK:/);
    expect(sonda).toMatch(/' \| 3 OK:/);
    expect(sonda).toMatch(/' \| 4 OK:/);
    expect(sonda).toMatch(/' \| 5 OK:/);
    expect(sonda).toMatch(/RAISE EXCEPTION 'SONDA M93 \(desfeita\)/);
  });

  it('MIGRATIONS.md registra a Migration 93 com o arquivo', () => {
    const doc = ler(CAMINHO_DOC);
    expect(doc).toMatch(/### .*Migration 93/);
    expect(doc).toContain(ARQUIVO);
  });
});
