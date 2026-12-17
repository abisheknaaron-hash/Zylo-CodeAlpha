# Environment variables

Configure backend values in the ignored `backend/.env` for local work, or in the backend hosting provider's private environment settings. The checked-in `backend/.env.example` contains blank values/defaults only. Never copy real credentials into documentation, frontend code, screenshots, or Git.

The backend loads `.env` from its own directory. To select an already-existing local environment file outside the active checkout, set `ZYLO_ENV_FILE` to that absolute path before starting a backend command. For example, in PowerShell: `$env:ZYLO_ENV_FILE='C:\path\to\private\backend\.env'`. This selector is local-only; Render reads its service environment and mounted secret files. Do not copy secrets into the repository to work around differing checkout paths.

| Variable | Used by | Purpose and requirement |
|---|---|---|
| `JWT_SECRET` | Backend | Required; signs/verifies bearer JWTs and must contain at least 32 characters. Keep private. |
| `NODE_ENV` | Backend | `development` locally; `production` on Render. Production mode requires a database URL and HTTPS frontend origins and blocks sample setup. |
| `PORT` | Backend | HTTP port; defaults to `3000` locally. Render supplies its service port. |
| `TRUST_PROXY` | Backend | Non-negative integer proxy-hop count. Local default is `0`; the Render Blueprint sets `1` for the configured proxy topology. |
| `FRONTEND_ORIGIN` | Backend | Exact browser frontend origin(s); comma-separated only for explicitly trusted origins. Local template default is `http://localhost:3000`; production requires HTTPS origin(s) without paths. |
| `DATABASE_URL` | Backend | PostgreSQL connection URL consumed by `pg`. Leave blank locally to use PGlite; required in production. Keep private and use the database provider's TLS-enabled connection configuration. |
| `PGSSLROOTCERT` | Backend | Optional absolute path to a trusted PEM-encoded PostgreSQL CA certificate file. Use the CA certificate provided by the database provider when the platform's default trust store does not trust the database chain. TLS certificate verification remains enabled. |
| `PGLITE_DIR` | Backend local mode | Local embedded database directory; template uses `./.data`. Do not use for production. The directory is ignored. |
| `ADMIN_EMAIL` | Backend launch/setup or admin provisioning | Local first-run admin email or account identifier for the separate provisioning command. Treat as private operational data. |
| `ADMIN_PASSWORD` | Backend launch/setup or admin provisioning | Local first-run password or temporary provisioning secret. Keep private; remove the production value after provisioning. The dedicated `provision-admin` command requires 14–72 UTF-8 bytes. |
| `SUPABASE_URL` | Admin provisioning and backend image upload | HTTPS Supabase project URL. Required for production admin provisioning so the project identity can be checked against `DATABASE_URL`; also used for Storage-backed product images. Render declares it as `sync: false`, so configure it in the Render service environment. |
| `SUPABASE_SERVICE_KEY` | Backend image upload | Optional privileged Storage credential. Secret; never expose it to Vercel/browser code. |
| `ZYLO_API_BASE_URL` | Frontend build | Public HTTPS origin of the Render API, required by the Vercel production build. Set in Vercel build environment; use the origin only, without `/api` or a path. |

`JWT_EXPIRES_IN` and `CLIENT_ORIGIN` are **not** application configuration variables. Token lifetime is set by the backend, and CORS uses `FRONTEND_ORIGIN`. Do not set these obsolete names expecting them to change runtime behavior.

The local `backend/.env` is not documented here. Its contents must not be printed or committed. For deployments, set private values only in the relevant provider: database/JWT/admin/storage credentials in Render, and the public `ZYLO_API_BASE_URL` in Vercel.
