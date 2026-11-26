# Database design

The executable schema is `backend/src/main/resources/db/migration/V1__initial_schema.sql`; booking safeguards are in `V2__booking_invariants.sql`. Never edit an applied migration in a shared environment; add a new version.

| Table                    | Key and relationship                        | Purpose                                           |
| ------------------------ | ------------------------------------------- | ------------------------------------------------- |
| users                    | UUID PK; unique E.164 phone                 | Identity lifecycle; no password or document store |
| roles / user_roles       | role code; composite user + role PK         | Multiple roles per account                        |
| customer_profiles        | user FK/PK                                  | Customer type and optional organization           |
| worker_profiles          | user FK/PK                                  | Experience and biography                          |
| labour_categories        | UUID PK; unique code                        | Controlled skill taxonomy                         |
| worker_skills            | composite worker + category PK              | Many-to-many skills                               |
| worker_service_locations | UUID PK; worker FK                          | Region and optional geographic coverage           |
| worker_availability      | UUID PK; worker FK                          | Nonoverlapping available/unavailable intervals    |
| worker_teams             | UUID PK; owner FK                           | Team identity                                     |
| team_memberships         | composite team + worker PK                  | Team membership                                   |
| labour_requirements      | UUID PK; customer/category FKs              | Work scope, site, dates and headcount             |
| booking_requests         | UUID PK; requirement FK; worker XOR team FK | Request directed to one worker or team            |
| bookings                 | UUID PK; unique request FK                  | Fixed interval and lifecycle, optimistic version  |
| booking_workers          | composite booking + worker PK               | Individual assignment snapshot and reservations   |
| worker_verifications     | UUID PK; worker/reviewer FKs                | Synthetic review metadata only                    |

Every table records `created_at` and `updated_at`; triggers maintain updates. Foreign keys restrict deletion rather than cascading away booking history. Important FK, search, review-queue and status/time indexes are supplied. GiST indexes support spatial lookups, availability conflicts and booking exclusion. Phone strings are not numbers. Monetary rules are deliberately absent until pricing is decided.

## Booking transitions

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> CONFIRMED
    PENDING --> CANCELLED
    CONFIRMED --> IN_PROGRESS
    CONFIRMED --> CANCELLED
    IN_PROGRESS --> COMPLETED
    CANCELLED --> [*]
    COMPLETED --> [*]
