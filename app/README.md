# NF Camera: notas fiscais escaneadas → compras classificadas

Este README é o ponto de entrada do projeto, para o Arthur e para qualquer agente que pegue o trabalho.
Leia inteiro antes de mexer em qualquer coisa.

- O histórico detalhado da fila e da câmera (27/11) está em [`HANDOFF.md`](HANDOFF.md).
- O estudo de viabilidade que deu origem a tudo está em `~/offer/nf/exploratorio/pipeline-ts/docs/HANDOFF.md`.
- As regras do time (code review, nomes, arquitetura) estão em `~/offer/CLAUDE.md`. Elas valem aqui.

Última atualização: 2026-12-02.

---

## 1. A feature em uma frase

O painelista aponta a câmera para o QR da nota fiscal (NFC-e). O app manda o texto do QR para a API. A API valida a chave, busca os itens da nota na SEFAZ (via Infosimples), classifica cada produto (marca, categoria e segmento) com RAG e guarda as compras do painelista.

Hoje é um **POC local**: LocalStack no lugar da AWS e um celular Android pelo USB. O app da empresa tem **mais de 20 mil usuários novos por dia** e milhões de requisições diárias no banco, e é para essa escala que o desenho precisa ser pensado (seção 9).

---

## 2. Como trabalhar neste projeto (leia antes de agir)

Combinado com o Fábio, depois de uma conversa em que o Arthur não conseguiu explicar como o RAG funciona:

- **O Arthur não pode ser um proxy do Claude.** Ele pode usar IA, mas precisa saber **por que** e **como** cada coisa acontece. Uma resposta que ele não consegue explicar sozinho é uma resposta errada.
- **Backend: domínio alto.** Fila, actions, entidades, DynamoDB, RAG e providers são o produto. O agente explica, faz perguntas e aponta arquivos e linhas, e o Arthur escreve. Exemplos genéricos, não a solução pronta (regras em `~/offer/CLAUDE.md`, seção "How to work with Arthur").
- **Dashboard de demo: pode ser feito com IA.** É só para mostrar o fluxo visualmente e não vai ser reaproveitado. Padrão de código e beleza não importam ali.
- **Estrutura: siga o `flash-survey-backend`.** Foi o ponto elogiado na revisão (entidades, providers com `definition`/`implementation`, AsyncProvider, actions da fila, injector).
- **"Rollback geral"** quer dizer revisitar o projeto para entender cada parte. **Nada foi revertido no código.**
- Nunca commitar, dar push ou fazer deploy sem o Arthur pedir. Sem assinatura de IA em commits.

---

## 3. Metas até o fim da semana (semana de 2026-12-02)

1. **Entender o processo do RAG** (seção 7). Precisa conseguir responder sem olhar: "o que determina um vizinho?" e "onde o RAG acontece?".
2. **Entender DynamoDB, single table e índices** (seção 6).
3. **Pensar em produção, com senso crítico de escala** (seção 9). A pergunta-modelo do Fábio: _"vi que você lê a tabela toda, todas as vezes, ou que salva todos os itens todas as vezes. Com vários painelistas subindo NF na mesma hora, como o banco aguenta?"_
4. **Um dashboard de demo** que substitua o dynamodb-admin para ver o fluxo: envios, passos, itens, categorias e segmentos. Pode ser feito com IA. Ainda não começou.

---

## 4. Como rodar

São dois projetos com gerenciadores diferentes: **API com pnpm**, **web com yarn**.

```bash
docker start localstack
cd ~/offer/nf-camera/app/api
npx serverless deploy --stage local   # cria a tabela, a fila e a DLQ DENTRO do LocalStack
pnpm pipeline serve                   # HTTP :3333 + poller da fila
```

```bash
cd ~/offer/nf-camera/app/web
yarn dev                              # túneis USB (8081 e 3333) + Expo em --localhost; depois tecla "a"
```

Armadilhas que já custaram tempo:

