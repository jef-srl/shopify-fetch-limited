export type ThrottleReason = '429' | 'THROTTLED';

export interface Throttled {
  /** How long every request of this fetch instance is held back, in ms. */
  waitMs: number;
  reason: ThrottleReason;
}

export interface ThrottleInfo extends Throttled {
  url: string;
  /** 1 for the first retry, 2 for the second, ... */
  attempt: number;
}

export interface RateLimitedFetchOptions {
  /** Max concurrent requests (like p-limit). Unlimited when omitted. */
  limit?: number;
  /** Max requests started per second (like p-throttle with interval 1000). Unlimited when omitted. */
  throttle?: number;
  /** fetch implementation to wrap. Defaults to `globalThis.fetch`, resolved at call time. */
  fetch?: typeof fetch;
  /** Retries after a throttled response before giving up and returning it. Default 5. */
  maxRetries?: number;
  /** Wait used when the response does not say how long to wait. Default 1000 ms. */
  defaultRetryAfterMs?: number;
  /** Detect GraphQL `THROTTLED` errors in 200 responses. Default true. */
  detectGraphqlThrottle?: boolean;
  /** Called before each retry. */
  onThrottle?: (info: ThrottleInfo) => void;
}
