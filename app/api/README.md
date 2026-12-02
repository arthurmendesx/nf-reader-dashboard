# NF pipeline (NFC-e / CF-e)

> **Start at [`../README.md`](../README.md).** This file documents the batch CLI from the feasibility
> study. The queue, the camera flow, DynamoDB and the production issues are described there.

Photo of a Brazilian receipt -> access key -> SEFAZ data (Infosimples) -> normalized items.
State lives in JSON files under `data/`; there is no database or queue.

## Run

```
cp .env.example .env              # fill OPENAI_API_KEY and INFOSIMPLES_TOKEN
pnpm install
pnpm pipeline import-legacy       # one-off: bring in the Python rounds (QR, sol keys, BrasilAPI cache, queried keys)
pnpm pipeline run --batch 10 --dry-run [--only-no-qr] [--with-brasilapi]
pnpm pipeline run --batch 10 [--only-no-qr] [--budget 3.00] [--max-llm 30]
pnpm pipeline run --images batches/batch3.txt [--dry-run]     # chosen images, one per line
pnpm pipeline run --batch 10 --prioritize-non-supermarket     # CNAE outside 4711/4712 first
pnpm pipeline export              # out/invoices.csv, items.csv, grouped_items.csv, invoices.xlsx
pnpm pipeline services            # state -> Infosimples service / price / login
pnpm test
```

`--dry-run` goes up to the BrasilAPI step (cache only, unless `--with-brasilapi`) and never calls OpenAI or Infosimples.

## Layout

```
src/
  cli.ts                   run | import-legacy | export | services
  config.ts                paths, key rule, prices, intervals
  types.ts                 invoice schema (zod) and inferred types
  orchestrator/            runBatch: phase A (key) and phase B (BrasilAPI -> Infosimples)
    registerImages.ts  prepareKey.ts  checkBrasilApi.ts  prioritize.ts  queryInfosimples.ts  runBatch.ts
  steps/                   local logic, no network
    ingestion.ts  qr.ts  validateKey.ts  routing.ts  nfceServices.ts  normalize.ts
  services/                external vendors only
    openai.ts  brasilapi.ts  infosimples.ts  http.ts
  store/                   invoices.ts (data/invoices.json)  queriedKeys.ts (data/queried_keys.jsonl)
  export/exportInvoices.ts
  legacy/importLegacy.ts   reads the Python round files (their column names stay in Portuguese)
  summary/                 dry-run and batch reports, service stats, services table
test/                      vitest; fixtures/ has 3 real responses and 3 synthetic ones (see "_fixture")
batches/                   image lists for --images
data/  out/                generated
```

## Rules worth knowing

- Billed Infosimples codes (200, 606-608, 611, 612, 619, 620) are never repeated; only billed keys enter the dedup.
- A state service answering 609/617/618 (unbilled) falls back to `sefaz/nfce` once.
- 601/603 stop the batch; 606 blocks the rest of that state in the batch.
- Consumer data (`consumidor`, `destinatario`, `local_*`) is stripped before anything is saved.
- Report text is in Portuguese; code, files and data fields are in English.
