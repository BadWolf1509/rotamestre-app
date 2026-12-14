# Fila de rotas do motorista e aviso de rota em outra loja — 14/12/2026

## Intenção

Em 14/12/2026 o motorista Eduardo (atende as lojas WJX LOCACOES LTDA e WJX LOCACOES DE
EQUIPAMENTOS LTDA) viu só 1 parada no app, embora a gestora da outra loja tivesse lançado 3. As duas
lojas criaram rota para ele no mesmo dia; a Início mostra uma rota só (a pendente mais antiga, em
`src/hooks/route-status/useLoadActiveRoute.ts:159-186`) e a outra virou um selo "+1" sem toque. A
rota de 3 paradas ficou 4 h atrás de uma rota de 1 parada que acabou cancelada. A gestora que lançou
a rota nova não tinha como saber da rota da outra loja: o seletor de motorista só olha a loja aberta
(`src/hooks/nova-entrega/useMotoristaSelection.ts:67-70`), e só o gestor da loja da rota pode
cancelá-la.

O porquê, nas palavras do usuário: a gestora deveria ter tratado a rota anterior antes de lançar a
nova. Para isso ela precisa **saber** que ela existe; e o motorista precisa **ver** a rota que está
esperando, para não ficar preso atrás de outra.

### O que os dados mostram (60 dias até 14/12/2026, 271 rotas)

- 14 vezes um motorista teve duas rotas do mesmo dia abertas juntas. Na maioria, é fila normal: a
  rota da tarde é criada quando a da manhã está acabando, e começa logo depois. A regra "a mais
  antiga primeiro" acerta nesses casos.
- **Mesmo serviço lançado pelas duas lojas:** 07/12 e 14/12 (Eduardo), uma retirada no mesmo
  endereço nas duas rotas. Só 3 motoristas atendem mais de uma loja, todos entre as duas WJX; cada
  loja tem uma gestora.
- **Rota de trás invisível:** 14/12, 4 h parada atrás de uma rota que ninguém ia fazer.
- **Rota esquecida em andamento:** 06/11, uma rota ficou `em_andamento` até 09/11; a rota que a loja
  mandou à tarde nunca apareceu e expirou sem ser feita.

## Metas

1. O motorista vê, na Início, as outras rotas abertas dele (loja, paradas, 1ª parada) e pode trazer
   qualquer pendente para cima antes de iniciar.
2. Ao lançar ou trocar o motorista de uma rota, a gestora é avisada quando ele tem rota aberta em
   **outra** loja, e confirma antes de seguir.

