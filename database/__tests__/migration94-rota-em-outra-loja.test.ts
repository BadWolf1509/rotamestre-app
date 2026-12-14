// Guarda estática da Migration 94 (RPC `motoristas_com_rota_em_outra_loja` e
// trava de segunda rota em andamento em `iniciar_rota`). O comportamento se
// prova com a sonda (`database/sondas/20261214210000_sonda_migration94.sql`),
// que monta duas lojas, dois gestores e dois motoristas. Esta guarda garante
// as invariantes estruturais e a paridade entre as duas pastas.
import {
  CAMINHO_DOC,
  carregarMigration,
  itExisteNasDuasPastas,
  ler,
  lerSonda,
} from './_helpers/migration';

const ARQUIVO = '20261214210000_rota_em_outra_loja_e_trava_inicio.sql';
const ASSINATURA_RPC =
  'public.motoristas_com_rota_em_outra_loja(uuid, uuid[], date)';

const m = carregarMigration(ARQUIVO);
const { executavel, rollback } = m;
const sonda = lerSonda('20261214210000_sonda_migration94.sql');

/** Do `CREATE OR REPLACE FUNCTION <nome>(` até o primeiro `$$;` depois dele. */
const corpoDe = (sql: string, cabecalho: string): string => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return '';
  const fim = sql.indexOf('$$;', inicio);
  return fim < 0 ? '' : sql.slice(inicio, fim + 3);
};

const corpoRpc = corpoDe(
  executavel,
  'CREATE OR REPLACE FUNCTION public.motoristas_com_rota_em_outra_loja(',
);
const corpoIniciar = corpoDe(
  executavel,
  'CREATE OR REPLACE FUNCTION public.iniciar_rota(p_rota_id uuid)',
);

