# Labourly Production Launch Runbook

## 1. Database & Migrations (PostgreSQL + PostGIS)
1. Provision a PostgreSQL 16 + PostGIS database (Supabase, Neon, or Render Managed Postgres).
2. Enable `postgis` and `pgcrypto` extensions (`CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pgcrypto;`).
3. The repository currently contains migrations through `V33`. Review the complete migration chain and compare it with the target database's `flyway_schema_history`; apply only missing reviewed migrations through a controlled release job using the migration/admin role (not the least-privilege runtime DB user). Never assume a new database or an existing database is at a particular version. The production profile keeps `spring.flyway.enabled=false`. Confirm the target identity and a verified backup before migrating (for example, using `flyway/flyway:11.7.2` in Docker against port `5432` with `sslmode=verify-full` or `require`, and grant `SELECT, INSERT, UPDATE, DELETE` on newly created application tables — plus `USAGE, SELECT ON SEQUENCE public.chat_call_signals_id_seq` for `V30` — to the least-privilege runtime role, never granting access to `flyway_schema_history`).
4. Enable automated daily backups and point-in-time recovery.

## 2. Backend & Admin Deployment
- Import `deployment/render.yaml` on Render (or deploy `backend/Dockerfile` + `admin/dist` on Railway/Vercel).
- Set required environment variables:
  - `JWT_SECRET` (Base64-encoded output of a cryptographically secure random 32-byte key, for example `openssl rand -base64 32`)
  - `GOOGLE_WEB_CLIENT_ID`
  - `CORS_ALLOWED_ORIGINS=https://<your-admin-domain>`
  - **Push Notifications**: keep `EXPO_PUSH_ENABLED=false` until device-token registration, logout cleanup, Expo credentials, delivery handling, privacy review and physical-device delivery tests are complete. The default must remain off.
  - **Private, durable Media Storage (required before production)**: set `NAMMACREW_MEDIA_STORAGE=s3`, an authenticated HTTPS object endpoint in `NAMMACREW_MEDIA_S3_BASE_URL`, and a secret token in `NAMMACREW_MEDIA_S3_TOKEN`. The adapter sends `PUT` and `GET` requests to `<base-url>/<uuid>.<extension>` with a bearer token. The production profile rejects local container storage because it is not durable. Use a private bucket, enable provider-side encryption and backups/retention, and do not put credentials in the endpoint URL. Before switching an existing deployment, copy its media objects and verify them before changing the stored paths; do not delete the originals until recovery is confirmed.
  - **KYC / Razorpay**: do not activate from this template. Provider, legal, operational and end-to-end acceptance work is still required. Keep payout routing off and never enter credentials until the owner explicitly approves a tested provider setup.

## 3. Native Mobile Store Build (EAS)
1. Confirm the exact Expo SDK package versions, app identifiers, signing ownership and OAuth SHA fingerprints for the production signing certificate.
2. Keep background push disabled until its provider credentials, permission flow and real-device delivery behavior have passed review. Do not add dependencies during release setup without a scoped compatibility review.
3. Build signed production `.aab` for Google Play:
   ```bash
   cd mobile
   npx eas build --platform android --profile production
   ```

## 4. Google Play Console Store Listing URLs
- **Privacy Policy URL**: `https://<api-domain>/legal/privacy.html`
- **Terms of Service URL**: `https://<api-domain>/legal/terms.html`
- **Account Deletion URL**: `https://<api-domain>/legal/delete-account.html`
- **Health Check Endpoint**: `https://<api-domain>/actuator/health`
- **App Config / Force Update Endpoint**: `https://<api-domain>/api/v1/app/config`
