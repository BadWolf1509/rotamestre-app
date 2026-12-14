# Fila de rotas do motorista e aviso de rota em outra loja — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a gestora é avisada ao lançar ou trocar o motorista de uma rota quando ele tem rota aberta em outra loja naquele dia; o motorista vê na Início as outras rotas abertas dele e pode trazer uma pendente de hoje para cima antes de iniciar.

**Architecture:** Parte A (Tasks 1–4) = Migration 94 (RPC `motoristas_com_rota_em_outra_loja` só com contagem + trava de segunda rota em andamento em `iniciar_rota`) e o app do gestor (seletor, Nova Entrega, Trocar Motorista); vai ao ar pela Vercel. Parte B (Tasks 5–7) = `useLoadActiveRoute` devolve `outrasRotas` e respeita uma `rotaPreferidaId` guardada no aparelho; a Início mostra a seção "Outras rotas"; exige build Android. Cada parte é um PR.

**Tech Stack:** Postgres/Supabase (plpgsql, RLS), React Native + Expo Router, TypeScript, Jest + `@testing-library/react-native`, AsyncStorage.

**Spec:** `docs/superpowers/specs/2026-12-14-fila-de-rotas-do-motorista-design.md`

## Global Constraints

- Nada de nome de loja, endereço, parada ou cliente de uma loja chega a outra; a RPC devolve só `motorista_id` e `rotas_abertas`.
- O único caminho para iniciar rota continua sendo `startRoute` (`src/hooks/route-status/useRouteActions.ts`); "Fazer esta primeiro" só troca a rota do cartão.
- A trava de `iniciar_rota` devolve `'situacao_mudou'` (nunca um retorno novo): o app publicado lê qualquer outro texto como "iniciada".
- Aviso é confirmação, nunca bloqueio; falha da RPC = `logger.warn` + contagem 0.
- Coluna `date` nunca passa por `new Date()`; hoje = `getTodayISO()` (`src/lib/dateUtils.ts`); exibição = `formatDateBR`.
- `logger.warn(msg, erro)` com no máximo 2 argumentos; `void` em promessa solta de função com variante `.web`.
- Texto neutro no `MIGRATIONS.md`: nada de "falha", "vaza", "brecha", "ataque", "explor", "vulnerab" (as guardas das Migrations 70–74 e 92 leem até o fim do arquivo).
- Banco único = produção: aplicar a migration só com OK do usuário; sonda transacional antes (controle e com o corpo) e depois.
- Copy fixa: rótulo "Rota em aberto em outra loja"; confirmação título "Motorista com rota em outra loja", texto "{nome} tem {n} rota(s) em aberto em outra loja neste dia. Combine com a outra loja antes de lançar, para não repetir serviço.", botões "Lançar mesmo assim" / "Trocar mesmo assim"; seção "Outras rotas"; botão "Fazer esta primeiro".

## Review Focus

- Gestora troca a data da Nova Entrega depois de escolher o motorista → o rótulo e a confirmação passam a valer para a nova data (teste na Task 3).
- Resposta lenta da RPC de uma loja/data anterior chega depois da atual → é descartada pelo contador de requisição (teste na Task 3).
- Motorista prefere uma rota e ela é cancelada pela gestora → a preferência some e o cartão volta à regra padrão, sem tela vazia (teste na Task 5).
- Retrato guardado pela versão anterior do app (sem `outrasRotas`) é lido offline → seção vazia, sem quebrar (teste na Task 5).
- Motorista tenta iniciar a rota preferida enquanto outra já foi iniciada em outro aparelho → `situacao_mudou`, recarga mostra a em andamento (sonda na Task 1 + teste existente de `startRoute` com `situacao_mudou`).

---

### Task 1: Migration 94 — RPC de contagem e trava em `iniciar_rota`

**Files:**