| Sintoma                                                       | Causa                                          | O que fazer                                                                |
| ------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| Mudei a API e nada mudou                                      | o `pnpm pipeline serve` não recarrega o código | reiniciar o `serve`                                                        |
| Tabela ou fila sumiu                                          | o LocalStack perde tudo ao reiniciar           | rodar o `deploy` de novo                                                   |
| `java.net.ConnectException` no app                            | o túnel USB da 3333 caiu                       | `adb reverse tcp:3333 tcp:3333` ou `yarn dev` de novo                      |
| "Something went wrong" / "Failed to download remote update"   | Expo subiu com `yarn web` (modo rede)          | usar `yarn dev`                                                            |
| Celular some do `adb devices`                                 | um adb do WSL pegou a porta 5037               | `adb kill-server` no WSL, esperar ~20 s, rodar `adb devices` no PowerShell |
| Aviso amarelo no `MessageRetentionPeriod` do `serverless.yml` | o VS Code não resolve `${self:...}`            | ignorar: o deploy resolve (conferido: 1209600)                             |

Para ver os dados: dynamodb-admin, ou o CLI com `--endpoint-url http://localhost:4566`. Logs da aplicação ficam no terminal do `serve`; os do LocalStack, em `docker logs -f localstack`.

---

## 5. O fluxo

```
celular (expo-camera lê o QR nativamente → texto)
  └─ POST /submissions { panelistId, qrText }  → cria SUBMISSION, responde 202 { submissionId }
       └─ fila SQS: VALIDATE_RECEIPT → CHECK_COMPANY → FETCH_INVOICE → CLASSIFY_INVOICE_ITEMS
celular: GET /submissions/:id a cada 1 s até step = "done" ou error
```

| Evento / action          | Arquivo                                    | O que faz                                                                                                                 | Para com                                            |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `VALIDATE_RECEIPT`       | `actions/invoices/validateReceipt.ts`      | extrai a chave do QR, valida dígito, modelo e rota, e checa se já foi resgatada                                           | `key_not_found`, `already_redeemed`, motivo da rota |
| `CHECK_COMPANY`          | `actions/invoices/checkCompany.ts`         | BrasilAPI (grátis): o CNPJ existe?                                                                                        | `cnpj_not_found`                                    |
| `FETCH_INVOICE`          | `actions/invoices/fetchInvoice.ts`         | Infosimples (**pago**): primeiro a resposta salva, depois a consulta real; normaliza; resgata nota e itens numa transação | `infosimples_<code>`, `already_redeemed`            |
| `CLASSIFY_INVOICE_ITEMS` | `actions/products/classifyInvoiceItems.ts` | RAG nos produtos novos da nota; copia categoria e segmento para cada item comprado                                        | `classify_items_failed`                             |

- Cada action termina despachando o próximo evento.
- Toda action tem `catch()`: o erro vira `<passo>_failed` e a mensagem **não** é retentada. Isso evita pagar a Infosimples duas vezes.
- Por que 4 passos e não 1: cada chamada externa (BrasilAPI, Infosimples, OpenAI) tem seu passo, para que a falha de uma não refaça a outra, principalmente a paga.
- O QR é lido pelo `expo-camera`, no celular. O `steps/qr.ts` (zxing + sharp) é do estudo antigo, que lia fotos, e **não** roda no fluxo da câmera.

---

## 6. DynamoDB: single table e índices (meta 2)

Uma tabela só (`nf-tests-local-table`) para todas as entidades, via lib `dynamodb-provider` (a mesma do flash-survey). Configuração em `api/src/entities/_database/singleTable.ts`.

**Colunas internas:**

| Coluna                        | Para quê                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `_pk`, `_sk`                  | chave principal (partição + ordenação)                                                                            |
| `_type`, `_timestamp`         | `TypeIndex`: "todos os itens de um tipo, por data"                                                                |
| `_ih1`/`_ir1` … `_ih5`/`_ir5` | `Index1`…`Index5`: **i**ndex **h**ash e **i**ndex **r**ange, genéricos, preenchidos por cada entidade como quiser |

O `get` da lib esconde essas colunas (`autoRemoveTableProperties`). Para vê-las, use o dynamodb-admin ou o CLI. A lib também **bloqueia escrever nelas à mão**: elas só mudam pela entidade.