**Não-metas:** fazer duas rotas ao mesmo tempo; mudar a regra padrão de qual rota aparece primeiro;
corrigir a expiração atrasada de rota esquecida em andamento (é da sessão "Varredura de manutenção
periódica": o cron do GitHub chega com 14–15 h de atraso); agrupar lojas por empresa.

**Anti-metas** (falharia mesmo funcionando):

- uma loja ver nome, endereço, parada ou cliente de outra loja;
- o motorista conseguir ter duas rotas em andamento;
- um segundo caminho para iniciar rota, que pule o checklist pré-rota ou o rastreamento
  (`startRoute` em `src/hooks/route-status/useRouteActions.ts` é o único);
- o aviso à gestora travar o lançamento (é aviso com confirmação, não bloqueio).

## Abordagens consideradas

**O que a gestora vê da outra loja**

| opção                                                    | troca                                                                                | escolha       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------- |
| Só a contagem ("1 rota em aberto em outra loja hoje")    | resolve o essencial (as gestoras conversarem); nada de cliente atravessa de loja     | **escolhida** |
| Nome da outra loja e paradas                             | evita repetição na hora; expõe endereços de clientes entre empresas                  | descartada    |
| Agrupar lojas por empresa e mostrar tudo dentro do grupo | o mais útil para as WJX; schema novo, cadastro e regra de RLS nova — projeto próprio | descartada    |

O sistema trata as 7 lojas como empresas separadas; não há como saber que as duas WJX são a mesma.

**Como o motorista escolhe a rota**

| opção                                                                                     | troca                                                                                    | escolha       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| "Fazer esta primeiro": troca qual pendente aparece no cartão; inicia pelo botão de sempre | um caminho só para iniciar (checklist, permissão, rastreamento); exige guardar a escolha | **escolhida** |
| "Começar esta" na lista, chamando `iniciar_rota` direto                                   | um toque a menos; cria segundo caminho de início, sem checklist                          | descartada    |
| Só listar, sem escolha                                                                    | trivial; não resolve 14/12 (ele seguiria preso)                                          | descartada    |

**Ordem de entrega:** Parte A (gestora) primeiro, porque vai ao ar no mesmo dia (migration + web na
Vercel); Parte B (motorista) depende de build Android e da Play Store.

## Parte A — aviso à gestora (migration + web/app do gestor)

### Banco: RPC `motoristas_com_rota_em_outra_loja`

Migration nova (`/new-migration`, número da vez), nas duas pastas, com sonda transacional e guarda
estática, como a Migration 93.

```
public.motoristas_com_rota_em_outra_loja(p_unidade_id uuid, p_motoristas uuid[], p_data date)
RETURNS TABLE (motorista_id uuid, rotas_abertas int)
```

- `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`, dona `postgres`; `REVOKE ... FROM PUBLIC,
anon`; `GRANT EXECUTE ... TO authenticated, service_role`.
- Só responde se `auth.uid()` é **gestor ativo** de `p_unidade_id` (`usuario_unidades.papel::text =
'gestor' AND ativo`); senão, devolve vazio (nunca erro que revele algo).
- Só conta motoristas de `p_motoristas` com **vínculo ativo** de motorista em `p_unidade_id` —
  a gestora já os vê na lista dela; um id de fora não devolve nada.
- Teto de 200 ids em `p_motoristas` (a lista de uma loja; acima disso, vazio).
- `p_data` é a data da rota que a gestora está lançando (`dataRota` em
  `app/gestor/nova-entrega.tsx`) ou trocando de motorista (`rotas.data`, no `ChangeDriverModal`).
- Conta rotas desse motorista com `unidade_id <> p_unidade_id` e: `status IN ('pendente',
'em_andamento') AND data = p_data` **ou** `status = 'em_andamento'` (qualquer data — ele está
  ocupado agora). _Decisão de desenho:_ o serviço repetido acontece no mesmo dia; uma rota de
  amanhã na outra loja deve avisar quem lança para amanhã, e uma rota de hoje não deve avisar quem
  lança para a semana que vem.
- Devolve só `motorista_id` e a contagem; motorista com 0 não aparece. Nada de loja, data, parada.
- O que vaza é só "este motorista está ocupado em outra loja" — a gestora já sabe que ele atende
  outra loja (o vínculo só nasce pelo suporte).

### Banco: `iniciar_rota` recusa a segunda rota em andamento

Na mesma migration. Hoje `iniciar_rota` (Migration 88) inicia uma pendente mesmo com outra rota do
mesmo motorista em andamento; só a seleção do cliente impede. Com "Fazer esta primeiro" e o retrato
guardado, outro aparelho ou a web podem divergir. _Decisão de desenho:_ a trava vai ao banco.

- Depois de travar a rota e antes de mudar o status: se `v_status = 'pendente'` e existe outra
  rota do mesmo motorista com `status = 'em_andamento'`, devolve **`'situacao_mudou'`** sem mexer
  em nada.
- `situacao_mudou`, e não um retorno novo, porque o app publicado só trata `situacao_mudou` e
  `sem_permissao` como recusa (`useRouteActions.ts`, `startRoute`); qualquer outro texto ele leria
  como "iniciada". Com `situacao_mudou` ele recarrega e mostra a rota em andamento.
- Medido em 14/12/2026: 0 sobreposições de rotas em andamento do mesmo motorista em 90 dias. A
  trava não muda nada para quem trabalha normalmente; uma rota esquecida em andamento já ocupa o
  cartão hoje.
- A sonda cobre: inicia com nenhuma em andamento (`iniciada`); recusa com outra em andamento
  (`situacao_mudou`, nada mudou); `ja_iniciada` da própria rota continua igual.

### App do gestor

- `useMotoristaSelection` chama a RPC junto da busca de rotas da loja (mesma `vigente()` / contador
  de requisição) e acrescenta `rotasEmOutraLoja: number` a cada motorista. Recebe a data da rota e
  refaz só essa consulta quando ela muda (a da loja continua dependendo só da loja). Falha da RPC:
  `logger.warn` e segue com 0 (o aviso é ajuda, não trava).
- `MotoristaSeletor` mostra o rótulo **"Rota em aberto em outra loja"** (com a contagem se > 1) ao
  lado dos que já existem ("em rota", paradas pendentes, `ROTULO_NUNCA_ENTROU`).
- Confirmação no modelo de `src/lib/motorista/confirmarMotoristaNuncaEntrou.ts`: função nova
  `confirmarMotoristaComRotaEmOutraLoja(showConfirm, motorista, acao)`, título "Motorista com rota em
  outra loja", texto "{nome} tem {n} rota(s) em aberto em outra loja neste dia. Combine com a outra
  loja antes de lançar, para não repetir serviço.", botão "Lançar mesmo assim" / "Trocar mesmo
  assim".
  Chamada nos dois lugares onde a do "nunca entrou" já é chamada: `openReview` em
  `app/gestor/nova-entrega.tsx` e `ChangeDriverModal.tsx`, depois dela. Cancelar volta para a escolha.
- `ChangeDriverModal` precisa do mesmo dado: se não usa `useMotoristaSelection`, chama a RPC para o
  motorista escolhido antes de confirmar.

## Parte B — fila de rotas no app do motorista (build nativo)

### Dados

`buscarSnapshot` em `useLoadActiveRoute.ts` já busca até 10 rotas `pendente`/`em_andamento` do
motorista (as duas lojas, pela RLS dele). Passa a devolver também a lista resumida das **outras**:
`outrasRotas: { id, unidade_nome, data, status, created_at, totalParadas, primeiraParada }[]`. As
contagens e a 1ª parada vêm de **uma** consulta a `paradas` com `rota_id in (...)` (só reais:
`is_checkpoint` verdadeiro ou nulo, pendentes), não uma por rota. `pendingRoutesCount` continua
com o significado de hoje — quantas **outras** pendentes existem além da selecionada
(`useLoadActiveRoute.ts:176-178`) — para não mexer em quem o lê. O retrato guardado
(`src/lib/motorista/rotaGuardada.ts`) não tem versão de formato: grava a lista junto, e a leitura
trata retrato antigo sem `outrasRotas` como `[]`.

### Escolha da rota

- Estado novo no `useLoadActiveRoute`: `rotaPreferidaId`, gravado em AsyncStorage por motorista
  (sobrevive ao Android recriar a Activity).
- Seleção: `em_andamento` continua vencendo sempre. Sem rota em andamento, se `rotaPreferidaId` é
  uma das pendentes **com `data <= hoje`** (São Paulo, por `getTodayISO`), ela é a selecionada;
  senão, a regra de hoje (data, depois `created_at`).
- A preferência é limpa quando a rota sai das abertas (iniciada, concluída, cancelada, expirada) —
  ela só serve para escolher a próxima a iniciar. Preferência de rota que virou dia futuro não
  acontece (a data não muda); a guarda `data <= hoje` cobre só dado antigo.
- _Decisão de desenho:_ só rota de hoje (ou atrasada que ainda não expirou) pode ser preferida.
  Preferir a de amanhã deixaria a de hoje para trás até expirar — o efeito do caso de 06/11,
  causado pela escolha dele.
- Ação exposta pelo contexto: `preferirRota(id)`, que grava e recarrega. Iniciar continua pelo
  `startRoute` de sempre, sobre a rota do cartão.

### Tela

- No cartão pendente (`MainCardPending.tsx`), o selo "+N" vira uma seção **"Outras rotas"** abaixo
  da 1ª parada: uma linha por rota, com nome da loja, data (só quando não é hoje, por
  `formatDateBR`), "N paradas" e o endereço da 1ª parada em uma linha. Cada pendente com `data <=
hoje` tem o botão **"Fazer esta primeiro"**; as de dia futuro aparecem sem botão.
- Com rota em andamento (`MainCard` ativo), a mesma seção aparece **sem** botão, só para ele saber
  que há rota esperando.
- Estado vazio: a seção não aparece. Texto no singular/plural pelo padrão do projeto.

### Gestor

Não muda. A rota que o motorista deixa para depois continua com a gestora dela e expira como hoje.

## Restrições

- Toda leitura nova do motorista passa pela RLS que ele já tem (`rotas`/`paradas` dele); nada novo
  no banco para a Parte B. A trava de `iniciar_rota` vai na migration da Parte A, que vai ao ar
  antes do build da Parte B.
- `useResponsive`, design system, `formatarDecimal` / `formatDateBR` (nunca `new Date` em `data`),
  ErrorBoundary nas telas tocadas, `logger.warn` com no máximo 2 argumentos, `void` em função com
  variante `.web`.
- Testes: guarda estática + sonda para a RPC e a trava; Jest para a seleção (`useLoadActiveRoute`:
  preferida vence a mais antiga, em andamento vence a preferida, preferida que sumiu volta à regra,
  preferida de dia futuro é ignorada, retrato antigo sem `outrasRotas`), para a confirmação, para a
  nova consulta quando a data da Nova Entrega muda e para os dois componentes.
- Texto neutro no `MIGRATIONS.md` (as guardas das Migrations 70–74 e 92 leem o arquivo até o fim e
  recusam termos como "falha", "vaza", "brecha").

## Fica para quem constrói

- Nomes de arquivos e componentes novos, e o layout exato da seção "Outras rotas" (seguindo o
  `MainCard.styles` existente).
- Se o rótulo no `MotoristaSeletor` vem com ícone.
- Validação no aparelho Android da Parte B antes do build de loja (protocolo das memórias do projeto).
