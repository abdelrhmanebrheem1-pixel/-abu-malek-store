-- Rebrand the existing store as Ibn Hakim Iron. Keep order/customer history intact.
UPDATE settings SET value = 'ابن حكيم للحديد' WHERE key = 'store_name';
UPDATE settings SET value = 'تجارة الحديد ومستلزماته' WHERE key = 'store_tagline';
UPDATE settings SET value = 'متجر متخصص في تجارة الحديد ومستلزماته' WHERE key = 'description';
UPDATE settings SET value = 'أهلًا بك في ابن حكيم للحديد' WHERE key = 'welcome_message';
UPDATE settings SET value = '' WHERE key IN ('logo_media_id','hero_media_id');

UPDATE categories SET
  name = CASE sort_order
    WHEN 1 THEN 'حديد تسليح'
    WHEN 2 THEN 'قطاعات حديد'
    WHEN 3 THEN 'زوايا ومربعات'
    WHEN 4 THEN 'مواسير حديد'
    WHEN 5 THEN 'صاج حديد'
    WHEN 6 THEN 'شبك معدني'
    WHEN 7 THEN 'مستلزمات اللحام والحدادة'
    WHEN 8 THEN 'مسامير ومستلزمات تثبيت'
    WHEN 9 THEN 'العروض الخاصة'
  END,
  search_text = CASE sort_order
    WHEN 1 THEN 'حديد تسليح واسياخ'
    WHEN 2 THEN 'قطاعات حديد وكمر'
    WHEN 3 THEN 'زوايا ومربعات حديد'
    WHEN 4 THEN 'مواسير حديد'
    WHEN 5 THEN 'صاج حديد'
    WHEN 6 THEN 'شبك معدني'
    WHEN 7 THEN 'مستلزمات اللحام والحدادة'
    WHEN 8 THEN 'مسامير ومستلزمات تثبيت'
    WHEN 9 THEN 'العروض الخاصه'
  END,
  kind = CASE WHEN sort_order = 9 THEN 'offers' ELSE 'normal' END,
  image_media_id = NULL,
  is_active = 1,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order BETWEEN 1 AND 9;

-- Disable every category outside the new iron catalog.
UPDATE categories SET is_active = 0, image_media_id = NULL,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order > 9;

-- Old shop products are hidden from the storefront; preserve historical order snapshots.
UPDATE products SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE is_active = 1;