**Entidades e chaves:**

| Entidade         | `_pk`                          | `_sk`                   | Índices                                     |
| ---------------- | ------------------------------ | ----------------------- | ------------------------------------------- |
| `SUBMISSION`     | `SUBMISSION#<ksuid>`           | `#DATA`                 | –                                           |
| `INVOICE`        | `INVOICE#<chave 44>`           | `#DATA`                 | – (existe para impedir o resgate duplicado) |
| `PURCHASED_ITEM` | `PANELIST#<id>`                | `ITEM#<chave>#<código>` | `Index1` byCategory, `Index2` bySegment     |
| `PRODUCT`        | `PRODUCT#<raiz CNPJ>#<código>` | `#DATA`                 | –                                           |
| `COMPANY`        | `CNPJ#<cnpj>`                  | `#DATA`                 | – (definida, mas não gravada)               |

**Índices do `PURCHASED_ITEM`** (`entities/Panelists/schema/purchasedItem.entity.ts`):

| Índice              | `_ih`                  | `_ir`                     | Responde                                                                |
| ------------------- | ---------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `Index1` byCategory | `CATEGORY#<categoria>` | `<panelistId>#<issuedAt>` | compras da categoria X (de todos, ou de um painelista com `byPanelist`) |
| `Index2` bySegment  | `SEGMENT#<segmento>`   | `<panelistId>#<issuedAt>` | o mesmo, por segmento                                                   |

Conceitos que esses índices mostram:

- **Um índice nasce de uma pergunta**, não de uma entidade. Primeiro a consulta que a chave principal não responde, depois o índice.
- **Sparse index:** o item nasce com `category: null`, e a lib não grava o índice quando falta uma parte da chave. Ele só entra depois de classificado.
- **Update parcial:** no update, a lib monta o índice só com os campos que recebe. Por isso o `setItemClassification` manda o `issuedAt` junto: sem ele, o `_ir` não é gravado e o item some do índice **sem erro nenhum**.
- **Desnormalização:** a categoria é copiada do PRODUCT para o item, porque um índice só enxerga campos do próprio item. A troca: se o produto for reclassificado, as compras antigas ficam com a categoria velha.

Repositório: `entities/Panelists/repositories/Panelists.ts` (`listCategoryItems`, `listPanelistCategoryItems`, `listSegmentItems`, `listPanelistSegmentItems`, `setItemClassification`).

**Query vs Scan:** o Query vai direto a uma partição. O Scan lê a tabela inteira e só filtra depois. Na escala do app, o Scan não existe como opção.

---

## 7. O RAG (meta 1)

São **dois modelos e uma conta**, e é aqui que a explicação costuma travar:

1. **O modelo de embedding** (`text-embedding-3-small`) só transforma texto em vetor (1536 números). Ele **não** acha vizinhos.
2. **A conta** (similaridade de cosseno, `providers/vectorStore/utils.ts`) decide quem é vizinho. É matemática simples no nosso código: de 0 (nada a ver) a 1 (mesmo significado).
3. **O LLM classificador** (`gpt-6-luna`) recebe os vizinhos prontos como pistas no prompt e devolve marca, categoria, segmento e confiança.

RAG = **R**etrieval (buscar os parecidos) + **A**ugmented (colocar no prompt) + **G**eneration (o LLM responder).

O caminho no código, a partir da action `ClassifyInvoiceItems`, que chama `rag/classifyItems.ts`:

