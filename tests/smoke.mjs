// اختبار شامل للـ API يعمل على نسخة محلية:   wrangler dev --var ADMIN_PASSWORD:...   ثم   npm run test:smoke
// المتغيرات: BASE_URL (الافتراضي http://localhost:8787) و ADMIN_PASSWORD
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:8787';
const USER = process.env.ADMIN_USERNAME || 'test-admin';
const PASS = process.env.ADMIN_PASSWORD || 'Test-Pass-12345';
const fx = (n) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', n));

let cookie = '';
let requestCounter = 1;
let passed = 0;
let failed = 0;
const failures = [];

function check(cond, label, extra) {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; failures.push(label); console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
}
const section = (t) => console.log(`\n▶ ${t}`);

async function call(method, path, { body, raw, headers = {}, auth = true, xrw = true } = {}) {
  const h = { ...headers, 'cf-connecting-ip': `192.0.2.${(requestCounter++ % 250) + 1}` };
  if (xrw) h['x-requested-with'] = 'abumalek';
  if (auth && cookie) h.cookie = cookie;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0].includes('=') && !/Max-Age=0/i.test(setCookie) ? setCookie.split(';')[0] : '';
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, headers: res.headers };
}
const A = (method, path, body) => call(method, path, { body });

const uploadImg = async (name, kind, ct = 'image/webp') => {
  const r = await call('POST', `/api/admin/media?kind=${kind}&w=320&h=240`, { raw: fx(name), headers: { 'content-type': ct } });
  return r;
};

