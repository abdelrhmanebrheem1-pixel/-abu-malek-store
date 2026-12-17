// الصور: تُخزَّن في Cloudflare KV (بدون R2) وبياناتها الوصفية في جدول media داخل D1
import { HttpError, ok, randomHex, num } from './utils.js';

const KINDS = ['product', 'category', 'hero', 'logo', 'other'];
const keyOf = (id) => `m:${id}`;
const IMMUTABLE = 'public, max-age=31536000, immutable';

// نحتفظ بنطاق الموقع لنتمكن من حذف الصورة من كاش الحافة عند حذفها
let knownOrigin = null;
export const rememberOrigin = (origin) => { knownOrigin = origin; };

function sniffMime(buf) {
  const b = new Uint8Array(buf.slice(0, 16));
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  return null; // لا نقبل SVG ولا أي صيغة أخرى (حماية من XSS)
}

export const maxImageBytes = (env) => Math.max(100 * 1024, Math.min(5 * 1024 * 1024, Number(env.MAX_IMAGE_BYTES) || 1572864));

export async function uploadMedia(request, env, url) {
  const kind = url.searchParams.get('kind') || 'other';
  if (!KINDS.includes(kind)) throw new HttpError(400, 'نوع الصورة غير صحيح');
  const max = maxImageBytes(env);
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > max) throw new HttpError(413, `حجم الصورة كبير. الحد الأقصى ${(max / 1048576).toFixed(1)} ميجابايت بعد الضغط`);

  let buf;
  try {
    buf = await request.arrayBuffer();
  } catch {
    throw new HttpError(400, 'تعذّر استلام الصورة، حاول مرة أخرى');
  }
  if (buf.byteLength === 0) throw new HttpError(400, 'لم يتم إرسال أي صورة');
  if (buf.byteLength > max) throw new HttpError(413, `حجم الصورة كبير. الحد الأقصى ${(max / 1048576).toFixed(1)} ميجابايت بعد الضغط`);
  const mime = sniffMime(buf);
  if (!mime) throw new HttpError(415, 'صيغة الصورة غير مدعومة. المسموح: WebP أو JPEG أو PNG');

  const width = num(url.searchParams.get('w'), { field: 'العرض', min: 1, max: 10000, required: false, integer: true });
  const height = num(url.searchParams.get('h'), { field: 'الارتفاع', min: 1, max: 10000, required: false, integer: true });

  const id = randomHex(16);
  try {
    await env.MEDIA.put(keyOf(id), buf, { metadata: { mime } });
  } catch (e) {
    console.error('kv put failed', e);
    throw new HttpError(502, 'تعذّر حفظ الصورة في التخزين، حاول مرة أخرى');
  }
  try {
    await env.DB.prepare(
      'INSERT INTO media (id, kv_key, kind, mime, size_bytes, width, height) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
    ).bind(id, keyOf(id), kind, mime, buf.byteLength, width, height).run();
  } catch (e) {
    await env.MEDIA.delete(keyOf(id)).catch(() => {});
    throw e;
  }
  return ok({ media: { id, url: `/api/media/${id}`, mime, size: buf.byteLength, width, height } }, 201);
}

export async function serveMedia(request, env, ctx, id) {
  if (!/^[a-f0-9]{32}$/.test(id)) return new Response('Not found', { status: 404 });
  const etag = `"${id}"`;
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': IMMUTABLE } });
  }
  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/media/${id}`, request.url).toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) {
    const h = new Headers(hit.headers);
    h.set('cache-control', IMMUTABLE); // المتصفح يحتفظ بها طويلًا، أما كاش الحافة فقصير (5 دقائق)
    return new Response(hit.body, { status: 200, headers: h });
  }

  const { value, metadata } = await env.MEDIA.getWithMetadata(keyOf(id), 'arrayBuffer');
  if (!value) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const baseHeaders = {
    'content-type': metadata?.mime || 'image/webp',
    etag,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  };
  ctx.waitUntil(cache.put(cacheKey, new Response(value, { status: 200, headers: { ...baseHeaders, 'cache-control': 'public, max-age=300' } })).catch(() => {}));
  return new Response(value, { status: 200, headers: { ...baseHeaders, 'cache-control': IMMUTABLE } });
}

export async function mediaExists(env, id) {
  if (!id) return false;
  const row = await env.DB.prepare('SELECT 1 AS x FROM media WHERE id = ?1').bind(id).first();
  return !!row;
}

export async function deleteMedia(env, id) {
  if (!id) return;
  try {
    await env.MEDIA.delete(keyOf(id));
    await env.DB.prepare('DELETE FROM media WHERE id = ?1').bind(id).run();
    if (knownOrigin) await caches.default.delete(new Request(`${knownOrigin}/api/media/${id}`)).catch(() => {});
  } catch (e) {
    console.error('deleteMedia failed', id, e);
  }
}

export const mediaUrl = (id) => (id ? `/api/media/${id}` : null);
