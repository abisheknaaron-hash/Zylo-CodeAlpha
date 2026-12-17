# ZYLO production deployment report

**Project:** `C:\Users\aaron\Desktop\ZYLO\zylo` (the nested application only)
**Current readiness (2026-12-17):** **Local production-schema compatibility implemented; deployment remains pending.** The schema was inspected read-only with TLS verification. Current public Render checks show health and categories working, while settings and product-list routes still fail. The local UUID adapter is not deployed.

**Current live status (read-only, 2026-12-17):** Render `GET /api/health` returns HTTP 200 with database connected; `GET /api/categories` returns HTTP 200. `GET /api/settings` and product lists for `featured`, `new`, and `best` return HTTP 500; `/api/capabilities` returns 404. These results identify a deployed route/schema compatibility gap rather than a current health connection failure. The local adapter is wired for `NODE_ENV=production` and tested against the verified UUID schema, but it is still only a local change. The live frontend continues to depend on the failing product-list requests. No deployment has been run.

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

## Current completion audit — 2026-12-16

| Work area | Status | Current evidence |
|---|---|---|
| Existing storefront, API, customer/admin features | COMPLETED | Existing vanilla JavaScript/Express implementation preserved; regression suite remains green. |
| Product photography | COMPLETED | Replaced the 30 product artwork files with distinct 900×900 Unsplash photos under the Unsplash License; product records and catalog fields were not changed. Credits and license are recorded in `frontend/img/LICENSE.txt`. |
| Product images across storefront/admin | COMPLETED | Home, shop, detail, guest/member cart, wishlist, and admin product list/edit now use each product's image. All 30 image endpoints returned HTTP 200 and decoded at 900px in local browser checks. |
| Mobile visual regression | COMPLETED | Verified home, shop, detail, cart, and admin product pages at 375px; corrected a narrow-screen header overflow without changing the existing layout system. |
| Supabase production connection/schema | VERIFIED READ-ONLY | Local `DATABASE_URL` and CA file were loaded without exposing their values; the trusted inspector connected and reported nine public tables. Production data/schema were not modified. |
| Render and Vercel DNS/network | VERIFIED LOCALLY | Windows resolved the configured Supabase pooler, Render, Vercel, and `example.com`; TCP 443 to a public IP succeeded. The earlier sandbox `ENOTFOUND` was a restricted-resolver result. |
| UUID/schema compatibility | IMPLEMENTED LOCALLY | Production-specific UUID routes use the verified schema; local isolated PGlite integration test passed. |
| Render/Vercel deployment | NOT DEPLOYED | Local repair changes have not been published. Current public endpoints were checked read-only on 2026-12-17; live compatibility is incomplete. |
| Live customer/admin acceptance | NOT RUN | No production authentication or customer/order mutation was attempted. |

## Production-readiness checklist

| Item | Status | Evidence / remaining work |
|---|---|---|
| Architecture and deployment roots identified | COMPLETED | Standalone repository root is this project; Render uses the repository root, and Vercel root is `frontend`. |
| Render production service template | COMPLETED | `render.yaml` uses backend `npm ci`, `npm start`, `NODE_ENV=production`, `TRUST_PROXY=1`, generated JWT secret, and `/api/health`. |
| Vercel static build and API base URL | LIVE-VERIFIED | The production build succeeds with the supplied HTTPS Render origin; deployed `/api-config.js` contains that same origin. |
| Backend CORS policy | LIVE-VERIFIED | Render returns HTTP 204 and the exact `Access-Control-Allow-Origin` value for the supplied Vercel origin's preflight. |
| Database TLS and pool handling | VERIFIED LIVE | Current `/api/health` reports database connected (HTTP 200). TLS verification remains enabled; no TLS bypass was introduced. |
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
| Supabase schema/current data | SCHEMA VERIFIED | Read-only metadata confirmed UUID keys and exact live tables. No customer/product/order row data was queried. |
| Production migrations | PROHIBITED FOR THIS REPAIR | The local integer-ID migration set is incompatible. No migration was run. The optional additive proposal is separate and unexecuted. |
| Render deployment/public health | HEALTHY, ROUTES INCOMPLETE | `/api/health` returns HTTP 200 and categories HTTP 200; settings and product lists return HTTP 500; capabilities returns 404. |
| Vercel deployment/public URL | LIVE, STOREFRONT BLOCKED | Public frontend is served and points to Render; product requests still fail against the currently deployed backend. The local fix is pending deployment. |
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

