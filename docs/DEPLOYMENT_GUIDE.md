# Deployment guide

**Deployment status: not completed.** The files below describe the configured deployment approach; no live Supabase migration, Render deployment, or Vercel deployment is claimed.

## Local setup is not production deployment

For local development, use `START.bat` or the instructions in [INSTALLATION_GUIDE.md](./INSTALLATION_GUIDE.md). Local `backend/launch.js` initializes the local schema and sample catalog. Do not configure production credentials in a local shell and do not run `npm run setup` against production; the command is intentionally blocked when `NODE_ENV=production`.

## Configured hosting layout

- **Database:** Supabase PostgreSQL, accessed server-side by the backend through `pg`. The frontend does not use a Supabase browser client.
- **Backend:** Render Blueprint in the project-root `render.yaml`. It runs `cd backend && npm ci` and `cd backend && npm start`, sets production mode and trusted-proxy settings, generates `JWT_SECRET`, and declares `/api/health`.
- **Frontend:** Vercel static site with `frontend/` as the project root, using `frontend/vercel.json`. The build runs `npm run build`, outputs `dist/`, and requires `ZYLO_API_BASE_URL` to be set to the HTTPS Render API origin.

There is **no Vercel API proxy or rewrite** configured. The browser calls the Render API origin directly. Configure the Render `FRONTEND_ORIGIN` to the exact HTTPS Vercel site origin (comma-separated only for additional explicitly trusted origins); the API enforces this CORS allowlist in production. Set `ZYLO_API_BASE_URL` in Vercel, not in source files.

## Production rollout sequence

Only proceed with owner authorization and after confirming the intended Supabase project and a restorable backup.

1. In Supabase, select the intended PostgreSQL project, verify the application database role and backup, and retain connection credentials privately.
2. Create/import the Render Blueprint from the repository root using `render.yaml`. Set private `DATABASE_URL` and exact HTTPS `FRONTEND_ORIGIN`. Render generates `JWT_SECRET`. Configure optional `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` only if admins need persistent product-image uploads.
3. Review the existing schema and migration effects. From the Render service shell, run the explicit migration command only after target and backup verification:

   ```sh
   cd backend && npm run migrate
   ```

   Production startup does not apply migrations automatically. Do not run `npm run setup` in production.
4. If an admin must be provisioned, temporarily configure `ADMIN_EMAIL` and `ADMIN_PASSWORD` as Render secrets and run:

   ```sh
   cd backend && npm run provision-admin
   ```

   The provisioning command requires a password between 14 and 72 UTF-8 bytes. Remove `ADMIN_PASSWORD` from the service environment after successful provisioning.
5. In Vercel, import the same repository with Root Directory `frontend`, use the checked-in Vercel configuration, and set `ZYLO_API_BASE_URL` to the actual HTTPS Render service origin. Do not add a rewrite unless separately designed and tested.
6. Confirm the Vercel production origin is the exact Render `FRONTEND_ORIGIN` value, then redeploy the backend if the value changed.
7. Verify `/api/health`, catalog requests, allowed-origin CORS/preflight, authentication, and admin authorization on the deployed URLs. Run customer/order smoke tests only with an explicitly authorized test account and order.

## Configuration references

See [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) for variable names, scope, and secret handling, and [ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md](../ZYLO_PRODUCTION_DEPLOYMENT_REPORT.md) for the current blockers. Do not put database credentials, JWT secrets, or the Supabase service key in frontend code or commit them.
