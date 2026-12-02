/**
 * Состояние локального рабочего пространства. Работает до установки зависимостей.
 * Запуск: node scripts/workspace.mjs status [<slug>]
 *         node scripts/workspace.mjs use <slug>
 */
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { root } from './lib.mjs';
import { listPrototypes } from './prototypes.mjs';

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Не удалось прочитать ${file}: ${error.message}`, { cause: error });
    return undefined;
  }
}

export function writeLocalFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function writeJson(file, data) {
  writeLocalFile(file, JSON.stringify(data, null, 2) + '\n');
}

const markerPath = project => path.join(project, '.local', 'dais-prototype.json');
export const registryPath = (home = homedir()) => path.join(home, '.dais-prototypes', 'project.json');

export function registerProject(project, home) {
  const marker = markerPath(project);
  if (!fs.existsSync(marker)) writeJson(marker, {});
  const registry = registryPath(home);
  writeJson(registry, { ...readJson(registry), projectDir: project });
}

export function installFingerprint(project) {
  return createHash('sha256')
    .update(fs.readFileSync(path.join(project, 'package.json')))
    .update(fs.readFileSync(path.join(project, 'package-lock.json')))
    .update(`${process.platform}:${process.arch}:${process.versions.node}`)
    .digest('hex');
}

export function markInstalled(project, fingerprint) {
  const marker = markerPath(project);
  writeJson(marker, { ...readJson(marker), installFingerprint: fingerprint });
}

export function dependenciesInstalled(project) {
  try {
    const marker = readJson(markerPath(project));
    const lock = readJson(path.join(project, 'package-lock.json'));
    return marker?.installFingerprint === installFingerprint(project)
      && ['@daisforge/ui', '@daisforge/ui-mcp', 'react', 'styled-components', 'vite', 'typescript']
        .every(name => readJson(path.join(project, 'node_modules', name, 'package.json'))?.version === lock.packages[`node_modules/${name}`]?.version);
  } catch {
    return false;
  }
}

export function workspaceStatus(project, requestedSlug) {
  const prototypes = listPrototypes(project);
  const marker = readJson(markerPath(project));
  const lastPrototype = prototypes.includes(marker?.lastPrototype) ? marker.lastPrototype : undefined;
  const slug = requestedSlug ?? lastPrototype ?? (prototypes.length === 1 ? prototypes[0] : undefined);
  const current = prototypes.includes(slug) ? slug : undefined;
  return {
    projectDir: project,
    dependenciesReady: dependenciesInstalled(project),
    lastPrototype: lastPrototype ?? null,
    selectedPrototype: current ?? null,
    route: current ? `/#/${current}` : null,
    prototypes,
  };
}

export function selectLastPrototype(project, slug) {
  if (!listPrototypes(project).includes(slug)) throw new Error(`Вариант «${slug}» не найден.`);
  const marker = markerPath(project);
  writeJson(marker, { ...readJson(marker), lastPrototype: slug });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, slug, ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Укажите один вариант.');
    if (command === 'use' && slug) selectLastPrototype(root, slug);
    else if (command !== 'status') throw new Error('Использование: node scripts/workspace.mjs status [<slug>] или use <slug>');
    console.log(JSON.stringify(workspaceStatus(root, slug), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
