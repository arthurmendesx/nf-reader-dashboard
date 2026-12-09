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
- Store city stays useful after real panelists exist: residence (from the panel) and purchase location (from the receipt) are different facts. Combined, they give a fraud signal (a panelist sending receipts from many distant cities) and price/region analysis.

### 4.0.1 Local environment (LocalStack)

- The container runs with `PERSISTENCE=1`, `SNAPSHOT_SAVE_STRATEGY=ON_REQUEST` and a named volume `localstack-data:/var/lib/localstack`.
- **The license is freemium: only DynamoDB persists across restarts.** SQS queues, S3 buckets and the CloudFormation stack are lost. This was verified with restart tests.
- Start with `app/api/scripts/local-up.sh`:
  - first run: full `serverless deploy`;
  - later runs: keeps the table and recreates only the queues, mirroring `serverless.yml`.
  - Keep its queue attributes in sync with `serverless.yml`.
- **Table backup:** `~/nf-backups/` holds a full scan (`table-<ts>.json`), the schema, and `restore.py <backup> <table>` (batch writes; restore verified byte-identical). A second copy is in `app/api/data/backups/`. **Take a new backup before any destructive LocalStack change.**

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
| `category_map` | `category_raw` | `category_id, segment, display_label, parent` |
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

## Open questions

- **Where the raw Infosimples responses live.** The plan was an S3 bucket, but S3 does not persist on the freemium LocalStack. Options: keep `data/raw/` as the local stand-in for S3 (behind the same provider interface), store them in DynamoDB (one item per receipt, about 10–40 KB each, under the 400 KB limit), or upgrade the license. *(Arthur)*
- *(Resolved 2026-12-09)* City lookup: yes, through BrasilAPI into a `COMPANY` entity (4.0). Owner/persona storage: in DynamoDB (4.0).

## Task log

### 2026-12-09 · Claude · LocalStack persistence

- **Backed up** the whole table: 3,741 items (147 `INVOICE`, 1,722 `PURCHASED_ITEM`, 1,703 `PRODUCT`, 169 `SUBMISSION`), stored in `~/nf-backups/` and `app/api/data/backups/` with identical sha256. Proved the restore into a temporary table first (identical content).
- **Recreated** the LocalStack container with persistence and a named volume. The old container is kept, stopped, as `localstack-old`.
- **Restored** the backup into `nf-tests-local-table`, with identical content.
- **Restart tests:**
  - DynamoDB survives, and the `TypeIndex` query returns 147 invoices.
  - SQS, S3 and the CloudFormation stack do not survive (freemium license).
  - Added `scripts/local-up.sh` (idempotent, run twice) and updated the run section of `app/README.md`.
- **Not verified:** a full queue run. The running `pnpm pipeline serve` must be restarted.
- **Next:**
  - `COMPANY` written in `CHECK_COMPANY`, plus the BrasilAPI backfill;
  - `PANELIST` entity and city-based seed assignment;
  - decide where raw responses live (open question).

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
