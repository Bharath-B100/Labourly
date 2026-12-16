# Contributing to Labourly

Thank you for contributing to the Labourly monorepo (formerly `NammaCrew`).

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

- Target pull requests to `main`. Keep feature/fix branches short-lived (for example `feat/...`, `fix/...`, `chore/...`, `docs/...`).
- Use **Conventional Commits** (`feat(mobile): ...`, `fix(media): ...`, `docs(repo): ...`, `chore(ci): ...`).
- Keep commits focused and avoid mixing unrelated formatting or generated build outputs with behavior changes.

## Local Quality Gates

Run the relevant checks before opening a PR (see `.github/workflows/ci.yml`):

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
- Report vulnerabilities privately following [SECURITY.md](SECURITY.md).
