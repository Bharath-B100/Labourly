## Summary

<!-- Describe what this PR changes and why. -->

## Area Changed

- [ ] `backend/` (Spring Boot / Flyway)
- [ ] `mobile/` (Expo / React Native / native modules)
- [ ] `admin/` (React / Vite)
- [ ] `deployment/` or `.github/`
- [ ] `docs/`

## Checklist

- [ ] No secrets, `.env` files, API keys, keystores, APKs/AABs, or real user PII are included.
- [ ] Lockfiles remain in sync with `package.json` (`npm ci` compatible).
- [ ] Database migrations (if any) are additive, sequential, and note required `labourly_app` grants.
- [ ] Documentation / runbooks updated if behavior, endpoints, or env vars changed.
- [ ] Screenshots or device notes attached for visible UI or native Android changes.

## Verification

<!-- Paste the exact commands run and pass/fail results. Mark skipped checks as NOT RUN with reason. -->

- Backend (`spotless:check test` or `verify`):
- Mobile (`typecheck`, `lint`, `format:check`, `test`):
- Admin (`typecheck`, `lint`, `format:check`, `test`, `build`):
- Physical device / EAS build (if applicable):
