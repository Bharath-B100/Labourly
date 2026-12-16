# Labourly Development Guide

Engineering workflow and quality-gate reference for the **Labourly** monorepo.

Labourly is a proprietary application solely created, owned, and maintained by **Bharath Raj B** (`NammaCrew` was its earlier internal development name). External pull requests or contributions are **not accepted** without prior written permission from the owner; see [LICENSE](LICENSE) for full terms.

## Repository Layout

| Path | Purpose |
| --- | --- |
| `backend/` | Spring Boot 3.5 + Java 21 modular monolith API & Flyway migrations (`V1`–`V33`) |
| `mobile/` | Expo SDK 57 / React Native 0.86 Android-first app & custom native modules |
| `admin/` | React 19 + Vite + TypeScript operations dashboard |
| `deployment/` | Production runbook, Render blueprint, and Docker Compose template |
| `docs/` | Architecture, API/DB specs, phase reports, ADRs, verification logs, and archived prototypes |
| `scripts/` | Local PowerShell helper scripts |
| `patches/` | Standalone dependency/test patches |

## Branching & Commits

- Target changes to `main` via short-lived feature or fix branches (for example `feat/...`, `fix/...`, `chore/...`, `docs/...`).
- Use **Conventional Commits** (`feat(mobile): ...`, `fix(media): ...`, `docs(repo): ...`, `chore(ci): ...`).
- Keep commits focused and avoid mixing unrelated formatting or generated build outputs with behavior changes.

## Local Quality Gates

Run the relevant checks before merging to `main` (see `.github/workflows/ci.yml`):

### Backend (`backend/`)
- Format check & unit tests (no Docker required):
  - Windows: `.\mvnw.cmd spotless:check test`
  - macOS/Linux: `./mvnw spotless:check test`
- Full verification including Testcontainers integration tests (requires Docker):
  - Windows: `.\mvnw.cmd verify`
  - macOS/Linux: `./mvnw -B -ntp verify`

### Mobile (`mobile/`)
```sh
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:dependencies
npx expo install --check
```

### Admin (`admin/`)
```sh
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

## Database Migrations

- Place new SQL migrations in `backend/src/main/resources/db/migration/` using the next sequential `V<N>__description.sql` version.
- Never edit an already-applied migration.
- Note any new tables or sequences that require least-privilege grants for the runtime PostgreSQL role (`labourly_app`) in production.

## Security & Secret Hygiene

- Never commit `.env` files, API keys, service-account JSONs, signing keystores (`.jks`/`.keystore`), APKs/AABs, or real user PII.
- Keep `mobile/package-lock.json` and `admin/package-lock.json` in sync with their `package.json` files so `npm ci` passes in CI and EAS Build.
- Report security issues privately following [SECURITY.md](SECURITY.md).
