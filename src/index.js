// نقطة الدخول: توجيه /api/* إلى الواجهات، وباقي المسارات إلى ملفات الواجهة (public/)
import { HttpError, fail, ok, json, readJson, str, num } from './utils.js';
import { login, logout, getSession, requireAdmin, assertSameOrigin } from './auth.js';
import { uploadMedia, serveMedia, deleteMedia, rememberOrigin } from './media.js';
import { getAdminSettings, updateSettings } from './settings.js';
import { storeInfo, listProducts, getProduct, quickSearch } from './public.js';
import { createOrder, trackOrder } from './orders.js';
import * as admin from './admin.js';

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

function withSecurity(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

async function routeApi(request, env, ctx, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  let m;

  assertSameOrigin(request);

  // ---------- عام ----------
  if (path === '/api/health' && method === 'GET') {
    await env.DB.prepare('SELECT 1').first();
    const requiredTables = ['settings','categories','products','inventory','offers','customers','orders','order_items','media','admin_sessions','rate_limits'];
    const marks = requiredTables.map(() => '?').join(',');
    const found = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${marks})`).bind(...requiredTables).all();
    const existing = new Set((found.results || []).map((r) => r.name));
    const missingTables = requiredTables.filter((name) => !existing.has(name));
    const settingsTable = existing.has('settings');
    let paymentFlags = null;
    if (settingsTable) {
      const rows = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('cod_enabled','instapay_enabled','cash_transfer_enabled')").all();
      paymentFlags = Object.fromEntries((rows.results || []).map((r) => [r.key, r.value === '1']));
    }
    return ok({
      status: missingTables.length ? 'database_schema_incomplete' : 'ok',
      database: 'reachable',
      missing_tables: missingTables,
      payment_methods: paymentFlags,
    });
  }
  if (method === 'GET' && (m = path.match(/^\/api\/media\/([a-f0-9]{32})$/))) return serveMedia(request, env, ctx, m[1]);
  if (path === '/api/store' && method === 'GET') return storeInfo(env);
  if (path === '/api/products' && method === 'GET') return listProducts(env, url);
  if (method === 'GET' && (m = path.match(/^\/api\/products\/(\d+)$/))) return getProduct(env, m[1]);
  if (path === '/api/search' && method === 'GET') return quickSearch(env, url);
  if (path === '/api/orders' && method === 'POST') return createOrder(request, env);
  if (path === '/api/orders/track' && method === 'POST') return trackOrder(request, env);

  // ---------- دخول الإدارة ----------
  if (path === '/api/admin/login' && method === 'POST') return login(request, env);
  if (path === '/api/admin/logout' && method === 'POST') return logout(request, env);
  if (path === '/api/admin/session' && method === 'GET') {
    const s = await getSession(request, env);
    return ok({ authenticated: !!s });
  }

  // ---------- كل ما تحت /api/admin يتطلب جلسة ----------
  if (path.startsWith('/api/admin/')) {
    await requireAdmin(request, env);

    if (path === '/api/admin/stats' && method === 'GET') return admin.stats(env);
    if (path === '/api/admin/reports' && method === 'GET') return admin.reports(env);

    if (path === '/api/admin/orders' && method === 'GET') return admin.listOrders(env, url);
    if ((m = path.match(/^\/api\/admin\/orders\/(\d+)$/)) && method === 'GET') return admin.getOrder(env, m[1]);
    if ((m = path.match(/^\/api\/admin\/orders\/(\d+)\/status$/)) && method === 'PATCH') return admin.updateOrderStatus(request, env, m[1]);

    if (path === '/api/admin/categories' && method === 'GET') return admin.listCategories(env);
    if (path === '/api/admin/categories' && method === 'POST') return admin.createCategory(request, env);
    if (path === '/api/admin/categories/reorder' && method === 'POST') return admin.reorderCategories(request, env);
    if ((m = path.match(/^\/api\/admin\/categories\/(\d+)$/))) {
      if (method === 'PUT') return admin.updateCategory(request, env, m[1]);
      if (method === 'DELETE') return admin.deleteCategory(env, m[1]);
    }

    if (path === '/api/admin/products' && method === 'GET') return admin.listProductsAdmin(env, url);
    if (path === '/api/admin/products' && method === 'POST') return admin.createProduct(request, env);
    if ((m = path.match(/^\/api\/admin\/products\/(\d+)$/))) {
      if (method === 'PUT') return admin.updateProduct(request, env, m[1]);
      if (method === 'PATCH') return admin.patchProduct(request, env, m[1]);
      if (method === 'DELETE') return admin.deleteProduct(env, m[1]);
    }

    if (path === '/api/admin/offers' && method === 'GET') return admin.listOffers(env);
    if (path === '/api/admin/offers' && method === 'POST') return admin.createOffer(request, env);
    if ((m = path.match(/^\/api\/admin\/offers\/(\d+)$/))) {
      if (method === 'PUT') return admin.updateOffer(request, env, m[1]);
      if (method === 'PATCH') return admin.toggleOffer(request, env, m[1]);
      if (method === 'DELETE') return admin.deleteOffer(env, m[1]);
    }

    if (path === '/api/admin/customers' && method === 'GET') return admin.listCustomers(env, url);

    if (path === '/api/admin/settings' && method === 'GET') return getAdminSettings(env);
    if (path === '/api/admin/settings' && method === 'PUT') return updateSettings(request, env);

    if (path === '/api/admin/media' && method === 'POST') return uploadMedia(request, env, url);
    if ((m = path.match(/^\/api\/admin\/media\/([a-f0-9]{32})$/)) && method === 'DELETE') {
      // نمنع حذف صورة ما زالت مستخدمة
      const used = await env.DB.prepare(
        `SELECT 1 AS x FROM products WHERE image_media_id = ?1 UNION ALL SELECT 1 FROM categories WHERE image_media_id = ?1
         UNION ALL SELECT 1 FROM settings WHERE value = ?1 AND key IN ('logo_media_id','hero_media_id') LIMIT 1`
      ).bind(m[1]).first();
      if (used) throw new HttpError(409, 'هذه الصورة مستخدمة حاليًا ولا يمكن حذفها مباشرة');
      await deleteMedia(env, m[1]);
      return ok({ message: 'تم حذف الصورة' });
    }
  }

  return fail(404, 'المسار غير موجود', 'not_found');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    rememberOrigin(url.origin);
    if (url.pathname.startsWith('/api/')) {
      try {
        const res = await routeApi(request, env, ctx, url);
        return url.pathname.startsWith('/api/media/') ? res : withSecurity(res);
      } catch (e) {
        const requestId = request.headers.get('cf-ray') || crypto.randomUUID();
        if (e instanceof HttpError) {
          console.warn('API rejected request', { method: request.method, path: url.pathname, status: e.status, code: e.code, reason: e.message, requestId });
          return withSecurity(json({ ok: false, error: e.message, code: e.code, request_id: requestId }, e.status));
        }
        console.error('API error', { method: request.method, path: url.pathname, requestId, error: e?.stack || String(e) });
        return withSecurity(json({ ok: false, error: 'حدث خطأ داخلي أثناء معالجة الطلب. أرسل رقم المرجع للدعم.', code: 'server_error', request_id: requestId }, 500));
      }
    }
    // ملفات الواجهة
    const res = await env.ASSETS.fetch(request);
    return withSecurity(res);
  },

  // مهمة يومية: تنظيف الجلسات المنتهية والمحاولات القديمة والصور غير المستخدمة
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanup(env));
  },
};

async function cleanup(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?1').bind(now),
  ]);
  const cutoff = new Date(now - 24 * 3600 * 1000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT m.id FROM media m
     WHERE m.created_at < ?1
       AND NOT EXISTS (SELECT 1 FROM products p WHERE p.image_media_id = m.id)
       AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.image_media_id = m.id)
       AND NOT EXISTS (SELECT 1 FROM settings s WHERE s.value = m.id AND s.key IN ('logo_media_id','hero_media_id'))
     LIMIT 100`
  ).bind(cutoff).all();
  for (const r of results) await deleteMedia(env, r.id);
}
