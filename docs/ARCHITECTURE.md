# PC FASTER Cloudflare Architecture

## Independent resources

- `frontend/`: Original React 19 + TypeScript + Vite + Tailwind storefront source; UI source is preserved.
- `worker/src/index.js`: D1-backed store API Worker.
- `worker/src/storefront.js`: one-origin storefront/API gateway source.
- `pc-faster-store-db`: Production D1.
- `pc-faster-store-preview-db`: Preview D1.
- `pc-faster-store-api`: Production API Worker.
- `pc-faster-store-preview-api`: Preview API Worker.
- `pc-faster-storefront`: Production gateway Worker.
- `pc-faster-storefront-preview`: Preview gateway Worker.

No Worker, D1 database, storage namespace, binding or secret is shared with PC Faster AI Agent.

## Request flow

### Preview
Browser → `pc-faster-storefront-preview`
- `/api/*` and `/sanctum/*` → Service Binding `API` → `pc-faster-store-preview-api` → `pc-faster-store-preview-db`.
- Other GET/HEAD requests → single-file frontend build from the Cloudflare-edition GitHub branch, cached at Cloudflare edge.
- `/healthz` makes an internal Service Binding request to `/api/v1/categories` and returns the API HTTP status.

### Production
The same route structure is used by `pc-faster-storefront`, bound to `pc-faster-store-api` and `pc-faster-store-db`.

## Frontend/data boundary

The original `frontend/src/**` tree is unchanged. The Vite build sets its API base to same-origin `/api/v1`; the Worker gateway makes API and CSRF paths available on the same host. The original UI data provider still supplies its local catalogue/editorial data. D1 hydration was not injected because that would alter the frontend source/data layer and the user's preservation constraint.

## Security boundaries

- Admin and customer routes are authorized in the API Worker, not by hiding UI controls.
- Passwords are verified against PBKDF2 hashes; plaintext passwords are not stored.
- CSRF token and session cookies protect state-changing requests.
- Production and Preview API Workers bind only to their respective D1 databases.
- Demo products are flagged and blocked from checkout.
- Payment is not considered successful without a verified payment provider callback.

## Current hosting trade-off

The storefront gateway currently fetches the CI-built single-file HTML from the public GitHub raw-content endpoint and caches it at Cloudflare edge. This keeps the original frontend code untouched and provides one Worker URL, but it is a temporary source origin. Move to native Workers Static Assets when a reliable upload pipeline is available. R2 is currently disabled on the account; no paid subscription was enabled.
