# Confirmar o local da parada (pino de porta, lembrado pela loja)

Data: 15/12/2026 · Branch: `feat/confirmar-local-da-parada`

## Por quê

Motoristas reclamam que o local indicado não bate com o da entrega/retirada.
Waze e Google Maps recebem **só a coordenada** da parada
(`src/lib/navigation.ts`), nunca o texto. A investigação de 15/12 (dados de
produção, 60 dias, paradas concluídas com rastreamento bom, partida e chegada
excluídas) mediu a menor distância entre o trajeto GPS do motorista e o pino:

| Endereço cadastrado                                              | Paradas | Pino a >150 m do trajeto |
| ---------------------------------------------------------------- | ------- | ------------------------ |
| Com número vindo do Google                                       | 365     | 3,8%                     |
| Sem número ("Rua X – Bairro", "Aeroporto, Bayeux", "Lucena, PB") | 178     | 11,8%                    |
| Número enxertado pelo app no texto                               | 14      | 14,3%                    |

Causas:

1. Sugestão do Google sem número → o detalhe devolve o **centro da rua/área**.
   33% das paradas são cadastradas assim.
2. `AddressAutocomplete` (`handleSelectSuggestion`) **enxerta no texto** o
   número digitado quando a sugestão não tem, mas a coordenada continua a da
   rua — o endereço parece exato e não é.
3. Ninguém vê o pino no cadastro, e não há como ajustá-lo.
4. O erro se repete: o mesmo endereço volta ao mesmo centro de rua (23 pinos
   sem número reusados em ≥5 rotas = 327 paradas em 120 dias).

## Objetivo

Toda parada salva tem pino **de porta**: ou o Google devolveu o número da casa,
ou um gestor confirmou o ponto no mapa. O ponto confirmado é **lembrado pela
loja** e reaproveitado na próxima vez que o mesmo endereço for escolhido.

### Metas

- Detectar, na escolha do endereço, se o pino é exato ou aproximado.
- Pino aproximado **impede salvar** até o gestor confirmar no mapa (um toque se
  o ponto já estiver certo).
- Confirmar = mapa com **pino fixo no centro**; o gestor arrasta o mapa.
- O ponto confirmado vai para `locais_confirmados` (por loja) e vale nas
  próximas escolhas do mesmo endereço, que já chegam confirmadas.
- Número digitado e sugestão sem número: buscar de novo **com o número** antes
  de cair no aproximado.
- "Ajustar no mapa" disponível também para pino exato e na edição de parada
  existente (é como se corrigem os pinos ruins já reaproveitados).

### Não-metas

- Sede da loja (`app/unidade`, onboarding) e importação em lote
  (`localizarEnderecoLote`, que já tem tela de conferência).
- Mostrar "local aproximado" ao motorista.
- Corrigir retroativamente paradas já salvas.
- Aprender o ponto pelo GPS do motorista (opção C da investigação).

### Anti-metas (falharia mesmo funcionando)

- Pedir confirmação para endereço que o Google já devolveu com número ou que a
  loja já confirmou — vira ruído e o gestor passa a clicar sem olhar.
- Um gestor de uma loja ler ou mudar os locais de outra.
- Quebrar o fluxo quando o Google está esgotado (429): o Photon continua
  servindo, só que o resultado é sempre aproximado e pede confirmação.

## Abordagens consideradas

1. **Janela "Confirmar local" com pino fixo no centro + tabela
   `locais_confirmados`** — escolhida. Igual na web e no nativo; não usa
   marcador arrastável; a memória da loja independe das rotas.
2. Mini-mapa fixo no formulário com marcador arrastável — formulário pesado no
   celular e marcador tocável no Android esbarra no Fabric (ver CLAUDE.md,
   "Toque em marcador nativo").
3. Lembrar pelo histórico de `paradas` (marca "confirmada" por parada, busca
   pelo texto) — sem tabela nova, mas a memória some com a rota apagada e a
   busca cresce com o tempo.

## Desenho

### Precisão do resultado

O detalhe do Google já traz `numero` (`street_number`;
`supabase/functions/google-place-details`), hoje descartado por
`geocodingService.getCoordinates`. Regra:

| Origem                           | Precisão     |
| -------------------------------- | ------------ |
| Local confirmado da loja         | `confirmada` |
| Google com `numero` no detalhe   | `exata`      |
| Google sem `numero`              | `aproximada` |
| ViaCEP (+ Photon pelo texto)     | `aproximada` |
| Photon (fallback ou texto livre) | `aproximada` |

`geocodingService` passa a devolver `{ coordenadas, precisao }` para a sugestão
escolhida. Nenhuma chamada nova ao Google para saber a precisão.

**Estabelecimento sem número (aeroporto, shopping, condomínio, empresa) conta
como `aproximada`** — decisão de quem desenhou. O ponto do Google para um lugar
costuma ser o centro do terreno, não o portão: "Aeroporto, Bayeux" errou ~700 m
nas 12 vezes medidas. O ruído fica limitado porque a confirmação acontece uma
vez por endereço por loja; depois a memória responde. Isso dispensa mexer no
field mask da Edge Function `google-place-details`.

### Número enxertado

