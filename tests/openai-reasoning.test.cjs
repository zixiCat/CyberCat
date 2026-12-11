const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
const OpenAI = require('openai').default;

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { withMinimumReasoning } = require('../apps/service/src/app/services/openai-reasoning.ts');

const fixture = async (t, policies) => {
  const requests = [];
  const provider = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    requests.push(payload);
    const policy = policies[payload.model];
    let error = policy.error;
    if (!error && !policy.supported.includes(payload.reasoning?.effort)) {
      error = policy.supported.includes(undefined)
        ? { code: 'unsupported_parameter', param: 'reasoning', message: "Unsupported parameter: 'reasoning'." }
        : { code: 'unsupported_value', param: 'reasoning.effort', message: "Unsupported value for reasoning.effort."
          + (policy.unlisted ? '' : ` Supported values are: ${policy.supported.map(value => `'${value}'`).join(', ')}.`) };
    }
    response.writeHead(error?.status ?? (error ? 400 : 200), { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(error ? { error: { type: 'invalid_request_error', ...error } } : {
      id: 'resp_fixture', object: 'response', status: 'completed', output: [], reasoning: payload.reasoning,
    }));
  });
  t.after(() => new Promise(resolve => provider.close(resolve)));
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${provider.address().port}/v1`;
  const client = new OpenAI({ apiKey: 'fixture-key', baseURL: baseUrl, maxRetries: 0 });
  return { requests, run: model => withMinimumReasoning({ baseUrl, model }, reasoning => client.responses.create({
    model, reasoning, store: false, input: 'Fixture input',
  })) };
};

test('Responses use none when supported and select the lowest advertised fallback', async t => {
  const f = await fixture(t, {
    'fixture-none': { supported: ['medium', 'none', 'low'] },
    'fixture-minimal': { supported: ['high', 'minimal', 'low'] },
    'fixture-low': { supported: ['high', 'medium', 'low'] },
  });
  for (const effort of ['none', 'minimal', 'low']) {
    const start = f.requests.length;
    await f.run(`fixture-${effort}`);
    assert.deepEqual(f.requests.slice(start).map(request => request.reasoning.effort),
      effort === 'none' ? ['none'] : ['none', effort]);
    await f.run(`fixture-${effort}`);
    assert.equal(f.requests.at(-1).reasoning.effort, effort, 'reuse the accepted level without another rejection');
    assert.equal(f.requests.length - start, effort === 'none' ? 2 : 3);
  }
});

test('providers without an allowed-values list are tried in ascending order with a bounded retry count', async t => {
  const f = await fixture(t, {
    'fixture-unlisted': { supported: ['low'], unlisted: true },
    'fixture-incompatible': { supported: [], unlisted: true },
  });
  await f.run('fixture-unlisted');
  assert.deepEqual(f.requests.map(request => request.reasoning.effort), ['none', 'minimal', 'low']);
  const start = f.requests.length;
  await assert.rejects(f.run('fixture-incompatible'), /does not accept reasoning effort/);
  assert.deepEqual(f.requests.slice(start).map(request => request.reasoning.effort),
    ['none', 'minimal', 'low']);
});

test('models requiring higher effort never receive a medium or high fallback', async t => {
  const f = await fixture(t, { 'fixture-high': { supported: ['medium', 'high', 'xhigh'] } });
  await assert.rejects(f.run('fixture-high'), /does not accept reasoning effort/);
  assert.deepEqual(f.requests.map(request => request.reasoning.effort), ['none']);
});

test('reasoning models cannot silently fall back to an omitted effort and its medium default', async t => {
  const f = await fixture(t, { 'gpt-6.1-terra': { supported: [undefined] } });
  await assert.rejects(f.run('gpt-6.1-terra'), /does not accept reasoning effort/);
  assert.deepEqual(f.requests.map(request => request.reasoning), [{ effort: 'none' }]);
});

test('non-reasoning models omit an unsupported reasoning parameter', async t => {
  const f = await fixture(t, { 'fixture-no-reasoning': { supported: [undefined] } });
  await f.run('fixture-no-reasoning');
  assert.deepEqual(f.requests.map(request => request.reasoning), [{ effort: 'none' }, undefined]);
  await f.run('fixture-no-reasoning');
  assert.equal(f.requests.length, 3);
  assert.equal(Object.hasOwn(f.requests.at(-1), 'reasoning'), false);
});

test('authentication and unrelated validation errors are never retried as effort incompatibility', async t => {
  const f = await fixture(t, {
    'fixture-auth': { error: { status: 401, param: 'reasoning.effort', message: 'Unsupported reasoning access.' } },
    'fixture-input': { error: { param: 'input', message: 'Unsupported input for this reasoning model.' } },
  });
  for (const model of ['fixture-auth', 'fixture-input']) {
    const start = f.requests.length;
    await assert.rejects(f.run(model));
    assert.equal(f.requests.length - start, 1);
  }
});
