// gateway/agent-mode.test.mjs — offline tests for the native tool-use path (run-agent).
// The live end-to-end loop (real claude + beans MCP + internal endpoint) is proven separately; these
// pin the orchestration deterministically with an injected agentFn: bearer gate, a usage-limit
// turn becoming an error, and the {ok,text} envelope.
//
// Run: node gateway/agent-mode.test.mjs   (node:test; exits non-zero on any failure)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGateway, resolveAgent } from './gateway.mjs';

const SECRET = 'agent-secret';
const LIMIT = 'Claude AI usage limit reached|1799999999';

async function listen(server) {
  await new Promise((r) => server.listen(0, r));
  return `http://127.0.0.1:${server.address().port}`;
}

test('resolveAgent rejects when the CLI answers with a usage-limit notice', async () => {
  await assert.rejects(resolveAgent('x', { agentFn: async () => LIMIT }), /usage limit/);
});

test('POST /run-agent returns {ok,text} with the agent path', async () => {
  const server = createGateway({
    secret: SECRET,
    spawnChild: () => null, // no warm pool needed for the agent path
    agentFn: async () => 'Te quedan 48 unidades.',
  });
  const base = await listen(server);
  const r = await fetch(base + '/run-agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET },
    body: JSON.stringify({ system: 'sos el asistente', prompt: 'cuanto stock' }),
  });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.ok, true);
  assert.equal(j.path, 'agent');
  assert.match(j.text, /48/);
  server.close();
});

test('POST /run-agent without bearer is 401 with the named envelope', async () => {
  const server = createGateway({ secret: SECRET, spawnChild: () => null, agentFn: async () => 'x' });
  const base = await listen(server);
  const r = await fetch(base + '/run-agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: 'hola' }),
  });
  const j = await r.json();
  assert.equal(r.status, 401);
  assert.equal(j.ok, false);
  assert.equal(j.error.code, 'unauthorized');
  server.close();
});

test('POST /run-agent with an empty prompt is 400', async () => {
  const server = createGateway({ secret: SECRET, spawnChild: () => null, agentFn: async () => 'x' });
  const base = await listen(server);
  const r = await fetch(base + '/run-agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET },
    body: JSON.stringify({ prompt: '   ' }),
  });
  const j = await r.json();
  assert.equal(r.status, 400);
  assert.equal(j.error.code, 'empty-prompt');
  server.close();
});
