-- One whole receipt, with the lines that match the focus flagged. One row: { receipt, rows }.
WITH r AS (
  SELECT * FROM selected_receipts(NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)
  WHERE access_key = $accessKey
),
lines AS (
  SELECT
    line_no AS "lineNo",
    description,
    nullif(brand, '') AS brand,
    group_key AS "groupKey",
    mapped_category AS category,
    category AS subcategory,
    mapped_segment AS segment,
    ean,
    quantity,
    unit,
    unit_price AS "unitPrice",
    line_total AS "lineTotal",
    (($groupKey IS NOT NULL OR $brand IS NOT NULL)
      AND in_focus(group_key, mapped_segment, brand_norm, $groupKey, $brand)) AS "isMatch"
  FROM v_line
  WHERE access_key = $accessKey
)
SELECT
  (
    SELECT {
      'accessKey': access_key,
      'issuedOn': issued_on,
      'storeUf': store_uf,
      'storeCity': store_city,
      'issuerName': issuer_name,
      'source': source,
      'aiConfidence': ai_confidence,
      'receiptPaid': receipt_paid,
      'panelistId': panelist_id,
      'profile': CASE WHEN profile_source IS NOT NULL THEN {
        'selGroup': sel_group,
        'ageBand': age_band,
        'residenceUf': residence_uf,
        'mock': profile_source = 'mock'
      } END
    }
    FROM r
  ) AS receipt,
  coalesce((SELECT list(lines ORDER BY "lineNo") FROM lines), []) AS rows;
