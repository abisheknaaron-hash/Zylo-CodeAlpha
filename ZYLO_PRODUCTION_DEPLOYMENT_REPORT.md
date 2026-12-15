# ZYLO production deployment report

**Project:** `C:\Users\aaron\Desktop\ZYLO\zylo` (the nested application only)
**Overall readiness:** **PARTIALLY COMPLETED — BLOCKED on external accounts, configuration, and live verification**

## Architecture audit

| Area | Finding |
|---|---|
| Frontend | Static HTML/CSS and vanilla JavaScript hash-routed SPA; `frontend/build.js` creates the Vercel static output. |
| Backend | Node.js 20.19.0 in the Render template and Node.js 20+ locally; Express. Backend manifest and lockfile are under `backend/`. |
| Database | PostgreSQL through `pg` and a connection pool in production; embedded PGlite is the local development/test fallback. There is no Supabase JavaScript client. |
| Migrations | Six ordered SQL files under `backend/database/`, including the additive COD payment-status migration. `npm run migrate` applies each file transactionally and records its SHA-256 checksum in `schema_migrations`. Production startup no longer applies migrations. |
| Authentication | bcrypt password hashing; bearer JWT with one-day expiration; `JWT_SECRET` is server-side. Admin authorization is enforced in API middleware. |
| API | Express JSON API, served with static assets in local/same-origin mode; the production Vercel frontend calls the Render backend origin directly using `ZYLO_API_BASE_URL`. No Vercel API proxy/rewrite is configured. |
| Deployment | Render Blueprint assumes the repository root is this project; Vercel project root should be `frontend`. |

## Current completion audit — 2026-12-15

| Work area | Status | Current evidence |
|---|---|---|
| Existing storefront, API, customer/admin features | COMPLETED | Existing vanilla JavaScript/Express implementation preserved; regression suite remains green. |
| Product photography | COMPLETED | Replaced the 30 product artwork files with distinct 900×900 Unsplash photos under the Unsplash License; product records and catalog fields were not changed. Credits and license are recorded in `frontend/img/LICENSE.txt`. |
| Product images across storefront/admin | COMPLETED | Home, shop, detail, guest/member cart, wishlist, and admin product list/edit now use each product's image. All 30 image endpoints returned HTTP 200 and decoded at 900px in local browser checks. |
| Mobile visual regression | COMPLETED | Verified home, shop, detail, cart, and admin product pages at 375px; corrected a narrow-screen header overflow without changing the existing layout system. |
| Supabase production connection/schema | BLOCKED | The public Render health endpoint returns HTTP 503 (`Database unavailable`); the reported `SELF_SIGNED_CERT_IN_CHAIN` matches a verified PostgreSQL TLS failure. Private target host, certificate, schema, and backup cannot be inspected. No production migration or write was run. |
| Render production deployment | PARTIALLY COMPLETED | The supplied service is live, but health is degraded until the PostgreSQL certificate chain is trusted. |
| Vercel production deployment | COMPLETED, FRONTEND FUNCTIONALITY BLOCKED BY API | The live `api-config.js` points to the supplied Render API. CORS preflight is allowed; catalog APIs fail while the database is unavailable. |
| Live customer/admin smoke tests | BLOCKED | Read-only health/catalog checks were performed. Authentication, shopping, checkout, admin, and any write workflow were not exercised against production; no production order was created. |

## Production-readiness checklist

