# Confirmar o local da parada — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** toda parada salva tem pino de porta — número do Google ou ponto confirmado pelo gestor num mapa — e o ponto confirmado é lembrado pela loja.

**Architecture:** a escolha de endereço passa a devolver também a precisão (`exata` | `aproximada` | `confirmada`). Pino `aproximada` bloqueia o salvar até o gestor confirmar numa janela de mapa com pino fixo no centro; a confirmação grava em `locais_confirmados` (por loja), que é consultada antes do Google na próxima escolha do mesmo endereço.

**Tech Stack:** Expo/React Native + TypeScript, react-hook-form + Zod, Supabase (Postgres + RLS), MapLibre (`maplibre-gl` na web, `@maplibre/maplibre-react-native` no nativo), Jest.

**Spec:** `docs/superpowers/specs/2026-12-15-confirmar-local-da-parada-design.md`

## Global Constraints

- Tudo em PT-BR (código novo, textos, commits). Logs via `logger.warn(msg, erro)`; nunca `console`.
- Sem `as any` em produção. Nunca declarar componente dentro do render de outro.
- Erro cruzado: mensagem em `endereco`, causa em lat/lng/precisão → limpar com `clearErrors('endereco')` ao resolver.
- Mapa web: `configureMaplibreWorker()` antes de `new maplibregl.Map`, estilo por `getOpenFreeMapStyle()`; nativo: `mapStyle={OPENFREEMAP_STYLE_URL}`. Cor do pino de `CORES_SOBRE_O_MAPA`. **Nada clicável dentro de `<Marker>`** — o pino é uma View por cima do mapa.
- Função com variante `.web` é chamada com `void`, nunca `.catch`.
- Migration: prefixo `YYYYMMDDhhmmss`, arquivo idêntico em `database/migrations/` e `supabase/migrations/`, linha em `database/MIGRATIONS.md` (Migration 96). Aplicar em produção **só com OK do usuário** (CLI `db query --remote`, sonda transacional antes).
- Textos fixos: aviso `Localização aproximada`; botão `Confirmar no mapa`; link `Ajustar no mapa`; selo `Local confirmado`; erro `Confirme o local no mapa.`; instrução da janela `Arraste o mapa até a porta`; botões `Cancelar` / `Confirmar local`.
- `npm run lint`, `npm run type-check`, `npm run typecheck:tests` e `npm test` verdes ao fim de cada tarefa que toca código.

## Review Focus

1. Gestor confirma o local e depois edita o texto do endereço → precisão zera junto com lat/lng; salvar volta a exigir escolha/confirmação (Task 8).
2. Memória da loja indisponível (rede, RLS, 4xx) na leitura ou na gravação → o cadastro segue: leitura falha = fluxo normal do Google; gravação falha = o ponto confirmado vale para esta parada e um `logger.warn` registra, sem travar o salvar (Tasks 3 e 7).
3. Google esgotado (429) → Photon → sempre `aproximada`, pedindo confirmação (Task 4).
4. Mesmo endereço com ", Brasil" vs ", Brazil", acentos, caixa e espaços diferentes → mesma chave (Task 1).
5. Editar parada antiga sem mudar o endereço → nenhuma exigência; "Ajustar no mapa" grava o novo ponto na parada e na memória (Task 8).

---

### Task 1: Chave e tipos do local

**Files:**

- Create: `src/lib/locais/localDaParada.ts`
- Test: `src/lib/locais/__tests__/localDaParada.test.ts`

**Interfaces:**

- Produces:
  - `type PrecisaoDoLocal = 'exata' | 'aproximada' | 'confirmada'`
  - `const MENSAGEM_CONFIRMAR_LOCAL = 'Confirme o local no mapa.'`
  - `function chaveDoLocal(endereco: string): string`

- [ ] **Step 1: Testes que falham**

```ts
describe('chaveDoLocal', () => {
  it('ignora caixa, acento e espaços', () => {
    expect(
      chaveDoLocal('  Av. Rui  Barbosa, 592 - Torre, João Pessoa - PB '),
    ).toBe(chaveDoLocal('av. rui barbosa, 592 - torre, joao pessoa - pb'));
  });
  it('ignora o país no fim', () => {
    const base = 'R. X, 10 - Centro, Cabedelo - PB';
    expect(chaveDoLocal(`${base}, Brasil`)).toBe(chaveDoLocal(base));
    expect(chaveDoLocal(`${base}, Brazil`)).toBe(chaveDoLocal(base));
  });
  it('números diferentes dão chaves diferentes', () => {
    expect(chaveDoLocal('Rua X, 10 - Centro')).not.toBe(
      chaveDoLocal('Rua X, 430 - Centro'),
    );
  });
});
```

