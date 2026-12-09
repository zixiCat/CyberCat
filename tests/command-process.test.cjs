const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const runWithEnv = (env) => {
  let spawned;
  const source = transformSync(readFileSync(require.resolve('../apps/service/src/app/services/commands/process.ts'), 'utf8'), {
    loader: 'ts', format: 'cjs', target: 'node22',
  }).code;
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    process: { env, platform: 'linux' },
    require: (name) => name === 'child_process' ? {
      spawn: (executable, args, options) => {
        spawned = { executable, args, options };
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        return child;
      },
    } : require(name),
  });
  module.exports.runCommandProcess({ command: { scriptPath: '/scripts/custom.sh' }, scriptsRoot: '/scripts' });
  return spawned;
};

test('command execution prefers CYBERFISH_BASH_PATH while accepting an existing CYBERCAT_BASH_PATH', () => {
  assert.equal(runWithEnv({ CYBERFISH_BASH_PATH: ' new-bash ', CYBERCAT_BASH_PATH: 'old-bash' }).executable, 'new-bash');
  assert.equal(runWithEnv({ CYBERCAT_BASH_PATH: ' old-bash ' }).executable, 'old-bash');
  assert.equal(runWithEnv({ CYBERFISH_BASH_PATH: ' ', CYBERCAT_BASH_PATH: 'old-bash' }).executable, 'old-bash');
  assert.equal(runWithEnv({}).executable, 'bash');
});

test('the renamed shell setting preserves custom command arguments, working directory and environment', () => {
  const env = { CYBERFISH_BASH_PATH: '/custom/bash', OPENAI_API_KEY: 'fixture-key' };
  const result = runWithEnv(env);
  assert.equal(result.args[0], '/scripts/custom.sh');
  assert.equal(result.options.cwd, '/scripts');
  assert.equal(result.options.env, env);
});