- Create: `database/migrations/20261214210000_rota_em_outra_loja_e_trava_inicio.sql` (e cópia idêntica em `supabase/migrations/`)
- Create: `database/sondas/20261214210000_sonda_migration94.sql`
- Create: `database/__tests__/migration94-rota-em-outra-loja.test.ts`
- Modify: `database/MIGRATIONS.md` (entrada da Migration 94, abaixo da 93)

**Interfaces:**

- Produces: `public.motoristas_com_rota_em_outra_loja(p_unidade_id uuid, p_motoristas uuid[], p_data date) RETURNS TABLE (motorista_id uuid, rotas_abertas int)`; `public.iniciar_rota(uuid)` com a mesma assinatura e os mesmos retornos.

- [ ] **Step 1: Escrever a sonda** (modelo: `database/sondas/20261214190000_sonda_migration93.sql`, resumo `N OK | N FALHOU`, desfeita por `RAISE EXCEPTION`). Cenário: lojas A e B; gestor GA (ativo em A), gestor GB (só B); motorista M (vínculo ativo em A e B); motorista X (só B). Casos:
  1. GA, `p_data = hoje`, M com rota pendente de hoje em B → `(M, 1)`.
  2. Mesma consulta, rota de M em B com data de amanhã → nada para `p_data = hoje`; `(M, 1)` para `p_data = amanhã`.
  3. M com rota `em_andamento` de ontem em B, `p_data = amanhã` → `(M, 1)`.
  4. Rotas de M na própria loja A não contam; rota `concluida`/`cancelada` em B não conta.
  5. GB chamando com `p_unidade_id = A` → vazio; GA pedindo X (sem vínculo em A) → vazio; 201 ids → vazio; anon → sem EXECUTE.
  6. `iniciar_rota` por M: sem outra em andamento → `iniciada`; com outra em andamento → `situacao_mudou`, status e paradas da rota inalterados; de novo na rota já iniciada → `ja_iniciada`.
  7. Catálogo: as duas funções DEFINER, `search_path` vazio, dona `postgres`; a nova sem EXECUTE de PUBLIC/anon e com EXECUTE de `authenticated`.

- [ ] **Step 2: Rodar a sonda sozinha (controle)** pelo MCP `execute_sql` (só o `DO`). Expected: casos 1–5 e 7 FALHOU (função não existe → erro capturado por caso), caso 6 FALHOU na recusa (inicia a segunda).

- [ ] **Step 3: Escrever a migration** com `BEGIN;`/`COMMIT;`, `-- ROLLBACK:` (restaura o corpo vivo de `iniciar_rota`, lido por `pg_get_functiondef`, e `DROP FUNCTION` da nova):
  - A RPC: `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`; regras da seção "Banco: RPC" do spec (gestor ativo de `p_unidade_id`, motorista com vínculo ativo de motorista em `p_unidade_id`, teto 200 ids, `unidade_id <> p_unidade_id`, `(status IN ('pendente','em_andamento') AND data = p_data) OR status = 'em_andamento'`, só linhas com contagem > 0); `ALTER ... OWNER TO postgres`; `REVOKE ALL ... FROM PUBLIC, anon`; `GRANT EXECUTE ... TO authenticated, service_role`; `COMMENT` citando "Migration 94".
  - `iniciar_rota`: corpo vivo + o teste "existe outra rota `em_andamento` do mesmo motorista (`id <> p_rota_id`)" logo depois do `IF v_status NOT IN (...)`, só quando `v_status = 'pendente'`, devolvendo `'situacao_mudou'`.

- [ ] **Step 4: Rodar corpo + sonda na mesma execução** (`execute_sql`, corpo sem `BEGIN/COMMIT`, depois o `DO`). Expected: `SONDA M94 (desfeita): 7 OK | 0 FALHOU`. Conferir depois: função viva inalterada (`position('motoristas_com_rota_em_outra_loja' in ...)` = 0 no catálogo) e zero linhas `sonda-m94-%` em `auth.users`.

