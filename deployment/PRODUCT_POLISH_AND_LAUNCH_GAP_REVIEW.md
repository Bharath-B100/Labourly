# Labourly product polish and launch gap review

**Review date:** 12 December 2026  
**Scope:** Source/configuration review and focused polish fixes. No emulator, production database, or live provider was used. This is not a production runtime certification.

## What I fixed in this pass

- Signup now describes the phone number as a booking contact number and explicitly says no verification code is sent. It no longer suggests the selected number has already been saved or verified.
- Customer, worker, onboarding, and settings screens no longer infer phone verification from a saved phone number. The profile badge now says “Phone not verified” unless a verified state is actually supplied.
- The worker profile share text says “Verified Worker” only when the backend verification status is `APPROVED`.
- Push delivery and Razorpay Route payout transfers now default off. The Render template also leaves Expo push disabled. These require deliberate setup and acceptance before activation.
- Old, unused presentation components no longer silently supply invented workers, notifications, projects, or a worker profile. They require caller data and show an empty state where applicable. The sample data now lives only in component tests.
- The old requirement-form prototype no longer pre-fills a real city, trade, worker count, or a date in 2025.
- The production runbook now references migrations through `V32` and warns against blindly enabling push or payment features.

## Module status from source review

| Module | Current source capability | Remaining before public use |
|---|---|---|
| Sign-in and sessions | Google sign-in and email/password paths connect to backend-issued sessions. Phone is a contact field, not SMS-verified. | Verify production OAuth clients against the final Play signing certificate and HTTPS API. Run clean-install, revoked-session, account-switch, and physical-device acceptance. |
| Onboarding and profiles | Customer and worker profiles, role routing, location fields, and profile editing are implemented. | Test every step with real accounts on small and large screens; confirm permission denial, GPS failure, and manual city/district fallback. GPS does not guarantee a verified district/city for every device result. |
| Worker discovery | API-backed discovery and filters exist; saved-worker routes are connected to backend data. | Validate location scope, filter semantics, stale results, empty states, and saved-worker persistence using customer/worker accounts in the deployed environment. |
| Requirements and quotations | Requirement, quote, and booking screens and API paths exist. | Complete two-account end-to-end acceptance for publish/edit/draft/retry, concurrent quote acceptance, notifications to both participants, cancellation, and recovery after network loss. |
| Booking lifecycle | Booking state and start/completion confirmation flows exist in code. | Verify both-party confirmation, cancellation/rescheduling races, older records, and actual user-visible status on two devices. Do not call this production-proven until a controlled integration and device run passes. |
| Chat and calls | In-app text chat and safety/reporting controls exist. Call signaling is present. | Delivery/retry and moderation operations need production acceptance. Reliable calls across carrier/Wi-Fi networks need configured TURN; the current STUN-only default cannot guarantee connectivity. Calls after backgrounding/termination need device testing. |
| Notifications | In-app notifications use backend data. Push-token and best-effort Expo dispatch code exists but is disabled by default in this change. | Build and test token registration, logout cleanup, invalid-token handling, foreground/background/terminated delivery, duplicate behavior, and privacy-safe lock-screen content before enabling. Best-effort dispatch is not a durable delivery guarantee. |
| Wallet and payments | The customer wallet UI is intentionally unavailable. Backend Razorpay-related code exists, but live keys and a reviewed checkout flow are not configured here. | Keep money collection and payout disabled until provider onboarding, webhook verification, refund/dispute operations, reconciliation, fee disclosure, and real end-to-end tests are approved. |
| Identity verification | Worker review status and admin review paths exist. | No external identity provider has been configured. Do not represent an account as identity-verified solely because a profile exists or a review was requested. |
| Support and deletion | Support requests can be submitted and an admin can respond. The app presents account-deletion request intake. | Assign an operator and response process. Actual erasure/anonymization, booking/dispute retention, backup expiry, and public deletion fulfillment still require a reviewed policy and implementation. |
| Admin | A React admin application and support workflows exist. | Test production admin authentication, role restrictions, CORS, support queue, audit logging, and account recovery with the actual hosted API. |
| Data and hosting | PostgreSQL/PostGIS migrations and production configuration are present. Production startup disables automatic Flyway migration. | Provision and identify the actual database, compare its Flyway history against `V1–V32`, apply reviewed migrations only, prove backup restoration, configure TLS/secrets/monitoring, and confirm the selected plan meets uptime and storage needs. Free service limits can interrupt public use; do not treat an expiring or sleeping test tier as dependable production. |
| Store release | Expo/EAS configuration and Android build paths exist. | Produce a standalone signed release build, test without Metro, verify Play listing/data-safety/legal URLs, complete Play internal testing, and test on physical devices. iOS distribution additionally requires Apple Developer enrollment and signing setup. |

## Highest-priority remaining work

1. **Production environment:** choose a reliable HTTPS API host and persistent PostgreSQL/PostGIS database; set secret ownership, backup/restore, monitoring, alerting, and migration procedure. Validate free-tier sleep, quota, retention, and backup limits before inviting public users.
2. **Release authentication:** check Google OAuth consent/publishing settings and production signing SHA fingerprints; verify registration and login on a clean install with the final application ID.
3. **User protection:** publish reviewed privacy/terms/deletion pages, define retention for bookings/disputes/messages, staff the support inbox, and complete store data-safety disclosures.
4. **Two-person marketplace acceptance:** test a customer and worker on separate devices from discovery through requirement, quotation, acceptance, booking, start/completion, cancellation, chat, and notifications. Include concurrency and offline recovery.
5. **Calls and notifications:** configure TURN and complete push-device lifecycle tests before advertising calls or guaranteed background alerts.
6. **Financial features:** keep payments off until Razorpay merchant/webhook/refund/reconciliation and payout operations are fully reviewed and tested.
7. **Release evidence:** run the full mobile/admin/backend checks, dependency/security review, accessibility and large-font pass, and signed standalone installation on representative Android devices. Record results from one consolidated run rather than combining reruns.

## Scope boundary

The changes here improve truthfulness and remove prototype defaults. They do not prove hosted backend availability, a production database migration, provider delivery, payment processing, legal compliance, or store approval. Those require the deployed systems, owner accounts, and external review.

## Verification performed

- Mobile TypeScript check: passed.
- Mobile ESLint: passed.
- Prettier check for changed mobile files: passed.
- Backend Spotless formatting check: passed.
- `git diff --check`: passed.
- Jest/mobile tests: not run in this pass. Existing focused test fixtures were updated to supply data explicitly.
- Emulator, hosted API, production database, and provider delivery: not exercised.
