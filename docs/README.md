# Labourly Documentation Index

Welcome to the documentation index for the **Labourly** monorepo (formerly `NammaCrew`).

---

## Repository Directory Structure

```text
Labourly/
├── .github/                  # CI workflows, Dependabot, PR & issue templates
├── admin/                    # React 19 + Vite web administration portal
│   ├── src/                  # Admin source components, views & Vitest tests (6 test files)
│   └── package.json          # Admin web dependencies & scripts
├── backend/                  # Spring Boot 3.5 + Java 21 modular monolith
│   ├── src/main/java/        # Domain modules (149 Java files)
│   ├── src/main/resources/   # Profiles & Flyway SQL migrations (V1–V33)
│   ├── src/test/java/        # Unit & Testcontainers integration tests (51 test files)
│   ├── pom.xml               # Maven build & Spotless formatting config
│   └── Dockerfile            # Production container image
├── deployment/               # Production runbook, Render blueprint & Docker Compose template
├── docs/                     # Architectural specs, ADRs, reports, evidence & archives
│   ├── archive/              # Archived HTML prototypes & glass UI design concepts
│   ├── artifacts/            # Sanitized infrastructure/Redis verification snapshots
│   ├── client/               # Client progress review documents
│   ├── reference/            # Design mockups, Crewza 16-screen spec & LGD location data
│   └── verification/         # Historical build/test logs, screenshots & npm audit JSONs
├── mobile/                   # Expo SDK 57 / React Native 0.86 Android & Web app
│   ├── assets/               # App icons, splash screens, banners & brand marks
│   ├── modules/              # Custom Android modules (labourly-audio, -google, -image-picker, -rtc)
│   ├── plugins/              # Expo config plugins
│   └── src/                  # App routes, API clients, UI, auth & Jest tests (55 test files)
├── patches/                  # Standalone bundling/test patches
├── scripts/                  # Local PowerShell validation & build helpers
├── compose.yaml              # Local Docker Compose setup (PostgreSQL/PostGIS, API)
├── CONTRIBUTING.md           # Contributor workflow & quality gates
├── SECURITY.md               # Security policy & vulnerability disclosure
└── README.md                 # Project overview & quick start
```

---

## Core Architecture & Engineering Guides

| Document | Description |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level system design, modular monolith boundaries, and mobile architecture |
| [API_DESIGN.md](API_DESIGN.md) | RESTful API specifications, endpoints, request/response models, and error handling |
| [DATABASE.md](DATABASE.md) | PostgreSQL / PostGIS schemas, migration invariants, and data integrity constraints |
| [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) | Complete local development guide for Backend, Mobile, and Admin |
| [LABOURLY_STARTUP_WORKFLOW.md](LABOURLY_STARTUP_WORKFLOW.md) | Startup & local environment workflow notes |
| [CLIENT_DEMO_GUIDE.md](CLIENT_DEMO_GUIDE.md) | Interactive demo walkthrough for client presentations |
| [DIRECTORY_STRUCTURE.txt](DIRECTORY_STRUCTURE.txt) | Historical machine-readable snapshot of repository layout |

---

## Phases, Milestones & Governance

