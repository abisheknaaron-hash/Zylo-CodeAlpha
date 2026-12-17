# Deployment guide

**Current status (read-only checks, 2026-12-17):** Render `/api/health`, `/api/categories` (3 categories), and `/api/products` (4 active products) returned HTTP 200. The public storefront rendered four product cards and images; search, category filtering, product details, and 390px/1440px overflow checks passed. The authenticated production preflight and admin provisioning were not run because production database/admin credentials are not available in this workspace. The 26-product catalog import has not been run. No production data or schema was modified, and no deployment was started.

## Hosting configuration

- **Backend:** Render Blueprint at the repository root (`render.yaml`); build `cd backend && npm ci`, start `cd backend && npm start`, health path `/api/health`.
- **Frontend:** Vercel static site with Root Directory `frontend`; `frontend/vercel.json` outputs `dist/`.
- **API origin:** Set Vercel `ZYLO_API_BASE_URL` to the HTTPS Render origin, such as `https://zylo-m9nq.onrender.com` (origin only). Set Render `FRONTEND_ORIGIN` to the exact Vercel production origin, such as `https://zylo-codealpha-frontend.vercel.app`.
- **Database/TLS:** Render holds private `DATABASE_URL`; `PGSSLROOTCERT` points to a Supabase-provided CA mounted as a Render secret file. TLS certificate verification remains enabled. Keep all secrets out of Vercel and Git.
- **Provisioning identity:** `SUPABASE_URL` is declared in `render.yaml` as `sync: false`, so set the HTTPS Supabase project URL in the Render service environment. The admin provisioner compares its project reference with the PostgreSQL username from `DATABASE_URL`; do not derive or bypass this check.

## Verified production schema

The read-only inspector connected to the configured Supabase pooler with TLS verification and found nine public tables: `_zylo_migrations`, `users`, `categories`, `products`, `cart_items`, `inventory_adjustments`, `orders`, `order_items`, and `order_status_history`. Primary keys and relevant foreign keys use UUIDs. Product fields include `image_url`, `is_active`, and `is_featured`; product brand, original price, rating, and image gallery tables are absent. Orders store COD payment state, recipient/address snapshots, item snapshots, and status history.

The checked-in ordered SQL migrations belong to the local integer-ID schema. **Do not run `npm run migrate` or `npm run setup` against production.** An additive feature proposal is at `backend/database/proposals/production_optional_features.sql`; it is outside the active migration directory and has not been executed.

## Local environment file selection

By default the backend loads `.env` beside its active backend directory. To use a private environment file outside the checkout, set `ZYLO_ENV_FILE` in the current shell to that absolute file path. For example:

```powershell
$env:ZYLO_ENV_FILE = 'C:\path\to\private\backend\.env'
Set-Location 'C:\path\to\ZYLO\zylo\backend'
npm.cmd run db:inspect-schema
```

The inspector is read-only and restricted to Supabase PostgreSQL URLs. It reads only `information_schema` and PostgreSQL constraints. Never include the environment file or its values in Git or logs.

## Production compatibility limits

Production routes support UUID catalog IDs, categories, search, price and stock filters, featured/new/best sorting, product details from existing `image_url`, cart, transactional COD checkout, idempotency, customer order history/cancellation, profile/password updates, admin catalog/category/order/report functions, and soft product/category deactivation.

Current production tables do not support saved addresses, wishlist, reviews, editable shipping settings, contact-message storage/inbox, newsletter subscriptions, password reset tokens, brand/rating/discount filters, or a distinct “Out for Delivery” status. The existing app policy of free delivery at ₹999 and ₹79 otherwise remains the checkout fallback; admins cannot edit it until settings are added. The storefront gives explicit unavailable states for these features. Product image upload additionally needs server-side Supabase Storage configuration; existing `image_url` values remain usable.

## Local verification completed

The following checks describe the local checkout, not the deployed service. The adapter selection is activated by `NODE_ENV=production` and the Render Blueprint sets that value. Public live catalog routes respond, but they do not establish that the current local revision or authenticated admin operations are deployed. Latest local verification on 2026-12-17: backend tests **38/38 passed** with isolated PGlite fixtures; the catalog validator accepted all **26** proposed products; `git diff --check` passed with line-ending notices only. The frontend production build passed from a temporary source copy using the Render API origin and verified CSP. The existing project `frontend/dist` was not changed.

- `npm.cmd test` in `backend/` with isolated PGlite fixtures: 38/38 tests passed, including the UUID production-schema integration test (2026-12-17).
- `node backend/scripts/validate-proposed-catalog.js`: all 26 proposed products passed validation (2026-12-17).
- Frontend production build in an isolated temporary copy: passed with the Render API origin and generated API config/CSP verified; project `frontend/dist` was not touched (2026-12-17).
- Read-only public API and browser checks: health/categories/products returned HTTP 200; three categories and four active products were observed; four product images, search, category filtering, details, and 390px/1440px overflow checks passed (2026-12-17).
- `node --check`: 20 backend and 11 frontend JavaScript files passed (2026-12-17).
- `git diff --check`: passed; Git reported only line-ending conversion notices (2026-12-17).
- `npm.cmd run db:inspect-schema` with the explicitly selected local env file: connected successfully and returned schema metadata. No row data was queried by the inspector.

These checks do not establish authenticated production behavior. The public catalog/storefront checks above are read-only and observed four active products; they do not substitute for the authenticated baseline preflight. Do not import products until the proposal is reviewed and explicitly approved. After approval, run the preflight, verify the production project identity before admin provisioning, and use the explicit confirmed batch-import procedure in `backend/catalog/README.md`. Do not perform live customer checkout tests; use an isolated PGlite fixture for writes. Deploy only after review and approval, then verify the deployed API, CORS, authentication, and admin authorization.