| Passo                                                      | Onde                                                                               |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Lê o catálogo inteiro para saber o que já foi classificado | `rag/classifyItems.ts:86` (`listProducts`) ⚠️ seção 9                              |
| Descrição normalizada → vetor                              | `rag/classifyItems.ts:140`, que chama `providers/aiEmbedding/implementation.ts:28` |
| Compara com **todos** os vetores e pega os 5 maiores       | `rag/classifyItems.ts:158`, que usa `providers/vectorStore/implementation.ts:60`   |
| Descarta abaixo de 0,3                                     | `RAG_MIN_SIMILARITY` em `config.ts`                                                |
| Busca marca, categoria e segmento dos vizinhos no DynamoDB | `rag/classifyItems.ts:165`                                                         |
| LLM classifica                                             | `rag/classifyItems.ts:188`; prompt em `providers/aiProductClassifier/utils.ts`     |
| Salva o vetor e o produto, que vira vizinho dos próximos   | `rag/classifyItems.ts:198` e `:200`                                                |
| `confidence < 0.7` vira `needsReview`                      | `REVIEW_THRESHOLD` em `config.ts`                                                  |

Detalhes:

- **Categoria é aberta** (o modelo pode criar uma nova). **Segmento é fechado**: 8 valores em `PRODUCT_SEGMENTS` (`entities/Products/schema/product.entity.ts`), forçados por `enum` no JSON schema e por `z.enum` no parse. É fechado porque é chave de índice: texto livre espalharia a mesma família por partições diferentes.
- O prompt trata os vizinhos como **evidência, não resposta**: o modelo precisa conferir se marca e tipo batem.
- Os vetores ficam num **arquivo** (`api/data/rag/vectors.jsonl`). Isso não serve para produção (seção 9).
- O arquivo sobrevive ao restart do LocalStack e a tabela não. Depois de reiniciar, vizinhos cujo produto sumiu são pulados, e por isso aparece "2 neighbours" em vez de 5.
- A avaliação (`pnpm pipeline rag-eval`) mede marca e categoria contra o gabarito, mas **não mede segmento** (o gabarito não tem essa coluna).

---

## 8. Estrutura do projeto

```
nf-camera/app/
  README.md              este arquivo
  HANDOFF.md             detalhes da fila + câmera (27/11)
  api/                   pnpm, TypeScript, tsx, vitest, zod v4, serverless (LocalStack)
    serverless.yml       tabela, PipelineQueue + DLQ (cópia do sqs.zookeper.yml do flash-survey)
    data/                ⚠️ estado em arquivo: rag/vectors.jsonl, queried_keys.jsonl, raw/
    src/
      config.ts          caminhos, endpoints, modelos, limiares do RAG
      cli.ts             pnpm pipeline <comando> (serve, rag-*, seed-items, run...)
      entities/          domínio, padrão flash-survey: schema/ + repositories/ + utils/ + index.ts
        _database/       SingleTable + índices
        Submissions/     envio do painelista e o passo em que está
        Invoices/        resgate (nota + itens numa transação) + toRedeemedItems
        Panelists/       PURCHASED_ITEM + índices byCategory/bySegment
        Products/        catálogo classificado + PRODUCT_SEGMENTS
        Companies/       definida, não usada
      providers/         wrappers de serviços externos: definition.ts / implementation.ts / utils.ts
        async/           AsyncProvider (dispatch/parseMessage) + queue/ (SQSClient) + config/events/
        infosimples/     consulta real + replayImplementation (respostas salvas)
        brasilApi/  aiEmbedding/  aiProductClassifier/  vectorStore/  aiKeyReader/
      handlers/
        queue/pipeline/  handler.ts (1 mensagem → action) + actions/{invoices,products}/
        http/            createSubmission (POST) + getSubmission (GET /:id)
      injectors/         inject.class(...) igual ao flash-survey
      local/             só local: server.ts (no lugar do API Gateway) + poller.ts (no lugar do gatilho SQS)
      rag/               classifyItems (o RAG) + evaluate + groundTruth + comandos
      steps/             validateKey, routing, normalize, nfceServices, qr (este só no estudo)
      orchestrator/ store/ summary/ export/ legacy/ seed/   herança do estudo (CLI em lote)
    test/                vitest: queue.test.ts, rag.test.ts, productClassifier.test.ts e outros
  web/                   yarn, Expo SDK 58: só a câmera
    src/components/ReceiptScanner/
      index.tsx          orquestra: permissão → câmera → resultado
      api.ts             createSubmission + followSubmission (polling) + API_URL a partir do hostUri do Metro
      QrCamera  CameraPermission  StepList  ItemList  SubmissionResult
    scripts/reverse-api.sh   adb reverse 8081 e 3333 em cada aparelho
```

