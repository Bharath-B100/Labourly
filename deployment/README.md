# Labourly production setup — operator runbook

## Current boundary

A pilot environment is live for internal testing, **not** yet approved for public Google Play launch:

- **Backend API (Render free tier):** `https://labourly-api.onrender.com` (currently deploying from `codex/launch-fixes` — switch back to `main` after merging).
- **Database (Supabase PostgreSQL 17 + PostGIS):** Migrated through `V33`; runtime API connects with `SPRING_FLYWAY_ENABLED=false` using the least-privilege `labourly_app` role.
- **Media Storage (Supabase Storage):** Private `labourly-media` bucket accessed via REST API (`apikey` header only for `sb_secret_` keys).
- **Android Builds (Expo EAS):** Project `labourly-app/labourly`, package `in.nammacrew.mobile`, internal preview APKs distributed via EAS.
- **Monitoring:** UptimeRobot HTTP check targeting `https://labourly-api.onrender.com/actuator/health`.

Paid production upgrades, Play App Signing keystore management, TURN relay (`WEBRTC_TURN_URL`), push notifications (`EXPO_PUSH_ENABLED=false`), and automated account deletion remain open before public launch. See [PRODUCTION_LAUNCH_RUNBOOK.md](PRODUCTION_LAUNCH_RUNBOOK.md) for the step-by-step release checklist.

## Accounts owned by Labourly

1. Sign into the Google account owned by Labourly and create/select its Firebase project. Confirm the existing OAuth project first; do not scatter OAuth, Firebase and billing across unrelated projects unintentionally.
2. Register Android using the real package `in.nammacrew.mobile`, not the display name. Production OAuth must match the Play App Signing certificate. Debug and production certificates differ.
3. Link the Expo account owned by Labourly (`labourly-app`) to the EAS project. No invented IDs or service-account keys in Git.
4. Configure FCM v1 credentials securely in EAS or the selected direct FCM backend. Never put private keys in mobile code, Git, screenshots or chat.
5. For public production traffic, evaluate always-on hosting and managed PostgreSQL with PostGIS, encryption, access restrictions, backups/PITR, and a verified TLS certificate. Do not expose PostgreSQL publicly.

Account sign-in, MFA, provider terms and billing remain operator actions. Avoid enabling paid plans until costs and ownership are approved.

## Prepared hosting configuration

`backend/src/main/resources/application-production.yml` is opt-in. It requires DB connection/user/password, JWT secret, Google web client ID, and authenticated remote media storage; disables API documentation; enables graceful shutdown; validates the schema (`ddl-auto: validate`); and disables automatic migrations.

`deployment/compose.production.template.yaml` uses only a supplied prebuilt image, binds the API to loopback, drops Linux capabilities and uses a read-only filesystem. Supply an immutable reviewed image digest; the template's variable name/message is not cryptographic enforcement.

Put a managed HTTPS ingress or reverse proxy in front of port 8080 (handled by Render on the pilot service). Configure certificate renewal, rate limits, body-size limits and timeouts. Ensure direct backend access is private. Forwarded-header trust must be restricted to that ingress rather than trusted from arbitrary clients.

The production configuration guard rejects combined dev/test/production profiles, missing required settings, default database passwords, unverified PostgreSQL TLS, local container media storage, and public OpenAPI exposure. JWT strength validation remains in `JwtTokenProvider`. These guards do not replace secret management, vulnerability scanning or penetration testing.

## Migration and rollback

- Never point test commands at the normal or production database.
- Back up the target database consistently and restore it into a separate environment before applying breaking changes.
- Apply Flyway migrations (`V1`–`V33`+) via a controlled administrative release job (not the `labourly_app` runtime account). Do not use Flyway clean.
- After adding tables or sequences, grant only `SELECT, INSERT, UPDATE, DELETE` (and `USAGE, SELECT` on sequences) to `labourly_app`.
- Validate applied checksums and constraints before starting the API.
- Keep the previous compatible image. Database rollback is forward-fix by default; Google users with null OTP phone cannot run safely under old `NOT NULL` assumptions.

## Backups and monitoring (still to complete and prove)

Use managed encrypted backups/PITR where available, with off-host copies, restricted access and defined retention. Establish recovery-time and recovery-point targets with the owner, then perform a timed restore rehearsal. Merely scheduling backup is not evidence of recoverability.

Monitor health, latency, error rates, database capacity, background job lag, push delivery failures and certificate expiry. Keep logs free of tokens, OTPs, message bodies, private request details and precise location. Configure an actual alert destination and test it.

## Push implementation & real-time calling notes

- Push notifications remain disabled (`EXPO_PUSH_ENABLED=false`) until Firebase/FCM v1 credentials and end-to-end physical-device foreground/background/terminated/lock-screen delivery are verified. Never attach cancellation reasons or chat message contents to lock-screen alerts by default.
- WebRTC voice/video calling currently uses STUN only (`WEBRTC_TURN_URL` is unset). Reliable calling across restrictive 4G/5G carrier NATs requires a managed TURN server.

## Support operation — simple initial process

An authorized ADMIN uses the admin Support page. Read open requests, save an `IN_REVIEW` response visible to the user, then resolve ordinary support requests after handling them. Review the queue regularly; no notification email or response SLA is currently implemented. `labourly.work@gmail.com` is the owner's fallback contact, not a promise that an email was sent automatically.

Deletion requests cannot be resolved by this UI/API until an actual erasure/retention workflow is implemented. Do not manually delete bookings to simulate completion. Assign a real support operator and define escalation for safety issues and booking disputes before launch.

## Release acceptance

Use a standalone signed AAB and Play internal testing before public rollout. Test without Metro, with production HTTPS, Google login, expired/revoked sessions, permission denial, manual locations, both marketplace roles, concurrent acceptance, both users seeing the same booking, cancellation, support, chat, voice notes, voice/video calls, and push. Test small screens, large fonts, TalkBack, slow/offline networks, reinstall and process recreation. Physical-device evidence is required; component tests are not a substitute.

Run complete backend/mobile/admin gates and a reliable dependency scan. Do not upload debug-signed builds or expose development OTP.
