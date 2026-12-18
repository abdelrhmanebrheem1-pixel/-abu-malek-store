-- Rebrand the storefront as Hakim Plast (foam and plastic supplies).
-- Preserve order/customer history and all uploaded media; old products remain stored.
UPDATE settings SET value='حكيم بلاست' WHERE key='store_name';
UPDATE settings SET value='تجارة الفوم والبلاستيك ومستلزمات التعبئة والتغليف' WHERE key='store_tagline';
UPDATE settings SET value='متجر متخصص في بيع الفوم والبلاستيك ومستلزمات التعبئة والتغليف' WHERE key='description';
UPDATE settings SET value='أهلًا بك في حكيم بلاست' WHERE key='welcome_message';
UPDATE settings SET value='' WHERE key IN ('logo_media_id','hero_media_id');

INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'أطباق وعلب فوم','أطباق وعلب فوم وتغليف','normal',1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=1);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'أكواب فوم وبلاستيك','أكواب فوم وبلاستيك','normal',2
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=2);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'شنط وأكياس بلاستيك','شنط وأكياس بلاستيك','normal',3
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=3);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'علب وعبوات بلاستيك','علب وعبوات بلاستيك','normal',4
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=4);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'رولات نايلون واسترتش','رولات نايلون واسترتش','normal',5
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=5);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'مستلزمات المطاعم والكافيهات','مستلزمات المطاعم والكافيهات','normal',6
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=6);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'أدوات مائدة بلاستيك','أدوات مائدة بلاستيك','normal',7
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=7);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'مستلزمات التعبئة والتغليف','مستلزمات التعبئة والتغليف','normal',8
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=8);
INSERT INTO categories (name,search_text,kind,sort_order)
SELECT 'العروض الخاصة','العروض الخاصه','offers',9
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE sort_order=9);

UPDATE categories SET
 name=CASE sort_order
  WHEN 1 THEN 'أطباق وعلب فوم' WHEN 2 THEN 'أكواب فوم وبلاستيك'
  WHEN 3 THEN 'شنط وأكياس بلاستيك' WHEN 4 THEN 'علب وعبوات بلاستيك'
  WHEN 5 THEN 'رولات نايلون واسترتش' WHEN 6 THEN 'مستلزمات المطاعم والكافيهات'
  WHEN 7 THEN 'أدوات مائدة بلاستيك' WHEN 8 THEN 'مستلزمات التعبئة والتغليف'
  WHEN 9 THEN 'العروض الخاصة' END,
 search_text=CASE sort_order
  WHEN 1 THEN 'أطباق وعلب فوم وتغليف' WHEN 2 THEN 'أكواب فوم وبلاستيك'
  WHEN 3 THEN 'شنط وأكياس بلاستيك' WHEN 4 THEN 'علب وعبوات بلاستيك'
  WHEN 5 THEN 'رولات نايلون واسترتش' WHEN 6 THEN 'مستلزمات المطاعم والكافيهات'
  WHEN 7 THEN 'أدوات مائدة بلاستيك' WHEN 8 THEN 'مستلزمات التعبئة والتغليف'
  WHEN 9 THEN 'العروض الخاصة' END,
 kind=CASE WHEN sort_order=9 THEN 'offers' ELSE 'normal' END,
 image_media_id=NULL,is_active=1,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order BETWEEN 1 AND 9;
UPDATE categories SET is_active=0,image_media_id=NULL,
 updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE sort_order>9;
-- Hide legacy iron catalogue entries without deleting products or historical order snapshots.
UPDATE products SET is_active=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE is_active=1;
