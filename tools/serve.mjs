// Shows dist/clara.html at http://localhost:8080. Browsers only allow the microphone on localhost or https.
import http from 'node:http';
// With SCAN_FILES set to a folder holding seg.zip, enc.zip and dec.zip (see scan/src/files.ts), scanning works here too.
import { existsSync, readFileSync } from 'node:fs';
const page = new URL('../dist/clara.html', import.meta.url), port = Number(process.env.PORT ?? 8080);
const files = { '/scan/ort.wasm.gz': new URL('../dist/scan/ort.wasm.gz', import.meta.url).pathname, ...Object.fromEntries(['seg', 'enc', 'dec'].map(n => [`/scan/${n}.zip`, `${process.env.SCAN_FILES ?? '/nowhere'}/${n}.zip`])) };
http.createServer((req, res) => {
  const f = files[req.url]; if (f || req.url.startsWith('/scan/')) { if (f && existsSync(f)) { res.setHeader('content-type', 'application/octet-stream'); res.end(req.method === 'HEAD' ? '' : readFileSync(f)); } else { res.statusCode = 404; res.end(); } return; }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(readFileSync(page)); })
  .listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
