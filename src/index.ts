import {
  detect429,
  getRateLimitedFetch as getCoreFetch,
  type RateLimitedFetchOptions as CoreOptions,
} from 'rate-limited-fetch';
import { detectShopifyThrottle } from './shopify';

export { detectShopifyThrottle, graphqlThrottleWaitMs } from './shopify';
export { detect429, parseRetryAfter } from 'rate-limited-fetch';
export type { DetectThrottle, ThrottleInfo, Throttled } from 'rate-limited-fetch';

export interface RateLimitedFetchOptions extends CoreOptions {
  /** Detect GraphQL `THROTTLED` errors in 200 responses. Default true. Ignored when `detect` is given. */
  detectGraphqlThrottle?: boolean;
}

/**
 * Returns a `fetch` that limits concurrency (`limit`), start rate (`throttle` per second)
 * and, on Shopify rate limiting (HTTP 429 or GraphQL THROTTLED), pauses every request of
 * this instance and retries the throttled one first once the wait is over.
 */
export function getRateLimitedFetch(options: RateLimitedFetchOptions = {}): typeof fetch {
  const { detectGraphqlThrottle = true, detect, ...rest } = options;
  return getCoreFetch({ ...rest, detect: detect ?? (detectGraphqlThrottle ? detectShopifyThrottle : detect429) });
}
