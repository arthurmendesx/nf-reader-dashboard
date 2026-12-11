-- Segment -> category incidence and spend over R. One row: { rows }.
WITH r AS (
  SELECT * FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
),
l AS (SELECT l.* FROM v_line l JOIN r USING (access_key)),
grouped AS (
  SELECT
    CASE WHEN GROUPING(group_key) = 1 THEN 'segment' ELSE 'category' END AS level,
    CASE
      WHEN GROUPING(group_key) = 0 THEN group_key
      WHEN mapped_segment IS NULL THEN 'none'
      ELSE 'seg:' || mapped_segment
    END AS "groupKey",
    mapped_segment AS segment,
    CASE WHEN GROUPING(group_key) = 0 THEN any_value(mapped_category) END AS category,
    count(DISTINCT access_key)::INTEGER AS receipts,
    count(DISTINCT panelist_id)::INTEGER AS buyers,
    count(*)::INTEGER AS lines,
    round(coalesce(sum(line_total), 0), 2) AS spend,
    count(DISTINCT issuer_cnpj)::INTEGER AS stores,
    count(*) FILTER (WHERE mapping_status IS DISTINCT FROM 'approved')::INTEGER AS "openLines",
    count(DISTINCT access_key) FILTER (
      WHERE mapping_status IS DISTINCT FROM 'approved'
    )::INTEGER AS "openReceipts"
  FROM l
  GROUP BY GROUPING SETS ((mapped_segment), (mapped_segment, group_key))
)
SELECT coalesce(
  list(grouped ORDER BY segment NULLS LAST, level DESC, receipts DESC, "groupKey"),
  []
) AS rows
FROM grouped;