- **Phase Reports:** [PHASE_1_REPORT.md](PHASE_1_REPORT.md), [PHASE_2_REPORT.md](PHASE_2_REPORT.md), [PHASE_2_VALIDATION_MATRIX.md](PHASE_2_VALIDATION_MATRIX.md), [PHASE_3_REPORT.md](PHASE_3_REPORT.md), [PHASE_4_REPORT.md](PHASE_4_REPORT.md)
- **Phase 4 Deep-Dives:** [PHASE_4_BACKEND_ACTIVATION.md](PHASE_4_BACKEND_ACTIVATION.md), [PHASE_4_DEPENDENCY_SECURITY_REVIEW.md](PHASE_4_DEPENDENCY_SECURITY_REVIEW.md), [PHASE_4_FINAL_AUDIT.md](PHASE_4_FINAL_AUDIT.md), [PHASE_4_GEOGRAPHIC_CORRECTION.md](PHASE_4_GEOGRAPHIC_CORRECTION.md), [PHASE_4_MILESTONE_READINESS.md](PHASE_4_MILESTONE_READINESS.md), [PHASE_4_NATIVE_READINESS.md](PHASE_4_NATIVE_READINESS.md), [PHASE_4_NOTIFICATION_NATIVE_ACCEPTANCE.md](PHASE_4_NOTIFICATION_NATIVE_ACCEPTANCE.md)
- **Daily Reports:** [DAILY_REPORT_DAY_1.md](DAILY_REPORT_DAY_1.md), [DAILY_REPORT_DAY_2.md](DAILY_REPORT_DAY_2.md), [DAILY_REPORT_DAY_4.md](DAILY_REPORT_DAY_4.md)
- **Production & Deployment:** [../deployment/README.md](../deployment/README.md), [../deployment/PRODUCTION_LAUNCH_RUNBOOK.md](../deployment/PRODUCTION_LAUNCH_RUNBOOK.md), [../deployment/FREE_TIER_BOUNDARY.md](../deployment/FREE_TIER_BOUNDARY.md), [../deployment/PRIVACY_RETENTION_REVIEW.md](../deployment/PRIVACY_RETENTION_REVIEW.md)

---

## Architecture Decision Records & Auth / Reliability Notes

- [ADR_P1_6_PRODUCTION_OTP_ARCHITECTURE.md](ADR_P1_6_PRODUCTION_OTP_ARCHITECTURE.md) — Historical Redis-backed OTP architecture record (superseded on live path by `V33` Google-only auth)
- [LABOURLY_GOOGLE_SIGNIN_IMPLEMENTATION_20261102.md](LABOURLY_GOOGLE_SIGNIN_IMPLEMENTATION_20261102.md) & [LABOURLY_GOOGLE_LOGIN_AND_PRODUCTION_PLAN_20261102.md](LABOURLY_GOOGLE_LOGIN_AND_PRODUCTION_PLAN_20261102.md)
- [LABOURLY_MIGRATION_RISK_REGISTER.md](LABOURLY_MIGRATION_RISK_REGISTER.md)
- [LABOURLY_PUBLIC_RELEASE_GATE_20261029.md](LABOURLY_PUBLIC_RELEASE_GATE_20261029.md)
- [DEPENDENCY_REVIEW.md](DEPENDENCY_REVIEW.md)
- [LABOURLY_DESIGN_SYSTEM.md](LABOURLY_DESIGN_SYSTEM.md), [BLACK_GOLD_UI.md](BLACK_GOLD_UI.md), [WHITE_GLASS_UI.md](WHITE_GLASS_UI.md), [YELLOW_TEAL_GLASS_UI.md](YELLOW_TEAL_GLASS_UI.md), [UI_UX_REVIEW.md](UI_UX_REVIEW.md)
- [LOCATION_COVERAGE_IMPLEMENTATION.md](LOCATION_COVERAGE_IMPLEMENTATION.md), [LOCATION_AUTOFILL_STATUS.md](LOCATION_AUTOFILL_STATUS.md)

> Additional dated checkpoints, bug-fix logs, and triage notes remain directly in `docs/` to preserve existing historical links.

---

## Reference Assets & Archives

- **[reference/design-mockups/](reference/design-mockups/)** — Original mobile screen mockups and brand logo references
- **[reference/crewza/](reference/crewza/)** — Crewza 16-screen comparison specification
- **[reference/location/](reference/location/)** — Canonical LGD district/city datasets and [STATE_CROSSWALK.md](reference/location/STATE_CROSSWALK.md)
- **[archive/design-prototypes/](archive/design-prototypes/)** — Archived HTML prototypes, glass UI concept renders, and emulator snapshots (moved from root `output/`)
- **[verification/npm-audits/](verification/npm-audits/)** — Historical `npm audit` JSON exports (moved from `mobile/` and `admin/` roots)
- **[artifacts/](artifacts/)** — Sanitized container and Redis inspection snapshots
- **[client/](client/)** — Client progress review document
