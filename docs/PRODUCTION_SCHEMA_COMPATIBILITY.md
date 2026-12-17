# Production schema compatibility status

**Current live Render status (read-only, 2026-12-17):** `/api/health` is HTTP 200 with database connected and `/api/categories` is HTTP 200. `/api/settings` and product lists (`featured`, `new`, `best`) are HTTP 500; `/api/capabilities` is HTTP 404. Thus Render database connectivity is currently healthy, but the deployed application still has settings/catalog route failures. The production adapter described below is present and tested locally; it has not been deployed. Deployment and live post-deployment verification are pending.

Verified read-only on 2026-12-16 from the active `backend/` package. Environment-variable values were not printed. The local selector was set to the separate private file at `C:\Users\aaron\Desktop\ZYLO\backend\.env`; the active checkout's default `zylo\backend\.env` did not contain either variable during the check. The CA path resolved to the existing `zylo\backend\certs\prod-ca-2021.crt` file.

The trusted connection used host `aws-1-ap-southeast-1.pooler.supabase.com`. Windows DNS resolved that host, `zylo-m9nq.onrender.com`, `zylo-codealpha-frontend.vercel.app`, and `example.com`; TCP 443 to `1.1.1.1` succeeded. DNS attempted inside the restricted sandbox returned access denied, while the escalated read-only Windows DNS check resolved all names. The initial inspector attempt inside the sandbox failed `ENOTFOUND`; rerunning the inspector with authorized network access succeeded.

## Verified public tables and key columns

| Table | Key fields |
|---|---|
| `users` | `id uuid`, `name`, `email`, `password_hash`, nullable `phone`, `role`, `is_active`, timestamps |
| `categories` | `id uuid`, `name`, unique `slug`, nullable `description`, nullable `image_url`, `is_active`, timestamps |
| `products` | `id uuid`, nullable `category_id uuid`, `name`, unique `slug`, nullable `description`, `price numeric`, nullable `image_url`, `stock`, `is_active`, `is_featured`, timestamps |
| `cart_items` | `id uuid`, `user_id uuid`, `product_id uuid`, `quantity`, timestamps; unique user/product pair |
| `inventory_adjustments` | `id uuid`, `product_id uuid`, `quantity_change`, `reason`, nullable `actor_id uuid`, `created_at` |
| `orders` | `id uuid`, `user_id uuid`, unique `order_number`, status, COD `payment_method`, `payment_status`, subtotal/delivery/total, recipient and address snapshot fields, nullable delivery notes and idempotency key, timestamps |
| `order_items` | `id uuid`, `order_id uuid`, nullable `product_id uuid`, product name/price/quantity/line-total snapshots, `created_at` |
| `order_status_history` | `id uuid`, `order_id uuid`, nullable old status/actor/note, new status, `created_at` |
| `_zylo_migrations` | migration `name` primary key and `applied_at` |

All inspected primary IDs and corresponding relationships use UUIDs. Product/category foreign keys use `ON DELETE RESTRICT`; cart rows cascade from users; order items/history cascade from orders; order product references can become null. Orders permit only `PLACED`, `CONFIRMED`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`; payment method is COD and payment state is `PENDING`, `COLLECTED`, or `FAILED`.

The schema inspector only queried `information_schema.columns` and PostgreSQL constraint metadata. It did not query customer, product, or order rows, and performed no write or migration.

## Local implementation and unsupported structures

The production-only route adapter maps UUIDs to the verified tables while retaining the local integer/PGlite routes. It handles catalogue, search, categories, price/stock filters, supported sorts, details and current `image_url`; transactional cart/checkout, inventory adjustments and idempotency; customer order history/cancellation and profile/password; and admin product/category/order/report functions. Product/category deletion in admin is implemented as soft deactivation. A missing optional field is not represented as fabricated data; the existing API shape gets neutral values where required and the UI hides unavailable filter/review controls.

The production schema does not support saved addresses, wishlist, reviews, editable delivery settings, contact-message storage/inbox, newsletter subscriptions, password-reset tokens, brand/rating/discount filters, or a distinct “Out for Delivery” state. Those endpoints return explicit unavailable responses or the frontend shows a notice. Checkout retains the app's established free-delivery threshold of ₹999 and ₹79 fee; it is not editable in production until settings support is added. A single existing image URL works; multiple-image galleries do not require a new table for current behavior. Supabase Storage upload additionally requires server-side storage configuration.

`backend/database/proposals/production_optional_features.sql` is a separate additive proposal for the missing structures. It is outside the active migration folder scan. It was not executed. Review it before any future schema work; no production deployment or live checkout test was performed.

## Verification

- Read-only Supabase schema inspection: **passed** with CA verification enabled.
- Corrected production-mode API running locally against the configured Supabase database: **health, capabilities, categories, brands, settings, featured/default products, newest products, best sellers, and UUID product detail all returned HTTP 200**. The checks reported only status, row counts, and field names; product values were not printed. This is local adapter evidence, not evidence about the currently deployed code.
- Backend suite, isolated temporary PGlite: **14/14 passed**.
- Production UUID schema integration test: **passed** against an isolated schema fixture.
- Frontend static build: **passed**.
- Frontend JavaScript syntax: **11/11 files passed**.
- `git diff --check`: **passed**, with Git line-ending notices only.
- Current public deployment (read-only, 2026-12-17): Render health **200** with database connected, categories **200**, settings **500**, product lists **500**, and `/api/capabilities` **404**. The health result confirms current database connectivity; remaining errors are route compatibility in the deployed version. A prior synthetic UUID detail result is historical and does not change the current route status.
- Render private startup logs and runtime configuration were not inspected. The local adapter passed against the selected Supabase connection and verified schema, but the public endpoints demonstrate it is not active on the current deployment.
- No deployment, production data write, or migration was performed. Deployment and verification against the updated code remain pending; current live health alone does not establish storefront readiness.
