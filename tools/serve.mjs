// Shows dist/fallboard.html at http://localhost:8080. Browsers only allow the microphone on localhost or https.
import http from 'node:http';
import { readFileSync } from 'node:fs';
const page = new URL('../dist/fallboard.html', import.meta.url), port = Number(process.env.PORT ?? 8080);
http.createServer((_, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(readFileSync(page)); })
  .listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
