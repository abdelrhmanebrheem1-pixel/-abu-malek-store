// واجهات لوحة الإدارة (كلها تتطلب جلسة صالحة — يتم التحقق في index.js)
import {
  HttpError, ok, readJson, str, num, bool01, intId, isoDateOrNull, nowIso, round2,
  normalizeArabic, likeEscape, cairoDay, TZ,
} from './utils.js';
import { PRODUCT_SELECT, OFFER_SQL, UNITS, shapeProduct, isPurchasable } from './catalog.js';
import { mediaExists, deleteMedia, mediaUrl } from './media.js';
import { loadOrder, adminView, setOrderStatus, STATUSES } from './orders.js';

// =============== الإحصائيات ===============
export async function stats(env) {
  const one = (sql) => env.DB.prepare(sql).first();
  const [orders, products, customers] = await Promise.all([
    one(`SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_orders,
                SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total END), 0) AS sales_total,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN total END), 0) AS sales_delivered,
                COALESCE(SUM(CASE WHEN status = 'cancelled' THEN total END), 0) AS cancelled_value
         FROM orders`),
    one(`SELECT COUNT(*) AS total,
                SUM(CASE WHEN p.is_available = 0 OR (COALESCE(i.track_stock,0) = 1 AND i.quantity <= 0) THEN 1 ELSE 0 END) AS unavailable
         FROM products p LEFT JOIN inventory i ON i.product_id = p.id`),
    one('SELECT COUNT(*) AS total FROM customers'),
  ]);
  return ok({
    stats: {
      orders_total: orders.total || 0,
      orders_new: orders.new_orders || 0,
      orders_cancelled: orders.cancelled || 0,
      sales_total: round2(orders.sales_total),
      sales_delivered: round2(orders.sales_delivered),
      cancelled_value: round2(orders.cancelled_value),
      products_total: products.total || 0,
      products_unavailable: products.unavailable || 0,
      customers_total: customers.total || 0,
    },
  });
}

export async function reports(env) {
  const since = new Date(Date.now() - 366 * 86400000).toISOString();
  const [rowsRes, topProducts, topCategories] = await Promise.all([
    env.DB.prepare(`SELECT created_at, total FROM orders WHERE status != 'cancelled' AND created_at >= ?1`).bind(since).all(),
    env.DB.prepare(
      `SELECT oi.product_name AS name, oi.sell_unit, SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue, COUNT(DISTINCT oi.order_id) AS orders
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY oi.product_name, oi.sell_unit ORDER BY revenue DESC LIMIT 10`
    ).all(),
    env.DB.prepare(
      `SELECT COALESCE(oi.category_name, 'بدون قسم') AS name, COUNT(DISTINCT oi.order_id) AS orders, SUM(oi.line_total) AS revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY COALESCE(oi.category_name, 'بدون قسم') ORDER BY orders DESC, revenue DESC LIMIT 10`
    ).all(),
  ]);

  const daily = new Map();
  const monthly = new Map();
  for (const r of rowsRes.results) {
    const day = cairoDay(r.created_at);
    const month = day.slice(0, 7);
    for (const [m, key] of [[daily, day], [monthly, month]]) {
      const cur = m.get(key) || { orders: 0, sales: 0 };
      cur.orders += 1;
      cur.sales = round2(cur.sales + r.total);
      m.set(key, cur);
    }
  }
  // آخر 14 يومًا و12 شهرًا (بما فيها الأيام الخالية)
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const key = cairoDay(new Date(Date.now() - i * 86400000).toISOString());
    days.push({ day: key, ...(daily.get(key) || { orders: 0, sales: 0 }) });
  }
  const months = [];
  const todayKey = cairoDay(new Date().toISOString());
  let y = Number(todayKey.slice(0, 4));
  let mo = Number(todayKey.slice(5, 7));
  for (let i = 0; i < 12; i++) {
    const key = `${y}-${String(mo).padStart(2, '0')}`;
    months.unshift({ month: key, ...(monthly.get(key) || { orders: 0, sales: 0 }) });
    mo -= 1;
    if (mo === 0) { mo = 12; y -= 1; }
  }
  const unitLabel = (u) => UNITS[u]?.label || '';
  return ok({
    daily: days,
    monthly: months,
    top_products: topProducts.results.map((r) => ({ ...r, unit_label: unitLabel(r.sell_unit), revenue: round2(r.revenue) })),
    top_categories: topCategories.results.map((r) => ({ ...r, revenue: round2(r.revenue) })),
    timezone: TZ,
  });
}

