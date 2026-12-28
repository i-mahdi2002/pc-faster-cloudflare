# PC FASTER Cloudflare security model

## Sessions and passwords

- Administrator and customer sessions use separate HttpOnly cookies.
- Session tokens are random; only a hash is stored in D1.
- Passwords are stored as PBKDF2-HMAC-SHA256 hashes with random salts; plaintext passwords must never be stored or committed.
- Login failures are rate-limited.
- Password changes validate the current password and revoke other active sessions.

## CSRF and CORS

- State-changing browser requests require the XSRF cookie and matching `X-XSRF-TOKEN` header.
- CORS allows only configured Preview/Production origins and approved local development origins.
- Credentials are only accepted for allowed origins.
- `/sanctum/csrf-cookie` is a compatibility endpoint for the old frontend client; the deployed auth/session implementation is a Cloudflare Worker, not Laravel/Sanctum.

## Authorization and data safety

- Every administrative route checks the current session and required permission in the Worker.
- Hiding a menu item is not an authorization boundary.
- Product writes require an explicit `is_demo` boolean.
- Public catalog and checkout both reject demo products.
- Checkout recalculates prices, coupons, shipping and available inventory server-side.
- Receipt approval and payment success are privileged actions and must be audited.
- SQL uses prepared parameters; errors exposed to users must not include stack traces, SQL or secrets.

## First Owner bootstrap

- The setup UI and bootstrap API are protected by Cloudflare Access.
- The API verifies the signed Access JWT against trusted signing keys, issuer, app audience, validity and exact Owner identity.
- First-owner creation is atomic and single-use; once created, bootstrap is locked.
- Do not use manual bootstrap tokens, hard-coded passwords or chat-provided credentials.
- No password, Access assertion, session token, API key or Worker secret belongs in Git or public documentation.

## Environment boundary

- Preview and Production Workers, D1 databases, service bindings and secrets are separate.
- Never point Preview at Production D1.
- Keep secrets out of `VITE_*` environment variables because Vite exposes them to the browser bundle.
- Production changes require a separate explicit request and acceptance gate.
