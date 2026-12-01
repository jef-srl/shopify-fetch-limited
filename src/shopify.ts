import { detect429, type Throttled } from 'rate-limited-fetch';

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
  const wait = ((cost?.requestedQueryCost ?? NaN) - (status?.currentlyAvailable ?? NaN)) / (status?.restoreRate ?? NaN);
  return wait > 0 && isFinite(wait) ? Math.ceil(wait * 1000) : 0;
}

/**
 * Detector for the Shopify APIs: HTTP 429 with `Retry-After`, or a JSON 200 from a `/graphql`
 * or `/graphql.json` URL with a `THROTTLED` error. Never consumes `res`.
 */
export async function detectShopifyThrottle(res: Response, req: Request): Promise<Throttled | undefined> {
  const throttled = detect429(res);
  if (throttled) return throttled;
  if (
    res.ok &&
    /\/graphql(\.json)?$/.test(new URL(req.url).pathname) &&
    /json/.test(res.headers.get('content-type') || '')
  ) {
    try {
      const waitMs = graphqlThrottleWaitMs(await res.clone().json());
      if (waitMs !== undefined) return { reason: 'THROTTLED', waitMs };
    } catch {
      // not JSON after all: not throttled
    }
  }
  return undefined;
}
