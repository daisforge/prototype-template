/** Сформировать скачиваемую копию для Storybook из проверенного коммита шаблона. */
import fs from 'node:fs';
import path from 'node:path';
import { root, run } from './lib.mjs';
const source = 'skills/dais-prototypes/SKILL.md';
const revision = run('git', ['rev-parse', 'HEAD'], { stdio: 'pipe' });
const body = run('git', ['show', revision + ':' + source], { stdio: 'pipe' });
const target = process.argv[2];
if (!target) throw new Error('Укажите путь к выходному SKILL.md в Storybook.');
fs.writeFileSync(path.resolve(target), body.replace('Ревизия установки — `origin/main`', 'Ревизия установки — `' + revision + '`') + '\n');