- [ ] **Step 5: Guarda estática** `migration94-rota-em-outra-loja.test.ts` (modelo: `migration93-auditoria-autor-status-rota.test.ts`): `itExisteNasDuasPastas`; `BEGIN`/`COMMIT`; DEFINER + `search_path = ''` nas duas; `REVOKE ... FROM PUBLIC, anon` e `GRANT ... TO authenticated, service_role` da nova; corpo da nova não seleciona `endereco`, `nome` nem `unidade_id` no `RETURN`/`SELECT` final; `iniciar_rota` contém `'situacao_mudou'` dentro do ramo da outra em andamento e não contém retorno novo (lista exata de literais: `sem_permissao`, `situacao_mudou`, `ja_iniciada`, `iniciada`); rollback recria `iniciar_rota`; sonda tem os 7 casos e o `RAISE`; `MIGRATIONS.md` tem `### ... Migration 94` e o arquivo.

- [ ] **Step 6: Entrada no `MIGRATIONS.md`** (⏳ não aplicada; por quê, o que faz, alternativas, verificação, sonda medida) e rodar `npx jest database`. Expected: todas as suítes passam (inclusive 70–74 e 92 — texto neutro).

- [ ] **Step 7: Commit** `feat(db): aviso de rota em outra loja e trava de segunda rota em andamento (Migration 94)`.

- [ ] **Step 8: Pedir OK ao usuário para aplicar em produção.** Com o OK: `apply_migration` (sem `BEGIN/COMMIT`), alinhar `supabase_migrations.schema_migrations.version` a `20261214210000` com `UPDATE ... RETURNING`, rodar a sonda de novo (7/7), conferir resíduo, marcar ✅ no `MIGRATIONS.md`, commit.

### Task 2: Cliente da RPC e confirmação

**Files:**

- Create: `src/lib/gestor/rotasEmOutraLoja.ts`, `src/lib/gestor/__tests__/rotasEmOutraLoja.test.ts`
- Create: `src/lib/motorista/confirmarMotoristaComRotaEmOutraLoja.ts`, `src/lib/motorista/__tests__/confirmarMotoristaComRotaEmOutraLoja.test.ts`

**Interfaces:**

- Consumes: RPC da Task 1.
- Produces:
  - `buscarRotasEmOutraLoja(unidadeId: string, motoristaIds: string[], data: string): Promise<Map<string, number>>` — lança o erro do Supabase (quem chama decide); lista vazia → `Map` vazio sem chamar a RPC.
  - `confirmarMotoristaComRotaEmOutraLoja(showConfirm: ShowConfirmFn, motorista: { nome: string; rotasEmOutraLoja?: number } | null | undefined, acao: 'lancar' | 'trocar'): Promise<boolean>`
  - `ROTULO_ROTA_EM_OUTRA_LOJA = 'Rota em aberto em outra loja'`

- [ ] **Step 1: Testes que falham.**
  - `rotasEmOutraLoja`: chama `supabase.rpc('motoristas_com_rota_em_outra_loja', { p_unidade_id, p_motoristas, p_data })` e devolve `Map([['m1', 2]])` para `[{ motorista_id: 'm1', rotas_abertas: 2 }]`; `[]` de ids → não chama `rpc`; `error` → rejeita com ele.
  - `confirmar...`: `rotasEmOutraLoja` 0/undefined → `true` sem chamar `showConfirm`; 1 → `showConfirm` com título "Motorista com rota em outra loja", mensagem "Ana tem 1 rota em aberto em outra loja neste dia. Combine com a outra loja antes de lançar, para não repetir serviço.", `confirmText` "Lançar mesmo assim"; 2 com `'trocar'` → "2 rotas" e "Trocar mesmo assim"; devolve o que `showConfirm` resolve.
- [ ] **Step 2:** `npx jest src/lib/gestor/__tests__/rotasEmOutraLoja.test.ts src/lib/motorista/__tests__/confirmarMotoristaComRotaEmOutraLoja.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar nos dois arquivos; `ShowConfirmFn` importado de `confirmarMotoristaNuncaEntrou.ts`; plural pelo padrão do projeto (`rota`/`rotas`).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(gestor): consulta e confirmação de rota em outra loja`.

