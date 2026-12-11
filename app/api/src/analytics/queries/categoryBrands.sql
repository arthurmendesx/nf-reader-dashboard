-- Brands inside one category (F). One row: { category, rows }. A receipt with two brands
-- counts in both, so reach adds up to more than 100%.
WITH r AS (
  SELECT * FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
),
f AS (
  SELECT l.*
  FROM v_line l JOIN r USING (access_key)
  WHERE in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, NULL)
),
brands AS (
  SELECT
    nullif(any_value(brand), '') AS brand,
    count(DISTINCT access_key)::INTEGER AS receipts,
    count(DISTINCT panelist_id)::INTEGER AS buyers,
    count(*)::INTEGER AS lines,
    round(sum(coalesce(line_total, 0)), 2) AS spend
  FROM f
  GROUP BY nullif(brand_norm, '')
)
SELECT
  {
    'receipts': (SELECT count(DISTINCT access_key) FROM f)::INTEGER,
    'buyers': (SELECT count(DISTINCT panelist_id) FROM f)::INTEGER,
    'lines': (SELECT count(*) FROM f)::INTEGER,
    'spend': (SELECT round(coalesce(sum(line_total), 0), 2) FROM f)
  } AS category,
  coalesce(
    (SELECT list(brands ORDER BY receipts DESC, brand NULLS LAST) FROM brands),
    []
  ) AS rows;
