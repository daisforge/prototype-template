/** Один React-компонент без оболочки галереи и провайдеров приложения. */
import fs from 'node:fs';
import path from 'node:path';
import { rollup } from 'rollup';
import { transformWithEsbuild } from 'vite';
import { format } from 'prettier';
import { root } from './lib.mjs';
import { selectPrototype } from './prototypes.mjs';

const entry = '\0prototype-content';
const extensions = ['.ts', '.tsx', '.js', '.jsx'];
const images = new Map([
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'],
]);

export async function exportJsx(slug, project = root) {
  slug = selectPrototype(project, slug);
  const src = fs.realpathSync(path.join(project, 'src'));
  const { dependencies } = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8'));
  const packages = Object.keys(dependencies);
  const bundle = await rollup({
    input: entry,
    jsx: 'preserve',
    plugins: [{
      name: 'prototype-jsx',
      resolveId(id, importer) {
        if (id === entry) return entry;
        if (packages.some(name => id === name || id.startsWith(name + '/'))) return false;
        if (!id.startsWith('./') && !id.startsWith('../')) this.error('Неизвестный импорт: ' + id);
        const base = importer === entry ? src : path.dirname(importer);
        const target = path.resolve(base, id.replace(/\?inline$/, ''));
        const files = [target, ...extensions.map(ext => target + ext), ...extensions.map(ext => path.join(target, 'index' + ext))];
        const file = files.find(item => fs.statSync(item, { throwIfNoEntry: false })?.isFile());
        if (!file) this.error('Не найден модуль: ' + id);
        // Проверяем реальный путь, в том числе для ссылок на .references и другие экраны.
        const real = fs.realpathSync(file);
        const relative = path.relative(src, real);
        const [dir, screen] = relative.split(path.sep);
        if (dir === '..' || path.isAbsolute(relative) || (dir === 'prototypes' && screen !== slug)) {
          this.error('Файл за пределами выбранного прототипа: ' + id);
        }
        return real;
      },
      load(id) {
        if (id === entry) return `export { default } from './prototypes/${slug}/index.tsx';`;
        const ext = path.extname(id);
        const mime = images.get(ext);
        if (mime) return `export default 'data:${mime};base64,${fs.readFileSync(id, 'base64')}';`;
        if (ext === '.json') return 'export default ' + JSON.stringify(JSON.parse(fs.readFileSync(id, 'utf8')));
        if (!extensions.includes(ext)) this.error('Формат файла не поддерживается при экспорте JSX: ' + id);
      },
      async transform(code, id) {
        if (!extensions.includes(path.extname(id))) return;
        const result = await transformWithEsbuild(code, id, {
          jsx: 'preserve', target: 'esnext', charset: 'utf8', tsconfigRaw: {},
        });
        if (!/review\/|NotificationsProvider/.test(result.code)) return result.code;
        const { contentJsx } = await import('./content-jsx.mjs');
        return contentJsx(result.code, id, src);
      },
      resolveDynamicImport(id) {
        if (typeof id !== 'string') this.error('Для экспорта JSX укажите путь импорта строкой.');
      },
    }],
  });
  try {
    const { output: [chunk] } = await bundle.generate({ format: 'es', inlineDynamicImports: true });
    const versions = packages.filter(name => chunk.imports.some(id => id === name || id.startsWith(name + '/')))
      .map(name => name + '@' + dependencies[name]).join(', ');
    const header = `// ${slug} · React JSX (automatic runtime) · ${versions}\n\n`;
    return await format(header + chunk.code, { parser: 'babel', singleQuote: true, printWidth: 110 });
  } finally {
    await bundle.close();
  }
}