### Task 3: Seletor e Nova Entrega

**Files:**

- Modify: `src/hooks/nova-entrega/useMotoristaSelection.ts`, `src/components/gestor/nova-entrega/types.ts` (`MotoristaResumo.rotasEmOutraLoja?: number`), `src/hooks/useNovaEntrega.ts:179` (passa `dataRota`), `src/components/gestor/nova-entrega/MotoristaSeletor.tsx`, `app/gestor/nova-entrega.tsx` (`openReview`)
- Test: `src/hooks/nova-entrega/__tests__/useMotoristaSelection.test.ts`, teste do `MotoristaSeletor` (existente ou novo em `src/components/gestor/nova-entrega/__tests__/`), teste da Nova Entrega que cobre `openReview` (existente: procurar por `confirmarMotoristaNuncaEntrou` em `app/gestor/__tests__`)

**Interfaces:**

- Consumes: `buscarRotasEmOutraLoja`, `confirmarMotoristaComRotaEmOutraLoja`, `ROTULO_ROTA_EM_OUTRA_LOJA` (Task 2).
- Produces: `useMotoristaSelection(onError?: (m: string) => void, dataRota?: string)`.

- [ ] **Step 1: Testes que falham** em `useMotoristaSelection.test.ts` (mock de `@/lib/gestor/rotasEmOutraLoja`):
  - `rotasEmOutraLoja` 1 para o motorista devolvido pelo `Map`, 0 para os demais;
  - mudar `dataRota` no `rerender` chama `buscarRotasEmOutraLoja` de novo com a data nova e **não** recarrega a lista de motoristas (`buscarMotoristasAtivosDaLoja` uma vez só);
  - resposta da data antiga resolvida depois da nova é descartada;
  - `buscarRotasEmOutraLoja` rejeitando → `logger.warn` chamado, motoristas seguem com 0, `onError` não chamado.
- [ ] **Step 2:** `npx jest src/hooks/nova-entrega` → os novos FAIL.
- [ ] **Step 3:** Implementar: consulta separada num `useEffect` que depende de `[unidadeAtiva, dataRota, idsDosMotoristas]` (string com ids ordenados, não o array), com contador de requisição próprio, aplicando a contagem por `setMotoristas(prev => prev.map(...))`.
- [ ] **Step 4:** `MotoristaSeletor`: rótulo `ROTULO_ROTA_EM_OUTRA_LOJA` (com " (n)" quando > 1) junto dos rótulos existentes, quando `rotasEmOutraLoja > 0`; teste de render com e sem.
- [ ] **Step 5:** `openReview`: depois de `confirmarMotoristaNuncaEntrou`, `confirmarMotoristaComRotaEmOutraLoja(showConfirm, selectedDriver, 'lancar')`; recusa → `return`; teste: com `rotasEmOutraLoja: 1` e confirmação negada, a revisão não abre.
- [ ] **Step 6:** `npx jest src/hooks/nova-entrega src/components/gestor app/gestor` e `npm run type-check` → PASS.
- [ ] **Step 7: Commit** `feat(gestor): avisa na Nova Entrega quando o motorista tem rota em outra loja`.

### Task 4: Trocar Motorista

**Files:**

- Modify: `src/components/gestor/mapa-rota/ChangeDriverModal.tsx` (prop nova `rotaData?: string | null`), `app/gestor/mapa-rota.tsx:337` (`rotaData={rota.data}`)
- Test: o teste existente do `ChangeDriverModal` (procurar em `src/components/gestor/mapa-rota/__tests__`)

**Interfaces:**

- Consumes: `buscarRotasEmOutraLoja`, `confirmarMotoristaComRotaEmOutraLoja` (Task 2).

