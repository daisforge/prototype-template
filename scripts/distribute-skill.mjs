/** Скопировать установочный скилл шаблона в Storybook. */
import fs from 'node:fs';
import path from 'node:path';
import { root } from './lib.mjs';

const target = process.argv[2];
if (!target) throw new Error('Укажите путь к выходному SKILL.md в Storybook.');
fs.copyFileSync(path.join(root, 'skills', 'dais-prototypes', 'SKILL.md'), path.resolve(target));