// =============== الطلبات ===============
export async function listOrders(env, url) {
  const q = url.searchParams;
  const where = [];
  const params = [];
  const status = q.get('status');
  if (status) {
    if (!STATUSES[status]) throw new HttpError(400, 'حالة غير صحيحة');
    where.push('o.status = ?');
    params.push(status);
  }
  const term = (q.get('q') || '').trim().slice(0, 60);
  if (term) {
    const like = `%${likeEscape(term)}%`;
    where.push(`(o.order_no LIKE ? ESCAPE '\\' OR o.customer_name LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  const limit = Math.min(100, Math.max(1, Number(q.get('limit')) || 30));
  const offset = Math.max(0, Number(q.get('offset')) || 0);
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [list, count] = await Promise.all([
    env.DB.prepare(
      `SELECT o.id, o.order_no, o.customer_name, o.phone, o.status, o.total, o.payment_method, o.created_at,
              (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS items_count
       FROM orders o ${w} ORDER BY o.id DESC LIMIT ? OFFSET ?`
    ).bind(...params, limit, offset).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM orders o ${w}`).bind(...params).first(),
  ]);
  return ok({ orders: list.results.map((o) => ({ ...o, status_label: STATUSES[o.status] })), total: count.n });
}

export async function getOrder(env, id) {
  const o = await loadOrder(env, { id: intId(id, 'الطلب') });
  if (!o) throw new HttpError(404, 'الطلب غير موجود');
  return ok({ order: adminView(o) });
}

export async function updateOrderStatus(request, env, id) {
  const body = await readJson(request, 2048);
  const orderId = intId(id, 'الطلب');
  await setOrderStatus(env, orderId, str(body.status, { field: 'الحالة', required: true, max: 30 }));
  return getOrder(env, orderId);
}

// =============== الأقسام ===============
const catRow = (c) => ({
  id: c.id, name: c.name, kind: c.kind, is_active: !!c.is_active, sort_order: c.sort_order,
  image_media_id: c.image_media_id, image_url: mediaUrl(c.image_media_id), products_count: c.products_count ?? 0,
});

export async function listCategories(env) {
  const { results } = await env.DB.prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM products WHERE category_id = c.id) AS products_count FROM categories c ORDER BY c.sort_order, c.id`
  ).all();
  return ok({ categories: results.map(catRow) });
}

async function categoryInput(env, body) {
  const name = str(body.name, { field: 'اسم القسم', required: true, min: 2, max: 60 });
  const image = str(body.image_media_id, { field: 'الصورة', max: 64 }) || null;
  if (image && !(await mediaExists(env, image))) throw new HttpError(400, 'صورة القسم غير موجودة، ارفعها من جديد');
  return { name, image, active: bool01(body.is_active, 1) };
}

export async function createCategory(request, env) {
  const body = await readJson(request, 8192);
  const { name, image, active } = await categoryInput(env, body);
  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories').first();
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO categories (name, search_text, kind, image_media_id, is_active, sort_order, created_at, updated_at)
     VALUES (?1, ?2, 'normal', ?3, ?4, ?5, ?6, ?6)`
  ).bind(name, normalizeArabic(name), image, active, max.m + 1, now).run();
  return listCategories(env);
}

export async function updateCategory(request, env, id) {
  const catId = intId(id, 'القسم');
  const old = await env.DB.prepare('SELECT * FROM categories WHERE id = ?1').bind(catId).first();
  if (!old) throw new HttpError(404, 'القسم غير موجود');
  const body = await readJson(request, 8192);
  const { name, image, active } = await categoryInput(env, body);
  await env.DB.prepare(
    'UPDATE categories SET name = ?2, search_text = ?3, image_media_id = ?4, is_active = ?5, updated_at = ?6 WHERE id = ?1'
  ).bind(catId, name, normalizeArabic(name), image, active, nowIso()).run();
  if (old.image_media_id && old.image_media_id !== image) await deleteMedia(env, old.image_media_id);
  return listCategories(env);
}

