-- The catalog: every distinct product once, with how many receipts and lines bought it.
-- The search reads the description, brand, subcategory and category; the counts read every
-- match, and only the page is sorted out and built.
WITH usage AS (
  SELECT substr(access_key, 7, 8) AS cnpj_root, product_code,
    count(*) AS lines, count(DISTINCT access_key) AS receipts
  FROM receipt_line
  GROUP BY ALL
),

searched AS (
  SELECT p.*, coalesce(u.lines, 0) AS lines, coalesce(u.receipts, 0) AS receipts
  FROM v_product p
  LEFT JOIN usage u USING (cnpj_root, product_code)
  WHERE (coalesce($q, '') = '' OR contains(
      upper(strip_accents(concat_ws(' ', p.description, p.brand, p.category, p.mapped_category))),
      upper(strip_accents($q))))
    AND (NOT $needsReview OR p.needs_review)
),

picked AS (
  SELECT * FROM searched
  WHERE ($groupKey IS NULL OR group_key = $groupKey)
    AND ($segment IS NULL OR mapped_segment = $segment)
),

page AS (
  SELECT * FROM picked
  ORDER BY receipts DESC, description, cnpj_root, product_code
  LIMIT $limit OFFSET $offset
)

SELECT
  {
    'products': (SELECT count(*) FROM picked)::INTEGER,
    'needsReview': (SELECT count(*) FILTER (WHERE needs_review) FROM picked)::INTEGER
  } AS picked,

  coalesce((
    SELECT list({'segment': segment, 'products': products} ORDER BY products DESC, segment)
    FROM (SELECT mapped_segment AS segment, count(*)::INTEGER AS products FROM searched GROUP BY ALL)
  ), []) AS "bySegment",

  coalesce((
    SELECT list({'groupKey': group_key, 'label': label, 'segment': segment, 'products': products}
      ORDER BY products DESC, label)
    FROM (
      SELECT group_key, mapped_category AS label, mapped_segment AS segment,
        count(*)::INTEGER AS products
      FROM searched GROUP BY ALL
    )
  ), []) AS "byCategory",

  coalesce((
    SELECT list({'subcategory': subcategory, 'products': products} ORDER BY products DESC, subcategory)
    FROM (
      SELECT category AS subcategory, count(*)::INTEGER AS products
      FROM picked GROUP BY ALL ORDER BY products DESC, subcategory LIMIT 20
    )
  ), []) AS "bySubcategory",

  -- The list repeats the page's sort: LIMIT picks the rows, but a list keeps no order on its own.
  coalesce((
    SELECT list({
      'cnpjRoot': cnpj_root, 'code': product_code, 'description': description,
      'brand': brand, 'groupKey': group_key, 'category': mapped_category,
      'subcategory': category, 'segment': mapped_segment, 'confidence': confidence,
      'needsReview': coalesce(needs_review, false),
      'receipts': receipts::INTEGER, 'lines': lines::INTEGER
    } ORDER BY receipts DESC, description, cnpj_root, product_code)
    FROM page
  ), []) AS rows;
