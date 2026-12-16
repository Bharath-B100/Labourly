# Labourly

> Formerly developed under the provisional name **NammaCrew**.

An India-first construction and skilled-trades workforce marketplace monorepo connecting customers with verified individual workers and crew teams — with privacy-first, zero phone-number sharing in-app chat, voice notes, and WebRTC voice/video calls.

**Current status:** Active pre-launch pilot on `codex/launch-fixes`. The production API, PostgreSQL/PostGIS database (`v33`), private media storage, and Android EAS preview APK builds are live for testing. Public Google Play launch gates (TURN relay, push notifications, automated account deletion, Play App Signing, and end-to-end physical-device verification) remain open — see [Deployment & Launch Gates](#deployment-status--known-limitations).

---

## Architecture

```mermaid
flowchart LR
  Mobile["Mobile App\n(Expo SDK 57 / Android & Web)"] -->|HTTPS + JWT / SSE| API["Backend API\n(Spring Boot 3.5 / Java 21)"]
  Admin["Admin Portal\n(React 19 / Vite)"] -->|HTTPS + JWT| API
  API -->|SQL / PostGIS\nFlyway V1-V33| DB[("PostgreSQL 17\n+ PostGIS")]
  API -->|REST apikey| Storage[("Supabase Storage\n(private bucket)")]
  Mobile <-->|STUN / WebRTC P2P\n(Signaling via API)| Mobile
```

## Key Capabilities

- **Authentication & Onboarding:** Google Sign-In (`V33` Google-only auth), JWT + refresh-token rotation with session revocation, role selection (Customer / Worker), and guided two-step worker onboarding (individual or team, profile photo upload, searchable trades/skills, experience, work location).
- **Location-Aware Discovery:** Canonical Indian cities/districts catalog (3,781 locations), GPS + manual city selection, distance-based matching, trade/availability filters, and saved workers / repeat-hire crews.
- **Jobs, Quotations & Bookings:** Requirement posting, worker opportunities, team/crew-lead splits, quotation negotiation, booking confirmations, reschedule/attendance logs, wage-guarantee ledger, work passport, and disputes/rework workflows.
- **Private In-App Communication:** Real-time booking chat (SSE with polling fallback), safety controls, job-site image attachments, AAC voice messages, and native Android WebRTC voice & video calling with zero phone-number sharing.
- **Operations Portal:** React admin shell for monitoring operations, support requests, KYC/moderation, and dispute handling.

## Repository Structure

```text
Labourly/
├── .github/                  # CI workflow, Dependabot, PR & issue templates
├── admin/                    # React 19 + Vite + TypeScript admin portal (6 test files)
├── backend/                  # Spring Boot 3.5 + Java 21 modular monolith (149 main files, 51 tests, 33 Flyway migrations)
├── deployment/               # Production runbook, Render blueprint, Docker Compose template
├── docs/                     # Architecture, API/DB specs, ADRs, phase reports, audits & archives
│   ├── archive/              # Archived HTML/glass UI design prototypes & screenshots
│   ├── artifacts/            # Sanitized infrastructure/Redis verification snapshots
│   ├── client/               # Client progress review documents
│   ├── reference/            # Design mockups, Crewza spec, LGD location datasets
│   └── verification/         # Historical verification logs, screenshots & npm audit JSONs
├── mobile/                   # Expo SDK 57 / React Native 0.86 app (55 Jest suites)
│   ├── modules/              # Custom Android native modules (labourly-audio, -google, -image-picker, -rtc)
│   ├── plugins/              # Expo config plugins
│   └── src/                  # Screens, API clients, auth, hooks, components & tests
├── patches/                  # Standalone bundling/test patches
├── scripts/                  # Local PowerShell helper scripts
├── compose.yaml              # Local PostgreSQL/PostGIS & backend Compose stack
├── CONTRIBUTING.md           # Workflow, commit rules & local quality gates
└── SECURITY.md               # Private vulnerability reporting & security controls
```

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Mobile** | Expo SDK 57, React Native 0.86, Expo Router, TypeScript 6, NativeWind, TanStack Query, Zustand, Zod |
| **Native Android Modules** | Kotlin, Expo Modules API, `io.github.webrtc-sdk:android` (`137.7151.05`), MediaRecorder/MediaPlayer |
| **Backend** | Java 21, Spring Boot 3.5, Spring Security, Spring Data JPA, Flyway, PostgreSQL 17 + PostGIS, Maven |
| **Admin** | React 19, Vite, TypeScript, Tailwind CSS, Vitest |
| **Infrastructure & CI** | Render (API), Supabase (Postgres + private Storage), Expo EAS Build, UptimeRobot, GitHub Actions |

## Quick Start

### Prerequisites

- **Java 21** (Maven Wrapper included in `backend/`)
- **Node.js 22+** and npm
- **Docker** (for local PostgreSQL/PostGIS and backend `*IT.java` Testcontainers tests)

### 1. Backend API (`backend/`)

```sh
cp .env.example .env
# Set a strong local database password in .env, then start DB + API:
docker compose --profile app up --build
```

- Health check: `http://localhost:8080/actuator/health`
- All other endpoints require authentication; OpenAPI/Swagger is disabled in production.

### 2. Mobile App (`mobile/`)

```sh
cd mobile
npm ci
cp .env.example .env
npm start
```

> Voice messages, Google native sign-in, image picking, and WebRTC calling use custom Android native modules under `mobile/modules/`, so they require a native development/preview build (not Expo Go).

### 3. Admin Portal (`admin/`)

```sh
cd admin
npm ci
cp .env.example .env
npm run dev
```

## Quality Gates & CI

GitHub Actions (`.github/workflows/ci.yml`) runs checks across all three projects on push and PR:

- **Backend (`backend/`):**
  - Unit tests & formatting (no Docker): `./mvnw spotless:check test` (Windows: `.\mvnw.cmd spotless:check test`)
  - Full suite including Testcontainers ITs (Docker required): `./mvnw -B -ntp verify`
- **Mobile (`mobile/`):**
  - `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run test:dependencies`, `npx expo install --check`, `npx expo export --platform android --platform web`
- **Admin (`admin/`):**
  - `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`

See [CONTRIBUTING.md](CONTRIBUTING.md) for full contributor workflow and migration conventions.

## Deployment Status & Known Limitations

| Component | Current State |
| --- | --- |
| **Backend API** | Live on Render (`https://labourly-api.onrender.com`, `production` profile, `SPRING_FLYWAY_ENABLED=false`) |
| **Database** | Supabase PostgreSQL 17 migrated through `V33`; runtime uses least-privilege `labourly_app` role |
| **Media Storage** | Private Supabase Storage bucket (`labourly-media`) via REST API (`apikey` header) |
| **Android Builds** | Expo EAS preview APK (`in.nammacrew.mobile`, project `labourly-app/labourly`) |
| **Health Monitoring** | UptimeRobot checking `/actuator/health` every 5 minutes |

**Open pre-launch items:**
- **Voice upload & WebRTC call fixes (`versionCode 9`)** are built for verification and pending end-to-end physical-device confirmation.
- **TURN relay (`WEBRTC_TURN_URL`)** is not yet configured (STUN-only; calls across strict 4G/5G carrier NATs may require TURN).
- **Push notifications (`EXPO_PUSH_ENABLED=false`)** are disabled; closed-app incoming call ringing is not active.
- **Account deletion workflow** (automated erasure/retention) is not yet implemented for Play Store policy compliance.
- **Free-tier hosting** may experience cold starts; production launch should move to always-on hosting and deploy from `main`.
- **License:** A root repository `LICENSE` has not yet been selected by the project owner (`mobile/LICENSE` is Expo's MIT template license).

## Documentation

| Document | Description |
| --- | --- |
| [docs/README.md](docs/README.md) | Complete documentation index (architecture, API, DB, phases, archives) |
| [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md) | Detailed local setup & environment variables |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture and module boundaries |
| [docs/API_DESIGN.md](docs/API_DESIGN.md) | REST API specifications and contracts |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema design, Flyway migrations & invariants |
| [deployment/README.md](deployment/README.md) | Operator deployment status and production setup notes |
| [deployment/PRODUCTION_LAUNCH_RUNBOOK.md](deployment/PRODUCTION_LAUNCH_RUNBOOK.md) | Step-by-step production launch & release checklist |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting policy & security controls |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Contributor guidelines & local quality gates |
