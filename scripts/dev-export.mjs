/** Скачивание автономного HTML и исходного JSX из галереи localhost. */
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { root } from './lib.mjs';
import { listPrototypes, validSlug } from './prototypes.mjs';
import { exportHtml } from './export-html.mjs';
import { exportJsx } from './export-jsx.mjs';

const prefix = '/__dais/export/';
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export function devExport() {
  let exporting = false;
  return {
    name: 'dais-prototype-download',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith(prefix)) return next();
        res.setHeader('Cache-Control', 'no-store');
        const host = req.headers.host ?? '';
        if (!localHost.test(host) || req.headers.origin !== `http://${host}`) {
          res.writeHead(403).end();
          return;
        }
        if (req.method !== 'POST') {
          res.writeHead(405, { Allow: 'POST' }).end();
          return;
        }
        const target = req.url.slice(prefix.length);
        const jsx = target.endsWith('.jsx');
        const slug = jsx ? target.slice(0, -4) : target;
        if (!validSlug(slug) || !listPrototypes(root).includes(slug)) {
          res.writeHead(404).end();
          return;
        }
        if (exporting) {
          res.writeHead(409).end();
          return;
        }

        // Раздельный каталог позволяет запускать экспорт из терминала параллельно.
        exporting = true;
        let temp;
        try {
          let content;
          if (jsx) {
            content = Buffer.from(await exportJsx(slug));
          } else {
            temp = await fs.mkdtemp(path.join(tmpdir(), 'dais-html-'));
            const { file } = await exportHtml(slug, temp);
            content = await fs.readFile(file);
          }
          res.writeHead(200, {
            'Content-Type': jsx ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="${slug}.${jsx ? 'jsx' : 'html'}"`,
            'Content-Length': content.length,
            'X-Content-Type-Options': 'nosniff',
          }).end(content);
        } catch (error) {
          server.config.logger.error(error.stderr || error.stdout || error.message);
          res.writeHead(500).end();
        } finally {
          exporting = false;
          if (temp) await fs.rm(temp, { recursive: true, force: true }).catch(error => {
            server.config.logger.warn(error.message);
          });
        }
      });
    },
  };
}
