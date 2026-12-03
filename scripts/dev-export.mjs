/** Скачивание свежей автономной сборки из галереи localhost. */
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { root } from './lib.mjs';
import { listPrototypes, validSlug } from './prototypes.mjs';
import { exportHtml } from './export-html.mjs';

const prefix = '/__dais/export/';
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export function devExport() {
  let exporting = false;
  return {
    name: 'dais-html-download',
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
        const slug = req.url.slice(prefix.length);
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
          temp = await fs.mkdtemp(path.join(tmpdir(), 'dais-html-'));
          const { file } = await exportHtml(slug, temp);
          const html = await fs.readFile(file);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="${slug}.html"`,
            'Content-Length': html.length,
            'X-Content-Type-Options': 'nosniff',
          }).end(html);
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
