# Changelog

## [0.3.0](https://github.com/jef-srl/shopify-fetch-limited/compare/v0.2.0...v0.3.0) (2026-12-02)

### ⚠ BREAKING CHANGES

* getRateLimitedFetch is now makeRateLimitedFetch. An
  invalid limit or throttle now throws a TypeError.

### Features

* rename getRateLimitedFetch to makeRateLimitedFetch ([c490367](https://github.com/jef-srl/shopify-fetch-limited/commit/c490367af17d683832bae1770c04ca1bf241931cf67a2b4ad25825c2e3b154f8))

## [0.2.0](https://github.com/jef-srl/shopify-fetch-limited/compare/v0.1.1...v0.2.0) (2026-12-01)

### ⚠ BREAKING CHANGES

* detectThrottle(res, url, defaultMs, graphql) is replaced by
  detectShopifyThrottle(res, req), which leaves the default wait to
  getRateLimitedFetch. Throttled.reason is a string and ThrottleReason is gone.

### Features

* build on rate-limited-fetch with a pluggable detector ([9a4a746](https://github.com/jef-srl/shopify-fetch-limited/commit/9a4a74692b9a809d3c9bc675f4f418c5d3d7cc051f15a1be6f84b886311c2817))

## [0.1.1](https://github.com/jef-srl/shopify-fetch-limited/compare/v0.1.0...v0.1.1) (2026-12-01)

## 0.1.0 (2026-12-01)

### Features

* add rate-limited fetch for Shopify APIs ([24d2d12](https://github.com/jef-srl/shopify-fetch-limited/commit/24d2d12c8d9e7292383d3d22c768a8c7e5ec23b421e06ec0cdbf839908ff5d15))
