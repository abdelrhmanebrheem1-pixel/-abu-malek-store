-- ============================================================
-- طيور ومجمدات أبومالك الهواري — مخطط قاعدة بيانات D1
-- الملف 1: إنشاء الجداول
-- ============================================================

-- ملفات الصور (الملف نفسه محفوظ في Cloudflare KV بالمفتاح kv_key)
CREATE TABLE media (
  id            TEXT PRIMARY KEY,
  kv_key        TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK (kind IN ('product','category','hero','logo','other')),
  mime          TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL CHECK (size_bytes > 0),
  width         INTEGER,
  height        INTEGER,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_media_created ON media(created_at);

-- الأقسام
CREATE TABLE categories (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  search_text     TEXT NOT NULL DEFAULT '',
  kind            TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal','offers')),
  image_media_id  TEXT REFERENCES media(id) ON DELETE SET NULL,
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_categories_sort ON categories(sort_order, id);

-- المنتجات
CREATE TABLE products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id     INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  name            TEXT NOT NULL,
  search_text     TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  price           REAL NOT NULL CHECK (price >= 0),
  sell_unit       TEXT NOT NULL CHECK (sell_unit IN ('kg','piece','pack','carton')),
  image_media_id  TEXT REFERENCES media(id) ON DELETE SET NULL,
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),     -- ظاهر في المتجر
  is_available    INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0,1)),  -- متوفر (يدويًا)
  is_special      INTEGER NOT NULL DEFAULT 0 CHECK (is_special IN (0,1)),    -- عرض خاص
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_active ON products(is_active, is_special);

-- المخزون (صف واحد لكل منتج). CHECK يمنع نزول الكمية تحت الصفر حتى في حالة تزامن الطلبات
CREATE TABLE inventory (
  product_id   INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  quantity     REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  track_stock  INTEGER NOT NULL DEFAULT 0 CHECK (track_stock IN (0,1)),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- العروض: سعر مخفض لمنتج خلال فترة زمنية اختيارية
CREATE TABLE offers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id   INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  title        TEXT NOT NULL DEFAULT '',
  offer_price  REAL NOT NULL CHECK (offer_price >= 0),
  starts_at    TEXT,   -- ISO UTC، NULL = يبدأ فورًا
  ends_at      TEXT,   -- ISO UTC، NULL = بدون نهاية
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_offers_product ON offers(product_id, is_active);

-- العملاء (يُحدَّثون تلقائيًا عند كل طلب، والمفتاح الفريد هو رقم الهاتف)
CREATE TABLE customers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  phone          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  alt_phone      TEXT,
  address        TEXT,
  area           TEXT,
  village        TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_order_at  TEXT
);

-- الطلبات
CREATE TABLE orders (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no        TEXT NOT NULL UNIQUE,
  client_token    TEXT NOT NULL UNIQUE,   -- يمنع تكرار الطلب عند الضغط مرتين أو إعادة الإرسال
  customer_id     INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name   TEXT NOT NULL,
  phone           TEXT NOT NULL,
  alt_phone       TEXT,
  address         TEXT NOT NULL,
  area            TEXT,
  village         TEXT,
  notes           TEXT,
  payment_method  TEXT NOT NULL CHECK (payment_method IN ('cod','instapay','cash_transfer')),
  status          TEXT NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new','reviewing','preparing','out_for_delivery','delivered','cancelled')),
  subtotal        REAL NOT NULL CHECK (subtotal >= 0),        -- قبل الخصم
  discount_total  REAL NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  delivery_fee    REAL NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total           REAL NOT NULL CHECK (total >= 0),
  stock_restored  INTEGER NOT NULL DEFAULT 0 CHECK (stock_restored IN (0,1)),
  delivered_at    TEXT,
  cancelled_at    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_orders_status ON orders(status, id);
CREATE INDEX idx_orders_created ON orders(created_at);
CREATE INDEX idx_orders_phone ON orders(phone);
CREATE INDEX idx_orders_customer ON orders(customer_id);

-- بنود الطلب (نسخة ثابتة من الاسم والسعر وقت الطلب، لا تتأثر بتعديل المنتج أو حذفه لاحقًا)
CREATE TABLE order_items (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id            INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id          INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name        TEXT NOT NULL,
  category_name       TEXT,
  sell_unit           TEXT NOT NULL CHECK (sell_unit IN ('kg','piece','pack','carton')),
  unit_price          REAL NOT NULL CHECK (unit_price >= 0),            -- بعد الخصم
  original_unit_price REAL NOT NULL CHECK (original_unit_price >= 0),   -- قبل الخصم
  quantity            REAL NOT NULL CHECK (quantity > 0),
  line_total          REAL NOT NULL CHECK (line_total >= 0),
  tracked             INTEGER NOT NULL DEFAULT 0 CHECK (tracked IN (0,1)) -- هل خُصمت كميته من المخزون
);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);

-- الإعدادات (مفتاح / قيمة)
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- جلسات الإدارة (المعرّف هو SHA-256 للرمز، فلا يمكن استخراج رمز الجلسة من قاعدة البيانات)
CREATE TABLE admin_sessions (
  id            TEXT PRIMARY KEY,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  ip            TEXT,
  user_agent    TEXT
);
CREATE INDEX idx_admin_sessions_exp ON admin_sessions(expires_at);

-- تحديد عدد المحاولات (تسجيل الدخول / إنشاء الطلبات / تتبع الطلب)
CREATE TABLE rate_limits (
  key       TEXT PRIMARY KEY,
  count     INTEGER NOT NULL,
  reset_at  INTEGER NOT NULL
);
