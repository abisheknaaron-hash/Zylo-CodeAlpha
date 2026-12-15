# Local installation

## Requirements

- Node.js 20 or newer. The Render configuration pins Node.js 20.19.0; use Node.js 20+ locally for parity.
- npm, included with Node.js.

## Windows quick start

From the project root, run:

```bat
START.bat
```

The launcher installs backend dependencies, then runs `backend/launch.js`. On first run, it prompts for an admin email and password and writes a local `backend/.env` with a generated `JWT_SECRET`. The password prompt requires at least 10 characters and disallows spaces, quotes, and `#`. The launcher initializes the local schema and sample catalog and starts the app at `http://localhost:3000`.

The local database uses PGlite under `backend/.data/` when `DATABASE_URL` is empty. This directory is local application data and must not be committed.

## Manual PowerShell setup

PowerShell can block the `npm.ps1` shim under some execution policies; use `npm.cmd` in that case:

```powershell
Set-Location 'C:\path\to\ZYLO\zylo\backend'
npm.cmd ci
node launch.js
```

`launch.js` handles the first-run local environment prompt, sample setup, and server startup. For an existing configured installation, `npm.cmd start` starts only the API server. To explicitly run the local schema/sample setup, use `npm.cmd run setup` only after confirming that `DATABASE_URL` is empty or points to disposable local data.

## Environment

The backend reads `backend/.env`. See [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) and `backend/.env.example` for names and purpose. Keep actual credentials in the ignored `.env` file or a secret manager; do not commit them. Never point local sample setup at production.

## Verification commands

Backend API tests:

```powershell
Set-Location 'C:\path\to\ZYLO\zylo\backend'
npm.cmd test
```

Frontend static build (requires a public HTTPS API origin when building for Vercel):

```powershell
Set-Location 'C:\path\to\ZYLO\zylo\frontend'
$env:ZYLO_API_BASE_URL = 'https://your-render-service.example'
npm.cmd run build
```

The build output is `frontend/dist/` and is ignored by Git.

## Production is separate

Local setup is not production deployment. Production requires owner-configured Supabase PostgreSQL, Render and Vercel projects, private environment values, a reviewed backup/schema, and explicit migration execution. Follow [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md); do not use the local sample setup against production.
