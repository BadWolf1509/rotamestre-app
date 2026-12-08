// Guarda estática da Migration 92 (bucket fotos-entrega: gestor ativo lê
// foto pela loja da rota quando enviada para a pasta legada de outra loja).
// O comportamento se prova com a sonda (`database/sondas/`), que monta o
// cenário como `authenticated`. Esta guarda garante invariantes estruturais,
// de segurança e de paridade entre `database/migrations` e `supabase/migrations`.
import {
  CAMINHO_DOC,
  carregarMigration,
  itExisteNasDuasPastas,
  ler,
  lerSonda,
  semComentarios,
} from './_helpers/migration';

const ARQUIVO = '20261208160000_fotos_entrega_gestor_pela_rota.sql';

const m = carregarMigration(ARQUIVO);
const { sql, executavel, rollback } = m;
const sonda = lerSonda('20261208160000_sonda_migration92.sql');

const trecho = (texto: string, inicio: string, fim: string) => {
  const i = texto.indexOf(inicio);
  if (i < 0) return '';
  const f = texto.indexOf(fim, i + inicio.length);
  return f < 0 ? '' : texto.slice(i, f + fim.length);
};

const corpoFuncao = trecho(
  executavel,
  'CREATE OR REPLACE FUNCTION public.foto_de_rota_da_minha_loja',
  '$$;',
);
const policySelect = trecho(
  executavel,
  'CREATE POLICY "fotos-entrega select"',
  ');\n',
);

describe('Migration 92: fotos de entrega pelo gestor da loja da rota', () => {
  itExisteNasDuasPastas(m);

  it('roda numa transação só', () => {
    expect(executavel).toMatch(/^\s*BEGIN;/m);
    expect(executavel).toMatch(/^\s*COMMIT;/m);
  });

  it('cria foto_de_rota_da_minha_loja DEFINER com search_path vazio e sem EXECUTE para anon', () => {
    expect(executavel).toMatch(
      /CREATE OR REPLACE FUNCTION public\.foto_de_rota_da_minha_loja\(\s*p_nome text,\s*p_owner uuid,\s*p_owner_id text\s*\)/,
    );
    expect(corpoFuncao).toMatch(/SECURITY DEFINER[\s\S]*SET search_path = ''/);
    expect(corpoFuncao).toMatch(/\bSTABLE\b/);
    expect(corpoFuncao).toMatch(/LANGUAGE plpgsql/);
    expect(executavel).toContain(
      'ALTER FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) OWNER TO postgres;',
    );
    expect(executavel).toContain(
      'REVOKE ALL ON FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) FROM PUBLIC, anon;',
    );
    expect(executavel).toContain(
      'GRANT EXECUTE ON FUNCTION public.foto_de_rota_da_minha_loja(text, uuid, text) TO authenticated, service_role;',
    );
  });

  it('valida UUID antes do cast e exige gestor ativo, dono vinculado à loja e parada da rota', () => {
    expect(corpoFuncao).not.toBe('');
    const formato = corpoFuncao.search(/!~\*? '\^\[0-9a-f\]/);
    const cast = corpoFuncao.indexOf('::uuid');
    expect(formato).toBeGreaterThan(-1);
    expect(cast).toBeGreaterThan(formato);

    expect(corpoFuncao).toMatch(/uu_gestor\.usuario_id = auth\.uid\(\)/);
    expect(corpoFuncao).toMatch(/uu_gestor\.ativo = true/);
    expect(corpoFuncao).toMatch(/uu_gestor\.papel::text = 'gestor'/);
    expect(corpoFuncao).toMatch(/r\.motorista_id = p_owner/);
    expect(corpoFuncao).toMatch(/FROM public\.usuario_unidades uu_dono/);
    expect(corpoFuncao).toMatch(/uu_dono\.unidade_id = r\.unidade_id/);
    expect(corpoFuncao).toMatch(/FROM public\.paradas p/);
    expect(corpoFuncao).toMatch(/p\.foto_url = p_nome/);
    expect(corpoFuncao).toMatch(/p\.foto_comprovante = p_nome/);
  });

  it('recria apenas a policy de SELECT preservando os ramos da M65 e chamando a função nova', () => {
    expect(executavel).toContain(
      'DROP POLICY IF EXISTS "fotos-entrega select" ON storage.objects;',
    );
    expect(executavel).not.toMatch(/"fotos-entrega (insert|delete)"/);
    expect(policySelect).not.toBe('');
    expect(policySelect).not.toMatch(
      /minhas_unidades_com_acesso|get_my_unidade_ids/,
    );
    expect(policySelect).toMatch(/TO authenticated/);
    expect(policySelect).toMatch(/public\.foto_de_rota_minha\(name\)/);
    expect(policySelect).toMatch(
      /public\.foto_de_rota_da_minha_loja\(name, owner, owner_id\)/,
    );
    expect(policySelect).toMatch(/'perfis'/);
    expect(policySelect).toMatch(/'incidentes'/);
  });

  it('rollback colável restaura a policy da Migration 65 antes de remover a função nova', () => {
    expect(rollback).toMatch(/^BEGIN;/m);
    const selectRollback = trecho(
      rollback,
      'CREATE POLICY "fotos-entrega select"',
      ');\n',
    );
    expect(selectRollback).toMatch(/public\.foto_de_rota_minha\(name\)/);
    expect(selectRollback).not.toMatch(/foto_de_rota_da_minha_loja/);
    expect(rollback).toContain(
      'DROP FUNCTION IF EXISTS public.foto_de_rota_da_minha_loja(text, uuid, text);',
    );
    expect(
      rollback.indexOf('CREATE POLICY "fotos-entrega select"'),
    ).toBeLessThan(
      rollback.indexOf(
        'DROP FUNCTION IF EXISTS public.foto_de_rota_da_minha_loja',
      ),
    );
    expect(rollback).toMatch(/^COMMIT;/m);
  });

  it('a sonda cobre os 12 casos e termina desfeita por RAISE', () => {
    expect(sonda).toMatch(/SONDA M92 \(desfeita\)/);
    const casos = Array.from({ length: 12 }, (_, i) => String(i + 1));
    for (const caso of casos) {
      expect(sonda).toContain(`' | ${caso} OK: `);
    }
    for (const nome of ["'perfis/x.jpg'", "'zzz/yyy/x.jpg'", "'/sub/x.jpg'"]) {
      expect(sonda).toContain(nome);
    }
    const ultimoRaise = sonda.lastIndexOf('RAISE EXCEPTION');
    expect(sonda.slice(ultimoRaise)).toMatch(
      /^RAISE EXCEPTION 'SONDA M92 \(desfeita\):%', r;\s*END\s*\$\$;\s*$/,
    );
    expect(semComentarios(sonda)).not.toMatch(/\bDELETE\s+FROM\b/i);
  });

  it('MIGRATIONS.md registra a Migration 92 com o arquivo', () => {
    const doc = ler(CAMINHO_DOC);
    expect(doc).toMatch(/### .*Migration 92: /);
    expect(doc).toContain(ARQUIVO);
  });

  it('texto neutro nos arquivos públicos', () => {
    const doc = ler(CAMINHO_DOC);
    const entrada = doc.slice(doc.search(/### .*Migration 92: /));
    const publicos = [sql, sonda, entrada].join('\n').toLowerCase();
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
