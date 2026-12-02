/**
 * Собирает один экран в автономный файл. Используется CLI и сервером localhost.
 * CLI: npm run export:html -- <slug>
 */
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { root } from './lib.mjs';
import { selectPrototype } from './prototypes.mjs';
import { checkHtml } from './check-html.mjs';

const exec = promisify(execFile);

export async function exportHtml(slug, outDir) {
  slug = selectPrototype(root, slug);
  outDir ??= path.join(root, 'dist-html', slug);
  const options = { cwd: root, timeout: 300_000 };
  const buildOptions = { ...options, env: { ...process.env, DAIS_PROTOTYPE: slug } };
  await exec(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '--noEmit'], options);
  await exec(process.execPath, [
    path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'offline', '--outDir', outDir,
  ], buildOptions);
  return checkHtml(outDir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1) throw new Error('Укажите один ID: npm run export:html -- <slug>');
    await exportHtml(args[0]);
  } catch (error) {
    console.error(error.stderr || error.stdout || error.message);
    process.exitCode = 1;
  }
}