export async function deleteCategory(env, id) {
  const catId = intId(id, 'القسم');
  const cat = await env.DB.prepare('SELECT * FROM categories WHERE id = ?1').bind(catId).first();
  if (!cat) throw new HttpError(404, 'القسم غير موجود');
  if (cat.kind === 'offers') throw new HttpError(409, 'قسم «العروض الخاصة» أساسي ولا يمكن حذفه. يمكنك تعطيله فقط');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id = ?1').bind(catId).first();
  if (n.n > 0) throw new HttpError(409, `لا يمكن حذف القسم لأنه يحتوي على ${n.n} منتج. انقل المنتجات إلى قسم آخر أو احذفها أولًا`);
  await env.DB.prepare('DELETE FROM categories WHERE id = ?1').bind(catId).run();
  await deleteMedia(env, cat.image_media_id);
  return listCategories(env);
}

export async function reorderCategories(request, env) {
  const body = await readJson(request, 8192);
  if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 200) throw new HttpError(400, 'ترتيب الأقسام غير صحيح');
  const ids = body.ids.map((x) => intId(x, 'القسم'));
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'ترتيب الأقسام غير صحيح');
  const now = nowIso();
  await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE categories SET sort_order = ?2, updated_at = ?3 WHERE id = ?1').bind(id, i + 1, now)));
  return listCategories(env);
}

// =============== المنتجات ===============
async function productInput(env, body) {
  const name = str(body.name, { field: 'اسم المنتج', required: true, min: 2, max: 120 });
  const description = str(body.description, { field: 'الوصف', max: 1000 });
  const price = round2(num(body.price, { field: 'السعر', min: 0, max: 1000000 }));
  const unit = str(body.sell_unit, { field: 'وحدة البيع', required: true, max: 10 });
  if (!UNITS[unit]) throw new HttpError(400, 'وحدة البيع غير صحيحة');
  let categoryId = null;
  if (body.category_id !== null && body.category_id !== undefined && body.category_id !== '') {
    categoryId = intId(body.category_id, 'القسم');
    const c = await env.DB.prepare('SELECT id, kind FROM categories WHERE id = ?1').bind(categoryId).first();
    if (!c) throw new HttpError(400, 'القسم المختار غير موجود');
    if (c.kind === 'offers') throw new HttpError(400, 'اختر قسمًا عاديًا للمنتج. لإظهاره في العروض فعّل خيار «عرض خاص» أو أنشئ عرضًا');
  }
  const image = str(body.image_media_id, { field: 'الصورة', max: 64 }) || null;
  if (image && !(await mediaExists(env, image))) throw new HttpError(400, 'صورة المنتج غير موجودة، ارفعها من جديد');
  const track = bool01(body.track_stock, 0);
  const stock = track ? num(body.stock_quantity, { field: 'الكمية المتاحة', min: 0, max: 1000000 }) : num(body.stock_quantity, { field: 'الكمية المتاحة', min: 0, max: 1000000, required: false }) ?? 0;
  return {
    name, description, price, unit, categoryId, image, track, stock,
    active: bool01(body.is_active, 1), available: bool01(body.is_available, 1), special: bool01(body.is_special, 0),
  };
}

const adminProduct = (row) => ({
  ...shapeProduct(row),
  is_active: !!row.is_active,
  is_available: !!row.is_available,
  is_special_flag: !!row.is_special,
  track_stock: !!row.track_stock,
  stock: row.stock,
  image_media_id: row.image_media_id,
  has_active_offer: row.offer_price !== null && row.offer_price < row.price,
  purchasable: isPurchasable(row),
});

export async function listProductsAdmin(env, url) {
  const q = url.searchParams;
  const where = [];
  const params = [];
  const cat = q.get('category');
  if (cat) { where.push('p.category_id = ?'); params.push(intId(cat, 'القسم')); }
  const term = normalizeArabic(q.get('q') || '').slice(0, 60);
  if (term) { where.push(`p.search_text LIKE ? ESCAPE '\\'`); params.push(`%${likeEscape(term)}%`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 100));
  const offset = Math.max(0, Number(q.get('offset')) || 0);
  const { results } = await env.DB.prepare(`${PRODUCT_SELECT} ${w} ORDER BY p.id DESC LIMIT ? OFFSET ?`).bind(...params, limit, offset).all();
  return ok({ products: results.map(adminProduct) });
}

