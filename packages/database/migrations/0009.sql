-- Pictures live in a library of The Hive now. This is where a downloaded copy went.
ALTER TABLE renders ADD COLUMN saved_path TEXT;
UPDATE renders SET options_json = json_remove(
  json_set(
    options_json,
    '$.pictures', CASE WHEN json_extract(options_json, '$.picture') IS NULL
      THEN json('[]') ELSE json_array(json_extract(options_json, '$.picture')) END,
    '$.change', json(CASE WHEN coalesce(json_extract(options_json, '$.picture'),
      json_extract(options_json, '$.of')) IS NULL THEN 'false' ELSE 'true' END)
  ),
  '$.picture'
) WHERE kind = 'image';
