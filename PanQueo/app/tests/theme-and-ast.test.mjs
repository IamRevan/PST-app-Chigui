import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parser = require('@babel/parser');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(APP_ROOT, 'src');

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

function walkFiles(dir, extensions, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, extensions, acc);
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function visitAst(node, visitor) {
  if (!node || typeof node !== 'object') return;
  visitor(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) {
        if (child && typeof child.type === 'string') {
          visitAst(child, visitor);
        }
      }
    } else if (value && typeof value.type === 'string') {
      visitAst(value, visitor);
    }
  }
}

const getTsSourceFiles = () => {
  const files = walkFiles(SRC_DIR, ['.ts', '.tsx']);
  const appTsx = path.join(APP_ROOT, 'App.tsx');
  if (fs.existsSync(appTsx)) {
    files.unshift(appTsx);
  }
  return files;
};

test('theme: lightColors y darkColors tienen 100% paridad de claves y retrocompatibilidad', async () => {
  const { colors, lightColors, darkColors } = await import('../src/lib/theme/index.ts');

  assert.equal(colors, lightColors, 'colors debe referenciar a lightColors para retrocompatibilidad');

  const lightKeys = Object.keys(lightColors).sort();
  const darkKeys = Object.keys(darkColors).sort();

  assert.deepEqual(
    darkKeys,
    lightKeys,
    'lightColors y darkColors deben tener exactamente las mismas claves',
  );

  for (const key of lightKeys) {
    assert.match(lightColors[key], HEX_COLOR_RE, `lightColors.${key} debe ser hex válido`);
    assert.match(darkColors[key], HEX_COLOR_RE, `darkColors.${key} debe ser hex válido`);
  }
});

test('theme: identidad de marca y paleta oscura alineada con PanQueo Web', async () => {
  const { lightColors, darkColors } = await import('../src/lib/theme/index.ts');

  // Marca inmutable en ambos modos
  assert.equal(lightColors.primaryContainer, '#ffc107');
  assert.equal(lightColors.onPrimaryContainer, '#261a00');
  assert.equal(darkColors.primaryContainer, '#ffc107');
  assert.equal(darkColors.onPrimaryContainer, '#261a00');

  // Paleta oscura de PanQueo Web
  assert.equal(darkColors.background, '#141310');
  assert.equal(darkColors.surface, '#141310');
  assert.equal(darkColors.surfaceContainerLowest, '#1e1c17');
  assert.equal(darkColors.surfaceContainerLow, '#221f19');
  assert.equal(darkColors.surfaceContainer, '#262319');
  assert.equal(darkColors.surfaceContainerHigh, '#2c2820');
  assert.equal(darkColors.onSurface, '#ece7de');
  assert.equal(darkColors.onSurfaceVariant, '#c9c2b5');
  assert.equal(darkColors.outline, '#8d8168');
  assert.equal(darkColors.primary, '#fabd00');
  assert.equal(darkColors.error, '#ff8a80');
  assert.equal(darkColors.tertiary, '#7ce17b');
});

test('migracion TS: no existen archivos .js en src/ ni App.js en la raíz', () => {
  const legacyJsFiles = walkFiles(SRC_DIR, ['.js']).map((f) => path.relative(APP_ROOT, f));
  if (fs.existsSync(path.join(APP_ROOT, 'App.js'))) {
    legacyJsFiles.unshift('App.js');
  }

  assert.equal(fs.existsSync(path.join(APP_ROOT, 'App.tsx')), true, 'Debe existir App.tsx en la raíz');
  assert.deepEqual(
    legacyJsFiles,
    [],
    `No deben quedar archivos .js en src/ ni App.js:\n${legacyJsFiles.join('\n')}`,
  );
});

test('ast: todos los archivos .ts/.tsx de PanQueo/app parsean sin errores de sintaxis', () => {
  const allSourceFiles = getTsSourceFiles();
  assert.ok(allSourceFiles.length > 0, 'Debe existir al menos un archivo .ts/.tsx en src/');
  const errors = [];

  for (const filePath of allSourceFiles) {
    const source = fs.readFileSync(filePath, 'utf8');
    try {
      parser.parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
    } catch (err) {
      errors.push(`${path.relative(APP_ROOT, filePath)}: ${err.message}`);
    }
  }

  assert.deepEqual(errors, [], `Errores de sintaxis encontrados:\n${errors.join('\n')}`);
});

test('ast: ningún archivo importa SafeAreaView desde react-native', () => {
  const allSourceFiles = getTsSourceFiles();
  const violations = [];

  for (const filePath of allSourceFiles) {
    const source = fs.readFileSync(filePath, 'utf8');
    const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });

    for (const node of ast.program.body) {
      if (node.type === 'ImportDeclaration' && node.source.value === 'react-native') {
        for (const spec of node.specifiers) {
          if (spec.type === 'ImportSpecifier' && spec.imported.name === 'SafeAreaView') {
            violations.push(`${path.relative(APP_ROOT, filePath)}:${node.loc?.start?.line ?? 0}`);
          }
        }
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `SafeAreaView debe importarse desde react-native-safe-area-context:\n${violations.join('\n')}`,
  );
});

test('ast: ningún estilo combina fontWeight con fontFamily fija (fonts.*)', () => {
  const allSourceFiles = getTsSourceFiles();
  const violations = [];

  for (const filePath of allSourceFiles) {
    const source = fs.readFileSync(filePath, 'utf8');
    const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });

    visitAst(ast, (node) => {
      if (node.type !== 'ObjectExpression') return;

      let hasFontWeight = false;
      let hasFixedFontsFamily = false;

      for (const prop of node.properties) {
        if (prop.type !== 'ObjectProperty' || prop.computed) continue;
        const propName = prop.key.name || prop.key.value;

        if (propName === 'fontWeight') {
          hasFontWeight = true;
        }
        if (propName === 'fontFamily') {
          if (
            prop.value.type === 'MemberExpression' &&
            prop.value.object.type === 'Identifier' &&
            prop.value.object.name === 'fonts'
          ) {
            hasFixedFontsFamily = true;
          }
        }
      }

      if (hasFontWeight && hasFixedFontsFamily) {
        violations.push(`${path.relative(APP_ROOT, filePath)}:${node.loc?.start?.line ?? 0}`);
      }
    });
  }

  assert.deepEqual(
    violations,
    [],
    `No mezclar fontWeight con fonts.*:\n${violations.join('\n')}`,
  );
});
