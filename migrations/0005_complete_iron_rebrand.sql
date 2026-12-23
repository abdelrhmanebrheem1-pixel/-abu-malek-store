-- Repair/complete the iron rebrand on the existing D1 database.
-- Safe to run after 0004: preserves customers, orders, and order item snapshots.

UPDATE settings SET value = 'ابن حكيم للحديد' WHERE key = 'store_name';
UPDATE settings SET value = 'تجارة الحديد ومستلزماته' WHERE key = 'store_tagline';
UPDATE settings SET value = 'متجر متخصص في تجارة الحديد ومستلزماته' WHERE key = 'description';
UPDATE settings SET value = 'أهلًا بك في ابن حكيم للحديد' WHERE key = 'welcome_message';

-- Ensure all nine iron categories exist even if the old store had fewer categories.
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'حديد تسليح', 'حديد تسليح واسياخ', 'normal', 1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 1);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'قطاعات حديد', 'قطاعات حديد وكمر', 'normal', 2
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 2);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'زوايا ومربعات', 'زوايا ومربعات حديد', 'normal', 3
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 3);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'مواسير حديد', 'مواسير حديد', 'normal', 4
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 4);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'صاج حديد', 'صاج حديد', 'normal', 5
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 5);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'شبك معدني', 'شبك معدني', 'normal', 6
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 6);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'مستلزمات اللحام والحدادة', 'مستلزمات اللحام والحدادة', 'normal', 7
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 7);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'مسامير ومستلزمات تثبيت', 'مسامير ومستلزمات تثبيت', 'normal', 8
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 8);
INSERT INTO categories (name, search_text, kind, sort_order)
SELECT 'العروض الخاصة', 'العروض الخاصه', 'offers', 9
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order = 9);

-- Re-apply names in case 0004 ran against a partial legacy catalog.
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

UPDATE categories SET is_active = 0, image_media_id = NULL,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order > 9;

-- Hide legacy products without deleting products, customers, orders, or order snapshots.
UPDATE products SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE is_active = 1;
