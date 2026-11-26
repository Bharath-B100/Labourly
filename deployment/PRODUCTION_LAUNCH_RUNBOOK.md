# Labourly Production Launch Runbook

## 1. Database & Migrations (PostgreSQL + PostGIS)
1. Provision a PostgreSQL 16 + PostGIS database (Supabase, Neon, or Render Managed Postgres).
2. Enable `postgis` and `pgcrypto` extensions (`CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pgcrypto;`).
3. Run Flyway migrations `V1` through `V23` against production (note `application-production.yml` keeps `spring.flyway.enabled=false` for controlled release runs):
   ```bash
   DB_URL="jdbc:postgresql://<host>:5432/<db>?sslmode=require" \
   DB_USERNAME="<user>" DB_PASSWORD="<pass>" \
   ./mvnw -f backend/pom.xml flyway:migrate
   ```
4. Enable automated daily backups and point-in-time recovery.

## 2. Backend & Admin Deployment
- Import `deployment/render.yaml` on Render (or deploy `backend/Dockerfile` + `admin/dist` on Railway/Vercel).
- Set required environment variables:
  - `JWT_SECRET` (64+ random hex chars)
  - `GOOGLE_WEB_CLIENT_ID`
  - `CORS_ALLOWED_ORIGINS=https://<your-admin-domain>`
  - **Live SMS OTP**: Set `OTP_PROVIDER=msg91` + `MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID` (or `OTP_PROVIDER=fast2sms` + `FAST2SMS_API_KEY`)
  - **Push Notifications**: `EXPO_PUSH_ENABLED=true`
  - **S3 / Cloudflare R2 Media (optional when scaling)**: `NAMMACREW_MEDIA_STORAGE=s3`, `NAMMACREW_MEDIA_S3_BASE_URL`, `NAMMACREW_MEDIA_S3_TOKEN`
  - **Phase-2 KYC / Razorpay (optional)**: `KYC_PROVIDER`, `KYC_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`

## 3. Native Mobile Store Build (EAS)
1. Link Firebase `google-services.json` in Expo/EAS for Android FCM push notifications.
2. When online, install optional store-only packages if building standalone binaries:
   ```bash
   cd mobile
   npx expo install expo-image-picker expo-notifications expo-av @react-native-async-storage/async-storage @sentry/react-native
   ```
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