| Item | Status | Evidence / remaining work |
|---|---|---|
| Architecture and deployment roots identified | COMPLETED | Standalone repository root is this project; Render uses the repository root, and Vercel root is `frontend`. |
| Render production service template | COMPLETED | `render.yaml` uses backend `npm ci`, `npm start`, `NODE_ENV=production`, `TRUST_PROXY=1`, generated JWT secret, and `/api/health`. |
| Vercel static build and API base URL | LIVE-VERIFIED | The production build succeeds with the supplied HTTPS Render origin; deployed `/api-config.js` contains that same origin. |
| Backend CORS policy | LIVE-VERIFIED | Render returns HTTP 204 and the exact `Access-Control-Allow-Origin` value for the supplied Vercel origin's preflight. |
| Database TLS and pool handling | PARTIALLY COMPLETED | TLS verification is always enabled. A reported `SELF_SIGNED_CERT_IN_CHAIN` and live health 503 indicate the current database chain is not trusted by the Render runtime. Optional `PGSSLROOTCERT` support and host/code-only database diagnostics are implemented; the provider CA still must be configured privately. |
| Migration mechanism | COMPLETED | Ordered migrations run explicitly, with transaction/checksum tracking. No production migration was executed. |
| Sample-seed protection | COMPLETED | `npm run setup` now rejects `NODE_ENV=production`; production admin provisioning is separate. |
| COD payment state | COMPLETED LOCALLY | Migration `006_payment_status.sql` gives COD orders a persistent `PENDING` payment state; customer and admin views display it, and fulfillment updates leave it unchanged. Applied and verified only on isolated PGlite in this task. |
| Admin provisioning path | COMPLETED | `npm run provision-admin` securely hashes a configured admin password; it rejects a customer account collision. Configure secrets temporarily in Render and remove the password variable after use. |
| Admin provisioning validation | COMPLETED | On isolated PGlite, the command created an admin and a subsequent run updated its password hash. |
| Secret-file ignore rules | COMPLETED | Root, backend, and frontend ignore `.env*`, while keeping `.env.example` trackable. The actual `backend/.env` exists locally; its contents were not displayed. |
| Tracked-secret/history review | COMPLETED FOR INITIAL COMMIT | The first commit contains the approved 97-file candidate set. Environment secrets and local data files were excluded by the staging audit; no deployment credential value was added by this repair. |
| Product photo assets and usage credits | COMPLETED | All 30 product images are distinct square WebP photos; Unsplash license and photographer/source links are recorded in `frontend/img/LICENSE.txt`. |
| Product images in cart, wishlist, and admin | COMPLETED | API responses now include image paths for each surface; browser checks confirmed the actual photos load. |
| Mobile header regression | COMPLETED | Reduced only the narrow-screen action gap; checked 375px layouts for home, shop, details, cart, and admin products with no horizontal overflow. |
| Supabase schema/current data | BLOCKED | Production health failed while attempting database connectivity. The private database hostname/project and schema cannot be confirmed from public responses. |
| Supabase migrations | BLOCKED | No production migration was run. First resolve and verify the target connection, confirm backup, and review migration effects. |
| Render deployment/public health | PARTIALLY COMPLETED | Public service responds, but `/api/health` is HTTP 503 until the database TLS chain is trusted. |
| Vercel deployment/public URL | COMPLETED, API-DEPENDENT FEATURES BLOCKED | Public frontend is served and configured for Render; catalog requests fail because the backend database connection is unhealthy. |
| Production customer/admin smoke tests | BLOCKED | Requires both deployed URLs and a designated test account/product. No real order was placed. |
| Email/password-reset delivery | BLOCKED | No email provider exists. Production reset requests now fail explicitly with HTTP 503 rather than returning a success-shaped response without sending mail. |
| Persistent product-image uploads | PARTIALLY COMPLETED | Production uploads require configured Supabase Storage; without it the endpoint returns HTTP 503 instead of writing to ephemeral Render storage. |

## Security review findings and changes

- PostgreSQL TLS verification is enforced; unsupported connection-string SSL options are rejected to prevent a URL option from silently disabling verification.
- Production CORS is exact-origin allowlisted and requires HTTPS. No credential cookies are used or allowed.
- Express exposes a database health endpoint, returns JSON for unknown API routes, and does not return database details to clients. On PostgreSQL failures, server logs now include only the parsed database hostname and error code; connection credentials and query text are not logged.
- PostgreSQL can use an optional provider-supplied CA file through `PGSSLROOTCERT`; the certificate is parsed and TLS certificate verification remains enabled.
- Frontend API requests now time out after 15 seconds and report the HTTP status, while the homepage degrades to empty collection states with a retry notice if its API calls fail.
- Production startup does not auto-run schema changes; migration execution is explicit.
- Production setup cannot seed the sample catalog. Admin provisioning is separate and uses bcrypt; no admin-registration API was added.
- Product uploads cannot silently write to ephemeral production disk if Supabase Storage credentials are absent.
- Local `.env` values were not printed. It is ignored and was not changed. Production origins are configured in hosting environments rather than committed source; the deployed frontend API origin and CORS allowlist were verified read-only.
- SQL uses parameterized values for database inputs; the product sort expression is selected from a fixed allowlist.
- `backend/database/004_rls.sql` enables RLS without client policies. This app connects directly through the backend PostgreSQL role and does not use the Supabase anon key. Configure a server-side database role with the privileges required by these migrations and runtime queries; never put the database URL or service key in Vercel.
- The Vercel response CSP permits HTTPS connections for the separately hosted API; the build also emits a stricter meta CSP with the exact configured API origin. The generated API base is public configuration, not a credential.
- No live secret-history scan of a remote Git repository was possible. Rotate any credentials that may have been committed or shared elsewhere.

