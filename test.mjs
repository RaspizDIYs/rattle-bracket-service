import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import readline from 'node:readline';
import { resolve } from 'node:path';
import test from 'node:test';

const binary = resolve(process.env.BRACKET_BIN || './bazel-bin/bracket');
const run = n => JSON.parse(execFileSync(binary, [String(n)], { encoding: 'utf8' }));

test('all supported sizes: seeded teams once, correct byes and complete match tree', () => {
  for (let n = 2; n <= 256; n++) {
    const { teams, slots, rounds } = run(n);
    assert.equal(teams, n);
    assert.equal(slots, 2 ** Math.ceil(Math.log2(n)));
    assert.equal(rounds.length, Math.log2(slots));
    const first = rounds[0].map(m => m.inputs.map(i => i?.seed ?? null));
    assert.deepEqual(first.flat().filter(x => x !== null).sort((a, b) => a - b),
      Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(first.flat().filter(x => x === null).length, slots - n);
    for (const [left, right] of first) {
      assert.notEqual(left, right);
      if (left !== null && right !== null) assert.equal(left + right, slots + 1);
    }
    for (const [r, matches] of rounds.entries()) {
      assert.equal(matches.length, slots / 2 ** (r + 1));
      for (const [i, match] of matches.entries()) {
        assert.equal(match.id, matches.length + i);
        if (r > 0) assert.deepEqual(match.inputs, [
          { winnerOf: rounds[r - 1][2 * i].id },
          { winnerOf: rounds[r - 1][2 * i + 1].id },
        ]);
      }
    }
    assert.equal(rounds.flat().length, slots - 1);
  }
  assert.deepEqual(run(6).rounds[0].map(m => m.inputs), [
    [{ seed: 1 }, null], [{ seed: 4 }, { seed: 5 }],
    [{ seed: 2 }, null], [{ seed: 3 }, { seed: 6 }],
  ]);
  assert.throws(() => execFileSync(binary, ['257'], { stdio: 'pipe' }));
  assert.throws(() => execFileSync(binary, ['6', 'extra'], { stdio: 'pipe' }));
});

test('loopback HTTP: generated graph, validation, method and path', { timeout: 5000 }, async t => {
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', BRACKET_BIN: binary },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const lines = readline.createInterface({ input: child.stdout });
  const [line] = await Promise.race([
    once(lines, 'line'),
    once(child, 'error').then(([error]) => { throw error; }),
    once(child, 'exit').then(([code]) => { throw new Error(`server exited: ${code}`); }),
  ]);
  const base = line.replace(/^Listening on /, '');
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  let response = await fetch(`${base}/v1/brackets?teams=6`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), run(6));
  for (const query of ['teams=0', 'teams=257', 'teams=03', 'teams=6&teams=7']) {
    assert.equal((await fetch(`${base}/v1/brackets?${query}`)).status, 400);
  }
  assert.equal((await fetch(`${base}/v1/brackets?teams=6`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/does-not-exist`)).status, 404);
  assert.deepEqual(await (await fetch(`${base}/healthz`)).json(), { ok: true });
});
