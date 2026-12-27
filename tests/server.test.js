// Checks the small local server: it serves the page, and nothing outside the folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.js';

let server, port;
before(async () => {
  server = createServer(fileURLToPath(new URL('..', import.meta.url)));
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  port = server.address().port;
});
after(() => server.close());

const get = path => fetch(`http://127.0.0.1:${port}${path}`);
const rawGet = path => new Promise((resolve, reject) =>
  http.get({ host: '127.0.0.1', port, path }, res => { res.resume(); resolve({ status: res.statusCode }); }).on('error', reject));

test('serves the page and its scripts with the right types', async () => {
  assert.equal((await get('/')).headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal((await get('/js/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
});
test('refuses missing files and paths outside the folder', async () => {
  assert.equal((await get('/nope.js')).status, 404);
  assert.equal((await rawGet('/../../etc/passwd')).status, 404);
  assert.equal((await rawGet('/%2e%2e/%2e%2e/etc/passwd')).status, 404);
  assert.equal((await rawGet('/%zz')).status, 404);
  assert.equal((await get('/.git/config')).status, 404);
  assert.equal((await get('/js')).status, 404);
});
