-- Every line of one receipt: the whole basket around a searched item.
SELECT
  access_key, line_no, issued_on, store_uf, store_city, city_source, issuer_cnpj, issuer_name,
  panelist_id, receipt_paid, source, ai_confidence,
  description, brand, category, segment, ean, quantity, unit, unit_price, line_total
FROM v_line
WHERE access_key = $accessKey
ORDER BY line_no;
