import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeRateLimitedFetch } from '../src/index';

// Queueing, pausing, retries and aborts are tested in rate-limited-fetch: these tests cover
// the Shopify preset wired into it.
const REST = 'https://shop.myshopify.com/admin/api/2026-10/products.json';
const GQL = 'https://shop.myshopify.com/admin/api/2026-10/graphql.json';
const JSON_HEADERS = { 'content-type': 'application/json' };

const tooMany = (retryAfter = '2.0') =>
  new Response('{"errors":"Exceeded 2 calls per second for api client."}', {
    status: 429,
    headers: { 'Retry-After': retryAfter },
  });

const throttled = (cost = true) =>
  new Response(
    JSON.stringify({
      errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
      extensions: cost
        ? {
            cost: {
              requestedQueryCost: 150,
              actualQueryCost: null,
              throttleStatus: { maximumAvailable: 2000, currentlyAvailable: 50, restoreRate: 100 },
            },
          }
        : {},
    }),
    { headers: JSON_HEADERS }
  );

const ok = (body = '{"ok":true}') => new Response(body, { headers: JSON_HEADERS });

/** Mock fetch that answers from a list of responses and records start times and bodies. */
function mockFetch(responses: (() => Response)[]) {
  const t0 = Date.now();
  const calls: { at: number; url: string; body: string }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const req = input as Request;
    calls.push({ at: Date.now() - t0, url: req.url, body: await req.text() });
    const next = responses.shift();
    return next ? next() : ok();
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const gqlInit = { method: 'POST', body: '{"query":"{ shop { name } }"}' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('makeRateLimitedFetch (Shopify)', () => {
  it('waits Retry-After on 429 and retries', async () => {
    const m = mockFetch([() => tooMany('2.0')]);
    const onThrottle = vi.fn();
    const f = makeRateLimitedFetch({ fetch: m.fn, onThrottle });
    const p = f(REST);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await p).status).toBe(200);
    expect(m.calls.map((c) => c.at)).toEqual([0, 2000]);
    expect(onThrottle).toHaveBeenCalledWith({ url: REST, attempt: 1, reason: '429', waitMs: 2000 });
  });

  it('retries GraphQL THROTTLED responses after the restore time, with the same body', async () => {
    const m = mockFetch([throttled]);
    const onThrottle = vi.fn();
    const f = makeRateLimitedFetch({ fetch: m.fn, limit: 1, onThrottle });
    const p = f(GQL, gqlInit);
    await vi.advanceTimersByTimeAsync(1000);
    const res = await p;
    expect(await res.json()).toEqual({ ok: true });
    expect(m.calls.map((c) => [c.at, c.body])).toEqual([
      [0, gqlInit.body],
      [1000, gqlInit.body],
    ]);
    expect(onThrottle).toHaveBeenCalledWith({ url: GQL, attempt: 1, reason: 'THROTTLED', waitMs: 1000 });
  });

  it('uses defaultRetryAfterMs when THROTTLED has no cost info', async () => {
    const m = mockFetch([() => throttled(false)]);
    const f = makeRateLimitedFetch({ fetch: m.fn, defaultRetryAfterMs: 300 });
    const p = f(GQL, gqlInit);
    await vi.advanceTimersByTimeAsync(300);
    await p;
    expect(m.calls.map((c) => c.at)).toEqual([0, 300]);
  });

  it('only handles 429 when detectGraphqlThrottle is false', async () => {
    const m = mockFetch([throttled, () => tooMany('1')]);
    const f = makeRateLimitedFetch({ fetch: m.fn, detectGraphqlThrottle: false });
    expect((await f(GQL, gqlInit)).status).toBe(200);
    expect(m.calls).toHaveLength(1);
    const p = f(REST);
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(m.calls).toHaveLength(3);
  });

  it('uses a custom detector instead of the Shopify one', async () => {
    const m = mockFetch([throttled]);
    const detect = vi.fn(() => undefined);
    const f = makeRateLimitedFetch({ fetch: m.fn, detect });
    await f(GQL, gqlInit);
    expect(detect).toHaveBeenCalledTimes(1);
    expect(m.calls).toHaveLength(1);
  });

  it('uses globalThis.fetch at call time when no fetch is given', async () => {
    const m = mockFetch([]);
    vi.stubGlobal('fetch', m.fn);
    try {
      expect((await makeRateLimitedFetch()(REST)).status).toBe(200);
      expect(m.calls).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
