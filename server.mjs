import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyEvent, createStore, exportAudit, importCsv } from './src/domain.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/sample.csv', ['sample.csv', 'text/csv']],
  ['/src/domain.mjs', ['src/domain.mjs', 'text/javascript']]
]);

function send(response, status, body, mime = 'application/json') {
  response.writeHead(status, {
    'Content-Type': mime + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(body);
}

async function body(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes <= 32768) chunks.push(chunk);
  }
  if (bytes > 32768) throw new RangeError('Corpo maior que 32 KiB.');
  return Buffer.concat(chunks).toString('utf8');
}

export function createDemoServer() {
  let state = createStore();
  return createServer(async (request, response) => {
    const host = request.headers.host || '';
    if (!/^(localhost|127\.0\.0\.1)(:[0-9]+)?$/.test(host) ||
        (request.headers.origin && request.headers.origin !== 'http://' + host)) {
      send(response, 403, JSON.stringify({ error: 'Origem não permitida.' }));
      return;
    }
    const path = request.url.split('?')[0];
    const { method } = request;
    if (method === 'GET' && path === '/api/state') return send(response, 200, JSON.stringify(state));
    if (method === 'GET' && path === '/api/audit') return send(response, 200, exportAudit(state));
    if (method === 'POST' && (path === '/api/import' || path === '/api/events')) {
      const expected = path === '/api/import' ? 'text/csv' : 'application/json';
      if ((request.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== expected) {
        return send(response, 415, JSON.stringify({ error: 'Content-Type esperado: ' + expected }));
      }
      try {
        const input = await body(request);
        state = path === '/api/import' ? importCsv(state, input) : applyEvent(state, JSON.parse(input));
        return send(response, 200, JSON.stringify(state));
      } catch (error) {
        const message = error instanceof SyntaxError ? 'JSON inválido.' : error.message;
        return send(response, error instanceof RangeError ? 413 : 400, JSON.stringify({ error: message }));
      }
    }
    const asset = method === 'GET' && assets.get(path);
    if (asset) {
      try {
        const content = await readFile(new URL('./' + asset[0], import.meta.url));
        return send(response, 200, content, asset[1]);
      } catch {
        return send(response, 404, JSON.stringify({ error: 'Arquivo indisponível.' }));
      }
    }
    return send(response, 404, JSON.stringify({ error: 'Rota inexistente.' }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 3000);
  const server = createDemoServer();
  server.listen(port, '127.0.0.1', () => {
    console.log('Demo local em http://127.0.0.1:' + server.address().port);
  });
}
