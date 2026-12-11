# Category taxonomy: proposal (Claude, 2026-12-11)

Status: **approved and published (2026-12-11).** The 22 labels proposed earlier that day were replaced by the catalog mapping.

## Context

Receipt items go through two classifications:

1. **The product classifier** (`aiProductClassifier`, open vocabulary) gives each product a `segment` from a fixed list of 8 and a free `category` label, such as "pranchas de cabelo".
2. **The category map** (`CATEGORY_MAPPING`, `pnpm pipeline categoryMapPropose`) maps each raw `(segment, category)` pair to the category the dashboard groups by. `v_line.group_key = cat:<categoryId>`, and that key is the drill key of the analytics contract (AGENTS.md 4.4.2).

**The problem (Arthur, 2026-12-11): the map is almost as fine as the raw labels.** On the 379-receipt snapshot:

| Segment | Categories | With 1 receipt | With ≤3 receipts |
|---|---|---|---|
| alimentação | 64 | 6 | 13 |
| casa | 38 | 16 | 34 |
| higiene | 34 | 13 | 19 |
| limpeza | 25 | 6 | 11 |
| bebidas | 14 | 3 | 4 |
| outros | 11 | 4 | 6 |
| saúde | 6 | 4 | 5 |
| pet | 6 | 3 | 4 |
| **total** | **198** | **55** | **96** |

The cause is the mapper's prompt (`providers/aiCategoryMapper/utils.ts`). It is told to merge only true synonyms and *not* to create broader parent groups, so every new niche label becomes a new category.

More receipts will not fix this. Each new batch brings more niche products, so the number of categories grows with volume, and a category with one receipt cannot carry an incidence, a brand share or a map.

## Proposal: three levels, with a closed list in the middle

| Level | What it is | Who sets it | Count |
|---|---|---|---|
| **Segment** | The 8 current segments, unchanged (`PRODUCT_SEGMENTS`). Display label only: `higiene` is shown as "Higiene e beleza". | Fixed | 8 |
| **Category** | The level a client would buy a study on, and the level the dashboard groups by. | **A closed list approved by Arthur.** | ~60 (draft below) |
| **Subcategory** | The raw label from the classifier ("pranchas de cabelo"). It is kept, never lost. | The product classifier | open |

**Rules:**
- The mapper picks a category **from the closed list**; it can no longer invent one. When nothing fits, the pair is saved `pending` with a reason, and Arthur decides between an existing category and a new entry on the list.
- **A new category needs a reason beyond "a new product appeared"**: a client question, or enough receipts to carry a share. Adding one is an edit to the list, reviewed like code.
- **A category may move a raw pair to another segment**, as today. For example, `bebidas|cafés` goes to `alimentação/matinais`, so one category always has one segment.
- **The raw label stays available** as the subcategory, for drill-down, the evidence view and the basket.

**Why not a new "beleza" segment:**
- The segment list is the product classifier's output vocabulary. Changing it means reclassifying every product (3,570 items).
- Renaming the display label gives the same reading on screen for free.

## Draft list (to review)

The format is `id`: label (the raw labels mapped to it, with receipts today).

> **Decision for Arthur:** the ids below are written in camelCase, following "camelCase everywhere". The 198 current ids are kebab-case (`papeis-higienicos`). Re-mapping is the moment to switch, since every id changes anyway.

### alimentação (16)

- `carnesEPeixes`: Carnes e peixes. carnes (93), pescados (20).
- `frios`: Frios. frios (41).
- `laticinios`: Laticínios. queijos (53), iogurtes (29), margarinas (25), cremes de leite (23), bebidas lácteas (18 + 10 under bebidas), leites condensados (18), manteigas (10), sobremesas lácteas (5).
- `leites`: Leites. leites (57). *Round 1: split from powdered milk; leite de coco moved out.*
- `leitesEmPo`: Leites em pó. leites em pó (36). *Round 1: new, see the comparison below.*
- `hortifruti`: Hortifrúti. frutas (89), legumes (83), ovos (30).
- `padaria`: Padaria. pães (86), bolos (27), salgados (9).
- `graosECereais`: Grãos e cereais. arroz (38), feijões (28), milhos (18), aveias (6), cereais matinais (2), granolas (1).
- `massas`: Massas. macarrões (35), massas (17).
- `farinhasEMisturas`: Farinhas e ingredientes culinários. farinhas (36), fermentos (9), farofas (6), amidos (6), misturas para bolos (5), cocos ralados (3), leites de coco (2), misturas para pão de queijo (1), essências (1). *Round 1: leite de coco is a cooking ingredient, not milk.*
- `acucaresEAdocantes`: Açúcares e adoçantes. açúcares (35), adoçantes (3), méis (1).
- `oleosEGorduras`: Óleos e gorduras. óleos (32), banhas (1).
- `temperosEMolhos`: Temperos e molhos. molhos (49), temperos (41), vinagres (12), sais (12), caldos (8), conservas (4), azeitonas (2).
- `biscoitosESnacks`: Biscoitos e snacks. biscoitos (87), salgadinhos (47), milhos para pipoca (10), castanhas (7), barras de proteína (1).
- `doces`: Doces e chocolates. chocolates (45), balas (24), doces (18), sorvetes (12), chicletes (8), gelatinas (8), confeitos (3).
- `matinais`: Café, chá e achocolatados. cafés (44 + 8 under bebidas), achocolatados (14), chás (2 + 7 under bebidas), cacaus (2), ervas-mate (1).
- `congeladosEProntos`: Congelados e pratos prontos. pratos prontos (11), batatas congeladas (7), polpas de frutas (6).