```

Booking requests have separate states: PENDING → ACCEPTED / REJECTED / WITHDRAWN / EXPIRED. Request workflow endpoints are not implemented; those request transitions are a contract for the next phase. Confirmation requires an accepted request and at least one assigned worker. Bookings must begin pending. SQL and Java both enforce booking transitions; terminal bookings cannot reopen. Time and request identity are immutable; rescheduling means cancel and rebook. Cancellation after work begins needs a separate business-approved dispute/termination design.

## Double-booking safeguards

Intervals are half-open `[start,end)`, so one job may begin at the exact end of another. End must be later than start. `booking_workers` expands teams into individual workers. Assignment inserts require the requested worker or a member of the requested team. The roster becomes immutable after pending; later team membership edits do not rewrite booked worker history.

The service locks the booking row and flushes inside a transaction. Database triggers lock the parent for roster edits and derive worker reservation fields from the parent. Updating booking status synchronizes reservations atomically. A partial GiST exclusion constraint rejects overlapping reserved intervals for the same worker, including competing transactions and different teams. Cancelling releases reservations; completed bookings retain historical reservations. Direct attempts to clear `reserved` are overwritten by the trigger. Any conflict rolls back the entire confirmation and maps to HTTP 409 if exposed through a future controller.

Testcontainers tests cover overlap, adjacent intervals, cancellation, immutable rosters, derived-field tampering and concurrent confirmation. Local execution status is recorded in the phase report. Never infer successful migration from static SQL inspection.

## Remaining domain enforcement

Availability is declarative in Phase 1, not a prerequisite for confirmation. Future application services must enforce active accounts, profile/role consistency, verified skills, availability, request ownership, sufficient headcount, requirement dates, review authorization and customer cancellation policy. No booking HTTP endpoint is exposed until those checks exist. Add idempotency keys before accepting network retries for booking creation. Teams require a defined membership-consent policy. Real identity verification requires a separate privacy and retention design.

Phase 1 migrations seed three role codes; Phase 2 additionally seeds the initial trades and trade skills. Integration tests insert and remove synthetic people in a disposable database; no realistic identity documents or payments are used.

## Phase 2 authentication and onboarding (V4 → V5)

V1–V4 checksums are preserved (verification/phase2-migration-checksums-20260930.json). V4 introduces OTP challenges, refresh credentials, onboarding state and initial profile fields. V5 is a forward security/completeness correction; never rewrite applied migrations.

| Table/change | Enforced relationship or rule |
| --- | --- |
| otp_challenges | E.164 phone; attempts between zero and maximum; maximum 1–10; expiry after creation; updated timestamp trigger |
| auth_sessions | User FK; fixed expiry; revocation; unique session/user pair; user index; timestamps |
| refresh_tokens | Hash only, unique lookup; composite session/user FK; expiry check; session index; update trigger |
| onboarding_drafts | One per user; CUSTOMER/WORKER role; step 0–3; JSON object; timestamps and update trigger |
| customer_profiles | Nine customer types including OTHER; structured location JSON object |
| worker_profiles | Optional HTTPS photo URL validated by service; primary trade FK; availability enum; conditional team fields |
| trade_skills | Backend-managed skills; unique code and skill/trade pair; active flag and timestamps |
| worker_subskills | Composite FKs enforce skill belongs to trade and worker has that trade |

V4 refresh credentials are revoked during V5 migration; reauthentication is required. Existing profile values become resumable drafts. Earlier completion flags did not certify the new required fields, so existing CUSTOMER/WORKER accounts return to IN_PROGRESS step 0. No booking records are removed. The schema permits legacy TEAM rows with both team fields absent; the profile service requires them before new completion. Team onboarding metadata is not a team-membership workflow.

The service persists the full draft and step transactionally. Completion validates prior fields/review, saves profile/location/skill relationships, and marks the user COMPLETED. Phone advisory locks protect OTP issuance/verification; session row locks serialize refresh rotation and replay revocation. Refresh failures that revoke a family and incorrect OTP attempts commit their security state.

MigrationIT tests empty V1–V4 then V5, and upgrades a synthetic V3 database through V4/V5 while retaining its user. AuthenticationIT exercises real PostgreSQL persistence. FoundationIT retains booking overlap and repeated concurrent-confirmation checks. Current execution results, rather than schema presence, determine status in PHASE_2_REPORT.md.


## Phase 4 (V7–V9)

V7 adds quotations and quotation-originated bookings; V8 adds cancellation audit columns. V9 is a forward correction preserving V1–V8: one accepted quote per requirement, one booking per quote, positive amount/duration/note bounds, immutable finalized quote data and booking commercial terms, and complete/immutable cancellation audit values. Existing Phase 1 booking transitions and worker overlap exclusion remain active. Service cancellation is restricted to CONFIRMED bookings with a reason; the existing status trigger releases reservations.

Integration tests use disposable PostGIS databases. Cleanup truncates synthetic users and dependent tables without disabling triggers or session_replication_role. Unexpected SQL exceptions in concurrency tests are failures, not accepted losing outcomes. Before applying V9 to a non-disposable database, inspect any historical zero-price quotes, duplicate accepted quotes/bookings or incomplete cancellation audit values: constraints intentionally reject invalid legacy data instead of silently rewriting it.

## Phase 1 Wage Guarantee & Double-Entry Ledger (V24)

V24 adds integer-paise (`BIGINT`) wage-protection contracts and an append-only double-entry ledger (never modifying V1–V23 triggers or `bookings.amount` immutability):

- **Policies & Payout Accounts:** `platform_fee_policies` (`800` bps / `8%` first booking vs `300` bps / `3%` repeat customer–worker pair, configurable `DEDUCT_FROM_GROSS` / `ADD_ON_CUSTOMER`, `24h` auto-release SLA), `cancellation_policies` (`>=24h` 100% refund; `<24h` 75% refund / 25% compensation), `worker_payout_accounts` (masked UPI & Razorpay Route Linked Account ID only — never raw credentials).
- **Contracts & SQL State Machine:** `booking_payment_contracts` (`PENDING -> HELD -> PARTIALLY_RELEASED -> RELEASED`, plus `DISPUTED`, `REFUNDED`, `FAILED`) guarded by `guard_booking_payment_contract_transition` trigger and balance invariant `released_gross_paise + refunded_paise <= customer_payable_paise`.
- **Append-Only Double-Entry Ledger:** `ledger_accounts` (`GATEWAY_CLEARING`, `BOOKING_ESCROW`, `WORKER_PAYABLE`, `PLATFORM_FEE`, `REFUND_CLEARING`, `CREW_SPLIT_CLEARING`), `ledger_transactions` (unique `idempotency_key`), `ledger_entries`. `BEFORE UPDATE OR DELETE` triggers forbid mutation, and a deferred constraint trigger (`ledger_entries_balanced_tx`) enforces `SUM(DEBIT) == SUM(CREDIT)` on every committed transaction.
- **Gateway, Audit & Reconciliation:** `payments`, `payout_transfers` (partial unique per `attendance_log_id`), `gateway_webhook_events` (deduplicated on `event_id`), `admin_payment_audit_logs` (immutable), `reconciliation_runs`, and `reconciliation_mismatches`.
- **Feature Flag Safety:** Controlled by `FEATURE_WAGE_GUARANTEE` (default `false`). When `false`, quote acceptance retains legacy instant booking confirmation; when `true`, checkout holds via Razorpay Route until attendance/completion release or automatic `23P01` conflict refund. Rollback guide: `backend/src/main/resources/db/rollback/R24__wage_guarantee_ledger.sql`.

## Phase 2 Disputes & Rework Guarantee (V25)

V25 adds structured post-booking issue resolution and rework protection (feature-flagged via `FEATURE_DISPUTES=false` default):

- **Media Extension & Contract Resume:** Widens `media_assets.entity_type` check constraint to include `'DISPUTE_EVIDENCE'`, and updates `guard_payment_contract_state()` via `CREATE OR REPLACE FUNCTION` so an admin-approved `REWORK_AGREED` decision can resume a `DISPUTED` unreleased contract back to `HELD` cleanly.
- **Policies & Disputes (`dispute_policies`, `booking_disputes`):** Enforces one dispute per booking within a configurable `7`-day post-completion window, stores integer paise outcomes (`worker_release_paise`, `customer_refund_paise`), tracks SLA deadlines (`sla_respond_by` `24h`, `sla_resolve_by` `48h`), and enforces `OPEN -> WORKER_RESPONDED -> UNDER_REVIEW -> RESOLVED` via `guard_booking_disputes_status`.
- **Evidence & Abuse Prevention (`dispute_evidence`, `user_abuse_flags`):** Stores customer/worker site photo evidence and tracks rolling `90`-day dispute caps (`FREQUENT_DISPUTES`, `NON_RESPONSE`, `FRIVOLOUS_CLAIM`, `DISPUTE_BLOCK`). Opening a dispute acquires the Phase 1 `booking_payment_contracts FOR UPDATE` row lock before freezing held funds (`-> DISPUTED`) so concurrent attendance auto-release sweeps cannot pay out. Rollback guide: `backend/src/main/resources/db/rollback/R25__disputes_and_rework.sql`.

## Phase 3 Work Passport (V26)

V26 adds a deterministic, tamper-resistant Verified Work Passport (`FEATURE_WORK_PASSPORT=false` default; `FEATURE_FINANCIAL_EXPORT=false` default):

- **`passport_badge_rules`:** Configurable badge tiers (`STARTER`, `BRONZE`, `SILVER`, `GOLD`) evaluated on `verified_days`, `completion_rate_bps`, `repeat_customer_count`, `avg_rating`, and `kyc_approved`.
- **`worker_passport_settings`:** Per-worker privacy controls (`share_enabled`, `show_earnings` default `false`, `show_ratings`, `show_district`, `financial_export_consent` default `false`, `public_slug`).
- **`worker_passport_snapshots`:** System-owned materialized summary recomputed strictly from `bookings`, `booking_attendance_logs`, `booking_lifecycle_confirmations`, `booking_reviews`, `payout_transfers`, and `worker_verifications` (never editable directly via API). Used to boost verified workers in search ranking when `FEATURE_WORK_PASSPORT=true`. Rollback guide: `backend/src/main/resources/db/rollback/R26__work_passport.sql`.

## Phase 4 Repeat Booking ("My Crew", V27)

V27 adds repeat-hiring tracking & deduplicated 90-day rehire nudges (feature-flagged behind `FEATURE_MY_CREW=false` default):

- **`customer_nudge_preferences`:** Stores per-customer `rehire_nudges_opt_out` flag.
- **`rehire_nudges`:** Records idle-pair reminders (`UNIQUE (customer_id, worker_id, last_booking_id, nudge_type)`) so `CrewNudgeScheduler` never spams the same customer–worker booking pair twice, and automatically marks active nudges dismissed on 1-tap rehire. Rollback guide: `backend/src/main/resources/db/rollback/R27__repeat_work_my_crew.sql`.

## Phase 5 Crew Leads / Mestri Accounts & Reschedule Linkage (V28)

V28 adds first-class Crew Lead (Mestri) teams with transparent wage splitting and fixes booking rescheduling cleanly without violating `V7` immutability triggers (`FEATURE_CREW_LEAD=false` default):

- **`CREW_LEAD` Role & Team Consent (`roles`, `worker_teams`, `team_memberships`):** Expands `roles.code` to include `'CREW_LEAD'`. Adds explicit membership workflow columns (`status IN ('INVITED','ACTIVE','DECLINED','REMOVED')`, `role_label`, `default_split_bps`, `invited_by`, `responded_at`) so workers must explicitly accept before being included in Mestri bids.
- **Crew Quotations & Split Invariants (`quotations.team_id`, `quotation_member_splits`, `booking_workers`):** Crew quotes persist per-worker `split_bps`; `guard_booking_worker()` requires `ACTIVE` consented membership + split entry when `team_id IS NOT NULL`, and `guard_booking()` enforces `SUM(split_bps) == 10000` before `CONFIRMED`. Existing GiST exclusion constraint (`worker_no_overlapping_bookings`) blocks confirmation whenever *any* crew helper has a conflicting reservation.
- **Per-Member Attendance (`booking_attendance_logs.worker_id`):** Backfills historical logs from quotations/workers and replaces the 2-column unique constraint with `UNIQUE (booking_id, work_date, worker_id)` so each crew helper's attendance and Work Passport day credit is tracked independently.
- **Transparent Ledger Splits (`booking_payment_contracts.team_id`, `crew_ledger_splits`):** Append-only ledger split rows protected by `forbid_ledger_mutation()` link every Mestri `payout_transfers` / `CREW_SPLIT_CLEARING` entry to each worker's exact `gross_share_paise`, `fee_share_paise`, and `net_share_paise`.
- **Reschedule Linkage (`booking_reschedule_requests.resulting_booking_id`):** Preserves `V7` `starts_at`/`ends_at` immutability and legacy `bookings` columns by cancelling the prior `CONFIRMED` booking cleanly (`V9` audit) and linking the newly created booking in `booking_reschedule_requests`. Rollback guide: `backend/src/main/resources/db/rollback/R28__crew_leads_and_team_splits.sql`.

## Phase 5 Conditions & Phase 6 Voice / WhatsApp Preferences (V29)

V29 adds durable gateway refund retry tracking and Phase 6 communication preferences:

- **`PENDING_REFUND` Contract State & `gateway_refund_attempts`:** Extends `booking_payment_contracts.state` check and `guard_payment_contract_state()` trigger to support `PENDING_REFUND` (with target restoration states `REFUNDED`, `PARTIALLY_RELEASED`, `HELD`). When Razorpay refunds fail transiently across cancellation, conflict rollback, mutual reschedule, dispute settlement, or admin override, `gateway_refund_attempts` records a `PENDING` retry with exponential back-off (up to 10 attempts -> `FAILED_TERMINAL`) and surfaces unresolved `'REFUND'` rows in `reconciliation_mismatches`.
- **Voice & WhatsApp Communication Preferences (`user_communication_preferences`, `whatsapp_delivery_logs`):** Stores explicit per-user `whatsapp_opt_in` consent (default `false`) and `preferred_language` (`ta`, `en`, `kn`, `hi`), plus append-only WhatsApp dispatch logs without plaintext phone numbers, OTPs, or message bodies. Controlled by `FEATURE_VOICE_UX=false` and `FEATURE_WHATSAPP=false` defaults. Rollback guide: `backend/src/main/resources/db/rollback/R29__pending_refund_and_voice_whatsapp_prefs.sql`.





