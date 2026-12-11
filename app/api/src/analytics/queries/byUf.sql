-- Every UF, by store or by residence. One row: { rows }. eligible = 0 means no base.
-- The filter on the mapped geography is dropped (the map shows every UF); the other one stays.
WITH r AS (
  SELECT
    *,
    CASE WHEN $geography = 'residence' THEN residence_uf ELSE store_uf END AS geo_uf
  FROM selected_receipts(
    $from, $to,
    CASE WHEN $geography = 'store' THEN NULL ELSE $storeUf END,
    $excludeAi, $selGroup, $ageBand, $region,
    CASE WHEN $geography = 'residence' THEN NULL ELSE $residenceUf END,
    $gender
  )
),
hits AS (
  SELECT
    l.access_key,
    bool_or(in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, NULL)) AS in_category,
    bool_or(in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, $brand)) AS in_focus
  FROM v_line l JOIN r USING (access_key)
  GROUP BY l.access_key
),
per_uf AS (
  SELECT
    u.uf,
    u.region,
    {
      'receipts': count(DISTINCT r.access_key)::INTEGER,
      'buyers': count(DISTINCT r.panelist_id)::INTEGER
    } AS eligible,
    CASE WHEN $groupKey IS NOT NULL THEN {
      'receipts': count(DISTINCT r.access_key) FILTER (WHERE h.in_category)::INTEGER,
      'buyers': count(DISTINCT r.panelist_id) FILTER (WHERE h.in_category)::INTEGER
    } END AS category,
    {
      'receipts': count(DISTINCT r.access_key) FILTER (WHERE h.in_focus)::INTEGER,
      'buyers': count(DISTINCT r.panelist_id) FILTER (WHERE h.in_focus)::INTEGER
    } AS focus
  FROM uf u
  LEFT JOIN r ON r.geo_uf = u.uf
  LEFT JOIN hits h ON h.access_key = r.access_key
  GROUP BY u.uf, u.region
)
SELECT list(per_uf ORDER BY uf) AS rows FROM per_uf;
