# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Labourly, **do not open a public GitHub issue**, pull request, or discussion containing exploit details, tokens, logs, or user data.

Instead, report it privately to the repository owner:

- **Email:** `labourly.work@gmail.com`
- **Include:** Affected component (`backend`, `mobile`, `admin`, or `deployment`), reproduction steps, potential impact, and any suggested fix.

Please allow reasonable time for triage and remediation before public disclosure.

## Scope & Security Practices

This repository enforces:

- **Fail-closed production configuration** (`ProductionConfigurationGuard`) requiring HTTPS/TLS, verified database SSL, JWT secret strength, Google Web Client ID, and durable remote media storage.
- **No secrets in Git:** `.env*`, keystores, certificates, APKs, and AABs are excluded via `.gitignore` and `.easignore`.
- **Least-privilege database runtime:** Production API runs with Flyway disabled against a restricted application database role rather than a superuser/owner role.
- **Private media & access control:** Sensitive uploads (`REQUIREMENT`, `KYC_DOCUMENT`, `DISPUTE_EVIDENCE`, `VOICE_NOTE`, `CHAT_IMAGE`) enforce object-level authorization and `nosniff` / sandbox headers.
- **CI quality & dependency checks:** Automated GitHub Actions checks run TypeScript, lint, format, unit/integration tests, and `npm audit --audit-level=high` (when registry access is available).

## Operational Notes

- Credential rotation, cloud IAM, webhook secrets, TLS certificates, and Play App Signing keys are managed outside this repository by the project owner.
- See [deployment/PRODUCTION_LAUNCH_RUNBOOK.md](deployment/PRODUCTION_LAUNCH_RUNBOOK.md) for current launch and security gates before public release.
