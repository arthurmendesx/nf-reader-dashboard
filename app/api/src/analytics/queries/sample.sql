-- Sample header: what the snapshot covers, shown on every screen.
SELECT
  count(DISTINCT access_key)::INTEGER AS receipts,
  count(*)::INTEGER AS lines,
  count(DISTINCT issuer_cnpj)::INTEGER AS stores,
  count(DISTINCT panelist_id)::INTEGER AS panelists,
  count(DISTINCT store_uf)::INTEGER AS states,
  min(issued_on) AS first_issued_on,
  max(issued_on) AS last_issued_on,
  round(100.0 * count(brand) / count(*), 1) AS pct_with_brand,
  round(100.0 * count(ean) / count(*), 1) AS pct_with_ean
FROM v_line;