### bebidas (7)

- `refrigerantes`: Refrigerantes. refrigerantes (55).
- `aguas`: Águas. águas (26).
- `sucosERefrescos`: Sucos e refrescos. sucos (22), refrescos em pó (18), bebidas mistas (7 + 2 under alimentação).
- `energeticosEIsotonicos`: Energéticos e isotônicos. energéticos (10), isotônicos (2).
- `cervejas`: Cervejas. cervejas (23).
- `vinhos`: Vinhos. vinhos (5).
- `destilados`: Destilados e licores. destilados (1), licores (1).

### higiene, shown as "Higiene e beleza" (12)

- `papelHigienico`: Papel higiênico. papéis higiênicos (40).
- `sabonetes`: Sabonetes. sabonetes (38), sabões (1).
- `higieneBucal`: Higiene bucal. cremes dentais (29), escovas de dentes (6), fios dentais (2), enxaguantes bucais (1), fixadores de próteses dentárias (1).
- `desodorantes`: Desodorantes. desodorantes (21).
- `cabelos`: Cabelos. xampus (16), cremes para cabelo (13), tinturas capilares (4), escovas de cabelo (1), pentes (1), pranchas de cabelo (1).
- `barbear`: Barbear. aparelhos de barbear (10), espumas de barbear (1).
- `absorventes`: Absorventes. absorventes (10).
- `algodoesEHastes`: Algodões e hastes. hastes flexíveis (8), algodões (4).
- `cuidadosComAPele`: Cuidados com a pele. hidratantes corporais (5), talcos (4), limpadores faciais (2), protetores solares (1), lixas para os pés (1).
- `maquiagemEUnhas`: Maquiagem e unhas. esmaltes (3), maquiagens (2), removedores de esmalte (1), máscaras para cílios (1), cortadores de unha (1).
- `perfumaria`: Perfumaria e cosméticos. cosméticos (2), essências (1), extratos cosméticos (1).
- `fraldasELencos`: Fraldas e lenços umedecidos. lenços umedecidos (4), fraldas (2).

### limpeza (9)

- `roupas`: Cuidado com roupas. sabões (26), amaciante (21), alvejantes (4).
- `louca`: Louça. detergentes (38), esponjas (20).
- `desinfeccao`: Desinfecção e banheiro. desinfetantes (18), águas sanitárias (13), limpadores sanitários (9), álcoois (3).
- `multiuso`: Multiuso e superfícies. limpadores multiuso (17), saponáceos (3), lustra-móveis (1), limpadores de alumínio (1), polidores de alumínio (1).
- `sacosDeLixo`: Sacos de lixo. sacos para lixo (13), sacos de lixo (5).
- `inseticidas`: Inseticidas. inseticidas (10).
- `odorizadores`: Odorizadores. odorizadores de ambiente (8).
- `papelToalha`: Papel toalha. papéis toalha (6 under limpeza + 9 under higiene).
- `utensiliosDeLimpeza`: Utensílios de limpeza. flanelas (4), luvas (3), vassouras (2), rodos (2), panos multiuso (1), pás de lixo (1), removedores de pelos (1).

### casa (7)

