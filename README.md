# ابن حكيم بلاست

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

## تنبيه مهم قبل إعادة ربط Worker\n\nالمشروع مضبوط على موارد Cloudflare الموجودة بالفعل في `wrangler.toml` (قاعدة D1 وKV). إذا أردت حذف Worker وإعادة إنشائه من GitHub، احذف Worker فقط ولا تحذف قاعدة D1 أو مساحة KV؛ حذفهما قد يفقد الطلبات والصور وسجل العملاء. اترك معرّفات `database_id` و`id` كما هي.\n\nبعد ربط GitHub، اجعل أمر البناء والنشر `npm run deploy`، وتأكد أن الفرع هو `main`. لا تنشئ قاعدة جديدة ولا KV جديدة ما دامت الموارد القديمة موجودة.\n\n## 1) قاعدة D1 الحالية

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

يُطبّق المخطط وأي ترحيلات جديدة، ومنها `0003_rebrand_ibn_hakim_plast.sql` التي تغيّر إعدادات المتجر والأقسام، وتؤرشف المنتجات القديمة دون حذفها، وتحافظ على الطلبات وسجلها.

## 2) KV الحالية للصور

```bash
npx wrangler kv namespace create MEDIA
```

انسخ `id` الناتج واستبدل قيمة `id` التجريبية في قسم KV داخل `wrangler.toml` في `wrangler.toml`.

الصور يتم ضغطها وتحويلها في المتصفح إلى WebP أو JPEG، ثم تخزينها في KV، بينما تحفظ بياناتها في D1. لا تنشئ R2 bucket.

## 3) ضبط بيانات دخول لوحة الإدارة

أضف السرّين التاليين من Cloudflare Dashboard > Workers & Pages > `abu-malek-store` > Settings > Variables and Secrets:

- `ADMIN_USERNAME`: اسم مستخدم لوحة الإدارة.
- `ADMIN_PASSWORD`: كلمة مرور لوحة الإدارة.

يمكنك بدلًا من `ADMIN_PASSWORD` استخدام `ADMIN_PASSWORD_HASH` بعد توليد hash بالأمر `npm run hash-password`؛ عند وجوده تكون له الأولوية. لا تضع بيانات الدخول داخل GitHub أو `wrangler.toml`.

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
