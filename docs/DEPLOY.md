# Deploying Lumina Ultra

The app is one Node process (Express API + built React client). It needs a Postgres database and two environment variables. Nothing here costs money by itself; hosting and the database are what you choose and pay for.

## 1. What you need
- A Postgres database (any provider; a free tier is enough to start). Copy its connection string.
- A host that runs Node 20+ (Render, Railway, Fly.io, a VPS, or Replit). HTTPS is required: browsers only allow the camera on HTTPS.

## 2. Environment variables
| Name | Value |
|---|---|
| `DATABASE_URL` | the Postgres connection string from step 1 (a NEW database, not the one that leaked in the old `.env`) |
| `DATABASE_SSL` | optional: `require` for hosted databases that need TLS, `no-verify` for a self-signed certificate |
| `DATABASE_POOL_MAX` | optional: max connections (default 10) |
| `SESSION_SECRET` | required, 32+ characters, for example from `openssl rand -hex 32`. The server refuses to start without it |
| `NODE_ENV` | `production` |
| `ALLOW_REGISTRATION` | leave unset: the first account can always be created, after that registration is closed. Set to `true` only to let more people sign up |

Never commit these. `.env` is git-ignored; `.env.example` shows the names.

## 3. First run
```
npm install
npm run db:migrate   # applies migrations/ (creates users and user_data); safe to re-run
npm run build
npm start            # serves on $PORT (default 5000)
```
Open the site, choose "New clinic? Create an account", registration then closes by itself.

## 4. Check it works
- `GET /api/health` returns `{"ok":true,"database":true}`. If `database` is false, `DATABASE_URL` is not being read.
- Sign in, add a patient through the scanner or archive, reload the page, sign in on another device: the record is there.
- If a red "Changes are not saving" banner appears, the server cannot be reached or the database is down.

## 5. Before real patients
- Rotate the old database password; the old `.env` is still in git history.
- Back up the database (your provider's backups, plus the Settings > Export button).
- Keep the consent record: each saved capture stores when the clinician confirmed patient consent.
- The neural net was trained on synthetic images and is not validated on real photographs. Use the tool as a design and visualization aid, not for diagnosis.
- Snapshot images are stored inside the database as JPEG data. Fine for a small clinic; move to object storage before large scale.

## Static test build (GitHub Pages, no server)
`sh script/build-pages.sh` builds a client-only copy (no login, no server, no database, no env vars; cases stay in the browser only; no service worker; hash routes). It is for testing the camera and the analysis on a phone, not for patient records. Push the output folder to a `gh-pages` branch. The face model files come from jsdelivr and Google storage (public CDNs), the tooth models are in the build.

## Database layer (tested without a live database)
- Schema: `shared/schema.ts`. SQL migrations: `migrations/` (generate new ones with `npm run db:generate` after a schema change; commit them). Use `npm run db:migrate` (or `node dist/migrate.cjs` inside the production image) instead of `db:push`.
- `npm run test:db` applies the real migrations to an in-process Postgres (PGlite) and runs the real storage code: user create and unique name, per-user scoping, upsert, delete, cascade on user delete, env config, and a check that no credential is committed. This is not a test against your provider's Postgres version or network: run `/api/health` and a save-reload after the first real deploy.
- The session table is created by `connect-pg-simple` on first start (`createTableIfMissing`), so it is not in the migrations and is not covered by `test:db`.
- With no `DATABASE_URL` the server uses in-memory storage (data lost on restart; fine for local trials, not for patients). The static Pages build never uses a server or a database.
