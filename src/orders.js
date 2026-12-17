// الطلبات: إنشاء (الأسعار والمخزون من السيرفر)، التتبع، تغيير الحالة، الإلغاء
import {
  HttpError, ok, readJson, str, round2, nowIso, normalizePhone, isValidPhone, randomDigits,
  rateLimit, clientIp, intId,
} from './utils.js';
import { allSettings, publicSettings } from './settings.js';
import { PRODUCT_SELECT, UNITS, effectivePrice, isPurchasable, validQuantity } from './catalog.js';

export const STATUSES = {
  new: 'طلب جديد',
  reviewing: 'قيد المراجعة',
  preparing: 'جاري التجهيز',
  out_for_delivery: 'خرج للتوصيل',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
};
const PAYMENT_LABELS = { cod: 'الدفع عند الاستلام', instapay: 'تحويل إنستاباي', cash_transfer: 'تحويل كاش' };

const newOrderNo = () => `AM-${randomDigits(6)}`;

export async function createOrder(request, env) {
  const ip = clientIp(request);
  await rateLimit(env, `order:${ip}`, Number(env.ORDER_RATE_LIMIT) || 12, 10 * 60, 'تم إرسال طلبات كثيرة في وقت قصير. حاول بعد قليل');
  const body = await readJson(request, 64 * 1024);

  // ---- بيانات العميل ----
  const c = body.customer && typeof body.customer === 'object' ? body.customer : {};
  const name = str(c.name, { field: 'اسم العميل', required: true, min: 2, max: 80 });
  const phone = normalizePhone(str(c.phone, { field: 'رقم الهاتف', required: true, max: 30 }));
  if (!isValidPhone(phone)) throw new HttpError(400, 'رقم الهاتف غير صحيح. اكتب رقمًا مثل 01012345678');
  let altPhone = normalizePhone(str(c.alt_phone, { field: 'رقم الهاتف البديل', max: 30 }));
  if (altPhone && !isValidPhone(altPhone)) throw new HttpError(400, 'رقم الهاتف البديل غير صحيح');
  altPhone = altPhone || null;
  const address = str(c.address, { field: 'العنوان', required: true, min: 5, max: 300 });
  const area = str(c.area, { field: 'المنطقة', max: 80 }) || null;
  const village = str(c.village, { field: 'القرية', max: 80 }) || null;
  const notes = str(c.notes, { field: 'ملاحظات الطلب', max: 500 }) || null;

  const clientToken = str(body.client_token, { field: 'معرّف الطلب', required: true, min: 16, max: 80 });
  if (!/^[A-Za-z0-9_-]+$/.test(clientToken)) throw new HttpError(400, 'معرّف الطلب غير صحيح');

  // ---- البنود ----
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'السلة فارغة');
  if (body.items.length > 60) throw new HttpError(400, 'عدد المنتجات في الطلب كبير جدًا');
  const wanted = new Map();
  for (const it of body.items) {
    const pid = intId(it?.product_id, 'المنتج');
    const qty = Number(it?.quantity);
    wanted.set(pid, round2((wanted.get(pid) || 0) + qty));
  }

  // الدفع
  const settings = await allSettings(env);
  const pub = publicSettings(settings);
  const paymentMethod = str(body.payment_method, { field: 'طريقة الدفع', required: true, max: 20 });
  if (!pub.payment_methods.some((m) => m.id === paymentMethod)) throw new HttpError(400, 'طريقة الدفع المختارة غير متاحة حاليًا');

  // تكرار نفس الطلب (إعادة إرسال/ضغط مرتين): نرجع الطلب الأول كما هو
  const dup = await env.DB.prepare('SELECT id FROM orders WHERE client_token = ?1').bind(clientToken).first();
  if (dup) return respondCreated(env, dup.id, true);

  const ids = [...wanted.keys()];
  const { results: rows } = await env.DB.prepare(`${PRODUCT_SELECT} WHERE p.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const byId = new Map(rows.map((r) => [r.id, r]));

  const lines = [];
  let subtotal = 0;
  let discountTotal = 0;
  for (const [pid, qty] of wanted) {
    const p = byId.get(pid);
    if (!p) throw new HttpError(409, 'أحد المنتجات لم يعد موجودًا. حدّث السلة وأعد المحاولة', 'item_missing');
    if (!isPurchasable(p)) throw new HttpError(409, `المنتج «${p.name}» غير متوفر حاليًا. احذفه من السلة لإتمام الطلب`, 'item_unavailable');
    if (!validQuantity(p.sell_unit, qty)) {
      throw new HttpError(400, `الكمية المطلوبة من «${p.name}» غير صحيحة (الوحدة: ${UNITS[p.sell_unit].label})`);
    }
    if (p.track_stock && qty > p.stock + 1e-9) {
      throw new HttpError(409, `الكمية المتاحة من «${p.name}» ${p.stock} فقط. عدّل الكمية وأعد المحاولة`, 'insufficient_stock');
    }
    const unit = round2(effectivePrice(p));
    const lineTotal = round2(unit * qty);
    const lineOriginal = round2(p.price * qty);
    subtotal += lineOriginal;
    discountTotal += round2(lineOriginal - lineTotal);
    lines.push({ p, qty, unit, lineTotal });
  }
  subtotal = round2(subtotal);
  discountTotal = round2(discountTotal);
  const afterDiscount = round2(subtotal - discountTotal);
  let deliveryFee = pub.delivery_fee;
  if (pub.free_delivery_min > 0 && afterDiscount >= pub.free_delivery_min) deliveryFee = 0;
  const total = round2(afterDiscount + deliveryFee);

  // ---- حفظ الطلب + البنود + العميل + خصم المخزون في معاملة واحدة ----
  const now = nowIso();
  let orderNo = newOrderNo();
  for (let attempt = 0; attempt < 4; attempt++) {
    const stmts = [
      env.DB.prepare(
        `INSERT INTO customers (phone, name, alt_phone, address, area, village, last_order_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(phone) DO UPDATE SET name = excluded.name, alt_phone = excluded.alt_phone,
           address = excluded.address, area = excluded.area, village = excluded.village, last_order_at = excluded.last_order_at`
      ).bind(phone, name, altPhone, address, area, village, now),
      env.DB.prepare(
        `INSERT INTO orders (order_no, client_token, customer_id, customer_name, phone, alt_phone, address, area, village, notes,
           payment_method, status, subtotal, discount_total, delivery_fee, total, created_at, updated_at)
         VALUES (?1, ?2, (SELECT id FROM customers WHERE phone = ?3), ?4, ?3, ?5, ?6, ?7, ?8, ?9, ?10, 'new', ?11, ?12, ?13, ?14, ?15, ?15)`
      ).bind(orderNo, clientToken, phone, name, altPhone, address, area, village, notes, paymentMethod, subtotal, discountTotal, deliveryFee, total, now),
    ];
    for (const l of lines) {
      const tracked = l.p.track_stock ? 1 : 0;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO order_items (order_id, product_id, product_name, category_name, sell_unit, unit_price, original_unit_price, quantity, line_total, tracked)
           VALUES ((SELECT id FROM orders WHERE order_no = ?1), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
        ).bind(orderNo, l.p.id, l.p.name, l.p.category_name, l.p.sell_unit, l.unit, round2(l.p.price), l.qty, l.lineTotal, tracked)
      );
      if (tracked) {
        // قيد CHECK (quantity >= 0) يُفشل المعاملة كلها إذا نفدت الكمية بسبب طلب متزامن
        stmts.push(
          env.DB.prepare('UPDATE inventory SET quantity = quantity - ?1, updated_at = ?2 WHERE product_id = ?3 AND track_stock = 1').bind(l.qty, now, l.p.id)
        );
      }
    }
    try {
      await env.DB.batch(stmts);
      const row = await env.DB.prepare('SELECT id FROM orders WHERE order_no = ?1').bind(orderNo).first();
      return respondCreated(env, row.id, false);
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.includes('orders.client_token')) {
        const again = await env.DB.prepare('SELECT id FROM orders WHERE client_token = ?1').bind(clientToken).first();
        if (again) return respondCreated(env, again.id, true);
      }
      if (msg.includes('orders.order_no')) {
        orderNo = newOrderNo();
        continue;
      }
      if (msg.includes('CHECK constraint failed') && msg.includes('quantity')) {
        throw new HttpError(409, 'نفدت كمية أحد المنتجات أثناء إتمام الطلب. راجع السلة وأعد المحاولة', 'insufficient_stock');
      }
      throw e;
    }
  }
  throw new HttpError(500, 'تعذّر إنشاء رقم للطلب، حاول مرة أخرى');
}

async function respondCreated(env, orderId, duplicate) {
  const order = await loadOrder(env, { id: orderId });
  const settings = await allSettings(env);
  const method = publicSettings(settings).payment_methods.find((m) => m.id === order.payment_method);
  return ok({ order: customerView(order), payment_details: method?.details || '', duplicate }, duplicate ? 200 : 201);
}

export async function loadOrder(env, { id, orderNo }) {
  const order = id
    ? await env.DB.prepare('SELECT * FROM orders WHERE id = ?1').bind(id).first()
    : await env.DB.prepare('SELECT * FROM orders WHERE order_no = ?1').bind(orderNo).first();
  if (!order) return null;
  const { results } = await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?1 ORDER BY id').bind(order.id).all();
  order.items = results;
  return order;
}

const itemView = (i) => ({
  product_id: i.product_id,
  name: i.product_name,
  sell_unit: i.sell_unit,
  unit_label: UNITS[i.sell_unit]?.label || '',
  unit_price: i.unit_price,
  original_unit_price: i.original_unit_price,
  quantity: i.quantity,
  line_total: i.line_total,
});

// ما يراه العميل (بدون معرّفات داخلية)
export function customerView(o) {
  return {
    order_no: o.order_no,
    status: o.status,
    status_label: STATUSES[o.status],
    payment_method: o.payment_method,
    payment_label: PAYMENT_LABELS[o.payment_method],
    customer_name: o.customer_name,
    phone: o.phone,
    address: o.address,
    area: o.area,
    village: o.village,
    notes: o.notes,
    subtotal: o.subtotal,
    discount_total: o.discount_total,
    delivery_fee: o.delivery_fee,
    total: o.total,
    created_at: o.created_at,
    updated_at: o.updated_at,
    items: o.items.map(itemView),
  };
}

// ما تراه الإدارة
export function adminView(o) {
  return { ...customerView(o), id: o.id, alt_phone: o.alt_phone, delivered_at: o.delivered_at, cancelled_at: o.cancelled_at, stock_restored: !!o.stock_restored };
}

export async function trackOrder(request, env) {
  await rateLimit(env, `track:${clientIp(request)}`, 40, 10 * 60);
  const body = await readJson(request, 4096);
  const orderNo = str(body.order_no, { field: 'رقم الطلب', required: true, max: 30 }).toUpperCase().replace(/\s+/g, '');
  const phone = normalizePhone(str(body.phone, { field: 'رقم الهاتف', required: true, max: 30 }));
  const order = await loadOrder(env, { orderNo });
  // نفس الرسالة في الحالتين حتى لا يمكن تخمين أرقام الطلبات
  if (!order || order.phone !== phone) throw new HttpError(404, 'لم نعثر على طلب بهذه البيانات. تأكد من رقم الطلب ورقم الهاتف');
  return ok({ order: customerView(order) });
}

// ---------- الإدارة ----------
export async function setOrderStatus(env, orderId, status) {
  if (!STATUSES[status]) throw new HttpError(400, 'حالة الطلب غير صحيحة');
  const order = await env.DB.prepare('SELECT id, status FROM orders WHERE id = ?1').bind(orderId).first();
  if (!order) throw new HttpError(404, 'الطلب غير موجود');
  if (order.status === status) return;
  if (order.status === 'cancelled') throw new HttpError(409, 'هذا الطلب ملغي ولا يمكن تغيير حالته. أنشئ طلبًا جديدًا للعميل إذا لزم');
  const now = nowIso();

  if (status === 'cancelled') {
    if (order.status === 'delivered') throw new HttpError(409, 'لا يمكن إلغاء طلب تم تسليمه');
    // نعيد المخزون مرة واحدة فقط: الشرط stock_restored = 0 داخل معاملة واحدة يمنع التكرار حتى مع الضغط المزدوج
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE inventory
           SET quantity = quantity + (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi
                                      WHERE oi.order_id = ?1 AND oi.product_id = inventory.product_id AND oi.tracked = 1),
               updated_at = ?2
         WHERE product_id IN (SELECT product_id FROM order_items WHERE order_id = ?1 AND tracked = 1 AND product_id IS NOT NULL)
           AND EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND stock_restored = 0 AND status NOT IN ('cancelled','delivered'))`
      ).bind(orderId, now),
      env.DB.prepare(
        `UPDATE orders SET status = 'cancelled', stock_restored = 1, cancelled_at = ?2, updated_at = ?2
         WHERE id = ?1 AND stock_restored = 0 AND status NOT IN ('cancelled','delivered')`
      ).bind(orderId, now),
    ]);
    return;
  }

  await env.DB.prepare(
    `UPDATE orders SET status = ?2, updated_at = ?3, delivered_at = CASE WHEN ?2 = 'delivered' THEN ?3 ELSE delivered_at END
     WHERE id = ?1 AND status != 'cancelled'`
  ).bind(orderId, status, now).run();
}