- [ ] **Step 1: Testes que falham:** no `handleConfirm`, com `rotaData` e o `Map` dando 1 para o escolhido, `showConfirm` é chamado com "Trocar mesmo assim" e, negado, `onConfirm` não é chamado; sem `rotaData`, a consulta não é feita; consulta rejeitando → `logger.warn` e `onConfirm` chamado normalmente.
- [ ] **Step 2:** `npx jest src/components/gestor/mapa-rota` → FAIL.
- [ ] **Step 3:** Implementar: no `handleConfirm`, depois da confirmação do "nunca entrou", buscar só para o escolhido (`[selectedMotoristaId]`, `unidadeId`, `rotaData`) com `isLoading` ligado durante a consulta.
- [ ] **Step 4:** mesmo comando + `npm run type-check` → PASS.
- [ ] **Step 5: Commit** `feat(gestor): avisa ao trocar para motorista com rota em outra loja`.
- [ ] **Step 6: Fechar a Parte A:** `npm run lint`, `npm run typecheck:tests`, `npx jest` (suíte inteira); validar no navegador com o protocolo do projeto (servir a `dist` local; login é do usuário) num motorista das duas lojas WJX; PR com o resultado. Mesclar só depois da Migration 94 aplicada (Task 1, Step 8).

### Task 5: Seleção com rota preferida e lista de outras rotas

**Files:**

- Create: `src/lib/motorista/rotaPreferida.ts` + `__tests__/rotaPreferida.test.ts` (AsyncStorage por motorista)
- Create: `src/lib/motorista/selecaoDaRota.ts` + `__tests__/selecaoDaRota.test.ts` (função pura)
- Modify: `src/hooks/route-status/useLoadActiveRoute.ts`, `src/lib/motorista/rotaGuardada.ts`, `src/context/route-status/types.ts`
- Test: `src/hooks/route-status/__tests__/useLoadActiveRoute.test.ts`, `src/lib/motorista/__tests__/rotaGuardada.test.ts`

**Interfaces:**

- Produces:
  - `type OutraRota = { id: string; unidade_nome: string; data: string | null; status: 'pendente' | 'em_andamento'; created_at: string; totalParadas: number; primeiraParada: string | null }` em `src/context/route-status/types.ts`
  - `selecionarRota(ativas: RotaQueryRow[], preferidaId: string | null, hoje: string): { selecionada: RotaQueryRow; outras: RotaQueryRow[]; outrasPendentes: number }`
  - `lerRotaPreferida(motoristaId: string): Promise<string | null>`, `gravarRotaPreferida(motoristaId: string, rotaId: string | null): Promise<void>` (chave `@rotamestre:rota_preferida`, registro `{ userId, rotaId }`, mesmo padrão de conta de `rotaGuardada.ts`)
  - `EstadoDaRotaAtiva` ganha `outrasRotas: OutraRota[]` e `preferirRota: (rotaId: string) => Promise<void>`; `RotaGuardada` ganha `outrasRotas?: OutraRota[]`.

- [ ] **Step 1: Testes que falham** de `selecionarRota`: em andamento vence a preferida; preferida pendente com `data <= hoje` vence a mais antiga; preferida com data futura é ignorada; preferida ausente cai na regra (data, depois `created_at`); `outrasPendentes` = pendentes menos a selecionada quando ela é pendente (igual ao cálculo de hoje, `useLoadActiveRoute.ts:176-178`).
- [ ] **Step 2: Testes que falham** de `rotaPreferida` (grava/lê por conta; outra conta → null; `null` apaga) e de `useLoadActiveRoute`: `outrasRotas` montada com **uma** chamada a `paradas` para as outras rotas (contar `from('paradas')`), `totalParadas` só reais pendentes e `primeiraParada` = menor `ordem`; preferida que deixou de estar aberta é apagada (`gravarRotaPreferida(id, null)`); `preferirRota` grava e recarrega; retrato guardado sem `outrasRotas` → `outrasRotas: []`.
- [ ] **Step 3:** `npx jest src/lib/motorista src/hooks/route-status` → os novos FAIL.
- [ ] **Step 4:** Implementar `selecaoDaRota.ts` e `rotaPreferida.ts`; em `buscarSnapshot`, ler a preferida, usar `selecionarRota` com `getTodayISO()`, buscar as paradas das outras numa consulta (`in('rota_id', ids)`, `status = 'pendente'`, `is_checkpoint` nulo ou verdadeiro, `order('ordem')`), devolver `outrasRotas` no snapshot e gravá-lo no retrato.
- [ ] **Step 5:** mesmo comando → PASS; `npm run type-check`.
- [ ] **Step 6: Commit** `feat(motorista): rota preferida e lista de outras rotas na carga da rota ativa`.

