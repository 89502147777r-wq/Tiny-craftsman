// node scripts/files-manifest.mjs <site dir> — writes <site dir>/files.json: every file of the site with a fingerprint of what is in it
// (sha1, 12 hex). The game's service worker (sw.js) keeps the files on the phone and fetches again only those whose fingerprint changed
// (the owner, 2026-12-12: «почему всё загружается каждый раз? можно, чтобы загружались только изменения?»).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root = path.resolve(process.argv[2] || '.'), files = {};
const skip = new Set(['files.json', 'sw.js', '.nojekyll']);
const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n), rel = path.relative(root, p).split(path.sep).join('/'); if (n.startsWith('.git') || rel.startsWith('node_modules') || rel.startsWith('tests') || rel.startsWith('scripts') || rel.startsWith('docs')) continue; const st = fs.statSync(p); if (st.isDirectory()) walk(p); else if (!skip.has(rel)) files[rel] = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 12); } };
for (const top of ['index.html', 'styles.css', 'manifest.webmanifest', 'src', 'vendor', 'assets']) { const p = path.join(root, top); if (!fs.existsSync(p)) continue; if (fs.statSync(p).isDirectory()) walk(p); else files[top] = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 12); }
fs.writeFileSync(path.join(root, 'files.json'), JSON.stringify({ at: new Date().toISOString(), files }));
console.log(`files.json: ${Object.keys(files).length} files`);
