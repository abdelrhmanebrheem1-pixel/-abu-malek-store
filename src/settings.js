// الإعدادات: قراءة، وتحقق، وحفظ
import { HttpError, ok, readJson, str, num, bool01, nowIso } from './utils.js';
import { mediaExists, deleteMedia, mediaUrl } from './media.js';

// نوع كل إعداد: text / long / bool / money / media
export const SETTING_DEFS = {
  store_name:            { type: 'text',  label: 'اسم المتجر', max: 80, required: true },
  store_tagline:         { type: 'text',  label: 'الوصف تحت الاسم', max: 120 },
  phone:                 { type: 'phone', label: 'رقم الهاتف' },
  whatsapp:              { type: 'phone', label: 'رقم واتساب' },
  address:               { type: 'text',  label: 'العنوان', max: 200 },
  description:           { type: 'long',  label: 'وصف المتجر', max: 400 },
  welcome_message:       { type: 'text',  label: 'رسالة الترحيب', max: 200 },
  logo_media_id:         { type: 'media', label: 'الشعار' },
  hero_media_id:         { type: 'media', label: 'صورة الواجهة' },
  hero_show_mobile:      { type: 'bool',  label: 'إظهار صورة الواجهة على الهاتف' },
  hero_show_desktop:     { type: 'bool',  label: 'إظهار صورة الواجهة على الكمبيوتر' },
  privacy_policy:        { type: 'long',  label: 'سياسة الخصوصية', max: 8000 },
  delivery_fee:          { type: 'money', label: 'رسوم التوصيل' },
  free_delivery_min:     { type: 'money', label: 'حد التوصيل المجاني' },
  cod_enabled:           { type: 'bool',  label: 'الدفع عند الاستلام' },
  instapay_enabled:      { type: 'bool',  label: 'الدفع بإنستاباي' },
  instapay_details:      { type: 'long',  label: 'بيانات إنستاباي', max: 300 },
  cash_transfer_enabled: { type: 'bool',  label: 'التحويل الكاش' },
  cash_transfer_details: { type: 'long',  label: 'بيانات التحويل الكاش', max: 300 },
};

export async function allSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = {};
  for (const r of results) s[r.key] = r.value;
  return s;
}

const flag = (v) => v === '1';
const money = (v) => Number(v) || 0;

// الإعدادات التي يراها الزائر
export function publicSettings(s) {
  const instapay = flag(s.instapay_enabled);
  const cash = flag(s.cash_transfer_enabled);
  return {
    store_name: s.store_name || '',
    store_tagline: s.store_tagline || '',
    phone: s.phone || '',
    whatsapp: s.whatsapp || '',
    address: s.address || '',
    description: s.description || '',
    welcome_message: s.welcome_message || '',
    logo_url: mediaUrl(s.logo_media_id),
    hero: s.hero_media_id
      ? { url: mediaUrl(s.hero_media_id), show_mobile: flag(s.hero_show_mobile), show_desktop: flag(s.hero_show_desktop) }
      : null,
    privacy_policy: s.privacy_policy || '',
    delivery_fee: money(s.delivery_fee),
    free_delivery_min: money(s.free_delivery_min),
    payment_methods: [
      flag(s.cod_enabled) && { id: 'cod', label: 'الدفع عند الاستلام', details: '' },
      instapay && { id: 'instapay', label: 'تحويل إنستاباي', details: s.instapay_details || '' },
      cash && { id: 'cash_transfer', label: 'فودافون كاش', details: s.cash_transfer_details || '01096823214' },
    ].filter(Boolean),
  };
}

export async function getAdminSettings(env) {
  const s = await allSettings(env);
  const out = {};
  for (const [k, def] of Object.entries(SETTING_DEFS)) {
    out[k] = s[k] ?? '';
    if (def.type === 'media') out[k.replace('_media_id', '_url')] = mediaUrl(s[k]);
  }
  return ok({ settings: out });
}

export async function updateSettings(request, env) {
  const body = await readJson(request, 64 * 1024);
  const current = await allSettings(env);
  const stmts = [];
  const mediaToDelete = [];
  const now = nowIso();

  for (const [key, raw] of Object.entries(body)) {
    const def = SETTING_DEFS[key];
    if (!def) throw new HttpError(400, `إعداد غير معروف: ${key}`);
    let value;
    switch (def.type) {
      case 'text':
      case 'long':
        value = str(raw, { field: def.label, max: def.max, required: !!def.required });
        break;
      case 'phone': {
        value = str(raw, { field: def.label, max: 30 });
        if (value && !/^[+\d\s\-()٠-٩]{7,30}$/.test(value)) throw new HttpError(400, `«${def.label}» غير صحيح`);
        break;
      }
      case 'bool':
        value = String(bool01(raw));
        break;
      case 'money':
        value = String(num(raw, { field: def.label, min: 0, max: 100000 }));
        break;
      case 'media':
        value = str(raw, { field: def.label, max: 64 });
        if (value && !(await mediaExists(env, value))) throw new HttpError(400, 'الصورة المختارة غير موجودة، ارفعها من جديد');
        if (current[key] && current[key] !== value) mediaToDelete.push(current[key]);
        break;
    }
    stmts.push(
      env.DB.prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind(key, value, now)
    );
  }
  if (!stmts.length) throw new HttpError(400, 'لا توجد تغييرات للحفظ');
  await env.DB.batch(stmts);
  for (const id of mediaToDelete) await deleteMedia(env, id);
  return getAdminSettings(env);
}
