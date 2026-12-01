import { describe, expect, it } from 'vitest';
import { detectShopifyThrottle, graphqlThrottleWaitMs } from '../src/shopify';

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

describe('detectShopifyThrottle', () => {
  const gql = new Request('https://shop.myshopify.com/admin/api/2026-10/graphql.json', { method: 'POST' });
  const rest = new Request('https://shop.myshopify.com/admin/api/2026-10/products.json');
  const json = { 'content-type': 'application/json; charset=utf-8' };

  it('detects 429 with or without Retry-After', async () => {
    const withHeader = new Response('', { status: 429, headers: { 'Retry-After': '2.0' } });
    expect(await detectShopifyThrottle(withHeader, rest)).toEqual({ reason: '429', waitMs: 2000 });
    const without = new Response('', { status: 429 });
    expect(await detectShopifyThrottle(without, gql)).toEqual({ reason: '429', waitMs: undefined });
  });

  it('detects GraphQL THROTTLED without consuming the body', async () => {
    const res = new Response(JSON.stringify(throttledBody()), { headers: json });
    expect(await detectShopifyThrottle(res, gql)).toEqual({ reason: 'THROTTLED', waitMs: 1020 });
    expect(res.bodyUsed).toBe(false);
  });

  it('leaves the wait to the default when THROTTLED has no cost info', async () => {
    const body = JSON.stringify({ errors: [{ extensions: { code: 'THROTTLED' } }] });
    expect(await detectShopifyThrottle(new Response(body, { headers: json }), gql)).toEqual({
      reason: 'THROTTLED',
      waitMs: 0,
    });
  });

  it('ignores THROTTLED bodies on non GraphQL urls', async () => {
    const body = JSON.stringify(throttledBody());
    expect(await detectShopifyThrottle(new Response(body, { headers: json }), rest)).toBeUndefined();
  });

  it('ignores GraphQL errors other than 429 and responses without content-type', async () => {
    const body = JSON.stringify(throttledBody());
    const serverError = new Response(body, { status: 500, headers: json });
    expect(await detectShopifyThrottle(serverError, gql)).toBeUndefined();
    const noType = new Response(new Blob([body]));
    expect(noType.headers.get('content-type')).toBeNull();
    expect(await detectShopifyThrottle(noType, gql)).toBeUndefined();
  });

  it('ignores ok and non-JSON responses', async () => {
    const ok = new Response('{"data":{}}', { headers: json });
    expect(await detectShopifyThrottle(ok, gql)).toBeUndefined();
    expect(await ok.json()).toEqual({ data: {} });
    const broken = new Response('not json', { headers: json });
    expect(await detectShopifyThrottle(broken, gql)).toBeUndefined();
  });
});
