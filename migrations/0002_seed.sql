-- Default settings and starter categories for Hakim Plast.
INSERT INTO settings (key,value) VALUES
('store_name','حكيم بلاست'),
('store_tagline','تجارة الفوم والبلاستيك ومستلزمات التعبئة والتغليف'),
('phone',''),('whatsapp',''),('address',''),
('description','توريد الفوم والبلاستيك ومستلزمات التعبئة والتغليف للتجار والمطاعم والكافيهات'),
('welcome_message','أهلًا بك في حكيم بلاست'),
('logo_media_id',''),('hero_media_id',''),('hero_show_mobile','1'),('hero_show_desktop','1'),
('privacy_policy','نحترم خصوصيتك. نستخدم بيانات الطلب لتجهيزه والتواصل معك بشأن التوصيل فقط.'),
('delivery_fee','0'),('free_delivery_min','0'),('cod_enabled','1'),
('instapay_enabled','0'),('instapay_details',''),('cash_transfer_enabled','0'),('cash_transfer_details','');
INSERT INTO categories (name,search_text,kind,sort_order) VALUES
('أطباق وعلب فوم','أطباق وعلب فوم وتغليف','normal',1),
('أكواب فوم وبلاستيك','أكواب فوم وبلاستيك','normal',2),
('شنط وأكياس بلاستيك','شنط وأكياس بلاستيك','normal',3),
('علب وعبوات بلاستيك','علب وعبوات بلاستيك','normal',4),
('رولات نايلون واسترتش','رولات نايلون واسترتش','normal',5),
('مستلزمات المطاعم والكافيهات','مستلزمات المطاعم والكافيهات','normal',6),
('أدوات مائدة بلاستيك','أدوات مائدة بلاستيك','normal',7),
('مستلزمات التعبئة والتغليف','مستلزمات التعبئة والتغليف','normal',8),
('العروض الخاصة','العروض الخاصه','offers',9);
