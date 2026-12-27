import { build } from 'esbuild'; import fs from 'fs'; import { createHash } from 'crypto'; import { VER } from './src/version.js';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: ['es2021', 'safari15'], legalComments: 'inline', charset: 'utf8' });
const f = (n, p, w, u) => `@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync('node_modules/' + p).toString('base64')}) format("woff2");unicode-range:${u}}`;
const L = 'U+0000-00FF,U+2013-2014,U+2018-201E,U+2026,U+2605', X = 'U+0100-02FF', n = '@fontsource-variable/nunito/files/nunito-', t = '@fontsource-variable/fredoka/files/fredoka-';
const fonts = f('Nunito', n + 'latin-wght-normal.woff2', '400 900', L) + f('Nunito', n + 'latin-ext-wght-normal.woff2', '400 900', X) + f('Fredoka', t + 'latin-wght-normal.woff2', '400 700', L) + f('Fredoka', t + 'latin-ext-wght-normal.woff2', '400 700', X);
let h = fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replaceAll('/*VER*/', VER).replace('/*APP*/', () => r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'));
const js = h.slice(h.lastIndexOf('<script>') + 8, h.lastIndexOf('</script>')), sha = createHash('sha256').update(js, 'utf8').digest('base64');
h = h.replace('/*CSP*/', () => `default-src 'none'; script-src 'sha256-${sha}'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'`);
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h);
fs.writeFileSync('dist/sw.js', `// After the first visit the game opens without internet
const C='carpet-horses-v${VER}';self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.add('./')).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==C&&n.startsWith('carpet-horses')).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.mode!=='navigate')return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put('./',k))}return r}).catch(()=>caches.match('./')))});
`); fs.copyFileSync('src/room.php', 'dist/room.php'); fs.copyFileSync('src/CHANGELOG.txt', 'dist/CHANGELOG.txt'); console.log((h.length / 1024 | 0) + ' KB');
