# Testing strategy and observed results

## Automated CI

The Cloudflare Preview branch is checked by GitHub Actions. The latest full frontend/Worker regression run before the Gateway pin update was run `52305731611` on commit `a7d63845d49010846070d884918a6b14879a93a6`:

- Locked dependency installation: passed.
- Worker admin CSRF regression tests: **11 passed, 0 failed**.
- TypeScript check (`npm run typecheck`): passed with no diagnostics.
- Vite production build: passed.
- Preview `frontend/dist` output: committed successfully as `46f48d8c6795719ffc0c427a4fa27a49a455e766`.

The previously recorded four TypeScript diagnostics were resolved without changing the visual design:
- Admin product status select now uses the existing `ProductRecord["status"]` union.
- An unused promo variable was removed.
- The mobile product filter control now opens a real filter drawer rather than only changing unused state.
- The browser toast timer ref uses the browser's numeric timer handle type.

## Worker admin regression tests

Tests live at `worker/tests/admin-csrf.test.mjs` and use Node's built-in test runner. The cases verify that the Worker rejects these write operations with HTTP 419 when the authenticated session has no CSRF cookie/header pair, and performs no D1 writes:

- Product create, update and archive.
- Category create, update and delete.
- Personal preference update.
- Brand deletion.
- Coupon deactivation.
- Banner deactivation and content-page archival.

The initial seven cases failed before the first Worker fix because the writes were accepted. Four additional deletion/deactivation cases then exposed missing guards in brand, coupon, banner and content routes. After adding those guards, all eleven tests pass. CSRF is checked after authentication/permission checks and before any data mutation.

## Cloudflare Preview deployment

Verified from Cloudflare resource APIs on 2026-12-28:

- `pc-faster-store-preview-api` content was updated successfully at 2026-12-28T13:34:04Z; its existing `DB` D1 binding and `BOOTSTRAP_TOKEN` secret metadata were not replaced.
- `pc-faster-storefront-preview` content was updated successfully; its existing `API` service binding was retained.
- Gateway `FRONTEND_BUILD` is pinned to the generated Build commit `46f48d8c6795719ffc0c427a4fa27a49a455e766`.
- Preview storefront remains `https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev`.
- The admin route is `/admin`.

## Not yet independently verified

This execution environment could not open the public `workers.dev` hosts for a direct HTTP/browser test. Therefore these items are not marked passed:

- External live request to `/healthz` and the public API through the gateway.
- Visual browser acceptance of the full admin app on desktop/mobile.
- Authenticated admin sign-in and CRUD from a real browser. The Preview environment has no Super Administrator account provisioned yet; this must be created through the protected one-time bootstrap before login can be accepted end to end.
- Customer checkout, payment and shipping end-to-end flows.

Browser Rendering was unavailable during this execution, so it was not used as a substitute for live browser acceptance. The static HTML storefront remains a no-JavaScript fallback; full admin and storefront interactions still require JavaScript in a normal browser tab.

## Manual acceptance URLs

- Preview storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Admin panel: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin
- Preview health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Preview categories: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Preview products: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products

A JSON response from `/healthz` with `storefront: "ok"` and `api: "ok"` confirms the gateway-to-API path. For manual acceptance, open the Preview admin URL in a normal browser tab (not a restricted preview iframe), sign in with the provisioned Super Administrator, and test products, categories, preferences, mobile filter behavior and responsive layout.
