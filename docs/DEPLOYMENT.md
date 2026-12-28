# Cloudflare deployment

## Resources
| Environment | Worker | Database |
|---|---|---|
| Production API | `pc-faster-store-api` | `pc-faster-store-db` |
| Preview API | `pc-faster-store-preview-api` | `pc-faster-store-preview-db` |
| Preview frontend | `pc-faster-storefront-preview` | None |

Both databases are EU jurisdiction. The API Workers are bound only to their corresponding D1 database. The storefront Worker has no D1/R2/KV/Queue binding and fetches the single-file build from the public Cloudflare-edition GitHub branch.

## URLs
- Preview storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Preview API: https://pc-faster-store-preview-api.mmqb2002-04f.workers.dev
- Production API: https://pc-faster-store-api.mmqb2002-04f.workers.dev

## Build pipeline
GitHub Actions runs `npm ci`, `npm run typecheck` and `npm run build` in `frontend/`. Preview environment variables target the Preview API. The workflow commits the single-file `frontend/dist/index.html` to the development branch and stores a short-lived artifact.

Latest verified checks:
- Frontend CI: run `52252645684` — success.
- Worker source assembly: run `52252645870` — success.

## Current limitations
- Cloudflare Pages project creation was rejected by the account's Pages Git integration. The current storefront Preview Worker is a temporary raw-GitHub HTML proxy, not the final static-assets deployment.
- R2 bucket listing/creation is blocked because R2 is not enabled on the account. No paid plan or subscription was enabled.
- No custom domain is connected.
- No Production catalogue/customer/order data is seeded.
- The API has no payment-gateway secret or shipping-rate configuration.
- No Super Administrator has been bootstrapped.

## Production release sequence
1. Enable R2 and create distinct Preview/Production buckets.
2. Complete Pages Git integration or migrate the storefront to Workers Static Assets.
3. Configure and verify the one-time Super Admin bootstrap.
4. Add verified categories, products, prices, variants, stock and licensed media.
5. Configure shipping and payment provider secrets only in Worker secret settings.
6. Run browser-based visual regression, checkout security tests and role-permission tests.
7. Deploy the validated migration and application release to Production.