Paralelo com o flash-survey: `entities/` = domínio puro; `providers/` = tudo que é externo, atrás de uma interface; `handlers/queue/.../actions/` = um arquivo por passo, `AsyncHandler({ event, providers })`; `injectors/` = injeção por nome.

---

## 9. Produção: problemas reconhecidos e perguntas de escala (meta 3)

Contexto: 20 mil usuários novos por dia e milhões de requisições diárias. A pergunta a fazer sempre: **"quanto isso custa por nota, e o que acontece com 1.000 notas no mesmo minuto?"**

### Bloqueadores (não funcionam numa Lambda)

| Problema                                  | Onde                                                                | Por quê                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Vetores em arquivo                        | `data/rag/vectors.jsonl`, `providers/vectorStore/implementation.ts` | o disco da Lambda é temporário e cada instância tem o seu: os vizinhos se perdem |
| Histórico de consultas pagas em arquivo   | `data/queried_keys.jsonl`                                           | o controle de cobrança some entre instâncias                                     |
| Respostas pagas da Infosimples em arquivo | `data/raw/*.json`                                                   | sem o replay, a mesma nota pode ser paga duas vezes                              |

Isso não foi avisado quando a fila foi montada. Foi uma falha do handoff.

### "Lê a tabela toda, todas as vezes"

| Onde                      | O que acontece                                                                                                                             | Custo cresce com            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| `rag/classifyItems.ts:86` | `listProducts()` lê **o catálogo inteiro** (TypeIndex) a cada nota, só para saber o que já foi classificado e montar a lista de categorias | tamanho do catálogo × notas |
| `vectorStore.findNearest` | compara com **todos** os vetores, por item novo                                                                                            | catálogo × itens novos      |
| `listPurchasedItems()`    | lê todas as compras de todos os painelistas (usado no CLI do estudo)                                                                       | todas as compras            |

Direção: perguntar "este produto existe?" por chave (`batchGet` nos produtos da nota) em vez de listar tudo; vizinhos por busca vetorial com índice (S3 Vectors, Pinecone, pgvector), sem força bruta.

### "Salva todos os itens, todas as vezes"

- O `setItemClassification` faz **um update por item** (`Promise.all`). Uma nota de 40 itens são 40 escritas, mais as do resgate.
- **Partições quentes:** `Index2` bySegment tem só 8 valores de `_ih` (`SEGMENT#alimentação`…). Com milhões de itens por dia, quase tudo cai em 2 ou 3 partições. O mesmo vale para o `TypeIndex` (`_type = PURCHASED_ITEM`) e para categorias populares (`CATEGORY#refrigerantes`). Um GSI estrangulado também segura as escritas na tabela principal.
- Perguntas em aberto: sharding da chave (`SEGMENT#higiene#<shard>` ou `#<mês>`)? Ou consultas analíticas ("todas as compras de higiene") nem deveriam estar no DynamoDB, e sim num export (Streams → S3 → Athena)?

### Outros pontos

- **Notas com mais de 99 itens falham** no resgate (`entities/Invoices/repositories/Invoices.ts`: transação do DynamoDB tem limite de 100 operações). E falham **depois** de pagar a Infosimples.
- **Polling de 1 s** por painelista enquanto a nota processa: cada scan gera dezenas de leituras. Alternativas: backoff, WebSocket ou push.
- **Corrida na classificação:** duas notas com o mesmo produto novo, ao mesmo tempo, classificam duas vezes (custo de OpenAI dobrado) e a última escrita vence.
- **Infosimples na fila não tem orçamento nem limite**, ao contrário do `pnpm pipeline run --budget`. Quando o 603 for resolvido, toda nota nova é cobrada (~R$0,22 + adicional do estado).
- Visibility timeout de 20 min: uma mensagem que quebra no handler só volta 20 min depois.
- O `sharp`, o `zxing-wasm` e o `heic-convert` só servem ao caminho de foto do estudo, e pesam no pacote da Lambda.

