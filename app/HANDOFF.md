# Handoff: fila SQS + câmera web (2026-11-27)

Continua o handoff anterior ("Context handoff: receipt (NF) pipeline, feasibility study").
Este arquivo cobre só o que mudou depois dele.

## Resumo

- O pipeline saiu de `~/offer/nf/exploratorio/pipeline-ts/` e foi para `~/offer/nf-camera/app/api/`; o web (Expo) está em `~/offer/nf-camera/app/web/`.
- A API ganhou uma fila SQS no padrão do `flash-survey-backend`: um AsyncProvider com um evento por passo do pipeline, um handler de fila e uma pasta de **actions**.
- A API agora tem duas rotas HTTP: criar um envio de nota e consultar em que passo ele está.
- O web virou só uma tela: câmera → lê o QR → manda para a API → mostra os passos acendendo e, no fim, os itens classificados.
- Nada roda de ponta a ponta ainda, porque o LocalStack está parado. Veja "Como rodar".

## Fluxo

```
web (câmera, expo-camera)
  └─ POST /submissions { panelistId, qrText }      → cria SUBMISSION, responde 202 { submissionId }
       └─ fila: VALIDATE_RECEIPT
            └─ CHECK_COMPANY
                 └─ FETCH_INVOICE
                      └─ CLASSIFY_INVOICE_ITEMS → SUBMISSION.step = "done" + itens

web: GET /submissions/:id a cada 1 s até step = "done" ou error preenchido
```

| Evento / action | O que faz | Para com (`error`) |
| --- | --- | --- |
| `VALIDATE_RECEIPT` / `ValidateReceipt` | Extrai a chave do texto do QR (`parseAccessKey`), roda `validateKey` e `route`, e checa se a chave já foi resgatada (`InvoicesRepository.getInvoice`) | `key_not_found`, motivo do `validateKey`, motivo do `route`, `already_redeemed` |
| `CHECK_COMPANY` / `CheckCompany` | Consulta a BrasilAPI (grátis). Só um CNPJ inexistente bloqueia; falha de rede nunca bloqueia | `cnpj_not_found` |
| `FETCH_INVOICE` / `FetchInvoice` | Infosimples: resposta salva se houver, senão **consulta de verdade** (com o fallback para `sefaz/nfce` como nos lotes); normalização; `redeem` (nota + itens numa transação) | `infosimples_<code>` (ex.: `infosimples_603`), `already_redeemed` |
| `CLASSIFY_INVOICE_ITEMS` / `ClassifyInvoiceItems` | RAG (OpenAI) só nos itens desta nota, em run aberto | - |

Se uma action lança um erro, o `catch()` dela grava `<passo>_failed` no envio (ex.: `fetch_invoice_failed`).

## Como rodar

```bash
docker start localstack
cd ~/offer/nf-camera/app/api
npx serverless deploy --stage local     # cria a tabela, a fila e a DLQ
pnpm pipeline serve                     # HTTP :3333 + poller da fila (um terminal só)
```

Em outro terminal:

```bash
cd ~/offer/nf-camera/app/web
yarn web                                # câmera no navegador, em localhost
```