## Environment variables

| Variable | Purpose | Configure in | Visibility / requirement |
|---|---|---|---|
| `DATABASE_URL` | Supabase PostgreSQL connection URL consumed by `pg` | Render | **Private, required.** Use a server-side PostgreSQL URL and TLS. Never configure in Vercel. |
| `PGSSLROOTCERT` | Optional absolute path to the database provider's trusted PEM CA certificate | Render | Set only when the database CA is not in the platform trust store; upload the CA as a Render Secret File and keep certificate verification enabled. |
| `JWT_SECRET` | Signs and verifies customer/admin JWTs | Render | **Private, required; 32+ characters.** Render Blueprint generates a value. |
| `FRONTEND_ORIGIN` | Exact allowed Vercel site origin(s), comma-separated if multiple trusted HTTPS origins are required | Render | Public origin, **required in production**; no path. |
| `NODE_ENV` | Enables production behavior and protections | Render | Non-secret; set to `production`. |
| `TRUST_PROXY` | Number of trusted proxy hops for Express | Render | Non-secret; template sets `1`. Confirm with hosting topology. |
| `PORT` | HTTP listener port | Render / local `.env` | Render supplies this automatically; local default is 3000. |
| `ZYLO_API_BASE_URL` | Absolute HTTPS origin of the Render API; embedded into the static build | Vercel | **Public**, required for Vercel production build; origin only, no `/api` path. |
| `ADMIN_EMAIL` | Admin account to create/update during provisioning | Render temporarily | Private operational data; use only for `npm run provision-admin`, then remove if not needed. |
| `ADMIN_PASSWORD` | Admin password consumed only by provisioning command | Render temporarily | **Private secret.** 14–72 UTF-8 bytes; remove after provisioning. Never place in Vercel. |
| `SUPABASE_URL` | Supabase Storage project URL and allowed image source | Render | Public endpoint; optional if image upload is not needed. |
| `SUPABASE_SERVICE_KEY` | Server-side Storage upload authorization | Render | **Private secret**, optional for uploads; never configure in Vercel. |
| `PGLITE_DIR` | Local embedded database directory | Local development only | Non-secret; ignored `.data` default. Do not configure in production. |

`backend/.env.example` contains placeholders only. `FRONTEND_ORIGIN` has a local development default in the example, but production must be configured in Render. The local `backend/.env` has not been printed or modified.

## Database notes

The migration files are `001_init.sql` through `005_extras.sql`. The new runner normalizes line endings for checksums, stores a migration record per filename, applies each file in its own transaction, and stops if an already-applied file has been edited. Existing schemas without the ledger will receive the idempotent `CREATE/ALTER IF NOT EXISTS` scripts; migration `002_details.sql` also fills missing product specifications, so review that effect on existing records first. The SQL files contain no `DROP` statements.

Before any production migration:

1. Select the intended Supabase project and take/verify a restorable backup.
2. Inspect existing table/schema state and confirm the app's tables are absent or compatible.
3. Configure the Render service's private `DATABASE_URL` using the connection option provided for the project.
4. Deploy the backend configuration, then run `cd backend && npm run migrate` from the Render service shell once.
5. Confirm migration records and `/api/health` before accepting traffic.

No schema query or migration was run against Supabase in this task.

## Previously recorded build and test results

The backend result below was recorded on 2026-12-15 before the documentation-only consistency review. Tests were not rerun during that review.