The read-only inspector has now run successfully against the configured Supabase database. Its source queries only public `information_schema` metadata and PostgreSQL constraints. The verified nine-table UUID schema does not match the checked-in integer-ID migrations. Do not run `npm run migrate`, `npm run setup`, or `npm run provision-admin` as part of deployment preparation. The local adapter intentionally returns explicit unavailable responses for features requiring absent structures. A proposed additive SQL file is under `backend/database/proposals/`; it has not been run or validated against live data.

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
- Historical note (2026-12-15): the production migration had not been run and the inspector had not yet been configured. The later read-only schema inspection is recorded above; no production migration has been run.
- Admin provisioning CLI on isolated PGlite: **passed**; created an administrator, then updated its hash on a subsequent invocation.
- Backend production dependency audit: `npm audit --omit=dev` — **0 vulnerabilities reported**.
- Documentation consistency review: reconciled Node.js requirements, environment names, direct Render API calls/CORS, migration instructions, and historical test reporting. No application, package, deployment, environment, or database files were changed in that review.
- At the time of those earlier test runs, live Supabase, Render, and Vercel tests had not been run because production origins were not yet available. The read-only live checks performed on 2026-12-15 are recorded in the later **Live production diagnosis and repair verification** section.

## Deployment steps after review and explicit approval

1. Review the local diff and the unsupported-feature proposal. Confirm the intended Render service/repository/branch.
2. In Render, retain the existing private `DATABASE_URL`; keep `PGSSLROOTCERT` set to the mounted trusted Supabase CA path. Confirm `FRONTEND_ORIGIN` exactly matches the Vercel production origin. Do not expose variable values in chat/logs.
3. Deploy the backend from the repository root with the existing `render.yaml` only after approval. Do not run database migrations, setup, admin provisioning, checkout, or other write commands.
4. In Vercel, keep Root Directory `frontend`, use the checked-in static config, and set public build variable `ZYLO_API_BASE_URL` to the HTTPS Render origin. Deploy only after approval.
5. Verify deployed `/api/health`, category/product GETs, CORS, and admin authorization. Authentication can be checked without registering a customer by using an existing designated test account only if the owner supplies/authorizes that account. Do not create a production order for smoke testing.

## Historical deployment snapshot — 2026-12-15

The endpoint results in this section describe the service on 2026-12-15 and are superseded by the **Current live status (read-only, 2026-12-17)** above.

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

## Historical live production diagnosis — 2026-12-15

The endpoint results in this section describe the service on 2026-12-15 and are superseded by the **Current live status (read-only, 2026-12-17)** above. The local implementation and test evidence below remain useful as historical local-check records.

| Check | Result |
|---|---|
| Vercel HTML and runtime API configuration | HTTP 200; deployed `api-config.js` points to `https://zylo-m9nq.onrender.com`. |
| Vercel deployed JavaScript | **STALE**: fetched `app.js` and `home.js` do not contain the timeout/error-handling strings from local commit `caed2ba`; live browser shows the full-page error boundary. |
| Render CORS preflight from the supplied Vercel origin | HTTP 204; response allows exactly `https://zylo-codealpha-frontend.vercel.app`. |
| Render `/api/health` | HTTP 503 with `Database unavailable`. |
| Render `/api/products`, `/api/categories`, `/api/settings` | HTTP 500 while the database connection is unhealthy. |
| Reported Render TLS error | `SELF_SIGNED_CERT_IN_CHAIN`; this identifies the PostgreSQL TLS chain as the failing dependency because `/api/health` performs `SELECT 1`. The Supabase Storage integration is not called by health/catalog GET routes. |
| Literal database hostname | The supplied pooler host `aws-1-ap-southeast-1.pooler.supabase.com` was tested directly and produced `SELF_SIGNED_CERT_IN_CHAIN` without credentials or database queries. Private Render environment/log access is unavailable, so the exact configured `DATABASE_URL` and `PGSSLROOTCERT` value/path cannot be confirmed. New backend logs emit only the parsed configured host and error code on failures. |
| Production writes | None. No checkout, admin mutation, migration, seed, or database reset was attempted. |

### Changes made

