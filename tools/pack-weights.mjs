// Packs trained float32 weights into engine/src/listen/weights.ts. Usage: node tools/pack-weights.mjs <net.bin>
import { readFileSync, writeFileSync } from 'node:fs';
const b = readFileSync(process.argv[2]); const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const D = f.length; const A = 48, B = 24; const P = (D - A - A * B - B - B - 1) / A; const sizes = [P * A, A, A * B, B, B, 1];
const parts = []; let o = 0;
for (const n of sizes) { const s = f.subarray(o, o + n); o += n; const m = Math.max(...s.map(Math.abs), 1e-9) / 32767; const buf = Buffer.alloc(8 + n * 2); buf.writeUInt32LE(n, 0); buf.writeFloatLE(m, 4); s.forEach((v, i) => buf.writeInt16LE(Math.round(v / m), 8 + i * 2)); parts.push(buf); }
writeFileSync(new URL('../engine/src/listen/weights.ts', import.meta.url), `// Made by tools/pack-weights.mjs from a network trained on rendered piano notes (Salamander Grand, CC BY 3.0, and FluidR3 GM, MIT). Do not edit.\nexport const WEIGHTS = '${Buffer.concat(parts).toString('base64')}';\n`);
console.log('patch', P, 'weights', D);
