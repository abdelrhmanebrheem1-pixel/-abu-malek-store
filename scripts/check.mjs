import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = ['src/index.js','src/admin.js','src/auth.js','src/catalog.js','src/media.js','src/orders.js','src/public.js','src/settings.js','src/utils.js','public/assets/app.js','public/assets/admin.js'];
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) { failed = true; process.stderr.write(`${file}\n${result.stderr}`); }
  else process.stdout.write(`✓ ${file}\n`);
}
if (failed) process.exit(1);
