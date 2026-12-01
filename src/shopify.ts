import type { Throttled } from './types';

/** Parses a `Retry-After` header (seconds, possibly decimal, or HTTP date) into ms. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value || !value.trim()) return undefined;
  const seconds = Number(value);
  if (!isNaN(seconds)) return seconds >= 0 ? Math.ceil(seconds * 1000) : undefined;
  const date = Date.parse(value);
  return isNaN(date) ? undefined : Math.max(0, date - now);
}

interface GraphqlBody {
  errors?: { extensions?: { code?: string } }[];
  extensions?: {
    cost?: {
      requestedQueryCost?: number;
      throttleStatus?: { currentlyAvailable?: number; restoreRate?: number };
    };
  };
}

/**
 * Returns `undefined` when the GraphQL body is not throttled, otherwise the ms needed
 * to restore enough points for the query (0 when it cannot be computed).
 */
export function graphqlThrottleWaitMs(body: unknown): number | undefined {
  const b = body as GraphqlBody | null;
  if (!Array.isArray(b?.errors) || !b.errors.some((e) => e?.extensions?.code === 'THROTTLED')) {
    return undefined;
  }
  const cost = b.extensions?.cost;
  const status = cost?.throttleStatus;
  const wait =
    ((cost?.requestedQueryCost ?? NaN) - (status?.currentlyAvailable ?? NaN)) /
    (status?.restoreRate ?? NaN);
  return wait > 0 && isFinite(wait) ? Math.ceil(wait * 1000) : 0;
}

/** Tells whether a Shopify response was rate limited and how long to wait. Never consumes `res`. */
export async function detectThrottle(
  res: Response,
  url: string,
  defaultMs: number,
  graphql = true,
): Promise<Throttled | undefined> {
  if (res.status === 429) {
    return { reason: '429', waitMs: parseRetryAfter(res.headers.get('retry-after')) || defaultMs };
  }
  if (
    graphql &&
    res.ok &&
    /\/graphql(\.json)?$/.test(new URL(url).pathname) &&
    /json/.test(res.headers.get('content-type') || '')
  ) {
    try {
      const wait = graphqlThrottleWaitMs(await res.clone().json());
      if (wait !== undefined) return { reason: 'THROTTLED', waitMs: wait || defaultMs };
    } catch {
      // not JSON after all: not throttled
    }
  }
  return undefined;
}