- **Não rode `seed-items` antes de escanear.** O seed resgata as 52 notas para os painelistas mock, e então escanear qualquer uma delas cai em `already_redeemed`. Com o LocalStack recém-subido a tabela está vazia, que é o que você quer.
- **Quais notas funcionam:** qualquer uma chega até a Infosimples. As 52 com resposta salva (código 200) em `~/offer/nf/exploratorio/pipeline-ts/data/raw/` passam sem pagar. As outras vão para a consulta de verdade: enquanto o 603 estiver aberto, param em `infosimples_603`.
- **Console da API:** cada evento loga `SQS_EVENT <evento> try <n>` com o payload, e cada consulta loga `INFOSIMPLES <chave> <serviço> -> <código> <mensagem>` com `billable`, `price` e o array `errors` da Infosimples. É ali que aparece o detalhe do 603.
- O `pnpm pipeline serve` não recarrega o código sozinho: reinicie-o depois de mudar a API.
- **Android por USB (celular físico ou emulador):**
  1. O celular precisa aparecer no `adb devices`: depuração USB ligada e o aviso aceito na tela.
     - **O servidor adb tem que ser o do Windows.** Com o WSL em modo `mirrored`, WSL e Windows dividem a porta 5037. Se um `adb` do WSL sobe o servidor primeiro, ele fica com a porta e só enxerga o emulador, porque o WSL não acessa o USB. Sintoma: o celular some do `adb devices`, nos dois lados. Correção: `adb kill-server` no WSL, **esperar uns 20 s** (o modo mirrored demora a liberar a porta, e antes disso o Windows responde "cannot bind to 127.0.0.1:5037") e então rodar `adb devices` no **PowerShell** (ou abrir o Android Studio).
     - Para não acontecer: depois de reiniciar o WSL ou o Windows, o primeiro `adb` tem que ser o do Windows. Qualquer `adb` no WSL antes disso (inclusive a tecla `a` do Expo) sobe o servidor errado.
  2. Rode `yarn dev`. Ele chama `scripts/reverse-api.sh`, que cria o túnel da API em **cada** aparelho conectado e nunca sobe um servidor adb. Depois sobe o Expo com `--localhost`.
  3. Abra o app com a tecla **`a`** no terminal do Expo. **Não escaneie o QR**: ele aponta para o IP da rede, que o celular não alcança, e o Expo Go responde `Failed to download remote update`.
     - **Não use `yarn web` para o celular.** Ele sobe o Expo em modo rede, e aí a tecla `a` abre `exp://<ip-da-rede>:8081` (o IP muda entre os dias). O resultado é o "Something went wrong", com `Error opening web socket to url: ws://<ip>:8081/hot` no logcat.
  - O app chama a API no mesmo host que serviu o bundle (`hostUri` do Metro): `127.0.0.1` pelo túnel USB, ou o IP da rede em modo LAN. `EXPO_PUBLIC_API_URL` sobrescreve.
  - O túnel se perde quando o adb reinicia ou o cabo sai: rode o `yarn dev` de novo. Com dois aparelhos conectados, o `adb reverse` pede `-s <serial>`.
  - **Wi-Fi (modo LAN):** com o WSL em `networkingMode=mirrored`, o IP é o do Windows (hoje `192.168.6.18`). As portas 8081 e 3333 não responderam por esse IP no teste; precisa liberar no firewall do Windows.
  - **Câmera do emulador:** por padrão ela mostra uma cena virtual. Para ler uma nota, em *Extended controls → Camera*, coloque a imagem da nota na cena virtual, ou configure a *Back camera* do AVD como `Webcam0` e aponte a webcam para a foto.
- **No navegador:** a câmera só é liberada em `https` ou `localhost`.
- `EXPO_PUBLIC_PANELIST_ID` troca o painelista mock (padrão 1001).
- A classificação precisa de `OPENAI_API_KEY` no `app/api/.env`.

## Mudanças desde o último handoff

### Projeto e ambiente

| Mudança | Por quê |
| --- | --- |
| A API foi copiada para `app/api` (`src/`, `test/`, `batches/`). `data/` ficou de fora, por decisão sua | A separação web/API tinha copiado só os arquivos de config |
| `node_modules` da API reinstalado com **pnpm**, e o `yarn.lock` removido | O yarn v1 não instala peer dependencies: o `vitest` ficava sem o `vite`. Na API é **pnpm**, no web é **yarn** |
| `config.ts`: `images` → `../../../nf/nf/nfs`, `legacy` → `../../../nf/exploratorio` | Os caminhos relativos apontavam para a profundidade antiga |
| `test/helpers.ts` lê o gabarito de `paths.legacy` | O caminho do gabarito passa a existir num lugar só |
| Web: `tsconfig` com `@/*` → `./src/*`; scripts da API saíram do `package.json` | O alias ainda apontava para `web/src`, que não existe |
| **O `nf-camera/.git` não existe mais** (a pasta foi alterada às 15:04, por fora desta sessão) | Sem git, não há diff para revisar nem reverter. Recrie com `git init` ou volte o `.git` antes de commitar |

### API: arquivos novos