- `descartaveisECozinha`: Descartáveis e embalagens de cozinha. sacolas (26), guardanapos (6), filtros de café (5), papéis alumínio (3), pratos descartáveis (2), copos descartáveis (2), papéis manteiga (1).
- `utilidadesDomesticas`: Utilidades domésticas. pulverizadores (3), velas (2), prendedores (2), linhas de costura (2), chaleiras (1), panelas (1), tesouras (1), fósforos (1), carvões (1).
- `eletroEEletronicos`: Eletroportáteis e eletrônicos. televisores (3), pilhas (2), celulares (1), monitores (1), fornos elétricos (1), churrasqueiras elétricas (1).
- `construcaoEEletrica`: Construção e elétrica. materiais elétricos (3), lâmpadas (3), fitas adesivas (3), colas (2), tintas (2), conexões hidráulicas (1), interruptores (1), parafusos (1), rolos de pintura (1).
- `papelaria`: Papelaria e escritório. materiais de escritório (2 + 1 under outros), canetas (1), livros (1, from outros).
- `decoracaoEJardim`: Decoração e jardim. cortinas (2), plantas (2), móveis (2), sementes (1).
- `brinquedos`: Brinquedos. brinquedos (5 + 2 under outros).

### outros (4)

- `vestuario`: Vestuário e acessórios. roupas (14 + 4 under casa), calçados (4 + 1 under casa), bijuterias (2).
- `combustiveis`: Combustíveis. combustíveis (5).
- `automotivo`: Automotivo. fluidos automotivos (1), palhetas de para-brisa (1), filtros automotivos (1).
- `tabaco`: Tabaco. cigarros (3).

### pet (3)

- `alimentacaoPet`: Alimentação pet. rações para gatos (6), rações para cães (4), petiscos para cães (2).
- `higienePet`: Higiene pet. tapetes higiênicos (1), areias sanitárias (1).
- `saudePet`: Saúde pet. medicamentos (1, pet).

### saúde (3)

- `medicamentos`: Medicamentos. medicamentos (26).
- `suplementos`: Suplementos. suplementos alimentares (1 + 2 under alimentação).
- `materiaisDeSaude`: Curativos e materiais. curativos (1), esparadrapos (1), seringas (1), sensores de glicose (1).

### Left `pending` (no category)

- `artigos diversos` (8 under casa, 11 under outros). It is the classifier's "I don't know"; it should be reclassified at the product level, not mapped.

**Total: 62 categories** after round 1, down from 198.

## Review round 1 (Codex, 2026-12-11)

Codex approved the three-level direction and the dashboard path stays as it is: audience → category → brand → receipts. The test for a doubtful case is **"clicking this category, which purchases does the person expect to find?"**

### Side by side on the 379-receipt snapshot

Incidence is counted over distinct receipts, so a receipt with shampoo and hair dye counts once in Cabelos. The draft was applied in a read-only query, and nothing was written.

| Draft category | Receipts (of 379) | Sum of the old categories | Lines | Spend | Subcategories (receipts) | Top brands (receipts) |
|---|---|---|---|---|---|---|
| Cabelos | 28 (7.4%) | 36 | 40 | R$ 859.53 | xampus 16, cremes para cabelo 13, tinturas 4, pranchas 1, pentes 1, escovas 1 | Seda 4, sem marca 4, Skala 3, Palmolive 3, Darling 2, Pantene 2 |
| Leites, as drafted (with powder and coconut) | 82 (21.6%) | 95 | 125 | R$ 2,358.21 | leites 57, leites em pó 36, leites de coco 2 | Italac 12, Ninho 12, Piracanjuba 10, Camponesa 7, Betânia 6, Tirol 5 |
| Alimentação pet | 11 (2.9%) | 12 | 18 | R$ 183.02 | rações gatos 6, rações cães 4, petiscos cães 2 | Friskies 2, Pedigree 2, Kitekat 1, Champ 1, Nhac 1, Xisdog 1 |

Sample items: "SH HEAD SHOULDERS MEN OLD SPICE 400ML", "PRANCHA MULTI BIVOLT ROSE", "LEITE PO CCGL INT 200G", "LEITE COCO SABOR DO NORDESTE 200ml", "ALIM GATO NHAC PEIXE kg".

**What it shows:**
- **Cabelos works.** Eight receipts carried two hair products and used to be counted twice across the old categories. The brand list reads like a hair-care market (Seda, Skala, Pantene), and the niche items no longer compete in the ranking.
- **Leites was too wide.** Liquid and powdered milk are different shelves and partly different brands: Ninho appears only in powder. Their top brands mix two markets. **Split into `leites` and `leitesEmPo`**, each large enough (57 and 36 receipts) to carry a share. Leite de coco moves to cooking ingredients.
- **Alimentação pet stays together** in v1. Cães and gatos remain visible as subcategories in the basket, and it can split once each side carries a share.

