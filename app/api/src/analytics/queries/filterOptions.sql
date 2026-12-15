-- Every filter option with its receipt count, so nothing is hardcoded in the front.
-- One row: { rows }. Only brands and subcategories carry categoryKeys.
WITH r AS (
  SELECT * FROM selected_receipts(NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)
),
options AS (
  SELECT 'month' AS kind, strftime(issued_on, '%Y-%m') AS value, count(*) AS receipts
  FROM r WHERE issued_on IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'storeUf', store_uf, count(*) FROM r WHERE store_uf IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'residenceUf', residence_uf, count(*) FROM r WHERE residence_uf IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'selGroup', sel_group, count(*) FROM r WHERE sel_group IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'ageBand', age_band, count(*) FROM r WHERE age_band IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'region', residence_region, count(*) FROM r WHERE residence_region IS NOT NULL GROUP BY 2
  UNION ALL
  SELECT 'gender', gender, count(*) FROM r WHERE gender IS NOT NULL GROUP BY 2
),
brands AS (
  SELECT
    'brand' AS kind,
    brand_norm AS value,
    mode(brand) AS label,
    count(DISTINCT access_key)::INTEGER AS receipts,
    list(DISTINCT group_key ORDER BY group_key) AS "categoryKeys"
  FROM v_line
  WHERE brand_norm <> ''
  GROUP BY brand_norm
),
categories AS (
  SELECT
    'category' AS kind,
    group_key AS value,
    any_value(mapped_category) AS label,
    count(DISTINCT access_key)::INTEGER AS receipts,
    []::VARCHAR[] AS "categoryKeys"
  FROM v_line
  WHERE group_key <> 'none'
  GROUP BY group_key
),
subcategories AS (
  SELECT
    'subcategory' AS kind,
    category AS value,
    category AS label,
    count(DISTINCT access_key)::INTEGER AS receipts,
    list(DISTINCT group_key ORDER BY group_key) AS "categoryKeys"
  FROM v_line
  WHERE category IS NOT NULL
  GROUP BY category
),
all_options AS (
  SELECT kind, value, value AS label, receipts::INTEGER AS receipts, []::VARCHAR[] AS "categoryKeys"
  FROM options
  UNION ALL
  SELECT * FROM brands
  UNION ALL
  SELECT * FROM categories
  UNION ALL
  SELECT * FROM subcategories
)
SELECT list(all_options ORDER BY kind, receipts DESC, value) AS rows FROM all_options;
