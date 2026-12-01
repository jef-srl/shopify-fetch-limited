# CLAUDE.md

`shopify-fetch-limited` is a TypeScript library published on npm (MIT). It exposes `getRateLimitedFetch(options?)`, which returns a `typeof fetch` that limits concurrency (`limit`) and starts per second (`throttle`). On Shopify rate limits (HTTP 429 with `Retry-After`, or GraphQL 200 with `THROTTLED`) it pauses every request of that instance and retries.

## Commands

Requires Node ≥ 22 for the dev tooling and pnpm (version pinned in `packageManager`).

| Command | What it does |
| --- | --- |
| `pnpm lint` | ESLint on `src` and `test` only |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` / `pnpm test:coverage` | vitest, projects `node` and `browser` (happy-dom). Coverage threshold is 100% |
| `pnpm build` | tsdown → `dist/index.{js,cjs,d.ts,d.cts}` |
| `pnpm size` | fails if `dist/index.js` exceeds 1536 B min+gzip |
| `pnpm smoke` | dependency-free runtime test of `dist` (ESM + CJS) against a local HTTP server |

Run `lint`, `typecheck`, `test:coverage`, `build`, `size` and `smoke` before proposing a commit or a PR.

## Layout

- `src/index.ts`: `getRateLimitedFetch`. Builds a `Request` once and sends `request.clone()` on each attempt. Detects throttling inside the scheduled job, so the pause is set before the slot is released. Retries go to the head of the queue.
- `src/scheduler.ts`: closure-based queue that tracks active requests, a 1 s sliding window of start timestamps, the global `pausedUntil`, a single `setTimeout` and AbortSignal removal.
- `src/shopify.ts`: pure helpers `parseRetryAfter`, `graphqlThrottleWaitMs` and `detectThrottle`. `detectThrottle` never consumes the response body; it reads `res.clone()`.
- `src/types.ts`: public types.
- `test/`: one file per module. `fetch.test.ts` also runs under happy-dom. Use fake timers and inject a mock `fetch`.
- `scripts/check-size.mjs`, `scripts/smoke.mjs`: plain Node scripts, outside lint and typecheck. They must keep running on Node 18.

## Constraints

- **Zero runtime dependencies.**
- **Size budget: 1.5 KB min+gzip.** Check `pnpm size` after any change to `src`. Prefer closures and plain arrays over classes.
- **Runs everywhere, extensions included.** Use only `fetch`, `Request`, `Response`, `Headers`, `setTimeout` and `AbortSignal`. No `window`, `process` or Node APIs in `src`, and no `eval` or `new Function` (blocked by the extension CSP). Never call fetch as a method of another object: use `globalThis.fetch(req)` or a free function, otherwise browsers throw "Illegal invocation".
- **Published runtime support is Node ≥ 18.** CI checks it with `scripts/smoke.mjs` on Node 18 and 20, because vitest, tsdown and release-it need Node ≥ 22.
- **100% coverage** of `src` is enforced. Remove unreachable branches instead of excluding them.
- **TypeScript is pinned to `~6.0`** because typescript-eslint 8 does not support TS 7 yet (peer `<6.1`). Upgrade both together.
- **ESLint** uses the flat config with `defineConfig` from `eslint/config` and includes `src` and `test` explicitly (`files` plus `eslint src test`). Don't add ignore lists.
- **Public API changes** (options, exports, behaviour) must update `README.md`.

## Git conventions

- Commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:`…). release-it computes the version bump and `CHANGELOG.md` from them.
- Make a single commit with all changes. Do not add attribution lines (no `Co-Authored-By`, no "Generated with").
- Never commit tokens or secrets.

## Release

Releases come from the **Release** workflow (`.github/workflows/release.yml`), started manually on `main`:

1. GitHub → Actions → Release → Run workflow. Pick `increment` (`auto` derives it from the commits) and optionally `dry-run`.
2. release-it (`.release-it.json`) runs `lint`, `typecheck` and `test:coverage`. It bumps the version, then runs `build`, `size` and `smoke`. It updates `CHANGELOG.md`, commits `chore(release): vX.Y.Z`, tags `vX.Y.Z`, pushes, creates the GitHub release and publishes to npm with provenance.

npm authentication:

- **Preferred: trusted publishing (OIDC).** On npmjs.com → package → Settings → Trusted publishing, add GitHub Actions with repo `jef-srl/shopify-fetch-limited` and workflow `release.yml`. No secret is needed.
- **First publish, or before OIDC is set up:** add a granular npm token with publish rights as the `NPM_TOKEN` repository secret. Remove it once trusted publishing works.
- If `main` is protected, allow `github-actions[bot]` to push the release commit and tag.

Locally, `pnpm release --dry-run` shows what would happen without changing anything.