```
src/providers/async/
  config/helper.ts                 toAsyncConfig + toInvoiceStepSchema (submissionId, panelistId, accessKey)
  config/events/invoices/*.ts      VALIDATE_RECEIPT, CHECK_COMPANY, FETCH_INVOICE
  config/events/products/*.ts      CLASSIFY_INVOICE_ITEMS
  config/index.ts                  AsyncEvent, asyncEventsByType, GetAsyncEventPayload
  definition.ts implementation.ts  dispatch() e parseMessage() (valida o payload contra o schema)
  queue/                           QueueProvider: wrapper do SQSClient (endpoint do LocalStack)

src/handlers/queue/pipeline/
  handler.ts                       PipelineHandler: 1 mensagem, acha a action pelo evento, onEvent/catch
  actions/definition.ts            AsyncHandler({ event, providers }) + registro
  actions/invoices/                validateReceipt.ts checkCompany.ts fetchInvoice.ts
  actions/products/                classifyInvoiceItems.ts

src/handlers/http/
  definition.ts                    HttpRoute { method, path, handle }, sem depender de transporte
  submissions/                     createSubmission.ts (POST)  getSubmission.ts (GET /:id)

src/local/                         só local, fica fora do app
  server.ts                        node:http + CORS no lugar do API Gateway
  poller.ts                        ReceiveMessage/DeleteMessage no lugar do gatilho SQS da Lambda

src/entities/Submissions/          SUBMISSION: _pk SUBMISSION#<ksuid>, _sk #DATA
src/entities/Invoices/utils/       toRedeemedItems (normalizada → itens do redeem)
src/providers/infosimples/replayImplementation.ts   InfosimplesReplayProvider
test/queue.test.ts                 11 testes com fakes (provider, actions, handler)
test/fixtures/replay/              cópia do nfce-pr.json com o nome da chave
```

### API: arquivos alterados

- `config.ts`: `sqs.endpoint`, `queues.pipeline`, `infosimples.replayDir` e `HTTP_PORT`. Todos podem ser sobrescritos por variável de ambiente, veja o `.env.example`.
- `serverless.yml`: `PipelineQueue` + `PipelineQueueDLQ` (cópia do `sqs.zookeper.yml`: retenção de 14 dias, visibility de 20 min, `maxReceiveCount: 5`), permissões de SQS na policy e as URLs nos Outputs.
- `cli.ts`: comando `serve`.
- `injectors`: `AsyncProvider`, `InfosimplesReplayProvider` e `SubmissionsRepository`.
- `Panelists`: `rangeQueries.byInvoice` (begins_with `ITEM#<chave>#`) e `listInvoiceItems()`.
- `Invoices`: `getInvoice(accessKey)`.
- `steps/normalize.ts`: `groupItems` ficou genérico no tipo do `code`. Isso **resolve o `code!` do seed** que estava na lista de problemas.
- `seed/purchasedItems.ts`: usa `toRedeemedItems`, a mesma conversão da action.
- Dependências: `@aws-sdk/client-sqs` e `@types/aws-lambda` (dev).

### Web

- A tela é só `src/app/index.tsx` → `components/ReceiptScanner/`:
  - `index.tsx` orquestra.
  - `CameraPermission`, `QrCamera`, `SubmissionResult`, `StepList` e `ItemList`: uma parte por arquivo.
  - `api.ts`: `createSubmission` e `followSubmission`.
- A leitura de QR é a nativa do `expo-camera` (`barcodeScannerSettings={{ barcodeTypes: ["qr"] }}`). No web ela usa o polyfill `barcode-detector` que já vem junto, então não precisa de lib extra.
- `app.json`: plugin `expo-camera` com o texto da permissão.
- Saíram os arquivos do template que nada mais usava (tabs, explore, animated-icon, themed-*, hooks, constants). Eles continuam disponíveis no template do Expo.

## Decisões e porquê

