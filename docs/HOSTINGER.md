# Deploying Drillex on Hostinger

This is for Hostinger's managed Node.js hosting (Business or Cloud plans), deploying from GitHub. You run two Node.js apps from the same repository:

| App | Example address | Build command | Start command |
|---|---|---|---|
| API | `https://api.yourdomain.com` | `npm run build:api` | `npm run start:api` |
| Web | `https://app.yourdomain.com` | `npm run build:web` | `npm run start:web` |

Both apps use the branch `mysql-local` and the repository root as their directory.

The build scripts in `package.json` take care of the hosting's quirks:
- They install devDependencies even though Hostinger sets `NODE_ENV=production`.
- They build the shared package first.
- On the API, they apply database migrations and create the first admin.

hPanel's menu names change from time to time. If a label below doesn't match exactly, look for the closest one.

## 1. Database

1. In hPanel → **Databases → Management**, create a database and a user. Hostinger adds a prefix to both, for example `u123456789_drillex`.
2. Write down the database name, the user and the password.
3. Note the host: `localhost` when the app is on the same hosting account.

Hostinger runs **MariaDB**, not MySQL. The code supports it.

Build the connection string like this:

```
mysql://u123456789_drillex:PASSWORD@localhost:3306/u123456789_drillex
```

If the password contains special characters, URL-encode them: `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`. You can avoid this by choosing a password made only of letters and digits.

You don't need to import anything. The first API build creates every table, the roles and the permissions.

## 2. File storage

Uploaded photos, attachments and generated reports need a place that survives redeploys. Choose one option:

- **Recommended: S3-compatible storage.** Cloudflare R2 has a free tier.
  1. Create a bucket and an API token.
  2. Set `STORAGE_DRIVER=s3` and the `S3_*` variables.
- **Local disk:**
  1. Set `STORAGE_DRIVER=local`.
  2. Set `UPLOAD_DIR` to a folder **outside** the app folder, for example `/home/u123456789/drillex-uploads`. Create it first in File Manager.
  3. The API will log a warning that local storage isn't recommended. That's expected.

## 3. API app

1. In hPanel → **Websites → Add website → Node.js app**, connect GitHub, pick this repository and branch `mysql-local`. Attach it to `api.yourdomain.com`.
2. Set these build settings:
   - Node version **20 or 22**.
   - Root directory: the repository root.
   - Build command `npm run build:api`.
   - Start command `npm run start:api`. If hPanel asks for an entry file instead, use `apps/api/dist/src/main.js`.
3. Add the environment variables from [`infra/hostinger-api.env.example`](../infra/hostinger-api.env.example). The important ones:
   - `DATABASE_URL`: from step 1.
   - `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: two different random strings of at least 32 characters. The API won't start with short ones.
   - `TRUST_PROXY=1`: without it, all users share one login rate limit of 10 per minute.
   - `CORS_ORIGINS=https://app.yourdomain.com`: the web address, written exactly.
   - `PUBLIC_API_URL=https://api.yourdomain.com`.
   - `CRON_MODE=external` and `CRON_SECRET`: a random string (see step 5).
   - `ADMIN_PASSWORD` (at least 12 characters) and optionally `ADMIN_EMPLOYEE_ID` / `ADMIN_NAME`.
4. Deploy. The build log should end with `[create-admin] Created administrator ADM001`.
5. Check that `https://api.yourdomain.com/api/v1/health` returns `{"ok":true,...}`.
6. After your first login, **delete `ADMIN_PASSWORD`** from the variables. Later deploys never change an existing admin, but the password shouldn't stay stored there.

Don't run `db:seed` in production. It creates demo users that all share the password `Password123`.

## 4. Web app

1. Add a second Node.js app from the same repository and branch, attached to `app.yourdomain.com` (or your main domain).
2. Set these build settings:
   - Build command `npm run build:web`.
   - Start command `npm run start:web`. If hPanel asks for an entry file, use `apps/web/.next/standalone/apps/web/server.js`.
3. Add the environment variables from [`infra/hostinger-web.env.example`](../infra/hostinger-web.env.example):
   - `NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api/v1`. This is read **at build time**: if you change it, redeploy the web app.
   - `HOSTNAME=0.0.0.0`.
4. Deploy, open `https://app.yourdomain.com` and log in as `ADM001` with the admin password.

## 5. Scheduled jobs

Hostinger may stop an idle app, so the four scheduled jobs run from **hPanel → Advanced → Cron Jobs** instead of from inside the API. This requires `CRON_MODE=external` and `CRON_SECRET` from step 3.

Add one cron job per line below. Replace the secret and the domain.

| Schedule | Command |
|---|---|
| `0 6 * * *` | `curl -fsS -X POST -H "x-cron-secret: YOUR_SECRET" https://api.yourdomain.com/api/v1/cron/maintenance-reminders` |
| `0 7 * * 1` | `curl -fsS -X POST -H "x-cron-secret: YOUR_SECRET" https://api.yourdomain.com/api/v1/cron/weekly-digest` |
| `0 2 1 * *` | `curl -fsS -X POST -H "x-cron-secret: YOUR_SECRET" https://api.yourdomain.com/api/v1/cron/month-end-reports` |
| `0 3 * * *` | `curl -fsS -X POST -H "x-cron-secret: YOUR_SECRET" https://api.yourdomain.com/api/v1/cron/report-retention` |

Each call returns `202` straight away and the job runs in the background, so long runs aren't cut off by the request timeout. Every run is recorded in the audit log as a `ScheduledJob` entry.

## 6. Mobile app

The release build talks to the host set in [`apps/mobile/src/lib/api.ts`](../apps/mobile/src/lib/api.ts) (`RELEASE_HOST`), using plain `http://`. To point it at Hostinger:
1. Change it to `https://api.yourdomain.com/api/v1`.
2. Build and distribute a new app version.

## Updating

Push to `mysql-local` and redeploy both apps from hPanel, or turn on automatic deploys. The API build applies any new migrations itself.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Build fails with `pnpm: command not found` | Choose **pnpm** as the package manager in the app's build settings. The repository has a `pnpm-lock.yaml`. |
| Build fails with `Parameter 'x' implicitly has an 'any' type` | The build command isn't `npm run build:web` / `build:api`, so devDependencies were skipped. |
| API won't start: `Refusing to start: weak/missing secrets` | A `JWT_*` secret is missing or shorter than 32 characters. |
| Build fails at `prisma migrate deploy` with `P1001` / `P1000` | `DATABASE_URL` is wrong: check the host, user and database prefix, and the URL-encoding of the password. |
| Web loads but login says it can't reach the server | `NEXT_PUBLIC_API_URL` was wrong or missing at build time (fix it and redeploy the web app), or `CORS_ORIGINS` doesn't match the web address exactly. |
| `Too many requests` on login for everyone | `TRUST_PROXY=1` isn't set on the API. |
| Uploaded photos disappear after a redeploy | Local storage inside the app folder. Use S3, or an `UPLOAD_DIR` outside the app folder. |
| A cron call returns `404` | `CRON_SECRET` isn't set on the API, or the job name is misspelt. |
| A cron call returns `403` | The secret in the cron command doesn't match. |
