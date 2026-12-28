# Testing strategy and verified results

## Automated tests

GitHub Actions workflow: `.github/workflows/ci.yml`.

Each run currently performs:
1. `node --test ../worker/tests/*.test.mjs` — Worker security and product-status regression tests.
2. Live Preview HTTP smoke checks for `/healthz`, categories, product list, storefront settings, Cloudflare Access protection and bootstrap CORS.
3. `npm ci`, Chromium installation, TypeScript typecheck and Vite production build.
4. A local browser test against the newly built `frontend/dist`, with explicit mocked category/product/storefront API responses.
5. Static asset manifest generation and committing the build output.
6. MIME and SPA routing checks and a separate real-browser test against the currently deployed Preview URL.
7. Screenshot and build artifact uploads.

The local build test was added because previously the only full browser test navigated to the fixed, already-deployed Preview URL. That test did not exercise the newly built code. The local browser test checks the actual build output separately; the deployed-Preview test remains useful for integration/asset checks but must not be used as evidence that the branch has been deployed.

## Product publishing regression tests

`worker/tests/product-demo.test.mjs` checks:
- Missing `is_demo` is rejected with HTTP 422 and no write.
- Explicit `is_demo: false` creates a verified product.
- Explicit `is_demo: true` keeps a product in demo state.
- Updating an existing verified product while sending `is_demo: false` preserves its verified status.

`worker/tests/admin-csrf.test.mjs` tests CSRF enforcement for protected admin writes. Both files run through the CI glob.

## Latest completed source validation

Run `52410129925` (GitHub Actions run 237) completed successfully for source commit `8b55558a4ec6ee6f69ddecfad9e540e781490a76`:
- Worker regression tests: passed.
- Preview HTTP smoke tests: passed.
- TypeScript typecheck: passed.
- Vite production build: passed.
- Manifest generation and build-output commit: passed.
- Preview MIME/SPA tests: passed.
- Deployed Preview Chromium test: passed.

This run predates the new local-build browser CI step. Run `52410458980` was queued for commit `4a55b785e2b412343421c3f4558fd3dd25c92b2d` when this report was written; check its final result before using the new local browser test as a verified gate.

## What these tests do not prove

- CI does not deploy a new Worker version or activate new Static Assets.
- The deployed Preview browser test checks the currently active Preview version, not the current source build.
- No authenticated owner login, complete admin CRUD, payment, receipt review or real checkout flow has been accepted end-to-end.
- The user's reported regional timeout has not been reproduced from their browser/network.

## Manual acceptance URLs

- Storefront Preview: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/
- Admin Preview: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin
- Owner setup: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin/setup
- Health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz

A passing local build test, a passing deployed Preview test and an activated Worker deployment are three separate facts. Report them separately.
