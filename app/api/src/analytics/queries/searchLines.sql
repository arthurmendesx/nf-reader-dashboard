-- Free search over brand, description or EAN, combined with the filters.
-- `identified`: the classifier's brand matches the search.
-- `ean`: the EAN is exactly the one searched; the product is certain, its brand may be empty.
-- `description`: only the raw description matches (every search word appears in it), so
-- it is a possible match the classifier did not confirm. With no search, every line is `all`.
-- Totals and charts are computed here over every match; only `rows` is one page, so the
-- answer stays small however many lines the panel holds.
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
),
picked AS (SELECT * FROM results WHERE $bucket IS NULL OR bucket = $bucket),
top_groups AS (
  SELECT dimension, list({'name': name, 'receipts': receipts::INTEGER} ORDER BY receipts DESC, name)
    FILTER (WHERE rank <= 10) AS groups
  FROM (
    SELECT dimension, name, receipts,
      row_number() OVER (PARTITION BY dimension ORDER BY receipts DESC, name) AS rank
    FROM (
      SELECT 'brand' AS dimension, brand AS name, count(DISTINCT "accessKey") AS receipts
      FROM picked GROUP BY ALL
      UNION ALL
      SELECT 'category', category, count(DISTINCT "accessKey") FROM picked GROUP BY ALL
      UNION ALL
      SELECT 'storeUf', "storeUf", count(DISTINCT "accessKey") FROM picked GROUP BY ALL
    )
  )
  GROUP BY dimension
)
SELECT
  (SELECT count(DISTINCT "accessKey") FROM results)::INTEGER AS "matchedReceipts",
  coalesce((
    SELECT list({
      'bucket': bucket,
      'lines': lines,
      'receipts': receipts,
      'stores': stores,
      'ufs': ufs,
      'spend': spend
    } ORDER BY list_position(['ean', 'identified', 'description', 'all'], bucket))
    FROM (
      SELECT bucket, count(*)::INTEGER AS lines,
        count(DISTINCT "accessKey")::INTEGER AS receipts,
        count(DISTINCT "issuerCnpj")::INTEGER AS stores,
        count(DISTINCT "storeUf")::INTEGER AS ufs,
        round(coalesce(sum("lineTotal"), 0), 2) AS spend
      FROM results GROUP BY bucket
    )
  ), []) AS buckets,
  {
    'lines': (SELECT count(*) FROM picked)::INTEGER,
    'receipts': (SELECT count(DISTINCT "accessKey") FROM picked)::INTEGER,
    'brand': coalesce((SELECT groups FROM top_groups WHERE dimension = 'brand'), []),
    'category': coalesce((SELECT groups FROM top_groups WHERE dimension = 'category'), []),
    'storeUf': coalesce((SELECT groups FROM top_groups WHERE dimension = 'storeUf'), [])
  } AS picked,
  -- Only the page is sorted out and built; the totals above read every match.
  -- The list repeats the page's sort: LIMIT picks the rows, but a list keeps no order on its own.
  coalesce((
    SELECT list(page ORDER BY
      list_position(['ean', 'identified', 'description', 'all'], page.bucket),
      page.brand NULLS LAST, page."issuedOn" DESC, page."accessKey", page."lineNo")
    FROM (
      SELECT * FROM picked
      ORDER BY list_position(['ean', 'identified', 'description', 'all'], bucket),
        brand NULLS LAST, "issuedOn" DESC, "accessKey", "lineNo"
      LIMIT $limit OFFSET $offset
    ) page
  ), []) AS rows;