### Alternativas ao S3 Vectors (decisão do time, não do código)

| Opção                  | A favor                                             | Contra                                                                                                                   |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| S3 Vectors             | nativo AWS, entra no `serverless.yml`, paga por uso | novo, **o LocalStack não emula**                                                                                         |
| Pinecone               | maduro e rápido                                     | fornecedor externo, fora do IAM e do deploy. Descartado no estudo: "no scale to justify it, outside AWS, another vendor" |
| OpenSearch Serverless  | AWS, busca vetorial + texto                         | custo mínimo mensal mesmo parado                                                                                         |
| Aurora + pgvector      | SQL com filtros                                     | banco relacional numa stack DynamoDB                                                                                     |
| DynamoDB + força bruta | testável no LocalStack                              | só até alguns milhares de produtos                                                                                       |

Qualquer que seja a escolha, é uma nova implementação de `IVectorStoreProvider`.

---

## 10. O que já foi feito

| Data           | O quê                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| antes de 27/11 | estudo de viabilidade em `~/offer/nf/exploratorio/pipeline-ts` (CLI em lote, JSON em disco, RAG avaliado com gabarito)                                                                                        |
| 27/11          | API separada do web; fila SQS no padrão flash-survey (AsyncProvider, 4 actions, handler, injector); rotas HTTP; câmera com `expo-camera`; SUBMISSION para o app acompanhar o passo                            |
| 30/11          | celular físico pelo USB (túneis adb, `--localhost`, URL da API pelo `hostUri`); Infosimples real ligada (resposta salva primeiro, depois consulta paga); `adb reverse` automático no `yarn dev`               |
| 30/11          | `category` e `segment` copiados para o `PURCHASED_ITEM`; índices `byCategory` (Index1) e `bySegment` (Index2) com `byPanelist`; segmento fechado no classificador (prompt, JSON schema, zod); segmento no app |
| 02/12          | discussão de vetorização, alternativas ao S3 Vectors e os problemas de escala (seção 9); este README                                                                                                          |

Último estado verificado (30/11):

- `pnpm typecheck` limpo na API e no web.
- `rag`, `queue` e `productClassifier`: 27 testes passando. A suíte completa não terminou em 2 minutos e não foi conferida.
- Índices testados no LocalStack: byCategory/bySegment, com e sem painelista.
- **Não verificado:** o modelo de verdade classificando um segmento. O primeiro scan depois da mudança rodou com o `serve` antigo. Os produtos classificados antes não têm segmento, e o pipeline não reclassifica produto existente.

---

## 11. Pendências menores

- O web não tem i18n (textos fixos em português, sem `t()`).
- O tipo `Submission` está duplicado entre API e web.
- O Prettier não está instalado.
- O `COMPANY` não é gravado; a elegibilidade por CNAE é só uma flag.
- O `.env` usa `IMAGENS_DIR` e o `config.ts` lê `IMAGES_DIR`.
- `api/README.md` e `api/PENDING.md` são do estudo (CLI em lote) e estão desatualizados em relação à fila.
- Um script `serve` com `tsx watch` evitaria esquecer de reiniciar.

---

## 12. Glossário rápido

- **Chave de acesso:** os 44 dígitos da nota. Posições 1–2 = UF, 3–6 = AAMM, 7–20 = CNPJ do emitente, 21–22 = modelo (65 = NFC-e, 59 = CF-e SAT).
- **Infosimples:** API paga que consulta a SEFAZ. Códigos não cobrados (603, 609…) não são salvos, para o próximo scan tentar de novo.
- **KSUID:** id ordenável por tempo, usado no SUBMISSION.
- **GSI:** índice secundário global (`Index1`…, `TypeIndex`). Tem partições próprias, que também podem esquentar.
- **Sparse index:** índice onde só entram os itens que têm a chave preenchida.
- **Embedding:** vetor que representa o significado de um texto.
- **Similaridade de cosseno:** mede se dois vetores apontam para a mesma direção (1) ou não (0).
- **DLQ:** fila para onde vão as mensagens que falharam 5 vezes.
