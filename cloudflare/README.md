# PC FASTER Cloudflare Preview API

This directory contains the Worker source mirrored from the Preview API Worker.

## Preview resources
- Worker: `pc-faster-store-preview-api`
- D1: `pc-faster-store-preview-db`
- D1 ID: `9fa5bc67-00d4-4662-8c8f-effe3010cd7d`

## Deploying a new Preview version
1. Install the project's pinned Wrangler version.
2. Keep the preview config in `wrangler.preview.toml`; do not use the production config.
3. Set `BOOTSTRAP_TOKEN` through Wrangler secrets. Never commit it:
   `npx wrangler secret put BOOTSTRAP_TOKEN --config cloudflare/wrangler.preview.toml`
4. Apply migrations against Preview only:
   `npx wrangler d1 migrations apply pc-faster-store-preview-db --remote --config cloudflare/wrangler.preview.toml`
5. Deploy only the Preview Worker:
   `npx wrangler deploy --config cloudflare/wrangler.preview.toml`

## Commerce behavior in this Preview build
- Public catalog queries exclude products marked `is_demo=1`.
- Product creation starts with zero available stock; inventory must be managed before a product is sellable.
- Checkout recalculates product prices and requires an active shipping method from D1.
- The only enabled payment method is manual bank transfer with an image receipt. Online gateway checkout is explicitly disabled until gateway credentials and callbacks are configured.
- Receipt uploads require a signed-in owner of the order, a valid CSRF token, a real JPEG/PNG/WebP signature, and a 512 KiB maximum. Managers with `payments.manage` can review and approve/reject receipts.
- Preview receipts currently use a capped D1 Base64 adapter because R2 is not enabled on this account. This is a Preview-only compromise; move the storage adapter to R2 before production use.

## Bootstrap and accounts
- The initial owner is created through `POST /admin/bootstrap` using the secret header `X-Admin-Bootstrap-Token`.
- The bootstrap token is never exposed by the API or stored in source.
- Once the owner is active, authorized managers can create staff and customer accounts through the admin APIs. Only a Super Admin may assign the `super-admin` role.
- Test accounts are not created with hard-coded credentials in this source.
