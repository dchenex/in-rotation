// A tiny web server that hands this folder's files to your browser at http://localhost:4173.
// Browsers won't load JavaScript modules from a double-clicked file, so the page needs one.
// Used by `npm start` and by the tests. It only answers this computer.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export function createServer(rootDir) {
  return http.createServer(async (req, res) => {
    try {
      const asked = decodeURIComponent(req.url.split('?')[0]);
      const parts = asked.split('/').filter(Boolean);
      // A part starting with a dot is either a hidden file or a step out of the folder.
      if (parts.some(part => part.startsWith('.') || /[\\\0:]/.test(part))) throw new Error('refused');
      const file = path.join(rootDir, ...(parts.length ? parts : ['index.html']));
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });
}

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  const server = createServer(path.dirname(fileURLToPath(import.meta.url)));
  server.on('error', error => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.log('In Rotation may already be running. Open http://localhost:4173');
    process.exitCode = 1;
  });
  server.listen(4173, '127.0.0.1', () => console.log('In Rotation is open at http://localhost:4173\nPress Control and C to stop it.'));
}
