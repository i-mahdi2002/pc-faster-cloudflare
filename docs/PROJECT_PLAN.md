# PC FASTER Cloudflare — implementation and audit plan

## Non-negotiable constraints
1. The original `i-mahdi2002/pc-faster` repository is the visual/interaction reference.
2. Preserve the existing PC FASTER design; prioritize data correctness, backend, security and performance.
3. Preview and Production Workers/D1 remain isolated.
4. Never publish demo or unverified commercial data.
5. A passing build is not a deployment; verify active Cloudflare Worker versions.

## Current stage status

| Stage | Work | Status |
|---|---|---|
| 1 | Original source/snapshot comparison | Initial import confirmed; visual pages mostly retained; integration files intentionally changed |
| 2 | Migration contract and API mapping audit | In progress; root causes recorded in `docs/MIGRATION_AUDIT.md` |
| 3 | D1 schema and Preview data audit | Schema deployed; data readiness incomplete |
| 4 | Worker security and API regression coverage | Implemented; Worker tests passing |
| 5 | Public storefront hydration | Categories/products/settings/pages/banners are API-backed; price, specs, stock and pagination corrections committed |
| 6 | Customer cart/account/checkout | Auth, profile, wishlist and order backend exists; cart remains localStorage; full authenticated checkout acceptance pending |
| 7 | Admin management UI | Overview, basic products, categories and panel preferences available; other modules remain incomplete UI |
| 8 | Workers Static Assets and CI | Build/manifest flow exists; CI does not activate a new Worker version |
| 9 | Browser acceptance and release | Local build browser test added; full admin and real checkout acceptance pending |

## Major issues found and corrected in source

- Product create/update silently defaulted to demo: API now requires explicit `is_demo`; ProductEditor exposes the status.
- Price was being discounted twice: UI now uses exact selling price and adds options once.
- Public API omitted product specifications and variant stock: fields are now returned from D1 and mapped.
- Catalog bootstrap only loaded the first 60 products: pagination is followed and endpoint-specific failures are reported.
- Remote store settings did not trigger a render; Header used module-level settings and local promo banner content: hydration now triggers render and the Header consumes API data.
- Hardcoded homepage demo sections were shown when no sections were published: homepage now shows a neutral managed-content empty state.
- Sample contact details and trust badges were visible: known placeholders were removed.
- Header sign-in links used a nonexistent `/login` route: links now point to `/account`.
- Admin UI copy still referred to Laravel/Sanctum and claimed existing Worker endpoints were missing: wording was corrected.

## Remaining work

- Add complete UI flows for orders, inventory, customers, reviews, discounts, content, analytics, roles/admins, global store settings, banners, pages, shipping methods and homepage sections.
- Implement managed navigation and Footer content; current navigation/Footer/editorial service/gallery records still contain local definitions.
- Extend ProductEditor to manage image upload/order, brands, attributes/specifications, variants, warranties and inventory.
- Persist carts to D1 for cross-device use.
- Complete Owner bootstrap and authenticated browser acceptance.
- Configure real verified product data, contact details, banking, shipping and legal/store content.
- Add a repeatable, Preview-only Cloudflare deploy workflow that uploads Static Assets and activates a new version while retaining bindings.
- Reproduce the reported user-side latency on the user's actual browser/network before claiming it solved.

## Environments

| Environment | Storefront | API | Database |
|---|---|---|---|
| Preview | `pc-faster-storefront-preview` | `pc-faster-store-preview-api` | `pc-faster-store-preview-db` |
| Production | `pc-faster-storefront` | `pc-faster-store-api` | `pc-faster-store-db` |

All current work is Preview-only. Production remains untouched.
