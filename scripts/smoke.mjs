// Runtime smoke test of the built package with its only dependency (rate-limited-fetch): runs on
// every supported Node version (>= 18), including those the dev tooling no longer supports.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const esm = await import('../dist/index.js');
const cjs = createRequire(import.meta.url)('../dist/index.cjs');

for (const [format, { makeRateLimitedFetch }] of [
  ['esm', esm],
  ['cjs', cjs],
]) {
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    if (calls === 1) {
      res.writeHead(429, { 'Retry-After': '0.2' }).end();
    } else if (calls === 2) {
      // GraphQL THROTTLED: (60 - 50) / 100 points per second = 100 ms
      const cost = { requestedQueryCost: 60, throttleStatus: { currentlyAvailable: 50, restoreRate: 100 } };
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ errors: [{ extensions: { code: 'THROTTLED' } }], extensions: { cost } }));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const throttled = [];
    const f = makeRateLimitedFetch({ limit: 2, throttle: 5, onThrottle: (i) => throttled.push(i) });
    const started = Date.now();
    const res = await f(`http://127.0.0.1:${port}/admin/api/2026-10/graphql.json`, { method: 'POST', body: '{}' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(calls, 3);
    assert.deepEqual(
      throttled.map((i) => [i.reason, i.waitMs]),
      [
        ['429', 200],
        ['THROTTLED', 100],
      ]
    );
    assert.ok(Date.now() - started >= 290, 'waited for Retry-After and the GraphQL restore time');
    console.log(`smoke ${format}: ok (node ${process.version})`);
  } finally {
    server.close();
  }
}
