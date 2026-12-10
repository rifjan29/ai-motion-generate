import { createServer } from 'node:http';
import next from 'next';

const port = Number(process.env.PORT || 3000);
const hostname = '0.0.0.0';
const dev = process.argv.includes('--dev');

if (!dev) {
  (process.env as Record<string, string>).NODE_ENV = 'production';
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

await app.prepare();

const server = createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('Error handling request:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  });
});

server.listen(port, hostname, () => {
  console.log(`AI Motion Content Factory listening on http://${hostname}:${port}`);
});