### Task 6: Contexto

**Files:**

- Modify: `src/context/route-status/RouteStatusProvider.tsx`, `src/context/route-status/types.ts` (`RouteStatusContextData` ganha `outrasRotas` e `preferirRota`)
- Test: teste existente do provider/contexto (procurar `RouteStatusProvider` em `__tests__`) e os mocks de contexto usados por telas (`grep -rn "pendingRoutesCount" src app --include=*.test.*`) — completar os mocks com `outrasRotas: []`, `preferirRota: jest.fn()`.

**Interfaces:**

- Consumes: `outrasRotas`, `preferirRota` (Task 5).
- Produces: `useRouteStatus().outrasRotas`, `useRouteStatus().preferirRota`.

- [ ] **Step 1:** teste que falha: o valor do contexto expõe `outrasRotas` e `preferirRota` com identidade estável entre renders sem mudança (padrão do provider).
- [ ] **Step 2:** implementar; `npx jest src/context app/motorista` e `npm run typecheck:tests` → PASS.
- [ ] **Step 3: Commit** `feat(motorista): expõe outras rotas no contexto da rota`.

### Task 7: Seção "Outras rotas" na Início

**Files:**

- Create: `src/components/motorista/home/MainCard/OutrasRotas.tsx` + teste em `src/components/motorista/home/MainCard/__tests__/OutrasRotas.test.tsx`
- Modify: `MainCardPending.tsx` (troca o selo "+N" pela seção), `MainCardActive.tsx` (seção sem botão), `MainCard.tsx`/`MainCard.types.ts` (props `outrasRotas`, `onPreferirRota`), `app/motorista/_screens/inicio.tsx` (passa do contexto)

**Interfaces:**

- Consumes: `OutraRota`, `preferirRota` (Tasks 5–6).
- Produces: `OutrasRotas({ rotas: OutraRota[]; hoje: string; onPreferir?: (id: string) => void })` — sem `onPreferir`, nenhum botão.

- [ ] **Step 1: Testes que falham** de `OutrasRotas`: lista vazia → `null`; mostra `unidade_nome`, "1 parada"/"3 paradas" e `primeiraParada`; data só quando `data !== hoje`, formatada por `formatDateBR`; botão "Fazer esta primeiro" só em pendente com `data <= hoje` e só com `onPreferir`; tocar chama `onPreferir(id)`.
- [ ] **Step 2:** `npx jest src/components/motorista/home` → FAIL.
- [ ] **Step 3:** Implementar com `Text`/tokens do design system e `MainCard.styles`; cabeçalho "Outras rotas" no estilo de `sectionLabel`.
- [ ] **Step 4:** `MainCardPending` usa `OutrasRotas` com `onPreferir` e remove o selo; `MainCardActive` usa sem `onPreferir`; `inicio.tsx` passa `outrasRotas`/`preferirRota` (`void preferirRota(id)`); ajustar testes existentes do selo "+N".
- [ ] **Step 5:** `npx jest src/components/motorista app/motorista`, `npm run type-check`, `npm run lint` → PASS.
- [ ] **Step 6: Commit** `feat(motorista): seção Outras rotas na Início com "Fazer esta primeiro"`.
- [ ] **Step 7: Fechar a Parte B:** suíte inteira; validar no aparelho Android pelo protocolo do projeto (dev client + Metro; conta de teste com duas pendentes de hoje em lojas diferentes: escolher a segunda, iniciar, conferir que a outra fica na seção sem botão; recriar a Activity e conferir que a preferência persiste); PR. Build de loja e Play Store só com OK do usuário.
