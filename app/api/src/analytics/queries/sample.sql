-- Sample header: what the snapshot covers, shown on every screen. Receipt facts come from
-- `receipt`, so a receipt without lines still counts; item facts come from `receipt_line`.
WITH receipts AS (
  SELECT
    count(*)::INTEGER AS receipts,
    count(*) FILTER (WHERE source = 'ai')::INTEGER AS ai_receipts,
    count(DISTINCT issuer_cnpj)::INTEGER AS stores,
    count(DISTINCT panelist_id)::INTEGER AS panelists,
    count(DISTINCT store_uf)::INTEGER AS states,
    min(issued_on) AS first_issued_on,
    max(issued_on) AS last_issued_on
  FROM receipt
),

lines AS (
  SELECT
    count(*)::INTEGER AS lines,
    round(100.0 * count(brand) / count(*), 1) AS pct_with_brand,
    round(100.0 * count(ean) / count(*), 1) AS pct_with_ean
  FROM v_line
)

SELECT * FROM receipts, lines;
