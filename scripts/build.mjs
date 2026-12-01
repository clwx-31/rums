// Production build: validate the rudiment data, then copy site/ to dist/ with JS, CSS and
// fonts under a content-hashed directory so a new release is never mixed with cached old
// modules (GitHub Pages caches files for about ten minutes). All paths stay relative, so
// the build works at a domain root or under a project path such as /rums/.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const src = join(root, 'site'), out = join(root, 'dist');

const { LIBRARY, LIBRARY_ERRORS } = await import(join(src, 'js/data/library.js'));
if (LIBRARY_ERRORS.length || LIBRARY.length !== 40) {
  console.error('Rudiment data is invalid:\n' + LIBRARY_ERRORS.join('\n'));
  process.exit(1);
}

function files(dir) {
  return readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p]; });
}
const hashed = ['js', 'css', 'fonts'];
const h = createHash('sha256');
for (const d of hashed) for (const f of files(join(src, d)).sort()) { h.update(relative(src, f)); h.update(readFileSync(f)); }
const version = h.digest('hex').slice(0, 10);
const assets = `assets-${version}`;

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, assets), { recursive: true });
for (const d of hashed) cpSync(join(src, d), join(out, assets, d), { recursive: true });
for (const f of ['favicon.svg', '404.html']) cpSync(join(src, f), join(out, f));

let html = readFileSync(join(src, 'index.html'), 'utf8');
const swaps = [['href="css/app.css"', `href="${assets}/css/app.css"`], ['src="js/main.js"', `src="${assets}/js/main.js"`], ['href="fonts/', `href="${assets}/fonts/`]];
for (const [a, b] of swaps) {
  if (!html.includes(a)) { console.error(`index.html is missing ${a}`); process.exit(1); }
  html = html.split(a).join(b);
}
html = html.replace('<meta name="theme-color"', `<meta name="rums-version" content="${version}">\n<meta name="theme-color"`);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, '.nojekyll'), '');

// Sanity: nothing outside the intended files, and no source maps or dotfiles from the tree.
const shipped = files(out).map(f => relative(out, f));
const unexpected = shipped.filter(f => !(f === 'index.html' || f === '404.html' || f === 'favicon.svg' || f === '.nojekyll' || f.startsWith(`${assets}/`)));
if (unexpected.length) { console.error('Unexpected files in dist:', unexpected); process.exit(1); }
if (!existsSync(join(out, assets, 'js/main.js'))) { console.error('main.js missing from build'); process.exit(1); }
const bytes = files(out).reduce((s, f) => s + statSync(f).size, 0);
console.log(`Built dist/ (${shipped.length} files, ${(bytes / 1024).toFixed(0)} KB), assets in ${assets}/, 40 rudiments validated.`);
