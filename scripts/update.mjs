/** Обновляет шаблон из основной ветки и сохраняет локальные прототипы. */
import { npm, run } from './lib.mjs';

try {
  const localChanges = run('git', ['status', '--porcelain', '--untracked-files=no'], { stdio: 'pipe' });
  if (localChanges) throw new Error('Сохраните изменения отслеживаемых файлов перед обновлением шаблона.');
  run('git', ['fetch', 'https://github.com/daisforge/prototype-template.git', 'main']);
  // Merge keeps local commits when the working branch tracks a pinned revision.
  run('git', ['merge', '--no-edit', 'FETCH_HEAD']);
  npm(['run', 'setup', '--', ...process.argv.slice(2)]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