### Adjustments adopted

1. **Boundaries:** the leites split and the leite de coco move above. Any other doubtful case uses the same click test.
2. **The migration is built and compared before it is published.**
   - **Fixed now:** the build used `proposed` mappings to group lines. It now groups only by `approved` ones, so an unreviewed proposal shows under its raw label ("fora do mapa") and never changes a published number.
   - **The new map is generated as a separate draft** against the whole closed list, not through `categoryMapPropose`, which skips pairs that are already mapped. A compare step builds both snapshots and checks:
     - the same total receipts, lines and spend;
     - an explicit list of pending pairs;
     - each new category's incidence recounted over distinct receipts.
   - Only after Arthur approves does the draft replace the current map.
3. **The subcategory is shown on the product line in the basket** (`receiptBasket` rows: "Cabelos › Xampus"), **not in `evidence`**. `evidence` has one row per receipt, which may hold several subcategories. Category → brand stays the main path, with no third drill step in v1.
4. **The mapper validates `categoryId` against the approved list** instead of the current slug regex, which rejects camelCase ids such as `carnesEPeixes`.

## Draft built (2026-12-11)

Arthur approved the 62-category list. It now lives in `app/api/src/analytics/categoryCatalog.ts`.
- `pnpm pipeline categoryMapDraft` writes every raw pair into a separate `CATEGORY_MAPPING_DRAFT` entity, which the build never reads. The current map is untouched.
- `pnpm pipeline categoryMapCompare` builds both snapshots side by side.

| Check | Current map | Draft |
|---|---|---|
| Receipts | 379 | 379 |
| Lines | 4,148 | 4,148 |
| Spend | R$ 67,697.94 | R$ 67,697.94 |
| Lines inside some category | 4,148 | 4,148 |
| Categories in the ranking | 200 | 65 (62 + 2 × "artigos diversos" + 1 line with no category) |

- **211 of 211 raw pairs** are covered by the list. The only pending pairs are the two "artigos diversos".
- **Categories with ≤3 receipts drop from 96 to 9:** Destilados e licores, Papelaria e escritório, Perfumaria e cosméticos, Tabaco, Automotivo, Higiene pet, Saúde pet, Suplementos, and the line with no category.
- **The mapper now picks from the list.** The id is an enum of the catalog, and `none` means pending. Label and segment come from the catalog, never from the model.
- **The draft is always one whole run** (Codex review, round 2). `categoryMapDraft` clears the previous draft first. Every raw pair gets exactly one entry: approved if it is on the catalog, otherwise pending. A pair removed from the catalog therefore goes back to review instead of keeping its old category (`test/categoryDraft.test.ts`). Publish what was compared: rerunning the draft between compare and publish replaces it.
- **Published on 2026-12-11** with `categoryMapPublish`, after a table backup (`data/backups/nf-tests-local-table-2026-12-11T17-33-43-077Z.json`). The command refuses to run if the draft leaves any live pair uncovered. All 211 pairs were replaced, and the snapshot was rebuilt.
- **`receiptBasket` rows carry `subcategory`**, the raw label ("Cabelos › xampus"). The basket line shows "Categoria › subcategoria" when the two differ.

## What changes in code

1. **The closed list becomes data**, for example `CATEGORY` items or a versioned file next to the mapper: `id`, label, segment, and a short description the mapper reads.
2. **The mapper prompt:**
   - drop "do not create broader parent groups";
   - choose from the list;
   - anything else is `pending` with a reason.
   - The validation accepts only ids on the list.
3. **Re-map every raw pair** (211 today) against the list as a separate draft, with the compare checks from round 1. Arthur reviews only:
   - pairs whose category differs from this draft;
   - pairs left `pending`.
4. **Add `subcategory`** (the raw label) to `receiptBasket` rows. No third drill level in v1.
5. **Every `cat:` id changes once.** The contract already says `groupKey` is "stable while the category map is unchanged". The front must not persist group keys across builds (bookmarks, saved filters) until the list settles.

## Open questions

- **Arthur:**
  - Is ~60 the right grain? It is coarser in casa and higiene, and still fine in alimentação.
  - Should cães and gatos stay apart in pet food? A pet-food client would want them separate.
  - Do we switch category ids to camelCase now?
- **Codex:** *(answered in round 1)*
  - The subcategory goes on the basket line only.
  - The front reads `groupKey` from the API; only `test/analyticsFixture.test.ts` fixes `cat:refrigerantes`, and that id survives.