- **Por que 4 actions e não uma por função:** um passo ganha mensagem própria quando chama algo externo ou precisa falhar sozinho. Validação, dígito e rota são locais e baratos, então ficam juntos no `ValidateReceipt`. BrasilAPI, Infosimples e OpenAI têm um passo cada, para que a falha de um não refaça o outro, principalmente o pago.
- **Nomes dos eventos:** são comandos, como `STOP_SURVEY` na empresa. Cada action termina despachando o próximo evento, do mesmo jeito que o `StopSurvey` despacha `SURVEY_COMPLETED`.
- **Por que `SUBMISSION`:** a fila não responde para quem chamou. O web precisa de um registro para consultar, e esse registro guarda o passo e o motivo da parada, não um booleano (regra 10 do frontend). Ele também é o rastro de cada tentativa do painelista, inclusive das rejeitadas.
- **Infosimples: resposta salva primeiro, depois a consulta de verdade** (ligada em 2026-11-30, a pedido, para ver o 603 chegando). Com isso uma chave já cobrada nunca é paga de novo. Logo depois da chamada, antes de qualquer passo que possa quebrar, a consulta é registrada no `data/queried_keys.jsonl`, e a resposta **cobrada** é salva em `app/api/data/raw/` (sem os dados do consumidor). Respostas não cobradas (603, 609...) não são salvas, para que o próximo scan tente de novo. E como toda action tem `catch()`, um erro depois do pagamento não volta para a fila, então o SQS não paga duas vezes (regra 24 do backend).
- **Atenção:** quando o 603 for resolvido, **cada nota nova escaneada é cobrada** (~R$0,22 + adicional do estado).
- **Retry:** como na empresa, uma action com `catch()` **não é retentada**: o erro vira `<passo>_failed` e a mensagem é apagada. Todas as 4 têm `catch()`. Uma mensagem que não é evento nosso, ou que não passa no schema, é lançada pelo handler: volta para a fila 20 min depois e vai para a DLQ após 5 entregas.
- **Por que o poller e o servidor ficam em `src/local/`:** são só transporte. Os handlers (`pipelineHandler` e os `HttpRoute`) são os que uma Lambda chamaria. Na AWS, o poller vira o gatilho `sqs` com `batchSize: 1`, e o servidor vira o API Gateway com o `Router` da empresa.
- **Por que não copiei o Router/OpenRoute da empresa:** é uma estrutura grande (middlewares, erros, validações) para duas rotas. O `HttpRoute` tem o mesmo papel (validar o body, chamar o repositório e o provider, responder) e migra para o `OpenRoute` quando a API for para o app.
- **Por que o RAG recebe só os itens da nota:** o `classifyItems` lê os itens de `panelists.listPurchasedItems`. A action passa uma função que devolve só os itens desta nota (lidos por `listInvoiceItems`), então o código do RAG não mudou.
- **Por que um ref na câmera:** o `onBarcodeScanned` dispara a cada frame. O state só muda no próximo render, e o ref impede um segundo POST para o mesmo QR.

## Pendências e limitações

- **i18n:** o web tem textos fixos em português, sem `t()`. O projeto não tem i18n configurado ainda (regras 2 e 3 do CLAUDE.md).
- **Tipos duplicados:** `Submission` existe na API (`entities/Submissions`) e no web (`ReceiptScanner/api.ts`).
- **Prettier não está instalado** em nenhum dos dois projetos. Formate os arquivos novos pelo editor (80 colunas).
- **Infosimples na fila:** a consulta de verdade não tem orçamento nem limite por lote, ao contrário do `pnpm pipeline run --budget`. O `queriedKeys` da fila só registra a consulta; quem evita pagar duas vezes é a resposta salva.
- **Visibility timeout de 20 min:** uma mensagem que quebra no handler só volta 20 min depois. Para testar retry localmente, baixe o valor no `serverless.yml`.
- **LocalStack** continua perdendo tudo ao reiniciar: depois de cada restart, rode o `deploy` de novo.
- O `COMPANY` continua sem ser gravado, e a elegibilidade por CNAE continua só como flag.
- `.env` usa `IMAGENS_DIR` e o `config.ts` lê `IMAGES_DIR` (problema que já existia).

## Verificado

- API: `tsc --noEmit` limpo; `pnpm test` com 10 arquivos e 100 testes passando (89 antigos + 11 da fila).
- Web: `tsc --noEmit` limpo (o erro do template sumiu junto com os arquivos dele) e `expo export --platform web` gera o bundle.
- `pnpm pipeline serve` sem LocalStack: o preflight CORS responde 204; body inválido, JSON inválido e rota desconhecida respondem 400/400/404; o POST válido responde 500 porque a tabela não existe; o poller loga `POLL_FAILED` e tenta de novo a cada 5 s.
- **Não verificado:** o fluxo de ponta a ponta (LocalStack parado e sem deploy da fila) e a câmera num aparelho de verdade.
