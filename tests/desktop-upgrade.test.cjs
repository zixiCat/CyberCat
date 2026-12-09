const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { configureUserData, prepareWorkspace } = require('../desktop/workspace.cjs');

const profileFixture = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberfish-upgrade-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const paths = { appData: path.join(root, 'profiles'), userData: path.join(root, 'profiles', 'CyberFish') };
  const app = { getPath: (name) => paths[name], setPath: (name, value) => { paths[name] = value; } };
  return { root, paths, app, legacy: path.join(paths.appData, 'CyberCat') };
};

const write = (root, relativePath, content) => {
  const filePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
};

test('an installed CyberCat profile is reused with its API configuration, custom commands, history and browser state intact', (t) => {
  const f = profileFixture(t);
  const originalFiles = {
    'workspace/.env': 'OPENAI_API_KEY=fixture-key\nCYBERCAT_BASH_PATH=custom-bash\n',
    'workspace/commands/custom.sh': 'echo custom\n',
    'workspace/commands/default.sh': 'echo customized\n',
    'workspace/prompts/personal.md': 'Personal prompt\n',
    'workspace/tmp/translation-history.json': '[{"text":"Previous translation"}]',
    'Local Storage/leveldb/fixture.log': 'Saved renderer preferences',
  };
  for (const [file, content] of Object.entries(originalFiles)) write(f.legacy, file, content);
  const resourcesPath = path.join(f.root, 'resources');
  write(resourcesPath, 'defaults/.env.example', 'OPENAI_API_KEY=\nCYBERFISH_BASH_PATH=\n');
  write(resourcesPath, 'defaults/commands/default.sh', 'echo replaced\n');
  write(resourcesPath, 'defaults/commands/new.sh', 'echo new\n');
  write(resourcesPath, 'defaults/prompts/new.md', 'New default prompt\n');

  assert.equal(configureUserData(f.app), f.legacy);
  const workspace = prepareWorkspace({ isPackaged: true, userDataPath: f.paths.userData, resourcesPath });
  assert.equal(workspace, path.join(f.legacy, 'workspace'));
  for (const [file, content] of Object.entries(originalFiles)) {
    assert.equal(fs.readFileSync(path.join(f.legacy, file), 'utf8'), content, file);
  }
  assert.equal(fs.readFileSync(path.join(workspace, 'commands/new.sh'), 'utf8'), 'echo new\n');
  assert.equal(fs.readFileSync(path.join(workspace, 'prompts/new.md'), 'utf8'), 'New default prompt\n');
  assert.equal(fs.existsSync(path.join(f.paths.appData, 'CyberFish')), false);
});

test('legacy data stays authoritative when both profile directories already exist', (t) => {
  const f = profileFixture(t);
  write(f.legacy, 'workspace/.env', 'OPENAI_API_KEY=old-profile\n');
  write(f.paths.userData, 'workspace/.env', 'OPENAI_API_KEY=new-profile\n');
  assert.equal(configureUserData(f.app), f.legacy);
  assert.equal(fs.readFileSync(path.join(f.root, 'profiles/CyberFish/workspace/.env'), 'utf8'), 'OPENAI_API_KEY=new-profile\n');
});

test('a fresh install uses the CyberFish profile and initializes defaults once', (t) => {
  const f = profileFixture(t);
  const resourcesPath = path.join(f.root, 'resources');
  write(resourcesPath, 'defaults/.env.example', 'CYBERFISH_BASH_PATH=\n');
  write(resourcesPath, 'defaults/commands/default.sh', 'echo default\n');
  write(resourcesPath, 'defaults/prompts/default.md', 'Default prompt\n');
  assert.equal(configureUserData(f.app), path.join(f.paths.appData, 'CyberFish'));
  const options = { isPackaged: true, userDataPath: f.paths.userData, resourcesPath };
  const workspace = prepareWorkspace(options);
  assert.equal(fs.readFileSync(path.join(workspace, '.env'), 'utf8'), 'CYBERFISH_BASH_PATH=\n');
  write(workspace, '.env', 'CYBERFISH_BASH_PATH=personal-bash\n');
  prepareWorkspace(options);
  assert.equal(fs.readFileSync(path.join(workspace, '.env'), 'utf8'), 'CYBERFISH_BASH_PATH=personal-bash\n');
});

test('development continues using the checkout instead of a packaged workspace', () => {
  assert.equal(prepareWorkspace({ isPackaged: false, repoRoot: '/checkout' }), '/checkout');
});

test('desktop startup selects the legacy profile before acquiring its single-instance lock', (t) => {
  const f = profileFixture(t);
  write(f.legacy, 'workspace/.env', 'OPENAI_API_KEY=fixture-key\n');
  const calls = [];
  const app = Object.assign(new EventEmitter(), f.app, {
    setName: (name) => calls.push(`name:${name}`),
    setPath: (name, value) => { f.app.setPath(name, value); calls.push(`path:${name}`); },
    requestSingleInstanceLock: () => { calls.push(`lock:${f.paths.userData}`); return true; },
    whenReady: () => ({ then: () => ({ catch: () => undefined }) }),
  });
  const mainPath = require.resolve('../desktop/main.cjs');
  vm.runInNewContext(fs.readFileSync(mainPath, 'utf8'), {
    __dirname: path.dirname(mainPath),
    require: (name) => name === 'electron' ? { app } : name.startsWith('./') ? require(path.resolve(path.dirname(mainPath), name)) : require(name),
  });
  assert.deepEqual(calls, ['name:CyberFish', 'path:userData', `lock:${f.legacy}`]);
});
