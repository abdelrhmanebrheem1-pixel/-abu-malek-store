// توليد قيمة ADMIN_PASSWORD_HASH (PBKDF2-SHA256) لكلمة مرور الإدارة.
// الاستخدام:  npm run hash-password -- "كلمة-المرور-التي-تختارها"
// ثم أضف الناتج كسرّ في Cloudflare باسم ADMIN_PASSWORD_HASH.
import { pbkdf2Sync, randomBytes } from 'node:crypto';

const ITERATIONS = 100000; // أقصى قيمة تدعمها Cloudflare Workers
const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('اكتب كلمة المرور بعد الأمر (8 أحرف على الأقل). مثال:');
  console.error('  npm run hash-password -- "MyStrongPass123"');
  process.exit(1);
}

const salt = randomBytes(16);
const hash = pbkdf2Sync(password.normalize('NFKC'), salt, ITERATIONS, 32, 'sha256');
console.log(`pbkdf2$${ITERATIONS}$${salt.toString('base64')}$${hash.toString('base64')}`);
