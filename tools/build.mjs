// Builds the app into one self-contained page: dist/clara.html, also copied into the iPad shell.
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const dev = process.argv.includes('--dev');
const r = await build({ entryPoints: [root + 'app/src/main.ts'], bundle: true, write: false, format: 'iife', target: ['safari16.4', 'chrome115'], minify: !dev, legalComments: 'none', logLevel: 'warning' });
const NAMES = { C: 0, D: 2, Ds: 3, A: 9 };
const samples = {}; for (const f of readdirSync(root + 'app/samples')) { const m = /^([A-G]s?)(\d)\.mp3$/.exec(f); if (m) samples[NAMES[m[1]] + (Number(m[2]) + 1) * 12] = readFileSync(root + 'app/samples/' + f).toString('base64'); }
const songs = {}; for (const f of readdirSync(root + 'app/songs')) if (f.endsWith('.mid')) songs[f.slice(0, -4)] = readFileSync(root + 'app/songs/' + f).toString('base64');
// Scanning is a part of its own. Without the scan folder the app builds and runs without it.
const css = [readFileSync(root + 'app/style.css', 'utf8')], data = { samples, songs, version: JSON.parse(readFileSync(root + 'package.json', 'utf8')).version }, shell = root + 'ios/Shell/Resources';
if (existsSync(root + 'scan/ui/index.ts')) {
  const w = await build({ entryPoints: [root + 'scan/src/worker.ts'], bundle: true, write: false, format: 'iife', target: ['safari16.4', 'chrome115'], minify: !dev, legalComments: 'none', define: { 'import.meta.url': '""' }, logLevel: 'error' });
  data.scanWorker = w.outputFiles[0].text; css.push(readFileSync(root + 'scan/ui/scan.css', 'utf8'));
  // The iPad runs the reader inside the page, with this file. Android has its own way.
  const wasm = root + 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', packed = gzipSync(readFileSync(wasm), { level: 9 });
  mkdirSync(root + 'dist/scan', { recursive: true }); writeFileSync(root + 'dist/scan/ort.wasm.gz', packed);
  if (existsSync(shell)) writeFileSync(shell + '/ort.wasm.gz', packed);
}
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = readFileSync(root + 'app/index.html', 'utf8')
  .replace('/*CSS*/', () => css.join('')).replace('/*DATA*/', () => JSON.stringify(data).replace(/</g, '\\u003c')).replace('/*JS*/', () => js);
mkdirSync(root + 'dist', { recursive: true });
writeFileSync(root + 'dist/clara.html', html);
if (existsSync(shell)) writeFileSync(shell + '/clara.html', html);
console.log('dist/clara.html', (html.length / 1e6).toFixed(2) + ' MB, script', (js.length / 1e6).toFixed(2) + ' MB');
if (process.argv.includes('--playground')) {
  // The same shell as an app playground, for Swift Playground on the iPad itself.
  const { cpSync, rmSync } = await import('node:fs'); const { execFileSync } = await import('node:child_process');
  const out = root + 'dist/Clara.swiftpm'; rmSync(out, { recursive: true, force: true }); rmSync(out + '.zip', { force: true });
  cpSync(root + 'ios/Shell', out, { recursive: true }); cpSync(root + 'ios/playground/Package.swift', out + '/Package.swift');
  execFileSync('zip', ['-qry', 'Clara.swiftpm.zip', 'Clara.swiftpm'], { cwd: root + 'dist' });
  console.log('dist/Clara.swiftpm.zip');
}
