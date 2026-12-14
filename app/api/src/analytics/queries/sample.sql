-- Sample header: what the snapshot covers, shown on every screen. A receipt without lines
-- is left out, as in the analytics base, so the header and the charts count the same receipts.
WITH receipts AS (
  SELECT
    count(*)::INTEGER AS receipts,
    count(*) FILTER (WHERE source = 'ai')::INTEGER AS ai_receipts,
    count(DISTINCT issuer_cnpj)::INTEGER AS stores,
    count(DISTINCT panelist_id)::INTEGER AS panelists,
    count(DISTINCT store_uf)::INTEGER AS states,
    min(issued_on) AS first_issued_on,
    max(issued_on) AS last_issued_on
  FROM receipt r
  WHERE EXISTS (SELECT 1 FROM receipt_line l WHERE l.access_key = r.access_key)
),

lines AS (
  SELECT
    count(*)::INTEGER AS lines,
    round(100.0 * count(brand) / count(*), 1) AS pct_with_brand,
    round(100.0 * count(ean) / count(*), 1) AS pct_with_ean
  FROM v_line
)

SELECT * FROM receipts, lines;
