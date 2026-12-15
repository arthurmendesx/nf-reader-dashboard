import { z } from "zod";

import {
  AGE_BANDS,
  GENDERS,
  REGIONS,
  SEL_GROUPS,
} from "../entities/Panelists/demographics.js";

// The analytics contract: what the dashboard may ask (`params`) and what each query answers
// (`response`). Single source for both sides: the API validates params and tests every SQL
// result against its response schema; the dashboard imports only the types.
//
// Units: every count comes in both units, `receipts` (distinct access keys) and `buyers`
// (distinct panelists). The front toggles between them without a refetch.
// Money: BRL, gross line value (receipt-level discounts are never split across lines).
// Dates: ISO `YYYY-MM-DD`.

// ---------- shared vocabulary ----------

// Demographics come from the profile entity (dependency-free, so the dashboard can follow it).
export { AGE_BANDS, GENDERS, REGIONS, SEL_GROUPS };

export const SOURCES = ["infosimples", "ai"] as const;

const isoDate = z.iso.date();
const uf = z.string().regex(/^[A-Z]{2}$/);
const count = z.number().int().min(0);
const money = z.number();

// `cat:<categoryId>`, `raw:<segment>|<category>` (pending or unmapped label), `none`
// (unclassified lines), or `seg:<segment>` for a whole segment. Stable across builds while the category map is unchanged.
export const groupKey = z.string().regex(/^(cat:.+|raw:.+\|.+|seg:.+|none)$/);

// ---------- selection: who and what is eligible (R) ----------

// Store/period filters select receipts; audience filters select their owners' profiles.
// All flat and optional: no filter = the whole observed panel. A comparison is two calls with
// different audiences; the front checks both answers carry the same `snapshot.buildId`.
export const selection = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  storeUf: uf.optional(),
  excludeAi: z.boolean().default(false),

  selGroup: z.enum(SEL_GROUPS).optional(),
  ageBand: z.enum(AGE_BANDS).optional(),
  region: z.enum(REGIONS).optional(),
  residenceUf: uf.optional(),
  gender: z.enum(GENDERS).optional(),
});

// The focal product. It only qualifies the numerator; it never changes the base (4.5).
const focus = z.object({
  groupKey: groupKey.optional(),
  brand: z.string().min(1).optional(),
});

export const geography = z.enum(["store", "residence"]);

const counts = z.object({ receipts: count, buyers: count });

// ---------- envelope: returned by every query ----------

export const snapshot = z.object({ buildId: z.string(), builtAt: z.string() });

// R after the selection. Returned even when no row matches, so "1 nota · 0 linhas" is visible.
export const base = z.object({
  receipts: count,
  buyers: count,
  lines: count,
  spend: money,

  firstIssuedOn: isoDate.nullable(),
  lastIssuedOn: isoDate.nullable(),
  undatedExcluded: count, // receipts with no issue date dropped by a period filter
  noItemsExcluded: count, // receipts with no known items, kept out of R

  bySource: z.object({
    infosimples: z.object({ receipts: count, lines: count }),
    ai: z.object({ receipts: count, lines: count }),
  }),

  // Owners with a profile among the buyers in R. An audience filter can only see these.
  profiles: z.object({ buyers: count, withProfile: count, mock: count }),
});

// One receipt with its owner's profile, as evidence and the basket show it.
const receipt = z.object({
  accessKey: z.string().regex(/^\d{44}$/),
  issuedOn: isoDate.nullable(),
  storeUf: uf.nullable(),
  storeCity: z.string().nullable(),
  issuerName: z.string().nullable(),
  source: z.enum(SOURCES),
  aiConfidence: z.number().nullable(),
  receiptPaid: money.nullable(),
  panelistId: z.number().int(),
  profile: z
    .object({
      selGroup: z.enum(SEL_GROUPS).nullable(),
      ageBand: z.enum(AGE_BANDS).nullable(),
      residenceUf: uf.nullable(),
      mock: z.boolean(),
    })
    .nullable(),
});

const envelope = <Row extends z.ZodType>(row: Row) =>
  z.object({ snapshot, base, rows: z.array(row) });

const searchBucket = z.enum(["all", "ean", "identified", "description"]);

