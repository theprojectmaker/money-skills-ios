// Used by the GitHub build only: writes src/terminal/seed.ts from the MS_CK_SEED secret ({container, env, token}), so the
// iCloud read token is in the app but never in the public repository. With no secret the file stays empty and iCloud prices are off.
const fs = require('fs');
const path = require('path');
const raw = process.env.MS_CK_SEED;
if (!raw) { console.log('iCloud prices: off (no MS_CK_SEED secret)'); process.exit(0); }
const s = JSON.parse(raw);
if (!s.container || !s.env || !s.token) throw new Error('MS_CK_SEED needs container, env and token');
const file = path.join(__dirname, '..', 'src', 'terminal', 'seed.ts');
fs.writeFileSync(file, `export type CloudSeed = { container: string; env: string; token: string };\nexport const CK_SEED: CloudSeed | null = ${JSON.stringify({ container: s.container, env: s.env, token: s.token })};\n`);
console.log('iCloud prices: on');
