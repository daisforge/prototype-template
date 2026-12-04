/** Обновляет шаблон из основной ветки и сохраняет локальные прототипы. */
import { parseArgs } from 'node:util';
import { activePreview, refreshPreview } from './preview-server.mjs';
import { workspaceStatus } from './workspace.mjs';
import { checkGigaCodePrograms, root, npm, run } from './lib.mjs';

try {
  const { values } = parseArgs({ options: { client: { type: 'string' } }, strict: false });
  if (values.client === 'gigacode') checkGigaCodePrograms();
  const before = await activePreview();
  const localChanges = run('git', ['status', '--porcelain', '--untracked-files=no'], { stdio: 'pipe' });
  if (localChanges) throw new Error('Сохраните изменения перед обновлением:\n' + localChanges);
  run('git', ['fetch', 'https://github.com/daisforge/prototype-template.git', 'main']);
  // Merge keeps local commits when the working branch tracks a pinned revision.
  run('git', ['merge', '--no-edit', 'FETCH_HEAD']);
  npm(['run', 'setup', '--', ...process.argv.slice(2)]);
  const server = await refreshPreview(before);
  const status = workspaceStatus(root);
  if (server && status.route) console.log('Последний прототип: ' + server.url + status.route);
  else console.log('Для просмотра запустите npm run dev и откройте ' + (status.route ?? '/'));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
