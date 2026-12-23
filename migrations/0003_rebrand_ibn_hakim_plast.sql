-- Rebrand existing Abu Malek data to Ibn Hakim Plast without deleting order history.
-- Existing products are archived (not deleted); orders and order_items remain untouched.
UPDATE settings SET value = 'ابن حكيم بلاست' WHERE key = 'store_name';
UPDATE settings SET value = 'فوم وبلاستيك جملة وقطاعي' WHERE key = 'store_tagline';
UPDATE settings SET value = 'توريد فوم وبلاستيك جملة وقطاعي للتجار والأسر' WHERE key = 'description';
UPDATE settings SET value = 'أهلًا بك في ابن حكيم بلاست' WHERE key = 'welcome_message';

UPDATE categories SET
  name = CASE sort_order
    WHEN 1 THEN 'أطباق فوم'
    WHEN 2 THEN 'علب فوم'
    WHEN 3 THEN 'أكواب بلاستيك'
    WHEN 4 THEN 'أطباق بلاستيك'
    WHEN 5 THEN 'شنط وأكياس'
    WHEN 6 THEN 'رول استرتش وفويل'
    WHEN 7 THEN 'أدوات منزلية بلاستيك'
    WHEN 8 THEN 'مستلزمات المطاعم والكافيهات'
    WHEN 9 THEN 'مستلزمات التغليف'
    WHEN 10 THEN 'العروض الخاصة'
  END,
  search_text = CASE sort_order
    WHEN 1 THEN 'اطباق فوم'
    WHEN 2 THEN 'علب فوم'
    WHEN 3 THEN 'اكواب بلاستيك'
    WHEN 4 THEN 'اطباق بلاستيك'
    WHEN 5 THEN 'شنط واكياس'
    WHEN 6 THEN 'رول استرتش وفويل'
    WHEN 7 THEN 'ادوات منزليه بلاستيك'
    WHEN 8 THEN 'مستلزمات المطاعم والكافيهات'
    WHEN 9 THEN 'مستلزمات التغليف'
    WHEN 10 THEN 'العروض الخاصه'
  END,
  kind = CASE WHEN sort_order = 10 THEN 'offers' ELSE 'normal' END,
  is_active = 1,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order BETWEEN 1 AND 10;

-- Hide any legacy/custom categories beyond the new ten-category catalog.
UPDATE categories SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order > 10;

-- Old frozen-food inventory is not valid for the new shop. Archive products safely.
-- Product and order history are preserved; order_items snapshots remain intact.
UPDATE products SET is_active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE is_active = 1;
