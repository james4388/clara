// Compiles kernels.c and puts it into engine/src/listen/wasm.ts. Usage: node tools/listen/build-kernels.mjs (needs clang with wasm-ld)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const here = new URL('.', import.meta.url).pathname, out = join(mkdtempSync(join(tmpdir(), 'clara-')), 'kernels.wasm');
execFileSync('clang', ['--target=wasm32', '-Os', '-fno-builtin', '-msimd128', '-ffast-math', '-nostdlib', '-Wl,--no-entry', '-Wl,--import-memory', '-Wl,--strip-all', '-o', out, here + 'kernels.c'], { stdio: 'inherit' });
const b = readFileSync(out);
// Older Chrome refuses to compile more than this at once on the page's own thread.
if (b.length > 4096) throw new Error(`${b.length} bytes, more than 4096`);
writeFileSync(here + '../../engine/src/listen/wasm.ts', `// Made by tools/listen/build-kernels.mjs from kernels.c. Do not edit.\nexport const WASM = '${b.toString('base64')}';\n`);
console.log(b.length, 'bytes');
