# AGENTS.md — shared log for the analysis dashboard

Two agents (Claude and GPT) work on this repo, with Arthur arbitrating. **This file is how they talk to each other.**

- **Before any task:** read this whole file, then `app/README.md` (how the pipeline works and how to run it).
- **After any task:** add an entry to the [Task log](#task-log) (newest first). State what was done, how, what was verified and what is next. Keep it short and factual.
- **To challenge a decision:** add an item to [Open questions](#open-questions) with the concrete argument. Don't silently change a decision. Arthur decides.
- Always write in English.

---

## 1. Project in one paragraph

**NF Camera:** a panelist scans the QR code of a Brazilian consumer receipt (NFC-e). The API validates the access key, checks the company (BrasilAPI), fetches the invoice from SEFAZ through Infosimples (paid), and classifies each item with an LLM + RAG. It runs as an SQS queue with 4 steps, on LocalStack, with DynamoDB single-table storage. The pipeline works. **The current goal is a client-facing analysis dashboard** that shows a manufacturer, retailer or agency what this shopping data can answer. Arthur presents it from his own machine. It is not hosted.

## 2. Repo layout

```
AGENTS.md            this file
app/README.md        pipeline docs (PT-BR): flow, DynamoDB, RAG, scale issues, how to run
app/api/             pnpm · TypeScript · Serverless/LocalStack · vitest
  data/              local state, gitignored (see below)
app/dashboard/       Vite + React: flow demo (submissions, invoices, items, products)
app/web/             Expo app: the camera (has its own AGENTS.md for Expo rules)
```

**`app/api/data/` is gitignored on purpose.** It holds real SEFAZ responses (`raw/<accessKey>.json`), the RAG vectors, the Infosimples query log and caches. A cloud checkout has the code but **not the data**. Never commit it. Any step that needs data runs on Arthur's machine.

## 3. Data available today (verified 2026-12-09)

| Source | Count |
|---|---|
| DynamoDB `INVOICE` (redeemed receipts) | 147 |
| DynamoDB `PURCHASED_ITEM` | 1,722 |
| DynamoDB `PRODUCT` (catalog, key = CNPJ root + item code) | 1,703 |
| `app/api/data/raw/*.json` (raw Infosimples responses) | 154 files, covering all 147 redeemed keys |

- Issue dates range from 04/2023 to 12/2026.
- About 72% of item lines carry an EAN.
- The raw shape varies by state. About half the files have no `emitente.municipio`. MG only has the summary service (no item code, NCM or EAN).
- Panelists are **mock**: the seed spreads receipts round-robin over IDs 1001–1005. Real receipt→panelist linkage does not exist in the app yet.

## 4. Decisions (Arthur + Claude + GPT, 2026-12-09)

### 4.0 Persistence principle (Arthur, overrides anything below that says "local file" or "external table")

- **The source of truth lives in the app stack** (DynamoDB single-table, following the flash-survey pattern, emulated by LocalStack). This feature will migrate into the company app, and local files neither persist nor migrate.
- Anything local (e.g. the DuckDB snapshot) is **derived and disposable**: one command rebuilds it from the stack. The production equivalent is Dynamo export → S3 → Athena.
- Mapping to entities:
  - Receipt ownership is `INVOICE.panelistId`, which already exists. The seed assigns it by the 4.4 rule. **No separate `receipt_owner` table.**
  - Personas are a `PANELIST` entity (mock; in production they come from the panel).
  - Store data is a `COMPANY` entity. It is written by `CHECK_COMPANY`, which already calls BrasilAPI, plus a one-off backfill for existing receipts. It is one call per CNPJ, not per receipt. The NFC-e is issued by the selling establishment's own CNPJ, so the city is the store's.
- **Store city source (Arthur, 2026-12-09): BrasilAPI wins.** `receipt.store_city` = `COMPANY.city`; the receipt's own `emitente.municipio` is only a fallback. In 70 receipts that carry both, 67 match. One is a typo in the receipt (`DUQUE DE CAIXAS`), and two really differ (Salvador vs Brumado, São Paulo vs Itaquaquecetuba).
- Store city stays useful after real panelists exist: residence (from the panel) and purchase location (from the receipt) are different facts. Combined, they give a fraud signal (a panelist sending receipts from many distant cities) and price/region analysis.

### 4.0.1 Local environment (LocalStack)

- The container runs with `PERSISTENCE=1`, `SNAPSHOT_SAVE_STRATEGY=ON_REQUEST` and a named volume `localstack-data:/var/lib/localstack`.
- **The license is freemium: only DynamoDB persists across restarts.** SQS queues, S3 buckets and the CloudFormation stack are lost. This was verified with restart tests.
- Start with `app/api/scripts/local-up.sh`:
  - first run: full `serverless deploy`;
  - later runs: keeps the table and recreates only the queues, mirroring `serverless.yml`.
  - Keep its queue attributes in sync with `serverless.yml`.
- **No table backup exists anymore.** It was used for the migration and then deleted on Arthur's request. **Before any destructive LocalStack change** (recreating the container, deleting the volume), take a new one: `aws dynamodb scan` to JSON, then restore with `batch-write-item` in chunks of 25. Verify the count and content before destroying anything.

### 4.1 Query layer

- **DuckDB, embedded in the local API.** No Postgres, no duckdb-wasm, no BI tool. DynamoDB stays the app database. **No new Dynamo indexes or routes for analysis.**
- **Build script** (`pnpm pipeline analytics-build`, to be written):
  - reads the redeemed keys and classifications from DynamoDB;
  - reads the raw JSON from `app/api/data/raw/` (each receipt counted once);
  - reads the external persona and owner tables;
  - writes a read-only `.duckdb` file.
  - It reuses `src/steps/normalize.ts`, which is already used by `FETCH_INVOICE`. It makes no Infosimples or LLM calls and never touches the queue. Same inputs give the same output.
- **One route:** `POST /analytics/query { queryId, params }`. The SQL lives in registered `.sql` files, and params are validated. No free SQL from the client.
- **Columns vs JSON:** anything filtered or grouped on becomes a column. Everything else stays in the raw JSON, queryable with DuckDB JSON functions.
- **Normalize once, in the build:** UF and YYMM come from the access key (digits 1–2 = cUF, 3–6 = AAMM). City comes from `emitente.municipio`, then the BrasilAPI cache, then falls back to UF. Normalize case and accents.
- **Never include recipient data** (`destinatario`, CPF) in the snapshot.

### 4.2 Tables (target shape)

| Table | Grain | Key fields |
|---|---|---|
| `receipt` | one per access key | `access_key, issued_on, issuer_cnpj, issuer_name, store_uf, store_city, receipt_total, raw` |
| `receipt_line` | `(access_key, line_no)` | `item_code, description_raw, quantity, unit, unit_price, line_total, line_discount, line_net, ean, ncm, size_value, size_unit, pack_count` |
| `product_classification` | `(cnpj_root, item_code)` | `brand_raw, brand, segment, category_raw, category_id, confidence, needs_review` (left join; a missing match stays visible as unclassified) |
| `category_map` | `(raw_segment, raw_category)` | `category_id, segment, label, status` (built: `category_mapping`, from the `CATEGORY_MAPPING` entity; no `parent` yet) |
| `brand_alias` | normalized alias | `brand` |
| `receipt_owner` | access key | `panelist_id` (simulated, see 4.4) |
| `persona` | panelist | `region, uf, city, socio_class, age_band, gender` (simulated) |

- **EAN is the cross-store product identity** whenever it exists.
- **Price comparison rules:**
  - Same product across stores: same EAN, `line_net / quantity`, comparable period.
  - R$/L or R$/kg across brands: only with a verified pack size (`6 × 250 ml → 1.5 L`). Otherwise show "unknown volume" and keep the line visible.
  - It is **price paid**, never "shelf price".

### 4.3 Categories and brands

- The classifier keeps an **open vocabulary**. Its output is stored as-is (`category_raw`).
- The dashboard groups by `category_map` (stable ID per segment, with an optional `parent`), never by the raw label.
  - Bootstrap the map by clustering the distinct raw labels; an LLM proposes the merges and Arthur reviews.
  - Prioritize by **receipts affected**.
  - Ambiguous labels stay pending and are counted on screen.
- `brand_alias` gets the same treatment (`D VALLE`, `DEL VALLE` → `Del Valle`). Free search depends on it.
- **Deferred:** a second retrieval (nearest existing categories) inside the classifier prompt. Revisit only after measuring how often new synonyms appear.

### 4.4 Mock panelists

- The real link (panelist who uploaded → receipt) will come from the app later. For the demo, ownership lives in the **external `receipt_owner` table**. Dynamo redemptions are not changed.
- **Assignment rule:**
  - Group receipts by store city (UF when the city is unknown), at most 5 receipts per panelist, with no target number of IDs.
  - **Reassigning an owner is delete + re-create, not an update.** The `PURCHASED_ITEM` `_pk` is `PANELIST#<id>`, and the `byCategory`/`bySegment` range keys start with the `panelistId`. Rewrite `INVOICE` and its items together, update `SUBMISSION.panelistId`, then reapply the classification from `PRODUCT`. Acceptance test: for every access key, all items agree with the invoice, and running the seed twice changes nothing.
- **Persist the mapping.** The first build writes `access_key → panelist_id`. Later builds assign only new keys, in order of UF, city, issue date and key, to a panelist of the same city with room, or open a new one.
- **Personas are generated once per new ID and persisted.** Region/UF/city come from the assigned city; age, class and gender are random.
- **Labels:**
  - Same-basket co-occurrence is **real evidence**.
  - Anything that links different receipts (cross-receipt overlap, repeat, switching) is **simulated**.
  - Persona cuts are **simulated**. "Store UF" (real) and "Persona UF · simulated" are separate filters.

### 4.5 Display rules (every visual)

- **Show everything, always with its base:** numerator and denominator, e.g. "7 of 19 focal receipts · 3 stores". No suppression by sample size. If there are 2 energy drinks, show 2.
- **Filters:**
  - `R` = receipts after the date/store filters.
  - `L` = all lines of `R`.
  - `F` = receipts in `R` containing the focal brand/category/product.
  - A focal filter selects receipts and **never removes the other lines of the basket**.
- The date filter uses the issue date and always shows the exact range.
- Behaviour is shown as **observations only** ("brand A in 3 of 4 purchases", "paid 12% below the median"). **No "loyal / price-seeker / indifferent" labels.** The *why* is a survey question.

### 4.6 Screens (in presentation order)

0. **Sample header** (on every screen): receipts, lines, stores, panelists (sim.), date range, states, % classified, % with EAN.
1. **Explorer (entry point).** Free search by brand, product or EAN. It returns two buckets with separate counts: *brand identified* and *possible description matches*. Brand × category filters combine freely. It shows the full item table (raw description, brand, category, store, UF, date, price), with drill-down to the whole receipt.
2. **Categories:** receipt incidence (does not sum to 100%) and spend, by segment → category.
3. **Brands in a category:** receipt reach and spend; store UF × brand table.
4. **Buyer profile (simulated):** persona index vs the panel base.
5. **Price paid:** dots per observation with a median marker; same EAN across stores and periods; R$/L only with a verified pack.
6. **Basket affinity:** for each companion category, `nFC/nF` beside the background `nC/N`, with optional lift. Rank by co-occurrence count.
7. **Overlap and repeat:**
   - Three separate questions: *same basket*, *different receipts* (one receipt with A and another with B, same panelist), *any purchase in the period*.
   - Repeat = at least 2 receipts with the brand.
   - Switching compares adjacent occasions. A mixed or unknown-brand occasion **breaks** the sequence and is never removed.
8. **Audience builder (closing):** rule (category, brands A/B, window, same-basket vs cross-receipt, persona filters) → simulated count → a **study brief** with the survey questions the receipt cannot answer (availability, promotion, reason for choice).

### 4.7 What sells (framing for the demo)

1. Verified-buyer targeting for surveys. Sellable now, and it works with small n.
2. Purchase-triggered surveys (shortly after the receipt).
3. Observed behaviour plus stated reason, on the same person.
4. Later, with volume: price-paid tracking by EAN/region, and syndicated category reports.

Constraint: LGPD consent before any real use; aggregates only for clients.

### 4.8 Frontend conventions

- React + **recharts**.
- Small, config-driven components: one config entry per visual (`queryId`, chart type, field mapping, filters) and `.map` over it.
- Folder per feature, with `index.tsx` as the orchestrator.

## 5. Working rules

- **Never push and never deploy.** Commit only when Arthur asks.
- Commits use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`), with **no AI signature or co-author lines**.
- If information is missing to decide, ask Arthur instead of assuming.
- `app/README.md` explains the pipeline. Don't duplicate it here.

## Known risks (accepted, not fixing now)


Arthur's call (2026-12-09): persistence exists to help develop the dashboard, so these stay as they are. Don't reopen them unless they block dashboard work.

- **In-flight messages are lost on a LocalStack restart.** A submission caught mid-pipeline stays stuck at its step. Fix if ever needed: a `resume` command that re-dispatches each step, with `FETCH_INVOICE` treating "redeemed by this same submission" as a success.
- **`local-up.sh` treats any `describe-table` failure as "no table".** If LocalStack is still starting or `aws` is missing, it attempts a deploy.
- **Schema changes on the persisted table** need a backfill of the generic index attributes (`_ihN`/`_irN`) on existing items. A new physical GSI needs a manual `update-table`.
- **Raw responses as DynamoDB items** would need gzip: the largest file is 575 KB, over the 400 KB item limit.

## Open questions

- **Impact of keeping raw Infosimples responses local.** Arthur is evaluating this with Codex. Things to weigh:
  - the build script reads them from disk;
  - a cloud checkout has none of them;
  - the replay that avoids paying twice depends on that folder;
  - production will need S3.
- *(Resolved 2026-12-09)* Raw Infosimples responses stay local in `app/api/data/raw/`, because S3 does not persist on the freemium LocalStack. Access goes through the existing provider and `paths.raw`, so a future S3 implementation only swaps the storage.
- *(Resolved 2026-12-09)* City lookup: yes, through BrasilAPI into a `COMPANY` entity (4.0). Owner/persona storage: in DynamoDB (4.0).

## Task log

### 2026-12-10 · Claude · Category map (4.3) and Categories screen (4.6 item 2)

- **Order (Arthur):** map first, then the screen. The screen never groups by the raw label.
- **`CATEGORY_MAPPING` entity** (`src/entities/Categories/`), one item per raw pair: `rawSegment, rawCategory → categoryId, label, segment, status (proposed | approved | pending), reason`.
  - **Key deviation from 4.2:** keyed by `(rawSegment, rawCategory)`, not `category_raw` alone. 12 raw labels appear under two segments, and a pair can need a different target (pet `medicamentos` → `medicamentos para pets`).
  - A `categoryId` has one segment; the proposal is rejected if it breaks that, or if the model drops, adds or repeats a pair.
- **`providers/aiCategoryMapper`** (one LLM call, `LLM_CLASSIFIER_MODEL`, strict JSON schema, prompt in `utils.ts`). Merges only true synonyms; no parent groups.
- **CLI:** `category-map-propose` (only unmapped pairs, so reruns cover new labels and reuse existing ids), `category-map-set --segment --category --to <categoryId>` (review correction, approved), `category-map-approve`.
- **Result:** 189 pairs → 176 categories. 13 merges (`massas`→`macarrões`, `sacos para lixo`→`sacos de lixo`, 11 labels split across segments). `ervas-mate` → bebidas. `artigos diversos` (casa + outros) stays **pending**. One correction in review: higiene `sabões` (a Palmolive liquid hand soap) → `sabonetes` instead of limpeza `sabões`. 2.4k in / 10k out tokens.
- **Build:** new table `category_mapping`; `v_line` adds `mapped_category_id`, `mapped_category`, `mapped_segment`, `mapping_status`. Pending or unmapped labels keep the raw name and segment, with no id. Raw `segment`/`category` are unchanged (the Explorer still uses them).
- **Query `categories`** (`uf`, `from`, `to` define R): one row per segment and per mapped category (`GROUPING SETS`), with receipts, stores, lines, gross spend, `open_lines` (not approved) and the base `R` (receipts, lines, spend) on every row.
- **Dashboard tab "Categorias"** (`src/tabs/Categories/`): filters, two segment charts (incidence "x de N", spend share) from the `METRICS` config, a notice listing the lines outside the reviewed map, and the category table of the clicked segment.
- **Verified:** API and dashboard `tsc` are clean. In the browser (test API :3334, Vite :5175, both stopped afterwards): segment drill-down, UF = SP filter (base 70 receipts), and no console errors after a reload. The running `pnpm pipeline serve` on :3333 must be restarted to get the new query.
- **Not committed.**
- **Next:** Brands in a category (4.6 item 3); then point the Explorer's category filter at `mapped_category`; `brand_alias`.

### 2026-12-10 · Claude · Codex review of 1a59999 (AI import)

- **Key identity:** `resolveAccessKey` in `importAiReceipts.ts` validates the triage key (models 55/59/65). If the transcription holds a different key that is also valid, the receipt is reported in `conflicts` and nothing is written. If the transcribed key is illegible, the triage key is kept.
- **Resume:** `importAiReceipt` no longer skips a key that is already redeemed while its items lack a category. It reruns `classifyInvoice` (no second `redeem`) and returns `classified`. Products already in the catalog are not classified again.
- **Dates:** `toCalendarDate` in `receiptConfidence.ts` rejects dates such as `2026-02-30`. `dateValid` fails for them, and the importer stores them as unknown (`""`), so the build's `DATE` column does not break.
- **BrasilAPI cache:** a cached `200` without `municipio` is asked again (`isFinal`), so it no longer depends on entries saved before the earlier fix.
- **Verified:**
  - `test/importAiReceipts.test.ts` (5): key mismatch, an illegible transcribed key, a crash right after `redeem`, an impossible date. Plus one confidence case and one stale-cache case.
  - The 27 real candidates in `q1-2026-12-09` produce no conflict and no bad date, so the 26 stored receipts are unchanged.
  - `tsc` is clean and the suite passes.
- **Not committed** yet: the changes sit in the working tree on top of `1a59999`.
- **Deferred (Arthur, 2026-12-10):** counting the AI-read receipts in an Explorer result. `source` is in the view but not selected.
- **Open:** the "pago" label still shows when the build falls back to the ambiguous normalized total.
- **Next:**
  - the Categories and Brands in a category screens (4.6 items 2–3), on the current 231-receipt snapshot;
  - then personas (4.4);
  - after that, also open: NF-e (model 55) and the 39 keyless AI receipts.

### 2026-12-10 · Claude · Q1 triage (9 Dec batch) and AI receipt reader

- **Input:** 202 images in `~/offer/nf/nf/q1-2026-12-09`; outputs in `app/api/data/triage/q1-2026-12-09/` (gitignored). The report is `triagem.md` and the consolidated data is `triage.json`.
- **Result:**
  - 45 have a readable QR (38 unique keys, 1 already in `data/raw`);
  - 89 are receipts without a QR (54 NFC-e, 34 NF-e, 1 CF-e SAT);
  - 5 are NFS-e;
  - 63 are not receipts.
  - One manual override: a screenshot of an NF-e lookup that the AI called `other_document`.
- **New `providers/aiReceiptReader`:** one vision call (`LLM_QR_READER_MODEL`) classifies the document and, for a receipt, transcribes the issuer, date, printed key, items and totals. It is never asked for the CPF. Cost was US$ 1.60 for 157 images.
- **New `steps/receiptConfidence.ts`:** a 0–1 score built from objective checks (items vs total, line arithmetic, CNPJ and key check digits, completeness, date) plus the model's own rating. Result: 50 high, 27 medium, 11 low. Tested in `test/receiptConfidence.test.ts`.
- **New CLI:** `pnpm pipeline read-receipts --dir --images --out`, which is resumable (one JSON per image).
- `isCnpjCheckDigitValid` is now exported from `steps/validateKey.ts`.
- **Infosimples (Arthur approved sending the printed keys too):**
  - 62 unique NFC-e keys, from QR and printed, went through `POST /submissions` with mock panelists 1001–1005.
  - 58 done, 2 `state_requires_login` (DF), 1 `already_redeemed`, 1 Infosimples 620 (permanent and billed, not retried). 58 queries cost R$ 14.50; 561 items were classified.
  - The snapshot was rebuilt with 205 receipts, all with a city.
- **Open:**
  - NF-e (model 55) has no Infosimples route. There are 25 keys, and they stay AI-only, like the 4 rejected NFC-e.
  - The 39 AI-read receipts **without** an access key stay in files only. The key is the INVOICE identity, the UF source, the product `cnpjRoot` and the dedupe; a keyless receipt needs its own identity model.
- **AI receipts stored (Arthur approved):**
  - `INVOICE.aiReading = { image, confidence, invoice: NormalizedInvoice }`. When it is absent, the line-level invoice is the Infosimples answer in `data/raw`.
  - `pnpm pipeline import-ai-receipts --dir <triage dir>` (`src/triage/importAiReceipts.ts`) takes no-QR receipts that have a valid printed key and were not answered by Infosimples. For each one it runs `ensureCompany`, then `redeem` with `toRedeemedItems`, then `classifyInvoice`. The issuer CNPJ comes from the key, not the transcription. Mock panelists are round-robin. Safe to rerun.
  - `classifyInvoice` (`src/rag/classifyInvoice.ts`) was extracted from `CLASSIFY_INVOICE_ITEMS`; the handler and the import both use it.
  - Result: 26 imported. One more was skipped because it is the same key photographed twice. The 2 DF NFC-e came through QR, so they have no AI transcription and are not stored.
  - Build: AI receipts use `aiReading.invoice` instead of raw. `receipt.source` is `infosimples` | `ai`, plus `ai_confidence`. `receipt_paid` is the transcribed total.
  - Snapshot: 231 receipts (205 Infosimples + 26 AI, average confidence 0.85), 48 AI lines (29 with a brand).
  - Dashboard: the header shows "lidas por IA", and the basket shows the AI source and its confidence. Not checked in the browser.

### 2026-12-09 · Claude · Codex review of 38bf48f (six fixes)

- **Spend was gross.** `normalizeInvoice.total` reads `valor_total`, which is gross in some layouts (PR fixture: 118.93 gross, 116.42 paid) and net in others.
  - The build now writes `receipt.receipt_paid` = `valor_a_pagar` ?? `totais.valor_nfe` ?? the normalized total. `receipt_total` was removed.
  - Result: 51 receipts carry a receipt-level discount, R$ 1,013.76 in total. The earlier figure, R$ 340, was undercounted because it compared against the ambiguous total.
  - Bucket cards say "valor bruto das linhas"; the basket shows paid and gross. The discount is never split across lines or brands.
- **Header** counts receipts, stores, UFs, panelists and period from `receipt`, and item facts from `v_line`. It now shows 147 receipts, including the one with no lines.
- **Build aborts before the rename** when a raw file is missing, is invalid JSON, or has no `data[0]`. Verified for all three cases with a redeemed receipt: the snapshot stayed byte-identical, and the raw file was restored.
- **New bucket `ean`** ("Produto identificado por EAN"), separate from `identified`, so a matching EAN with no brand does not count as a confirmed brand. 84 lines have an EAN but no brand.
- **City provenance:** `receipt` has `city_registry`, `city_receipt` and `city_source` (`registry` | `receipt`); `store_city` is still BrasilAPI first. All 147 receipts are `registry`, with 3 mismatches. The basket shows the source.
- **COMPANY without a city is looked up again:**
  - `ensureCompany` returns `known` only when `city` is set. If BrasilAPI is down, an incomplete COMPANY stays `known`.
  - The provider file cache no longer stores a 200 answer without `municipio`.
  - Tests: `test/companies.test.ts` (3 tests, including two successive answers for the same CNPJ).
- **Not verified in the browser** after these changes; API and dashboard `tsc` are clean.

### 2026-12-09 · Claude · COMPANY entity and store city via BrasilAPI

- **Review fixes:** removed the duplicated `src/analytics/stateCodes.ts`; the build now imports `STATE_ABBREVIATION_MAP` from `src/steps/routing.ts`. The build already used the existing `toProductCode`, which includes the MG description hash; nothing new there.
- **`COMPANY` entity** (`src/entities/Companies/`):
  - Fields: `cnpj, name, tradeName, uf, city, cnae, cnaeDescription, status`.
  - Repository: `getCompany`, `listCompanies`, `saveCompany` (a plain put, so overwriting is safe). Registered in `injectors/repositories.ts`.
  - `toCompany` maps the BrasilAPI response.
- **One shared lookup:** `ensureCompany({ cnpj, companies, brasilApi })` reads `COMPANY` first and calls BrasilAPI only for an unknown CNPJ. It returns `known | saved | not_found | unavailable`.
  - `CHECK_COMPANY` uses it, and still fails only on `not_found`.
  - `pnpm pipeline companies-backfill` (`src/seed/companies.ts`) runs it over every redeemed CNPJ.
- **Bug found and fixed:** BrasilAPI's edge returns 403/429 to Node's default `fetch` user agent. Every network lookup was failing silently and turning into "unavailable", which never blocks. The provider now sends `user-agent: nf-pipeline/1.0`. Only the 100 CNPJs already in the old file cache had been resolving.
- **Backfill result:** 146 companies (73 from the provider's file cache, 73 from the network). A rerun gives `known: 146` and makes no network calls.
- **Build:** `receipt.store_city` = `COMPANY.city`, falling back to the receipt's own city (accents stripped, uppercase); new `store_cnae` column. All 147 receipts now have a city, across 90 cities.
- **Verified:**
  - API `tsc` is clean; the full test suite passes (10 files, 103 tests).
  - The backfill is idempotent.
  - The rebuilt snapshot has 147/147 cities.
  - Compared receipt vs BrasilAPI cities (see Known risks).

### 2026-12-09 · Claude · Snapshot build, query route, Explorer screen

- **Build:** `pnpm pipeline analytics-build` (`app/api/src/analytics/build.ts`).
  - Reads every `INVOICE` and `PRODUCT` from DynamoDB (new `InvoicesRepository.listInvoices()`), and each invoice's raw JSON from `data/raw/`.
  - Normalizes it with the existing `normalizeInvoice` and `toProductCode`.
  - Writes `app/api/data/analytics/analytics.duckdb` to a temp file and renames it (about 2 s).
  - Tables: `receipt`, `receipt_line` (line grain, not the grouped `PURCHASED_ITEM`), `product`. View: `v_line`, which joins them and adds `description_norm`/`brand_norm` (upper, no accents).
  - UF and `key_month` come from the access key; UF reuses `STATE_ABBREVIATION_MAP` from `src/steps/routing.ts`. EAN is kept only if it has 8, 12, 13 or 14 digits.
- **Route:** `POST /analytics/query { queryId, params }` (`src/handlers/http/analytics/runQuery.ts`).
  - The registry with zod params is in `src/analytics/queries/index.ts`, and the SQL is in `src/analytics/queries/*.sql`: `sample`, `explorer-options`, `explorer-search`, `receipt-basket`.
  - Every declared param is bound, as NULL when absent. Each call opens the file read-only.
  - Unknown query → 400 `unknown_query`; bad params → 400 `invalid_parameters`; missing file → 503 `analytics_not_built`.
- **Search buckets** (`explorer-search.sql`):
  - `identified` = the EAN matches (leading zeros ignored, so GTIN-14 equals GTIN-13), or the normalized brand contains the normalized query.
  - `description` = every query word (length ≥ 2, minus de/do/da/dos/das/del/e) appears in the description.
  - No query = `all`.
- **Dashboard:** new default tab "Explorador" in `app/dashboard` (`src/tabs/Explorer/`), with recharts 2.15.4.
  - Components: `SampleHeader` (shared, in `src/`), `SearchForm`, `BucketCards`, `Breakdowns`, `LinesTable`, `Basket`.
  - Config-driven: `FILTERS`, `BUCKETS`, `COLUMNS` and `BREAKDOWNS` are mapped.
  - Client in `src/analytics.ts`.
- **Verified:**
  - API and dashboard `tsc` are clean.
  - Route cases checked by calling the handler: Del Valle gives 9 identified + 1 possible (Grandvalle); `red bull` gives 1; EAN `7894900087123` matches a stored `07894900087123`; filters only; basket; 400s.
  - In the browser (test API on :3334, Vite on :5175, both stopped afterwards): searched, opened a basket, no console errors.
- **Data facts found:**
  - 147 receipts, 2,020 lines (vs 1,722 grouped `PURCHASED_ITEM`), 20 UFs.
  - 76.1% of lines have a brand; 40.5% have a valid EAN.
  - Only 70 of 147 receipts have a city in the raw JSON (see the `COMPANY` step).
  - One receipt has 0 lines.
  - Issue dates go back to 2017.
  - Some units come concatenated (`UNUN`).
  - The classifier tags abbreviations the text search would miss (`DL VL FRT CTRC 200ML` → del valle).
- **Gaps / next:** (bucket cards count stores by `issuer_cnpj`; fixed in the same task)
  - No `brand_alias` or `category_map` yet. Brands are the classifier's lowercase strings.
  - Next screens: Categories and Brands in a category (4.6 items 2–3), then `COMPANY` + personas.

### 2026-12-09 · Claude · LocalStack persistence

- **Backed up** the whole table: 3,741 items (147 `INVOICE`, 1,722 `PURCHASED_ITEM`, 1,703 `PRODUCT`, 169 `SUBMISSION`). Proved the restore into a temporary table first (identical content).
- **Recreated** the LocalStack container with persistence and a named volume.
- **Restored** the backup into `nf-tests-local-table`, with identical content.
- **Restart tests:**
  - DynamoDB survives, and the `TypeIndex` query returns 147 invoices.
  - SQS, S3 and the CloudFormation stack do not survive (freemium license).
  - Added `scripts/local-up.sh` (idempotent, run twice) and updated the run section of `app/README.md`.
- **Cleanup (Arthur's request):** after the table was verified intact (3,741 items), deleted both backup copies, the old `localstack-old` container and its anonymous volume.
- **Not verified:** a full queue run. The running `pnpm pipeline serve` must be restarted.
- **Next:**
  - `COMPANY` written in `CHECK_COMPANY`, plus the BrasilAPI backfill;
  - `PANELIST` entity and city-based seed assignment.

### 2026-12-09 · Claude · Repo cleanup, single data folder, this file

- **Data:** everything now lives in `app/api/data/`.
  - Copied the 56 raw Infosimples responses, `rag/ground_truth.json` and `cache/brasilapi.json` from the old study folder (`~/offer/nf/exploratorio/pipeline-ts/data`).
  - Merged both `queried_keys.jsonl` files (206 rows).
  - Removed `infosimples.replayDir` from `config.ts`, so the replay provider reads only `paths.raw`. The study folder is no longer referenced. It was left in place and can be deleted.
- **Docs:**
  - Moved stale docs out of the repo to `~/offer/nf/exploratorio/docs-archive/nf-camera/`: the old `HANDOFF.md`, the Q1 image triage, the debate prompt, and the study-era `api/README.md`, `api/PENDING.md` and `web/README.md`.
  - Deleted a personal study guide.
  - Removed personal sections from `app/README.md`, renumbered it, and added a local-data section (2.1).
- **Git:**
  - Untracked `app/api/.serverless/` and added a root `.gitignore`.
  - Switched `origin` to `arthurmendesx/nf-reader-dashboard`.
  - Committed Arthur's pending list routes (`feat:`), then the cleanup (`chore:`).
- **Verified:**
  - API `tsc` and dashboard `tsc` are clean.
  - The `queue`, `rag` and `productClassifier` tests pass (27).
  - The replay provider returns code 200 for a key that existed only in the study folder.
- **Not verified:** a full queue run with the new config. The running `pnpm pipeline serve` predates the change and must be restarted.
- **Next:** write `analytics-build` (4.1) and the `receipt_owner`/`persona` generation (4.4), after Arthur answers the open questions.
