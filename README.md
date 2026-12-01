# shopify-fetch-limited

[![npm](https://img.shields.io/npm/v/shopify-fetch-limited)](https://www.npmjs.com/package/shopify-fetch-limited)
[![CI](https://github.com/jef-srl/shopify-fetch-limited/actions/workflows/ci.yml/badge.svg)](https://github.com/jef-srl/shopify-fetch-limited/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/shopify-fetch-limited)](LICENSE)

A tiny rate-limited `fetch` for the Shopify APIs. It has zero dependencies and weighs about 1 KB min+gzip. It runs in Node ≥ 18, in browsers and in browser extensions (MV3 service workers and content scripts).

- **`limit`** caps how many requests run at the same time, like p-limit.
- **`throttle`** caps how many requests start per second, like p-throttle with `interval: 1000`.
- **HTTP 429**: reads `Retry-After` (decimal seconds or an HTTP date), pauses **every** request of the instance, then retries the throttled request first.
- **GraphQL `THROTTLED`**: handles 200 responses with `errors[].extensions.code === "THROTTLED"`. The wait is computed from `extensions.cost` as `(requestedQueryCost − currentlyAvailable) / restoreRate`.

## Install

The package is published on npm as [`shopify-fetch-limited`](https://www.npmjs.com/package/shopify-fetch-limited).

```sh
npm install shopify-fetch-limited
# or
pnpm add shopify-fetch-limited
```

## Usage

```ts
import { getRateLimitedFetch } from 'shopify-fetch-limited';

const shopifyFetch = getRateLimitedFetch({ limit: 4, throttle: 2 });

const res = await shopifyFetch('https://my-shop.myshopify.com/admin/api/2026-10/graphql.json', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
  body: JSON.stringify({ query: '{ shop { name } }' }),
});
```

The returned function is `typeof fetch`, so you can pass it to any client that accepts a custom fetch.

## Options

| Option                  | Default            | Description                                                                                                                        |
| ----------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `limit`                 | unlimited          | Max concurrent requests                                                                                                            |
| `throttle`              | unlimited          | Max requests started per second                                                                                                    |
| `fetch`                 | `globalThis.fetch` | fetch implementation, resolved on every call                                                                                       |
| `maxRetries`            | `5`                | Retries after a throttled response. When they run out, the last throttled response (429 or THROTTLED) is returned without throwing |
| `defaultRetryAfterMs`   | `1000`             | Wait used when the response does not say how long to wait                                                                          |
| `detectGraphqlThrottle` | `true`             | Inspect JSON responses from `/graphql` and `/graphql.json` URLs                                                                    |
| `onThrottle`            | —                  | `({ url, attempt, waitMs, reason }) => void`, called before each retry                                                             |

## How it works

- Each call to `getRateLimitedFetch` creates its own queue. Share one instance per shop or per access token, because Shopify applies its limits per app and shop.
- When a limit is hit, the pause is set before the request releases its slot, so no queued request slips through. In-flight requests can extend the pause but never shorten it.
- The request body is cloned on every attempt, so POST requests are retried correctly.
- An `AbortSignal` that fires while the request is queued removes it from the queue and rejects with `signal.reason`.
- Network errors are passed to the caller and never retried.
- `parseRetryAfter`, `graphqlThrottleWaitMs` and `detectThrottle` are exported as well. Tree shaking drops them if you don't use them.

## Development

Requires Node ≥ 22 and pnpm.

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test:coverage   # 100% coverage enforced
pnpm build && pnpm size && pnpm smoke               # tsdown → dist/, ≤ 1.5 KB gzip, runtime smoke test
```

To release, run `pnpm release` ([release-it](https://github.com/release-it/release-it)). It bumps the version, updates `CHANGELOG.md`, then tags and pushes. The tag triggers the GitHub Actions workflow that publishes to npm with provenance and creates the GitHub release. See [CLAUDE.md](CLAUDE.md#release).

## License

[MIT](LICENSE) © JEF S.r.l.
