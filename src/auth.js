// مصادقة الإدارة: كلمة مرور من Cloudflare Secrets + جلسات في D1 بكوكي HttpOnly
import {
  HttpError, ok, readJson, str, sha256Hex, randomHex, timingSafeEqualStr, pbkdf2Verify,
  rateLimit, resetRateLimit, clientIp,
} from './utils.js';

const isHttps = (request) => new URL(request.url).protocol === 'https:';
const cookieNames = ['__Host-am_session', 'am_session'];

function readToken(request) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (cookieNames.includes(name)) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const ttlSeconds = (env) => Math.max(1, Math.min(168, Number(env.SESSION_TTL_HOURS) || 12)) * 3600;

function sessionCookie(request, token, maxAge) {
  const https = isHttps(request);
  const name = https ? cookieNames[0] : cookieNames[1];
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${https ? '; Secure' : ''}`;
}

async function verifyPassword(env, password) {
  if (env.ADMIN_PASSWORD_HASH) return pbkdf2Verify(password, env.ADMIN_PASSWORD_HASH);
  if (env.ADMIN_PASSWORD) {
    const [a, b] = await Promise.all([sha256Hex(password), sha256Hex(env.ADMIN_PASSWORD)]);
    return timingSafeEqualStr(a, b);
  }
  throw new HttpError(503, 'لم يتم ضبط كلمة مرور الإدارة بعد. أضف السر ADMIN_PASSWORD_HASH في Cloudflare (راجع README).', 'not_configured');
}

export async function login(request, env) {
  const ip = clientIp(request);
  await rateLimit(env, `login:${ip}`, 8, 15 * 60, 'تم إيقاف المحاولات مؤقتًا بسبب كثرة الأخطاء. حاول بعد قليل');
  const body = await readJson(request, 4096);
  if (!env.ADMIN_USERNAME) throw new HttpError(503, 'لم يتم ضبط اسم مستخدم الإدارة. أضف السر ADMIN_USERNAME في Cloudflare.', 'not_configured');
  const username = str(body.username, { field: 'اسم المستخدم', required: true, max: 80 });
  const password = str(body.password, { field: 'كلمة المرور', required: true, max: 200 });
  const [expectedUser, suppliedUser] = await Promise.all([sha256Hex(env.ADMIN_USERNAME), sha256Hex(username)]);
  const userValid = timingSafeEqualStr(expectedUser, suppliedUser);
  const passwordValid = await verifyPassword(env, password);
  if (!userValid || !passwordValid) throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة', 'bad_credentials');

  await resetRateLimit(env, `login:${ip}`);
  const token = randomHex(32);
  const id = await sha256Hex(token);
  const ttl = ttlSeconds(env);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?1').bind(now),
    env.DB.prepare('INSERT INTO admin_sessions (id, created_at, expires_at, ip, user_agent) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(id, now, now + ttl * 1000, ip, (request.headers.get('user-agent') || '').slice(0, 200)),
  ]);
  return ok({ message: 'تم تسجيل الدخول' }, 200, { 'set-cookie': sessionCookie(request, token, ttl) });
}

export async function logout(request, env) {
  const token = readToken(request);
  if (token) await env.DB.prepare('DELETE FROM admin_sessions WHERE id = ?1').bind(await sha256Hex(token)).run();
  return ok({ message: 'تم تسجيل الخروج' }, 200, { 'set-cookie': sessionCookie(request, '', 0) });
}

export async function getSession(request, env) {
  const token = readToken(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const id = await sha256Hex(token);
  const row = await env.DB.prepare('SELECT id, expires_at FROM admin_sessions WHERE id = ?1').bind(id).first();
  if (!row || row.expires_at <= Date.now()) return null;
  return row;
}

export async function requireAdmin(request, env) {
  const s = await getSession(request, env);
  if (!s) throw new HttpError(401, 'انتهت الجلسة. سجّل الدخول من جديد', 'unauthorized');
  return s;
}

// حماية CSRF إضافية: الطلبات المعدِّلة يجب أن تأتي من نفس الموقع
export function assertSameOrigin(request) {
  const method = request.method;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw new HttpError(403, 'طلب مرفوض (مصدر غير مسموح)', 'forbidden');
  }
  if (request.headers.get('x-requested-with') !== 'abumalek') {
    throw new HttpError(403, 'طلب مرفوض', 'forbidden');
  }
}