- Added optional `PGSSLROOTCERT` support for a provider-supplied absolute path to a PEM CA certificate. The certificate is parsed as an X.509 CA, and `rejectUnauthorized: true` remains enforced.
- Added PostgreSQL failure logs containing only the parsed database hostname and error code; credentials, SQL text, and connection-string values are not logged.
- Made frontend requests time out after 15 seconds and report HTTP status. The home route tolerates failed collection calls, shows an inline retry notice, and leaves the rest of the homepage available.
- Fixed route navigation retaining the previous page's scroll position, which caused the login panel to appear off-center after shopping; updated the browser smoke test to submit the login form rather than its preceding password-visibility toggle.
- Fixed a 375px admin dashboard overflow caused by long customer email text in flex rows; mobile header spacing and row text wrapping are now covered by the browser smoke check.
- Added a direct Categories page/navigation route and registration route. Catalog failures now distinguish unavailable data from a genuinely empty catalogue, including saved guest-cart products, while keeping the homepage sections and existing navigation available without substituting sample products or prices.
- Updated the deployment/environment documentation and this report to reflect the live service state and required CA configuration.

### Verification actually executed

- Backend `npm test`: **12/12 passed** using a disposable PGlite directory under the OS temp directory.
- Existing browser smoke test: **passed all customer/admin steps** on a disposable PGlite service, including home, shop, product detail, guest cart, separate authentication tabs, registration, member cart, COD checkout/order details, order history, customer profile/login, admin dashboard/products/order status/reports. The browser test checked no horizontal overflow at 375px and login centering at 1366px; no browser JS errors or failed API responses were recorded.
- Additional browser checks on a disposable PGlite service verified the Categories and direct registration routes, search, product detail, guest cart quantity/remove/add, wishlist, checkout/COD order and history, customer login/profile, admin dashboard/product/order management, and mobile/desktop overflow. A mocked HTTP 503 check confirmed that homepage sections remain rendered with zero fabricated product cards, while Shop and Categories show explicit unavailable-data/retry states.
- JavaScript syntax checks: **27 source/test files passed**.
- Frontend production build: **passed** in a disposable copy using the supplied Render API origin; generated runtime config and API CSP origin matched.
- Browser check of the local frontend with unavailable/forbidden API calls: homepage content, empty collection states, retry notice, and footer rendered instead of the full-page error boundary.
- Live production checks were read-only: `/api/health` returned 503 and catalog/category/brand GET requests returned 500. The live Vercel JavaScript remains older than `caed2ba`. Local disposable tests do not prove Supabase connectivity or production checkout/auth/admin behavior.

### Required before production is healthy

1. In the intended Supabase project, verify the connection host and retrieve the provider's current trusted CA certificate. Confirm the target database and backup before making any database change.
2. Upload that certificate as a Render Secret File and set `PGSSLROOTCERT` to `/etc/secrets/<exact-uploaded-filename>`. The Render Blueprint now declares `PGSSLROOTCERT` for service configuration. Ensure the Render `DATABASE_URL` still targets the intended database and TLS remains enabled.
3. Redeploy the backend and inspect sanitized logs for the database host/error code. Confirm `/api/health` returns HTTP 200 and product/category GETs return expected data.
4. Publish the repair commit only after approval, then redeploy Vercel from `main`. Confirm `/app.js` and `/home.js` include the resilience changes, then verify the storefront in a browser. Run authenticated and write-workflow smoke tests only with an explicitly authorized test account and disposable test data; do not create an unwanted production order.
5. Do not run migrations unless the target database and restorable backup are confirmed and the migration effects have been reviewed.

## Historical UUID database compatibility review — 2026-12-16

The active repository is `zylo/`. Its API, local migrations, and PGlite tests use integer IDs and legacy tables. The only checked-in UUID schema reference uses `uuid` primary keys and different order/address/cart/product columns. The recorded live production checks show the PostgreSQL connection is unhealthy; they do not reveal the live database schema. Therefore that UUID SQL is not evidence of the live schema, and a production query adapter cannot be safely finalized from the repository alone.

Safe changes made in this review: production migration execution now refuses to run; `npm run db:inspect-schema` emits read-only `information_schema` metadata without reading application rows; the deployment guide now requires that schema report and explicitly forbids the local integer migration set in production. Local integer/PGlite routes and migrations remain the active development path. No live connection, migration, row read/write, checkout, deployment, or TLS-verification bypass was attempted.

The status and deployment recommendation in this 2026-12-16 review were superseded after read-only schema inspection and local adapter integration coverage. Current live endpoint state is recorded at the top of this report; deployment remains pending review and authorization.
