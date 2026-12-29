# Remediation Roadmap

> **Reviewed:** 2026-12-28

Prioritized action plan based on [security-audit.md](security-audit.md) and [bugs-and-build.md](bugs-and-build.md).

## P0 — Build & Critical Security
- [x] Pin `@types/express` to v4 (`^4.17.25`) and fix `expiresIn` typing in `src/app/utils/jwtHelpers.ts` so `npx tsc --noEmit` and `npm run build` pass.
- [x] Run non-breaking `npm audit fix` (reduced vulnerabilities from 23 to 4; remaining: `nodemailer`, `zod`, and transitive `tar`/`@mapbox/node-pre-gyp`).
- [x] Upgrade `nodemailer` (`11.4.1`), `zod` (`4.6.7`), and `bcrypt` (`6.0.0`) — `npm audit` now reports 0 vulnerabilities and build passes. (Smoke-test live SMTP email sending once env vars are configured.)
- [x] Bind password reset verification in `resetPassword` to `isValidToken.email === userData.email`.
- [x] Fix `refreshToken` to sign new access tokens with `jwt_secret` and `expires_in`.
- [x] Verify Aamarpay payment callbacks server-side before marking payments/orders complete.
- [x] Add ownership checks for vendor product/order mutations, payment reads/creates, and single-order reads.

## P1 — Core Logic & Reliability
- [x] Add `return` after `res.redirect(...)` in `payment.controller.ts` to prevent `ERR_HTTP_HEADERS_SENT`.
- [x] Make the Aamarpay gateway URL environment-configurable (`AMAARPAY_BASE_URL`) instead of hardcoded sandbox.
- [x] Compute order totals, item prices, and discounts from DB product records, verify product shop ownership, and decrement stock inside the Prisma transaction.
- [x] Fix coupon validation (`startTime`, `isDeleted`, `totalUsageLimit`), inverted error message, and use atomic `{ increment: 1 }` for `usedCount`.
- [x] Move `prisma.$disconnect()` out of server startup and adjust Vercel serverless entrypoint handling (`dist/app.js`).
- [x] Fix followed-shop prioritization so it applies before pagination.

## P2 — Hardening, Hygiene & Testing
- [ ] Remove `console.log(refreshToken)` and set `secure: true` / `sameSite` appropriately on the refresh token cookie.
- [ ] Remove `tls: { rejectUnauthorized: false }` in `emailSender.ts`.
- [ ] Stop returning raw `err` objects from `globalErrorHandler.ts` in production.
- [ ] Support `Bearer ` prefix stripping and return `403` for role mismatches in `auth.ts`.
- [ ] Return `404` instead of `400` for unknown routes in `app.ts`.
- [ ] Add Zod validation and safe JSON parsing for multipart routes (`product`, `shop`, `user`).
- [ ] Document required environment variables and setup steps in root `README.md`.
- [ ] Remove leftover `uploads/3515146.png` if unused.
- [ ] Add integration tests covering auth, orders, and payments.
- [ ] Implement or remove unused schema models (`FlashSale`, `AdminActivity`).
