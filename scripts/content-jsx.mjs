/** Убираем инструменты редактора только при выгрузке. Работаем с импортами, чтобы
 * не менять одноимённые компоненты и переменные внутри самого экрана. */
import path from 'node:path';
import { transformSync, types as t } from '@babel/core';

function unwrapProvider(element) {
  const children = element.node.children.filter(child => !t.isJSXText(child) || child.value.trim());
  const only = children.length === 1 && children[0];
  element.replaceWith(t.isJSXElement(only) || t.isJSXFragment(only)
    ? only : t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), element.node.children));
}

function unwrapVariant(element) {
  const initial = element.node.openingElement.attributes.find(a => t.isJSXAttribute(a) && a.name.name === 'initial')?.value?.expression;
  const render = element.get('children').find(child => child.isJSXExpressionContainer() && child.get('expression').isArrowFunctionExpression())?.get('expression');
  if (!initial || !render) throw element.buildCodeFrameError('Ожидается Variant с initial и функцией отображения.');
  const { params: [param], body } = render.node;
  // Типовые Button и Badge получают исходные свойства напрямую на месте {...props}.
  const refs = t.isIdentifier(param) && render.scope.getBinding(param.name)?.referencePaths;
  if (t.isJSXElement(body) && refs?.length === 1 && refs[0].parentPath.isJSXSpreadAttribute()) {
    const props = initial.properties;
    if (t.isObjectExpression(initial) && props.every(p => t.isObjectProperty(p) && !p.computed && t.isIdentifier(p.key))) {
      refs[0].parentPath.replaceWithMultiple(props.map(p => t.jsxAttribute(t.jsxIdentifier(p.key.name),
        t.isStringLiteral(p.value) ? p.value : t.jsxExpressionContainer(p.value))));
    } else {
      refs[0].replaceWith(initial);
    }
    element.replaceWith(body);
    return;
  }
  // Segment передаёт одинаковые константы нескольким пунктам и самой группе.
  if (t.isJSXElement(body) && t.isObjectPattern(param) && t.isObjectExpression(initial)
    && initial.properties.every(p => t.isObjectProperty(p) && !p.computed && t.isLiteral(p.value))) {
    const values = new Map(initial.properties.map(p => [p.key.name, p.value]));
    if (param.properties.every(p => t.isObjectProperty(p) && !p.computed && t.isIdentifier(p.value) && values.has(p.key.name))) {
      for (const prop of param.properties) {
        const value = values.get(prop.key.name);
        for (const ref of render.scope.getBinding(prop.value.name).referencePaths) {
          ref.replaceWith(t.cloneNode(value));
        }
      }
      element.replaceWith(body);
      return;
    }
  }
  // Для произвольной функции сохраняем деструктуризацию и однократное вычисление initial.
  const call = t.callExpression(render.node, [initial]);
  element.replaceWith(element.parentPath.isJSXElement() || element.parentPath.isJSXFragment()
    ? t.jsxExpressionContainer(call) : call);
}

function replaceDemoState(binding) {
  const declaration = binding.path.parentPath;
  const local = binding.scope.hasBinding('useState') ? binding.scope.generateUidIdentifier('useState') : t.identifier('useState');
  for (const ref of binding.referencePaths) {
    const call = ref.parentPath;
    if (!call.isCallExpression() || call.node.callee !== ref.node || call.node.arguments.length !== 2) {
      throw ref.buildCodeFrameError('Ожидается вызов useDemoState с ключом и начальным состоянием.');
    }
    call.replaceWith(t.callExpression(local, [call.node.arguments[1]]));
  }
  declaration.insertBefore(t.importDeclaration([t.importSpecifier(local, t.identifier('useState'))], t.stringLiteral('react')));
}

function stripTools(program, file, src) {
  const wrappers = new Map();
  const removed = [];
  for (const declaration of program.get('body')) {
    if (!declaration.isImportDeclaration()) continue;
    const from = declaration.node.source.value;
    const module = path.resolve(path.dirname(file), from).replace(/\.tsx?$/, '');
    for (const spec of declaration.get('specifiers')) {
      if (!spec.isImportSpecifier()) continue;
      const name = spec.node.imported.name;
      const binding = spec.scope.getBinding(spec.node.local.name);
      if (from === '@daisforge/ui' && name === 'NotificationsProvider') wrappers.set(binding, unwrapProvider);
      else if (module === path.join(src, 'review/Variant') && name === 'Variant') wrappers.set(binding, unwrapVariant);
      else if (module === path.join(src, 'review/phoneState') && name === 'useDemoState') replaceDemoState(binding);
      else continue;
      removed.push(spec);
    }
  }
  program.traverse({
    JSXElement: { exit(element) {
      const tag = element.node.openingElement.name;
      if (t.isJSXIdentifier(tag)) wrappers.get(element.scope.getBinding(tag.name))?.(element);
    } },
  });
  // Снимаем только обработанные импорты. Не оставляем ссылок на удалённые имена.
  program.scope.crawl();
  for (const spec of removed) {
    const name = spec.node.local.name;
    if (program.scope.getBinding(name)?.referenced) throw spec.buildCodeFrameError('Не удалось вынести из JSX ' + name);
    const declaration = spec.parentPath;
    if (declaration.node.specifiers.length === 1) declaration.remove();
    else spec.remove();
  }
}

export function contentJsx(code, file, src) {
  return transformSync(code, {
    babelrc: false, configFile: false, filename: file, parserOpts: { plugins: ['jsx'] },
    plugins: [() => ({ visitor: { Program(program) { stripTools(program, file, src); } } })],
  }).code;
}
