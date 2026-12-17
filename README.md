# طيور ومجمدات أبومالك الهواري

متجر عربي RTL مع لوحة إدارة، مبني على Cloudflare Workers + D1 + KV. **لا يستخدم R2 أو Firebase أو Supabase.**

## محتويات المشروع

- `src/`: واجهة Worker API الحالية (المصادقة، المنتجات، الطلبات، التقارير، الإعدادات، الوسائط).
- `public/`: واجهة المتجر، لوحة الإدارة، CSS/JS، PWA.
- `migrations/`: مخطط D1 والبيانات الأولية.
- `tests/smoke.mjs`: اختبارات API الموجودة بالمشروع.
- `.github/workflows/`: فحص تلقائي عند رفع التغييرات.

## المتطلبات

- حساب Cloudflare.
- حساب GitHub.
- Node.js 22.19 أو أحدث.
- Wrangler 4.

## 1) إنشاء قاعدة D1

من مجلد المشروع:

```bash
npm install
npx wrangler d1 create abumalek-db
```

انسخ `database_id` الذي يظهر، وافتح `wrangler.toml` واستبدل قيمة `database_id` التجريبية الظاهرة في `wrangler.toml` بالمعرّف الحقيقي.

ثم نفّذ:

```bash
npx wrangler d1 migrations apply DB --remote
```

يتم إنشاء الجداول والأقسام الافتراضية. لا توجد منتجات تجريبية.

## 2) إنشاء KV للصور

```bash
npx wrangler kv namespace create MEDIA
```

انسخ `id` الناتج واستبدل قيمة `id` التجريبية في قسم KV داخل `wrangler.toml` في `wrangler.toml`.

الصور يتم ضغطها وتحويلها في المتصفح إلى WebP أو JPEG، ثم تخزينها في KV، بينما تحفظ بياناتها في D1. لا تنشئ R2 bucket.

## 3) ضبط كلمة مرور لوحة الإدارة

أنشئ hash آمنًا محليًا:

```bash
npm run hash-password
```

اتبع التعليمات واستخدم كلمة مرور قوية. ثم أضف الناتج إلى Worker Secret:

```bash
npx wrangler secret put ADMIN_PASSWORD_HASH
```

الصق قيمة الـ hash عند الطلب. لا تضع كلمة المرور أو الـ hash داخل GitHub أو `wrangler.toml`.

بديلًا عن ذلك يمكن ضبط `ADMIN_PASSWORD` كـ Secret، لكن يوصى باستخدام `ADMIN_PASSWORD_HASH`.

## 4) تشغيل محلي

```bash
npm run dev
```

لإنشاء قاعدة محلية جديدة وتطبيق migrations:

```bash
npm run db:migrate:local
```

أضف قيم التطوير المحلية إلى `.dev.vars` (لا ترفع هذا الملف إلى GitHub):

```env
ADMIN_PASSWORD=غيّرني-إلى-كلمة-مرور-محلية-قوية
```

ثم افتح:

- المتجر: `http://localhost:8787/`
- لوحة الإدارة: `http://localhost:8787/admin/`

## 5) النشر

بعد ضبط D1 وKV والأسرار:

```bash
npm run deploy
```

أو اربط مستودع GitHub بمشروع Workers من لوحة Cloudflare واختر النشر عند كل push. يجب أن يكون `wrangler.toml` مضبوطًا بالمعرّفات الحقيقية قبل أول نشر.

## 6) GitHub Actions

يوجد Workflow لفحص صياغة JavaScript وتشغيل اختبارات المشروع عند push وPull Request. لا يحتوي Workflow على أسرار نشر ولا ينشر تلقائيًا إلى Cloudflare.

## لوحة الإدارة

افتح `/admin/` وسجل الدخول بكلمة المرور التي ضبطتها. من اللوحة تستطيع إدارة المنتجات والأقسام والعروض والطلبات والعملاء والتقارير وإعدادات المتجر وصورة الواجهة والشعار.

## ملاحظات تشغيلية

- ارفع صورة الواجهة من الإعدادات. لا توجد صورة Hero افتراضية مفروضة.
- لا يمكن تأكيد أن المشروع منشور قبل ربط D1 وKV الفعليين وإتمام النشر من حسابك.
- راجع بيانات الهاتف والعنوان ورسوم التوصيل وطرق الدفع قبل استقبال طلبات حقيقية.
- اختبر طلبًا تجريبيًا محليًا قبل فتح المتجر للجمهور.
