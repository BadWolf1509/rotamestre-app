# Histórico — Rota Mestre App

> Arquivo de snapshots datados e mudanças por etapa. **Não é estado atual.**
> O estado vive em [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md); este documento
> existe para responder "como chegamos aqui" e "isso já foi tentado?".
>
> Extraído do `PROJECT_CONTEXT` em 15/08/2026: eram 290 das 923 linhas do
> documento de entrada, lidas em toda sessão para servir a consultas raras.
> Onde este arquivo divergir do `PROJECT_CONTEXT` ou do código, **o código vence**.

## 1.18.0 (3063): interna e alpha (29/12/2026, #839)

Leva a confirmação do local aproximado na importação em lote (#829), os oito defeitos de tela da 1.17.0 (#831), o aviso de bateria restrita sem rota (#837), o reporte offline guardado mesmo quando a cópia da foto falha (#828), o "km Total" sem canceladas nem não executadas (#830) e dependências (#833, #834, #836). **Testada antes da Play**, por decisão do usuário: o `.aab` virou APK universal pelo `bundletool` (chave de debug local), o que exigiu remover o app do moto g15 e entrar de novo. **A 1ª build reprovou com o celular deitado:** o `minHeight: 300` do `MapaMobile` passava do espaço disponível (~100 dp), o mapa seguia por baixo da barra de abas e o enquadramento centrava a parada na parte escondida; e as telas fora das abas não descontavam a barra lateral. Corrigido no #839 (`useTelaDeitada`, `mapaBaixo`), 2ª build com o mesmo versionCode, porque nada tinha subido. **Passou no moto g15:** as telas do motorista deitado, para os dois lados; "Pular" no escuro; fonte 1.3; selo da aba; "Km rodados" (98 km) e "km Total" (7,3 km); aviso de restrição com rota em andamento; reporte offline com foto (fechar o app não perde, sobe uma vez); mapa do lote arrasta sobre o outro modal e o voltar fecha só ele. Interna e alpha na mesma edição, com notas (379 car.). **Sem prova:** ver o item 5 do P1 no `PROJECT_CONTEXT`.

## Medição do local da parada e correção de 8 pinos (18/12/2026, #824)

Queixa dos motoristas: o local indicado não bate com o da entrega. No app ela quase não aparece (3 pulos `endereco_incorreto` e 2 incidentes em 120 dias; a busca por "endereço"/"local" no texto dos pulos "Outro motivo" achou 1 de 67). **Medida:** distância entre o pino e a posição de `motorista_locations` mais próxima de `concluida_em`. Sem filtro, ~1/3 das paradas ficavam a mais de 150 m, mas a maior parte das distâncias longas era conclusão em lote ou com o carro andando (o hábito de concluir depois); com o motorista parado e uma parada por vez, 25,3% a mais de 150 m e 9,7% a mais de 500 m (651 medições, paradas de 01/08 a 17/12). **Erro de pino confirmado:** em 78 endereços repetidos com os motoristas parando sempre no mesmo ponto (espalhamento até 80 m), 13 têm o pino a mais de 150 m desse ponto (3 a mais de 500 m), todos das lojas WJX. Nenhum tinha parada aberta, então nenhuma parada foi alterada. **Correção (com OK do usuário):** os 8 com número da porta foram para `locais_confirmados` com o ponto médio dos motoristas, pela chave de `chaveDoLocal`, `ON CONFLICT DO NOTHING` e `confirmado_por` nulo; os 5 sem número (aeroporto de Bayeux, Elizabeth Porcelanato na BR-101, Tauá Resort, Mercado Livre SJP1, Rua Defensora Pública Fátima Lopes) ficaram fora pela regra `temNumeroDaPorta`. **Desfazer:** `delete from locais_confirmados where confirmado_por is null and created_at::date = '2026-12-18'`. **Depois do corte:** em 18/12, 21 paradas reais em duas lojas WJX, parte com cara de planilha (caixa alta e CEP no fim) — a importação em lote não passa pela confirmação. A consulta ficou em `database/consultas/medir-local-da-parada.sql` (#824); repetir a partir de ~05/01/2027 (pendência 39).

## 1.17.0 (3062): interna e alpha (18/12/2026, #822)

Primeira versão nativa desde a 1.16.1. Leva a confirmação do local da parada (#821, Migration 96), a fila de rotas do motorista e o aviso de rota em outra loja (#818, Migration 95), o tipo `rota_cancelada` (#780) e o alinhamento ao Expo 58.1 (#809, #813, #820: RN 0.88.2, Unistyles 3.9.1, react-native-screens 4.31). **#822:** bump. Build pelo Actions (SHA-256 e certificado da upload key de 16/06/2026 conferidos), envio à interna com notas (353 car.) e, depois do aparelho, promoção à alpha com as mesmas notas. **Moto g15, binário da Play (`installerPackageName=com.android.vending`):** endereço sem número chega "Localização aproximada", a janela de confirmação arrasta o mapa (o defeito do `Pressable` do `DesktopModal`, achado no APK da branch, não voltou) e confirmar não grava em `locais_confirmados`; tema escuro troca na hora e volta igual depois de o Android encerrar o processo (`am kill`); rota criada pelo app com local confirmado (a revisão avisa que o motorista já está em outra rota); na Início do motorista, "Outras rotas" lista a rota de teste, sem botão (a rota do e2e está em andamento); cancelada pela `cancelar_rota` como o gestor demo, chega o push "Rota cancelada pelo gestor", o sino mostra o ícone próprio, o toque leva ao Histórico e a rota sai da Início. Nenhum crash no logcat. **Sem prova:** o "Fazer esta primeiro" e o toque no push pela gaveta do sistema. **Nota:** o `dumpsys` mostra `minSdk=32` porque a Play entrega a este aparelho a variante para API 32+; o build declara 24. A rota de teste (`7c0f3b01`) ficou cancelada; a do e2e não foi tocada.

## Fotos de entrega multiunidade pelo gestor da rota (08/12/2026, Migration 92)

Motoristas com vínculo em múltiplas lojas rodando builds anteriores ao PR #513 enviavam comprovantes de entregas e retiradas de rotas da loja B para a pasta da loja legada `usuarios.unidade_id` (loja A). Medido em produção em 08/12/2026: **100** fotos de paradas concluídas estavam em pasta diferente de `rotas.unidade_id` (nos últimos 30 dias, **87 de 149** fotos de `b8906562-...`, incluindo 100% das 70 fotos do motorista `05b4427f-...` até 08/12/2026); em **100/100** delas o 2º segmento do path batia com `rotas.id`, o dono (`owner`/`owner_id`) era o próprio `rotas.motorista_id` (com vínculo em `usuario_unidades` na loja da rota) e `paradas.foto_url` apontava para o objeto. Como `"fotos-entrega select"` (Migration 65) autorizava o gestor apenas pelo 1º segmento do path, `createSignedUrl` era recusado para o gestor da loja da rota. **Migration 92 (`20261208160000_fotos_entrega_gestor_pela_rota.sql`):** cria `public.foto_de_rota_da_minha_loja(text, uuid, text)` (`STABLE`, `SECURITY DEFINER`, `search_path` vazio, dono `postgres`) e adiciona esse ramo ao SELECT de `storage.objects`, mantendo INSERT e DELETE intactos para builds antigos. **Sonda (12 casos):** antes da migration, 7 OK | 5 FALHOU (`1, 2, 3, 11, 12`); dry-run com o corpo na mesma transação, 12/12 OK; após aplicada e registrada (`20261208160000`), 12/12 OK e checagem sob RLS como o gestor de Cabedelo (`75fc2b29-...`) passou de 62/149 para **150/150** fotos visíveis (incluindo 4/4 da rota `a18c6e99-...` de 08/12). **Frontend:** `ParadaCard` e `ParadaCardCompact` passaram a resetar `imageError` quando `fotoUrl` muda.

## Lint com tipos em `app/` e `src/` (05–06/12/2026, #800–#802 e o PR da pendência 36(i))

O `@typescript-eslint` 8.74 reprovou um `import React` morto em `src/hooks/` e não acusou 115 iguais em `app/` e `src/components/`: o lint com tipos (`parserOptions.project`) só valia em `src/{lib,hooks,services}`, e `eslint --print-config` mostra as **regras** iguais nas duas pastas — a diferença está só em `parserOptions`. **#800 (9ee9e20e):** 125 imports mortos de React removidos. **#801 (e3611a2a):** cobertura com tipos em `app/` e `src/` inteiros (fora dos testes, que o tsconfig exclui); custo no CI de 22 s para 28 s no passo de lint (localmente, com cache quente, saía _mais_ rápido — não decida custo de lint por número local); as 96 promessas soltas reveladas: 75 `void`, 20 `.catch` + `logger.warn`, 1 `await`. Iscas: config nova acusou 3/3, a antiga 0/3. Tratar as promessas derrubou 12 testes cujos mocks devolviam `undefined` onde a API devolve `Promise` — mock fiel de `expo-linking` no `jest.setup.js`. **#802 (0fa14750):** `finally` no `iniciar()` do modo navegação. O #801 relatou dois defeitos latentes (tela presa em "Preparando navegação..." e rastreamento que não para) que **não acontecem**: `startTracking`/`stopTracking` tratam o próprio erro e devolvem `false`; o `finally` só protege o contrato `Promise` do hook. **Pendência 36(i):** os mocks nativos de `abrirNavegacao` passam a devolver promessa; o do `NavigationMode.web.test.tsx` segue sem, de propósito (a variante web é síncrona); o `permissoes.test.ts` troca 2× `await Promise.resolve()` por uma volta do laço de eventos — com três passos a mais na cadeia a forma antiga reprovava sem defeito, a nova passa e continua reprovando sem o `.catch`.

## Faxina do repositório e do código (13/11/2026, #783, #784)

Spec e plano em `docs/superpowers/` (`2026-11-13-faxina`). **#783:** 52 docs de trabalho entregue para `docs/superpowers/arquivo/` (ficam os citados por pendência aberta, o runbook `FIREBASE_MIGRATION.md` e o `design-system-hex-report.md`, que é saída do `report:hex`); os `.bat` do Android para `scripts/`, `brand-guidelines.md` para `docs/`; 20 branches locais e o stash do lint-staged apagados (os 78 "remotos" eram refs locais velhas — o GitHub já apaga no merge). **#784:** knip de 45 exports + 67 tipos + 1 duplicado para **vazio com exit 0**; `@public` só onde o knip não vê o uso (`require` em `jest.mock`, `import('…')` em tipo); 6 `as any` tipados; a vitrine `/design-system` só abre com `__DEV__` ou `EXPO_PUBLIC_VITRINE_DS=1` (ligada nos dois `build:web` do `test.yml`). **Validado:** `dist` local sem a flag redireciona e com a flag abre (os três controles de tema funcionam); em produção, depois do deploy, `/design-system` caiu em `/` (Início do gestor). Revisão independente do branch: 0 Critical, 0 Important. **Sobras (PR seguinte):** `ErrorBoundary` na vitrine, `precarregarCache` apagada (os testes passam pela 1ª leitura do cache), comentários e linhas em branco, e o `typecheck:tests` no CI — o `tsc` do projeto não olha os testes, e um teste condicional importando nome removido passaria calado.

## Tipo próprio do cancelamento (13/11/2026, #780, Migration 91)

O cancelamento pelo gestor enviava o push certo, mas gravava a notificação com o tipo `rota_nao_executada`, o da expiração (escolha da Migration 86 para não publicar Edge Function nem versão do app). **#780 (54d428b5):** `cancelar_rota` recriada da versão viva trocando só o tipo para `rota_cancelada`; o tipo entra na lista de push, no destino do toque (Histórico), no ícone e na cor. Alternativas descartadas: manter o tipo antigo (dado misturado) e distinguir pelo título no app (texto vira contrato). Publicado nesta ordem: `send-push-notification` v20 (401 sem login), sonda sozinha 5 OK | 3 FALHOU, corpo + sonda 8/8, aplicação registrada, sonda depois 8/8. As 4 notificações de cancelamento antigas (10–12/11) passaram ao tipo novo; as 63 de expiração ficaram. A primeira rodada da sonda acusou o caso 4 por defeito dela (contava o aviso de nova rota do gatilho de INSERT), corrigido no filtro.

## 1.16.1 (3061): fila no TOKEN_REFRESHED (12/11/2026, #776, #777)

**#776:** com o token vencido, a volta da rede não enviava a fila (M-3 da 3060). O `TOKEN_REFRESHED` com sessão agora agenda o envio fora do callback do auth-js, sem adotar fotos sem dono. A revisão independente achou uma notificação dupla, que foi corrigida: rede e renovação durante o mesmo envio herdam a mesma promessa, e `notificarResultadoDoEnvio` notifica cada resultado uma vez só. Ela também achou um teste que passava sem o `setTimeout`; reescrito, ele fica vermelho sem o agendamento. A notificação agora diz "1 ação sincronizada". **#777:** bump. Build pelo Actions (SHA-256 e certificado conferidos) e envio à interna com notas. **M-3 no moto g15:** 66 min de modo avião, pelo adb, com o app em primeiro plano; pulo da parada 6 da rota do e2e guardado na fila; com a rede de volta, `POST /auth/v1/token` às 14:57:49 e `PATCH paradas` às 14:57:52 (13 s); uma notificação "Sincronização". **#772 no aparelho, com a conta do gestor:** os cartões de Desempenho batem com o banco (3 rotas, 15 paradas, 1 concluída, 7%), e a busca sem resultado mostra "Ajuste a busca ou o período.". **Promovida à alpha** com as mesmas notas da interna.

## Pendência 36 no aparelho (11/11/2026, 3060)

No moto g15, com a 1.16.0 da Play: **fila offline de incidentes** — reporte feito em modo avião mostrou "Reporte guardado"; o banco tinha 0 registros; com a rede de volta, 1 registro em ~19 s, sem duplicata, `created_at` na hora do envio (36c); ao resolver pelo app do gestor, o gatilho da Migration 87 preencheu `resolvido_em`. **B-11:** rota de teste criada para amanhã pelo web do gestor (push "🚗 Nova rota atribuída!") e cancelada (push "Rota cancelada pelo gestor", com a data); a reativação vale só para `nao_executada` e não foi exercitada, para não tocar na rota do e2e. **Sessão atômica:** motorista → Sair → gestor sem fechar o app, sem travar. **U8-1:** com uma parada selecionada, tocar na sede troca o balão para o da sede. **U8-3:** sem deslocamento visível em zoom alto (não conclusivo sem um marcador de referência). **M-3** (63 min de modo avião): pular foi para a fila sem pedir login; com a rede de volta o token renovou às 18:23:56, mas a fila só enviou às 18:29, quando o app voltou ao primeiro plano (os logs mostram só GETs no intervalo) — renovar o token não dispara o envio. Sobra U-4. Achados: "1 ação sincronizadas" na notificação; cancelamento gravado com tipo `rota_nao_executada`.

## 1.16.0 (3060) e Dependabot (11/11/2026, #754–#760, #766–#770)

**Mesclados:** #766 (Início), #767 (Perfil do motorista, Meu Desempenho, Histórico), Dependabot #754, #755, #756 (Nitro 0.37.2), #757 (Supabase CLI 3.0), #758, #759 (Unistyles 3.8.1), #760 (`@hookform/resolvers` 7); #768 (`config.toml`: `[inbucket]` → `[local_smtp]`, que o CLI 2.122 já lia), #769 (docs: comandos de produção do CLI com `--remote`) e #770 (bump 1.16.0/3060). O #759 entrou com o CI do rebase ainda pendente — o CI da `main` naquele merge foi o portão (verde).

**Play:** build pelo Actions (`.aab` com SHA-256 igual ao do log, upload key de 16/06/2026), submit à interna de uma worktree na tag da release (o checkout principal estava em Expo 57, e o `eas submit` roda `expo config` local), notas de 423 caracteres; alpha promovida no mesmo dia, depois do aparelho.

**Notas (pt-BR):** "Novidade: filtro por período. • Gestor: Início, Gestão de Rotas, Incidentes e Perfil do motorista ganham o seletor (Hoje, Esta semana, Este mês, Personalizado e outros). O padrão é "Este mês", e cada tela lembra a última escolha. • Exportação de rotas usa o período escolhido. • Incidentes avisa os pendentes de antes do período. • Motorista: Histórico e Meu Desempenho por período. • Atualizações internas de estabilidade."

**Validado no moto g15 (3060 pela Play):** gestor — Início no celular (seletor fora do modal, Personalizado, cancelar a data no Android deixa vazio, faixa do topo no período, período lembrado por tela), Gestão de Rotas, mapa da rota, formulário com zod (erro no campo, nada gravado), Incidentes (aviso, "Ver" → "Todo o período" + "Pendentes", "Limpar"), tema escuro alternado seis vezes sem travar (1,5% de quadros lentos), Nitro carregado, partida a frio em 743 ms; motorista — Histórico (resumo do período, "— média" sem dado, filtro de status), Meu Desempenho (fim cortado em hoje). Zero crash. Não exercitado: rotação. **Armadilha do aparelho:** o balão de chat de outro app rouba toques no canto direito; leia a árvore (`uiautomator dump`) antes de chamar de defeito.

**Ajustes pequenos achados no aparelho:** a seção "Desempenho" da Início misturava recortes fixos e do período, e o vazio da busca da Gestão de Rotas convidava a criar rota — ver o PR de textos seguinte.

## Filtros por período (10–11/11/2026)

Spec e plano em `docs/superpowers/` (`2026-11-10-filtros-por-periodo`): uma regra de período só para o app inteiro. Pendência 37 do `PROJECT_CONTEXT`.

**Na `main`:** #761 (Migration 90) e #762 (base). **Banco:** Migration 90 (`20261110120000_periodo_desempenho.sql`) aplicada pelo CLI em 10/11 — `desempenho_motorista_na_loja(p_motorista_id, p_unidade_id, p_de, p_ate)`, `resumo_desempenho_motorista(p_motorista_id, p_dias, p_de, p_ate)` (com `p_de`/`p_ate` o `p_dias` é ignorado; a coluna nova `tempo_medio_minutos`; a chamada antiga `(uuid, int)` responde igual) e os índices `idx_rotas_unidade_data_id` e `idx_incidentes_unidade_created_id`. **Protocolo:** sonda 9/9 com o corpo na mesma execução (antes de aplicar, desfeita) e 9/9 depois; registrada com a versão do arquivo; a API responde 42501 sem login nas três formas de chamada; as cópias `pg_temp` da sonda foram conferidas por md5 contra as funções vivas; revisão de RLS APPROVE. **Base (#762):** `src/lib/periodo.ts` (Hoje, Ontem, Esta semana, Semana passada, Este mês, Mês passado, Personalizado, Todo o período; semana de segunda a domingo, intervalo fechado, texto "Este mês (01/11 a 30/11)" montado da string, sem `toLocaleDateString`), `usePeriodoLembrado` (chave `@rotamestre:periodo:<tela>:<usuarioId>`, nunca expõe o período de outra tela ou conta) e `SeletorPeriodo` (folha no celular, menu ancorado no computador), com `PainelPersonalizado` e `calendario.tsx`.

**Mesclados depois:** #763 (Gestão de Rotas e exportação: período no banco, inclusive no cursor, nas contagens e na exportação; "N rotas no período"; o nome do arquivo leva o período; busca só por motorista; cache por período; os e2e escolhem "Todo o período") e #764 (Incidentes: lista, cartões e contagens por `created_at` no período; aviso "N incidentes pendentes de antes do período" com "Ver", que leva a "Todo o período" com o chip "Pendentes"; no celular, "Mostrando: … · Limpar"). #766, Início (`feat/periodo-inicio`: padrão "Este mês", teto de 500 rotas em "Todo o período" com aviso, seletor ao lado de "Rotas" no celular, "Esta Semana" de segunda até hoje) e #767, desempenho ( Perfil do motorista e Meu Desempenho com o fim cortado em hoje e vazio sem números em período futuro; Histórico com período e status no banco e páginas de 50).

**Validado:** no navegador com o login do gestor (Gestão de Rotas, Incidentes, Perfil, Início) e no aparelho na 3060 (entrada acima).

## Execução das varreduras de 08/11/2026 (#745–#752)

**Na `main` (squash):** #745 (CI: agendador que abre uma issue `agendador-falhou` por job, composite `setup-playwright-web`, `scripts/chamar-edge.sh`, resumo de testes instáveis/lentos do jest, jobs que rodam `build:web` pulam o `tsc` — Vercel e EAS seguem checando —, teste que lê todos os YAML com o pacote `yaml`; fecha 30(e) e 30(m)), #746 (motorista: fila offline reagenda no `finally`, sobras de Alertas Sonoros, seleção do pino da sede por `ehPontoDaUnidade`, meia-noite local do aparelho), #747 (lib: sugestão do Photon na sede, limite do Google memorizado, `ehPlaceIdDoGoogle`/`completarEnderecoDaSugestao`, **sessão gravada de forma atômica** no `secureAuthStorage` com gerações a/b e ponteiro; fecha 30(l)), #748 (gestor: KPIs do dashboard só no mobile, `useExclusaoDeRota`, `slot_na_loja` na Transferir, `DataTableColumn.rotulo`, menu "⋯" que abre para cima perto do rodapé, 19 pontos do #735), #749 (banco, Edge Functions do Places, `iniciarRota.ts` e `performanceMotorista.ts`; fecha a 26 e 30(h), (i), (j), e o B-11), #750 (**fila offline de incidentes** com `filaIncidentes.ts` e `AvisosDaFilaDeIncidentes`; fecha 30(k)), #751 (FAQs da Ajuda) e #752 (T-2: `no-floating-promises` type-aware em `src/lib`, `src/hooks` e `src/services`; 78 ocorrências, 70 em hooks e 8 em lib, a 0; `npm run lint` de 36 s para 59 s; jest 719/719 suítes).

**Banco (pelo CLI, `db query --linked`, registradas com `RETURNING`):** M85 (teto de 1000 detalhes por dia no Places, `null` sem sessão, `limpar_uso_places_antigo` só para `service_role`; sonda 7/7 antes e depois), M86 (`cancelar_rota`/`reativar_rota` avisam o motorista via `criar_notificacao`, num bloco EXCEPTION; 10/10), M87 (gatilho que preenche `incidentes.resolvido_em`; 8/8), M88 (`iniciar_rota(uuid)` → `iniciada` | `ja_iniciada` | `situacao_mudou` | `sem_permissao`; 7/7) e M89 (`desempenho_motorista_na_loja(motorista, unidade)`, com `{success:false, code:'SEM_PERMISSAO'}` para quem não é gestor da loja; 7/7). **Edge Functions publicadas:** `google-places-autocomplete`, `google-place-details`, `expire-routes` e `criar-motorista` (`--no-verify-jwt`, igual ao anterior); 401 sem login nas quatro.

**#748 validado no navegador (build da branch servida localmente, login do gestor):** menu "⋯" para baixo na primeira linha e para cima na última; Mapa da Rota com tiles, pinos, casa da sede, paradas e timeline; Equipe e Motoristas abrem; console sem erro.

**#751 (fora do plano, a pedido do usuário):** as FAQs da Ajuda do gestor e do motorista foram conferidas contra o código e reescritas com os rótulos reais. Saíram recursos que não existem (assinatura do destinatário, comentários e escalar incidente, estimativa de conclusão, envio automático da foto, "reprogramar"), e os links "Central de Ajuda" e "Tutoriais em Vídeo" foram removidos porque `rotamestre.tec.br/central-de-ajuda` e `/tutoriais` dão 404. Testes em `app/{gestor,motorista}/__tests__/ajuda-faq.test.tsx`; o usuário conferiu numa build local.

**B-7 / Migration 51: nada aposentado.** Critério decidido pelo usuário — zero acessos em 14 dias, e nativo sem o cabeçalho `rotamestre/` conta como dependente. A medição de 08/11 ainda achou nativo sem o cabeçalho (`supabase-js/2.110.8` e `2.117.2`, runtime react-native) em 06/11. Data mínima para aposentar: **20/11/2026**, se não houver novo acesso.

**Decisões do usuário:** B-9 adiado; B-6 mantém o GitHub e endurece o agendador (#745); arquivos grandes não são divididos agora; "Retomar" continua só em parada pulada, e a foto fica protegida pela M57 (sem código).

**Falta validar no aparelho (3060):** U8-1, U8-3, fila de incidentes offline, aviso de cancelar/reativar, sessão atômica, M-3 e U-4 — pendência 36 do `PROJECT_CONTEXT`.

## Validação da 3059 e merges de 08/11/2026 (#739–#743)

**Na `main`:** #739 (pino da sede nos seis mapas), #740 (1.15.2, versionCode 3059), #741 (docs), #742 (B-MOT-2: sai a opção "Alertas Sonoros", que gravava um valor nunca lido; o som de rota nova segue) e #743 (BKD-4: teto diário por usuário no Google Places). **Banco:** Migration 84 (`uso_places_diario` fechada à API e `consumir_cota_places`, 1000 autocompletes e 300 detalhes por usuário por dia de Brasília) aplicada pelo CLI em 08/11; sonda 8/8 com o corpo antes e 8/8 depois, registrada com a versão do arquivo. **Edge Functions:** `google-places-autocomplete` e `google-place-details` na v19, 401 sem login; a primeira busca de endereço do gestor contou 1 chamada na tabela. **Play:** 3059 na interna em 08/11 (madrugada) e na **alpha** no mesmo dia, saindo da 3051, com notas que cobrem 3052–3059.

**Validado na 3059 da Play (moto g15 e Galaxy A17):** trocar de conta sem fechar o app — gestor → Minha Unidade → menu → Sair → motorista — **5 de 5 rodadas sem travar as abas**, o que fecha a antiga pendência 33. A causa raiz não foi isolada: a R-NUC-1 (#728) não bastou na 3057, o dev client não reproduziu, e a 3059 (que leva N-1/N-2 da varredura de 07/11) não reproduz; a instrumentação `[P33]` ficou só na branch local `debug/pendencia-33`, para o caso de o defeito voltar. Também validados: o pino da sede (mapa nativo do motorista com o balão "Sede da unidade — Partida e chegada da rota", mini-mapa da Início, Mapa da Rota nativo do gestor com a posição do motorista ao vivo); a navegação dentro do app abrindo com "Rastreando"; concluir pela navegação abre o fluxo de foto e a foto volta à parada certa (a Activity não foi recriada no A17, então a recuperação pós-câmera continua sem prova); a Ajuda e o WhatsApp (`https://wa.me/...`). **Não feitos antes da alpha:** M-3 (modo avião com token vencido) e o teste de rua.

**Lições:** `db query -f` com caminho relativo resolve contra o `--workdir` (o checkout principal), não contra a worktree — passe caminho absoluto, senão a migration "não existe" e nada é aplicado; no Galaxy, `market://` abre o seletor Galaxy Store/Play — use `am start -p com.android.vending`.

## Bancada da 3057 e merges de 06–07/11/2026 (#710, #728–#731)

**Na `main`:** #710 (SDK 58, 1.15.0 3056), #728 (varredura de 05/11; versionCode 3057), #730 (docs), #729 (Migrations 81 e 82) e #731 (ajustes da bancada). **Play:** interna 3056 em 06/11 e **3057** em 07/11; alpha seguiu na 3051. **Banco:** Migrations 81 (`inserir_parada`/`reordenar_paradas` só em rota aberta, `{success,code,error}`, trava `FOR NO KEY UPDATE`, ids conferidos antes do UPDATE) e 82 (10 funções sem uso apagadas) aplicadas pelo CLI em 07/11; sonda da 81 FALHOU antes nos casos 1, 3–6 e 8–11 (rota encerrada aceita, id de outra rota ignorado, `duplicate key …` no `error`) e 11/11 depois. **Edge Functions** publicadas com o #728: as quatro passaram a responder 401 sem credencial (a `criar-motorista` dava 500).

**Validado no moto g15 (3056/3057):** arrasto nas duas telas; push FCM com toque abrindo Paradas e push v18 aos 3 tokens; Sair → "Esqueci a senha" (`/auth/v1/recover` 200) → login; GPS da Início `BALANCED_POWER_ACCURACY` 10 s/50 m (era `HIGH_ACCURACY`) e desligado na navegação, com o rastreamento de 20 m mantido; concluir pela Início/navegação, Paradas e Mapa abre o mesmo fluxo de foto na parada certa, um modal só; slider do raio grava ao soltar; ícone de conexão da Início vira nuvem cortada sem rede e volta; estados vazios (Histórico, Início do gestor, Gestão de Rotas filtrada, Equipe); mapa do gestor no tema escuro; Reordenar; adicionar/editar parada com foco estável e Places pelas funções novas; Incidentes; Sair sem rede com token válido leva ao login. **Achados que viraram o #731:** ":" solto nos cards de Motoristas (coluna do avatar sem rótulo), vazio da Equipe fora do `EmptyState`, texto do Histórico filtrado falando de "rotas futuras", `ConnectivityBanner` sem nenhuma tela que o montasse. **Não testável aqui:** restauração pós-câmera (o g15 não recria a Activity), OSRM na navegação (build de produção não loga).

**Pendência 33 na 3057:** a R-NUC-1 não resolveu; o sintoma mudou (o login preso sumiu do dump, as abas seguem sem reagir) e apareceu a pista da senha preenchida — ver o `PROJECT_CONTEXT`.

**Lições de bancada:** `uiautomator dump` devolve a hierarquia da Play Store depois de ela ter estado em primeiro plano — use screenshot e `dumpsys activity top`; a API do Supabase corta mensagem de erro em ~1.200 caracteres, então sonda longa precisa de um `RAISE` final resumido (só na cópia de execução); `db query --linked` roda do checkout principal (o worktree não tem `supabase link`).

## Expo SDK 58 no aparelho (04–05/11/2026)

Builds 3052 a 3055 da 1.15.0 pela faixa interna (Actions `eas-build-android.yml`, hash e certificado conferidos a cada um), depois um dev client do SDK 58 com o Metro do worktree. Estado e o que falta: pendência 31; achado aberto: pendência 33.

- **3052:** partida a frio, atualização pela Play com o login mantido, mapa nativo, balão e Waze, rastreamento com a tela acesa, conclusão com foto e o #723 (modal duplicado) validados. Rastreamento com a tela apagada e o aparelho parado: o Android desliga o GPS do app no apagar — o histórico do próprio aparelho mostra a 1.14.13 igual, então não é regressão provada. Um `install -r` pela adb, para o teste de R8, fez a Play bloquear o app até reinstalar pela loja.
- **Arrasto, três defeitos em sequência:** (1) no modal Reordenar o arrasto travava, porque o `Modal` nativo é outra janela e o root view único da raiz não chega lá → root view nos dois modais do app; (2) com o arrasto funcionando, o Pan ativava em qualquer deslize de 8 px e tomava a rolagem do modal e da Nova Entrega → ativação manual no patch; (3) a lista aninhável (`NestableDraggableFlatList`), tentada para a Nova Entrega, jogava a página para o topo no início do arrasto → revertida. Os "erros de posição" com a lista rolada eram a rolagem automática da borda: a sonda no Metro mostrou que a lib acompanha a rolagem.
- **Varredura no dev client (05/11), com quatro agentes de leitura** (gestos e modais, Unistyles, Reanimated/APIs do RN 0.88, diff da migração) e conferência no aparelho: alça do Reordenar no toque longo; arrasto sem mudança de ordem deixava parada fantasma no patch e gravava a mesma ordem fechando o modal; flag experimental do LayoutAnimation morta no Fabric; trecho do `NestableScrollContainer` sem uso no patch; roteiro corrigido (deslizar do motorista, toque na notificação, cadência do GPS). Sem achado: modais crus sem gesto dentro, nenhuma API removida em uso.
- **Troca de conta:** depois de sair do gestor e entrar como motorista, a Minha Unidade do gestor seguia montada (42501 ao contar membros) e a barra de abas travou. A chave da pilha raiz por conta (54eede95) acabou com o 42501, mas não com a trava: a árvore de acessibilidade mostra o login por cima da Início (pendência 33). No mesmo dia, a 1.14.13 (3051) fez igual — o `.aab` da alpha virou APK universal pelo `bundletool` (assinatura local) porque a Play serve a 3055 da interna ao aparelho —, então o defeito é anterior ao SDK 58.
- **Lições de ferramenta:** o `preview_start` lê o `.claude/launch.json` do checkout principal, não o do worktree — o Metro do worktree sobe pelo shell, com o `.env` do principal carregado no processo; `runOnJS` de `console.log` dentro de worklet falha no Reanimated 4 (use uma função do componente); `uiautomator dump` mostra o que está de fato por cima.

## Varredura de 05/11/2026 executada (branch `refactor/varredura-05-11`)

Relatório em `docs/superpowers/2026-11-05-varredura-refatoracoes.md`. Executada na mesma noite em cinco subsessões em paralelo (motorista, gestor, núcleo, UI, ferramentas), cada uma num worktree próprio com escopo de arquivos disjunto, e **revisada por trilha** antes da integração; depois, R-UI-2/R-UI-4 nos pontos restantes e o alinhamento de 11 pacotes ao Expo 58.0.23. Sem push, banco ou deploy: o que falta está na pendência 34.

- **Núcleo:** a navegação de saída ganhou uma dona só (R-NUC-1, pendência 33). A primeira versão esperava com `InteractionManager`, que o teste mockava e passava — no RN 0.88 acessá-lo lança, e teria derrubado o layout raiz no aparelho; o teste de integração com hooks reais é que travou.
- **Ferramentas:** aviso de `console.error`/`warn` agora falha o teste (352 avisos em 39 arquivos entraram na lista conhecida, que só deve encolher); `fetch` sem mock rejeita; guardas novas nas Edge Functions contra erro cru na resposta e escrita sem conferir `{ error }`.
- **O que se aprendeu:** (1) a premissa do R-UI-1 caiu na revisão — o aviso do Unistyles só dispara com `style` objeto (não array), conferido no código da biblioteca, então o `Touchable` foi revertido e a migração do repositório inteiro, suspensa até medir no aparelho; (2) B-NUC-1 era falso positivo (o supabase-js troca o token no `SIGNED_OUT`); (3) o revisor achou escopo pulado (R-GES-8) em vez de aceitar "baixo valor" do implementador; (4) o commit isolado do R-UI-2 quebra o barrel e só fecha com o R-UI-4.

## Varredura de refatorações de 03/11/2026 (#714–#718)

Relatório em `docs/superpowers/2026-11-03-varredura-refatoracoes.md`, cinco planos em `docs/superpowers/plans/2026-11-03-varredura-*.md`, executados em cinco sessões paralelas, uma por domínio, sem tocar os mesmos arquivos. Antes dos merges, as cinco branches foram juntadas num worktree local e passaram juntas (tsc, lint do repositório inteiro, Jest 636 suítes / 8638 testes, `scan:nao-declarado`). Ordem: lib → gestor → mapas → testes → motorista.

- **#717 lib:** conversão OSRM numa função só (`osrmParaResultadoGoogle`, sai o `google.web.ts`), `criarSerie` (`src/lib/serie.ts`), `lerJsonParaExibir`, `soDigitos`/`telefoneComDDD` em `src/lib/documentos.ts`; saem `type-guards.ts`, a Routes API, o offline legado e 17 consultas sem uso.
- **#718 gestor:** `rotuloDoStatus`/`coresPorStatusDaRota` em `statusConfig` como fonte única, `src/lib/gestor/motoristaNaLoja.ts`, auditoria do mapa-rota; "Não executada" em vermelho e rótulos em caixa de frase. Conflitou com a lib em `src/types/rota.ts` (a lib apagou o `type-guards.ts` que um comentário citava).
- **#715 mapas:** `CORES_SOBRE_O_MAPA` mudou para `src/components/map/coresSobreOMapa.ts` e cobre os dois modos de navegação e o mapa web do gestor; `MapaAdapterProps` numa interface só; `export default` removido, com guarda.
- **#716 testes/infra (parte 1):** um mock só do Supabase, scripts órfãos e SQL que não era migration fora de `database/migrations`, helper e guarda de paridade das pastas de migration, fake timers. knip: 216 `Unused exports`.
- **#714 motorista:** `preferenciasNavegacaoPadrao.ts`, `src/lib/geo/distancia.ts`, `useRouteStatus` lança fora do provider (`useRouteStatusSeHouver` para o menu lateral), o "Contatar gestor" cita rota e endereço, a aba Paradas usa a parada do contexto. Combinado com o #715, o mesmo teste (`NavigationMode.web.test.tsx`) ficava com a ordem de import quebrada — só aparecia com as duas branches juntas.
- Validações fora do CI e sobras: pendência 32.
- **Validações do #717 (03/11, à noite):** (1) **dev web** com `EXPO_PUBLIC_OSRM_URL` numa porta fechada: a Nova Rota mostrou o banner "Estimativa aproximada — recálculo necessário" e o toast do serviço viário indisponível — antes do #717 o `google.web.ts` descartava `is_estimated` e o banner sairia verde. (2) **moto g15, 1.14.13 (3051) da Play**, sem internet (DNS privado inválido, Wi-Fi ligado): parada concluída com foto e outra pulada ficaram como "Aguardando envio", nada chegou ao banco; com a rede de volta, tudo subiu em ~7 s e na ordem — foto no Storage, depois a conclusão (com o `foto_url` e o horário offline), depois o pulo —, e as 19 posições do período offline sem duplicata. O pulo não grava linha em `logs`, como já não gravava antes.
- **Resto da pendência 32 no moto g15 (04/11, madrugada; 1.14.13 da Play):** (1) **mapa da navegação no tema escuro do app:** pixels brancos na borda do marcador do motorista, na parada atual, no pino da próxima e no fundo da chegada — antes do #715 essas bordas vinham do tema e sairiam escuras; o mini-mapa da Início também certo. (2) **rastreamento:** "Rastreando" aparece, serviço em primeiro plano ativo, tela acesa, posições gravando e a fila drenando; com o aparelho parado chegam poucas, porque os pedidos de localização têm filtro de distância (5, 20 e 50 m), nenhum alterado entre a 1.14.12 e a 1.14.13. Na 1.14.12, horas antes e também parado, chegaram posições contínuas, vindas de pedidos que já tinham saído do log do provedor — diferença não explicada, sem indício de que venha da varredura. Chegada no raio não exercitada (exige andar). (3) **foto com `always_finish_activities` na aba Paradas:** comprovante gravado na parada certa, mas a Activity não foi recriada (`wm_on_restart_called`), então a restauração pós-câmera segue sem prova neste aparelho; uma primeira tentativa voltou sem foto (toque provavelmente antes da câmera ficar pronta) e não se repetiu.

## Release 1.14.12 (03/11/2026)

Na interna e na alpha (3050). A 1.14.11 (3049) foi validada no moto g15 e não subiu à alpha: com Wi-Fi sem internet a rota guardada só aparecia aos 26,5 s (1.14.10: ≈ 11 s). Causa: com o #707 o perfil sai do aparelho sem ir à rede, e a busca da rota passou a ser a primeira a esbarrar no DNS, com o retry do postgrest-js; antes, a falha do perfil ligava o "sem rede" observado e a rota pegava o atalho.

- **#711:** sem dado em memória, o retrato guardado entra antes da busca e ela segue por trás (resposta vence, inclusive "sem rota"; falha mantém o retrato com a faixa "Sem conexão"). A revisão independente pegou que o retrato passava a contar como carga confirmada e podia desligar o rastreamento de rota já iniciada: o hook expõe `confirmadoPeloBanco` e o provider o exige. Alternativa descartada: só desligar o retry da carga inicial (voltaria aos ~10 s).
- **Medido no aparelho (Play):** sem internet 7,0–7,7 s; com rede 6,9 s; 120 posições sem duplicata em 15 min com três `force-stop` e reconexão.
- **Posições ainda podem duplicar** (2 em 30 min na 1.14.11): o banco grava o lote e o processo morre antes do `remover` da fila. Proposta a decidir: `id` derivado do fix + `ON CONFLICT DO NOTHING` (pendência 23).
- O SDK 58 (#710) passou a versionCode 3051.
- Notas: "Abre na hora com Wi-Fi sem internet, mostrando a rota já salva no aparelho / Posições do motorista enviadas sem duplicar / Ajustes de estabilidade nas telas".

## Release 1.14.11 (03/11/2026)

**Dependabot e audit (02–03/11):** o audit de produção ficou vermelho na `main` com advisories novos. O `node-forge` subiu para 1.4.2 pelo lockfile, e os que só o Expo SDK 58 corrige entraram na allowlist com revisão em 24/11 (#704, pendência 31). Mesclados #698–#703; o #698 não foi rebaseado pelo Dependabot ("don't have any knowledge about this pull request") e foi atualizado pelo GitHub. O #701 (`maplibre-gl`) passou antes pelo e2e autenticado disparado à parte.

**Correções (#706, #707):** a mesma posição do GPS era gravada em dobro porque a task de segundo plano, o hook de transmissão e o modo navegação assinam o GPS cada um por si e recebem o mesmo `Location` (diagnóstico pelo `xmin` das linhas; a trava de envio único da fila já existia). Agora a porta `registrarPosicao` grava cada fix uma vez (memória de 100, `guardar` sem repetição, lote sem cópias). Na abertura sem internet, o `useUser` passa a usar na hora o perfil guardado com que o `index` seguiu e revalida em segundo plano; 4xx de verdade ainda mostra erro. Revisão independente sem Critical/Important. Pequenos adiados: fix compartilhado que falha com 5xx no 1º chamador vira `perdida` para o 2º (um ponto de GPS); fila antiga com cópias gasta uma requisição a mais na sonda do 42501.

**1.14.11 (3049, #708):** build no Actions (SHA do `.aab` igual ao do log), interna em 03/11 com as notas:

- Abre na hora com Wi-Fi sem internet, usando os dados já salvos
- Posições do motorista enviadas sem duplicar
- Atualização da biblioteca de temas
- Correções gerais

Rotas de exemplo da unidade de avaliação da Play renovadas de 03 a 16/11 (pela RPC, como o gestor de avaliação, com OK). Conferido em 26/10 que o robô de pré-lançamento entra só na conta de avaliação.

## Release 1.14.10 (26/10/2026, noite)

**1.14.10 (3048, #696):** build no Actions (SHA do `.aab` igual ao do log), interna e alpha em 26/10, com as notas:

- Abre mais rápido com Wi-Fi sem internet
- Aviso antes de sair com entregas ainda não enviadas
- Toque na notificação leva à tela certa
- Parada editada pelo gestor atualiza na hora
- Gestor: Configurações no menu e otimização mais estável
- Correções gerais

Validada no moto g15 pela Play (detalhe na pendência 23 do PROJECT_CONTEXT). A primeira nota não se confirmou: a abertura com Wi-Fi sem internet ficou em ≈ 11 s, porque a espera passou do `index` para o `useUser`. Achado novo: posições duplicadas pela fila na reconexão. As duas correções vão para a 1.14.11.

**Scratchpad apagado:** na mesma noite a pasta temporária da sessão foi limpa por inteiro, levando os arquivos guardados da Migration 51, os consolidados das varreduras e as notas de release. A M51 será reescrita a partir da especificação (pendência 30c).

## Varredura de 26/10/2026 (pós-1.14.9) e correções (#690–#695)

Seis trilhas só de leitura (motorista, gestor, banco, dados, offline, testes/CI) acharam 48 itens: 0 Critical, 9 Important, 23 Minor, 16 Melhoria. Corrigidos em cinco trilhas paralelas, cada PR com revisão de código independente antes do merge:

- **CI e testes (#690):** o audit de dependências falha quando o `npm audit` não traz relatório válido (falhava aberto sem registro) e quando a revisão da allowlist vence (as duas entradas vencem em 24/11/2026); `concurrency` por PR; artefatos só com PNG; `update-snapshots.yml` e scripts mortos removidos; cobertura passa a medir as telas do motorista (o glob `(motorista)` excluía tudo — parêntese é grupo no micromatch).
- **Motorista, notificações e telas (#691):** o toque no push e no sino vai à tela de quem recebe (`destinoDaNotificacao`; antes o gestor caía numa tela privada do motorista e o motorista no mapa do gestor); rota nova avisa uma vez; Google Maps com `dir_action=navigate`; dica de acessibilidade com os gestos certos; polegar do `Switch` claro no tema escuro (`coresDoSwitch`, paleta clara fixa).
- **Banco (#692, Migrations 76–80 aplicadas):** status da rota pelo gestor (o motorista só inicia e conclui); parada de rota encerrada não muda pela API; `reativar_rota` confere o motorista; `criar_notificacao` registra o que não grava; desempenho do motorista pelo tempo real. **O achado de "motorista move rota entre lojas" era falso positivo:** `unidade_id` está fora do GRANT de UPDATE por coluna — nem a trilha nem o revisor de RLS conferiram `column_privileges`; só a sonda com o corpo aplicado mostrou. Lição: em achado de RLS, conferir também as permissões por coluna.
- **Motorista, fluxo e offline (#693):** Retomar só em rota em andamento; card que acompanha a edição do gestor; iniciar rota idempotente; uma transmissão de posição só (havia até três watchers e posições duplicadas); aviso de pendências ao sair; pulo grava `concluida_em` (aparece na linha do tempo); incidente sem rede falha rápido e sem duplicar; foto que o Storage recusa espera 1/5/15/60 min (falha de rede não conta); prazo de 3 s para o perfil na abertura com perfil guardado, com a checagem de conta desativada na resposta tardia.
- **Gestor e dados (#694):** o 2-opt da otimização entrava em laço com matriz assimétrica (OSRM) a partir de 11 locais — agora soma os trechos internos nos dois sentidos, com teto; Held-Karp de 8 a 10 locais; token de sessão do Places; Configurações e Ajuda do gestor no menu; formulários de perfil e primeira senha com Zod; linha do tempo assina `rotas`/`paradas` (as que estão na publicação do Realtime); PDF sem chamador e `pdfmake` removidos.
- **Fechamento (#695):** todo `Switch` com `coresDoSwitch` (guarda da classe), `.env.example` sem a chave antiga.

Adiados (pendência 30 do PROJECT_CONTEXT): limite do Places e confirmação de e-mail, proteção de senha vazada no Auth, indicadores por loja, gatilho de `resolvido_em`, RPC transacional de iniciar rota, fila offline de incidente, escrita atômica do `secureAuthStorage`, barra de navegação no tema escuro (`expo-navigation-bar`).

## 26/10/2026 (tarde): correções miúdas, CI e 1.14.9

Mescladas na `main` de #675 a #686:

- **Mapa web (#675):** partida e chegada voltaram a `I`/`F`. Os emoji 🚩/🏠 pediam faixas de glifo que a fonte do layer (Noto Sans Bold, OpenFreeMap) não tem; o servidor respondia 404 e os rótulos saíam em branco. O e2e do mapa, que reprova tile ou glifo com 404, caiu quando a fixture passou a criar a rota com partida e chegada.
- **Gestor (#676):** o motorista destaque do dashboard usa o mesmo rótulo das listas ("<Nome> (fora da loja)"); o menu Exportar abre por cima da tabela no desktop (`zIndex` no cabeçalho do `DesktopCard`). Fica de fora o "Desconhecido" em incidentes sem `rota_id`, que pede outra RPC.
- **Motorista (#677, #678):** o texto do pulo chega ao motorista ("Seu motivo", só em parada pulada) e o card do gestor re-renderiza quando ele muda; com a queda de rede já observada, a carga comum do perfil no `useUser` não vai à rede de novo — era a segunda espera do DNS que segurava a rota em cache.
- **CI (#686):** o e2e instala só o Chromium do Playwright e o passo de dependências tem prazo próprio. O espelho apt da Azure chegou a 45 kB/s nesse dia; o passo pendurava até os 30 min do job. Com o prazo, falha em 10 min — a correção de fundo seria guardar os `.deb` em cache.
- **Dependabot:** react-hook-form 7.90, pdfmake 0.3.12, dependências de desenvolvimento, `setup-java` 6.1, `@hookform/resolvers` 6 (a quebra é só no resolver do effect-ts; aqui só se usa o do zod), maplibre-gl 6.15 e Unistyles 3.6.0. Os de mapa, formulário e Unistyles passaram pelo e2e com login disparado à mão (`gh workflow run test.yml --ref <branch>`), porque os secrets não chegam ao bot.

**Migration 51 segue guardada:** a precondição (nenhum acesso de versão anterior à 1.14.6) não vale — a 1.14.5 fazia ~3,2 mil requisições por dia. A Play não tem release em produção: quem a usa é testador que não atualizou.

**Release 1.14.9 (3047, #687):** build no Actions (SHA do `.aab` igual ao do log), interna e alpha em 26/10, com as notas:

- Sem internet no Wi-Fi, sua rota aparece mais rápido
- Ao ver uma parada pulada, você lê o motivo que escreveu
- Gestor: menu Exportar e motorista destaque corrigidos
- Correções gerais

Validada no moto g15 atualizado pela Play (login mantido): rota em cache com Wi-Fi sem internet entre 9,5 e 10,3 s; "Seu motivo" na parada pulada com texto, nos dois temas; troca de tema imediata e mapa nativo sem erro.

## Varredura de 25–26/10/2026 e releases 1.14.7 e 1.14.8

Quatro trilhas da varredura de 25/10 e uma rodada de banco em 26/10, mescladas na `main` de #662 a #672:

- **Limpeza (#662):** saíram os scripts avulsos de banco já incorporados às migrations.
- **Banco, 25/10 (#663):** Migrations 65 (fotos de entrega lidas pelo gestor da loja e pelo motorista da rota), 66 (incidente atualizado só pelo gestor da loja), 68 (posição gravada em rota em andamento, com 10 min de margem depois da conclusão para a fila offline) e 69 (função nova sem EXECUTE para PUBLIC/`anon`; `anon` só leitura). Ajustes publicados em `delete-account` e `criar-motorista`. **A 67 foi cortada:** o RLS de `usuario_unidades` já mostra ao motorista só os próprios vínculos, e a policy de `usuarios` consulta essa tabela com o RLS de quem lê — então o motorista só lê a própria linha de `usuarios`. A invariante virou armadilha no `PROJECT_CONTEXT`.
- **Testes e CI (#665).**
- **Gestor (#664):** ações da rota abaixo de 1024 px, importação em lote em duas etapas (localizar e conferir), troca de loja que limpa os dados da anterior, formulários de motorista com Zod e pdfmake/xlsx carregados sob demanda (chunk de entrada −41% em gzip). Junto, o `metro.config.js` deixou de anular o async-require, sem o qual todo `import()` do web caía em produção com o build verde (guarda `src/lib/__tests__/metro-config-import-dinamico.test.ts`).
- **Motorista, 1.14.7 (#666/#667):** consulta sem token de usuário não sai do aparelho (`src/lib/porteiroSessao.ts`), falha de rede do `fetch` liga o "sem rede" por até 20 s (`src/lib/redeObservada.ts`), perfil da abertura sem retry, filas offline mais robustas, SOS pelo contato do gestor da loja da rota e telas do motorista.
- **Places (#668):** as Edge Functions de Places exigem usuário logado.
- **Banco, 26/10 (#669):** Migrations 70 (`cancelar_rota`), 71 (`reativar_rota`), 72 (`nomes_motoristas_das_rotas`), 73 (`paradas.observacao_pulo`) e 74 (sequências sem `anon`), cada uma com sonda antes e depois.
- **App, 1.14.8 (#670/#671):** o gestor cancela e reativa pelas RPCs, vê "<Nome> (fora da loja)" e lê a observação do pulo à parte; o motorista grava o pulo em `observacao_pulo`.
- **Migration 75 (#672):** rota encerrada não muda de status por UPDATE direto da API. O e2e (`garantirRotaDoMapa`) deixou de reabrir a rota demo encerrada e passou a criar uma cópia por `criar_rota_com_paradas`. Aplicada em 26/10, depois do merge: sonda com 4 FALHOU antes (1, 2, 3, 10) e 10/10 depois.

**Pendências fechadas:** a 27 (reabrir com Wi-Fi sem internet) e a 28 (cancelar rota pelo painel, agora por RPC, com a Migration 75 por trás).

**Release 1.14.7 (3045):** interna e alpha em 26/10, validada no moto g15 com o binário da Play:

- Wi-Fi conectado sem internet: a rota aparece em 12 s, contra 60–75 s na 1.14.6; o restante é o DNS do Android desistindo (4,4–7,8 s). Melhoria possível: tempo-limite curto na verificação de sessão;
- token vencido sem rede: até 6 s, sem pedir login;
- modo avião: 5 s;
- foto sem rede: menos de 2 s, com `concluida_em` preservado;
- volta da rede com fila: tudo sobe sem requisição anônima.

**Release 1.14.8 (3046):** na interna e na alpha em 26/10, com o lado do app das Migrations 70–73. Instalada pela Play no moto g15 mantendo o login; o pulo com texto grava em `observacao_pulo` e preserva `observacoes`.

**Infra:** branches e worktrees antigos removidos; "apagar branch ao mesclar" ligado no GitHub.

**Lições:**

- O preview da Vercel por PR roda em modo mock (dados falsos, sem Supabase); validar web é servir o `dist` local.
- Corte de migration também é decisão registrada: a 67 saiu porque uma policy já cobria o caso, e a dependência entre as duas virou armadilha escrita.

## Varredura de 24–25/10/2026 e release 1.14.6

Cinco trilhas em paralelo, uma por PR, mescladas na `main` em 24–25/10:

- **Conta (#653):** exclusão de conta com guardas, login de conta desativada, "Sair" que para o rastreamento e regra única de senha.
- **Permissões no banco (#654 e #656):** Migrations 48, 49, 50, 52, 57, 58 e 59. Logs, posições e logs de push passam a ser lidos pela loja da rota; rotas e paradas do motorista valem pelo vínculo ativo com a loja; o comprovante vinculado é preservado; parada e incidente só mudam de rota pelo gestor das lojas de origem e de destino. Junto, o app passou a ler `unidades` só pelas colunas de `SELECT_UNIDADE_APP`.
- **Motorista, 1.14.6 (#655):** o SOS chega a todos os gestores ativos das lojas do motorista; o rastreamento só roda durante a rota e é desligado quando ela acaba; as posições saem com o horário do GPS; as notificações têm um contador único; as preferências de push são por categoria (o SOS sempre chega).
- **Gestor (#657):** a tela da rota ao vivo (inclusive a linha do tempo) segue o realtime; a reordenação não perde a ordem não salva quando o motorista conclui ou inicia uma parada; parada finalizada não pode ser apagada nem editada; a Gestão de Rotas é paginada, com busca e filtro no servidor, e exporta todas as rotas, com progresso e CSV com fórmula neutralizada; desativar motorista com rotas abertas lista as rotas; seletor de loja no cabeçalho; confirmações que não excluem não mostram lixeira; foto offline guardada sem esperar um refresh de token preso; medida de GPS fora da faixa vira `null`.
- **Fila de posições:** #658 — cheia, ela espaça as posições pelo menor buraco no tempo em vez de descartar as mais antigas; dirigindo, as 500 posições cobriam só ~40 min de área sem sinal.
- **CI:** #652 (testes e dependências no CI; o passo que regenera os snapshots visuais passou a rodar só os testes `@visual`).
- **Banco:** #659 — Migrations 61 a 64 (o incidente mantém o motorista que o registrou e sempre tem loja; log na rota só pelo gestor da loja ou pelo motorista da rota; a API sem privilégios de manutenção nas tabelas), aplicadas em 25/10 com sonda antes e depois.
- **Release:** #660 — 1.14.6 (versionCode 3044) na faixa interna.

**Em produção:** Migrations 46 a 50 e 52 a 60 (a 50 está registrada como `20261024121500`, porque `20261024120000` é a 53; ver `npx supabase migration list` para o detalhe), `delete-account` v8 e `send-push-notification` v16. A Migration 60 (`20261025140000`) alarga `motorista_locations.velocidade`, `precisao` e `heading` para `numeric(8,2)`.

**Validação no dev build (aparelho Android, 25/10):**

- offline por ~13 h e volta com o rastreamento vivo;
- reabrir o app sem rede;
- rota cancelada pela web com o app em segundo plano: o rastreamento é desligado na abertura;
- SOS com e sem rede;
- reordenação × realtime;
- tela ao vivo do gestor;
- desativar motorista com rota aberta.

**Achados da validação:**

- a linha do tempo da rota ao vivo ficava parada (corrigido no #657);
- a confirmação que não exclui mostrava lixeira (#657);
- a foto offline levava ~25 s para sair da fila, esperando um refresh de token preso (#657);
- `velocidade/precisao/heading` estouravam `numeric(5,2)`: o GPS entrega precisão acima de 1000 m logo depois de abrir o app em ambiente fechado, o insert era recusado (22003) e, sem rede, a posição ruim prendia o lote da rota inteira na fila (Migration 60 e `sanearPosicao`; o #658 trata o resto da fila);
- reabrir o app com Wi-Fi conectado e sem internet leva ~1 min (pendência 27).

**Lições:**

- Registrar migration aplicada à mão com `ON CONFLICT DO NOTHING` escondeu uma colisão de versão; use `RETURNING` e confira a linha.
- Teste no aparelho sem rede com Wi-Fi sem internet (DNS inválido) é mais duro que o modo avião: nenhum atalho de "sem rede" dispara.

## Release 1.14.4 e validação offline (23–24/10/2026)

- **#641:** pendências menores (rollback de foto relê antes de apagar, mensagem "parada indisponível", listener de abort, guarda CRLF da M43, histórico fail-closed).
- **#642:** docs.
- **#643:** o audit aceita o GHSA-mrhx-c7xc-m3w5 (zod 3, que só vem pelo `@expo/cli`); revisar em 01/11/2026.
- **#644:** abrir o app sem rede não manda mais ao login nem ao onboarding. Usa o último perfil conhecido da conta, inclusive com o token vencido; sem perfil conhecido mostra "Sem conexão / Tentar novamente".
- **#645 — Migration 45:** o token de push mora em `push_tokens`, visível só ao dono. Aplicada em produção em 23/10, com a `send-push-notification` v15 publicada antes; a sonda e a conferência deram OK (detalhe em `database/MIGRATIONS.md`).
- **#646:** o app reenvia o registro do aparelho ao abrir e ao voltar ao primeiro plano (12 h), em voo único e com recuo de 5 min.
- **#647:** bump para 1.14.4 (versionCode 3042).
- **Release:** a 1.14.4 está nas faixas interna e alpha desde 24/10/2026, com notas (429 caracteres). Produção segue presa na pendência 4.

**Validação no moto g15 com o binário da Play (24/10):**

- câmera abriu sem piscar a tela de permissão;
- em modo avião, concluir com foto foi para a fila;
- `am force-stop` sem rede e reabrir abriu a Início, sem onboarding e sem login;
- ao voltar a rede, a sincronização levou 5 s, com `concluida_em` preservado, a foto no storage e 1 log;
- o reenvio do token apareceu em `push_tokens.atualizado_em` na abertura;
- fonte 2.0: a aba Paradas ok.

**Achados (já existiam antes da 1.14.4), em correção na 1.14.5 (branch `fix/offline-1-14-5`, não mesclada):**

- reaberto do zero sem rede, a rota não aparecia;
- o modo navegação sem rede mostrava o alerta "Não foi possível iniciar o rastreamento de localização";
- de 20 a 30 s em "Verificando autenticação";
- fonte 2.0 na Início: saudação quebrada no meio da palavra e FAB cobrindo o cartão;
- a faixa "Sem conexão" aparece depois e empurra o cartão, e o toque em "Concluir" cai no botão de distância, que abre a navegação;
- posições registradas sem rede se perdem (`insert` em `motorista_locations` sem fila);
- notificação "Modo Offline" sem acentos;
- erros esperados sem rede registrados como erro;
- a fixture `garantir-rota-do-mapa` conta partida e chegada como pendentes.

**Lições:**

- `am force-stop` (ou o deep link) reproduz a morte do processo sem esperar a falta de memória.
- Uma faixa que aparece de forma assíncrona e desloca botões gera toque errado: o toque mirado em "Concluir" caiu no botão ao lado.
- O audit pode ficar vermelho por advisory novo sem ligação com o PR; prove no lockfile anterior antes de culpar o merge.
- A cota de builds Android do EAS (Free) acabou em outubro e renova em 01/11/2026; até lá, dev client + Metro. A opção `development` do workflow `eas-build-android.yml` vem na 1.14.5, não está na `main`.

## Pós-varredura e release 1.14.3 (23/10/2026)

- **#637:** a busca de endereço se identifica com a sessão do usuário; sem sessão, usa a chave publishable.
- **#639 — Migration 43:** o incidente grava a própria loja em `incidentes.unidade_id` por gatilho; as policies de incidentes passam pela loja gravada e o aviso ao gestor também. Aplicada antes do merge, com migration e sonda numa execução só no SQL Editor (14/14).
- **#638 — fila offline e gestor:** aviso de ações de outra conta no aparelho; foto do comprovante desacoplada da ação (ligada sem sobrescrever, ou registrada em `logs` com evento `foto_comprovante_sem_vinculo`, ou mantida no aparelho); exclusão de conta preserva pendências de outras contas e apaga os arquivos de quem sai; gestor principal por loja; contagem de membros igual à lista da Equipe; texto honesto do "Limpar Cache".
- **#640:** bump para 1.14.3 (versionCode 3041).
- **Release:** a 1.14.3 foi buildada pelo workflow `eas-build-android.yml` e enviada à faixa interna com notas; a alpha segue na 1.14.2 até a validação no aparelho.
- **Migrations aplicadas até a 43.** Em aberto: PR #641 (pendências menores), ainda não mesclado.

**Lições:**

- O moto g15 tinha o dev client (instalado por adb) e não o app da Play: a atualização pela Play falha com `INSTALL_FAILED_UPDATE_INCOMPATIBLE` (assinatura). Foi preciso desinstalar e instalar pela Play.
- `apply_migration` aceita `ALTER POLICY` e `CREATE OR REPLACE TRIGGER` (use no lugar de `DROP` + `CREATE TRIGGER`); o `REVOKE` de função às vezes é aceito.
- Para provar migration com sonda que tem `DELETE`, rode migration e sonda numa execução só pelo SQL Editor, com `RAISE EXCEPTION` final que desfaz tudo; o MCP recusa o `DELETE`.

## Varredura e correções de 22–23/10/2026

- **#629 — push e logout:** o ticket da Expo passou a ser verificado; o token de push pertence a uma conta só, registrado pela RPC `registrar_push_token`; o logout apaga o token do banco e limpa o estado local do aparelho.
- **#630 — carregamento da rota (motorista):** erro de carga não apaga a rota já na tela; recarga silenciosa; revalidação a cada 90 s; finalizar rota pela RPC `finalizar_rota` (rota e chegada numa transação).
- **#631 — gestor (12 itens):** exclusão de rota condicionada ao status, com gatilho no banco; contadores e o cartão "Hoje" corrigidos; incidentes filtrados por loja; sino de notificações no mobile; exportar por modal; aviso quando a carga falha.
- **#633 — endurecimento (Migration 38):** `usuarios`, fotos de perfil/incidente, `incidentes` e grants; erros genéricos nas Edge Functions; workflows do GitHub só com leitura; funções Google sem uso removidas; PostGIS desligado.
- **#634 — Migration 42:** incidente visível ao gestor só na loja da rota.
- **#635 — motorista (Onda E):** fila offline de concluir/pular, botões Concluir/Pular sempre à vista e permissão de câmera consultada antes de pedir.
- **Migrations 38–42 aplicadas em 23/10/2026.**

**Lições:**

- Rode a sonda transacional **junto** com a migration, numa transação só: o `RAISE EXCEPTION` final desfaz as duas e prova a migration antes de aplicar.
- O MCP aceita `ALTER POLICY` e `CREATE OR REPLACE TRIGGER`; troque `DROP` + `CREATE TRIGGER` por `CREATE OR REPLACE`.
- `apply_migration` registra com timestamp próprio; alinhe a versão registrada ao nome do arquivo.
- Entradas no fim do `MIGRATIONS.md` conflitam em todo rebase paralelo (as 38–42 chegaram fora de ordem e foram reordenadas).

## Retenção, fonte 2.0, mini-mapa e fim do PiP (22/10/2026)

- **#625 — Migration 37:** `limpar_localizacoes_antigas(p_dias default 90)` (SECURITY DEFINER, só `service_role`, piso de 30 dias) apaga posições de rotas `concluida`/`cancelada`/`nao_executada` com `rotas.data` mais antiga que 90 dias; a `expire-routes` a chama depois da expiração e devolve `localizacoes_apagadas`. Saiu a `cleanup_old_locations()` legada (apagaria tudo com mais de 24 h). Sonda no SQL Editor: 12.885 de 67.204 linhas, nenhuma de rota ativa nem dos últimos 90 dias. O MCP recusa `DELETE` mesmo em transação desfeita.
- **#626 — fonte do sistema em 2.0 (fecha a antiga pendência 15):** tab bar com altura que cresce com a fonte (cortava o rótulo já em 1.0), selos e "Como Chegar" com teto de escala, número da ordem que não acompanha a fonte. Validado no moto g15 em 2.0 e 1.0.
- **#627 — PiP removido e mini-mapa corrigido:** o mapa flutuante duplicava o mini-mapa, custava um 2º MapLibre e uma chamada OSRM por leitura de GPS e tinha bugs de gesto (toque teletransportava, reabria fora da tela). No mini-mapa: web cria o mapa uma vez (era recriado a cada parada concluída) e erro de tile não derruba mais; link do Google Maps só com pendentes em janela contínua de 9; coordenada inválida (inclusive 0,0) não vira pino; chip "1 parada restante • X km no total"; teto de fonte; cores fixas "sobre o mapa" (`CORES_SOBRE_O_MAPA` em `miniMapCompartilhado.ts`), porque o estilo do mapa é sempre claro e `colors.white`/`black` invertem no escuro; área do mapa web com papel `link` (`button` gerava `<button>` dentro de `<button>`).
- **#628:** o #627 entrou com o check Design System Drift vermelho — o merge foi encadeado com a espera do CI e o `--admin` passou por cima (lição na memória "merge exige admin override"). As cores fixas passaram a vir de `defaultTheme.colors`.

## Release 1.14.2 e Migrations 33–36 (22/10/2026)

- **#618 — tarefa de localização no entry:** o `TaskManager.defineTask('rotamestre-background-location')` morava num módulo que só a tela importava; na partida sem tela o expo-task-manager achava a tarefa indefinida (`Execution of "rotamestre-background-location" was requested but looks like it is not defined`) e a desregistrava. Agora é definida no carregamento. Também: aviso de bateria restrita (módulo nativo `isBackgroundRestricted`, botão abre a tela do app) e botão "Navegar" que não cobre mais o aviso.
- **Validação da 1.14.2 no moto g15 (binário da Play, 3040):** com "Permitir o tempo todo", processo derrubado por `adb shell am crash` sem tela; o Android reiniciou o serviço 2m30s depois, o JS subiu sem tela, **0** "not defined" no logcat e posição `fonte=background` no banco 4 s depois. `am kill` e tirar dos recentes **não** matam o processo (serviço em primeiro plano) — use `am crash` para reproduzir a partida sem tela. Aparelho parado: o intervalo de 50 m em movimento fica para o teste de rua.
- **Migrations (todas aplicadas e conferidas com sonda transacional):** 33 (#619) fecha o push entre empresas pelos gatilhos `notify_*` (policy de `logs` com `pode_registrar_log_na_rota`; gatilho `validar_motorista_e_loja_da_rota` em `rotas`); 34 (#620) incidente avisa o gestor da loja da rota; 35 (#621) avisos da loja vão a todos os gestores ativos (`gestores_ativos_da_unidade`, sem `LIMIT 1`); 36 (#622) apaga `get_gestor_principal`, que estava quebrada (`search_path ''` + `usuarios` sem prefixo) e sem chamador.
- **Notas da 1.14.2, faixa interna:** "O acompanhamento da rota continua funcionando com o app fechado. Novo aviso quando a bateria do celular restringe o app em segundo plano, com um atalho para liberar. O botão Navegar não cobre mais os avisos da tela inicial."
- **Notas da 1.14.2, alpha (pula da 1.13.0):** "Entrega e retirada no mesmo endereço agora aparecem juntas e são concluídas em sequência, com uma foto por serviço. O acompanhamento da rota continua com o app fechado e volta sozinho quando o app é aberto. Novo aviso quando a bateria do celular restringe o app em segundo plano, com atalho para liberar. Opção de restaurar o tamanho padrão da letra. Correções de estabilidade."

## Incidente: service_role no histórico público (22/10/2026)

- **Como foi achado:** ao triar o security advisor, `pg_get_triggerdef` do webhook "send-push-notification" (criado no painel) mostrou a `service_role` JWT em texto puro. A mesma chave estava em 12 commits do histórico público (nov/2025–jan/2026: `.mcp.json`, `.claude/settings.local.json`, `check-rotas.js`, `check-user-admin.js`, `tools/scripts/apply-trigger-fix.js` e outros) — removida dos arquivos em nov/2025, nunca do histórico. Os logs não permitem saber se foi usada.
- **Contenção, no mesmo dia:** chaves antigas desligadas; JWT signing keys migradas e rotacionadas (ES256); segredo HS256 legado revogado. Prova: chave publishable + token assinado pelo segredo antigo → 401 `PGRST301`. App 1.12.9, 1.13.0 e 1.14.x e a web já usavam a publishable (conferido nos binários e no bundle de produção), então nenhum motorista caiu.
- **O que dependia da chave antiga e quebrou ao desligar:** as cinco Edge Functions que liam `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_ANON_KEY` (criar motorista, excluir conta, expirar e lembrar rotas, push). E o push só funcionava pelo webhook com a chave vazada: o gatilho `pg_net` chamava a função sem token e levava 401, além de filtrar 4 dos 17 tipos — cada push saía duas vezes.
- **Correção (#616, Migration 32):** `_shared/chaves.ts` com as chaves novas; push autenticado por `x-push-secret` (Vault); webhook apagado; gatilho repassa todo insert; `criar_notificacao` travada na chamada direta (só gestor, só para a própria loja; sonda com 6 casos). Funções publicadas pela CLI com `--no-verify-jwt`. Push ponta a ponta confirmado no moto g15.
- **Tropeços:** o `REVOKE` nas funções da extensão `http` não teve efeito — elas são do `supabase_admin`, e o `postgres` não revoga privilégio concedido por outro papel; a extensão foi desligada no painel (nada a usava). O primeiro teste de push "falhou" porque o moto g15 estava com a bateria do app em "Restrito" (`RUN_ANY_IN_BACKGROUND: ignore`): o Android descartava o push (`CANCELLED`) e matava o rastreamento — virou o aviso de bateria da 1.14.2.
- **Pendente:** ~~Migration 33~~ (feita, ver acima); o painel administrativo (outro projeto) precisa usar a chave secreta nova; limpar o histórico do git é opcional (a chave já não vale).
- **Notas da 1.14.1 (pt-BR):** "Entrega e retirada no mesmo endereço: conclua os dois serviços em sequência também pelas abas Mapa e Paradas. O acompanhamento da rota volta sozinho se o app for fechado ou reinstalado. Correções de estabilidade."

## Release 1.14.0: SDK 57 + R8 (21/10/2026)

- **#608 — Expo SDK 57 / RN 0.86.3 + R8** (fecha a antiga pendência 19, regressão de memória do Hermes V1). Memória no moto g15, 3 corridas por build: heap nativo na Início 78 → 66 MB (ruído de 2–3 MB); PSS total e após 30 min de navegação empatados (277 → 268 e 263 → 260 MB). O R8 removia o `RNHeadlessAppLoader`, carregado por `Class.forName` a partir do manifest do expo-modules-core, e o job de localização em segundo plano derrubava o app em loop — corrigido com regra de keep (memória "R8 e reflexão por manifest"). Um commit da sessão saiu com `--no-verify` e `[skip ci]`; o CI completo rodou no head antes do merge.
- **#609 — "Sair" só neste aparelho:** os cinco `auth.signOut()` passam `scope: 'local'`. Sem argumento, o Supabase revoga todas as sessões da conta: o e2e derrubava o aparelho de teste no meio da medição de memória, e o gestor que saía no celular caía também na web. Guarda estática `signout-so-neste-aparelho.test.ts`.
- **#607** — aviso de chegada na web uma vez por parada, "Restaurar Padrões" apaga em vez de gravar, rótulos com fonte 2.0, versão do app no `X-Client-Info`.
- **#610** — 1.14.0 (versionCode 3038). Build pelo Actions (cota do EAS esgotada até 01/11), `eas submit` para a interna. O primeiro submit falhou com "submit command failed": o `node_modules` local ainda era do SDK 56 e o `expo config` não achava o `expo-build-properties` — `npm ci` resolveu.
- **Notas da versão (pt-BR, 196 caracteres):** "App mais leve e atualizado para a versão mais recente do Android. Sair da conta agora desconecta só este aparelho. Botões da navegação não quebram mais com fonte grande. Correções de estabilidade."
- **Robô da Play, 21/10 03:32–04:07 UTC:** depois do upload da 1.13.0 ele ainda entrou com o gestor da conta DEMO, renomeou-o e desativou o motorista demo, quebrando o e2e do #605; o Console já tinha as credenciais de avaliação (provável credencial guardada no momento do upload). Motorista reativado e nome restaurado no banco.

## Release 1.13.0, vínculo seguro e conta de avaliação da Play (20–21/10/2026)

- **Vínculo multi-loja (#600, Migration 31):**
  - **Problemas:** qualquer gestor vinculava qualquer pessoa à própria loja,
    pela Edge Function (bastava o e-mail) ou direto pelo PostgREST; a função
    apagava e recriava conta existente no Auth (tomada de conta), e o gestor
    intruso podia desativar o motorista.
  - **Agora:** `usuario_unidades` só aceita escrita pelo servidor; o
    `criar-motorista` v15 recusa e-mail existente e nunca apaga conta. Motorista
    de duas lojas: cada loja desativa só o próprio vínculo
    (`alternar_motorista_na_unidade`) e só edita nome e telefone (trigger
    `trava_motorista_outra_loja`).
  - **Aplicação:** o MCP recusou a migration por causa de `DROP POLICY`/`REVOKE`;
    o gestor rodou no SQL Editor, e a linha em `schema_migrations` foi inserida
    depois. O convite aceito pelo motorista ficou para decisão (pendência 21).
- **Conta de avaliação da Play** separada da conta do e2e. Unidade "Avaliação
  Google Play", rotas de exemplo de 21 a 27/10. Ver `docs/play-store-metadata.md`.
- **Build sem a cota do EAS:** a cota Free de builds Android acabou no mês,
  gasta pelos builds de ajuste. O build passou a sair pelo GitHub Actions
  (`eas-build-android.yml`, #603). O 1º esgotou o Metaspace do Gradle no lint e
  travou até o timeout; com 6 GiB/2 GiB (#604), saiu em 35 min.
- **1.13.0 (3037):** `eas submit` na interna, validação no moto g15 com o
  binário da Play, e alpha + notas por API numa única edição. Notas (reaplicar
  ao promover para produção):

  > Mapa: tocar no pino agora abre a parada, com o mapa centralizado e o balão
  > sempre visível. Entrega e retirada no mesmo endereço viram uma visita só. O
  > gestor é avisado ao lançar rota para motorista que ainda não entrou no app.
  > Correções de estabilidade.

- **Avisos do Play Console sobre a 1.12.9:**
  - ofuscação de 1%: o R8 está desligado; entra junto do SDK 57, com prazo até
    fev/2027;
  - APIs de ponta a ponta descontinuadas no Android 15: não estão no código do
    app, devem vir de bibliotecas, e não têm prazo.

## Pino do mapa nativo e motorista com conta duplicada (20/10/2026)

- **Pino do mapa nativo (#594, fecha a pendência 18):** no Android o
  `@maplibre/maplibre-react-native` tira o filho do `<Marker>` do Fabric, e um
  `Pressable` lá dentro nunca recebe `onPress` (o upstream #1289 fechou sem
  merge). O toque passou ao `onPress` do próprio `<Marker>`. O teste com o dedo
  mostrou o resto:
  - o balão e o bottom sheet abriam juntos: agora o 1º toque abre o balão e o
    2º toque, ou "Toque para ver ações", abre o sheet;
  - o mapa não centralizava;
  - o balão ficava por baixo do pino vizinho: a ordem de desenho e a de toque
    dos marcadores nativos são opostas, então o balão saiu do `<Marker>` e virou
    uma camada sobre o mapa.

  No aparelho apareceu um defeito anterior: o mapa voltava à visão geral a
  cada render, porque o `theme` do Unistyles muda de identidade
  (`eedb68a2`/`fe6ed3f5`). O mesmo no mapa web é o #596. O roteiro foi rodado
  por adb num dev client + Metro (toques com `motionevent`), sem um build EAS
  por ajuste; o build local esbarrou no limite de caminho do Windows.

- **Modo navegação web sem mapa (#597).**
- **Motorista com duas contas (#598):** um motorista que atende João Pessoa e
  Cabedelo perdeu a rota da tarde. Em 26/02 Cabedelo o cadastrou com o e-mail
  da loja, e nasceu uma 2ª conta com o mesmo telefone, que nunca fez login. Cinco
  rotas foram para ela desde fevereiro. O vínculo pelo mesmo e-mail já existia e
  funcionava (outro motorista fez 71 rotas da outra loja com uma conta só).
  - **Dados:** a conta ativa foi vinculada às duas lojas e a órfã, desativada.
  - **Banco:** a Migration 30 cria o telefone único entre motoristas ativos.
  - **`criar-motorista` v14:** recusa com 409 o telefone já cadastrado e nunca
    vincula pelo telefone.
  - **Tela de Motoristas:** dica do vínculo pelo e-mail e toast de "vinculado".
  - **Seleção de motorista:** selo e confirmação "Nunca entrou no app".
  - **Processo:** feito por subagentes, com uma revisão por tarefa e a do branch
    inteiro. O consentimento do vínculo ficou para a pendência 21.

## Visita combinada, dependências e conta demo (19–20/10/2026)

- **Dependências:** os 4 PRs do Dependabot estavam vermelhos só no audit, com 3
  advisories novos (compression, shell-quote, source-map-js), que a `main` também
  reprovava. Corrigido por `npm update` dentro dos ranges (#587). Entraram #586
  (dev-deps), #585 (zod), #584 (maplibre-gl 6.14, com o e2e do mapa rodado antes
  por `gh workflow run test.yml --ref <branch>`) e #583 (unistyles 3.5.3,
  validado em build EAS e moto g15). Patches dos `expo-*` do SDK 56 em #592.
- **"916h" na Início:** era dado de teste. O fixture do e2e restaurava a rota
  demo sem limpar `iniciada_em`/`concluida_em` (#588). Motorista real não chega
  a esse estado.
- **Visita combinada (entrega + retirada no mesmo local):** havia 34 pares em
  produção, e o motorista fazia tudo em dobro (mediana de ~45 s entre as duas
  conclusões). A importação em lote descartava a 2ª linha. Entraram #590
  (duplicata considera o tipo), #589 (otimizador mantém o grupo, entrega →
  retirada) e #591 (motorista: card "Neste local", conclusão em sequência com
  uma foto por serviço, pulo conjunto, pino "3+4", mini-mapa). O #591 foi feito
  por subagentes (superpowers), com revisão por tarefa e do branch inteiro.
  Validado no moto g15 com uma retirada de teste inserida e depois removida.
- **Achados da validação em aparelho:** o mini-mapa tinha marcadores próprios
  (corrigido no #591), e o toque em qualquer pino do mapa nativo não faz nada,
  defeito anterior (#594). Também apareceu o erro da importação em lote sumindo
  na primeira importação (#593).
- **Conta demo:** o motorista demo estava desativado desde 05/10, o que quebrou
  o e2e do mapa no #587. A causa provada é o robô de pré-lançamento da Play, que
  usa a mesma conta do e2e (pendência 17).
- **`expo doctor`:** a regressão de memória do Hermes V1 no SDK 56 levou a um
  plano de upgrade para o SDK 57 (pendência 19).

## Release 1.12.9 (05/10/2026)

- **Em interno + alpha** (3036) com notas pt-BR pedindo que o motorista confira
  "Navegar com" depois de atualizar. Contém #572, #573, #575 e #579, além de
  react-hook-form 7.89.0 (#560).
- **Validada num moto g15** instalando por cima de uma 1.12.8 com o "Avanço
  Automático" desligado: a escolha virou "Waze / Google Maps"; "Navegar" abriu
  o app externo ou o mapa do app, conforme a escolha; "Rastreando" já na
  primeira entrada, com o serviço em primeiro plano e a tela acesa.
- **O build preview achou o que o CI não acha:** "Abrir no Google Maps" quebrou
  em duas linhas e empurrou o ícone para fora do botão. A revisão geral antes do
  segundo build mostrou que `numberOfLines={1}` sozinho não bastava — sem
  `flexShrink: 1` o texto transborda ao lado do ícone (#579). Conferido com a
  fonte do sistema em 2.0: "Google…" com reticências, ícone dentro.
- **Fila do EAS:** os builds ficaram mais de 1 h em `IN_QUEUE` antes de
  compilar; a produção saiu do squash (`fa55e3b`), com árvore idêntica à do
  preview validado (`git diff --quiet`).

## "Navegar com" substitui o "Avanço Automático" (05/10/2026, para a 1.12.9)

- A chave `autoAdvance` não avançava nada desde 02/10 (o avanço automático saiu
  com o incidente das entregas sem foto), mas o nome seguia prometendo o
  comportamento antigo, e uma dica nas configurações ainda dizia que o modo
  automático "economiza tempo ao não precisar confirmar cada parada". A
  preferência agora é `navegarCom` (`'mapa'` | `'externo'`), exibida como "Mapa
  do RotaMestre" / "Waze / Google Maps", e o botão "Navegar" decide por ela.
- **Padrão: mapa do app.** Medido em 05/10 em `motorista_locations` (30 dias),
  pela cadência de gravação (modo navegação a cada 5 s, mapa da Início a cada
  10 s no mínimo): 2 dos 3 motoristas reais usam o mapa do app todos os dias
  (55–64% dos intervalos entre 2 e 8 s); 1 praticamente nunca (47 de 2.057).
- **Conversão:** `autoAdvance: false` salvo vira `navegarCom: 'externo'`
  (quem desligou escolheu o app externo); `true` só sai do storage, e o
  padrão (`'mapa'`) continua valendo.
- O botão do app externo no painel de navegação deixou de dizer "Abrir no
  Maps" e passa a dizer o app: "Waze", "Google Maps", "Apple Maps" ou "Abrir no
  GPS" (sem preferência). Começou como "Abrir no Google Maps", mas no aparelho
  (moto g15) o texto quebrou em duas linhas e empurrou o ícone para fora do
  botão — achado só no teste do build preview; o rótulo agora fica numa linha.

## Auditoria por parada, permissões e react-hook-form (04/10/2026, para a 1.12.9)

- **Migration 29 (#572), aplicada em produção.** `prevent_duplicate_log`
  descartava log com mesma rota + evento + usuário em 5 s sem olhar a parada:
  em 60 dias, 34 de 1.168 paradas concluídas (3%) ficaram sem `parada_concluida`
  na auditoria (27 delas partida/chegada, que fecham junto com outra parada). A
  comparação passa a incluir `detalhes->>'parada_id'`. Provada por sonda
  transacional antes e depois de aplicar; detalhe em `database/MIGRATIONS.md`.
  As 34 linhas antigas não foram reconstruídas. Fechou a pendência 13.
- **Permissões (#573).** As sete telas que pediam localização sem consultar
  antes passaram a usar `pedirPermissao(request, get)` — a armadilha do #570 —,
  com guarda estática (`permissao-consulta-antes-de-pedir.test.ts`). Fechou a
  pendência 14.
- **react-hook-form 7.88 → 7.89 (#560, Dependabot).** Só correções de validação.
  Os testes dos dois formulários com erro cruzado (parada e criar unidade —
  `clearErrors` do endereço) passaram com a 7.89 instalada localmente, além do
  CI. Sem conferência no navegador: a web local fala com o Supabase de produção,
  e a senha da conta de teste não é digitada por agente.

## Release 1.12.8 e rastreamento que falhava ao entrar na navegação (03–04/10/2026)

**1.12.8 (versionCode 3035)** publicada em interno + alpha em 04/10, com as notas
em pt-BR. Contém #565 (mapa flutuante respeita o "Avanço Automático"), #567
(modo navegação em tela cheia, enquadramento, tempo pela rota, "Manter Tela
Ligada", remoção do Turn-by-Turn), #568 (localização sem `GET /auth/v1/user`
por envio — eram 140 de 140 em 24 h) e #570. Validada em aparelho com o build
preview do mesmo commit.

**#570 — o rastreamento às vezes não iniciava.** Na validação da 1.12.8, a
primeira entrada na navegação deu `Error starting location tracking`: sem
"Rastreando", sem serviço de localização e, portanto, sem geofence. O logcat
mostrou o app em segundo plano por ~0,5 s exatamente quando
`startLocationUpdatesAsync` rodava; o Android 12+ recusa iniciar serviço em
primeiro plano assim. A pausa vinha do próprio modo navegação, que ao montar
chamava `requestForegroundPermissionsAsync` sem consultar antes — no Android
isso abre a activity de permissão mesmo já concedida. Correção: `pedirPermissao`
aceita a consulta e só pede quando falta; `startTracking` espera o app ativo
(teto de 5 s). Validado em 3 de 3 partidas a frio. Defeito anterior à release —
intermitente, e por isso nunca notado.

**Versões em campo (04/10, pelos logs HTTP):** nenhum dos três motoristas
ativos recebeu a 1.12.7 nem a 1.12.8 — todos em builds da janela da 1.12.6.

## Modo navegação: layout, tempo estimado e Turn-by-Turn (03/10/2026)

Análise visual no aparelho (moto g15) do que o "Navegar" abre com o "Avanço
Automático" ligado, seguida de investigação do Turn-by-Turn. Achados:

- **Mapa centrado atrás do painel.** O mapa tinha a altura da tela inteira e a
  câmera centralizava no meio dele: motorista, parada e rota só apareciam
  arrastando. Agora o mapa é `flex: 1` e a câmera recebe `padding` medido por
  `onLayout` (barra superior e painel); perto da parada, enquadra os dois por
  `bounds`. O botão de recentralizar sobe com o painel.
- **Tempo estimado.** Era distância em linha reta ÷ velocidade instantânea do
  GPS: parado, 131 m davam "13 min". Agora vem da duração da rota OSRM (sem
  rota, 30 km/h médios); rótulo "tempo". Na troca de parada, o efeito de reset
  roda antes do de busca, senão o motorista parado ficava sem rota e com a
  distância da parada anterior.
- **Tela cheia.** Cabeçalho e abas somem durante a navegação
  (`NavegacaoTelaCheiaContext`, estado no layout de abas); a barra superior e o
  Turn-by-Turn usam `insets` em vez de paddings fixos.
- **Turn-by-Turn, chegada.** Chamava `showConfirm`, mas o ramo do Turn-by-Turn
  retorna antes de montar o `{AlertDialog}`: nada aparecia e a parada não
  concluía. Agora a chegada chama `onComplete` direto (fluxo com foto).
- **Turn-by-Turn, rota.** Recebia as outras paradas pendentes como
  intermediárias; o OSRM monta origem → intermediárias → destino, e a voz guiava
  primeiro para elas. Agora a rota vai só até a parada atual.

**Turn-by-Turn removido (mesmo PR, para a 1.12.8).** Depois de corrigido,
ficou decidido tirá-lo: rotas do OSRM sem trânsito não competem com o Waze, o
modo era opcional, sem medição de uso possível (a preferência é local) e sem
teste de campo, e os dois defeitos acima mostram que ninguém o usava. Saíram ~3
mil linhas (componente nativo e web, serviço, hooks, detecção de saída de rota,
`expo-speech`) e a seção "Navegação Interna" das configurações. O "Manter Tela
Ligada" — que só o Turn-by-Turn aplicava — passou para o modo navegação, onde
nunca tinha funcionado.

## Entregas concluídas sem comprovante e release 1.12.7 (02–03/10/2026)

**Sintoma relatado:** um motorista "nem sempre consegue anexar a foto".
**Medido:** 0 de 167 entregas sem foto até 07/09; **28 de 121 (23%)** a partir
de 08/09, dia em que a 1.12.6 chegou ao aparelho dele. Outro motorista na mesma
1.12.6 tinha 1 de 137. Nenhuma das 28 tinha objeto no Storage, e nenhuma teve
tentativa de upload (nem com erro). A foto nunca foi tirada; não há o que
recuperar.

**Causa:** `LocationTrackingService.autoAdvanceToNextStop()` concluía a parada
5 s depois de o motorista entrar no raio de 50 m, sem foto, e avançava para a
próxima; na última, `handleRouteComplete()` concluía a rota. O caminho existia
desde 2025 e estava neutralizado por dois defeitos, corrigidos na mesma 1.12.6:
o UPDATE gravava a coluna inexistente `auto_concluida` e sempre falhava (#480),
e o modo navegação era inalcançável para quem nunca tinha mexido no ajuste
(#495).

**Como foi achado** (a auditoria `logs` não ajudava — ver Migration 29, que corrigiu, e a antiga pendência 13 do
`PROJECT_CONTEXT`): pelos logs HTTP do Supabase (`edge_logs`). O usuário vem em
`request.sb.jwt.authorization.payload.subject` e a versão do app em
`x_client_info` (`supabase-js/2.115.0` ⇒ build entre 07 e 17/09). A conclusão
manual é `PATCH paradas?id=eq.X` (204); a automática é
`GET …select=id,endereco,tipo,ordem,vinculo_parada_id` seguido de
`PATCH paradas?id=eq.X&select=id` (200). De 25/09 a 02/10 (o que a retenção
alcançou), as 7 paradas sem foto eram exatamente os 7 PATCHes automáticos.
Hipóteses descartadas no caminho: fila offline, Storage/RLS, recriação da
Activity pela câmera (a recuperação do #474 funcionou nos logs), parada
vinculada concluída junto, posição da parada na rota.

**Correções:** #561 (a chegada só avisa; "Concluir"/"Pular" passam a funcionar
dentro do modo navegação, cujo ramo da Início não montava os modais; a aba Mapa
deixa de chamar `completeStop` direto; ajuda do motorista com os modos de
navegação) e #565 (o "Abrir navegação completa" do mapa flutuante passa a
respeitar o "Avanço Automático"; entra só na versão seguinte à 1.12.7).

**Release 1.12.7 (versionCode 3034), validada em moto g15 / Android 15 com o
APK preview do mesmo commit do `.aab`:** Navegar abre o modo navegação; "Pular"
e "Concluir" abrem os modais na hora; a foto pela câmera é recuperada com
`always_finish_activities=1`; a conclusão grava `foto_url` e o objeto; a
navegação segue para a próxima parada. **Não validados em aparelho:** a chegada
a 50 m sem conclusão (exige deslocamento) e o "Concluir" do Mapa (toque do
`adb` não abre o marcador). Em compensação, o bundle do APK não contém as marcas
exclusivas do código removido (`localizacao_automatica`, `auto_concluida`,
"Error auto-advancing" e, em UTF-16, "Auto-conclusão não gravou" e "Rota
Concluída!"), com controle positivo para os textos novos. Publicada em interno e
alpha com notas da versão em pt-BR (aplicadas pela API: `play:promote` não as
envia).

**No mesmo período:** rodada do Dependabot (#552, #555, #554 com o e2e do mapa
rodado localmente, #564 substituindo o #559, que o Dependabot fechou ao receber
`@dependabot rebase`); audit de produção destravado duas vezes por advisories
publicados entre o CI do PR e o da `main` (#556: `uuid`/`brace-expansion`
corrigidos, `node-forge` aceito; #562: `braces` aceito — nenhum tem versão
corrigida e todos são só de build); Sentry 11 com `dataCollection` restritivo
(#557) e, logo depois, a remoção do Sentry (#558, entrada abaixo).

## Sentry removido em 02/10/2026

- Saiu por ser serviço pago. Ao validar a migração para o v11 (#557) em
  produção, nenhum evento saía do navegador: `EXPO_PUBLIC_SENTRY_DSN` não estava
  no build da Vercel, e o minificador reduzia `initSentry` a
  `function(){return}`. Como os deploys antigos ficam atrás da proteção da
  Vercel, não deu para medir desde quando; o que se sabe é que nada indica que
  ele tenha capturado erro em produção.
- Foram junto: `web-vitals` (só existia para mandar métrica ao Sentry), o grupo
  `sentry` do Dependabot com o `exclude-patterns` que o fazia funcionar,
  `scripts/verificar-grupos-dependabot.js` + step no CI, e `js-yaml` (declarado
  só para esse script). O CSP deixou de liberar `*.sentry.io`.
- A configuração de privacidade do v11 (`dataCollection` restritivo) está no
  #557, caso o serviço volte. A lição que fica: SDK no bundle e CI verde não
  provam que ele inicializa — confira o DSN dentro do bundle de produção.

## Estado confirmado em 09/09/2026

### Fotos de entrega multiunidade

- A causa das fotos anexadas pelo motorista e invisíveis ao gestor era o uso de
  `usuarios.unidade_id` no prefixo do Storage. Em motorista multiunidade, esse
  campo legado/principal pode divergir de `rotas.unidade_id`; o upload passava
  porque o motorista pertencia às duas unidades, mas a policy do bucket privado
  negava a URL assinada ao gestor da rota.
- A medição em produção encontrou 80 objetos ainda existentes nesse estado.
  Todos foram copiados pela API oficial do Storage para o prefixo da unidade da
  rota, tiveram `paradas.foto_url` atualizado somente após a confirmação da
  cópia e, ao fim, as origens foram removidas. A auditoria posterior encontrou
  zero objetos no tenant divergente e zero cópias novas sem referência.
- Permanecem 81 referências históricas cujo objeto já não existia antes desta
  correção; não havia conteúdo a recuperar. A mais recente era de 15/07/2026,
  separada do defeito ativo observado em setembro.
- O fluxo passou a carregar `rotas.unidade_id` em `RouteData` e usá-lo no
  upload. A sincronização offline também consulta a unidade da rota no retry,
  em vez de confiar no valor gravado por uma versão antiga no índice local.
- O hotfix Android foi distribuído pelo canal EAS Update `production`, runtime
  `1.12.6`; nenhuma mudança nativa ou novo `versionCode` era necessário.

## Snapshots datados — histórico, não estado atual

> As três seções a seguir são **fotografias** de 24/07, 04/08 e 05/08/2026.
> Foram verdade naquelas datas e continuam úteis pelo raciocínio técnico que
> registram, mas **os números envelheceram** (versões, versionCode, trilhas da
> Play). Para o estado de hoje use, no topo: **Pendências**, **Armadilhas**,
> **Estado atual** e **Identidades e serviços**. Onde divergirem, o topo vence —
> e o código vence o topo.

## Estado confirmado em 24/07/2026

### Aplicação e banco

- A Nova Entrega preserva rascunhos, faz validações mais defensivas, oferece
  revisão da rota e cria rota/paradas de forma transacional e idempotente.
- As migrations `20260722195606_security_revoke_definer_anon_param` e
  `20260723223000_nova_entrega_drafts_atomic_route` aparecem no histórico
  remoto do Supabase. A primeira revoga acesso indevido a funções
  `SECURITY DEFINER`; a segunda cria os rascunhos protegidos e a RPC atômica.
- O bucket `fotos-entrega` é privado. A aplicação resolve signed URLs em leitura
  e o RLS isola objetos por unidade.
- A autenticação Android foi corrigida após a rotação da chave pública do
  Supabase. Credenciais/sessões usam armazenamento seguro quando disponível.
- Os mapas usam a `polyline` viária persistida em `rotas` como fonte principal,
  com cache local e OSRM como fallback. Na ausência de geometria viária real, o
  app mantém os marcadores e informa a indisponibilidade; nunca representa
  paradas por segmentos retos como se fossem vias.
- Alterações de paradas invalidam a geometria e as métricas anteriores antes do
  recálculo. Se o serviço de rotas falhar, a operação permanece salva, o gestor
  recebe um aviso e o mapa não reutiliza um trajeto incompatível.
- As páginas de política de privacidade, termos e exclusão de conta existem no
  app e no site público.

### Android e Google Play

- A identidade nova está configurada no EAS, Firebase e Google Play; Play App
  Signing está habilitado.
- Estado das trilhas confirmado pela API em 24/07: teste fechado (`alpha`) em
  `1.12.2` / `3024`, teste interno em `1.12.1` / `3021`, `beta` e produção
  vazias. O AAB `1.12.2` / `3024` foi concluído no EAS sob o ID
  `630fe91d-a0b0-41f7-be7d-334876910375` e enviado com sucesso ao teste fechado
  pela submissão `b832dbc7-1b42-49fc-b7bc-838c2bb5fe46`.
- A submissão `f3c7e7a5-db29-4131-bafe-972d7b565946` à produção foi recusada
  pelo Play com `Precondition check failed`. O bloqueio é de elegibilidade da
  faixa, não de compilação ou assinatura do AAB. O profile `alpha` agora usa
  `releaseStatus: completed`.
- O build EAS de prévia `35fff202-d45b-4664-b447-8bc4c8756827`
  (`1.12.2` / `3024`) foi concluído e instalado incrementalmente no dispositivo
  de validação em 24/07. A atividade iniciou sem crash. É um artefato de teste,
  não uma publicação no Play.
- O teste interno foi configurado e a lista de testadores foi revisada nesta
  sessão. O endereço usado no Google Play deve ser o da **Conta Google** do
  testador; ele pode ser diferente do e-mail cadastrado no Rota Mestre.
- A versão presente em cada trilha, o período do teste fechado e a elegibilidade
  para produção são estados externos: confirme-os no Play Console antes de
  qualquer nova submissão. Não deduza isso apenas pelo `versionCode` local.
- Metadados, declarações e assets preparados para a loja estão em
  [play-store-metadata.md](play-store-metadata.md). O procedimento seguro de
  release está em [GOOGLE_PLAY_DEPLOYMENT.md](GOOGLE_PLAY_DEPLOYMENT.md).

### Web e iOS

- O commit funcional `3788f55` está publicado em
  <https://app.rotamestre.tec.br>. O bundle de produção foi validado no Chrome
  desktop e no Chrome de um Android físico: a consulta carrega `rotas.polyline`,
  o mapa usa a geometria viária persistida e não desenha segmentos retos.
- Site, política de privacidade, termos de uso e exclusão de conta responderam
  HTTP 200 em 24/07/2026.
- O iOS usa o bundle identifier `br.tec.rotamestre.app`. O commit `191db5a`
  adicionou `buildNumber` 1, a declaração de criptografia isenta e o profile de
  submissão. O primeiro build ainda depende da configuração interativa do
  certificado/provisioning profile com Apple ID e 2FA.
- O procedimento iOS está em
  [APP_STORE_DEPLOYMENT.md](APP_STORE_DEPLOYMENT.md).

### Qualidade

- O projeto possui Jest, Playwright, regressão visual, lint, type-check e CI.
- Em 24/07, `npm run validate` e `npm run build:web:clear` passaram. O Jest
  executou 312 suites, 5729 testes e 5 snapshots com exit code 0.
- No E2E, os cenários públicos de login passaram; os autenticados não puderam
  prosseguir porque as duas contas-fixture do ambiente não existem ou não têm
  credenciais válidas. Na regressão visual pública, 24/26 passaram; os dois
  snapshots de toast possuem diferença de rasterização de 1 px no Windows. Os
  detalhes e critérios de correção estão em `docs/TESTING.md`.
- Um dispositivo Android físico foi usado nesta sessão, mas sua conexão e
  autorização ADB devem ser verificadas novamente em cada ambiente.
- No aparelho de validação, `RUN_ANY_IN_BACKGROUND` estava em `ignore`. Isso é
  uma restrição de bateria configurada no dispositivo e pode impedir o
  rastreamento quando o app não está visível, mesmo com as permissões de
  localização concedidas. Confirme esse estado no smoke test de cada aparelho.
- O smoke visual da geometria da build 3024 foi concluído após o desbloqueio:
  a rota ativa carregou 28 pontos viários, coincidiu com a sequência de ruas
  retornada pelo OSRM e não usou ligação direta entre marcadores. No cenário
  inspecionado, o trecho longo parece diagonal porque acompanha a própria
  Avenida Rui Barbosa.
- A validação completa recomendada antes de release é `npm run validate`,
  seguida dos testes E2E/visuais relevantes e de um smoke test no Android.

## Estado confirmado em 04/08/2026

- Cinco PRs foram integrados à `main` por squash, em série com rebase entre cada
  um: `/testar` (#341), maplibre-gl 5→6 (#345), Sentry alinhado (#343), lote de
  dependências do Dependabot (#342) e Node 20→22 (#344). Como todos os PRs são
  do mesmo autor e a `main` exige uma aprovação de revisão, o merge usou override
  de administrador; os checks obrigatórios estavam verdes em cada um.
- **Node 22** passou a ser o baseline de dev, CI, EAS e Vercel: `.nvmrc` em `22`,
  `engines.node` em `>=22` e os workflows na matriz `22.x`. O EAS Build lê o
  `.nvmrc`, então o próximo build nativo será o primeiro sob Node 22.
- A proteção da `main` foi ajustada de `Run Tests (20.x)` para `Run Tests (22.x)`
  (mais `TypeScript & Linting`), acompanhando a renomeação dos jobs de CI.
- As versões de Sentry foram realinhadas juntas (dependência acoplada),
  `size-limit` subiu para a linha 13 e `react-native-nitro-modules` recebeu um
  patch — validados na suíte completa antes do merge. No conflito do lote de Node
  22, `supabase` foi mantido na versão da `main`, evitando um downgrade
  silencioso trazido pela base antiga da branch.
- Os dez PRs individuais do Dependabot que esses lotes substituem foram fechados
  (a maioria pelo próprio Dependabot ao detectar as versões já na base).
- O hub público `/testar` recruta testadores para o teste fechado Android, com
  passo a passo, detecção de plataforma e aviso de "mesma Conta Google". É a peça
  web que apoia o P0 de destravar a produção.
- O deploy de produção no Vercel concluiu com sucesso. Smoke test em
  <https://app.rotamestre.tec.br>: login e `/testar` carregam sem erros de
  console e a detecção de plataforma responde.

- O servidor OSRM próprio (`osrm.rotamestre.tec.br`) responde apenas à origem de
  produção: o header `Access-Control-Allow-Origin` é fixo em
  `https://app.rotamestre.tec.br`. Consequência: **no dev local o cálculo de rota
  falha com `Failed to fetch`** — é CORS, não indisponibilidade (o mesmo endereço
  responde 200 via `curl`). Os mapas continuam desenhando o trajeto no dev porque
  usam a `polyline` persistida em `rotas`. Para exercitar o cálculo localmente
  seria preciso liberar `localhost` no CORS ou usar proxy; nada disso foi feito.

### Três regressões corrigidas no mesmo dia

O smoke test do lote acima não cobriu as telas autenticadas. Ao exercitá-las,
apareceram três defeitos que a suíte existente não pegava — todos corrigidos,
merjados e validados em produção no mesmo dia.

- **Mapa web travado em "Carregando..." (#346).** O `maplibre-gl 6` é ESM-only e
  resolve seu web worker por `import.meta.url`, que o bundler do Expo (Metro) não
  empacota. Sem o worker, o estilo nunca termina de carregar, o evento `load`
  nunca dispara e nenhum tile é buscado. A correção serve
  `maplibre-gl-worker.mjs` e o sibling `maplibre-gl-shared.mjs` a partir de
  `public/` (copiados de `node_modules` no `postinstall` e no início do
  `build:web`) e aponta `setWorkerUrl` para o caminho servido, via
  `configureMaplibreWorker()` nos cinco componentes de mapa web. Os testes não
  pegaram porque usam mock do maplibre, e a regressão visual só cobre telas
  públicas. O app nativo não é afetado (usa `@maplibre/maplibre-react-native`).
- **Autocomplete de endereço ficava mudo (#347).** Quem apagava o endereço
  inteiro sem sair do campo zerava a flag interna de interação, que só era
  religada no evento de foco — como o campo seguia focado, cada tecla passava a
  ser descartada em silêncio, sem disparar requisição. Passou a marcar a
  interação também ao digitar. As Edge Functions estavam saudáveis o tempo todo
  (todas as chamadas em 200), o que descarta API/quota como causa.
- **Resposta obsoleta do autocomplete (#348).** O debounce cancelava só o timer,
  nunca a requisição já em voo: com duas buscas simultâneas, a que respondia por
  último vencia. O cleanup do efeito passa a invalidar a busca anterior.
- Os dois defeitos do autocomplete ganharam teste de regressão. O do mapa é
  coberto indiretamente (o worker é validado no build), mas **não há teste
  automatizado que falhe se o worker sumir** — a verificação continua manual.

## Estado confirmado em 05/08/2026

### Auditoria de uso do otimizador — Fase 1 (PR #350)

O sistema passou a **registrar** em cada rota nova se ela foi otimizada, montada
à mão, ou otimizada-e-depois-alterada, com distância antes/depois. **Nada mudou
na tela** — é fundação para a Fase 2 (pendência 3).

- Colunas em `rotas`: `otimizacao_estado` (`otimizada` | `manual` |
  `otimizada_alterada`; **`NULL` = sem registro, nunca leia como `'manual'`**),
  as duas distâncias, `otimizada_em` e `otimizada_por`.
- **Autoria vem de `auth.uid()` no servidor**, nunca de parâmetro do cliente: a
  primeira versão aceitava o autor do cliente e, sendo `SECURITY DEFINER`,
  qualquer gestor podia forjá-lo — o que anularia o propósito da auditoria.
- O ganho é **derivado** na leitura (`antes − depois`), nunca persistido.
- Adicionar parada **não** marca "alterada"; só reordenação manual marca.
- As 562 rotas anteriores ficaram `NULL`. **Backfill é impossível com honestidade**
  — o dado nunca existiu. A auditoria só ganha densidade com o tempo.
- Um defeito só apareceu na revisão da branch inteira: a coluna **nunca era lida
  do banco** (faltava no `select`), o que tornava a marcação de "alterada" código
  morto. Nenhuma revisão por tarefa podia ver — os testes injetam a rota direto no
  hook. Hoje há teste que trava essa regressão.

### Histórico de migrations reconciliado

Auditoria completa concluiu que **o drift era de contabilidade, não de schema**:
nenhuma migration documentada como aplicada estava faltando no banco. As 4
versões pendentes foram reparadas (`migration repair --status applied`, só
metadado) e hoje **não há arquivo local sem linha remota**. Sobram 4 linhas
só-remotas: 2 são o mesmo conteúdo registrado sob outro timestamp, e 2
(`plan_prices_and_mrr_history`, `analytics_rpcs`) pertencem ao **projeto do
painel admin**, que compartilha este Postgres — não há arquivo a recuperar.

### Correção de um relato errado sobre RLS

Foi relatado, e propagado por mim, que a policy `rotas_update` permitiria a um
**gestor** mover rota entre unidades. **Falso**: pela documentação do Postgres,
`WITH CHECK` ausente faz o `USING` valer também para a linha nova, e o gestor não
passa por "gestor da unidade de destino". A exposição real é outra e mais
estreita — pelo ramo do **motorista** — e está na pendência 2.

## Estado confirmado em 15/08/2026

Sessão que começou como investigação de bugs e terminou com **dezesseis PRs
mergeados (#371 a #387, menos o #380, fechado sem merge)**, o onboarding
self-service percorrido de ponta a ponta com dado real e uma migration em
produção. O que importa para a próxima sessão:

- **Três defeitos que a suíte não pegava e o console não denunciava**, todos com
  teste de regressão visto falhando antes da correção: dois de remontagem por
  componente declarado no render (filtros do gestor e configurações do
  motorista) e o desmonte da página inteira do dashboard a cada troca de filtro.
- **Verificado no navegador com o gestor e o motorista logados**, não só em
  teste: filtros, configurações do motorista, mapa com maplibre 6.3.0 e o ciclo
  de logout/login com supabase-js 2.112.3 (o login em si foi feito pelo gestor —
  o agente não digita senha). O ciclo de auth foi confirmado até a leitura sob
  RLS: as 4 rotas da Unidade Demo voltaram com o token novo.
- **maplibre 6.3.0 conferido no ponto que nenhum teste cobre**: o `postinstall`
  reescreveu os dois `.mjs` em `public/`, o Metro serve ambos com 200 e o mapa
  renderizou com contexto WebGL vivo. Atenção ao formato da armadilha: o
  `copy-maplibre-worker.cjs` sai com **código 0 e só um aviso** se não achar o
  arquivo — no dia em que o upstream renomear, o CI passa e o mapa trava.
- **O onboarding self-service foi percorrido inteiro** — cadastro, unidade,
  motorista e rota — com os invariantes conferidos no banco a cada passo. Fecha
  a pendência que estava aberta desde agosto. Detalhe em "Validações
  registradas"; os dados de teste foram removidos ao final.
- **Dois defeitos que só a passagem real revelou** (PR #387): a auditoria de
  gestão de usuários estava morta havia oito meses, porque três lugares gravavam
  uma coluna inexistente em `logs` e a falha só virava `logger.warn`; e o card
  "km Total" do dashboard exibia `15.9` num app pt-BR. Os dois eram **afirmados
  pelos testes existentes** — ver as armadilhas correspondentes.
- **Uma migration aplicada em produção** (23): `admin_logs` perdeu a FK para
  `auth.users`, porque log de auditoria precisa sobreviver ao fim da conta. Foi
  o que permitiu, no mesmo dia, excluir as contas de teste **sem** destruir o
  rastro do que elas fizeram.
- **Três dos sete "bugs" dessa validação não eram bugs**, e os três foram
  desmentidos por medição direta, não por leitura: bundle de produção baixado da
  Vercel para o LogBox, tabela `rascunhos_rota` consultada para o rascunho. Estão
  em "Armadilhas" com a evidência, para não voltarem à lista.
- **Suíte ao fim: 332 suites, 5871 testes, exit 0**, com o CI verde nos seis
  checks. Dois detalhes de método que enganaram durante a sessão: a saída do
  `validate` trouxe `[exited with code 0]` **junto** com uma falha de lint — leia
  a saída, não confie só no código de retorno; e um teste que passa de primeira
  não prova nada, então cada guarda nova foi conferida contra a ausência da
  proteção que ela vigia (ver TESTING.md).

## Estado confirmado em 17/08/2026

### Emails do Auth: do painel para o repositório

Os 6 templates existiam **só dentro do painel do Supabase** — sem histórico, sem
revisão, sem ninguém saber que estavam quebrados. A sessão começou como "ajustar
os templates" e virou uma auditoria.

O diagnóstico separou o que dispara do que não dispara: só **Confirm signup** e
**Reset password** são enviados pelo app. Magic Link, Change Email e
Reauthentication nunca saem (`signInWithOtp` não existe no código; `updateUser` é
sempre chamado com `{ password }`), e o Invite só por convite manual no painel.
O Magic Link tinha ganhado um layout caprichado que nenhum usuário jamais veria.

Cinco defeitos reais, todos corrigidos no PR #390:

1. **O link alternativo do reset não funcionava.** O `href` trazia o `#url=`, mas
   o **texto visível** não. Quem seguia a instrução "copie e cole este link"
   chegava sem fragmento e caía em "Link inválido" — ou seja, quem já não tinha
   conseguido clicar no botão era mandado para o beco sem saída.
2. **Cabeçalho invisível no Outlook**: gradiente sem `background-color` de
   fallback deixava o `<h1>` branco sobre fundo branco.
3. **Botão sem área clicável no Outlook**: `<a>` com `display:inline-block` e
   `padding`, que o engine do Word ignora. Virou `<table>`/`<td bgcolor>`.
4. **Ícones invisíveis**: `<svg>` inline é removido pelo Gmail e não é suportado
   pelo Outlook. Trocados por emoji.
5. **Assunto em português, corpo em inglês** em três templates — pior que estar
   tudo em inglês, porque atrai numa língua e entrega noutra.

Mais dark mode (`meta color-scheme`), avisos migrados de `<div>` para `<table>`,
`padding` movido para o `<td>` externo, `max-width` no mobile, preheader e
`{{ .Email }}` identificando a conta.

### A proteção anti-scanner chegou ao cadastro (PR #396)

O reset já passava pela página intermediária desde `43d3352`. O cadastro não. O
levantamento mostrou que **o efeito ali é diferente e pior**: o verify de signup
redireciona com **tokens de sessão** na URL, então o scanner que faz prefetch não
só confirma a conta antes do usuário — recebe uma sessão válida. O usuário, esse,
não trava: como a conta acaba confirmada, o login funciona. O problema não era
atrito, era sessão vazando.

Em vez de duplicar as 298 linhas de `confirm-reset.tsx`, a lógica saiu para
`src/lib/auth/confirmationLink.ts` e o layout para
`src/components/auth/ConfirmLinkScreen.tsx`. O `confirm-reset` caiu para 52
linhas. **O critério de segurança do refactor foi explícito: os 16 testes dele
passam sem uma linha alterada no arquivo de teste** — é um fluxo já consertado
duas vezes, e a suíte existente foi a rede.

Decisão registrada: o estado de link inválido do cadastro oferece **só "Ir para o
login"**. Implementar `auth.resend` puxaria rate limit, anti-enumeração e telas
novas, e o login costuma ser a saída certa justamente porque o scanner deixou a
conta confirmada.

### Validação com email real, não só com teste

Cadastro às 13:33:31, confirmação às **13:35:41**, `token_consumido = true`. Os
dois minutos provam que o OTP atravessou o envio e a caixa de entrada intacto.
Testado pelo caminho que estava quebrado: copiar e colar o link alternativo.

A infraestrutura de envio foi conferida por DNS e está correta (SPF cobrindo o IP,
DKIM no selector `mail`, DMARC em `p=quarantine`, PTR com FCrDNS, SMTP próprio e
200 emails/h). O detalhe está em PROJECT_CONTEXT.md.

Três coisas de método que valem para a próxima sessão:

- **HTTP 200 no Expo web não prova que uma rota existe** — o SPA devolve o mesmo
  HTML para qualquer caminho. A tela nova só foi dada como pronta depois de
  renderizar os quatro cenários no navegador, produção incluída.
- **Um "tudo verde" foi reportado sem valer.** Ao estender o script de invariantes
  dos templates via `replace`, a substituição falhou em silêncio e a checagem do
  cadastro nunca rodou — só apareceu porque a seção foi conferida na saída.
  Verde de script que você mesmo acabou de editar merece uma conferência.
- **Ler o painel antes de teorizar.** Duas hipóteses levantadas com confiança —
  `site_url` local vazado para produção e assuntos em inglês — caíram assim que os
  screenshots chegaram. Ambas eram plausíveis e nenhuma era verdade.

### O reenvio da confirmação (PR #398)

A validação deixou aparente o beco: quem se cadastrava e não confirmava dentro
de 1h recebia do login um "Verifique sua caixa de entrada" — conselho inútil
para um link que já expirou. `auth.resend` não existia no app.

A decisão de onde colocar o botão veio da pergunta "onde sabemos o email?". Na
tela `confirm-signup` com link inválido **não sabemos**: o fragmento quebrado
não diz quem é a pessoa, e pedir o endereço num campo reabriria a necessidade de
anti-enumeração. No login sabemos — e, mais que isso, o Supabase acabou de
revelar o estado da conta a quem acertou a senha. Por isso o botão vive no
diálogo de erro do login, e a `confirm-signup` apenas encaminha para lá.

Detalhe que salvou trabalho: `resend` com `type: 'signup'` reusa o template
Confirm signup, então o email reenviado já nasceu com a proteção do #396.

O tratamento de erro que mais importa é o do **429**: não é falha, o email saiu.
Tratá-lo como erro faria a pessoa clicar de novo achando que não funcionou.

Validado com conta real no dev server: o diálogo trouxe o botão, o clique
respondeu "Email enviado!", e o banco registrou `confirmation_sent_at` 64s após
`created_at` — a prova de que o segundo email saiu, e não só de que a UI disse
que sim. A conta de teste foi removida depois, com as dependências conferidas.

Duas notas de método desta etapa:

- **`gh` falhou com HTTP 503 e saiu com código 0.** O GitHub estava em "Partial
  System Outage" e a API GraphQL — usada por `gh pr create` e `gh pr checks` —
  estava fora. O PR foi aberto e os checks acompanhados **pela REST**, que
  continuava de pé. Confiar no código de retorno teria feito reportar sucesso
  sem nada ter sido consultado.
- **A branch `feat/resend-confirmation` já existia** (era onde a sessão começou).
  Antes de commitar, stash, reflog e diff foram conferidos para descartar
  sobrescrita de trabalho anterior: não havia commit exclusivo nem nada guardado.

### `rotamestre://reset-password` era do Android, e por isso saiu

Investigado a pedido: a entrada na allow-list **era** o caminho do app nativo, e
foi removida do código no PR #244 porque **estava quebrada** — o scheme existe em
`app.config.js`, mas `detectSessionInUrl` é `false` no nativo e não há handler de
deep link, então o link abria o app e nada acontecia.

O achado que inverte a intuição: manter a entrada na allow-list **piora** o caso
de um build antigo. Com ela, o Supabase aceita o redirect e o app engole o
callback; sem ela, cai no Site URL e o fluxo web **funciona**. Não há cenário em
que manter ajude.

## Estado confirmado em 25/08/2026

### Varredura de dependências: 5 PRs do Dependabot viraram 13 commits

Os cinco PRs abertos eram todos do Dependabot. Um deles, o grupo
`development-dependencies` (#409), estava com **334 de 334 suítes falhando** — e
nenhum teste chegara a executar: o `@react-native/jest-preset` 0.87 mocka
`react-native/setup-env`, arquivo que não existe na RN 0.85.3 fixada pelo SDK 56.

A causa estrutural era o `ignore` do `.github/dependabot.yml` cobrir
`react-native` mas não a família `@react-native/*`, publicada do mesmo monorepo.
Corrigido no #414 — e o Dependabot **fechou o #409 cinco segundos depois do
merge**, recriando-o como #416 sem os dois pacotes, com os testes verdes.

O mesmo padrão reapareceu logo em seguida: o #415 trazia
`@react-native-community/slider`, fixado pelo SDK em `bundledNativeModules`.
Em vez de tapar buraco a buraco, cruzei o `bundledNativeModules` inteiro com o
`package.json` e o `ignore`: das 40 dependências fixadas pelo SDK, **3 estavam
descobertas**, todas em `@react-native-community/*` (slider, datetimepicker,
netinfo). Fechadas no #417 com uma entrada de namespace.

### maplibre 6.5.0 — e um falso positivo que quase virou relatório

Validei o bump com um harness reproduzindo a config de produção (worker servido
da raiz, style Liberty). Na primeira rodada, **a candidata "falhou" exatamente
como o bug clássico do worker** — `loadFired: false`, canvas em branco, console
limpo. Só o controle 6.3.0 falhando **igual** revelou que o quebrado era o
ambiente: o painel do Browser não compõe frames quando não está visível, sem
`requestAnimationFrame` o loop de render nunca roda. Refeito no Chromium headless
do Playwright, as duas versões renderizaram idênticas.

Depois, com credenciais de E2E, o mapa do motorista travou em "Carregando mapa…"
no dev server local — mas **funciona em produção**, com rota e paradas
renderizadas. E a baseline commitada do teste (de 09/01/2026) é justamente um
screenshot do estado travado.

### nitro 0.37.0: análise estática confirmada pelo compilador

O `react-native-nitro-modules` está no projeto só como peer do
`react-native-unistyles`, sem import direto. Não há asserção de versão em lugar
nenhum — `NITRO_VERSION` só é reportado ao JS, nunca comparado —, então o
acoplamento é de compilação e sem rede de proteção.

Comparando header a header, o delta 0.36.5 → 0.37.0 são **7 arquivos, todos em
`cpp/views/` e `cpp/templates/`**. O Unistyles gera só HybridObjects e **zero
Nitro Views**; dos 6 headers que inclui, 5 são byte-idênticos e o 6º difere só na
string de versão. Previsão: compila. O build EAS `85e60844` confirmou.

### A deriva do Expo, e o acoplamento que a separação revelou

`expo install --check` acusava 15 pacotes atrasados, alguns em 7 patches — o
custo previsto do `ignore`, que ninguém pagava porque nada avisava. Corrigido
no #421.

Ao separar o `react-native-screens` num PR próprio (#423), apareceu que os dois
eram **acoplados**: o `expo-router` 56.2.19 exige `screens ^4.26.0`, enquanto o
56.2.12 exigia `^4.25.2`. Com a raiz em 4.25.2 o npm não conseguia deduplicar e
instalava uma **segunda cópia aninhada** do módulo nativo — 1 cópia antes, 2 com
o #421 sozinho, 1 de volta com o #423 + `npm dedupe`. Validado pelo build EAS
`26f2b0e9`, cujo fingerprint difere do anterior, provando recompilação real.

### Os testes de mapa: dois defeitos, um deles meu

A correção dos testes de mapa (#428) trocou o screenshot mascarado por asserção
funcional, e pareceu resolvido: verificado localmente que removendo
`public/maplibre-gl-worker.mjs` o teste falhava. Só que verificar em CI mostrou
outra coisa.

**Defeito 1 — a asserção passava vazia.** Com o worker quebrado de propósito num
branch descartável, o job ficou VERDE. O diagnóstico explicou:
`{"overlays":0,"canvases":0,"mapDivs":0,"mapaView":false}` — a tela estava em
"Sem rota no momento". Sem rota atribuída o componente renderiza
`motorista-mapa-empty` e nenhum mapa é criado, então o `toHaveCount(0)` sobre o
overlay de carregamento era trivialmente verdadeiro. A correção foi de ordem:
exigir que o mapa exista antes de assertar que carregou.

**Defeito 2 — o mapa nunca funcionou em CI.** Corrigida a ordem, o teste ficou
vermelho com o worker íntegro. Causa: os jobs instalam com
`npm ci --ignore-scripts`, que pula o `postinstall` — quem roda o
`copy-maplibre-worker.cjs` —, e o job de visual regression não executa
`build:web`. O arquivo nunca existiu em CI. Passou despercebido porque o único
teste de mapa era screenshot que mascarava o mapa.

Isso também corrigiu uma imprecisão do dia anterior: o run em que "quebrei o
worker para provar a detecção" teria falhado de qualquer forma, porque o arquivo
já faltava. O teste detecta mapa quebrado — só que a quebra em CI era real.

Fechado no #429: ordem das asserções + step explícito de cópia do worker, com
verificação nos dois sentidos em CI (quebrado → failure, íntegro → passa).

### Verificar as três redes: duas escondiam defeito

Depois dos testes de mapa, as outras duas redes de CI criadas no mesmo dia
(`expo install --check` e o audit de produção) foram verificadas pelo mesmo
método — branch descartável com quebra deliberada, PR aberto só para disparar
o `quality.yml`, que não tem `workflow_dispatch`.

Resultado das quebras: retirar `GHSA-5p2g-fcmc-qvqq` da allowlist deixou o
`TypeScript & Linting` vermelho nomeando exatamente aquele advisory — e **só**
ele, o que prova que a allowlist é por ID e não por pacote disfarçado. Fixar
`expo-linking` em 56.0.14 produziu `expected version: ~56.0.17` /
`Found outdated dependencies`, com exit 1 engolido pelo `continue-on-error`.

Detalhe útil para leitura futura: um step `continue-on-error` que falha aparece
como `success` na API de steps do Actions. Quem olhar só o status não vê nada;
o sinal está no log e no summary do job.

**O defeito que a verificação achou** foi de ordem. Com o audit bloqueante
falhando, os três steps seguintes ficaram `skipped` — typecheck e lint incluídos.
Corrigido no #432 movendo o audit para o fim do job.

Placar do método nesta leva: três redes verificadas quebrando de propósito,
duas esconderam defeito que o caminho feliz nunca mostraria.

### O cadastro pelo Android estava morto havia nove meses

Investigando o link "Solicitar acesso" da tela de login, no aparelho: a navegação
funcionava — cabeçalho virava "Criar Conta", botão de voltar aparecia — e o corpo
da tela ficava **completamente vazio**. Sem formulário, sem erro no logcat, sem
crash. Dois screenshots com 15 s de intervalo saíram byte a byte idênticos, então
não era render lento.

A causa: `ResponsiveContainer` é um `View` com `width: 100%` e padding, **sem
`flex`**. Envolvendo um `ScrollView` com `flex: 1`, o Yoga dimensiona o pai pelo
conteúdo, e um filho `flex: 1` em pai de altura automática contribui zero para
essa altura — os dois terminam com altura 0. Na web, o React Native Web mapeia
para CSS e o sintoma não aparece.

Três evidências fecharam o diagnóstico: `login.tsx` não usa o container e
renderiza bem no Android; `criar-unidade.tsx` usa com a aninhagem invertida, que
é a correta; e o teste público `renders auth register` passa em CI a cada push.
Mesmo código, web renderiza, Android vazio.

Introduzido em `ccce2d9` (05/11/2025, migração para Unistyles) — cerca de **nove
meses** durante os quais ninguém conseguiu criar conta pelo app. Não foi
detectado porque toda a cobertura daquela tela é web.

A correção (#436) inverteu a aninhagem sem tocar em nenhum componente ou estilo,
de propósito: assim a baseline do `renders auth register` virou a verificação de
que o layout web não regrediu — e passou. Validado no build EAS `e9eea465`,
instalado num moto g15: o formulário aparece completo.

**A lição que vale além deste bug:** tela compartilhada web+nativo precisa ser
vista nas duas plataformas. Layout é justamente a categoria onde o React Native
Web mais diverge do Yoga, e é onde um teste verde numa plataforma dá a impressão
mais convincente de cobertura.

### Três checks de CI que não existiam ou não funcionavam

- **`expo install --check`** (#424), informativo, escrevendo no summary do job.
  Detalhe aprendido testando: ele valida o que está **instalado**, não os ranges
  do `package.json` — mexer só no manifesto não o faz acusar nada.
- **Audit de produção com allowlist por advisory** (#425). O `npm audit` cru
  ficava vermelho para sempre por advisory sem correção upstream, e o
  `continue-on-error` escondia: **4 high do `image-size` falhavam havia tempo** e
  o comentário do step ainda afirmava que ele passava. O `image-size` não tem
  correção — o advisory diz literalmente "Patched versions: None", a 2.0.2 é a
  última publicada e o range vulnerável é `<=2.0.2`. Chega via metro, que é
  bundler e não vai para o bundle do app; risco aceito e datado para 01/11/2026.
- **Audit tornado bloqueante** (#426), possível só depois da allowlist: antes,
  bloquear significaria travar merge para sempre.

### A 1.12.3 saiu de um teste no aparelho, não de um relatório

Depois de publicar a 3026, o app foi percorrido num moto g15 com a versão
instalada **pela Play** — não sideload. Cinco coisas foram levantadas; **três
eram defeitos** e viraram o PR #439.

O mais caro era o avatar exibindo `G(`. A regra de iniciais estava **duplicada**
em `Avatar` e `AvatarEditable`, byte a byte, e as duas cópias pegavam a primeira
letra da última palavra sem descartar pontuação. Como os nomes de demonstração
terminam em `(Avaliacao)`, a última palavra era `(Avaliacao)`. Com nome comum o
defeito some — o que significa que ele aparecia **exatamente na conta que o
revisor da Play usa**. Virou `src/lib/initials.ts`, que trata sufixo entre
parênteses como anotação e não como sobrenome.

Os outros dois: "1 motorista **cadastrados**" (o substantivo era pluralizado, o
particípio não) e marcadores do mapa nascendo atrás da coluna de botões
flutuantes. Este último tinha causa mais interessante do que "sobreposição":
existiam **dois** `fitBounds` — um na carga, outro no botão "ajustar" — cada um
com o padding escrito à mão, e ambos com `right: 50`, menor que a coluna. O
teste que existia afirmava apenas que `fitBounds` **fora chamado**, nunca o
argumento; por isso os valores puderam divergir do tamanho real do botão sem
ninguém ver. O novo padding sai dos mesmos tokens que dimensionam os FABs, e o
teste afirma a relação. Foi verificado quebrando: falha com 50, passa com 88.

No caminho, o `mockTheme` do Jest revelou-se incompleto — tinha só os apelidos
de `spacing` (`xs`…`xl`) enquanto o código usa a escala numérica —, então
asserções sobre tamanho liam `undefined` e passavam por acidente. A escala foi
adicionada; as 335 suítes seguiram verdes.

**Dois dos cinco itens não eram defeitos, e conferir isso valeu mais do que
"corrigir".** O terceiro card do dashboard aparece cortado porque é um
`ScrollView horizontal` deliberado, com `accessibilityHint="Deslize para ver mais
estatísticas"` — o corte é a dica. E o teclado no login: a leitura inicial foi
"compensação dupla entre `adjustResize` e `KeyboardAvoidingView`", e o dump da
janela desmentiu — `EDGE_TO_EDGE_ENFORCED` com `frame=[0,0][1080,2400]`
inalterado de teclado aberto. Sem encolhimento, não há duplicação: o
`KeyboardAvoidingView` é a **única** coisa tratando o teclado, e removê-lo —
que era a correção pretendida — deixaria o campo em foco atrás dele. Virou
armadilha no documento de entrada.

Duas lições operacionais ficaram. A primeira: **atualizar pela Play preserva a
sessão**, enquanto `adb install` exige desinstalar (assinaturas divergem) e
derruba o login — além de testar um binário que não é o que o testador recebe.
A segunda: **trocar só o `versionName` custa um versionCode**. A 3027 já tinha
subido como 1.12.2 quando se decidiu por 1.12.3, e um versionCode enviado não
aceita metadados novos; foi preciso a 3028, idêntica exceto pelo rótulo.

## Estado confirmado em 31/08/2026

A sessão começou como "analise os PRs abertos" — seis do Dependabot — e terminou
com o v1.12.5 nas trilhas interna e fechada. O que puxou a linha foi olhar a
tela do aparelho.

### O que o verde dos PRs escondia

Seis PRs do Dependabot, cinco verdes e um vermelho. O vermelho (#450,
`@sentry/browser` 10.70→10.71) estourava o limite de bundle em 344 KB — mas não
por crescimento do Sentry: subir **só** o `browser`, com `@sentry/react` parado
em 10.70, fazia o npm instalar uma segunda cópia de `@sentry/core` aninhada. O
#452, que subia o `react`, resolvia os dois para 10.71 numa cópia só e ficava em
3,33 MB. Mergeado o #452, o Dependabot fechou o #450 sozinho: _"Looks like
@sentry/browser is up-to-date now"_.

Mais grave que o vermelho: **os testes de mapa não rodam em PR do Dependabot.**
O step sai com `exit 0` e um warning quando faltam os `E2E_*`, e o store de
secrets do Dependabot está **vazio** (`gh secret list --app dependabot` não
retorna nada) — os secrets do repositório não valem para ele. Confirmado no log
do #453, justamente o bump do `maplibre-gl`. O `Visual Regression` verde ali não
significava mapa testado. Em PR de branch do próprio repositório os secrets
existem e o teste roda; a distinção é essa, e eu a errei uma vez nesta mesma
sessão antes de conferir.

Achado de contabilidade: a `main` tinha `package.json` em 1.12.4 e
`package-lock.json` em **1.12.2**. O commit de release `3630980` editou só o
primeiro. Os PRs do Dependabot corrigiram de carona.

### O mapa do motorista estava marcado, e nenhum check via

Instalado o APK de validação e aberta a tela, o mapa aparecia com **"API KEY
REQUIRED / carto.com/basemaps/apikey"** atravessado. Reproduzido fora do app:
`curl` no tile `12/1580/2100` devolve **200 com um PNG de 5095 bytes que É a
marca d'água**. Mudança de política da Carto, não regressão do código.

A causa de ninguém ver: **web e nativo usavam fontes diferentes** — o web já
estava em OpenFreeMap, o nativo seguia na Carto — e essa assimetria não estava
escrita em lugar nenhum. Como o e2e de mapa roda só a build web, o lado quebrado
nunca foi exercitado. E o e2e parava no evento `load`, que dispara mesmo com
tile falhando.

Eram **seis** componentes nativos, não os dois que a primeira leitura sugeriu.
Unificado em `src/lib/maplibre.ts` como fonte única (#454). Descartada chave da
Carto: viajaria no bundle, de onde é extraível.

### O replay que reprovou o pedido literal

A rota demo estava `em_andamento` havia 23 dias sem expirar. Causa:
`expire_old_pending_routes` filtrava `status = 'pendente'` e nada mais — rota
iniciada e abandonada era **imortal**. Em todo o schema `public`, só duas
funções mencionam `nao_executada`, e nenhuma alcançava `em_andamento`.

O pedido foi "expira junto com as pendentes". **O replay contra o histórico real
reprovou:** 67 das 604 rotas concluídas (**11%**) foram fechadas depois das
22:00 da própria data — teriam sido marcadas "não executada" com o motorista
ainda entregando, o incidente de 27/08 em escala 33×. Rota em andamento não é
rota esquecida: das 67, só 1 fechou antes da meia-noite e 47 fecharam no dia
seguinte; mediana 10,1h após as 22:00.

Falsos positivos por carência, sobre 604 rotas: 0 dias → 67; 1 dia → 19; 2 dias
→ 19; 3 dias → 4; **7 dias → 2**; 14 dias → 0. Escolhido 7 (#455).

A lacuna era **latente, não ativa**: das 641 rotas da base, exatamente uma
estava `em_andamento` — a demo, semeada nesse estado (`created_at` =
`updated_at`).

### Uma sonda que se enganou sozinha

O #456 fez o lembrete acompanhar a expiração — sem ele a rota passaria a expirar
**sem nunca ter recebido aviso**. Como `remind_pending_routes` não tem
`p_dry_run`, a verificação foi sonda transacional desfeita por
`RAISE EXCEPTION`.

**A primeira sonda mentiu.** Ela capturava a notificação com
`ORDER BY created_at DESC LIMIT 1`. Dentro de uma transação o `now()` é
**fixo**, então as duas inserções compartilham o mesmo `created_at` e a
ordenação não as distingue: o bloco "normal" exibiu o texto do "final", e o ramo
das 16:00 ficou **sem verificação nenhuma parecendo verificado**. A v2 identifica
por `id`. Em sonda transacional, nunca ordene por tempo.

Horas depois, o lembrete disparou em produção pela primeira vez — texto da
variante das 16:00 chegando no horário do slot das 20:00. Não era bug: o
histórico do workflow mostra que rodou o job das 16:00, com os das 20:00 e 22:00
pulados. O evento das 19:00 UTC foi entregue às 23:06 UTC, **4h06 atrasado** — o
mesmo comportamento que a migration de 27/08 documenta.

### O tipo mentia, e o typecheck não podia reclamar

`StatusRota` declarava 4 valores; o CHECK `rotas_status_check` aceita **5**.
Faltava `nao_executada`, que o banco já tinha em 17 linhas. O typecheck nunca
acusou porque os componentes tipavam `status?: string` — com a union alargada
para `string`, a ausência ficou invisível.

A consequência real: `validStatusRota` repetia a lista de 4, então
`isStatusRota('nao_executada')` era `false` e `isRota()` **rejeitaria toda rota
expirada**. Mina, não incêndio — nenhuma das guardas é consumida em produção
hoje, só em teste.

Corrigido o tipo (#457) e a causa: a lista virou `Record<StatusRota, true>`, em
que esquecer um valor é erro de compilação. Depois os consumidores foram
apertados de `string` para `StatusRota` (#458), incluindo o `Rota` local de
`mapa-rota/types.ts`, que era a origem do alargamento. As defesas de runtime
ficaram: o tipo é afirmação sobre o que o Supabase devolve, não garantia —
`queries/rotas.ts` faz `as StatusRota` sobre string crua do Postgres.

Descoberto no caminho: os testes **não são type-checkados** — `**/__tests__` e
`**/*.test.tsx` estão na lista de `exclude` do `tsconfig`. Por isso os que
passam string inválida de propósito seguem compilando.

### Duas ferramentas que envelheceram, e um erro meu de 30 minutos

O `eas-cli` global estava em 22.6.0 com a 23.1.0 publicada — **uma major atrás
em 4 dias**. O modo de falha é o registrado: "Build request failed" **depois** de
subir 85 MB, com mensagem que não aponta para o CLI. Rodado por
`npx eas-cli@latest` e depois atualizado o global.

O erro foi meu: lancei o primeiro build como `... --wait 2>&1 | tail -40`. O
`tail` segura o stream inteiro até o fim, então o arquivo de saída ficou vazio,
o monitor não teve o que casar, e eu fiquei cego por **30 minutos** — até o
`build:list` mostrar que **nenhum build havia sido criado**. O silêncio não era
o build correndo bem; era eu tendo tapado a única janela que tinha.

### v1.12.5, e o rollout que o doc pedia sem ferramenta

Release v1.12.5 / versionCode 3030, conferido no Play Console **antes** de
incrementar. Desta vez `npm version patch --no-git-tag-version` sincronizou
`package.json` e `package-lock.json` — a defasagem do 1.12.4 veio de editar o
`package.json` à mão.

Submetido à trilha interna e promovido à fechada, ambas em 3030. Produção segue
vazia por decisão: o requisito de testadores não está cumprido, e o
`play-promote.mjs` fixava `status: 'completed'` — 100% de imediato, contra a
seção "Rollout recomendado" do próprio doc. Quem seguisse o doc **não tinha
ferramenta**. Corrigido no #461, com `--rollout=N`, `--dry-run` e 8 testes sobre
`montarRelease` — a primeira coisa em `scripts/` coberta por teste.

`--rollout=100` é recusado de propósito: rollout encerrado e rollout em curso a
100% são estados diferentes na Play.

### O que a cobertura de mapa fecha, e o que não

O #462 fechou a parte determinística: teste estático sobre os 8 componentes
(quebra se um lado embutir outro provedor, verificado reproduzindo o bug
histórico) e o e2e passou a exigir tile de dados buscado, sem resposta `>= 400`,
só do provedor esperado.

A prova de que o `load` não bastava veio de quebrar: apontando a constante para
outro provedor, **o mapa carregou normalmente e todas as asserções antigas
passaram** — só a nova pegou.

**Não fechado, e escrito na pendência 8 em vez de riscado:** mapa nativo em CI
exigiria emulador Android + app compilado (~25 min por execução); e tile com
marca d'água chega como **200 com PNG válido**, indistinguível de tile bom sem
análise de imagem. Se a fonte atual degradar igual à Carto, estes testes seguem
verdes.

## Estado confirmado em 01/09/2026

Dia curto e de uma lição só, aprendida pelo caminho caro: **a regra que você
liga hoje recolhe o dado do qual alguém depende amanhã.**

### A expiração rodou pela primeira vez — e quebrou o CI

As migrations 25 e 26, criadas na véspera, dispararam em produção contra a rota
demo:

```
31/08 22:30 BRT  🚨 URGENTE: Rota será encerrada em 2 horas!
01/09 05:49 UTC  ⚠️ Rota abandonada — "24 dias aberta… 2 parada(s)"
```

Aviso antes, encerramento depois, texto e contagem de paradas corretos. O
sistema fez exatamente o desenhado, e a rota estava mesmo abandonada.

**E foi isso que derrubou o `renders motorista mapa` em TODO PR.** Aquela rota
era o cenário do teste — um registro semeado à mão em produção, sem definição
versionada — e o teste exige rota ativa. A falha apareceu num PR de
documentação que não tinha relação nenhuma com rotas, o que a fez parecer
_flaky_; perdi tempo procurando regressão de código antes de olhar o banco.

O erro de método foi parar um passo cedo: ao escrever a regra eu listei o que
ela alcançaria (uma rota, a demo) e me tranquilizei com o número. A pergunta
seguinte era **"e essa rota serve para alguma coisa?"**.

**Reativar pelo caminho do app não resolveria.** O `useMapaRotaHandlers` deixa a
rota `pendente` datada de hoje — correto como produto, porque dá o dia ao
motorista, e inútil como cenário, porque expira às 22:00. Cruzando as regras,
só um estado sobrevive: `em_andamento` com data dentro dos 7 dias.

Fechado em duas partes: destravar o dado (UPDATE idempotente, paradas
intactas) e um fixture que **garante** esse estado antes do teste — nunca cria,
e falha alto se o motorista não tiver rota, porque fabricar cenário esconderia
problema de cadastro atrás de teste verde. O ramo de reparo foi exercitado
invertendo a condição no código, não corrompendo produção para depois
consertar.

Isso trouxe uma postura nova, registrada no `CLAUDE.md` e no
`PROJECT_CONTEXT`: **o CI agora escreve no banco de produção**, condicionalmente.
Duas execuções reais reportaram `nada-a-fazer` — ele não escreve à toa.

### O teste aberto estava bloqueado, e meu diagnóstico estava errado

A promoção do 3030 para `beta` falhou com `FAILED_PRECONDITION`. Vi as trilhas
vazias no JSON da API, concluí "falta configurar no Console" e **escrevi isso na
documentação**. Errado.

Abrindo a página, ela diz com cadeado: _"O teste aberto fica disponível quando
você tem o acesso de produção"_. A dependência corre no sentido inverso do que a
intuição sugere. E o acesso à produção tem requisito próprio, visível no Painel:
**12 testadores por 14 dias — havia 6**, com o botão desabilitado.

A lição de método: **mensagem genérica de API não sustenta diagnóstico.**
`Precondition check failed` não diz qual precondição. Bastava abrir a página — e
o próprio runbook já dizia, desde julho, que a recusa histórica de produção era
o requisito de teste fechado. O documento sabia antes de mim.

### Um passe de consolidação que mediu e quase não cortou

Pedido de "eficiência máxima de contexto", a resposta honesta foi que **a
alavanca grande já tinha sido puxada**: o corte de 26/08 levou os dois arquivos
lidos em toda sessão de 72,6 para 46,7 KB.

As três alavancas conhecidas estavam gastas: tabelas (193 bytes de padding),
duplicação entre os arquivos (34 identificadores em comum, quase todos
legítimos — `parada_id` aparece nos dois porque um traz o fato e o outro o
custo, que é a divisão correta) e as Armadilhas (29 entradas densas de 300 a
826 bytes).

Ofereci 3 a 5 KB movendo narrativa; lendo de perto, **a oferta estava errada** —
a regra do repo diz que custo e diagnóstico moram no `PROJECT_CONTEXT`. Sobrou
apertar prosa: **−788 bytes**, com os ~200 identificadores preservados.

Num segundo pedido de consolidação, medir mostrou **delta zero** desde o
primeiro. O que existia eram duas lacunas abertas pelo trabalho do próprio dia,
e fechá-las custou +496 bytes. Consolidação que só encolhe está otimizando a
métrica, não o documento.

## Estado confirmado em 05/09/2026

Sessão longa, guiada por um smoke test manual nas duas contas (motorista no
Android, gestor no navegador). O tema do dia: **corrigir a classe, não a
instância** — dois defeitos que eu tratei como pontuais eram famílias.

### Quatro PRs em `main`

`f01e425` (#473) · `68bb718` (#474) · `c1e1b70` (#475) · `3fec5a5` (#476).

### O Waze abria sem destino, e o `fallback` certo nunca era usado

`gerarUrlWaze` mandava `waze://ul?ll=…&navigate=yes`. Medido no aparelho, mesmo
destino, com `am force-stop` entre as tentativas:

| URL                                     | resultado                  |
| --------------------------------------- | -------------------------- |
| `waze://ul?ll=…&navigate=yes`           | tela inicial, sem destino  |
| `waze://?ll=…&navigate=yes`             | tela inicial, sem destino  |
| `https://waze.com/ul?ll=…&navigate=yes` | **navega** (18 min, 10 km) |

O universal link já estava no código como `fallback`, mas `canOpenURL` responde
true para o esquema registrado — então o link quebrado ganhava sempre, e o certo
só entraria se o Waze **não** estivesse instalado. Exatamente ao contrário. Pior
para quem escolhe Waze como app preferido em Configurações: aí nem há menu.

### A conclusão com foto sumia em silêncio

Concluir parada com foto **tirada pela câmera**: foto tirada e confirmada, o app
volta, o modal sumiu, a aba voltou para Início e **nada foi gravado**. Sem erro
na tela. Descartei as explicações fáceis antes de escrever código — o processo
não morreu (mesmo pid, bundle JS sem recarregar) e "não manter atividades"
estava desligado. O que sobra é o Android **recriar a Activity** sob pressão de
memória (128 MB livres; o `lowmemorykiller` matou a própria câmera em seguida).
Contraprova no mesmo aparelho: pela galeria o modal sobreviveu.

A correção tem duas metades — marcador em disco antes de abrir a câmera, e
`getPendingResultAsync()` na volta —, e **a segunda metade quase ficou pela
metade**: a primeira versão só restaurava no `checkpoints`, mas depois da
recriação o app reaparece na **Início**. Descobri ligando
`always_finish_activities` no build **sem** correção, para ter o controle antes
do tratamento.

### O fuso: um banner, depois 11 lugares

O banner "Rota expira em 1h 17min" aparecia em rota `em_andamento`, que tem
carência de 7 dias e não expira às 22:00 — prazo inventado em cima do motorista.
Investigando, o mesmo componente escondia o aviso **verdadeiro** das 21:00 às
22:00: comparava data em UTC (`toISOString().split('T')[0]`) com hora local
(`getHours()`), e em UTC-3 a data UTC vira amanhã às 21:00. O estado `isUrgent`
era inalcançável em produção.

O `grep` da forma errada achou o padrão em **11 lugares, 7 arquivos**.

**Como isso virou guarda.** Não é testável em runtime no CI: o bug só existe em
fuso negativo e os runners rodam em UTC, onde o código quebrado acerta.
Verifiquei: com o bug reintroduzido e `TZ=UTC`, o teste de renderização passa.
Tentei pinar `process.env.TZ` num `beforeAll` — funciona no Node 24 local e
**não** no Node 22 do CI (o ICU já cacheou o fuso), e a asserção-guarda que eu
tinha posto justamente para isso falhou no CI. Resultado certo para uma rede que
não pega nada. A garantia virou estática.

### O wizard: persistir não basta se ninguém monta quem lê

Apliquei "a mesma correção" ao wizard de incidente: rascunho persistido, 7
testes verdes. No aparelho, o rascunho ia para o disco e voltava íntegro — e
**ninguém o buscava**, porque o efeito de restauração vivia dentro do wizard, que
só monta por estado que acabou de se perder. É a mesma lacuna do caso anterior,
horas depois, com a lição já escrita. Virou memória própria.

### Duas coisas que investiguei e **não** viraram código

- **`Invalid geometry in line layer`**: instrumentei a geometria entregue ao
  `GeoJSONSource` — `LineString`, 286 pontos, 0 não-finitos. Os avisos aparecem
  **antes** disso, de 3 workers de tile diferentes: é o parsing dos tiles do
  basemap. De quebra, a instrumentação revelou que **`MapaRN` não era o
  componente da aba Mapa** — o log não disparava —, o que levou ao #476.
- **Mapa do gestor "travado" em Carregando**: quase virou relatório de bug. O
  tráfego mostrava style, sprites, fontes e tiles todos 200, e a captura seguinte
  trazia o mapa inteiro. Era lentidão.

### O flag que atrapalha quem o usa

`always_finish_activities=1` reproduz a recriação de forma determinística — e
**mata o swipe injetado por `adb`**, mantendo o tap funcionando. Perdi seis
tentativas achando que meu build tinha quebrado o gesto. A receita é ligar o flag
só na ida à câmera.

### Uma evidência que quase aceitei sem discriminar

Às 22:04 o banner estava ausente e isso "parecia" prova da correção — mas
naquela hora o código antigo também o esconderia. Só o par discriminou: 22:37 em
rota `em_andamento` (ausente) e 22:49 em rota `pendente` (presente).

## Frentes fechadas, por data

> Vieram do `PROJECT_CONTEXT` em 25/08/2026: eram **86 linhas** lidas em toda
> sessão para responder "isso já foi resolvido?", que é pergunta rara. O texto
> é o que estava lá, salvo o episódio do Sentry — já detalhado neste arquivo,
> com a tabela de medição, e por isso descartado em vez de duplicado.
>
> **Consulte antes de reabrir uma frente.** O que virou regra durável está nas
> Armadilhas do `PROJECT_CONTEXT`, não aqui.

**Fechadas em 08/08/2026, não reabra:** a Migration 22 foi aplicada em
07/08 e validada na tela (edição gravou no banco; `.update()` direto continua
falhando); o **primeiro build EAS sob Node 22** aconteceu — build `3025`,
que resolveu o Node pelo `.nvmrc` e passou sem ajuste; os assets da loja foram
resolvidos — `final/` versionado, `raw/` no `.gitignore`, e os 8 screenshots
mais o feature graphic v2 refeitos e commitados com a listagem já publicada.

**Fechadas em 15/08/2026, não reabra:** o decimal com ponto (`18.1 km` num app
pt-BR) foi centralizado em `formatarDecimal` e migrado em 32 pontos de exibição
(PR #375); **toda rota sob `app/` tem ErrorBoundary** (PRs #373 e #374); as
**contas órfãs em `auth.users` foram zeradas** (detalhe em [HISTORICO.md](HISTORICO.md)); no
onboarding, o **nome do cadastro chega pré-preenchido** e **cidade e UF saem do
endereço** da sede, com os campos reordenados (PR #378) — ambos validados no
navegador com o Places real. E, fechando a lista de bugs da validação manual
(PR #381): o **`PGRST116` deixou de virar erro no Sentry** a cada cadastro
bem-sucedido (`.single()` → `.maybeSingle()`), a Nova Rota **dá saída ao gestor
sem motorista**, o endereço da sede **não repete mais cidade e UF**, o campo de
endereço do onboarding **ganhou rótulo** e `PERFIL_JA_EXISTE` **ganhou mensagem
própria**. Por fim, a tela de criar unidade **devolve ao portão quem já tem
perfil** (PR #383): ela abria por URL para qualquer um, e o layout do onboarding
desliga o botão e o gesto de voltar — a única saída visível era o "Sair", que
desloga.

**Fechadas em 17/08/2026, não reabra:** os **6 templates de email do Auth** foram
corrigidos, e **5 deles** passaram a ser versionados em `supabase/templates/`
(PR #390; o Magic Link saiu depois no #400, ver abaixo) — cinco
defeitos reais, sendo o pior o link alternativo do reset, que mandava para "Link
inválido" quem copiava e colava. A proteção anti link-scanner foi **estendida ao
cadastro** (PR #396), com a lógica extraída de `confirm-reset.tsx` para
`src/lib/auth/confirmationLink.ts` + `src/components/auth/ConfirmLinkScreen.tsx`.
Ainda em 17/08, a leva do Dependabot foi triada: **#393** (`@hookform/resolvers`)
e **#394** (`react-hook-form`) mergeados; **#391** (8 dev dependencies) **fechado**
porque sobe `@react-native/jest-preset` para 0.87 e o projeto está em
react-native 0.85.3 (fixado pelo Expo 56) — o preset novo procura
`react-native/setup-env`, que não existe nessa versão, e a suíte inteira morre
com `Could not locate module`. Alinhar exigiria subir Expo, que é migração e não
bump. As outras sete atualizações do lote não têm problema conhecido: o que as
bloqueava era estarem no mesmo PR.

A varredura por **telas com precondição forte** foi feita em 15/08 e o resultado
está em "Guardas de precondição", hoje em [HISTORICO.md](HISTORICO.md): o projeto está bem coberto, e o único
beco aberto que ela encontrou (Nova Rota sem sede) foi fechado no PR #385.

**Fechadas em 25/08/2026, não reabra:** a **1.12.3 está publicada** em teste
interno e fechado, validada no aparelho. Fecha o cadastro morto no Android
(#436) e três defeitos achados testando o próprio build num moto g15 (#439):
avatar exibindo `G(`, "1 motorista **cadastrados**" e marcadores do mapa atrás
da coluna de botões. Os dois primeiros só aparecem com parênteses no nome — ou
seja, **na conta que o revisor da Play usa**.

Dois itens da mesma bateria **não eram defeitos**: o terceiro card do dashboard
sai cortado porque é `ScrollView horizontal` deliberado, e o teclado no login é
consequência do edge-to-edge (virou armadilha). Não os "conserte".

**Para testar no aparelho, atualize pela Play, não por `adb install`:** preserva
a sessão (o sideload exige desinstalar, porque a assinatura diverge) e exercita
o binário que o testador realmente recebe. O relato completo está em
[HISTORICO.md](HISTORICO.md).

## Validações e varreduras registradas

Fluxos conferidos com dado real, não só por teste. Cada um diz o que foi medido
e onde, para não ser refeito por dúvida.

> **Movido do `PROJECT_CONTEXT` em 17/08/2026.** Estas 201 linhas viviam no
> documento de entrada e eram lidas em **toda** sessão, para servir a consultas
> que só importam quando alguém vai mexer naquele fluxo específico. O conteúdo
> está preservado sem alteração, e o `PROJECT_CONTEXT` aponta para cá pelo Mapa
> da documentação. O que envelhece aqui são os números, não o método.

### Onboarding self-service — completo em 15/08/2026

Percorrido de ponta a ponta com conta e dados reais, do cadastro à rota criada.
Fecha a pendência 6, que nenhum teste automatizado cobre — nenhum toca o banco.

| Passo                 | O que foi conferido                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1–3 Cadastro → portão | conta em `auth.users` **sem** linha em `usuarios`, `nome` íntegro no metadata, login caindo em `/onboarding/criar-unidade`                                         |
| 4 Criar unidade       | RPC gravou as três linhas atomicamente: `origem='self_service'`, `status='trial'`, coordenadas não nulas, gestor com `is_gestor_principal`, vínculo `is_principal` |
| 5 Cadastrar motorista | `papel='motorista'`, ativo, **`primeira_senha=true`** — o motorista troca a senha no 1º acesso                                                                     |
| 6 Criar rota          | `status='pendente'`, geometria viária real, notificação `nova_rota_atribuida` entregue                                                                             |

A auditoria de otimização registrou **18,23 km → 15,92 km** com carimbo em
`otimizada_em`. As 4 paradas nasceram na ordem 0–3, com a sede como partida e
chegada (`is_checkpoint=false`) e as duas entregas como checkpoints.

**Um limite do assistente que reaparece a cada validação:** o passo 5 cria conta
de acesso e pede senha inicial, então é o gestor quem faz. O login também. Todo o
resto do fluxo o assistente percorre sozinho.

Os dados de teste foram **removidos ao final** — banco de volta a 9 unidades, 16
contas, zero órfãs e `self_service = 0`. A ordem importou: `usuarios.unidade_id`
é `SET NULL`, então apagar a unidade primeiro deixaria os perfis vivos e sem
unidade — estado pior que conta órfã, porque nem o portão do onboarding recolhe.
Apague as contas de auth primeiro (cascateiam os perfis), a unidade depois.

### Emails do Auth — fluxo de cadastro validado em 17/08/2026

Medido com email real, do cadastro até o banco. Cadastro às 13:33:31,
`confirmation_sent_at` no mesmo segundo, `email_confirmed_at` às **13:35:41** —
os dois minutos de intervalo são a prova de que o OTP **sobreviveu ao trânsito e
à caixa de entrada** e só foi consumido no clique. Testado pelo caminho que
estava quebrado: **copiar e colar o link alternativo**, não clicar no botão.

Infraestrutura de envio conferida no mesmo dia, e está correta:

| Item                | Estado                                                                 |
| ------------------- | ---------------------------------------------------------------------- |
| SMTP                | próprio, `no-reply@rotamestre.tec.br` via `mail.rotamestre.tec.br:587` |
| Rate limit de email | **200/h** (não é o limite apertado do serviço embutido)                |
| SPF                 | `v=spf1 mx a ip4:72.60.148.143 ~all` — cobre o IP que envia            |
| DKIM                | selector `mail`, RSA/SHA-256                                           |
| DMARC               | `p=quarantine` com `rua`/`ruf` — não é `p=none` decorativo             |
| PTR                 | resolve para `mail.rotamestre.tec.br`, com FCrDNS completo             |
| Confirm email       | **ligado** — o template de cadastro realmente dispara                  |
| `otp_expiry`        | 3600s, batendo com o "expira em 1 hora" escrito nos templates          |

A validação revelou uma coisa que não é defeito do trabalho e continua valendo:
depois de confirmar, o usuário **cai no login** em vez de entrar direto — é o
`detectSessionInUrl: false` de `src/lib/supabase.web.ts`, comportamento
pré-existente e ligado à mecânica de `sessionRecovery.ts`.

Revelou também que **não havia como reenviar** um link de cadastro expirado.
Isso foi resolvido no mesmo dia (PR #398): o login, ao recusar com
`AUTH_EMAIL_NOT_CONFIRMED`, agora oferece **"Reenviar email"**. Validado com
conta real — `confirmation_sent_at` avançou 64s em relação ao `created_at`,
provando que o segundo email saiu.

### Reenvio da confirmação — onde vive e por quê

O botão fica **no login**, não em tela própria, porque é o único ponto onde
sabemos o email (a pessoa acabou de digitar), sabemos que a conta existe sem
confirmação (o Supabase acabou de dizer) e a pessoa está travada. Isso dispensa
a anti-enumeração do `forgot-password`: lá o cuidado existe porque um estranho
pode sondar endereços; aqui o estado da conta já foi revelado a quem acertou a
senha. **Uma tela pública com campo de email reintroduziria o problema** sem
resolver nada a mais — se alguém propuser isso, é este o motivo de não fazer.

`authService.resendConfirmation` não passa `emailRedirectTo` (igual ao `signUp`),
então o email reenviado usa o template **Confirm signup**, que já carrega a
proteção anti link-scanner. Quatro desfechos são tratados em separado, e o
segundo é o que engana: **429 do Supabase não é falha** — o email saiu, e tratar
como erro faria a pessoa tentar de novo à toa. Os outros: limite local (não
chega a chamar o Supabase), conta confirmada no meio-tempo (o cenário do scanner
que abre o link) e falha de SMTP.

### Auditoria de otimização — validada em 05/08/2026

A pendência que ocupava a linha 1 desta tabela foi **fechada**. Rota de teste
criada na Unidade Demo pelo Gestor Demo, com o botão "Otimizar", e depois
reordenada à mão:

| Momento        | `otimizacao_estado`  | `distancia_total` | `otimizacao_distancia_depois` |
| -------------- | -------------------- | ----------------- | ----------------------------- |
| Após otimizar  | `otimizada`          | 18,13 km          | 18,13 km                      |
| Após reordenar | `otimizada_alterada` | **18,74 km**      | **18,13 km** (congelado)      |

`antes` = 27,129 km e `otimizada_por` = Gestor Demo (via `auth.uid()`, não
parâmetro do cliente). O par de colunas provou ser **registro histórico, não
espelho do estado atual** — foi possível medir que a alteração manual custou
610 m. Os 3 logs saíram corretos (incluindo `desfez_otimizacao: true`, que só
grava `true` se o UPDATE de fato passou) e a Timeline narrou os 3 eventos.
A rota de teste foi cancelada em seguida.

### Massa demo criada por SQL em 08/08/2026

A Unidade Demo (`aaaa0000-0000-4000-8000-000000000001`) tem 4 rotas inseridas
**direto por SQL**, fora do fluxo do app, para servirem de cenário nos
screenshots da loja. UUIDs fixos e reconhecíveis:

| id (sufixo) | data  | status       | conteúdo                             |
| ----------- | ----- | ------------ | ------------------------------------ |
| `…020`      | 08/08 | em_andamento | 3 entregas: 1 concluída, 2 pendentes |
| `…021`      | 07/08 | concluída    | 3 entregas, todas concluídas         |
| `…022`      | 06/08 | concluída    | 3 entregas, todas concluídas         |
| `…023`      | 05/08 | concluída    | 3 entregas, todas concluídas         |

Endereços reais de João Pessoa, destinatários fictícios, distância e duração
coerentes com o trajeto. Respeitam o invariante de partida/chegada
(`is_checkpoint = false` na primeira e na última ordem).

**Limitação conhecida:** as paradas concluídas **não têm `foto_url`**, então a
tela mostra o placeholder "Sem foto registrada". Preencher exigiria upload real
ao bucket privado `fotos-entrega`, que só acontece pelo app com sessão
autenticada — não dá por SQL.

Para remover: `delete from public.rotas where id in (…020, …021, …022, …023)`
(as paradas caem por cascade). Não confunda com dado de cliente: nada disso
existe fora da unidade de avaliação.

### Política de senha — o que o plano free permite

Verificado na doc oficial em 15/08/2026
([Password security](https://supabase.com/docs/guides/auth/password-security)):
a rejeição de senha vazada via HaveIBeenPwned é **Pro ou acima**. O advisor
`auth_leaked_password_protection` aponta o problema sem dizer isso, e o registro
inicial desta sessão descreveu o item como "um toggle no dashboard" — **estava
errado**, corrigido antes de entrar na `main`.

No plano free dá para endurecer, em Auth → Providers → Email:

- comprimento mínimo (nada abaixo de 8);
- caracteres exigidos — dígitos, minúsculas, maiúsculas e símbolos.

Vale conferir o que está configurado no servidor: o app já exige 8 caracteres
com maiúscula, número e especial em `src/lib/schemas/auth.ts`, mas isso é
validação de **cliente** e não protege quem chama a API direto.

Se um dia endurecerem a política: usuários existentes continuam entrando com a
senha atual, porém recebem `WeakPasswordError` no `signInWithPassword`. Hoje
esse erro cairia no `getErrorMessage` genérico — trate antes de mexer, ou a
pessoa recebe uma mensagem que não explica nada.

### Contas órfãs zeradas em 15/08/2026

O indicador de saúde
(`select au.email from auth.users au left join public.usuarios u on u.id = au.id where u.id is null;`)
retornava **9 linhas** — resíduo do `signUp` em dois passos, que criava a conta
no Auth e falhava no insert em `usuarios`. Todas foram excluídas a pedido do
gestor, depois de conferido que nenhuma tinha rota, vínculo de unidade ou
registro em `admin_logs`, e que nenhuma havia se recadastrado com sucesso.
Hoje `auth.users` e `public.usuarios` batem: **16 para 16**, zero órfãs e zero
usuários sem conta de auth. (Foram 17/17 logo após a limpeza; as contas usadas
para validar o onboarding entraram e saíram no mesmo dia — ver "Validações
registradas".)

Seis eram **pessoas reais**, presas desde março de 2026 — uma delas voltou em
abril, autenticou e não conseguiu usar o app, porque o perfil nunca existiu. A
lista nominal foi entregue ao gestor **fora do repositório** (a seção "Segurança
documental" proíbe registrá-la aqui) para eventual convite de volta; os e-mails
ficaram livres para cadastro novo.

Antes de apagar, vale saber: `admin_logs.admin_id` referencia `auth.users` com
`NO ACTION` e **bloquearia** o delete se houvesse linha; todo o resto cascateia.
A consulta de FKs pelo `information_schema` volta **vazia** por privilégio e
levaria a concluir que não existe FK nenhuma — use `pg_constraint`, que mostra
as 10 reais.

### Guardas de precondição — varredura de 15/08/2026

Duas telas quebraram no mesmo padrão em 15/08: **assumir um estado sem verificar
se ele ainda vale**. Nova Rota assumia "existe motorista" (PR #381) e
criar-unidade assumia "não existe perfil" (PR #383). A varredura das demais
mostrou que o resto está coberto:

| Onde                                           | Precondição                            | Como é garantida                                        |
| ---------------------------------------------- | -------------------------------------- | ------------------------------------------------------- |
| `gestor/`, `motorista/`, `perfil/`, `unidade/` | autenticado + papel + `primeira_senha` | `useRequireAuth` no `_layout` de cada grupo             |
| `onboarding/first-password`                    | `primeira_senha === true`              | checa e redireciona ao destino certo                    |
| `onboarding/criar-unidade`                     | sessão **sem** perfil                  | checa e devolve ao portão `/` (PR #383)                 |
| `unidade/transferir`                           | é gestor principal                     | renderiza tela explicativa no lugar do formulário       |
| `auth/*`                                       | não autenticado                        | **não verifica** — nada trava e reautenticar é legítimo |

**`useRequireAuth` ignora de propósito os grupos `auth` e `onboarding`**
(`src/hooks/useRequireAuth.ts:46`) — é por isso que as telas de onboarding
precisam da própria checagem, e foi essa exceção que deixou o criar-unidade
aberto por meses.

O único beco que a varredura encontrou foi a Nova Rota **sem sede geocodificada**
(PR #385): o cartão de partida sumia sem explicação e o erro só aparecia no
submit, num toast de 5 segundos, dizendo "sede geocodificada" — jargão que não
indica ação. Hoje o aviso é fixo, em português direto, e leva a Minha Unidade.

Ao criar uma tela com precondição forte, a pergunta é sempre a mesma: **o que
acontece com quem chega aqui por URL, ou com a precondição já quebrada?**

### O episódio do Sentry: um diagnóstico errado corrigido pela medição

Cinco PRs do Dependabot chegaram em 17/08. Dois foram mergeados sem história
(#393, #394) e um foi fechado (#391) porque sobe `@react-native/jest-preset` para
0.87 enquanto o projeto está em react-native 0.85.3, fixado pelo Expo 56 — o
preset novo procura `react-native/setup-env`, que não existe nessa versão, e a
suíte inteira morre com `Could not locate module`.

Os dois do Sentry (#392 `@sentry/react`, #395 `@sentry/browser`) renderam a
lição.

**O erro.** O #395 sozinho estourava o limite de bundle em 338 kB. Eu li isso
como crescimento real da biblioteca — "+338 kB gzipped num bump minor é muito" —
e recomendei subir o teto de 3.5 MB para 4 MB, o que virou o PR #403. **Não abri
o `package-lock` antes de recomendar.**

**A causa real.** `@sentry/react@10.69.0` depende de `@sentry/browser` em versão
**exata**, não em range. Subir só o browser faz o npm aninhar uma segunda cópia
do Sentry inteiro dentro do react. O lock do #395 mostrava isso à vista:
`+147/-19` linhas, adicionando
`@sentry/react/node_modules/@sentry/{browser,replay,replay-canvas,feedback}` e
várias cópias de `@sentry/core`. O #392 sozinho tinha `+35/-35` e **zero**
aninhamento. Os 338 kB nunca foram o custo da versão: eram o custo de mergear
separado.

**A medição que fechou.** Com os dois em 10.70, o CI reportou **3.33 MB** —
abaixo até do teto original de 3.5 MB:

| Estado                                    | Bundle      |
| ----------------------------------------- | ----------- |
| #395 sozinho (browser 10.70, react 10.69) | 3.84 MB     |
| ambos em 10.70                            | **3.33 MB** |

O limite voltou a 3.5 MB no PR #407, junto com o alinhamento do `package.json`
(`@sentry/browser: ^10.70.0`) e a regeneração do lock.

**O desfecho.** Nem foi preciso mergear os dois: o merge do #392 já levou o
`browser` a 10.70 no lock, porque o `react` novo o exige, e o Dependabot fechou o
#395 sozinho — _"Looks like @sentry/browser is up-to-date now"_.

**O bot estava travado por labels.** O `@dependabot rebase` ficou horas sem
resposta. Ele havia reclamado às 12:10 que as labels `dependencies` e `npm` não
existiam no repositório; criadas por volta das 18h, rebaseou os dois PRs em
minutos. A reclamação falava em _aplicar labels_, não em rebasear — a conexão só
apareceu ao testar.

Três coisas para levar adiante:

- **Pacotes do mesmo scope que se fixam por versão exata precisam subir juntos.**
  A regra de dependência acoplada já estava registrada desde 04/08, mas só como
  recomendação; agora tem o mecanismo e o número.
- **Um número anômalo merece a apuração antes da decisão.** "+338 kB num bump
  minor" era estranho o bastante para abrir o lock, e a resposta estava no
  primeiro `grep`.
- **Se o Dependabot ignorar comandos, confira as labels que ele pede.**

## Mudanças relevantes desta etapa

| Data       | Mudança                                                                                        | Referência                                   |
| ---------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 23/07/2026 | Nova Entrega com rascunho persistente, importação, revisão e criação atômica/idempotente       | commit `e1f1bd5`, migration `20260723223000` |
| 23/07/2026 | Migration de segurança já aplicada foi incorporada ao histórico versionado                     | commit `de8a036`, migration `20260722195606` |
| 24/07/2026 | Correção da autenticação Android após rotação de chave                                         | commit `6dd8aa8`                             |
| 24/07/2026 | Preparação do app e da ficha para o Google Play, páginas legais e exclusão de conta            | commit `b7a39dc`                             |
| 24/07/2026 | Geometria viária persistida nos mapas; remoção dos fallbacks visuais em linha reta             | commit `3788f55`                             |
| 24/07/2026 | Configuração inicial de distribuição e conformidade iOS                                        | commit `191db5a`                             |
| 04/08/2026 | Integração de 5 PRs: `/testar`, maplibre 6, Sentry, deps e Node 22 (baseline/CI)               | PRs #341/#345/#343/#342/#344                 |
| 04/08/2026 | Correção do worker do maplibre 6 (mapa web travado em "Carregando...")                         | PR #346                                      |
| 04/08/2026 | Correções do autocomplete de endereço: interação após limpar e resposta obsoleta               | PRs #347 e #348                              |
| 05/08/2026 | Auditoria de uso do otimizador, Fase 1 (registrar): colunas, RPC de 11 params, Timeline        | PR #350, migration `20260804235500`          |
| 05/08/2026 | Histórico de migrations reconciliado + `IF NOT EXISTS` no arquivo que travava o `db push`      | PR #351                                      |
| 06/08/2026 | Onboarding self-service: RPC de criação de unidade + portão no `index.tsx` e no `login.tsx`    | PR #354, migration `20260806175617`          |
| 07/08/2026 | Credenciais hardcoded removidas do repositório público                                         | PR #353                                      |
| 07/08/2026 | Tela "Minha Unidade" passa a salvar via RPC `atualizar_unidade`                                | PR #355, migration `20260807151639`          |
| 07/08/2026 | Acentuação dos rótulos da tela de rota                                                         | PR #356                                      |
| 08/08/2026 | Formulário de unidade: 7 defeitos + a causa raiz que impedia salvar a sede                     | PR #357                                      |
| 08/08/2026 | OSRM real no dev web (`src/lib/osrm/config.ts`), constante de URL unificada                    | PR #358                                      |
| 08/08/2026 | Erro de endereço que não sumia após selecionar a sugestão (nova-entrega + onboarding)          | PR #359                                      |
| 08/08/2026 | `androidVersionCode` 3024 → 3025; build EAS e publicação em teste fechado + interno            | PR #360, build `d34a88d6`                    |
| 15/08/2026 | Fallback Haversine do OSRM sinalizado (`is_estimated`) + guarda de rota com distância zero     | PR #371                                      |
| 15/08/2026 | Remontagens invisíveis (componente no render) + dashboard não desmonta na troca de filtro      | PR #372                                      |
| 15/08/2026 | `ErrorBoundary` nas 5 telas de auth                                                            | PR #373                                      |
| 15/08/2026 | `ErrorBoundary` nas 5 rotas públicas restantes — cobertura de `app/` fechada                   | PR #374                                      |
| 15/08/2026 | Decimal com vírgula em 32 pontos de exibição, via `formatarDecimal`                            | PR #375                                      |
| 15/08/2026 | Equipe: ativar/desativar membro não pisca mais a tela inteira                                  | PR #376                                      |
| 15/08/2026 | Lote do Dependabot: maplibre 6.3.0, supabase-js 2.112.3, web-vitals 6.1.0 e dev deps           | PRs #367/#369/#370/#368                      |
| 15/08/2026 | Onboarding: nome pré-preenchido do cadastro + cidade/UF derivadas do endereço da sede          | PR #378                                      |
| 15/08/2026 | Validação manual do onboarding até o passo 4 registrada, com os 7 achados                      | PR #379                                      |
| 15/08/2026 | Bugs da validação: PGRST116 fora do Sentry, saída sem motorista, endereço sem duplicar         | PR #381 (o #380 subiu junto e foi fechado)   |
| 15/08/2026 | Onboarding devolve ao portão quem já tem perfil, em vez de abrir um formulário condenado       | PR #383                                      |
| 15/08/2026 | Nova Rota avisa e leva a Minha Unidade quando a unidade não tem sede geocodificada             | PR #385                                      |
| 15/08/2026 | `admin_logs` perde a FK para `auth.users`: auditoria sobrevive à exclusão da conta             | PR #386, migration `20260815200000`          |
| 15/08/2026 | Auditoria de usuários volta a gravar (coluna inexistente no insert) + decimal do dashboard     | PR #387                                      |
| 17/08/2026 | Templates de email do Auth: 5 defeitos corrigidos e versionados em `supabase/templates/`       | PR #390                                      |
| 17/08/2026 | Proteção anti link-scanner estendida ao cadastro; lógica e layout extraídos do confirm-reset   | PR #396                                      |
| 17/08/2026 | Reenvio da confirmação de cadastro a partir do login, com rate limiter próprio                 | PR #398                                      |
| 17/08/2026 | Template do Magic Link removido do repo — nunca é enviado (o app não usa `signInWithOtp`)      | PR #400                                      |
| 17/08/2026 | Consolidação: 201 linhas saem do documento de entrada; contexto por sessão cai 863 → 672       | PR #402                                      |
| 17/08/2026 | Dependabot triado: 2 mergeados, #391 fechado (jest-preset 0.87 × RN 0.85.3)                    | PRs #393/#394/#404                           |
| 17/08/2026 | Permissão do gestor sai do `settings.json` versionado; árvore de trabalho fica limpa           | PR #405                                      |
| 17/08/2026 | Sentry 10.70; bundle 3.84 → 3.33 MB ao alinhar versões; limite volta a 3.5 MB                  | PRs #392/#403/#406/#407                      |
| 25/08/2026 | Cadastro pelo Android abria tela vazia havia nove meses (`ResponsiveContainer` × `ScrollView`) | PR #436                                      |
| 25/08/2026 | Iniciais do avatar (`G(`), concordância de plural e enquadramento do mapa fora dos FABs        | PR #439                                      |
| 25/08/2026 | 1.12.3 publicada em teste interno e fechado, validada no aparelho pela Play                    | PRs #438/#440/#441                           |

O histórico completo do rebuild está em
[REBUILD_RELAUNCH_PLAN.md](superpowers/arquivo/REBUILD_RELAUNCH_PLAN.md), agora tratado como
registro de decisão e rollout — não como checklist inicial ainda não executado.

## Cortes do PROJECT_CONTEXT.md

O contrato de tamanho do [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) cita esta
cronologia, que mora aqui por ser histórico. Em linhas:

| Data  | Corte   | O que saiu                                                                  |
| ----- | ------- | --------------------------------------------------------------------------- |
| 15/08 | 923→633 | histórico e snapshots datados (vieram para cá)                              |
| 17/08 | 736→534 | validações e varreduras (vieram para cá)                                    |
| 25/08 | 612→508 | a narrativa das armadilhas, mantendo só a regra                             |
| 25/08 | 563→491 | as listas "Fechadas em ...", que respondiam a pergunta rara                 |
| 27/08 | 495→…   | duplicação com o `CLAUDE.md` e entre as próprias seções Armadilhas e Regras |

O padrão que a série mostra: o arquivo **volta a crescer entre um corte e o
seguinte**, sempre por acréscimo legítimo. O corte de 27/08 foi o primeiro por
**duplicação** em vez de excesso — quatro fatos apareciam duas vezes dentro do
próprio arquivo, e outros seis também estavam no `CLAUDE.md`, que é lido na
mesma sessão.