- [ ] **Step 2:** `npx jest src/lib/locais/__tests__/localDaParada.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar: `normalize('NFD')` + remover `\p{M}`, minúsculas, colapsar espaços, `trim`, tirar `/,\s*(brasil|brazil)$/`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** commit `feat(locais): chave normalizada do endereço e tipos de precisão`.

### Task 2: Migration 96 — `locais_confirmados`

**Files:**

- Create: `database/migrations/20261215180000_locais_confirmados.sql` e cópia idêntica em `supabase/migrations/`
- Modify: `database/MIGRATIONS.md`

**Interfaces:**

- Produces: tabela `public.locais_confirmados(id uuid pk default gen_random_uuid(), unidade_id uuid not null references unidades(id) on delete cascade, chave text not null check (length(chave) between 3 and 500), endereco text not null, latitude numeric not null check (latitude between -90 and 90), longitude numeric not null check (longitude between -180 and 180), confirmado_por uuid references usuarios(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (unidade_id, chave))`.

- [ ] **Step 1:** gerar com a skill `/new-migration`. RLS ligado; policies `locais_confirmados_select`, `_insert`, `_update` com `public.current_user_is_gestor_of_unidade(unidade_id)` (o `_update` em USING e WITH CHECK); sem policy de DELETE; GRANT `select, insert, update` a `authenticated`, nada a `anon`. Índice em `confirmado_por`. Gatilho de `updated_at` reaproveitando a função que as outras tabelas usam (procurar `updated_at` nas migrations). `confirmado_por` default `auth.uid()`.
- [ ] **Step 2:** rodar o agente `rls-policy-reviewer` sobre o arquivo → APPROVE (corrigir e repetir até aprovar).
- [ ] **Step 3:** sonda transacional em produção (`npx supabase db query --remote --read-only` não serve para DDL: a sonda é `BEGIN; <migration>; SET LOCAL role/claims de um gestor da loja A → insert/select ok; claims de gestor da loja B e de motorista → 0 linhas / recusa; ROLLBACK`). Resultado esperado: as três expectativas confirmadas no output. **Pedir OK do usuário antes de rodar com `--yes`.**
- [ ] **Step 4:** com OK, aplicar e registrar (ver memória "db push não é seguro": aplicar pelo CLI e registrar com RETURNING). Conferir com `select count(*) from pg_policies where tablename='locais_confirmados'` → 3.
- [ ] **Step 5:** commit `feat(db): locais confirmados por loja (Migration 96)`.

### Task 3: Acesso à memória da loja

**Files:**

- Create: `src/lib/locais/locaisConfirmados.ts`
- Test: `src/lib/locais/__tests__/locaisConfirmados.test.ts`

**Interfaces:**

- Consumes: `chaveDoLocal` (Task 1).
- Produces:
  - `buscarLocalConfirmado(unidadeId: string, endereco: string): Promise<Coordenadas | null>` — `select latitude, longitude ... eq(unidade_id).eq(chave).maybeSingle()`; erro → `logger.warn` + `null`.
  - `guardarLocalConfirmado(unidadeId: string, endereco: string, coordenadas: Coordenadas): Promise<boolean>` — `upsert({ unidade_id, chave, endereco, latitude, longitude }, { onConflict: 'unidade_id,chave' })`; erro → `logger.warn` + `false`.

- [ ] **Step 1: testes que falham** (mock do `supabase` como nos testes vizinhos): `buscar` devolve `{latitude:-7.1, longitude:-34.8}` quando a linha existe; `null` sem linha; `null` e `logger.warn` chamado quando o client devolve `error`; `buscar` chama `.eq('chave', chaveDoLocal(endereco))`; `guardar` chama upsert com `onConflict: 'unidade_id,chave'` e devolve `true`; com `error` devolve `false` e chama `logger.warn`; `unidadeId` vazio → `buscar` devolve `null` sem consultar.
- [ ] **Step 2:** `npx jest src/lib/locais` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npx jest src/lib/locais` → PASS.
- [ ] **Step 5:** commit `feat(locais): ler e gravar a memória de locais da loja`.

### Task 4: Precisão no geocoding e número enxertado

**Files:**

- Modify: `src/lib/geocoding.ts`
- Test: `src/lib/__tests__/geocoding.resolverSugestao.test.ts`

**Interfaces:**

- Consumes: `PrecisaoDoLocal` (Task 1); `googlePlacesService.getPlaceDetails` (já devolve `numero`).
- Produces: `geocodingService.resolverSugestao(sugestao: UnifiedPlaceSuggestion, opcoes: { sessionToken?: string; numeroDigitado?: string; descricaoComNumero?: string; locationBias?: Coordenadas }): Promise<{ coordenadas: Coordenadas; precisao: 'exata' | 'aproximada'; descricao: string } | null>`. `getCoordinates` continua existindo (lote usa) e passa a delegar a ele.

Regras (da spec):

- Google com `details.numero` não vazio → `exata`, `descricao = sugestao.description`.
- Google sem número, ViaCEP, Photon, fallback do Photon → `aproximada`.
- `numeroDigitado` presente e `sugestao.description` sem número: chamar `googlePlacesService.buscarSugestoes(descricaoComNumero, sessionToken, locationBias)`; se a 1ª sugestão contém `numeroDigitado` no texto, pedir **só o detalhe dela**; com `numero` no detalhe → `exata` com a descrição dela. Caso contrário, detalhe da sugestão original (`aproximada`). Um único `getPlaceDetails` por chamada.

- [ ] **Step 1: testes que falham:** (a) Google com `numero: '592'` → `{precisao:'exata'}`; (b) Google com `numero: ''` → `aproximada`; (c) `source:'viacep'` → `aproximada` via Photon; (d) detalhe nulo (429) → Photon → `aproximada`; (e) enxerto com 1ª sugestão `"Rua X, 430 - Centro, Cidade - PB"` e detalhe com `numero:'430'` → `exata`, `descricao` dela, e `getPlaceDetails` chamado **uma** vez com o place_id dela; (f) enxerto cuja nova 1ª sugestão não contém `430` → detalhe da original uma vez, `aproximada`; (g) Google esgotado (`googleEsgotadoAte` não nulo) no enxerto → não chama `buscarSugestoes`.
- [ ] **Step 2:** `npx jest src/lib/__tests__/geocoding.resolverSugestao.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS, e `npx jest src/lib/__tests__ src/lib/nova-entrega` sem regressão.
- [ ] **Step 5:** commit `feat(geocoding): precisão do resultado e busca com o número digitado`.

### Task 5: `AddressAutocomplete` entrega a precisão e consulta a memória

**Files:**

- Modify: `src/components/AddressAutocomplete.tsx`
- Test: `src/components/__tests__/AddressAutocomplete.precisao.test.tsx`

**Interfaces:**

- Consumes: `resolverSugestao` (Task 4), `buscarLocalConfirmado` (Task 3).
- Produces:
  - prop nova `unidadeId?: string` (entra na comparação do `memo`).
  - `onSelectAddress(address, placeId, coordinates?, dadosDoEndereco?, precisao?: PrecisaoDoLocal)` — 5º argumento novo; chamadores atuais seguem compilando.

Ordem em `handleSelectSuggestion`: monta `finalAddress` como hoje → com `unidadeId`, `buscarLocalConfirmado(unidadeId, finalAddress)`; achou → `onSelectAddress(finalAddress, placeId, ponto, undefined, 'confirmada')` **sem** chamar o Google → senão `resolverSugestao(sugestao, { sessionToken, numeroDigitado, descricaoComNumero: finalAddress, locationBias })`; quando a precisão vier `exata` de uma sugestão com número, `finalAddress` passa a ser a `descricao` devolvida. Sugestão que já traz coordenada (Photon) → `aproximada`.

- [ ] **Step 1: testes que falham:** memória com ponto → `onSelectAddress` com `'confirmada'` e `getPlaceDetails` não chamado; sem memória + Google com número → `'exata'`; sem `unidadeId` → memória não consultada; sugestão Photon com coordenada → `'aproximada'`.
- [ ] **Step 2:** `npx jest src/components/__tests__/AddressAutocomplete` → FAIL nos novos.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS em todos os testes de `AddressAutocomplete`.
- [ ] **Step 5:** commit `feat(endereco): autocomplete devolve a precisão e usa os locais da loja`.

### Task 6: Janela "Confirmar local"

**Files:**

- Create: `src/components/locais/ConfirmarLocalModal.tsx` (nativo), `src/components/locais/ConfirmarLocalModal.web.tsx`, `src/components/locais/types.ts`
- Modify: `knip.jsonc` (a variante `.web` entra em `entry`)
- Test: `src/components/locais/__tests__/ConfirmarLocalModal.test.tsx`

**Interfaces:**

- Produces: `ConfirmarLocalModal(props: ConfirmarLocalModalProps)` com `interface ConfirmarLocalModalProps { visivel: boolean; endereco: string; inicial: Coordenadas; onConfirmar: (ponto: Coordenadas) => void; onCancelar: () => void }`.

Comportamento: Modal do design system; mapa zoom 17 centrado em `inicial`; pino desenhado como View absoluta no centro (ponta no centro exato), `pointerEvents="none"`; texto do endereço e `Arraste o mapa até a porta`. Confirmar lê o centro: web `map.getCenter()`; nativo o último centro de `onRegionDidChange` (ou `mapRef.getCenter()`), começando em `inicial`. testID `confirmar-local-mapa` no contêiner e `mapa-web-carregando` enquanto o web não emitiu `load` (mesmo padrão do mini-mapa).

- [ ] **Step 1: testes que falham** (com os mocks de MapLibre já usados no projeto): sem arrastar, `Confirmar local` chama `onConfirmar(inicial)`; após um `onRegionDidChange` simulado com centro `[-34.80, -7.10]`, chama `onConfirmar({latitude:-7.10, longitude:-34.80})`; `Cancelar` chama `onCancelar` e não `onConfirmar`.
- [ ] **Step 2:** `npx jest src/components/locais` → FAIL.
- [ ] **Step 3:** implementar as duas variantes.
- [ ] **Step 4:** PASS; `npm run scan:morto` vazio.
- [ ] **Step 5:** commit `feat(locais): janela de confirmar o local com pino fixo no centro`.

### Task 7: Bloco do local no formulário + hook

**Files:**

- Create: `src/components/locais/LocalDaParada.tsx`, `src/hooks/locais/useLocalDaParada.ts`
- Test: `src/hooks/locais/__tests__/useLocalDaParada.test.ts`, `src/components/locais/__tests__/LocalDaParada.test.tsx`

**Interfaces:**

- Consumes: `ConfirmarLocalModal` (Task 6), `guardarLocalConfirmado` (Task 3), `PrecisaoDoLocal`.
- Produces:
  - `useLocalDaParada({ unidadeId, setValue, clearErrors }: { unidadeId: string | null; setValue: (campo: 'latitude' | 'longitude' | 'precisao', valor: number | PrecisaoDoLocal | undefined) => void; clearErrors: (campo: 'endereco') => void }) => { janelaAberta: boolean; abrirJanela: () => void; fecharJanela: () => void; confirmar: (endereco: string, ponto: Coordenadas) => Promise<void> }` — `confirmar` faz `setValue` de lat/lng, `precisao='confirmada'`, `clearErrors('endereco')`, fecha a janela e chama `guardarLocalConfirmado` (falha não desfaz nada).
  - `LocalDaParada(props: { precisao?: PrecisaoDoLocal; endereco: string; coordenadas?: Coordenadas; local: ReturnType<typeof useLocalDaParada> })` — renderiza, por precisão: `exata` → link `Ajustar no mapa`; `confirmada` → selo `Local confirmado` + `Ajustar no mapa`; `aproximada` → aviso âmbar `Localização aproximada` + botão `Confirmar no mapa`; sem coordenadas → nada. Monta o `ConfirmarLocalModal`.

- [ ] **Step 1: testes que falham:** hook — `confirmar` define lat/lng/precisão, limpa o erro, fecha e chama `guardarLocalConfirmado(unidadeId, endereco, ponto)`; `guardar` devolvendo `false` não reverte nada; `unidadeId` nulo não chama `guardar`. Componente — cada precisão mostra o texto fixo certo; tocar `Confirmar no mapa` abre a janela.
- [ ] **Step 2:** `npx jest src/hooks/locais src/components/locais` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(locais): bloco do local da parada com confirmação no mapa`.

### Task 8: Ligar nos formulários

**Files:**

- Modify: `src/hooks/useNovaEntrega.ts` (schema), `src/components/gestor/nova-entrega/FormularioParada.tsx`, `src/lib/schemas/parada.ts` (`paradaModalSchema`), `src/components/gestor/mapa-rota/useCamposEnderecoParada.ts`, `src/components/gestor/mapa-rota/CamposParadaModal.tsx`, `src/components/gestor/mapa-rota/useAddStopForm.ts`, `src/components/gestor/mapa-rota/useEditStopForm.ts`, `app/gestor/nova-entrega.tsx` / `app/gestor/mapa-rota.tsx` só para repassar o `unidadeId`.
- Test: `src/components/gestor/nova-entrega/__tests__/FormularioParada.test.tsx`, `src/components/gestor/mapa-rota/__tests__/{useCamposEnderecoParada,useAddStopForm,useEditStopForm}.test.ts`, `src/hooks/__tests__/` do schema da Nova Entrega.

**Interfaces:**

- Consumes: Tasks 5 e 7.
- Os dois schemas ganham `precisao: z.enum(['exata','aproximada','confirmada']).optional()` e a regra: `precisao === 'aproximada'` → issue `MENSAGEM_CONFIRMAR_LOCAL` em `['endereco']`. (`paradaModalSchema` vira `.superRefine`; conferir quem usa `.shape`.)
- `unidadeId`: Nova Rota = `unidadeAtiva.id`; modais = `rota.unidade_id`.

Comportamento:

- Escolher sugestão grava a precisão recebida; digitar no endereço zera lat/lng **e** precisão.
- Modais: o caminho que geocodifica pelo Photon **no salvar** não salva mais direto: grava lat/lng, `precisao='aproximada'`, `setError('endereco', MENSAGEM_CONFIRMAR_LOCAL)` e retorna.
- Editar parada com endereço inalterado: precisão fica `undefined` (sem exigência); `Ajustar no mapa` disponível porque há coordenada.

- [ ] **Step 1: testes que falham:** Nova Rota — submit com `precisao:'aproximada'` mostra `Confirme o local no mapa.` e não chama `onAdd`; com `'exata'`/`'confirmada'` salva; digitar depois de confirmar volta a bloquear. Modal adicionar — texto digitado sem sugestão + Photon ok → não chama a RPC `inserir_parada`, erro no endereço. Modal editar — endereço inalterado salva sem exigir; `aproximada` bloqueia.
- [ ] **Step 2:** `npx jest src/components/gestor src/hooks/__tests__` → FAIL nos novos.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npm test` inteiro PASS; `npm run lint`, `npm run type-check`, `npm run typecheck:tests` sem erro.
- [ ] **Step 5:** commit `feat(paradas): exigir local confirmado quando o pino é aproximado`.

### Task 9: Validar, documentar e abrir PR

**Files:**

- Modify: `CLAUDE.md` (Phonebook: uma linha "Local da parada: precisão e memória da loja" apontando `src/lib/locais/`, `ConfirmarLocalModal`, Migration 96), `docs/PROJECT_CONTEXT.md` só se houver estado novo a registrar.

- [ ] **Step 1:** `npm run build:web` e servir a `dist` (memória "Worktree/Metro": export `--clear`, porta 8083). No navegador, logado (login é do usuário): Nova Rota → endereço sem número → aviso → `Confirmar no mapa` → mapa sai de "Carregando…" → arrastar → confirmar → salvar a parada. Escolher de novo o mesmo endereço → chega `Local confirmado` sem chamar `google-place-details` (conferir em `read_network_requests`). Endereço com número → `Ajustar no mapa` apenas. Screenshot de cada estado.
- [ ] **Step 2:** conferir no banco a linha em `locais_confirmados` com o ponto arrastado.
- [ ] **Step 3:** Android (dev client + Metro): abrir a janela, arrastar com `input motionevent DOWN/MOVE/UP`, confirmar; o ponto gravado bate com o centro.
- [ ] **Step 4:** commit da documentação; push; PR para `main` com o resumo da investigação, as decisões da spec e a verificação; pedir revisão (`superpowers:requesting-code-review`).
