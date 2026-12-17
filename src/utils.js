// أدوات مشتركة: ردود JSON، أخطاء، تحقق من المدخلات، تشفير، تطبيع النصوص العربية
export const TZ = 'Africa/Cairo';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
export const ok = (data = {}, status = 200, headers = {}) => json({ ok: true, ...data }, status, headers);
export const fail = (status, error, code = 'error') => json({ ok: false, error, code }, status);

export const nowIso = () => new Date().toISOString();
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// ---------- قراءة الطلب ----------
export async function readJson(request, maxBytes = 256 * 1024) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'حجم البيانات المرسلة كبير جدًا');
  let text;
  try {
    text = await request.text();
  } catch {
    throw new HttpError(400, 'تعذّرت قراءة البيانات المرسلة');
  }
  if (text.length > maxBytes) throw new HttpError(413, 'حجم البيانات المرسلة كبير جدًا');
  try {
    const data = JSON.parse(text || '{}');
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('shape');
    return data;
  } catch {
    throw new HttpError(400, 'صيغة البيانات المرسلة غير صحيحة');
  }
}

// ---------- أرقام وهواتف ----------
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function toLatinDigits(s) {
  return String(s ?? '').replace(/[٠-٩۰-۹]/g, (d) => {
    const i = AR_DIGITS.indexOf(d);
    return String(i >= 0 ? i : FA_DIGITS.indexOf(d));
  });
}

export function normalizePhone(raw) {
  let p = toLatinDigits(raw).replace(/[\s\-().]/g, '');
  if (p.startsWith('+20')) p = '0' + p.slice(3);
  else if (p.startsWith('0020')) p = '0' + p.slice(4);
  else if (/^20\d{10}$/.test(p)) p = '0' + p.slice(2);
  return p;
}
export const isValidPhone = (p) => /^0\d{9,10}$/.test(p);

// ---------- تطبيع النص العربي للبحث ----------
export function normalizeArabic(s) {
  return toLatinDigits(s)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // التشكيل والتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}
export const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

// ---------- التحقق من المدخلات ----------
export function str(v, { field, min = 0, max = 500, required = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new HttpError(400, `قيمة «${field}» غير صحيحة`);
  const s = v.replace(/\u0000/g, '').trim();
  if (required && s.length === 0) throw new HttpError(400, `من فضلك أدخل ${field}`);
  if (s.length > 0 && s.length < min) throw new HttpError(400, `«${field}» قصير جدًا`);
  if (s.length > max) throw new HttpError(400, `«${field}» طويل جدًا (الحد الأقصى ${max} حرفًا)`);
  return s;
}
export function num(v, { field, min = 0, max = 1e9, required = true, integer = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `من فضلك أدخل ${field}`);
    return null;
  }
  const n = typeof v === 'number' ? v : Number(toLatinDigits(v).replace(',', '.'));
  if (!Number.isFinite(n)) throw new HttpError(400, `«${field}» يجب أن يكون رقمًا`);
  if (integer && !Number.isInteger(n)) throw new HttpError(400, `«${field}» يجب أن يكون رقمًا صحيحًا`);
  if (n < min || n > max) throw new HttpError(400, `«${field}» خارج الحدود المسموحة`);
  return n;
}
export const bool01 = (v, def = 0) => (v === undefined || v === null ? def : v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);
export function intId(v, field = 'المعرّف') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${field} غير صحيح`);
  return n;
}
export function isoDateOrNull(v, field) {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `«${field}» تاريخ غير صحيح`);
  return d.toISOString();
}

// ---------- التشفير والعشوائية ----------
const enc = new TextEncoder();
export function randomHex(bytes = 16) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomDigits(n = 6) {
  const a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return [...a].map((x) => x % 10).join('');
}
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function timingSafeEqualStr(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

export async function pbkdf2Verify(password, stored) {
  // الصيغة: pbkdf2$<iterations>$<saltBase64>$<hashBase64>
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 100000) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(parts[2]), iterations }, key, 256);
  return timingSafeEqualStr(b64e(bits), parts[3]);
}

// ---------- تحديد المحاولات ----------
export async function rateLimit(env, key, limit, windowSec, message) {
  const now = Date.now();
  const reset = now + windowSec * 1000;
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
       reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END`
  ).bind(key, reset, now).run();
  const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?1').bind(key).first();
  if (row && row.count > limit) {
    const mins = Math.max(1, Math.ceil((row.reset_at - now) / 60000));
    throw new HttpError(429, message || `محاولات كثيرة. حاول مرة أخرى بعد ${mins} دقيقة`, 'rate_limited');
  }
}
export const resetRateLimit = (env, key) => env.DB.prepare('DELETE FROM rate_limits WHERE key = ?1').bind(key).run();

export const clientIp = (request) => request.headers.get('cf-connecting-ip') || 'local';

// أيام التقارير بتوقيت القاهرة
export function cairoDay(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
