# Deployment guide

**Current status (read-only checks, 2026-12-17):** Render `/api/health` returns HTTP 200 with database connected and `/api/categories` returns HTTP 200. `/api/settings` and product-list routes return HTTP 500; `/api/capabilities` returns HTTP 404. The production UUID/schema adapter is implemented and locally tested, but is not deployed. Storefront recovery and post-deployment verification remain pending. No production data or schema was modified, and no deployment was started.

## Hosting configuration

- **Backend:** Render Blueprint at the repository root (`render.yaml`); build `cd backend && npm ci`, start `cd backend && npm start`, health path `/api/health`.
- **Frontend:** Vercel static site with Root Directory `frontend`; `frontend/vercel.json` outputs `dist/`.
- **API origin:** Set Vercel `ZYLO_API_BASE_URL` to the HTTPS Render origin, such as `https://zylo-m9nq.onrender.com` (origin only). Set Render `FRONTEND_ORIGIN` to the exact Vercel production origin, such as `https://zylo-codealpha-frontend.vercel.app`.
- **Database/TLS:** Render holds private `DATABASE_URL`; `PGSSLROOTCERT` points to a Supabase-provided CA mounted as a Render secret file. TLS certificate verification remains enabled. Keep all secrets out of Vercel and Git.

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

The following checks describe the local checkout, not the deployed service. The adapter selection is activated by `NODE_ENV=production` and the Render Blueprint sets that value; current live route results show the updated adapter is not yet running there. Latest local verification on 2026-12-17: backend tests **14/14 passed** with an isolated temporary PGlite directory; syntax checks passed for **20 backend** and **11 frontend** JavaScript files; `git diff --check` passed with line-ending notices only. The frontend production build passed from a temporary source copy using the Render API origin. The existing project `frontend/dist` was preserved because the build script deletes and recreates its output directory.

- `npm.cmd test` in `backend/` with an isolated temporary PGlite database: 14/14 tests passed, including the UUID production-schema integration test (latest run 2026-12-17).
- Frontend production build in an isolated temporary copy: passed with the Render API origin and generated API config/CSP verified; project `frontend/dist` was not touched (2026-12-17).
- `node --check`: 20 backend and 11 frontend JavaScript files passed (2026-12-17).
- `git diff --check`: passed; Git reported only line-ending conversion notices (2026-12-17).
- `npm.cmd run db:inspect-schema` with the explicitly selected local env file: connected successfully and returned schema metadata. No row data was queried by the inspector.

These local checks do not establish that the current deployed application works. Do not deploy until the change set is reviewed and explicitly approved. After approval, deploy the backend from the repository root using the existing Render Blueprint and deploy Vercel from the `frontend/` root with `ZYLO_API_BASE_URL` configured. Then verify deployed `/api/health`, catalog/categories, CORS, authentication, and admin authorization. Do not perform live customer checkout tests; use an isolated PGlite fixture for writes.