Quando o gestor digitou um número e a sugestão escolhida não tem: antes de
aceitar o centro da rua, uma nova consulta de autocomplete com o texto já com o
número (mesma sessão do Places). A decisão é pela **descrição** da nova
sugestão, sem pedir detalhe: se a 1ª sugestão contém o número digitado, pede-se
o detalhe **só dela** e, com `numero` no detalhe, ela vale (`exata`). Senão,
pede-se o detalhe da sugestão original, como hoje, e a precisão é `aproximada`.
Assim cada escolha continua com um único detalhe por sessão (decisão de quem
desenhou, para não pagar dois detalhes).

### Memória da loja: `locais_confirmados`

Migration nova (`database/migrations` + `supabase/migrations`, via
`/new-migration`):

```
locais_confirmados
  id            uuid pk default gen_random_uuid()
  unidade_id    uuid not null references unidades on delete cascade
  chave         text not null      -- endereço normalizado
  endereco      text not null      -- texto como o gestor o viu
  latitude      numeric not null   -- faixa válida por CHECK
  longitude     numeric not null
  confirmado_por uuid references usuarios on delete set null
  created_at, updated_at timestamptz
  unique (unidade_id, chave)
```

- **Chave:** o texto final do endereço (depois do número enxertado),
  minúsculo, sem acento, espaços colapsados, sem ", Brasil"/", Brazil" no fim.
  Não se usa o place_id: a sugestão de rua tem o mesmo place_id para casas
  diferentes. Função pura em `src/lib/`, com testes.
- **RLS:** SELECT, INSERT e UPDATE só para quem tem vínculo **ativo de gestor**
  na loja da linha; DELETE para ninguém; motorista não lê. Índice da FK
  `confirmado_por`. Revisão pelo agente `rls-policy-reviewer` antes do merge.
- **Gravação:** upsert por `(unidade_id, chave)` no momento em que o gestor
  confirma no mapa (mesmo que depois desista da parada — o ponto continua
  certo).
- **Leitura:** ao escolher uma sugestão, consulta a memória da loja ativa pela
  chave; achou → usa o ponto guardado com precisão `confirmada`.
- **Só com número da porta (decidido em 17/12/2026, depois do teste no
  navegador):** endereço sem número não é gravado nem consultado
  (`temNumeroDaPorta`). Sem número, a chave é a rua inteira: duas entregas
  na mesma rua sem número herdariam o ponto uma da outra, e a segunda ainda
  chegaria como "Local confirmado". Custo aceito: estabelecimento sem número
  ("Aeroporto, Bayeux") pede a confirmação no mapa a cada cadastro — o
  parágrafo acima, de "uma vez por endereço por loja", vale só com número.

### Janela "Confirmar local"

Componente novo com variante web (`maplibre-gl`, worker por
`configureMaplibreWorker()`) e nativa (`@maplibre/maplibre-react-native`),
estilo de `src/lib/maplibre.ts`. Mostra o endereço, o mapa em zoom de rua
centrado no ponto atual, um pino fixo desenhado **por cima** do mapa (não um
`Marker`), a instrução "Arraste o mapa até a porta" e os botões Cancelar /
Confirmar local. Confirmar devolve o centro do mapa. Cores do pino de
`CORES_SOBRE_O_MAPA`. ErrorBoundary não se aplica (não é rota).

### Formulários

Os três caminhos de seleção — `FormularioParada` (Nova Rota) e
`useCamposEnderecoParada` (adicionar/editar parada numa rota) — recebem a
precisão junto com a coordenada. Sob o campo de endereço:

- `exata` → selo "Validado" atual + link "Ajustar no mapa".
- `confirmada` → selo "Local confirmado" + link "Ajustar no mapa".
- `aproximada` → aviso âmbar "Localização aproximada" + botão
  "Confirmar no mapa". Salvar falha com erro no campo endereço:
  "Confirme o local no mapa". Confirmar limpa o erro com `clearErrors`
  (padrão de erro cruzado do CLAUDE.md).

Editar o texto do endereço zera a precisão junto com lat/lng (como hoje).
Na edição de parada existente com endereço inalterado não há exigência, mas
"Ajustar no mapa" fica disponível. Os caminhos que hoje geocodificam pelo
Photon **no salvar** (texto digitado sem escolher sugestão) passam a tratar o
resultado como `aproximada`, abrindo a confirmação em vez de salvar direto.

## O que fica com quem implementa

- Onde exatamente a consulta à memória acontece (antes do detalhe do Google,
  para poupar cota, ou depois, por simplicidade).
- Forma do estado de precisão no formulário (campo do `useForm` ou estado ao
  lado) e como o schema Zod o exige.
- Textos finais e layout da janela, dentro do design system.

## Verificação

- Testes unitários: normalização da chave; regra de precisão por origem;
  número enxertado; bloqueio do salvar; uso da memória.
- Sonda transacional da migration em produção (RLS: gestor da loja lê/grava,
  gestor de outra loja e motorista não).
- Navegador (web): escolher endereço sem número → confirmar → salvar; escolher
  de novo o mesmo endereço → chega confirmado; mapa sai de "Carregando...".
- Aparelho Android: arrastar o mapa da janela e confirmar.
