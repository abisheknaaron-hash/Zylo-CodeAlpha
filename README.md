# ZYLO

ZYLO is a vanilla JavaScript single-page storefront served by an Express API. It uses PostgreSQL through `pg` in production and PGlite locally. The API supports customer accounts, search and filters, carts, Cash on Delivery checkout, order tracking, wishlist/reviews, and admin product/order/report tools.

## Features

- Database-backed product listings, categories, search, filters, product details, and product images.
- Guest and signed-in shopping carts, wishlist, checkout, and stock-checked order processing.
- Customer registration, login, profile, saved addresses, order history, order details, and tracking.
- Cash on Delivery only. Orders store a separate `payment_status` of `PENDING`; fulfillment updates do not mark payment as received.
- Role-protected admin product/category management, order status updates, reports, and customer/contact views.
- Responsive HTML/CSS/JavaScript storefront and Express.js API.

## Project structure

```text
zylo/
├── backend/
│   ├── database/       # Ordered SQL migrations (001–006)
│   ├── tests/          # API and browser smoke tests
│   ├── server.js        # Express API and static local serving
│   ├── db.js            # pg/PGlite connection and migration runner
│   └── package.json
├── frontend/
│   ├── img/             # Product photographs and licensing credits
│   ├── index.html
│   ├── app.js           # SPA routing and shared API interactions
│   ├── style.css
│   └── build.js         # Static production build
├── render.yaml
└── README.md
```

## Database overview

The SQL migrations create users, categories, products/images, carts, wishlists, addresses, orders, order items, order-status history, reviews, and store settings. Orders reference their customer and delivery address; order items retain the purchased name, price, and quantity. Migration `006_payment_status.sql` adds the COD payment state with a `PENDING` default, including for existing orders. Migrations are checksum-tracked and production startup does not apply schema changes automatically.

## Local development

Requirements: Node.js 20 or newer.

On Windows, run `START.bat` from this project directory. It installs backend dependencies if needed, creates a local `.env` interactively on first run, provisions a local admin, applies migrations and sample catalog data, then starts the app at http://localhost:3000.

To start the existing local setup from PowerShell:

```powershell
Set-Location 'C:\path\to\ZYLO\zylo\backend'
npm.cmd install
npm.cmd run setup
npm.cmd start
```

`npm.cmd run setup` is for local/sample data only and refuses to run with `NODE_ENV=production`. Never point it at a production database.
Use `npm.cmd` in PowerShell if the execution policy blocks `npm.ps1`; `START.bat` runs through Command Prompt.

## Environment configuration

The backend reads `.env` beside the active `backend/` folder; use `backend/.env.example` as the variable-name reference. If your private local environment file lives elsewhere, set `ZYLO_ENV_FILE` to its absolute path for the current shell instead of copying credentials into the repository. Render uses its private service environment and mounted secret files. Configure `JWT_SECRET` with a private random value of at least 32 characters. Leave `DATABASE_URL` empty for the local PGlite database, or set it to the authorized PostgreSQL connection URL. Never put database credentials, JWT secrets, or the Supabase service key in frontend files or commit `.env`.

