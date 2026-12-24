import { isObject } from './react-tree';

/** Имена компонентов и иконок по самим функциям из пакета */
export type Library = { names: Map<unknown, string>; iconNames: Map<unknown, string>; version: string };

function isComponent(v: unknown): v is object {
  return typeof v === 'function' || (isObject(v) && typeof v.$$typeof === 'symbol');
}

export async function loadLibrary(): Promise<Library> {
  const [ui, table, icons, pkg] = await Promise.all([
    import('@daisforge/ui'), import('@daisforge/ui/components/TableCanvas'), import('@daisforge/ui/icons'), import('@daisforge/ui/package.json'),
  ]);
  const names = new Map<unknown, string>();
  const add = (v: unknown, n: string) => { if (isComponent(v) && !names.has(v)) { names.set(v, n); } };
  const modules: Record<string, unknown>[] = [ui, table];
  modules.forEach((mod) => Object.keys(mod).forEach((k) => {
    const v = mod[k];
    if (!/^[A-Z]/.test(k)) { return; }
    if (k === 'Canvas' && isObject(v)) { Object.keys(v).forEach((c) => add(v[c], 'Canvas.' + c)); return; }
    add(v, k);
  }));
  /* Части составных компонентов: ModalDF.Main, DrawerDF.Header */
  modules.forEach((mod) => Object.keys(mod).forEach((k) => {
    const v = mod[k];
    if (!/^[A-Z]/.test(k) || !isComponent(v) || k === 'Canvas') { return; }
    Object.getOwnPropertyNames(v).forEach((s) => {
      if (!/^[A-Z]/.test(s)) { return; }
      try { add((v as Record<string, unknown>)[s], k + '.' + s); } catch { /* свойство не читается */ }
    });
  }));
  const iconNames = new Map<unknown, string>();
  Object.entries(icons).forEach(([k, icon]) => { if (/^Icon[A-Z0-9]/.test(k)) { iconNames.set(icon, k); } });
  return { names, iconNames, version: (pkg.default || pkg).version };
}
