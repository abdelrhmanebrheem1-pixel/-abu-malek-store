-- Rebrand to Ibn Al-Hakim Plast and add the two main shopping categories.
-- Keep existing categories, products, customers, orders, and uploaded media intact.
UPDATE settings
SET value = 'ابن الحكيم بلاست',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE key = 'store_name';

INSERT INTO settings (key, value, updated_at)
VALUES ('store_name', 'ابن الحكيم بلاست', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;

UPDATE settings
SET value = 'تجارة الفوم والبلاستيك ومستلزمات التعبئة والتغليف - جملة وقطاعي',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE key = 'store_tagline';

-- Move existing categories down so جملة and قطاعي are shown first below the hero.
UPDATE categories SET sort_order = sort_order + 2;

INSERT INTO categories (name, search_text, kind, is_active, sort_order)
SELECT 'جملة', 'جملة جمله بيع جملة wholesale', 'normal', 1, 1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'جملة');

INSERT INTO categories (name, search_text, kind, is_active, sort_order)
SELECT 'قطاعي', 'قطاعي تجزئة بيع قطاعي retail', 'normal', 1, 2
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'قطاعي');

UPDATE categories
SET search_text = 'جملة جمله بيع جملة wholesale', kind = 'normal', is_active = 1, sort_order = 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE name = 'جملة';

UPDATE categories
SET search_text = 'قطاعي تجزئة بيع قطاعي retail', kind = 'normal', is_active = 1, sort_order = 2,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE name = 'قطاعي';