Backend variables: `JWT_SECRET`, `NODE_ENV`, `PORT`, `TRUST_PROXY`, `FRONTEND_ORIGIN`, `DATABASE_URL`, optional `PGSSLROOTCERT`, `PGLITE_DIR`, and optional `ADMIN_EMAIL`/`ADMIN_PASSWORD` for local provisioning. If the PostgreSQL provider requires a custom CA, `PGSSLROOTCERT` must be an absolute path to its trusted PEM CA certificate; TLS verification remains enabled. Product-image storage additionally accepts server-only `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. The Vercel frontend build requires the public backend origin in `ZYLO_API_BASE_URL`; Render uses `FRONTEND_ORIGIN` for its HTTPS CORS allowlist.

## Production architecture

- Frontend: static HTML, CSS, and JavaScript; build with `npm.cmd run build` in PowerShell from `frontend/` (`npm run build` in Command Prompt). The build reads public `ZYLO_API_BASE_URL` and emits a `dist/` folder.
- Backend: Node.js/Express in `backend/`; PostgreSQL driver is `pg`/`pg.Pool`.
- Database: Supabase PostgreSQL through a server-side PostgreSQL connection URL. The project does not use Supabase's browser client. Database access and credentials stay on Render.
- Migrations: ordered SQL files in `backend/database/`; run the explicit checksum-tracked `npm run migrate` command in `backend/`. Production startup does not apply schema changes automatically.
- Authentication: bcrypt password hashes and one-day JWTs signed with private `JWT_SECRET`; browser calls use bearer tokens.
- Customer login and account creation use separate keyboard-accessible tabs on the shared account page.
- Hosting: `render.yaml` assumes the repository root is this project; `frontend/vercel.json` builds a static Vercel deployment from the `frontend/` root.

Read [docs/DEPLOYMENT_GUIDE.md](./docs/DEPLOYMENT_GUIDE.md), [docs/ENVIRONMENT_VARIABLES.md](./docs/ENVIRONMENT_VARIABLES.md), and [ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md](./ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md) before configuring external services. These describe the Render/Vercel origins, exact environment variable names, migration steps, and remaining external setup. There is no Vercel API proxy: the frontend calls Render directly, and Render CORS must allow the exact Vercel origin.

## Tests

Backend API and production CORS tests:

```powershell
Set-Location 'C:\path\to\ZYLO\zylo\backend'
npm.cmd test
```

Tests use PGlite and isolated production-configuration tests; they do not prove a live Supabase connection. For repeatable local tests, set `DATABASE_URL` to an empty value and point `PGLITE_DIR` to a new temporary directory before running `npm.cmd test` from PowerShell (`npm test` in Command Prompt).

The browser smoke test is `backend/tests/browser_smoke.py`; it expects a local server with the isolated admin fixture (`admin@test.local`) and uses a unique generated customer email. Its default origin is `http://localhost:3111`; set `ZYLO_BASE_URL` to use another local test port. Run it only against disposable test data. It requires Python Playwright and a Chromium browser.

## Screenshots

Captured on 2026-12-15 from the locally running app backed by disposable PGlite data. The screenshots contain only sample catalog data and blank forms; no order was placed:

| Screenshot | Coverage |
|---|---|
| [Home](./docs/submission-screenshots/home.png) | Homepage and featured collection |
| [Shop and filters](./docs/submission-screenshots/shop-search-filters.png) | Product discovery, search, and category controls |
| [Product detail](./docs/submission-screenshots/product-detail.png) | Product photo, pricing, stock, and purchase controls |
| [Cart and COD checkout](./docs/submission-screenshots/shopping-cart.png) | Sample cart, order summary, delivery form, Cash on Delivery |
| [Wishlist](./docs/submission-screenshots/wishlist.png) | Signed-in wishlist page |
| [Login tab](./docs/submission-screenshots/login-tab.png) | Login form in its separate account tab |
| [Create Account tab](./docs/submission-screenshots/create-account-tab.png) | Registration form in its separate account tab |
| [Admin dashboard](./docs/submission-screenshots/admin-dashboard.png) | Dashboard metrics and reports |

For a fuller presentation, capture order confirmation/history using a disposable test order, admin product/order management, and mobile layouts. Never include real customer information, credentials, or production data. The repository has an initial commit on `main`; production recovery still requires verifying the Supabase CA file and its Render path, then deploying the approved frontend fixes from an updated `main` branch, as described in [the deployment guide](./docs/DEPLOYMENT_GUIDE.md).

## Deployment status

Vercel and Render deployments are available at [the Vercel frontend](https://zylo-codealpha-frontend.vercel.app) and [the Render API](https://zylo-m9nq.onrender.com). Read-only checks on 2026-12-17 confirmed Render `/api/health` and `/api/categories` return HTTP 200, while `/api/settings` and product-list routes return HTTP 500 and `/api/capabilities` returns HTTP 404. Local changes implement the UUID-compatible production adapter and storefront error handling, but those changes are not yet deployed. No production migration or write operation was run. After the approved changes are pushed, verify Render and Vercel deployments and recheck the live storefront; do not treat the push itself as deployment success.
