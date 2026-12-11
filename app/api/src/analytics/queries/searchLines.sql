-- Free search over brand, description or EAN, combined with the filters.
-- `identified`: the classifier's brand matches the search.
-- `ean`: the EAN is exactly the one searched; the product is certain, its brand may be empty.
-- `description`: only the raw description matches (every search word appears in it), so
-- it is a possible match the classifier did not confirm. With no search, every line is `all`.
WITH search AS (
  SELECT
    upper(strip_accents(trim(coalesce($q, '')))) AS q,
    list_filter(
      regexp_split_to_array(upper(strip_accents(coalesce($q, ''))), '[^A-Z0-9]+'),
      word -> length(word) >= 2 AND word NOT IN ('DE', 'DO', 'DA', 'DOS', 'DAS', 'DEL', 'E')
    ) AS words
),

matched AS (
  SELECT
    l.*,
    CASE
      WHEN s.q = '' THEN 'all'
      WHEN ltrim(l.ean, '0') = ltrim(s.q, '0') THEN 'ean'
      WHEN l.brand_norm <> '' AND contains(l.brand_norm, s.q) THEN 'identified'
      WHEN len(s.words) > 0
        AND list_bool_and(list_transform(s.words, word -> contains(l.description_norm, word)))
        THEN 'description'
    END AS bucket
  FROM v_line l
  JOIN selected_receipts(
    $from, $to, $storeUf, $excludeAi, $selGroup, $ageBand, $region, $residenceUf, $gender
  ) r USING (access_key)
  CROSS JOIN search s
  WHERE in_focus(l.group_key, l.mapped_segment, l.brand_norm, $groupKey, $brand)
    AND ($segment IS NULL OR l.mapped_segment = $segment)
),
results AS (
  SELECT bucket, access_key AS "accessKey", line_no AS "lineNo", issued_on AS "issuedOn",
    store_uf AS "storeUf", store_city AS "storeCity", issuer_cnpj AS "issuerCnpj",
    issuer_name AS "issuerName", description, brand, mapped_category AS category,
    quantity, unit, unit_price AS "unitPrice", line_total AS "lineTotal"
  FROM matched WHERE bucket IS NOT NULL
)
SELECT coalesce(list(results ORDER BY list_position(['ean', 'identified', 'description', 'all'], bucket),
  brand NULLS LAST, "issuedOn" DESC, "accessKey", "lineNo"), []) AS rows
FROM results;
