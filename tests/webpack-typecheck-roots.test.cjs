const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const webpack = require('webpack');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');
const {
  createTypecheckRootRefresh, RefreshTypecheckRootsPlugin, createWebTypecheckPlugins,
} = require('../apps/web/refresh-typecheck-roots.cjs');

const project = (context, empty = false, baseDirectory = os.tmpdir()) => {
  fs.mkdirSync(baseDirectory, { recursive: true });
  const directory = fs.mkdtempSync(path.join(baseDirectory, 'cyberfish-typecheck-roots-'));
  context.after(() => {
    const resolved = path.resolve(directory);
    assert.ok(resolved.startsWith(`${path.resolve(baseDirectory)}${path.sep}`));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(directory, 'src'));
  const config = path.join(directory, 'tsconfig.json');
  fs.writeFileSync(config, JSON.stringify({
    compilerOptions: {
      composite: true, noEmit: true, strict: true, skipLibCheck: true,
      target: 'es2022', module: 'esnext', moduleResolution: 'bundler', rootDir: 'src',
    },
    include: ['src/**/*.ts', 'src/**/*.tsx'],
    exclude: ['src/**/*.test.ts'],
  }));
  const write = (name, text) => {
    const file = path.join(directory, 'src', name);
    fs.writeFileSync(file, text);
    return file;
  };
  const main = empty ? null : write('main.ts', 'export const count: number = 1;\n');
  const parse = () => ts.getParsedCommandLineOfConfigFile(config, {}, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic: (diagnostic) => { throw diagnostic; },
  });
  return { config, main, write, parse, refresh: createTypecheckRootRefresh(config) };
};

test('initial snapshot and ordinary edits preserve checker input without extra resets', (context) => {
  const fixture = project(context);
  assert.deepEqual(fixture.refresh({}), {});
  fixture.write('main.ts', 'export const count: number = 2;\n');
  const change = Object.freeze({
    changedFiles: Object.freeze([fixture.main]),
    deletedFiles: Object.freeze([]),
    metadata: 'preserved',
  });
  const result = fixture.refresh(change);
  assert.deepEqual(result, change);
  assert.notEqual(result, change);
  assert.notEqual(result.changedFiles, change.changedFiles);
  assert.notEqual(result.deletedFiles, change.deletedFiles);
});

test('an imported new root forces config refresh even when the watcher reports only its importer', (context) => {
  const fixture = project(context);
  const initial = fixture.parse();
  fixture.refresh({});
  const added = fixture.write('added.ts', 'export const count = 2;\n');
  fixture.write('main.ts', "import { count } from './added';\nexport const result: number = count;\n");

  const staleProgram = ts.createProgram(initial.fileNames, initial.options);
  assert.ok(ts.getPreEmitDiagnostics(staleProgram).some((diagnostic) => diagnostic.code === 6307));
  const change = Object.freeze({ changedFiles: Object.freeze([fixture.main]) });
  assert.deepEqual(fixture.refresh(change), { changedFiles: [fixture.main, fixture.config] });
  assert.deepEqual(change.changedFiles, [fixture.main]);

  const current = fixture.parse();
  assert.ok(current.fileNames.some((file) => path.normalize(file) === path.normalize(added)));
  const refreshedProgram = ts.createProgram(current.fileNames, current.options);
  assert.ok(!ts.getPreEmitDiagnostics(refreshedProgram).some((diagnostic) => diagnostic.code === 6307));
  assert.deepEqual(fixture.refresh(change), change);
});

test('deleted roots retain deletion events and trigger exactly one config refresh', (context) => {
  const fixture = project(context);
  const removed = fixture.write('removed.ts', 'export const removed = true;\n');
  fixture.refresh({});
  fs.unlinkSync(removed);
  const change = Object.freeze({ changedFiles: Object.freeze([]), deletedFiles: Object.freeze([removed]) });
  assert.deepEqual(fixture.refresh(change), {
    changedFiles: [fixture.config], deletedFiles: [removed],
  });
  assert.deepEqual(fixture.refresh(change), change);
});

test('an empty initial root list is tracked and a later source file refreshes it', (context) => {
  const fixture = project(context, true);
  assert.deepEqual(fixture.refresh(), {});
  fixture.write('first.tsx', 'export const first = 1;\n');
  assert.deepEqual(fixture.refresh({}), { changedFiles: [fixture.config] });
});