- Backend dependency installation: `npm ci --ignore-scripts` — **passed**, 101 packages installed.
- Frontend dependency installation: `npm install` — **passed**, no runtime dependencies.
- Backend tests: `npm test` — **9/9 passed** on isolated PGlite, including production CORS allowlist/preflight coverage.
- JavaScript syntax checks: **passed** for modified backend and frontend scripts.
- Product photo integrity: **30/30** files are unique, valid WebP, square 900×900 assets; all 30 catalog image URLs returned HTTP 200 with `image/webp`.
- Browser image regression: home, shop, product detail, guest cart, registration/cart merge, wishlist, member cart, and admin product list all showed the corresponding photos; no browser page errors were recorded.
- Mobile regression: at 375px, home, shop, product detail, cart, and admin product pages had no horizontal overflow after the narrow header spacing correction.
- This visual acceptance used temporary local PGlite data and created no order. The earlier isolated-PGlite checkout test remains local-only; no live order was placed.
- Browser acceptance after production config/CSP changes: **passed** locally for `/api/health`, mobile navigation, catalogue, guest cart, registration/cart merge, COD order/history, admin dashboard/product/reports, and a persisted order-status update; no browser errors or horizontal overflow. That test used local PGlite, not Supabase.
- Vercel static build with a placeholder HTTPS API origin: **passed**; the generated public config contains no localhost and the generated meta CSP pins the API origin.
- Vercel build with the API origin missing: **passed negative check**; the production build fails clearly rather than generating an unusable deployment.
- Migration CLI on isolated PGlite: **passed**; the current six-file migration set, including COD `payment_status`, applies during isolated tests and repeated setup.
- Final backend regression run after cart validation changes: **9/9 passed** on isolated temporary PGlite on 2026-12-15.
- Final browser acceptance on temporary local data covered customer registration/login/profile, catalog/search/detail, cart updates and removal, COD checkout/history, admin dashboard/products/orders, and pending COD payment after a fulfillment-status change; no page errors were recorded.
- The production migration has not been run: no `DATABASE_URL` is configured, so the intended target could not be inspected.
- Admin provisioning CLI on isolated PGlite: **passed**; created an administrator, then updated its hash on a subsequent invocation.
- Backend production dependency audit: `npm audit --omit=dev` — **0 vulnerabilities reported**.
- Documentation consistency review: reconciled Node.js requirements, environment names, direct Render API calls/CORS, migration instructions, and historical test reporting. No application, package, deployment, environment, or database files were changed in that review.
- At the time of those earlier test runs, live Supabase, Render, and Vercel tests had not been run because production origins were not yet available. The read-only live checks performed on 2026-12-15 are recorded in the later **Live production diagnosis and repair verification** section.

## Exact external deployment steps still required

1. **Supabase dashboard:** create/select the production project, retain its database credentials privately, and make a restorable backup before schema changes. The app expects PostgreSQL, not the browser Supabase client. Verify the selected connection role can create the schema and perform app queries.
2. **Render dashboard:** create a Blueprint from the standalone project repository using `render.yaml` at the repository root. Set `DATABASE_URL` and the production Vercel origin in `FRONTEND_ORIGIN`; Render generates `JWT_SECRET`.
3. **Run migrations explicitly:** after confirming the database and backup, open the Render service Shell and run:

   ```sh
   cd backend && npm run migrate
   ```

   Do not run `npm run setup` in production.
4. **Provision admin:** temporarily set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in Render, use Shell:

   ```sh
   cd backend && npm run provision-admin
   ```

   Then remove `ADMIN_PASSWORD` from the service environment. The password must be 14–72 UTF-8 bytes. Do not send it through chat or commit it.