describe('Migration 94: rota em outra loja e trava do início', () => {
  itExisteNasDuasPastas(m);

  it('roda numa transação só', () => {
    expect(executavel).toMatch(/^\s*BEGIN;/m);
    expect(executavel).toMatch(/^\s*COMMIT;/m);
  });

  it('as duas funções são DEFINER com search_path vazio e dona postgres', () => {
    expect(corpoRpc).not.toBe('');
    expect(corpoIniciar).not.toBe('');
    expect(corpoRpc).toMatch(
      /STABLE\s+SECURITY DEFINER\s+SET search_path = ''/,
    );
    expect(corpoIniciar).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(executavel).toContain(
      `ALTER FUNCTION ${ASSINATURA_RPC} OWNER TO postgres;`,
    );
    expect(executavel).toContain(
      'ALTER FUNCTION public.iniciar_rota(uuid) OWNER TO postgres;',
    );
  });

  it('a RPC nova não abre para PUBLIC/anon e abre para authenticated', () => {
    expect(executavel).toContain(
      `REVOKE ALL ON FUNCTION ${ASSINATURA_RPC} FROM PUBLIC, anon;`,
    );
    expect(executavel).toContain(
      `GRANT EXECUTE ON FUNCTION ${ASSINATURA_RPC} TO authenticated, service_role;`,
    );
    expect(executavel).toMatch(
      /COMMENT ON FUNCTION public\.motoristas_com_rota_em_outra_loja\(uuid, uuid\[\], date\) IS\s+'Migration 94/,
    );
  });

  it('a RPC segue as regras do spec (gestor ativo, vínculo do motorista, teto, outra loja, situação)', () => {
    expect(corpoRpc).toMatch(
      /RETURNS TABLE \(motorista_id uuid, rotas_abertas int\)/,
    );
    expect(corpoRpc).toMatch(/cardinality\(p_motoristas\) <= 200/);
    expect(corpoRpc).toMatch(/r\.unidade_id <> p_unidade_id/);
    expect(corpoRpc).toMatch(
      /r\.status IN \('pendente', 'em_andamento'\) AND r\.data = p_data\)\s+OR r\.status = 'em_andamento'/,
    );
    expect(corpoRpc).toMatch(
      /g\.usuario_id = \(SELECT auth\.uid\(\)\)\s+AND g\.unidade_id = p_unidade_id\s+AND g\.papel::text = 'gestor'\s+AND g\.ativo = true/,
    );
    expect(corpoRpc).toMatch(
      /v\.usuario_id = r\.motorista_id\s+AND v\.unidade_id = p_unidade_id\s+AND v\.papel::text = 'motorista'\s+AND v\.ativo = true/,
    );
    expect(corpoRpc).toMatch(/GROUP BY r\.motorista_id/);
  });

  it('a RPC devolve só o id e a contagem: nada de loja, endereço ou nome', () => {
    const selectFinal = corpoRpc.slice(
      corpoRpc.indexOf('SELECT'),
      corpoRpc.indexOf('FROM public.rotas r'),
    );
    expect(selectFinal).toMatch(/SELECT r\.motorista_id, count\(\*\)::int\s*$/);
    expect(corpoRpc).not.toMatch(/\bendereco\b/);
    expect(corpoRpc).not.toMatch(/\bnome\b/);
    expect(selectFinal).not.toMatch(/unidade_id/);
  });

  it('iniciar_rota recusa a pendente com outra rota em andamento, por situacao_mudou', () => {
    const ramo = corpoIniciar.match(
      /IF v_status = 'pendente' AND EXISTS \(([\s\S]*?)\) THEN\s+RETURN '([a-z_]+)';\s+END IF;/,
    );
    expect(ramo).not.toBeNull();
    const [, condicao, retorno] = ramo ?? ['', '', ''];
    expect(condicao).toMatch(/o\.motorista_id = auth\.uid\(\)/);
    expect(condicao).toMatch(/o\.id <> p_rota_id/);
    expect(condicao).toMatch(/o\.status = 'em_andamento'/);
    // Só conta rota de loja onde o motorista tem vínculo ativo (a mesma regra
    // que o corpo usa para a própria rota): a de loja com vínculo inativo ele
    // não vê nem conclui, e o travaria.
    expect(condicao).toMatch(
      /EXISTS \(\s*SELECT 1 FROM public\.usuario_unidades ou\s+WHERE ou\.usuario_id = auth\.uid\(\)\s+AND ou\.unidade_id = o\.unidade_id\s+AND ou\.ativo = true\s*\)/,
    );
    expect(retorno).toBe('situacao_mudou');
    // A trava vem antes de qualquer escrita.
    expect(corpoIniciar.indexOf(ramo?.[0] ?? '§')).toBeLessThan(
      corpoIniciar.indexOf('FOR NO KEY UPDATE;'),
    );
    expect(corpoIniciar.indexOf(ramo?.[0] ?? '§')).toBeGreaterThan(
      corpoIniciar.indexOf("IF v_status NOT IN ('pendente', 'em_andamento')"),
    );
  });

  it('iniciar_rota serializa os inícios do motorista antes da trava', () => {
    const lock =
      "PERFORM pg_advisory_xact_lock(hashtextextended('iniciar_rota:' || auth.uid()::text, 0));";
    const iLock = corpoIniciar.indexOf(lock);
    const iTrava = corpoIniciar.indexOf(
      "IF v_status = 'pendente' AND EXISTS (",
    );
    expect(iLock).toBeGreaterThan(-1);
    expect(iTrava).toBeGreaterThan(-1);
    expect(iLock).toBeLessThan(iTrava);
    expect(rollback).not.toContain('pg_advisory_xact_lock');
  });

  it('iniciar_rota não ganha retorno novo (o app publicado leria como iniciada)', () => {
    // Todo RETURN do corpo tem de ser um dos quatro literais conhecidos.
    const todos = corpoIniciar.match(/\bRETURN\b/g) ?? [];
    const permitidos =
      corpoIniciar.match(
        /\bRETURN '(sem_permissao|situacao_mudou|ja_iniciada|iniciada)';/g,
      ) ?? [];
    expect(todos.length).toBeGreaterThan(0);
    expect(permitidos.length).toBe(todos.length);
    expect(executavel).toContain(
      'REVOKE ALL ON FUNCTION public.iniciar_rota(uuid) FROM PUBLIC, anon;',
    );
    expect(executavel).toContain(
      'GRANT EXECUTE ON FUNCTION public.iniciar_rota(uuid) TO authenticated, service_role;',
    );
  });

  it('o rollback apaga a RPC e recria iniciar_rota sem a trava', () => {
    expect(rollback).toContain(`DROP FUNCTION IF EXISTS ${ASSINATURA_RPC};`);
    expect(rollback).toContain(
      'CREATE OR REPLACE FUNCTION public.iniciar_rota(p_rota_id uuid)',
    );
    expect(rollback).not.toMatch(/o\.status = 'em_andamento'/);
    expect(rollback).toMatch(/RETURN 'iniciada';/);
  });

  it('a sonda cobre os 8 casos e termina em RAISE', () => {
    for (let caso = 1; caso <= 8; caso++) {
      expect(sonda).toContain(`' | ${caso} OK:`);
    }
    expect(sonda).toContain('public.motoristas_com_rota_em_outra_loja(');
    expect(sonda).toContain('public.iniciar_rota(v_ra2)');
    // Caso 8: vínculo do motorista na outra loja desativado antes do início.
    expect(sonda).toMatch(
      /UPDATE public\.usuario_unidades SET ativo = false\s+WHERE usuario_id = v_m AND unidade_id = v_ub;/,
    );
    expect(sonda).toMatch(/RAISE EXCEPTION 'SONDA M94 \(desfeita\)/);
  });

  it('MIGRATIONS.md registra a Migration 94 com o arquivo', () => {
    const doc = ler(CAMINHO_DOC);
    expect(doc).toMatch(/### .*Migration 94/);
    expect(doc).toContain(ARQUIVO);
  });
});