async function productById(env, id) {
  const row = await env.DB.prepare(`${PRODUCT_SELECT} WHERE p.id = ?1`).bind(id).first();
  if (!row) throw new HttpError(404, 'المنتج غير موجود');
  return row;
}

export async function createProduct(request, env) {
  const body = await readJson(request, 16 * 1024);
  const d = await productInput(env, body);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO products (category_id, name, search_text, description, price, sell_unit, image_media_id, is_active, is_available, is_special, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`
    ).bind(d.categoryId, d.name, normalizeArabic(`${d.name} ${d.description}`), d.description, d.price, d.unit, d.image, d.active, d.available, d.special, now),
    env.DB.prepare('INSERT INTO inventory (product_id, quantity, track_stock, updated_at) VALUES (last_insert_rowid(), ?1, ?2, ?3)').bind(d.stock, d.track ? 1 : 0, now),
  ]);
  const row = await env.DB.prepare(`${PRODUCT_SELECT} ORDER BY p.id DESC LIMIT 1`).first();
  return ok({ product: adminProduct(row) }, 201);
}

export async function updateProduct(request, env, id) {
  const pid = intId(id, 'المنتج');
  const oldRow = await productById(env, pid);
  const body = await readJson(request, 16 * 1024);
  const d = await productInput(env, body);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE products SET category_id = ?2, name = ?3, search_text = ?4, description = ?5, price = ?6, sell_unit = ?7,
         image_media_id = ?8, is_active = ?9, is_available = ?10, is_special = ?11, updated_at = ?12 WHERE id = ?1`
    ).bind(pid, d.categoryId, d.name, normalizeArabic(`${d.name} ${d.description}`), d.description, d.price, d.unit, d.image, d.active, d.available, d.special, now),
    env.DB.prepare(
      `INSERT INTO inventory (product_id, quantity, track_stock, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(product_id) DO UPDATE SET quantity = excluded.quantity, track_stock = excluded.track_stock, updated_at = excluded.updated_at`
    ).bind(pid, d.stock, d.track ? 1 : 0, now),
  ]);
  if (oldRow.image_media_id && oldRow.image_media_id !== d.image) await deleteMedia(env, oldRow.image_media_id);
  return ok({ product: adminProduct(await productById(env, pid)) });
}

