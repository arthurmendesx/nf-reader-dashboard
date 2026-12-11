-- The receipts behind a number: same selection and focus. One row: { matching, rows }.
-- With no focus and no text, every receipt in R matches, with all its lines.
WITH r AS (
  SELECT
    *,
    CASE WHEN $geography = 'residence' THEN residence_uf ELSE store_uf END AS geo_uf
  FROM selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  )
  WHERE $uf IS NULL
    OR (CASE WHEN $geography = 'residence' THEN residence_uf ELSE store_uf END) = $uf
),
matched_lines AS (
  SELECT l.access_key, l.line_no, l.line_total
  FROM v_line l JOIN r USING (access_key)
  WHERE in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, $brand)
    AND (
      $q IS NULL
      OR l.description_norm LIKE '%' || upper(strip_accents($q)) || '%'
      OR l.brand_norm LIKE '%' || upper(strip_accents($q)) || '%'
    )
),
matched AS (
  SELECT
    r.*,
    coalesce(list(m.line_no ORDER BY m.line_no) FILTER (WHERE m.line_no IS NOT NULL), [])
      AS "matchedLines",
    round(coalesce(sum(m.line_total), 0), 2) AS "matchedSpend"
  FROM r
  LEFT JOIN matched_lines m USING (access_key)
  GROUP BY ALL
  HAVING count(m.line_no) > 0 OR ($groupKey IS NULL AND $brand IS NULL AND $q IS NULL)
),
page AS (
  SELECT
    access_key AS "accessKey",
    issued_on AS "issuedOn",
    store_uf AS "storeUf",
    store_city AS "storeCity",
    issuer_name AS "issuerName",
    source,
    ai_confidence AS "aiConfidence",
    receipt_paid AS "receiptPaid",
    panelist_id AS "panelistId",
    CASE WHEN profile_source IS NOT NULL THEN {
      'selGroup': sel_group,
      'ageBand': age_band,
      'residenceUf': residence_uf,
      'mock': profile_source = 'mock'
    } END AS profile,
    "matchedLines",
    "matchedSpend"
  FROM matched
  ORDER BY issued_on DESC NULLS LAST, access_key
  LIMIT CAST($limit AS INTEGER) OFFSET CAST($offset AS INTEGER)
)
SELECT
  {
    'receipts': (SELECT count(*) FROM matched)::INTEGER,
    'buyers': (SELECT count(DISTINCT panelist_id) FROM matched)::INTEGER
  } AS matching,
  coalesce((SELECT list(page) FROM page), []) AS rows;
