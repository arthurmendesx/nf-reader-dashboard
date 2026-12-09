-- Filter options with how many lines each one has.
SELECT 'segment' AS kind, segment AS value, count(*)::INTEGER AS lines
FROM v_line WHERE segment IS NOT NULL GROUP BY segment
UNION ALL
SELECT 'category', category, count(*)::INTEGER
FROM v_line WHERE category IS NOT NULL GROUP BY category
UNION ALL
SELECT 'brand', brand, count(*)::INTEGER
FROM v_line WHERE brand IS NOT NULL GROUP BY brand
UNION ALL
SELECT 'uf', store_uf, count(*)::INTEGER
FROM v_line WHERE store_uf IS NOT NULL GROUP BY store_uf
ORDER BY kind, lines DESC;
