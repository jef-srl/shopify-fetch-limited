import { createScheduler } from './scheduler';
import { detectThrottle } from './shopify';
import type { RateLimitedFetchOptions, Throttled } from './types';

export { parseRetryAfter, graphqlThrottleWaitMs, detectThrottle } from './shopify';
export type { RateLimitedFetchOptions, ThrottleInfo, ThrottleReason, Throttled } from './types';

/**
 * Returns a `fetch` that limits concurrency (`limit`), start rate (`throttle` per second)
 * and, on Shopify rate limiting (HTTP 429 or GraphQL THROTTLED), pauses every request of
 * this instance and retries the throttled one first once the wait is over.
 */
export function getRateLimitedFetch(options: RateLimitedFetchOptions = {}): typeof fetch {
  const {
    limit,
    throttle,
    fetch: customFetch,
    maxRetries = 5,
    defaultRetryAfterMs = 1000,
    detectGraphqlThrottle = true,
    onThrottle,
  } = options;
  const scheduler = createScheduler(limit, throttle);

  // Never call fetch as a method of another object: "Illegal invocation" in browsers/extensions.
  const send = (req: Request): Promise<Response> =>
    customFetch ? customFetch(req) : globalThis.fetch(req);

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    for (let attempt = 0; ; attempt++) {
      const [res, throttled] = await scheduler.schedule(
        async (): Promise<[Response, Throttled | undefined]> => {
          const res = await send(request.clone());
          const throttled = await detectThrottle(
            res,
            request.url,
            defaultRetryAfterMs,
            detectGraphqlThrottle,
          );
          // Pause before releasing the slot, so no queued request slips through.
          if (throttled) scheduler.pause(throttled.waitMs);
          return [res, throttled];
        },
        request.signal,
        attempt > 0,
      );
      if (!throttled || attempt >= maxRetries) return res;
      onThrottle?.({ url: request.url, attempt: attempt + 1, ...throttled });
      res.body?.cancel().catch(() => {});
    }
  };
}
