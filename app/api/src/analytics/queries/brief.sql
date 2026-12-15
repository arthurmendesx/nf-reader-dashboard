-- Who meets the purchase rule, over the eligible buyers in R.
-- One row: { matching, panelistIds, rows }. `rows` is one page; `panelistIds` is everyone.
WITH r AS (
  SELECT * FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
  WHERE $uf IS NULL
    OR (CASE WHEN $geography = 'residence' THEN residence_uf ELSE store_uf END) = $uf
),
matched AS (
  SELECT r.*, l.line_total, l.description
  FROM r
  JOIN v_line l USING (access_key)
  WHERE in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, $brand)
    AND ($subcategory IS NULL OR l.category = $subcategory)
),
audience AS (
  SELECT
    panelist_id AS "panelistId",
    CASE WHEN any_value(profile_source) IS NOT NULL THEN {
      'selGroup': any_value(sel_group),
      'ageBand': any_value(age_band),
      'gender': any_value(gender),
      'residenceUf': any_value(residence_uf),
      'mock': any_value(profile_source) = 'mock'
    } END AS profile,
    count(DISTINCT access_key)::INTEGER AS receipts,
    count(*)::INTEGER AS lines,
    round(coalesce(sum(line_total), 0), 2) AS spend,
    max(issued_on) AS "lastPurchaseOn",
    coalesce(
      list(DISTINCT description ORDER BY description) FILTER (WHERE description IS NOT NULL),
      []
    )[1:3] AS products
  FROM matched
  GROUP BY panelist_id
),
page AS (
  SELECT * FROM audience
  ORDER BY receipts DESC, "lastPurchaseOn" DESC NULLS LAST, "panelistId"
  LIMIT CAST($limit AS INTEGER) OFFSET CAST($offset AS INTEGER)
)
SELECT
  {
    'receipts': (SELECT count(DISTINCT access_key) FROM matched)::INTEGER,
    'buyers': (SELECT count(*) FROM audience)::INTEGER
  } AS matching,
  coalesce((SELECT list("panelistId" ORDER BY "panelistId") FROM audience), []) AS "panelistIds",
  coalesce((
    SELECT list(page ORDER BY receipts DESC, "lastPurchaseOn" DESC NULLS LAST, "panelistId")
    FROM page
  ), []) AS rows;
