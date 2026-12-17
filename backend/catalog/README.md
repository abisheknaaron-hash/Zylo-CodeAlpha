# Proposed production catalogue expansion

`proposed-products.json` contains 26 new payloads using only the verified production product/API fields and the current UUIDs for Electronics, Fashion, and Home & Living. The production table has no `original_price` column, so no unsupported original-price value is included. The current create endpoint assigns UUID and slug, inserts a new active row, and accepts an optional featured flag and an HTTPS or relative image URL.

`production-baseline.json` records the four public products and category IDs observed during read-only preparation. It is used only to stop an import if those products, categories, or the expected starting count have changed. No customer, cart, or order rows are part of the snapshot.

## Local checks

From the repository root:

```powershell
node backend/scripts/validate-proposed-catalog.js
cd backend
npm.cmd test
```

The production integration test uses an isolated in-memory PGlite schema. It exercises the importer against a local HTTP test server and never connects to Supabase.

## Production importer safeguards

`backend/scripts/import-proposed-catalog.js` is separate from application startup and is never invoked automatically. It is fixed to the existing Render API origin, validates all 26 records, and requires the live product list to match the four-product baseline and category UUIDs to match. The read-only preflight uses authenticated `GET` requests (the optional login exchange is a `POST` used only for authentication). The confirmed import sends one authenticated `POST /api/admin/products/batch` request with the four-product baseline snapshot. Under the same transaction lock, the production adapter verifies that the live products still match that snapshot, validates the full batch, rejects case-insensitive duplicates, verifies active categories, and inserts every row inside the existing database transaction. Any insert error rolls back the complete batch. The endpoint accepts at most 26 products and has no update or delete operation. If a network failure leaves the client uncertain whether the request completed, inspect the admin product list before retrying.

From the project root, the documented read-only command is:

```powershell
node backend/scripts/import-proposed-catalog.js --preflight-only
```

The script loads the existing backend environment through `backend/config/env.js`. If a `ZYLO_ADMIN_TOKEN` is already available in the process environment, it uses that. Otherwise, when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are configured in the existing backend environment, it authenticates through the existing `/api/auth/login` endpoint, requires the returned role to be `admin`, and retains the JWT only in memory. It never prints the credentials or token. The login request is a POST used only for authentication; the catalogue preflight itself uses only GET requests. If neither credential route is available, it stops without making catalogue requests. A successful preflight prints the current product/category names and UUIDs, count, duplicate-name and baseline checks, proposal validation status, and confirms zero product writes.

Importing additionally requires the explicit flag `--confirm-production-insert` and the session-only environment value `ZYLO_CONFIRM_PRODUCTION_CATALOG_INSERT=YES-INSERT-26-ZYLO-PRODUCTS`. Do not run the insertion command before reviewing and approving the proposed product data. This preparation did not run the insertion mode.

Before an approved insertion, also verify all image URLs return image content from the public Vercel site or Unsplash CDN. The image-source list is in [`IMAGE_SOURCES.md`](./IMAGE_SOURCES.md); existing local photos are licensed and credited in [`frontend/img/LICENSE.txt`](../../frontend/img/LICENSE.txt).
