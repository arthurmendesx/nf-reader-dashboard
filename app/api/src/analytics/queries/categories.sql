-- Categories screen: receipt incidence and spend, by segment -> category.
-- R = receipts after the store/date filters, the base of every share.
-- Incidence counts a receipt once per segment or category, so the shares do not add up to
-- 100%. Spend is the gross line value: receipt-level discounts are never split across lines.
-- `open_lines` are lines whose raw label is still pending, unmapped or only proposed.
WITH r AS (
  SELECT access_key
  FROM receipt
  WHERE ($uf IS NULL OR store_uf = $uf)
    AND ($from IS NULL OR issued_on >= $from::DATE)
    AND ($to IS NULL OR issued_on <= $to::DATE)
),

l AS (
  SELECT v.* FROM v_line v JOIN r USING (access_key)
),

base AS (
  SELECT
    (SELECT count(*) FROM r)::INTEGER AS base_receipts,
    count(*)::INTEGER AS base_lines,
    round(sum(line_total), 2) AS base_spend
  FROM l
),

grouped AS (
  SELECT
    CASE WHEN GROUPING(mapped_category_id, mapped_category) = 0 THEN 'category' ELSE 'segment' END
      AS level,
    mapped_segment AS segment,
    mapped_category_id AS category_id,
    mapped_category AS category,
    count(DISTINCT access_key)::INTEGER AS receipts,
    count(DISTINCT issuer_cnpj)::INTEGER AS stores,
    count(*)::INTEGER AS lines,
    round(sum(line_total), 2) AS spend,
    count(*) FILTER (WHERE mapping_status IS DISTINCT FROM 'approved')::INTEGER AS open_lines,
    list(DISTINCT mapping_status ORDER BY mapping_status) AS statuses
  FROM l
  GROUP BY GROUPING SETS ((mapped_segment), (mapped_segment, mapped_category_id, mapped_category))
)

SELECT grouped.*, base.*
FROM grouped, base
ORDER BY
  sum(spend) OVER (PARTITION BY segment) DESC NULLS LAST,
  segment NULLS LAST,
  level DESC,
  receipts DESC,
  spend DESC;