export async function patchProduct(request, env, id) {
  // تبديل سريع: إظهار/إخفاء، متوفر، عرض خاص
  const pid = intId(id, 'المنتج');
  await productById(env, pid);
  const body = await readJson(request, 1024);
  const map = { is_active: 'is_active', is_available: 'is_available', is_special: 'is_special' };
  const sets = [];
  const vals = [];
  for (const [k, col] of Object.entries(map)) {
    if (k in body) { sets.push(`${col} = ?`); vals.push(bool01(body[k])); }
  }
  if (!sets.length) throw new HttpError(400, 'لا توجد تغييرات');
  await env.DB.prepare(`UPDATE products SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...vals, nowIso(), pid).run();
  return ok({ product: adminProduct(await productById(env, pid)) });
}

export async function deleteProduct(env, id) {
  const pid = intId(id, 'المنتج');
  const row = await productById(env, pid);
  await env.DB.prepare('DELETE FROM products WHERE id = ?1').bind(pid).run(); // يحذف المخزون والعروض تلقائيًا
  await deleteMedia(env, row.image_media_id);
  return ok({ message: 'تم حذف المنتج نهائيًا' });
}

// =============== العروض ===============
const offerRow = (o) => {
  const now = new Date().toISOString();
  const running = !!o.is_active && (!o.starts_at || o.starts_at <= now) && (!o.ends_at || o.ends_at >= now);
  return {
    id: o.id, product_id: o.product_id, product_name: o.product_name, regular_price: o.regular_price, title: o.title,
    offer_price: o.offer_price, starts_at: o.starts_at, ends_at: o.ends_at, is_active: !!o.is_active, running,
    expired: !!o.ends_at && o.ends_at < now, upcoming: !!o.starts_at && o.starts_at > now,
    discount_percent: o.regular_price > 0 ? Math.round(((o.regular_price - o.offer_price) / o.regular_price) * 100) : 0,
  };
};

export async function listOffers(env) {
  const { results } = await env.DB.prepare(
    `SELECT o.*, p.name AS product_name, p.price AS regular_price FROM offers o JOIN products p ON p.id = o.product_id ORDER BY o.id DESC`
  ).all();
  return ok({ offers: results.map(offerRow) });
}

async function offerInput(env, body) {
  const productId = intId(body.product_id, 'المنتج');
  const p = await env.DB.prepare('SELECT id, price FROM products WHERE id = ?1').bind(productId).first();
  if (!p) throw new HttpError(400, 'المنتج المختار غير موجود');
  const offerPrice = round2(num(body.offer_price, { field: 'سعر العرض', min: 0, max: 1000000 }));
  if (offerPrice >= p.price) throw new HttpError(400, `سعر العرض يجب أن يكون أقل من السعر الحالي للمنتج (${p.price})`);
  const startsAt = isoDateOrNull(body.starts_at, 'تاريخ البداية');
  const endsAt = isoDateOrNull(body.ends_at, 'تاريخ النهاية');
  if (startsAt && endsAt && endsAt <= startsAt) throw new HttpError(400, 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية');
  return { productId, offerPrice, startsAt, endsAt, title: str(body.title, { field: 'عنوان العرض', max: 80 }), active: bool01(body.is_active, 1) };
}

export async function createOffer(request, env) {
  const d = await offerInput(env, await readJson(request, 4096));
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO offers (product_id, title, offer_price, starts_at, ends_at, is_active, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`
  ).bind(d.productId, d.title, d.offerPrice, d.startsAt, d.endsAt, d.active, now).run();
  return listOffers(env);
}

export async function updateOffer(request, env, id) {
  const oid = intId(id, 'العرض');
  const exists = await env.DB.prepare('SELECT id FROM offers WHERE id = ?1').bind(oid).first();
  if (!exists) throw new HttpError(404, 'العرض غير موجود');
  const d = await offerInput(env, await readJson(request, 4096));
  await env.DB.prepare(
    `UPDATE offers SET product_id = ?2, title = ?3, offer_price = ?4, starts_at = ?5, ends_at = ?6, is_active = ?7, updated_at = ?8 WHERE id = ?1`
  ).bind(oid, d.productId, d.title, d.offerPrice, d.startsAt, d.endsAt, d.active, nowIso()).run();
  return listOffers(env);
}

export async function toggleOffer(request, env, id) {
  const oid = intId(id, 'العرض');
  const body = await readJson(request, 1024);
  const r = await env.DB.prepare('UPDATE offers SET is_active = ?2, updated_at = ?3 WHERE id = ?1').bind(oid, bool01(body.is_active), nowIso()).run();
  if (!r.meta.changes) throw new HttpError(404, 'العرض غير موجود');
  return listOffers(env);
}

export async function deleteOffer(env, id) {
  await env.DB.prepare('DELETE FROM offers WHERE id = ?1').bind(intId(id, 'العرض')).run();
  return listOffers(env);
}

// =============== العملاء ===============
export async function listCustomers(env, url) {
  const term = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const params = [];
  let w = '';
  if (term) {
    const like = `%${likeEscape(term)}%`;
    w = `WHERE c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.address LIKE ? ESCAPE '\\'`;
    params.push(like, like, like);
  }
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 100));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.name, c.phone, c.alt_phone, c.address, c.area, c.village, c.created_at, c.last_order_at,
            COUNT(CASE WHEN o.status != 'cancelled' THEN 1 END) AS orders_count,
            COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total END), 0) AS total_spent
     FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
     ${w} GROUP BY c.id ORDER BY c.last_order_at DESC, c.id DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();
  return ok({ customers: results.map((c) => ({ ...c, total_spent: round2(c.total_spent) })) });
}

export { OFFER_SQL };
