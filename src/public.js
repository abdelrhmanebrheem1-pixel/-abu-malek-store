// واجهات المتجر العامة (بدون تسجيل دخول)
import { ok, HttpError, normalizeArabic, likeEscape, intId } from './utils.js';
import { allSettings, publicSettings } from './settings.js';
import { PRODUCT_SELECT, OFFER_SQL, shapeProduct } from './catalog.js';
import { mediaUrl } from './media.js';

export async function storeInfo(env) {
  const [s, cats] = await Promise.all([
    allSettings(env),
    env.DB.prepare(
      `SELECT id, name, kind, image_media_id FROM categories WHERE is_active = 1 ORDER BY sort_order, id`
    ).all(),
  ]);
  return ok({
    store: publicSettings(s),
    categories: cats.results.map((c) => ({ id: c.id, name: c.name, kind: c.kind, image_url: mediaUrl(c.image_media_id) })),
  });
}

export async function listProducts(env, url) {
  const q = url.searchParams;
  const where = ['p.is_active = 1', '(p.category_id IS NULL OR c.is_active = 1)'];
  const params = [];

  const ids = q.get('ids');
  if (ids) {
    const list = ids.split(',').map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 80);
    if (!list.length) return ok({ products: [], has_more: false });
    where.push(`p.id IN (${list.map(() => '?').join(',')})`);
    params.push(...list);
  }
  const cat = q.get('category');
  if (cat) {
    where.push('p.category_id = ?');
    params.push(intId(cat, 'القسم'));
  }
  if (q.get('special') === '1') where.push(`(p.is_special = 1 OR ${OFFER_SQL} IS NOT NULL)`);
  const term = normalizeArabic(q.get('q') || '').slice(0, 60);
  if (term) {
    const like = `%${likeEscape(term)}%`;
    where.push(`(p.search_text LIKE ? ESCAPE '\\' OR p.category_id IN (SELECT id FROM categories WHERE search_text LIKE ? ESCAPE '\\'))`);
    params.push(like, like);
  }
  const limit = Math.min(60, Math.max(1, Number(q.get('limit')) || 12));
  const offset = Math.max(0, Number(q.get('offset')) || 0);

  const { results } = await env.DB.prepare(
    `${PRODUCT_SELECT}
     WHERE ${where.join(' AND ')}
     ORDER BY CASE WHEN p.is_available = 1 AND (COALESCE(i.track_stock,0) = 0 OR i.quantity > 0) THEN 0 ELSE 1 END, p.id DESC
     LIMIT ? OFFSET ?`
  ).bind(...params, limit + 1, offset).all();

  const hasMore = results.length > limit;
  return ok({ products: results.slice(0, limit).map(shapeProduct), has_more: hasMore });
}

export async function getProduct(env, id) {
  const row = await env.DB.prepare(`${PRODUCT_SELECT} WHERE p.id = ?1 AND p.is_active = 1`).bind(intId(id, 'المنتج')).first();
  if (!row) throw new HttpError(404, 'المنتج غير موجود');
  return ok({ product: shapeProduct(row) });
}

// بحث سريع: منتجات + أقسام مطابقة
export async function quickSearch(env, url) {
  const term = normalizeArabic(url.searchParams.get('q') || '').slice(0, 60);
  if (term.length < 1) return ok({ products: [], categories: [] });
  const like = `%${likeEscape(term)}%`;
  const [prods, cats] = await Promise.all([
    env.DB.prepare(
      `${PRODUCT_SELECT}
       WHERE p.is_active = 1 AND (p.category_id IS NULL OR c.is_active = 1)
         AND (p.search_text LIKE ?1 ESCAPE '\\' OR p.category_id IN (SELECT id FROM categories WHERE search_text LIKE ?1 ESCAPE '\\'))
       ORDER BY p.id DESC LIMIT 8`
    ).bind(like).all(),
    env.DB.prepare(
      `SELECT id, name, kind, image_media_id FROM categories WHERE is_active = 1 AND search_text LIKE ?1 ESCAPE '\\' ORDER BY sort_order LIMIT 5`
    ).bind(like).all(),
  ]);
  return ok({
    products: prods.results.map(shapeProduct),
    categories: cats.results.map((c) => ({ id: c.id, name: c.name, kind: c.kind, image_url: mediaUrl(c.image_media_id) })),
  });
}
