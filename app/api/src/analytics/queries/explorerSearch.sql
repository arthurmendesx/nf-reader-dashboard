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
  FROM v_line l, search s
)

SELECT
  bucket, access_key, line_no, issued_on, store_uf, store_city, city_source, issuer_cnpj,
  issuer_name, panelist_id,
  description, brand, category, segment, ean, quantity, unit, unit_price, line_total
FROM matched
WHERE bucket IS NOT NULL
  AND ($segment IS NULL OR segment = $segment)
  AND ($category IS NULL OR category = $category)
  AND ($brand IS NULL OR brand = $brand)
  AND ($uf IS NULL OR store_uf = $uf)
  AND ($from IS NULL OR issued_on >= $from::DATE)
  AND ($to IS NULL OR issued_on <= $to::DATE)
ORDER BY list_position(['ean', 'identified', 'description', 'all'], bucket), brand NULLS LAST, issued_on DESC, access_key, line_no;
