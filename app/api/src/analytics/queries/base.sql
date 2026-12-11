-- R after the selection, returned with every contract query. One row: { base }.
WITH r AS (
  SELECT * FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
),
l AS (SELECT l.*, r.source FROM receipt_line l JOIN r USING (access_key)),
undated AS (
  SELECT count(*) AS n
  FROM selected_receipts(
    NULL, NULL, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
  WHERE issued_on IS NULL AND ($from IS NOT NULL OR $to IS NOT NULL)
)
SELECT {
  'receipts': (SELECT count(*) FROM r)::INTEGER,
  'buyers': (SELECT count(DISTINCT panelist_id) FROM r)::INTEGER,
  'lines': (SELECT count(*) FROM l)::INTEGER,
  'spend': (SELECT round(coalesce(sum(line_total), 0), 2) FROM l),

  'firstIssuedOn': (SELECT min(issued_on) FROM r),
  'lastIssuedOn': (SELECT max(issued_on) FROM r),
  'undatedExcluded': (SELECT n FROM undated)::INTEGER,

  'bySource': {
    'infosimples': {
      'receipts': (SELECT count(*) FROM r WHERE source = 'infosimples')::INTEGER,
      'lines': (SELECT count(*) FROM l WHERE source = 'infosimples')::INTEGER
    },
    'ai': {
      'receipts': (SELECT count(*) FROM r WHERE source = 'ai')::INTEGER,
      'lines': (SELECT count(*) FROM l WHERE source = 'ai')::INTEGER
    }
  },

  'profiles': {
    'buyers': (SELECT count(DISTINCT panelist_id) FROM r)::INTEGER,
    'withProfile': (
      SELECT count(DISTINCT panelist_id) FROM r WHERE profile_source IS NOT NULL
    )::INTEGER,
    'mock': (SELECT count(DISTINCT panelist_id) FROM r WHERE profile_source = 'mock')::INTEGER
  }
} AS base;