async function main() {
  section('الصحة والواجهة والرؤوس الأمنية');
  let r = await call('GET', '/api/health', { auth: false });
  check(r.status === 200 && r.data.ok, 'health يعمل');
  check(r.headers.get('x-content-type-options') === 'nosniff' && /default-src 'self'/.test(r.headers.get('content-security-policy') || ''), 'رؤوس الأمان موجودة');
  const home = await fetch(BASE + '/');
  check(home.status === 200 && /text\/html/.test(home.headers.get('content-type')), 'الصفحة الرئيسية تُقدَّم');
  const adminPage = await fetch(BASE + '/admin/');
  check(adminPage.status === 200, 'صفحة الإدارة تُقدَّم');

  section('الأمان وتسجيل الدخول');
  r = await call('GET', '/api/admin/stats', { auth: false });
  check(r.status === 401, 'واجهة الإدارة بدون جلسة = 401', r.data);
  r = await call('POST', '/api/admin/login', { body: { username: USER, password: 'wrong' }, auth: false });
  check(r.status === 401 && /غير صحيحة/.test(r.data.error), 'كلمة مرور خاطئة تُرفض برسالة عربية', r.data);
  r = await call('POST', '/api/admin/login', { body: { username: USER, password: PASS }, auth: false, xrw: false });
  check(r.status === 403, 'رفض الطلب المعدِّل بدون ترويسة X-Requested-With');
  r = await call('POST', '/api/admin/login', { body: { password: PASS }, headers: { origin: 'https://evil.example' }, auth: false });
  check(r.status === 403, 'رفض الطلب القادم من مصدر مختلف (Origin)');
  r = await call('POST', '/api/admin/login', { body: { username: USER, password: PASS }, auth: false });
  check(r.status === 200 && cookie.includes('am_session='), 'تسجيل الدخول الصحيح ينشئ كوكي الجلسة', r.data);
  check(/HttpOnly/i.test(r.headers.get('set-cookie')) && /SameSite=Strict/i.test(r.headers.get('set-cookie')), 'الكوكي HttpOnly + SameSite=Strict');
  r = await A('GET', '/api/admin/session');
  check(r.data.authenticated === true, 'فحص الجلسة');

  section('الأقسام');
  r = await A('GET', '/api/admin/categories');
  const cats = r.data.categories;
  check(cats.length === 11 && cats[0].name === 'جملة' && cats[1].name === 'قطاعي' && cats[10].kind === 'offers', 'أقسام ابن الحكيم بلاست موجودة بالترتيب', cats?.map((c) => c.name));
  const catPoultry = cats.find((c) => c.name === 'أطباق وعلب فوم');
  const catLiver = cats.find((c) => c.name === 'علب وعبوات بلاستيك');
  const catFish = cats.find((c) => c.name === 'أكواب فوم وبلاستيك');
  const catOffers = cats.find((c) => c.kind === 'offers');
  r = await A('POST', '/api/admin/categories', { name: 'قسم اختبار' });
  const testCat = r.data.categories.find((c) => c.name === 'قسم اختبار');
  check(r.status === 200 && testCat, 'إضافة قسم');
  r = await A('POST', '/api/admin/categories', { name: '' });
  check(r.status === 400, 'اسم قسم فارغ يُرفض', r.data);
  r = await A('PUT', `/api/admin/categories/${testCat.id}`, { name: 'قسم اختبار معدّل', is_active: true });
  check(r.data.categories.some((c) => c.name === 'قسم اختبار معدّل'), 'تعديل قسم');
  const order0 = r.data.categories.map((c) => c.id);
  const reordered = [order0[1], order0[0], ...order0.slice(2)];
  r = await A('POST', '/api/admin/categories/reorder', { ids: reordered });
  check(r.data.categories[0].id === order0[1] && r.data.categories[1].id === order0[0], 'تغيير ترتيب الأقسام');
  r = await A('POST', '/api/admin/categories/reorder', { ids: order0 });
  r = await A('DELETE', `/api/admin/categories/${catOffers.id}`);
  check(r.status === 409, 'قسم العروض الأساسي لا يُحذف');

  section('رفع الصور (KV)');
  r = await uploadImg('sample.webp', 'product');
  check(r.status === 201 && r.data.media.mime === 'image/webp', 'رفع WebP', r.data);
  const imgWebp = r.data.media;
  r = await uploadImg('sample.jpg', 'product', 'image/jpeg');
  check(r.status === 201 && r.data.media.mime === 'image/jpeg', 'رفع JPEG (للمتصفحات التي لا تدعم تحويل WebP)');
  const imgJpg = r.data.media;
  r = await uploadImg('fake.svg', 'product', 'image/svg+xml');
  check(r.status === 415, 'رفض SVG (حماية XSS)', r.data);
  r = await call('POST', '/api/admin/media?kind=product', { raw: Buffer.from('hello world not an image'), headers: { 'content-type': 'image/webp' } });
  check(r.status === 415, 'رفض ملف ليس صورة حتى لو ادّعى أنه WebP');
  const big = Buffer.concat([fx('sample.webp'), Buffer.alloc(1700 * 1024)]);
  r = await call('POST', '/api/admin/media?kind=product', { raw: big, headers: { 'content-type': 'image/webp' } });
  check(r.status === 413, 'رفض صورة أكبر من الحد المسموح', r.data);
  r = await call('POST', '/api/admin/media?kind=product', { raw: Buffer.alloc(0), headers: { 'content-type': 'image/webp' } });
  check(r.status === 400, 'رفض رفع بدون محتوى');
  r = await call('POST', '/api/admin/media?kind=product', { raw: fx('sample.webp'), headers: { 'content-type': 'image/webp' }, auth: false });
  check(r.status === 401, 'الرفع بدون جلسة مرفوض');
  r = await call('GET', imgWebp.url, { auth: false });
  check(r.status === 200 && r.headers.get('content-type') === 'image/webp' && r.data.byteLength === fx('sample.webp').length, 'الصورة تُعرض من KV بنفس حجمها');
  check(/immutable/.test(r.headers.get('cache-control')), 'الصورة لها كاش طويل');
  r = await call('GET', '/api/media/' + 'a'.repeat(32), { auth: false });
  check(r.status === 404, 'صورة غير موجودة = 404');

  section('المنتجات');
  r = await A('POST', '/api/admin/products', { name: 'سيخ حديد تسليح', category_id: catPoultry.id, description: 'سيخ حديد للاستخدام اليومي', price: 100, sell_unit: 'kg', image_media_id: imgWebp.id, track_stock: true, stock_quantity: 10, is_active: true, is_available: true });
  check(r.status === 201 && r.data.product.id, 'إضافة منتج بالوزن مع صورة ومخزون', r.data);
  const pKg = r.data.product;
  r = await A('POST', '/api/admin/products', { name: 'ماسورة حديد', category_id: catLiver.id, description: 'ماسورة حديد للاستخدامات العامة', price: 45.5, sell_unit: 'pack', track_stock: true, stock_quantity: 2 });
  const pPack = r.data.product;
  check(r.status === 201 && pPack.unit_label === 'عبوة', 'إضافة منتج بالعبوة');
  r = await A('POST', '/api/admin/products', { name: 'زاوية حديد', category_id: catFish.id, price: 80, sell_unit: 'kg', track_stock: false });
  const pFish = r.data.product;
  check(r.status === 201 && pFish.available, 'منتج بدون تتبع مخزون');
  r = await A('POST', '/api/admin/products', { name: 'منتج مخفي', category_id: catFish.id, price: 10, sell_unit: 'piece', is_active: false });
  const pHidden = r.data.product;
  r = await A('POST', '/api/admin/products', { name: 'منتج غير متوفر', category_id: catFish.id, price: 10, sell_unit: 'piece', is_available: false });
  const pOut = r.data.product;
  r = await A('POST', '/api/admin/products', { name: 'x', price: -5, sell_unit: 'kg' });
  check(r.status === 400, 'اسم قصير/سعر سالب يُرفض', r.data);
  r = await A('POST', '/api/admin/products', { name: 'منتج صحيح', price: 5, sell_unit: 'dozen' });
  check(r.status === 400 && /وحدة/.test(r.data.error), 'وحدة بيع غير صحيحة تُرفض');
  r = await A('POST', '/api/admin/products', { name: 'منتج قسم العروض', price: 5, sell_unit: 'kg', category_id: catOffers.id });
  check(r.status === 400, 'لا يمكن وضع منتج داخل قسم العروض مباشرة');
  r = await A('POST', '/api/admin/products', { name: 'صورة وهمية', price: 5, sell_unit: 'kg', image_media_id: 'f'.repeat(32) });
  check(r.status === 400, 'معرّف صورة غير موجود يُرفض');
  r = await A('PUT', `/api/admin/products/${pPack.id}`, { name: 'ماسورة حديد', category_id: catLiver.id, description: 'ماسورة حديد للاستخدامات العامة', price: 48, sell_unit: 'pack', track_stock: true, stock_quantity: 2, is_active: true, is_available: true });
  check(r.status === 200 && r.data.product.price === 48, 'تعديل سعر المنتج');
  r = await A('PATCH', `/api/admin/products/${pFish.id}`, { is_special: true });
  check(r.data.product.is_special === true, 'تبديل «عرض خاص» بسرعة');

  section('عرض المنتجات في المتجر');
  r = await call('GET', '/api/products?limit=50', { auth: false });
  const names = r.data.products.map((p) => p.name);
  check(names.includes('سيخ حديد تسليح') && !names.includes('منتج مخفي'), 'المنتج المخفي لا يظهر للزبون');
  const out = r.data.products.find((p) => p.name === 'منتج غير متوفر');
  check(out && out.available === false, 'المنتج غير المتوفر يظهر كغير متوفر');
  check(r.data.products.indexOf(out) > r.data.products.findIndex((p) => p.name === 'سيخ حديد تسليح'), 'غير المتوفر يظهر بعد المتوفر');
  const pubKg = r.data.products.find((p) => p.name === 'سيخ حديد تسليح');
  check(pubKg.image_url === imgWebp.url && pubKg.step === 0.25 && pubKg.unit_price === 100, 'بيانات المنتج للزبون');
  r = await call('GET', `/api/products?category=${catPoultry.id}`, { auth: false });
  check(r.data.products.length === 1 && r.data.products[0].id === pKg.id, 'فلترة بالقسم');
  r = await call('GET', '/api/products?q=' + encodeURIComponent('علبه'), { auth: false });
  check(r.data.products.some((p) => p.id === pPack.id), 'البحث يتجاهل الفرق بين ة/ه');
  r = await call('GET', '/api/products?q=' + encodeURIComponent('اكواب'), { auth: false });
  check(r.data.products.some((p) => p.id === pFish.id), 'البحث باسم القسم يعيد منتجاته (أ/ا)');
  r = await call('GET', '/api/search?q=' + encodeURIComponent('طبق'), { auth: false });
  check(r.data.products.length === 1, 'البحث السريع');
  r = await call('GET', '/api/products?q=' + encodeURIComponent("100%_'--"), { auth: false });
  check(r.status === 200 && r.data.products.length === 0, 'رموز البحث الخاصة لا تكسر الاستعلام');
  r = await call('GET', '/api/products?special=1', { auth: false });
  check(r.data.products.length === 1 && r.data.products[0].id === pFish.id, 'قسم العروض يعرض المنتجات المميزة');
  r = await call('GET', `/api/products?ids=${pKg.id},${pHidden.id},9999`, { auth: false });
  check(r.data.products.length === 1, 'جلب منتجات السلة بالمعرّفات يتجاهل المخفي والمحذوف');

  section('العروض');
  r = await A('POST', '/api/admin/offers', { product_id: pKg.id, offer_price: 120 });
  check(r.status === 400, 'سعر العرض الأعلى من السعر العادي يُرفض', r.data);
  r = await A('POST', '/api/admin/offers', { product_id: pKg.id, offer_price: 80, ends_at: new Date(Date.now() - 3600e3).toISOString() , starts_at: new Date(Date.now() - 7200e3).toISOString() });
  check(r.status === 200 && r.data.offers[0].expired === true, 'عرض منتهٍ يُحفظ لكنه غير فعّال');
  r = await call('GET', `/api/products/${pKg.id}`, { auth: false });
  check(r.data.product.unit_price === 100 && r.data.product.old_price === null, 'العرض المنتهي لا يؤثر على السعر');
  r = await A('POST', '/api/admin/offers', { product_id: pKg.id, offer_price: 80, title: 'عرض الأسبوع', starts_at: new Date(Date.now() - 3600e3).toISOString(), ends_at: new Date(Date.now() + 86400e3).toISOString() });
  const offerId = r.data.offers[0].id;
  check(r.data.offers[0].running === true && r.data.offers[0].discount_percent === 20, 'عرض فعّال بنسبة خصم 20%');
  r = await call('GET', `/api/products/${pKg.id}`, { auth: false });
  check(r.data.product.unit_price === 80 && r.data.product.old_price === 100 && r.data.product.discount_percent === 20 && r.data.product.is_special, 'السعر بعد الخصم + السعر القديم + النسبة');
  r = await A('POST', '/api/admin/offers', { product_id: pKg.id, offer_price: 90, starts_at: new Date(Date.now() + 86400e3).toISOString() });
  check(r.data.offers[0].upcoming === true, 'عرض مستقبلي يظهر كقادم');
  const futureOffer = r.data.offers[0].id;
  r = await A('POST', '/api/admin/offers', { product_id: pKg.id, offer_price: 90, starts_at: '2030-02-01', ends_at: '2030-01-01' });
  check(r.status === 400, 'تاريخ نهاية قبل البداية يُرفض');
  r = await A('PATCH', `/api/admin/offers/${offerId}`, { is_active: false });
  r = await call('GET', `/api/products/${pKg.id}`, { auth: false });
  check(r.data.product.unit_price === 100, 'إيقاف العرض يعيد السعر العادي');
  await A('PATCH', `/api/admin/offers/${offerId}`, { is_active: true });
  await A('DELETE', `/api/admin/offers/${futureOffer}`);

  section('الطلبات: الأسعار والمخزون من السيرفر');
  const cust = { name: 'محمد أحمد', phone: '٠١٠١٢٣٤٥٦٧٨', alt_phone: '', address: 'شارع المدرسة بجوار المسجد', area: 'كفر الزيات', village: 'كفر العرب', notes: 'الاتصال قبل الوصول' };
  const tok = () => 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36) + 'abcdef';
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [] } });
  check(r.status === 400 && /فارغة/.test(r.data.error), 'سلة فارغة تُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: { ...cust, phone: '123' }, payment_method: 'cod', items: [{ product_id: pKg.id, quantity: 1 }] } });
  check(r.status === 400 && /الهاتف/.test(r.data.error), 'رقم هاتف خاطئ يُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: { ...cust, name: '' }, payment_method: 'cod', items: [{ product_id: pKg.id, quantity: 1 }] } });
  check(r.status === 400, 'اسم فارغ يُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'instapay', items: [{ product_id: pKg.id, quantity: 1 }] } });
  check(r.status === 400 && /طريقة الدفع/.test(r.data.error), 'طريقة دفع غير مفعّلة تُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: pKg.id, quantity: 0.3 }] } });
  check(r.status === 400, 'كمية بالوزن ليست من مضاعفات الربع كيلو تُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: pPack.id, quantity: 1.5 }] } });
  check(r.status === 400, 'كمية كسرية للعبوات تُرفض');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: pHidden.id, quantity: 1 }] } });
  check(r.status === 409, 'منتج مخفي لا يُطلب', r.data);
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: pOut.id, quantity: 1 }] } });
  check(r.status === 409 && /غير متوفر/.test(r.data.error), 'منتج غير متوفر لا يُطلب');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: pPack.id, quantity: 3 }] } });
  check(r.status === 409 && /المتاحة/.test(r.data.error), 'كمية أكبر من المخزون تُرفض برسالة واضحة', r.data);
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'cod', items: [{ product_id: 999999, quantity: 1 }] } });
  check(r.status === 409, 'منتج غير موجود');

  // طلب صحيح: سيخ حديد بسعر العرض وقطاعات حديد بسعر القائمة
  await A('PUT', '/api/admin/settings', { delivery_fee: 15, free_delivery_min: 500 });
  const token1 = tok();
  const body1 = { client_token: token1, customer: cust, payment_method: 'cod', items: [{ product_id: pKg.id, quantity: 0.5, price: 1 }, { product_id: pPack.id, quantity: 1 }], total: 1 };
  r = await call('POST', '/api/orders', { auth: false, body: body1 });
  check(r.status === 201 && r.data.order.order_no.startsWith('AM-'), 'إنشاء طلب صحيح', r.data);
  const o1 = r.data.order;
  check(o1.subtotal === 98 && o1.discount_total === 10 && o1.delivery_fee === 15 && o1.total === 103, 'الحساب من السيرفر (يتجاهل أي سعر يرسله العميل): إجمالي 103', { st: o1.subtotal, d: o1.discount_total, f: o1.delivery_fee, t: o1.total });
  check(o1.items.find((i) => i.name === 'سيخ حديد تسليح').line_total === 40, 'سعر بند سيخ الحديد بعد العرض 40');
  check(o1.phone === '01012345678', 'تطبيع الأرقام العربية في رقم الهاتف');
  r = await A('GET', '/api/admin/products?limit=50');
  check(r.data.products.find((p) => p.id === pKg.id).stock === 9.5 && r.data.products.find((p) => p.id === pPack.id).stock === 1, 'خصم المخزون عند الطلب (9.5 و 1)');
  r = await call('POST', '/api/orders', { auth: false, body: body1 });
  check(r.status === 200 && r.data.duplicate === true && r.data.order.order_no === o1.order_no, 'إعادة إرسال نفس الطلب لا تنشئ طلبًا ثانيًا');
  r = await A('GET', '/api/admin/products?limit=50');
  check(r.data.products.find((p) => p.id === pKg.id).stock === 9.5, 'المخزون لم يُخصم مرتين');
  r = await A('GET', '/api/admin/orders');
  check(r.data.total === 1 && r.data.orders[0].order_no === o1.order_no && r.data.orders[0].status === 'new', 'الطلب يظهر فورًا في لوحة التحكم');

  section('التتبع');
  r = await call('POST', '/api/orders/track', { auth: false, body: { order_no: o1.order_no.toLowerCase(), phone: '01012345678' } });
  check(r.status === 200 && r.data.order.status === 'new' && r.data.order.items.length === 2, 'تتبع الطلب بالرقم والهاتف');
  r = await call('POST', '/api/orders/track', { auth: false, body: { order_no: o1.order_no, phone: '01199999999' } });
  check(r.status === 404, 'هاتف خاطئ لا يكشف الطلب');

  section('إدارة الطلبات والمخزون عند الإلغاء');
  r = await A('GET', `/api/admin/orders/${(await A('GET', '/api/admin/orders')).data.orders[0].id}`);
  const oid1 = r.data.order.id;
  check(r.data.order.phone === '01012345678' && r.data.order.address.includes('المدرسة'), 'تفاصيل الطلب للإدارة (الهاتف والعنوان)');
  r = await A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'preparing' });
  check(r.data.order.status === 'preparing', 'تغيير الحالة إلى جاري التجهيز');
  r = await call('POST', '/api/orders/track', { auth: false, body: { order_no: o1.order_no, phone: '01012345678' } });
  check(r.data.order.status === 'preparing', 'العميل يرى الحالة الجديدة');
  r = await A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'nonsense' });
  check(r.status === 400, 'حالة غير صحيحة تُرفض');
  // إلغاء مرتين بالتوازي: المخزون يعود مرة واحدة فقط
  const [c1, c2] = await Promise.all([A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'cancelled' }), A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'cancelled' })]);
  check([c1.status, c2.status].includes(200), 'الإلغاء ينجح', [c1.data, c2.data]);
  r = await A('GET', '/api/admin/products?limit=50');
  check(r.data.products.find((p) => p.id === pKg.id).stock === 10 && r.data.products.find((p) => p.id === pPack.id).stock === 2, 'المخزون عاد مرة واحدة فقط (10 و 2) رغم الإلغاء المزدوج', r.data.products.map((p) => [p.name, p.stock]));
  r = await A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'cancelled' });
  check(r.status === 200, 'إلغاء ثالث لنفس الطلب لا يؤذي');
  r = await A('GET', '/api/admin/products?limit=50');
  check(r.data.products.find((p) => p.id === pKg.id).stock === 10, 'لا زيادة إضافية في المخزون');
  r = await A('PATCH', `/api/admin/orders/${oid1}/status`, { status: 'preparing' });
  check(r.status === 409, 'الطلب الملغي لا يعود لحالة أخرى');

  section('منع البيع الزائد عند الضغط المتزامن');
  await A('PUT', `/api/admin/products/${pPack.id}`, { name: 'ماسورة حديد', category_id: catLiver.id, price: 48, sell_unit: 'pack', track_stock: true, stock_quantity: 2 });
  const attempts = await Promise.all(Array.from({ length: 6 }, (_, i) => call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: { ...cust, phone: `0111000000${i}` }, payment_method: 'cod', items: [{ product_id: pPack.id, quantity: 1 }] } })));
  const okCount = attempts.filter((x) => x.status === 201).length;
  check(okCount === 2, 'من 6 طلبات متزامنة على مخزون 2 ينجح طلبان فقط', attempts.map((x) => x.status));
  r = await A('GET', '/api/admin/products?limit=50');
  check(r.data.products.find((p) => p.id === pPack.id).stock === 0 && r.data.products.find((p) => p.id === pPack.id).available === false, 'المخزون صفر والمنتج يصبح غير متوفر تلقائيًا');
  const sameClientToken = tok();
  const dupRace = await Promise.all([0, 1, 2].map(() => call('POST', '/api/orders', { auth: false, body: { client_token: sameClientToken, customer: cust, payment_method: 'cod', items: [{ product_id: pFish.id, quantity: 1 }] } })));
  const created = dupRace.filter((x) => x.status === 201).length;
  const nos = new Set(dupRace.map((x) => x.data.order?.order_no));
  check(created <= 1 && nos.size === 1 && dupRace.every((x) => x.status < 300), 'ثلاثة طلبات متزامنة بنفس المعرّف تنتج طلبًا واحدًا فقط', dupRace.map((x) => [x.status, x.data.order?.order_no]));

  section('التسليم والإحصائيات والتقارير والعملاء');
  const allOrders = (await A('GET', '/api/admin/orders?limit=100')).data.orders;
  const toDeliver = allOrders.find((o) => o.status === 'new' && o.total > 0);
  r = await A('PATCH', `/api/admin/orders/${toDeliver.id}/status`, { status: 'delivered' });
  check(r.data.order.status === 'delivered', 'تم التسليم');
  r = await A('PATCH', `/api/admin/orders/${toDeliver.id}/status`, { status: 'cancelled' });
  check(r.status === 409, 'لا يمكن إلغاء طلب مُسلَّم');
  r = await A('GET', '/api/admin/stats');
  const s = r.data.stats;
  const dbOrders = (await A('GET', '/api/admin/orders?limit=100')).data;
  const expectedSales = dbOrders.orders.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + o.total, 0);
  const expectedDelivered = dbOrders.orders.filter((o) => o.status === 'delivered').reduce((a, o) => a + o.total, 0);
  check(s.orders_total === dbOrders.total && Math.abs(s.sales_total - expectedSales) < 0.01 && Math.abs(s.sales_delivered - expectedDelivered) < 0.01, 'الإحصائيات مطابقة للطلبات الفعلية', { s, expectedSales, expectedDelivered });
  check(s.orders_cancelled === 1 && s.orders_new === dbOrders.orders.filter((o) => o.status === 'new').length, 'عدّاد الجديدة والملغاة صحيح');
  check(s.products_total === 5 && s.products_unavailable === 2 && s.customers_total >= 2, 'عدد المنتجات وغير المتوفرة والعملاء من القاعدة', s);
  r = await A('GET', '/api/admin/reports');
  const today = r.data.daily[r.data.daily.length - 1];
  check(r.data.daily.length === 14 && r.data.monthly.length === 12 && today.orders >= 1 && r.data.monthly[11].sales > 0, 'تقارير المبيعات اليومية والشهرية', today);
  check(r.data.top_products.length > 0 && r.data.top_categories.length > 0, 'أكثر المنتجات والأقسام مبيعًا');
  r = await A('GET', '/api/admin/orders?q=' + encodeURIComponent('محمد'));
  check(r.data.total >= 1, 'بحث الطلبات باسم العميل');
  r = await A('GET', '/api/admin/orders?q=' + o1.order_no.slice(3));
  check(r.data.total === 1, 'بحث الطلبات برقم الطلب');
  r = await A('GET', '/api/admin/orders?status=cancelled');
  check(r.data.total === 1, 'فلترة الطلبات بالحالة');
  r = await A('GET', '/api/admin/customers');
  const mc = r.data.customers.find((c) => c.phone === '01012345678');
  check(mc && mc.orders_count === 1 && mc.total_spent === 95, 'العميل: عدد الطلبات وإجمالي المشتريات (يستثني الملغاة)', mc);

  section('الإعدادات والشعار وصورة الواجهة');
  r = await call('GET', '/api/store', { auth: false });
  check(r.data.store.hero === null && r.data.store.logo_url === null, 'لا توجد صورة واجهة افتراضية');
  r = await uploadImg('sample.webp', 'hero');
  const hero1 = r.data.media;
  r = await A('PUT', '/api/admin/settings', { hero_media_id: hero1.id, hero_show_mobile: true, hero_show_desktop: false, phone: '01012345678', store_name: 'ابن حكيم للحديد' });
  check(r.status === 200 && r.data.settings.hero_url === hero1.url, 'رفع وتفعيل صورة الواجهة');
  r = await call('GET', '/api/store', { auth: false });
  check(r.data.store.hero.url === hero1.url && r.data.store.hero.show_mobile === true && r.data.store.hero.show_desktop === false && r.data.store.phone === '01012345678', 'الصورة والهاتف يظهران في المتجر مع التحكم بالموبايل/الكمبيوتر');
  r = await uploadImg('sample.png', 'hero', 'image/png');
  const hero2 = r.data.media;
  await A('PUT', '/api/admin/settings', { hero_media_id: hero2.id });
  r = await call('GET', hero1.url, { auth: false });
  check(r.status === 404, 'استبدال الصورة يحذف القديمة من KV');
  r = await call('GET', hero2.url, { auth: false });
  check(r.status === 200, 'الصورة الجديدة تُعرض');
  r = await A('PUT', '/api/admin/settings', { hero_media_id: '' });
  r = await call('GET', '/api/store', { auth: false });
  check(r.data.store.hero === null, 'حذف صورة الواجهة');
  r = await call('GET', hero2.url, { auth: false });
  check(r.status === 404, 'ملف الصورة المحذوفة اختفى من KV');
  r = await A('PUT', '/api/admin/settings', { unknown_key: 'x' });
  check(r.status === 400, 'مفتاح إعداد غير معروف يُرفض');
  r = await A('PUT', '/api/admin/settings', { delivery_fee: -3 });
  check(r.status === 400, 'رسوم توصيل سالبة تُرفض');
  r = await A('PUT', '/api/admin/settings', { instapay_enabled: true, instapay_details: 'إنستاباي: 01000000000' });
  r = await call('GET', '/api/store', { auth: false });
  check(r.data.store.payment_methods.some((m) => m.id === 'instapay' && m.details.includes('إنستاباي')), 'تفعيل إنستاباي يظهر في خيارات الدفع');
  r = await call('POST', '/api/orders', { auth: false, body: { client_token: tok(), customer: cust, payment_method: 'instapay', items: [{ product_id: pFish.id, quantity: 7 }] } });
  check(r.status === 201 && r.data.order.delivery_fee === 0 && r.data.payment_details.includes('إنستاباي'), 'توصيل مجاني فوق الحد + بيانات التحويل بعد الطلب', r.data);

  section('تعديل/حذف المنتجات والأقسام');
  r = await uploadImg('sample.webp', 'product');
  const newImg = r.data.media;
  r = await A('PUT', `/api/admin/products/${pKg.id}`, { name: 'سيخ حديد تسليح', category_id: catPoultry.id, description: 'x', price: 105, sell_unit: 'kg', image_media_id: newImg.id, track_stock: true, stock_quantity: 10 });
  check(r.status === 200 && r.data.product.image_url === newImg.url, 'تغيير صورة المنتج');
  r = await call('GET', imgWebp.url, { auth: false });
  check(r.status === 404, 'الصورة القديمة حُذفت من التخزين');
  r = await A('DELETE', `/api/admin/categories/${catPoultry.id}`);
  check(r.status === 409 && /يحتوي/.test(r.data.error), 'لا يُحذف قسم فيه منتجات');
  r = await A('DELETE', `/api/admin/products/${pKg.id}`);
  check(r.status === 200, 'حذف المنتج نهائيًا');
  r = await call('GET', newImg.url, { auth: false });
  check(r.status === 404, 'صورة المنتج المحذوف حُذفت');
  r = await call('GET', `/api/products/${pKg.id}`, { auth: false });
  check(r.status === 404, 'المنتج المحذوف لا يظهر في المتجر');
  r = await A('GET', `/api/admin/orders/${oid1}`);
  check(r.data.order.items.some((i) => i.name === 'سيخ حديد تسليح'), 'الطلبات القديمة تحتفظ ببنود المنتج المحذوف');
  r = await A('GET', '/api/admin/offers');
  check(!r.data.offers.some((o) => o.product_id === pKg.id), 'عروض المنتج المحذوف حُذفت معه');
  r = await A('DELETE', `/api/admin/categories/${testCat.id}`);
  check(r.status === 200 && !r.data.categories.some((c) => c.id === testCat.id), 'حذف قسم فارغ');
  r = await A('DELETE', `/api/admin/media/${imgJpg.id}`);
  check(r.status === 200, 'حذف صورة غير مستخدمة');

  section('تسجيل الخروج');
  r = await A('POST', '/api/admin/logout');
  check(r.status === 200, 'تسجيل الخروج');
  r = await call('GET', '/api/admin/stats', { auth: false });
  check(r.status === 401, 'بعد الخروج لا يمكن الوصول');
  const stale = 'am_session=' + 'a'.repeat(64);
  r = await call('GET', '/api/admin/stats', { auth: false, headers: { cookie: stale } });
  check(r.status === 401, 'رمز جلسة مزيّف مرفوض');

  console.log(`\n==== النتيجة: نجح ${passed} / فشل ${failed} ====`);
  if (failed) { console.log('الإخفاقات:\n - ' + failures.join('\n - ')); process.exit(1); }
}

main().catch((e) => { console.error('خطأ في تشغيل الاختبار:', e); process.exit(2); });
