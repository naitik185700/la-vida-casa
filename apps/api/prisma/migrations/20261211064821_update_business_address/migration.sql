-- Update default BusinessSettings address to official La Vida Casa address
UPDATE "BusinessSettings"
SET "address" = '167, Pocket C, Sector 14, Hisar 125001'
WHERE "id" = 'default'
  AND (
    "address" IS NULL
    OR "address" = ''
    OR "address" = 'La Vida Casa Cafe, Cozy Corner Street, India'
  );
