# One-origin Cloudflare Preview

## Current layout

- `pc-faster-storefront-preview` is the public gateway Worker.
- `/api/*` and `/sanctum/*` are forwarded through the Worker service binding `API`.
- `API` points to `pc-faster-store-preview-api`.
- The API Worker binds only to `pc-faster-store-preview-db`.
- All other requests serve the untouched frontend production build from `frontend/dist/index.html`.

## Frontend preservation

The files under `frontend/src/**` match the source snapshot in `main`. Do not modify React pages, components, styles, or visual layout as part of this deployment. The build remains a single-file Vite output and the API base path is same-origin (`/api/v1`).

## Health checks

- `/healthz` checks the API service binding by requesting the public category endpoint.
- `/api/v1/categories` returns the public category tree.
- `/api/v1/products` returns the public product catalogue.
- `/sanctum/csrf-cookie` initializes the CSRF cookie used by the existing frontend client.

## Preview data

`worker/seed/preview-demo-content.sql` is a Preview-only seed. It adds disabled demo reviewer accounts, approved sample reviews, banners and published sample content pages. It must not be applied to `pc-faster-store-db` (production).

## Important release limitations

- The preview storefront gateway currently fetches the CI-built single-file HTML from the public GitHub raw-content endpoint and caches it at Cloudflare edge. This keeps the original frontend code unchanged, but is a deployment bridge, not the final static-assets origin.
- R2 is not enabled in the connected Cloudflare account. Workers Static Assets direct upload can replace the temporary source origin when asset deployment is performed through a local/CI runner or an enabled upload pipeline.
- The storefront bundle continues to use the original local editorial/product data because no React data-layer changes were made. The Worker API is available at the same origin; the visible frontend's original visual implementation remains unchanged.
- Online payment and shipping provider integrations are not configured. Orders remain pending and demo products are blocked from real checkout.
- No production admin account has been created. Bootstrap secrets are configured but must be rotated and used only through a private setup flow.