const searchGroup = z.object({ name: z.string().nullable(), receipts: count });

// ---------- queries ----------

export const QUERY_CONTRACT = {
  // Free search over lines. Cards and charts come computed over every match; `rows` is one
  // page of the chosen bucket (all buckets when omitted).
  searchLines: {
    params: selection.extend({
      ...focus.shape,
      segment: z.string().min(1).optional(),
      q: z.string().trim().max(100).optional(),
      bucket: searchBucket.optional(),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    response: envelope(
      z.object({
        accessKey: receipt.shape.accessKey,
        lineNo: count,
        bucket: searchBucket,
        issuedOn: isoDate.nullable(),
        storeUf: uf.nullable(),
        storeCity: z.string().nullable(),
        issuerCnpj: z.string(),
        issuerName: z.string().nullable(),
        description: z.string().nullable(),
        brand: z.string().nullable(),
        category: z.string().nullable(),
        quantity: z.number().nullable(),
        unit: z.string().nullable(),
        unitPrice: money.nullable(),
        lineTotal: money.nullable(),
      }),
    ).extend({
      matchedReceipts: count,
      buckets: z.array(
        z.object({
          bucket: searchBucket,
          lines: count,
          receipts: count,
          stores: count,
          ufs: count,
          spend: money,
        }),
      ),
      // The chosen bucket: how many lines the pages hold, and its top 10 groups per chart.
      picked: z.object({
        lines: count,
        receipts: count,
        brand: z.array(searchGroup),
        category: z.array(searchGroup),
        storeUf: z.array(searchGroup),
      }),
    }),
  },

  // The catalog: every distinct product once, with how the classifier saw it. The counts
  // come computed over every match; `rows` is one page.
  catalogProducts: {
    params: z.object({
      q: z.string().trim().max(100).optional(),
      groupKey: groupKey.optional(),
      segment: z.string().min(1).optional(),
      needsReview: z.boolean().default(false),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    response: envelope(
      z.object({
        cnpjRoot: z.string(),
        code: z.string(),
        description: z.string().nullable(),
        brand: z.string().nullable(),
        groupKey: groupKey.nullable(),
        category: z.string().nullable(),
        subcategory: z.string().nullable(),
        segment: z.string().nullable(),
        confidence: z.number().nullable(),
        needsReview: z.boolean(),
        receipts: count,
        lines: count,
      }),
    ).extend({
      // The chosen category (or all): how many products the pages hold.
      picked: z.object({ products: count, needsReview: count }),
      // Over the search alone, so they keep working as navigation once a category is chosen.
      bySegment: z.array(z.object({ segment: z.string().nullable(), products: count })),
      byCategory: z.array(
        z.object({
          groupKey: groupKey.nullable(),
          label: z.string().nullable(),
          segment: z.string().nullable(),
          products: count,
        }),
      ),
      // Over the chosen category: its subcategories, top 20.
      bySubcategory: z.array(
        z.object({ subcategory: z.string().nullable(), products: count }),
      ),
    }),
  },

  // Filter and period options, so nothing is hardcoded in the front.
  filterOptions: {
    params: z.object({}),
    response: envelope(
      z.object({
        kind: z.enum([
          "month",
          "storeUf",
          "residenceUf",
          "selGroup",
          "ageBand",
          "region",
          "gender",
          "brand",
          "category", // value = its groupKey
          "subcategory",
        ]),
        value: z.string(),
        label: z.string(),
        receipts: count,
        categoryKeys: z.array(groupKey), // brand and subcategory: the categories it appears in
      }),
    ),
  },

  // Segment -> category: incidence and spend.
  categories: {
    params: selection,
    response: envelope(
      z.object({
        level: z.enum(["segment", "category"]),
        groupKey,
        segment: z.string().nullable(),
        category: z.string().nullable(),
        ...counts.shape,
        lines: count,
        spend: money,
        stores: count,
        openLines: count, // lines whose raw label is not approved yet
        openReceipts: count,
      }),
    ),
  },

  // Brands inside one category. Reach adds up to more than 100%: one receipt can carry two
  // brands. Shares use the category row (F) or the base (R), labelled by the front.
  categoryBrands: {
    params: selection.extend({ groupKey }),
    response: z.object({
      snapshot,
      base,
      category: z.object({ ...counts.shape, lines: count, spend: money }),
      rows: z.array(
        z.object({
          brand: z.string().nullable(), // null = "sem marca"
          ...counts.shape,
          lines: count,
          spend: money,
        }),
      ),
    }),
  },

  // All 27 UFs, always. `eligible` = 0 means no base (hatched), not 0%. The mapped
  // geography's own UF filter is dropped here, at parse time, so the rows and the base describe
  // the same audience; the other UF stays (residents of BA mapped by store keep residenceUf).
  byUf: {
    params: selection
      .extend({ ...focus.shape, geography })
      .refine(({ groupKey, brand }) => groupKey || brand, {
        message: "focusRequired",
      })
      .overwrite(({ geography, ...params }) => ({
        ...params,
        geography,
        ...(geography === "store"
          ? { storeUf: undefined }
          : { residenceUf: undefined }),
      })),
    response: envelope(
      z.object({
        uf,
        region: z.enum(REGIONS),
        eligible: counts,
        category: counts.nullable(), // set when groupKey is given
        focus: counts,
      }),
    ),
  },

  // The receipts behind any number above, same selection and focus. Internal use only.
  evidence: {
    params: selection.extend({
      ...focus.shape,
      geography: geography.default("store"),
      uf: uf.optional(),
      q: z.string().trim().max(100).optional(),
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
    }),
    response: z.object({
      snapshot,
      base,
      matching: counts,
      rows: z.array(
        receipt.extend({
          matchedLines: z.array(z.number().int()),
          matchedSpend: money,
        }),
      ),
    }),
  },

  // One whole receipt, with the lines that matched the focus flagged. `receipt` is null for
  // an unknown key.
  receiptBasket: {
    params: focus.extend({ accessKey: z.string().regex(/^\d{44}$/) }),
    response: z.object({
      snapshot,
      base,
      receipt: receipt.nullable(),
      rows: z.array(
        z.object({
          lineNo: z.number().int(),
          description: z.string().nullable(),
          brand: z.string().nullable(),
          groupKey,
          category: z.string().nullable(),
          // The classifier's own label inside the category ("Cabelos" › "xampus").
          subcategory: z.string().nullable(),
          segment: z.string().nullable(),
          ean: z.string().nullable(),
          quantity: z.number().nullable(),
          unit: z.string().nullable(),
          unitPrice: money.nullable(),
          lineTotal: money.nullable(),
          isMatch: z.boolean(),
        }),
      ),
    }),
  },

  // The audience for a survey: who meets the purchase rule, over the eligible buyers. One line
  // must meet the whole rule, so "xampus" + "dove" never matches a Dove soap bought with
  // another shampoo. Panelist ids are internal.
  brief: {
    params: selection.extend({
      ...focus.shape,
      subcategory: z.string().trim().min(1).optional(),
      geography: geography.default("store"),
      uf: uf.optional(),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    response: z.object({
      snapshot,
      base,
      matching: counts,
      panelistIds: z.array(z.number().int()), // everyone who matches, for the export
      // One page, one row per panelist, with the purchases that put them in the audience.
      rows: z.array(
        z.object({
          panelistId: z.number().int(),
          profile: z
            .object({
              selGroup: z.enum(SEL_GROUPS).nullable(),
              ageBand: z.enum(AGE_BANDS).nullable(),
              gender: z.enum(GENDERS).nullable(),
              residenceUf: uf.nullable(),
              mock: z.boolean(),
            })
            .nullable(),
          receipts: count,
          lines: count,
          spend: money,
          lastPurchaseOn: isoDate.nullable(),
          products: z.array(z.string()), // up to 3 matched descriptions
        }),
      ),
    }),
  },
} as const;

export type QueryId = keyof typeof QUERY_CONTRACT;

export type QueryParams<Id extends QueryId> = z.input<
  (typeof QUERY_CONTRACT)[Id]["params"]
>;

export type QueryResponse<Id extends QueryId> = z.output<
  (typeof QUERY_CONTRACT)[Id]["response"]
>;

export type Selection = z.input<typeof selection>;

export type Base = z.output<typeof base>;
