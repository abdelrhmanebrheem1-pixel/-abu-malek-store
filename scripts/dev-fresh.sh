#!/usr/bin/env bash
# تشغيل نسخة محلية نظيفة للتجربة/الاختبار (قاعدة بيانات محلية جديدة، لا تمس بيانات الإنتاج)
# الاستخدام:  bash scripts/dev-fresh.sh   ثم في نافذة أخرى:  npm run test:smoke
set -e
cd "$(dirname "$0")/.."
rm -rf .wrangler/state
npx wrangler d1 migrations apply DB --local
exec npx wrangler dev --local --port "${PORT:-8787}" \
  --var ADMIN_PASSWORD:"${ADMIN_PASSWORD:-Test-Pass-12345}" \
  --var ORDER_RATE_LIMIT:1000
