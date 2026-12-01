import { describe, expect, it } from 'vitest';
import { detectThrottle, graphqlThrottleWaitMs, parseRetryAfter } from '../src/shopify';

const throttledBody = (requested = 101, available = 50, restoreRate = 50) => ({
  errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
  extensions: {
    cost: {
      requestedQueryCost: requested,
      actualQueryCost: null,
      throttleStatus: { maximumAvailable: 1000, currentlyAvailable: available, restoreRate },
    },
  },
});

describe('parseRetryAfter', () => {
  it('parses integer and decimal seconds', () => {
    expect(parseRetryAfter('2')).toBe(2000);
    expect(parseRetryAfter('2.0')).toBe(2000);
    expect(parseRetryAfter('0.25')).toBe(250);
  });

  it('parses an HTTP date relative to now', () => {
    const now = Date.parse('Tue, 01 Dec 2026 10:00:00 GMT');
    expect(parseRetryAfter('Tue, 01 Dec 2026 10:00:03 GMT', now)).toBe(3000);
    expect(parseRetryAfter('Tue, 01 Dec 2026 09:00:00 GMT', now)).toBe(0);
  });

  it('returns undefined for missing or invalid values', () => {
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('')).toBeUndefined();
    expect(parseRetryAfter('  ')).toBeUndefined();
    expect(parseRetryAfter('-1')).toBeUndefined();
    expect(parseRetryAfter('soon')).toBeUndefined();
  });
});

describe('graphqlThrottleWaitMs', () => {
  it('computes the time to restore the missing points', () => {
    expect(graphqlThrottleWaitMs(throttledBody(101, 50, 50))).toBe(1020);
    expect(graphqlThrottleWaitMs(throttledBody(1000, 0, 100))).toBe(10000);
  });

  it('returns 0 when throttled but the wait cannot be computed', () => {
    expect(graphqlThrottleWaitMs({ errors: [{ extensions: { code: 'THROTTLED' } }] })).toBe(0);
    expect(graphqlThrottleWaitMs(throttledBody(10, 50, 50))).toBe(0);
  });

  it('returns undefined when not throttled', () => {
    expect(graphqlThrottleWaitMs({ data: {} })).toBeUndefined();
    expect(graphqlThrottleWaitMs({ errors: [{ message: 'boom' }] })).toBeUndefined();
    expect(graphqlThrottleWaitMs(null)).toBeUndefined();
    expect(graphqlThrottleWaitMs('x')).toBeUndefined();
  });
});

describe('detectThrottle', () => {
  const gql = 'https://shop.myshopify.com/admin/api/2026-10/graphql.json';
  const json = { 'content-type': 'application/json; charset=utf-8' };

  it('detects 429 with Retry-After or default', async () => {
    const withHeader = new Response('', { status: 429, headers: { 'Retry-After': '2.0' } });
    expect(await detectThrottle(withHeader, gql, 1000)).toEqual({ reason: '429', waitMs: 2000 });
    const without = new Response('', { status: 429 });
    expect(await detectThrottle(without, gql, 1000)).toEqual({ reason: '429', waitMs: 1000 });
  });

  it('detects GraphQL THROTTLED without consuming the body', async () => {
    const res = new Response(JSON.stringify(throttledBody()), { headers: json });
    expect(await detectThrottle(res, gql, 1000)).toEqual({ reason: 'THROTTLED', waitMs: 1020 });
    expect(res.bodyUsed).toBe(false);
  });

  it('falls back to the default wait when THROTTLED has no cost info', async () => {
    const body = JSON.stringify({ errors: [{ extensions: { code: 'THROTTLED' } }] });
    const res = new Response(body, { headers: json });
    expect(await detectThrottle(res, gql, 750)).toEqual({ reason: 'THROTTLED', waitMs: 750 });
  });

  it('ignores THROTTLED bodies on non GraphQL urls or when disabled', async () => {
    const body = JSON.stringify(throttledBody());
    const rest = 'https://shop.myshopify.com/admin/api/2026-10/products.json';
    expect(await detectThrottle(new Response(body, { headers: json }), rest, 1000)).toBeUndefined();
    expect(
      await detectThrottle(new Response(body, { headers: json }), gql, 1000, false),
    ).toBeUndefined();
  });

  it('ignores GraphQL errors other than 429 and responses without content-type', async () => {
    const body = JSON.stringify(throttledBody());
    const serverError = new Response(body, { status: 500, headers: json });
    expect(await detectThrottle(serverError, gql, 1000)).toBeUndefined();
    const noType = new Response(new Blob([body]));
    expect(noType.headers.get('content-type')).toBeNull();
    expect(await detectThrottle(noType, gql, 1000)).toBeUndefined();
  });

  it('ignores ok and non-JSON responses', async () => {
    const ok = new Response('{"data":{}}', { headers: json });
    expect(await detectThrottle(ok, gql, 1000)).toBeUndefined();
    expect(await ok.json()).toEqual({ data: {} });
    const broken = new Response('not json', { headers: json });
    expect(await detectThrottle(broken, gql, 1000)).toBeUndefined();
  });
});
