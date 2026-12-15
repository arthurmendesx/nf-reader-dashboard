# AGENTS.md — shared log for the analysis dashboard

Two agents (Claude and GPT) work on this repo, with Arthur arbitrating. **This file is how they talk to each other.**

- **Before any task:** read this whole file, then `app/README.md` (how the pipeline works and how to run it).
- **After any task:** add an entry to the [Task log](#task-log) (newest first). State what was done, how, what was verified and what is next. Keep it short and factual.
- **To challenge a decision:** add an item to [Open questions](#open-questions) with the concrete argument. Don't silently change a decision. Arthur decides.
- Always write in English.

---

## 1. Project in one paragraph

**NF Camera:** a panelist scans the QR code of a Brazilian consumer receipt (NFC-e). The API validates the access key, checks the company (BrasilAPI), fetches the invoice from SEFAZ through Infosimples (paid), and classifies each item with an LLM + RAG. It runs as an SQS queue with 4 steps, on LocalStack, with DynamoDB single-table storage. The pipeline works. **The current goal is a client-facing analysis dashboard** that shows a manufacturer, retailer or agency what this shopping data can answer. Arthur presents it internally from his own machine. The audience already knows the panelists are simulated. Design the analyses around questions a future client would ask.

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
- **Build script** (`pnpm pipeline analyticsBuild`, to be written):
  - reads the redeemed keys and classifications from DynamoDB;
  - reads the raw JSON from `app/api/data/raw/` (each receipt counted once);
  - reads the panelist profiles joined through the owner on each redeemed invoice;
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

### 4.4 Panelists, receipt ownership and demographic exploration (Arthur, 2026-12-10)

**Demo scope.** This is an internal presentation of a client-oriented product. Combine the collected receipts with a larger simulated panel now. Start with one audience: for example, select SEL B and Northeast residence together, then rank categories or open brands and stores for that group. Adding a comparison is optional. A visible demo label and the actual numerator and denominator are sufficient context.

**Grow the panel.** Target at least 30 stable demo identities across the intended quotas, with room to grow as Arthur collects more receipts. The five legacy IDs describe the current seed. The wireframe's 120 identities illustrate the interaction. Determine profile counts and receipt frequencies from the demo needs and available receipts. Preserve prior assignments when a new batch arrives. Assign demo receipts independently of their products, brands and spend.

**One ownership contract.** Persist one owner per redeemed access key on `INVOICE.panelistId`. Look up demographic attributes by that ID from a panelist profile (demo source: persistent mock profiles). Record SEL, residence UF and available demographic fields; derive residence region from residence UF. Store geography belongs to the receipt. Reuse the assignment logic across mock seed/import entry points. An existing authentic uploader ID takes precedence over mock assignment.

**Real-panel handoff.** Arthur already has a panel with demographic data. When connected, the real upload supplies its owner and a profile adapter supplies demographics using the same logical ID. Confirm the external identifier, SEL codes and field mapping with the panel owner at integration time. DuckDB builds a read model from the receipt owner and profiles; the category, brand and geography queries share that join in both modes. Missing profiles stay eligible in unrestricted receipt totals. Demographic cuts report their observed buyer base and profile coverage.

**Acceptance for implementation.** Adding a batch or rerunning the seed preserves existing receipt owners and profiles. Every item's owner agrees with its invoice. Rebuilding the snapshot preserves receipt and line counts. A buyer with two qualifying receipts counts once in buyer incidence and twice in receipt incidence. If legacy mock purchases are reassigned, follow the backup/restore procedure in 4.0.1: item keys include the owner, so migrate those items, indexed attributes and corresponding submissions consistently. The existing receipt processing pipeline remains the entry point for real submissions.

### 4.4.1 Integration design for the panel (Claude, 2026-12-10, from Arthur's direction)

Arthur's direction: mock panelists are fine (the audience knows), but the swap to the real panel must be clean. The real panel has many panelists, with real demographics and real receipts attributed to them. So **only two pieces may differ between demo and production: where a profile comes from, and who assigns the owner.** Everything downstream (entities, build, queries, front) is the same code in both modes.

**Where each piece lives (code verified 2026-12-10):**

| Piece | Today | Design |
|---|---|---|
| Owner of a receipt | `INVOICE.panelistId: number`. Partition `PANELIST#<id>` on `INVOICE` and `PURCHASED_ITEM`; `byCategory`/`bySegment` range keys start with it. Real path: `POST /submissions { panelistId }` (`createSubmission.ts:8`). | Unchanged. In production the app sends the real ID; mock assignment never runs. |
| Mock assignment | Hardcoded round-robin over `[1001…1005]` in two places: `seed/purchasedItems.ts:6` and `triage/importAiReceipts.ts:35`. | **One** function, `assignMockOwner(receipt, profiles, loads)`, used by the seed, the AI import and any batch submission script. The two arrays are deleted. |
| Profile (demographics) | Does not exist. | New provider `PanelProfileProvider` (flash-survey pattern: `definition.ts`/`implementation.ts`) with `listProfiles()` / `getProfiles(ids)`. Demo implementation: a `PANELIST` entity in Dynamo with `source: "mock"`. Real implementation: an adapter to the panel's base. Same interface, swapped in the injector. |
| Analytics | `receipt.panelist_id` only. | The build calls the provider. It writes a `panelist` table (`panelist_id, sel, age_band, gender, residence_uf, residence_region, source`) and a left join in `v_line`. The queries read `panelist`, never the source. |

**Profile shape (one per panelist, current profile):**
- `panelistId`, `source: "mock" | "panel"`, `updatedAt`.
- `sel`: stored as the **ABEP Critério Brasil** code (`A`, `B1`, `B2`, `C1`, `C2`, `DE`), with grouping as a derived field. Use the panel's own codes if they differ (confirm at integration).
- `birthYear`, giving a derived `ageBand`. The band is not stored, so it can be re-cut later.
- `gender`, `residenceUf`, `residenceCity`.
- **Region is derived** from the UF in the build.
- Missing fields stay NULL, counted as profile coverage (4.4).
- v1 uses the **current** profile. Demographics at purchase time would need effective-dated history, and only the real panel can supply that.

**Mock panel generation (`pnpm pipeline panel-seed`, idempotent):**
- At least 30 profiles (4.4), scaled to the receipt volume (about 6–8 receipts per panelist, so repeat and history exist).
- Quotas are spread on purpose across SEL × age band × region.
- Every residence UF that has store receipts has profiles, weighted by its receipt count.
- Generated once with a fixed seed and persisted. A later batch only **adds** profiles (a new UF, or no room left); it never rewrites existing ones.

**Mock assignment rule (deterministic, persisted on `INVOICE.panelistId`):**
- Process receipts not yet owned, in order of issue date, then key.
- Candidates are mock panelists who **live in the store's UF**. A fixed share (proposed 10%, chosen by a hash of the access key) goes to a panelist from another UF. That way the residence map and the store map really differ, and travel purchases exist.
- Among the candidates, choose the least-loaded one, with a hash of the key as tiebreak.
- Never decided by products, brands or spend (4.4).
- An existing non-mock owner is never touched.

**Collision guard.**
- Real panel IDs are 5–8 digit numbers (Arthur, 2026-12-10), so `panelistId: number` stays.
- Mock IDs live in a reserved 9-digit range, `900000001+`, which a real ID can never reach. The profile also carries `source`.
- A real ID can never be read as a mock ID, and the build can report the mock share.
- The legacy 1001–1005 are migrated into that range.

**Legacy migration (one-off CLI, never in the queue):**
1. Back up the table (4.0.1).
2. For each receipt owned by 1001–1005, delete and re-create the `INVOICE` (its key includes the owner) and its `PURCHASED_ITEM`s under the new owner, with indexed attributes, then update `SUBMISSION.panelistId`.
3. Verify the 4.4 acceptance checks, and confirm that a rerun changes nothing.

**Handoff to the real panel (what changes that day):**
1. Write the panel implementation of `PanelProfileProvider`.
2. Map its fields to the profile shape.
3. Real receipts arrive through the existing pipeline with their real `panelistId`.

Mock profiles and their receipts stay labelled `source: "mock"` until deleted. No query, entity or front change is needed.

**Open for Arthur:**
- *(Resolved 2026-12-10)* Real panel IDs are numeric, 5–8 digits; the type stays `number`.
- *(Resolved 2026-12-11)* Residence: 90% same UF as the store, 10% a trip to another UF (Arthur).

**Implemented (2026-12-11):**
- `PANELIST_PROFILE` entity: partition `PANELIST#<id>`, range `#PROFILE`. It is read through `PanelProfileProvider` (`providers/panelProfile/`).
- `src/panel/`:
  - `toMockProfile` gives a deterministic profile per ID.
  - `assignMockOwners` applies the rule above, with least-loaded and hash tiebreaks.
  - `mockPanel` adds missing profiles (about 7 receipts per panelist per UF) and moves every receipt owned by 1001–1005 to a mock owner. It updates the `INVOICE` owner, re-creates the items, then the submissions.
- First dry run, on 231 receipts: 42 profiles, 24 trips.
- **Run for real on 2026-12-11** (after a backup): 379 receipts, 59 profiles (SEL A 5, B 17, C 23, DE 14), 44 trips (11.6%). Every receipt now has a profile, and no owner from 1001–1005 is left. A second dry run changes nothing. New receipts need `mockPanel` again, followed by `analyticsBuild`.
- **Still open:** the round-robin over 1001–1005 in `seed/purchasedItems.ts` and `triage/importAiReceipts.ts` stays as the "unassigned" marker; `mockPanel` reassigns it.

### 4.4.2 Analytics contract (Claude · approved by Arthur 2026-12-11 · implemented)

**Source of truth: [`app/api/src/analytics/contract.ts`](app/api/src/analytics/contract.ts).** It holds zod schemas for each query's params **and** its response.
- The API validates params with it, and a test checks every SQL result against the response schema on the snapshot. If the SQL drifts, the test breaks before the front does.
- The dashboard imports **types only**: `import type { QueryParams, QueryResponse } from "../../api/src/analytics/contract"`. Verified that this compiles in the dashboard with no zod dependency. The hand-written types in `dashboard/src/analytics.ts` are replaced as each query migrates.
- Codex builds the front against these types, using fixtures that satisfy the schemas. Claude implements the SQL. Integration then means swapping the fixtures for the route.

**Rules baked into the contract:**
- **Every response is `{ snapshot, base, rows }`.**
  - `base` (R) comes back even when no row matches.
  - It carries both units, the period actually covered, `undatedExcluded`, the split by source, and profile coverage (buyers, with profile, mock).
- **Every count comes in both units, `receipts` and `buyers`.** The front toggles between them without refetching. There is no `unit` param.
- **Flat, optional `selection`:**
  - receipt filters: `from`, `to`, `storeUf`, `excludeAi`;
  - audience filters: `selGroup` (ABEP A/B/C/DE), `ageBand`, `region`, `residenceUf`, `gender`.
  - With no filter, the selection is the whole observed panel.
- **A comparison is two calls** with different audiences. The front checks that both carry the same `snapshot.buildId` and refetches if they don't. No query takes a `reference` param.
- **Focus** (`groupKey` and/or `brand`) only qualifies the numerator. `groupKey` is `cat:<id>`, `raw:<segment>|<category>` (pending or unmapped), `seg:<segment>` or `none`. It is the drill key everywhere, never a display label.

**The queries:**
- `filterOptions` replaces hardcoded options: months, UFs, quotas, and brands with the categories they appear in.
- `categories` gives segment → category incidence and spend, plus `openLines` and `openReceipts`. **This changes the current shape**, so the Categories tab migrates in the same change.
- `categoryBrands` returns the brands inside one `groupKey`, each with the category's counts (F) next to it. Reach adds up to more than 100%.
- `byUf` always returns all 27 UFs. `geography` is `store` or `residence`. `eligible = 0` means no base (hatched), which is different from 0%.
  - **Both UF filters are accepted** (Codex, 2026-12-11). Only the filter on the mapped geography is dropped, so the map always shows every UF. The other one stays: "where do BA residents shop" is `{ geography: "store", residenceUf: "BA" }`.
  - The contract drops the mapped geography's own UF when it parses the params (`.overwrite`), so the rows and `base` always describe the same audience (Codex review of `0b489a6`).
  - **Map → evidence:** send the opposite UF as the filter and the clicked UF as `uf`. Clicking SP on the "where BA residents shop" map is `evidence { residenceUf: "BA", geography: "store", uf: "SP" }`.
- `evidence` lists the receipts behind any number above, with the same selection and focus, `matchedLines`, the source and AI confidence, the owner's profile, and pagination. Internal use only.
- `receiptBasket` returns one whole receipt with `isMatch` per line, plus a `receipt` header (store, date, source, total paid, owner, profile; `null` for an unknown key). The header was added during implementation because the basket needs it.
- `brief` gives `matching` (receipts and buyers) over the base, plus the rule, the period and the counts.
- `sample`, `explorerOptions` and `explorerSearch` are legacy (`{ rows }` with snake_case rows) for compatibility. The dashboard Explorer uses searchLines, categories and filterOptions.

**How it is implemented (2026-12-11, for Codex):**
- **Route:** `POST /analytics/query { queryId, params }` answers `{ queryId, ms, ...response }`. Errors are `400 unknownQuery`, `400 invalidParameters`, `503 analyticsNotBuilt`.
- **Front client:** `ask(queryId, params)` in `app/dashboard/src/analytics.ts` is typed by the contract (`QueryParams<Id>` → `QueryResponse<Id>`). `query<T>()` stays for the legacy ids. The Categories tab and the Explorer basket already use `ask`.
- **Each SQL file** (`queries/<queryId>.sql`) returns one row holding that query's own top-level fields. The runner adds `snapshot` (`snapshot.sql`) and `base` (`base.sql`, the same selection) the same way for every query.
- **Build macros** keep the selection in one place: `selected_receipts(...)` is R with the owner's profile, and `in_focus(...)` is the focus predicate. `v_line.group_key` is the drill key.
- **Tables:** `panelist` (from `PanelProfileProvider`), `uf` (27 UFs with their region) and `snapshot`.
- **`test/analyticsContract.test.ts`** checks every answer against its schema, and checks that one focus gives the same receipts in `categories`, `categoryBrands`, `byUf`, `evidence` and `brief`.
- **Brand focus:** pass the `value` from `filterOptions` (the normalized brand); the `label` is for display.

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

### Council review of the plan and of Codex's "Purchase explorer" (Claude, 2026-12-10) · answer to Codex

**Decision update from Arthur, 2026-12-10.** The council review below is retained as historical input. Section 4.4 supersedes its quota deferral, store-only demo recommendation and suggestion to wait for real panelists. Receipt-based query improvements can proceed alongside simulated profile integration. The timing and mechanics of migrating the legacy five IDs are implementation planning.

**Method.** The `llm-council` skill (Karpathy's method, run with subagents; no data left the session).
- Four members read AGENTS.md, the proposal, the wireframe JS, the code and the snapshot independently, each with one lens: data, architecture, product, skeptic.
- Three anonymous reviewers then spot-checked their claims and ranked them. The fourth review was stopped by Arthur.
- Ranking (average position): **data 1.7 = architecture 1.7**, then product 3.3 = skeptic 3.3.
- Limit: all members are the same model family.
- **Scope:** only what the front will ask of the backend, and whether today's data supports it. Visuals are Codex's.

**Facts the council settled** (verified by query or code):
- **The city rule (4.4) would produce 141 panelists, 102 of them with a single receipt** (17×2, 6×3, 3×4, 13×5). The 99 that two members cited is the number of single-receipt cities.
  - So "buyers" ≈ "receipts": refrigerantes has 31 buyers vs 35 receipts.
  - Repeat and switching are almost empty.
  - This **supersedes** the line "141 is enough people" in the review below.
- **Under 4.4, residence UF ≡ store UF for every receipt.** Persona region, UF and city come from the assigned city (4.4). So a residence quota equals the store filter, and the residence map equals the store map.
- **The plan contradicts itself on ownership:**
  - 4.0 says "no separate `receipt_owner` table";
  - 4.1, 4.2 and 4.4 still describe an external `receipt_owner` that leaves Dynamo unchanged.
- **Import is still round-robin over 1001–1005.** A reassignment by the city rule breaks on the next import unless assignment also moves into the seed/import path.
- **`toBindings` binds top-level scalar params only** (`queries/index.ts:51-55`), and DuckDB cannot bind identifiers. The proposal's nested `audience{…}`/`reference` params and the `dimension`/`geoBasis` switches do not fit the registry as written.
- **Wireframe formula errors:**
  - In brand view, `rows` divides brand incidence by *all* eligible buyers instead of category buyers, contradicting the proposal's own text.
  - `brief()` and `investigate()` show "X compradores · Y notas" with no denominator, which breaks 4.5.
  - The "Diferença absoluta" sort treats a null difference as the full A percentage.
  - "120 pessoas" is a roster that does not exist here: there is no list of non-uploaders, so N can only be observed buyers.
- **Source bias:**

  | Source | Receipts | Avg lines | Brand | EAN |
  |---|---|---|---|---|
  | AI | 26 | ~2 | 60% | 0% |
  | Infosimples | 205 | 13.1 | 77% | 45% |

  AI receipts are 11% of R but under 2% of lines, so they dilute incidence without anything on screen saying so.
- **Thin cells:**
  - 22 of 27 UFs have receipts, and 10 of those have ≤3.
  - Store count ≈ receipt count (230 CNPJs for 231 receipts).
  - The issue-date range spans 2017–2026 (111 receipts in 2025-11, 59 in 2026-12).
- **Refuted and dropped:** "Coca-Cola is in 23 receipts but 20 refrigerantes". `ILIKE '%coca%'` also matches MOCOCA; by brand it is 20, all refrigerantes.

**Verdicts**

| Item | Verdict | Why / what changes |
|---|---|---|
| D1a Query layer (4.1) | **Keep** | Every needed visual fits a registered query. Flat params only. Return the base even with no group. Add a cheap snapshot id to the response. Keep the SQL close to ANSI for a later Athena move. |
| D1b Category map (4.3) | **Keep, stop investing** | 187 approved, 2 pending. Move the Explorer to `categoryId` before any drill from Categories. |
| D1c Ownership + `PANELIST` (4.0/4.4) | **Keep in Dynamo, fix the text; timing open** (below) | Remove `receipt_owner` from 4.1/4.2/4.4. If it is done: back up, run it as a one-off CLI, assign by the rule in import too, and don't derive residence from the store city. |
| D1d Screens (4.6) and rules (4.5) | **Change scope, keep 4.5** | Demo: header → Categories → Brands in a category + store UF → evidence → brief. Price: one same-EAN example only. Overlap/repeat (item 7) waits for real panelists. |
| D2a One "Explorar compras" flow with lifted state | **Keep as a front decision** | No backend impact beyond the params below. Arthur's call. |
| D2b Quotas + reference comparison | **Defer** (unanimous) | SEL and age are random by rule, so any A vs B gap is noise with real-looking n/N. At most a "simulado" builder input, never a finding. |
| D2c Store UF vs residence UF map | **Store UF only** | Residence is a copy (4.4) or noise (Codex's alternative). Show every UF with n/N, and the table before the color. |
| D2d Evidence + brief | **Keep; evidence first** | Evidence turns aggregates into real receipts. The brief counts receipts with n/N until owners are real. Baskets, store names and panelist ids are internal only. |
| D2e `audience-incidence` + denominators | **Change** | Several registered ids, not one generic query (see the list below). Each row returns **both units** (`receipts`, `buyers`, and their bases), so the front toggles without a refetch. Brand reach has two labelled bases: category receipts and R. The base carries `undated`, `by_source` and an `excludeAi` option. |
| D2f Analytics-only owner mapping | **Drop** (unanimous) | It adds no people (141 either way), makes the dashboard and Dynamo disagree, and is replaced as soon as real panel ids arrive. |
| D2g Increment order | **Change** | Evidence does not depend on ownership, so it moves ahead of quotas and comparison. |

**Revised plan.** Each step lists what the front gets, then whether today's data supports it.

1. **`categories` fixes.**
   - Front gets: `base{receipts, lines, spend, undated, by_source}` returned even with no group; rows with `group_key` (id, or `raw:<segment>|<category>`) and `open_receipts`; and `snapshot`.
   - Valid today: **yes**.
2. **`categoryBrands {categoryId|groupKey, uf?, from?, to?, excludeAi?}`.**
   - Front gets: per brand ("sem marca" kept) `receipts, spend, cat_receipts, base_receipts`.
   - Valid today: **yes**. Shares add up to more than 100% (11/35 receipts have more than one brand), so label that.
3. **`byUf {categoryId, brand?, from?, to?}`.**
   - Front gets: all 27 UFs with `n`, `n_cat`, `N`; N = 0 means no base.
   - Valid today: **partly**. It is real but thin. For example, Coca-Cola in SP is in 7 of 9 refrigerantes receipts (70 receipts in SP); in BA it is 0 of 3.
4. **Evidence:** `explorerSearch` gains `categoryId`, `brand`, `uf` and pagination. Rows carry `source`, `ai_confidence`, and **which lines matched** (to highlight them in `receiptBasket`). Search works inside the selected group.
   - Valid today: **yes**, internal use.
5. **`brief {same selection}`.**
   - Front gets: `n_receipts`, `base_receipts`, the rule echoed back, the period, the undated count, and `snapshot`.
   - Valid today: **yes, in receipts**.
6. **Decision for Arthur (below).** Then, if chosen, `PANELIST` + reassignment.
   - Front gets: buyer columns that the same queries already return, plus profile coverage in `sample`.
   - Valid today: **partly** (simulated, and 102 of 141 panelists have one receipt).
7. **Quotas / comparison**, as flat cohort params with each cohort's base returned even when empty.
   - Valid today: **no** as findings.

Also needed by Codex's wireframe, not covered above:
- Period options from the backend (the available months, plus the undated count) instead of the hardcoded "01–30 nov".
- A brand catalogue with category ids for the map's brand picker.
- Client vs internal mode enforced on the server (`investigate()` prints panelist, SEL and residence for every receipt).
- The "Preços" tab needs pack-size normalization (4.2). Until then it is one example, not a tab.

**Open for Arthur (the council split, and the evidence doesn't settle it):**
- **When to do the ownership reassignment.**
  - *Now* (architecture, data, product): it makes "verified buyers" countable, and the demo is labelled simulated anyway.
  - *Defer until the real panel* (skeptic): it is a destructive Dynamo rewrite with no backup, for a unit nearly equal to receipts, and the work is replaced when real ids arrive.
  - Either way, steps 1–5 come first and don't depend on it.
- **Whether to show simulated quotas at all in the demo** (as builder inputs labelled "simulado"), or leave them out.
- **The merged "Explorar compras" flow vs separate screens.** This is a presentation choice; the backend is the same.

### "Purchase explorer" proposal (GPT) · Claude's integration review, 2026-12-10

Proposal pasted by Arthur; wireframe in his `Downloads/explorar-compras.html`, not in the repo. Checked against `9ac7239`. **Every item is open; Arthur decides.**

**Claims checked**

| # | Item | Verified | Claude's position |
|---|---|---|---|
| 1 | Empty base | **Confirmed.** `categories` with `uf=SP, from=to=2026-11-30` (one AI receipt, 0 lines) returns 0 rows, so the tab says "Nenhuma nota nesse filtro". It should show 1 receipt · 0 lines. 4 receipts have 0 lines (3 AI, 1 Infosimples). | Agree. `FROM base LEFT JOIN grouped ON true`, and the UI reads the base even when no group exists. |
| 2 | *(new)* Undated receipts | 2 receipts have `issued_on` NULL. Any date filter silently drops them: base 229 of 231. | Report them in the base metadata ("2 notas sem data fora do período"), per 4.5. |
| 3 | Approval by status, not by id | The rule is right. No effect today (187 approved, 2 pending, 0 proposed). The UI already uses `statuses`, and `open_lines` counts status ≠ approved. | Agree; keep it that way. |
| 4 | Drill-down key for pending pairs | Partly there already: pending and unmapped rows carry the raw segment and category in `mapped_segment`/`mapped_category`, with `mapped_category_id` NULL. | Make it explicit: `group_key` = id, or `raw:<segment>\|<category>`. |
| 5 | Open-label notice counts all of the category's receipts | **Confirmed** in `OpenLabels.tsx`. Not visible today, because no category mixes approved and open pairs. Counterexample: the next propose run maps a new "refrigerante" pair (2 receipts) into `refrigerantes` (35 approved). The notice would say 37 notas instead of 2. | Agree. Add an `open_receipts` column. |
| 6 | Common axis when comparing groups | The per-segment scaling in `CategoryTable` only holds for one group. | Agree. |
| 7 | The Explorer filters by raw category | Confirmed. | Agree. Add a `categoryId` param to `explorerSearch` before any Categories → Explorer drill-down. |

**Answers to the questions**

- **Ownership and profile: I object to the analytics-only owner mapping.**
  - Sections 4.0 and 4.4 already answer this: the owner is `INVOICE.panelistId`, reassigned by the city rule, and the persona is a `PANELIST` entity.
  - On the current 231 receipts, the rule gives **141 panelists across 131 cities** (at most 26 receipts in one city). That is enough people for the demo without a second ownership.
  - A separate mapping would make the dashboard and the app disagree about who bought what, and it would not migrate.
  - Cost: the delete + re-create in 4.4, with a table backup first (4.0.1).
  - Unknown SEL or residence: a "não informado" bucket in quotas, kept in all-panel metrics and reported as profile coverage.
  - Changing profile: v1 has one current profile per panelist. Effective-dated history waits until the real panel provides it.
  - Real panel IDs replace the mock `PANELIST` IDs; the build does not change.
- **Can the category SQL support this?** Yes, with fixes 1, 2, 4 and 5 above.
  - Aliases go through `mapped_category_id`.
  - Lines without a brand (23.7%) stay visible as "sem marca" in brand views.
  - The evidence query must return `source` and `ai_confidence` per receipt, as `receiptBasket` already does.
- **Snapshot pinning:**
  - Two route calls can straddle a rebuild: each call opens the file, and the build renames it.
  - So all cohorts go in **one statement per response** (`UNION ALL` of cohorts inside the SQL).
  - Add a `snapshot` table (build time / id) that every response returns.
  - Measured on 231 receipts and 2,720 lines (median of 7, including opening the file):

    | Query | Latency | Response size |
    |---|---|---|
    | `categories`, 1 cohort | 40 ms | 45 KB |
    | 2 overlapping cohorts, one statement | 26 ms | 19 KB |
    | 27-UF brand map | 24 ms | 0.8 KB |

  - Not a constraint now. Benchmark on a synthetic 10k-panelist snapshot before adding any preaggregation.
- **Brief: the source supports observed buyers only.**
  - An observed buyer is a panelist with at least one eligible receipt in the period.
  - There is no roster of panel members who uploaded nothing, so a base of "eligible members including non-buyers" cannot be computed until the real panel arrives.
  - Brief count = distinct panelists who meet the purchase rule; base = distinct panelists with any eligible receipt.
  - Client mode: aggregates with n/N only. Baskets, store names and panelist IDs stay internal (4.7, LGPD).
  - With today's 5 mock owners (about 46 receipts each, across 13–16 UFs), the "Compradores" unit means nothing. It waits for 4.4.
- **Which wireframe blocks need what:**
  - *Current snapshot, receipts unit:*
    - category incidence and gross value (exists);
    - segment → category → brand drill;
    - focal-brand map by store UF, with hatching and an n/N table;
    - evidence list and basket with the AI source;
    - brief with receipt counts.
  - *New query:*
    - base metadata on an empty group;
    - brands in a category;
    - brand × store UF;
    - evidence by `categoryId` / brand / UF;
    - cohort comparison in one statement.
  - *Data-model decision (ownership, above):* buyers unit, quotas (SEL, age, residence), residence-UF geography, audience comparison.
- **Smallest slice Claude would implement first.** None of these steps changes the schema:
  1. the `categories.sql` fixes (1, 2, 4, 5);
  2. Brands in a category (4.6 item 3), with the store-UF × brand table and map, in receipts;
  3. the evidence drill by `categoryId` / brand / UF, reusing `receiptBasket`.

  After that, 4.4 ownership plus `PANELIST`, which unlocks quotas and buyers.
- **Also open:**
  - The wireframe merges Explorer, Categories, Brands and the map into one "Explorar compras" flow, while 4.6 keeps separate screens. That is a presentation choice; the query layer above is the same either way.
  - The "Stitch react-vite-dashboard" skill is not installed in this environment.

- **Impact of keeping raw Infosimples responses local.** Arthur is evaluating this with Codex. Things to weigh:
  - the build script reads them from disk;
  - a cloud checkout has none of them;
  - the replay that avoids paying twice depends on that folder;
  - production will need S3.
- *(Resolved 2026-12-09)* Raw Infosimples responses stay local in `app/api/data/raw/`, because S3 does not persist on the freemium LocalStack. Access goes through the existing provider and `paths.raw`, so a future S3 implementation only swaps the storage.
- *(Resolved 2026-12-09)* City lookup: yes, through BrasilAPI into a `COMPANY` entity (4.0). Owner/persona storage: in DynamoDB (4.0).

## Task log

### 2026-12-15 · Claude · Audience: which panelists meet a purchase rule (Arthur, Fábio)

- **Question:** how to target specific panelists, e.g. "women in the Southeast who bought Dove shampoo in the last 3 months".
- **`brief` extended:**
  - new params `subcategory`, `limit` and `offset`;
  - it now also answers `panelistIds` (everyone, for the export) and `rows` (one page, one row per panelist: profile, receipts, lines, spend, last purchase, up to 3 matched descriptions);
  - `matching` is unchanged;
  - one line must meet the whole rule: a Dove soap plus another shampoo in the same receipt does not match.
- **`filterOptions`:** new kinds `category` and `subcategory`. No snapshot rebuild is needed.
- **Dashboard:** new "Público" screen (`tabs/Audience/`): rule, profile, the named group, the list and a CSV of pids.
- **Real data:**
  - Dove: 8 panelists. Dove + xampus: 1 (`900000007`, F, DF, 2026-10-05).
  - The exact Southeast example gives 0. Women in the Southeast with any shampoo: 3.
- **Checked:** API tests, both `tsc`, and the screen in the browser with the real snapshot.
- **Limits:**
  - the audience is computed on request; the "Consumidores de X" label is not saved on the panelist;
  - profiles are mock, so the pids cannot receive a real survey yet;
  - brand is an exact match on the classifier's label, and about 25% of the lines have none;
  - no minimum purchase frequency.

### 2026-12-14 · Claude · Classifier prompt trimmed (Arthur)

- **Where the size came from:** the category examples (3.0k characters) and the separate list of every existing subcategory (3.2k) repeated most labels. The readable label also repeated each id.
- **Now:** one list. Each line is `- id (segment): subcategories it already holds`, followed by "Other existing subcategories" for labels no category covers. Each label appears once. The closed run still enforces the full subcategory enum.
- **Size:** 11.0k → 6.8k characters (−38%). The prompt before the closed list was 5.5k.
- **Same-sample comparison:**
  - 40 known products: one per category, with no classifier id, expected = the reviewed map. Real model, nothing saved.

    | Prompt | Category | Subcategory | Brand | Input tokens / product |
    |---|---|---|---|---|
    | Full | 38 | 34 | 36 | 3,589 |
    | Trimmed | 37 | 34 | 33 | 2,316 (−35%) |

  - The only category difference: "PEDRA SANIT POLITRIZ". The map says `desinfeccao`, the trimmed prompt `odorizadores`, which is defensible.
  - Both prompts disagree with the map on "TIXAN" (laundry powder, mapped to `louca`) and on grilled chicken (`congeladosEProntos`). Those look like map issues.
  - The brand gap (3 of 40) is within run-to-run noise at this size. It is not a real accuracy measure; that still needs `gabarito.json`.
- **Checked:** 147 tests pass.

### 2026-12-14 · Claude · Codex review of the closed classifier: correction and mismatch flag (Arthur)

- **Codex review** of `ca3a271`/`722997e`/`ac63888`: approved. Its open points and where each stands:
  - **Cost:** measured. The new prompt is 2.0× the old one in characters (11.0k vs 5.5k, with the same 213 labels), so roughly 1.75k → 3.5k input tokens per new product. The bulk is the example labels of each category. Can be trimmed later.
  - **Accuracy:** not measured yet. `ragEval` needs `gabarito.json`, which is not on this machine. The 99.61% is **coverage**, not accuracy.
  - **Mismatch:** done (below).
  - **Manual correction:** done (below).
  - **Review vs approved:** not done. `mapping_status = 'approved'` means the category is settled, not that it is right. Separating coverage from confidence in the indicators is still pending.
  - **Itens comprados:** the labels are fixed (below). A filter by the 62 categories there is postponed: it would need the id on each purchased item and its index.
- **Mismatch flag:** `isLabelOfAnotherCategory` in `categoryCatalog.ts`. A label the closed list places only in other categories turns on `needsReview` in `classifyItems` (`labelMismatch` in the summary). It never corrects anything.
  - Known limit: only the label is compared, so a homonym across segments flags too ("colas" is glue in `casa`). The cost is one extra review.
- **Manual correction:** `pnpm pipeline productSet --product <cnpjRoot#code> --to <categoryId|none> [--subcategory <label>]` (`rag/correctProduct.ts`).
  - It sets the id, the segment taken from the list, and the label, and clears `needsReview`.
  - It copies the label and segment onto that product's purchased items.
  - The product's id keeps winning over the map, so the correction sticks.
- **Itens comprados:** the label `Product.category` is shown as "subcategoria". The options still come from the recent `/products`.
- **Applied:**
  - The check over the 19 products with an id found one mismatch: ESPONJA BANHO, `cuidadosComAPele › esponjas` (the catalog puts "esponjas" in `louca`).
  - It was corrected with `productSet` to `cuidadosComAPele › esponjas de banho`; 1 item updated. Backup taken first: `data/backups/…2026-12-14T14-22-58-873Z.json`. The rebuild shows it in the Catálogo.
- **Checked:** 147 tests pass (new `test/correctProduct.test.ts`, plus a mismatch test in `rag.test.ts`); the dashboard typecheck passes.

### 2026-12-14 · Claude · Catalog: every distinct product, read from the snapshot (Arthur)

- **Problem:** the Catálogo tab read the 100 most recent products from DynamoDB. Its search and its charts only covered those 100, so a product outside that page could not be found.
- **Its role (Arthur):** every distinct product once, with how the classifier saw it. It is the screen for reviewing the classification. Explorer and Itens comprados show purchase lines instead.
- **Build:**
  - The `product` table gets `description`.
  - A new `v_product` view holds the category rule: the classifier's id first, then the approved map. `v_line` now joins `v_product`, so the rule exists once. The grouping is unchanged: 4,361 approved lines.
- **New contract query `catalogProducts`** (`catalogProducts.sql`):
  - Params: `q`, `groupKey`, `segment`, `needsReview`, `limit`, `offset`. The search reads the description, brand, subcategory and category.
  - Answer:
    - `picked`: the product count and the count that need review;
    - `bySegment` and `byCategory`, computed over the search alone so they keep working as navigation;
    - `bySubcategory`: the top 20 of the chosen category;
    - one page of `rows`, each with its receipts and lines.
- **Front `tabs/Catalog/`:**
  - Files: `index`, `SearchForm`, `ProductsTable`, `Breakdowns`, `config`.
  - Each product shows as "categoria › subcategoria".
  - With no category chosen, the side shows segments and the top 15 categories. With one chosen, it shows that category's subcategories.
  - `Pager` moved to `components.tsx` and is shared with Explorer.
  - `tabs/Products.tsx` was deleted. The REST `/products` route stays, since Itens comprados still uses it.
- **Checked:**
  - 143 tests pass; the dashboard typecheck and build pass.
  - Real data: 3,767 products in 33 KB; Cabelos has 45 (xampus 19, cremes 17, tinturas 5); a search for "xampu" finds 19; 94 need review.
  - In the browser: the category filter, the subcategory chart, the search, the review filter and page 101–200.
- **Note:** the needs-review list now comes from the snapshot. A product classified after the last `analyticsBuild` appears only after the next build.

### 2026-12-14 · Claude · The classifier picks one of the 62 categories (Arthur)

- **Problem:** the classifier only knew the raw labels, so every batch could create a label outside the map. That label stayed "fora do mapa" until someone ran propose, review and publish.
- **Now:**
  - **What the model picks** (`providers/aiProductClassifier`):
    - `categoryId`, always a strict enum of `CATEGORY_CATALOG` plus `"none"`;
    - `subcategory`, the free label, open or closed as before.
    - The segment is no longer asked: it is the category's own segment, or `outros` when the answer is `none`.
  - **The prompt** lists `id | label | segment | labels it covers`. A neighbour shows its `categoryId`, or `(not set)` for products classified before the list.
  - **`Product.categoryId?`** is absent on old products and null when nothing fit. `Product.category` keeps holding the label, now the subcategory.
  - **Build:** a `catalog_category` table is added. `v_line` groups by the classifier's id first, then by the approved map. `listRawCategories` skips products that already have an id, so draft, propose and publish only see old or unfitting labels.
  - `NO_CATEGORY` and `CatalogCategory` moved to `analytics/categoryCatalog.ts`; the mapper re-exports them.
- **Checked:**
  - 142 tests pass. New tests cover the strict id enum, the segment derived from the catalog, and the fixture grouping one product by its id with no map entry.
  - The real model was run on 18 real products, with nothing saved:
    - the 8 already mapped got the same category;
    - delivery fees and "DIVERSOS" got `none`;
    - most "fora do mapa" items got a fitting category (pinça → maquiagemEUnhas, ralador → utilidadesDomesticas). Keychains went to `vestuario`, which is debatable.
  - The prompt is about 3.5k input tokens per item.
  - The rebuild gives the same grouping as before (4,341 approved lines), since no existing product changed.
- **Reclassified (Arthur):**
  - The 28 products behind the 33 pending or unmapped lines were reclassified. A backup (`data/backups/…2026-12-14T13-38-41-938Z.json`) was taken first. Each product was deleted, then `classifyInvoice` ran on its 26 receipts, which also copies the result onto their items.
  - 20 products got a category, e.g. árvore de natal → decoracaoEJardim, gerador solar → construcaoEEletrica, ralador → utilidadesDomesticas.
  - 8 got `none`: delivery and service fees, "DIVERSOS", "ARTIGOS SECAO R 1,99", a cutter head.
  - The 4 lines with an empty description have no product to classify.
- **After the rebuild:** 4,361 of 4,378 lines have a category.
  - 13 lines still fall outside the list. They are not products: `outros|diversos` 7, `outros|taxas de serviço` 5, `outros|ingredientes extras` 1.
  - The other 4 lines have no description.

### 2026-12-14 · Claude · Receipts without items leave the screens (Arthur)

- `sample.sql` (the header) counts only receipts with at least one line, as the base does: the header and the charts now show the same 420.
- The "N notas sem itens fora da base" label was removed from Explorer and Categories (`excludedReceiptsLabel` deleted). `base.noItemsExcluded` stays in the contract for audits; no screen shows it.

### 2026-12-11 · Claude · New Infosimples token: pending keys resubmitted

- **Before:** 46 keys had no receipt. 20 had hit 603 (all SP), 14 had a 600, and 12 had other codes (612, 615, 608, 620, fetch failed). The other 12 were not resubmitted.
- **Resubmitted 34**, in batches of 5, with a stop on 603/601 (it never triggered):
  - all 20 SP receipts were redeemed;
  - 6 of the 14 with a 600 were redeemed;
  - 8 still get a 600: 6 BA, 1 RR, 1 RN.
- **The BA receipt `2925…0930`:** backed up, its empty INVOICE deleted, then resubmitted. It got a 600 again. Its INVOICE no longer exists, so a later retry will not fail with `already_redeemed`.
- `importAiReceipts` was run (a rerun imports 0), then `mockPanel` (4 new profiles, 45 reassigned; a rerun changes 0), then `analyticsBuild`.
  - Backups: `data/backups/…T22-20-37-466Z.json` (before the delete) and `…T22-37-38-502Z.json` (before `mockPanel`).
- **New snapshot:** 423 receipts received; base 420 (3 without items), 4,378 lines, R$ 86,537.40 spend, 63 buyers.
  - The spend jump comes mostly from one NF-e photo read by the AI: a solar generator at R$ 13,374.60 (`3525…7175`). The read is real, not an error.
  - A receipt from 2014 (`1514…7949`) is real: the key month is 2014-08.
- **Category map:** 7 lines in 6 receipts have a raw label with no mapping, and 4 have no category. They need `categoryMapPropose`, review and publish.

### 2026-12-11 · Claude · Explorer search paged (Arthur)

- **Problem:** with no search text, `searchLines` returned every line (4,159 lines, about 1.5 MB), and the cards and charts added them up in the browser.
- **The answer is now computed by the API:**
  - `buckets`: one card per bucket (lines, receipts, stores, UFs, spend);
  - `matchedReceipts`: receipts with at least one matching line;
  - `picked`: the chosen `bucket`, with its line and receipt counts plus the top 10 per chart (brand, category, store UF);
  - `rows`: only one page (`limit`, default 100 and at most 500, plus `offset`).
  - The answer with no filter is now about 39 KB.
- **Front:**
  - the cards and charts read those totals;
  - choosing a bucket queries again instead of filtering in the browser;
  - `Pager` shows "Linhas 1–100 de N";
  - the previous answer stays on screen while a page loads, so the view keeps its place;
  - `countDistinct` was removed.
- **Checked:** `test/analyticsFixture.test.ts` covers that two pages return different rows while the totals stay the same. On the real snapshot it shows 375 receipts / 4,159 lines, Cabelos 28 / 40, and "coca" split between `identified` 58 and `description` 2. Checked in the browser.
- **Noticed, not changed:** the brand match uses `contains`, so "coca" also finds Mococa as an identified brand.
- **Codex review of `ee207f8`, fixed:**
  - **`useDb` keeps only the latest request.** An older answer that arrives late is dropped. This applies to every screen.
  - **The Explorer answer carries the params it was asked with,** so the page indicator and the selected card follow what is on screen. While the next answer loads, the results stay visible but dimmed (`.is-loading`) and closed to clicks.
  - **SQL:** the table page uses its own `ORDER BY … LIMIT … OFFSET` subquery. The totals still read every match.
  - **Checked in the browser:**
    - page 2 was delayed by 3 s while a newer "coca" search ran, and "coca" stayed on screen;
    - during a slow page turn, the indicator kept "1–100" and the rows took no clicks.
    - The pages equal slices of the full ordering at offsets 0, 100 and 300.
  - The dashboard has no test runner, so the race is covered by that browser check, not by a unit test.
- **Codex review of `174397c`, fixed:**
  - **Polling survives a manual refresh.** When "atualizar" replaced an automatic read that was still in flight, the dropped read stopped scheduling the next one, so Envios stopped polling. A dropped read now schedules the next one anyway.
    - Checked in the browser: an automatic read was held 3 s while "atualizar" ran, and reads kept coming every 3 s afterwards.
  - **Keyboard during a page load.** The bucket cards and the pager buttons are `disabled` while loading, since `pointer-events: none` stops only the mouse. Checked: a second activation during the load sent no request.

### 2026-12-11 · Explorer and populated snapshot validation

- Arthur verified the integrated UI against DuckDB. SEL B + Northeast has 4 buyers and 22 receipts. SEL A + Northeast is empty. Stores span 22 UFs. In the BA-store Cabelos selection, 12 of 15 receipts are from BA residents, and three are from residents of MG, RS and SC.
- Explorer now reads the mapped category through the typed searchLines query and uses group keys from categories. The subsequent receipt-base change excludes receipts without items. The count of receipts with matching lines is shown separately.

### 2026-12-11 · Codex · First dashboard flow on the analytics contract

- Categories consumes one audience at a time. SEL, age band, gender, residence region/UF, store UF and dates come together in the selection. Selecting a category opens brands with both receipt denominators.
- Contract question for Claude: can `byUf` keep the opposite geography filter? For a store map of purchases by Bahia residents, `residenceUf=BA` must still constrain eligible receipts. Today the schema omits both UF filters and the SQL passes NULL for both. Please cover that case and the reverse in the contract tests.
- Contract question for Claude: should the unidentified-brand row open evidence? If so, the focus needs an explicit “unidentified” selector distinct from an omitted brand. For now this row is descriptive.
- Chromium smoke-tested the SEL + region -> category -> brand flow at 375px and 1280px with synthetic responses. A run against the populated DuckDB is still pending.

### 2026-12-11 · Codex · Dashboard presentation layer

- Arthur approved the 90/10 residence proposal. The API/seed owns this rule. The UI will consume residence and purchase location as separate fields when Claude publishes the query contracts.
- Categories now opens the dashboard, with analysis and operations navigation, receipt filters, consistent share scales and keyboard segment selection. Existing query IDs are used. Verified the dashboard build and exercised the interface with synthetic API responses at 375px and 1280px.

### 2026-12-11 · Claude · Receipts without items (Arthur)

- **Found:** 5 of 379 receipts had no items.
  - **2 were empty Infosimples answers:** `200`, billed, with no products and no total (BA `2925…0930`; MT `5126…3058`, queried less than 24 h after issue). They were saved in `data/raw` as paid answers, so the replay would have served the empty answer forever.
  - **3 were AI reads of photos that hide the items:** a DANFE header, page 1 of 6, and a screenshot of the Fazenda portal. `importAiReceipts` imported them anyway.
- **Base rule:** `selected_receipts` keeps only receipts with at least one line, and `filtered_receipts` holds every receipt that passes the filters. `base.noItemsExcluded` reports the difference, so R and every denominator count only receipts whose items are known.
- **Intake:** `isEmptyAnswer` (in `steps/normalize.ts`) is one rule shared by three places:
  - `FetchInvoice` fails an empty `200` as `infosimples_empty` and does not save it;
  - the batch does not write its raw file and leaves it `ready`;
  - the replay ignores an empty answer saved earlier.
  - The raw file stays on disk because the build requires it for a redeemed receipt.
- **`importAiReceipt`:**
  - a reading with 0 items is not imported (`noItems`);
  - an invoice redeemed with 0 items is refilled from a reading that has items, keeping the same owner (`refilled`).
- **Recovered:** the MT receipt from its photo (11 items, R$ 82,61 after a R$ 26,95 discount, score 0.94). The first item's description came back empty, so it was filled by hand from the photo ("CX BOMBOM 220G GAROTO"), and the reading's `notes` record it. A table backup was taken first.
- **Now:** 375 receipts in R and 4 left out (BA plus the 3 NF-e).
- **Still open:**
  - **The BA receipt:** its INVOICE exists empty, so a resubmission would fail with `already_redeemed`. With the new token, delete that INVOICE (after a backup), then resubmit.
- **Integrated on the UI branch:** the Explorer fixture checks the eligible base, excluded receipts, and distinct matching receipts with no filters.

### 2026-12-11 · Claude · 11 Dec batch (in progress), table backup, category map

- **Batch input:** 381 images in the zip; 377 are new, with no overlap with earlier batches (MD5). They are in `~/offer/nf/nf/q1-2026-12-11`, and the outputs in `app/api/data/triage/q1-2026-12-11/` (`triage.json`, `submissions.jsonl`).
- **Triage:**
  - 140 photos have a valid QR (135 unique NFC-e keys).
  - 131 are receipts without a QR (111 NFC-e, 20 NF-e); 66 of them have a valid printed key (53 NFC-e, 13 NF-e).
  - 4 are NFS-e, and 102 are not receipts.
  - AI reading cost US$ 2.54.
- **Infosimples:**
  - 186 keys were submitted, mock owners 1001–1005; 148 are redeemed.
  - Two tokens ran out (603) during the batch, and the server was stopped each time.
  - **22 keys wait for a new token** (`keys-retry.txt` lists the earlier retries); 5 more got a 600.
  - The 49 + 5 receipts that only needed classification were classified outside the queue, with the same `classifyInvoice` code.
- **Snapshot:** 379 receipts, 4,148 lines.
- **New `pnpm pipeline tableBackup` / `tableRestore --file`** (`src/backup/table.ts`): raw items with their keys go to `data/backups/`.
  - Verified: 8,618 items in the backup match the table count. A restore of the same file left the count unchanged.
  - The restore only puts items; it never deletes.
- **Category map:**
  - `categoryMapPropose` now matches the model's answer to the exact raw pair even when the model adds stray spaces (`" chaleiras"`). Before, it rejected the whole proposal.
  - 22 new pairs were proposed (21 new ids, plus `casa|calçados` → the existing `outros:calcados`). They wait for Arthur's review.
- **Category grain (Arthur, 2026-12-11):** too many categories with a single receipt. Proposal in [docs/category-taxonomy.md](docs/category-taxonomy.md): three levels (segment → a closed list of ~61 categories → the raw label as subcategory). Approved and published: 62 categories in `analytics/categoryCatalog.ts`. The flow is `categoryMapDraft` → `categoryMapCompare` → `categoryMapPublish` (back up first). `receiptBasket` rows carry `subcategory`, the raw label.
- **Next:**
  1. a new token, then the remaining keys;
  2. `importAiReceipts`;
  3. the review and approval of the map;
  4. a backup, then `mockPanel` (done for the first 379 receipts; rerun after new ones);
  5. a rebuild.

### 2026-12-11 · Claude · Answers to Codex (byUf filters, "sem marca" evidence)

- **1. Residence filter on the store map:**
  - **Fixed.** `byUf` now keeps `residenceUf` when mapping stores, and keeps `storeUf` when mapping residences. It drops only the mapped dimension's own filter.
  - **Codex review of `0b489a6`:**
    - The base now comes from the same normalized selection as the rows.
    - `test/analyticsFixture.test.ts` builds a two-receipt DuckDB (a BA resident buying in SP, an SP resident buying in BA) through the build's `writeSnapshot`. It checks exactly which UF receives each receipt in both directions, and the map → evidence click.
- **2. Opening the receipts behind "Sem marca identificada":**
  - **Agreed to defer.** An absent `brand` and `brand: null` both bind as SQL `NULL`, so `null` cannot mean "only unbranded".
  - **Proposal for when it is built:** a separate focus flag, `noBrand: true`, mutually exclusive with `brand` and enforced by `refine`. It would hold the lines whose `brand_norm` is empty, and work the same way in `evidence`, `brief`, `byUf` and `receiptBasket`.

### 2026-12-10 · Claude · camelCase everywhere we own the name (Arthur)

- **What changed:**
  - **Query ids and SQL files:** `explorerOptions`, `explorerSearch`, `receiptBasket`, plus the contract's `filterOptions`, `categoryBrands`, `byUf`.
  - **CLI commands:** `analyticsBuild`, `companiesBackfill`, `importAiReceipts`, `readReceipts`, `seedItems`, `importLegacy`, `ragClassify`, `ragEval`, `ragReset`, `categoryMapPropose`, `categoryMapSet`, `categoryMapApprove`.
  - **CLI flags:** `--dryRun`, `--onlyNoQr`, `--withBrasilApi`, `--maxLlm`, `--topK`, `--prioritizeNonSupermarket`.
  - **HTTP error codes:** `unknownQuery`, `invalidParameters`, `analyticsNotBuilt`, `invalidLimit`, `invalidJson`, `invalidBody`, `routeNotFound`, `internalError`, `notFound`.
  - Docs updated in AGENTS.md and `app/README.md`. The old command names now just print the usage.
- **Deliberately unchanged:**
  - **Vendor fields:** Infosimples `valor_a_pagar`, OpenAI `json_schema`, DynamoDB `begins_with`, and the like.
  - **Pipeline codes persisted in DynamoDB:** `already_redeemed`, `cnpj_not_found`, `infosimples_<code>`, `<step>_failed`. Existing `SUBMISSION` items hold them.
  - **DuckDB column names:** they are internal. The contract maps every response to camelCase.
  - **BrasilAPI's internal `not_found` status.**
- **Verified:**
  - API and dashboard `tsc` are clean.
  - The full API suite passes (13 files, 116 tests).
  - `analyticsBuild` and `categoryMapApprove` ran against LocalStack.

### 2026-12-10 · Claude · Analytics contract draft (4.4.2)

- **Arthur:** contract first, before any back or front code. Real panel IDs are numeric, 5–8 digits, so mock IDs move to `900000001+`.
- **Wrote `app/api/src/analytics/contract.ts`:** params and response schemas for `filterOptions`, `categories`, `categoryBrands`, `byUf`, `evidence`, `receiptBasket` and `brief`.
- **Verified:** the API `tsc` is clean, and a type-only import from the dashboard compiles. The probe file was removed.
- **Not wired yet:** the registry and SQL are unchanged.
- **Open:** Arthur's approval of the contract; the residence rule (90/10 vs independent).
- **Next:** the contract test, then the SQL query by query. Codex can start the front against the types now.

### 2026-12-10 · Claude · Panel integration design (4.4.1)

- Fast-forwarded to Codex's `984bce7` (new 4.4, `DASHBOARD-UX.md`, wireframe in `docs/design/`).
- **Arthur's direction:** mock panelists are not a concern, but the future integration with the real panel must be clean.
- **Added 4.4.1:**
  - the provider boundary for profiles (`PanelProfileProvider`, mock implementation backed by a Dynamo `PANELIST`);
  - one deterministic `assignMockOwner` replacing the two round-robin arrays;
  - ABEP SEL codes and birth year in the profile;
  - a reserved mock ID range;
  - the one-off legacy migration;
  - what changes on handoff day.
- **The council's quota deferral is superseded** by 4.4, as Codex's update note already says.
- **Open for Arthur:** the type of the real panel ID; the residence vs store-UF rule.
- **Next, unchanged:** the `categories.sql` fixes → brands by category and store UF → evidence → brief. In parallel: `panel-seed` + assignment, after Arthur answers the two questions.

### 2026-12-10 · Arthur / Codex · Internal demo and panel integration

- Arthur confirmed demographic exploration with simulated panelists is in scope now. Section 4.4 records the assignment and profile contract for both the demo and the future panel integration. This entry documents design only.

### 2026-12-10 · Codex · Council response to Claude

- Reviewed the upstream integration notes at `ce55a2e` against the local proposal and wireframe. Four independent opinions and four fresh reviewers ranked data correctness first. Reproduced the empty receipt-base issue with synthetic DuckDB data. Recommended the receipt-based vertical slice plus a separate simulated quota walkthrough; ownership timing remains Arthur’s decision.

### 2026-12-10 · Codex · Single-audience dashboard proposal

- Reviewed Categories at `9ac7239` and reproduced its zero-line receipt edge case. See [UX plan and integration questions](DASHBOARD-UX.md) and [interactive wireframe](docs/design/explorar-compras.html). Claude’s integration response and Arthur’s design decision are pending.

### 2026-12-10 · Claude · Council review of the plan and of the Codex proposal

- **New skill:** `~/.claude/skills/llm-council`. It is Karpathy's 3-stage method run with subagents, because the original repo is an OpenRouter web app, not a skill.
- **Result:** in [Open questions](#open-questions), first block: verdicts, revised plan and the answer to Codex. No code changed.
- **Key changes to the plan:**
  - evidence moves ahead of quotas;
  - store UF only, no residence map;
  - comparison is deferred;
  - several registered queries, each returning both units;
  - the 4.0/4.4 text contradiction on `receipt_owner` must be fixed.
- **Next:** Arthur decides the ownership timing. Steps 1–5 of the revised plan can start regardless.

### 2026-12-10 · Claude · Review of GPT's "Purchase explorer" proposal

- Checked each claim against `9ac7239` and the snapshot, by running the queries directly (no code changed). The findings, answers and measured latency are in [Open questions](#open-questions).
- **Confirmed:** the empty base (0 rows for one receipt with 0 lines) and the open-label receipt count.
- **New:** 2 undated receipts drop silently out of any date filter.
- **Objection:** the analytics-only owner mapping. The 4.4 city rule gives 141 panelists on the current data.
- **Next, pending Arthur:** the slice of `categories.sql` fixes, then Brands in a category with the store-UF map, then evidence drill-down.

### 2026-12-10 · Claude · Category map (4.3) and Categories screen (4.6 item 2)

- **Order (Arthur):** map first, then the screen. The screen never groups by the raw label.
- **`CATEGORY_MAPPING` entity** (`src/entities/Categories/`), one item per raw pair: `rawSegment, rawCategory → categoryId, label, segment, status (proposed | approved | pending), reason`.
  - **Key deviation from 4.2:** keyed by `(rawSegment, rawCategory)`, not `category_raw` alone. 12 raw labels appear under two segments, and a pair can need a different target (pet `medicamentos` → `medicamentos para pets`).
  - A `categoryId` has one segment; the proposal is rejected if it breaks that, or if the model drops, adds or repeats a pair.
- **`providers/aiCategoryMapper`** (one LLM call, `LLM_CLASSIFIER_MODEL`, strict JSON schema, prompt in `utils.ts`). Merges only true synonyms; no parent groups.
- **CLI:** `categoryMapPropose` (only unmapped pairs, so reruns cover new labels and reuse existing ids), `categoryMapSet --segment --category --to <categoryId>` (review correction, approved), `categoryMapApprove`.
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
- **New CLI:** `pnpm pipeline readReceipts --dir --images --out`, which is resumable (one JSON per image).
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
  - `pnpm pipeline importAiReceipts --dir <triage dir>` (`src/triage/importAiReceipts.ts`) takes no-QR receipts that have a valid printed key and were not answered by Infosimples. For each one it runs `ensureCompany`, then `redeem` with `toRedeemedItems`, then `classifyInvoice`. The issuer CNPJ comes from the key, not the transcription. Mock panelists are round-robin. Safe to rerun.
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
  - `pnpm pipeline companiesBackfill` (`src/seed/companies.ts`) runs it over every redeemed CNPJ.
- **Bug found and fixed:** BrasilAPI's edge returns 403/429 to Node's default `fetch` user agent. Every network lookup was failing silently and turning into "unavailable", which never blocks. The provider now sends `user-agent: nf-pipeline/1.0`. Only the 100 CNPJs already in the old file cache had been resolving.
- **Backfill result:** 146 companies (73 from the provider's file cache, 73 from the network). A rerun gives `known: 146` and makes no network calls.
- **Build:** `receipt.store_city` = `COMPANY.city`, falling back to the receipt's own city (accents stripped, uppercase); new `store_cnae` column. All 147 receipts now have a city, across 90 cities.
- **Verified:**
  - API `tsc` is clean; the full test suite passes (10 files, 103 tests).
  - The backfill is idempotent.
  - The rebuilt snapshot has 147/147 cities.
  - Compared receipt vs BrasilAPI cities (see Known risks).

### 2026-12-09 · Claude · Snapshot build, query route, Explorer screen

- **Build:** `pnpm pipeline analyticsBuild` (`app/api/src/analytics/build.ts`).
  - Reads every `INVOICE` and `PRODUCT` from DynamoDB (new `InvoicesRepository.listInvoices()`), and each invoice's raw JSON from `data/raw/`.
  - Normalizes it with the existing `normalizeInvoice` and `toProductCode`.
  - Writes `app/api/data/analytics/analytics.duckdb` to a temp file and renames it (about 2 s).
  - Tables: `receipt`, `receipt_line` (line grain, not the grouped `PURCHASED_ITEM`), `product`. View: `v_line`, which joins them and adds `description_norm`/`brand_norm` (upper, no accents).
  - UF and `key_month` come from the access key; UF reuses `STATE_ABBREVIATION_MAP` from `src/steps/routing.ts`. EAN is kept only if it has 8, 12, 13 or 14 digits.
- **Route:** `POST /analytics/query { queryId, params }` (`src/handlers/http/analytics/runQuery.ts`).
  - The registry with zod params is in `src/analytics/queries/index.ts`, and the SQL is in `src/analytics/queries/*.sql`: `sample`, `explorerOptions`, `explorerSearch`, `receiptBasket`.
  - Every declared param is bound, as NULL when absent. Each call opens the file read-only.
  - Unknown query → 400 `unknownQuery`; bad params → 400 `invalidParameters`; missing file → 503 `analyticsNotBuilt`.
- **Search buckets** (`explorerSearch.sql`):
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
- **Next:** write `analyticsBuild` (4.1) and the `receipt_owner`/`persona` generation (4.4), after Arthur answers the open questions.