5. **Vercel dashboard:** create a project from the same repository with Root Directory `frontend`. Use the included `frontend/vercel.json`; set `ZYLO_API_BASE_URL` to the actual HTTPS Render service origin. Vercel build fails if this is missing.
6. **Connect CORS:** set Render `FRONTEND_ORIGIN` to the exact Vercel production origin (include only trusted preview origins if required), then redeploy.
7. **Storage (optional):** if admins will upload product images, create/configure the expected `product-images` Supabase Storage bucket and set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` privately in Render.
8. **Live acceptance:** verify the actual public frontend/backend origins, `/api/health`, products/categories, CORS preflight, authentication/admin protection, and then use an explicitly designated test customer/product only after authorizing a test order. No live COD order has been placed.

## Deployment URLs and final state — 2026-12-15

- Public backend URL: https://zylo-m9nq.onrender.com — responds, but health is HTTP 503 because PostgreSQL TLS validation fails.
- Public frontend URL: https://zylo-codealpha-frontend.vercel.app — served; API origin is configured correctly, but database-backed content fails through the backend.
- Production database: **CONNECTION UNHEALTHY / TARGET UNVERIFIED**. Public API behavior identifies PostgreSQL connectivity as the failing dependency. The literal hostname and CA cannot be read from Render private configuration in this session.
- Migration approval: **CONDITIONAL ONLY**. No production migration, checkout, or other write was run. Confirm the database target and backup before any migration.

**Final status: PARTIALLY COMPLETED / BLOCKED.** The live Vercel-to-Render origin and CORS are verified, but production is not healthy until the correct database CA trust is configured in Render and the database connection is verified.

## CodeAlpha submission review — 2026-12-15

- **README/local commands:** reviewed against the existing scripts and lockfiles. The README PowerShell commands now use `npm.cmd`; `START.bat` remains the Windows launcher.
- **Local verification:** `/api/health` succeeded against disposable PGlite. Browser review rendered the storefront home, shop/search, product detail, cart/COD checkout form, wishlist, separate Login/Create Account tabs, and admin dashboard. The production static build passed with a synthetic API origin. No real order was placed.
- **Screenshots:** eight local screenshots are stored in `docs/submission-screenshots/`. They use sample catalog data and blank forms, not production/customer data.
- **Environment security:** `backend/.env` and `backend/.data/` are ignored; the environment template has no actual secret values. The local `.env` content was not printed. No database or log artifacts were found in the project outside ignored paths. The persistent database was not changed.
- **GitHub:** the approved standalone repository root is `C:\Users\aaron\Desktop\ZYLO\zylo`; it is on `main` and has the initial release commit. Repair changes in this report are not yet committed or pushed.
- **Production:** Render and Vercel are deployed, but database-backed functionality is **BLOCKED** on the trusted CA/connection configuration. Only read-only health, catalog, frontend API-config, and CORS checks were run on public services.
- **Optional further screenshots:** order confirmation/history using disposable test data, admin product/order management, and mobile layouts. No real order is required or recommended for CodeAlpha evidence.

## Live production diagnosis and repair verification — 2026-12-15

| Check | Result |
|---|---|
| Vercel HTML and runtime API configuration | HTTP 200; deployed `api-config.js` points to `https://zylo-m9nq.onrender.com`. |
| Render CORS preflight from the supplied Vercel origin | HTTP 204; response allows exactly `https://zylo-codealpha-frontend.vercel.app`. |
| Render `/api/health` | HTTP 503 with `Database unavailable`. |
| Render `/api/products`, `/api/categories`, `/api/settings` | HTTP 500 while the database connection is unhealthy. |
| Reported Render TLS error | `SELF_SIGNED_CERT_IN_CHAIN`; this identifies the PostgreSQL TLS chain as the failing dependency because `/api/health` performs `SELECT 1`. The Supabase Storage integration is not called by health/catalog GET routes. |
| Literal database hostname | Not exposed by public responses and not available from private Render environment/log access. New backend logs emit only the parsed host and TLS error code on database failures, allowing confirmation after redeployment without printing credentials. |
| Production writes | None. No checkout, admin mutation, migration, seed, or database reset was attempted. |

### Changes made

- Added optional `PGSSLROOTCERT` support for a provider-supplied absolute path to a PEM CA certificate. The certificate is parsed as an X.509 CA, and `rejectUnauthorized: true` remains enforced.
- Added PostgreSQL failure logs containing only the parsed database hostname and error code; credentials, SQL text, and connection-string values are not logged.
- Made frontend requests time out after 15 seconds and report HTTP status. The home route tolerates failed collection calls, shows an inline retry notice, and leaves the rest of the homepage available.
- Updated the deployment/environment documentation and this report to reflect the live service state and required CA configuration.

### Verification actually executed

- Backend `npm test`: **12/12 passed** using a disposable PGlite directory under the OS temp directory.
- JavaScript syntax checks: **27 source/test files passed**.
- Frontend production build: **passed** in a disposable copy using the supplied Render API origin; generated runtime config and API CSP origin matched.
- Browser check of the local frontend with unavailable/forbidden API calls: homepage content, empty collection states, retry notice, and footer rendered instead of the full-page error boundary.
- Live production checks were read-only and confirm the current backend database failure; they do not prove that the private database is reachable or that checkout/auth/admin writes work in production.

### Required before production is healthy

1. In the intended Supabase project, verify the connection host and retrieve the provider's current trusted CA certificate. Confirm the target database and backup before making any database change.
2. Upload that certificate as a Render Secret File and set `PGSSLROOTCERT` to `/etc/secrets/<uploaded-file-name>`. Ensure the Render `DATABASE_URL` still targets the intended database and TLS remains enabled.
3. Redeploy the backend and inspect sanitized logs for the database host/error code. Confirm `/api/health` returns HTTP 200 and product/category GETs return expected data.
4. Rebuild/redeploy the frontend so it includes the resilience changes, then verify the storefront in a browser. Run authenticated and write-workflow smoke tests only with an explicitly authorized test account and disposable test data; do not create an unwanted production order.
5. Do not run migrations unless the target database and restorable backup are confirmed and the migration effects have been reviewed.