test('excluded test files do not reset roots and config paths are not duplicated', (context) => {
  const fixture = project(context);
  fixture.refresh({});
  const excluded = fixture.write('example.test.ts', 'export const testValue = true;\n');
  assert.deepEqual(fixture.refresh({ changedFiles: [excluded] }), { changedFiles: [excluded] });
  fixture.write('included.ts', 'export const value = true;\n');
  assert.deepEqual(fixture.refresh({ changedFiles: [fixture.config] }), { changedFiles: [fixture.config] });
});

test('the public checker hook refreshes roots while ordinary TypeScript errors remain visible', async (context) => {
  const fixture = project(context);
  const compiler = {};
  new RefreshTypecheckRootsPlugin(fixture.config).apply(compiler);
  const hook = ForkTsCheckerWebpackPlugin.getCompilerHooks(compiler).start;
  assert.deepEqual(await hook.promise({}, {}), {});
  fixture.write('invalid.ts', 'export const invalid: number = "still an error";\n');
  assert.deepEqual(await hook.promise({}, {}), { changedFiles: [fixture.config] });
  const current = fixture.parse();
  assert.equal(current.options.composite, true);
  const program = ts.createProgram(current.fileNames, current.options);
  assert.ok(ts.getPreEmitDiagnostics(program).some((diagnostic) => diagnostic.code === 2322));
});

test('one real webpack watcher handles added roots, reports type errors, recovers, and handles deletion', { timeout: 45000 }, async (context) => {
  // Use the workspace to exercise normal Windows paths, without TEMP's 8.3 alias.
  const fixture = project(context, false, path.join(__dirname, '..', 'tmp'));
  const directory = path.dirname(fixture.config);
  const config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  Object.assign(config.compilerOptions, {
    noEmit: false, emitDeclarationOnly: true, declarationMap: true, outDir: 'types',
  });
  fs.writeFileSync(fixture.config, JSON.stringify(config));
  fixture.write('main.ts', 'export const base = 1;\n');
  const compiler = webpack({
    mode: 'development', context: directory, entry: fixture.main,
    resolve: { extensions: ['.ts', '.js'] },
    output: { path: path.join(directory, 'out'), filename: 'main.js' },
    infrastructureLogging: { level: 'none' },
    plugins: createWebTypecheckPlugins(fixture.config),
  });
  let pending;
  const waitForIssues = (action) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending = undefined;
      reject(new Error('Timed out waiting for the webpack type checker.'));
    }, 10000);
    pending = {
      resolve: (issues) => { clearTimeout(timer); pending = undefined; resolve(issues); },
      reject: (error) => { clearTimeout(timer); pending = undefined; reject(error); },
    };
    action?.();
  });
  ForkTsCheckerWebpackPlugin.getCompilerHooks(compiler).issues.tap('TypecheckWatchRegression', (issues) => {
    pending?.resolve(issues);
    return issues;
  });
  const initial = waitForIssues();
  const watching = compiler.watch({ aggregateTimeout: 100 }, (error) => {
    if (error) pending?.reject(error);
  });
  try {
    assert.deepEqual(await initial, []);
    const added = path.join(directory, 'src', 'probe.ts');
    assert.deepEqual(await waitForIssues(() => {
      fixture.write('probe.ts', 'export const probe = true;\n');
      fixture.write('main.ts', 'export const base = 1;\nexport { probe } from "./probe";\n');
    }), []);
    const errors = await waitForIssues(() => {
      fixture.write('probe.ts', 'let value = 1;\nvalue = "still a type error";\nexport const probe = value;\n');
    });
    assert.ok(errors.some((issue) => issue.code === 'TS2322'));
    assert.ok(errors.every((issue) => issue.code !== 'TS6307'));
    assert.deepEqual(await waitForIssues(() => {
      fixture.write('probe.ts', 'export const probe = true;\n');
    }), []);
    assert.deepEqual(await waitForIssues(() => {
      fixture.write('main.ts', 'export const base = 1;\n');
      fs.unlinkSync(added);
    }), []);
    assert.equal(fs.existsSync(path.join(directory, 'types')), false);
  } finally {
    await new Promise((resolve, reject) => {
      watching.close((watchError) => compiler.close((compilerError) => {
        if (watchError || compilerError) reject(watchError ?? compilerError);
        else resolve();
      }));
    });
  }
});
