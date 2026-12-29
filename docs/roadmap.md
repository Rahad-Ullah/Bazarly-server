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
- [x] Remove `console.log(refreshToken)` and set `secure: true` in production on the refresh token cookie (left `sameSite` unset per Vercel cross-origin setup without a custom domain).
- [x] Remove `tls: { rejectUnauthorized: false }` in `emailSender.ts`.
- [x] Stop returning raw `err` objects from `globalErrorHandler.ts` in production (formats `ZodError` cleanly with `400` and hides stacks outside development).
- [x] Support `Bearer ` prefix stripping (while keeping raw tokens working) and return `403` for role mismatches in `auth.ts`.
- [x] Return `404` instead of `400` for unknown routes in `app.ts`.
- [x] Add shared safe JSON parsing middleware (`parseFormData.ts`) for multipart routes (`category`, `product`, `shop`, `user`) and wire `CategoryValidations` on category routes.
- [x] Document required environment variables and setup steps in root `README.md`.
- [x] Remove leftover `uploads/3515146.png`.
- [x] Add organized unit (`tests/unit/`) and mocked HTTP integration (`tests/integration/`) tests covering utils, auth, orders, payments, coupons, and products (50 tests passing).
- [x] Expand unit test coverage to the remaining 11 modules (`Admin`, `Category`, `Customer`, `FollowedShop`, `Newsletter`, `OrderItem`, `RecentViewedProduct`, `Review`, `Shop`, `User`, `Vendor`) — **102 tests passing across 17 files** (78 unit + 24 mocked HTTP integration).
- [x] Add ownership checks spotted while testing: `Shop` (`update`/`delete`), `Review` (`update`/`delete`), and `RecentViewedProduct` (`remove`).
- [ ] Optionally add real PostgreSQL integration tests (separate test `DATABASE_URL`) for Prisma transactions and constraints.
- [x] Implement `FlashSale` module (`/api/v1/flash-sales`) with unit and HTTP integration tests, and remove unused `AdminActivity` model from `prisma/schema.prisma`.
- [ ] Align `ProductValidations.create` (remove required `shopId`) and add `ShopValidations.create`/`update` if you want Zod validation on product/shop multipart routes too.
