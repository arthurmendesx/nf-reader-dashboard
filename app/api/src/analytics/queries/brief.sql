-- Who meets the purchase rule, over the eligible buyers in R. One row: { matching }.
WITH r AS (
  SELECT * FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
  WHERE $uf IS NULL
    OR (CASE WHEN $geography = 'residence' THEN residence_uf ELSE store_uf END) = $uf
),
matched AS (
  SELECT DISTINCT r.access_key, r.panelist_id
  FROM r
  WHERE ($groupKey IS NULL AND $brand IS NULL)
    OR EXISTS (
      SELECT 1 FROM v_line l
      WHERE l.access_key = r.access_key
        AND in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, $brand)
    )
)
SELECT {
  'receipts': count(*)::INTEGER,
  'buyers': count(DISTINCT panelist_id)::INTEGER
} AS matching
FROM matched;
