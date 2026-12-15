# Testing report

## Latest recorded verification

The results below are taken from the implementation verification recorded on 2026-12-15 and the later submission screenshot review. They are historical results, not tests run during this documentation-only review.

- **Backend regression suite:** `npm test` — 9/9 passed on a new temporary PGlite database. Coverage included API flow and production CORS/preflight tests, migration 006, cart missing-product response, and COD payment remaining pending through fulfillment and cancellation.
- **Browser acceptance:** previously passed against disposable local PGlite data for customer registration/login/profile, product browsing/search/detail, cart operations, COD checkout/order history, and admin dashboard/product/order management. This was not a live Supabase or hosted-service test.
- **Visual review for submission:** on 2026-12-15, the local app rendered the homepage, shop/search filters, product detail, cart/COD checkout form, wishlist, separate Login/Create Account tabs, and admin dashboard. This review placed no order and used a disposable database.
- **Frontend build:** `npm.cmd run build` passed on 2026-12-15 with a synthetic HTTPS API origin. The generated `frontend/dist/` output was removed after the check. This does not verify a hosted frontend or API.
- **JavaScript syntax/editor checks and prior production dependency audit:** previously reported as passed in `ZYLO_IMPLEMENTATION_REPORT.md`; not rerun in this documentation review.

## Not verified against production

- Supabase connectivity, production schema/migrations, or production data.
- Render/Vercel deployments, public URLs, hosted health checks, and production CORS.
- Live email delivery or persistent Supabase Storage uploads.
- A production order or production customer/admin workflow.

## Notes

- Tests that create or change data must use a new disposable PGlite directory, not `backend/.data/`.
- The browser smoke test requires its documented local admin fixture and Playwright/Chromium. Set `ZYLO_BASE_URL` if the test server is not at its default local origin.
- No live order was placed during the submission screenshot review. COD status assertions were verified in the earlier isolated test run.
- This report does not claim that tests were rerun as part of the current documentation review.

See [ZYLO_IMPLEMENTATION_REPORT.md](../ZYLO_IMPLEMENTATION_REPORT.md) for the implementation validation record and [ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md](../ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md) for deployment blockers.
