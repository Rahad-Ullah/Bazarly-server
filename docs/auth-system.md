# Authentication & Authorization System

> **Updated:** 2026-12-29

Overview of how **Bazarly Server** handles authentication, authorization, and known hardening opportunities.

---

## Tech Stack
- **`bcrypt` (`^6.0.0`):** Password hashing with **12 salt rounds** (`bcrypt.hash` / `bcrypt.compare`).
- **`jsonwebtoken` (`^9.0.2`):** Symmetric **HS256** token signing and verification via [jwtHelpers.ts](../src/app/utils/jwtHelpers.ts).
- **`cookie-parser`:** Reads the `refreshToken` cookie.
- **`nodemailer` (`^11.4.1`):** Sends transactional emails (password reset & email verification) via Gmail SMTP ([emailSender.ts](../src/app/utils/emailSender.ts)).
- **Prisma (PostgreSQL):** Stores credentials and state in `User` (`email`, `password`, `role`, `status`, `isEmailVerified`, `needPasswordChange`), linked by `email` to role profile tables (`Admin`, `Vendor`, `Customer`). Mutable state like `status` stays in the DB and is **not** embedded in JWTs.

---

## Approach: Stateless JWT + RBAC + Ownership Checks

### Token Architecture (Separate Secrets & Expiries)
| Token | Secret / Expiry Env | Payload | Delivery | Purpose |
|---|---|---|---|---|
| **Access token** | `JWT_SECRET` / `EXPIRES_IN` | `{ id, email, role }` | JSON body (`data.accessToken`) | Sent on protected API calls via `Authorization` header |
| **Refresh token** | `REFRESH_SECRET` / `REFRESH_EXPIRES_IN` | `{ id, email, role }` | `httpOnly` cookie (`refreshToken`, `secure: true` in prod) **and** JSON body | Mints a new access token via `POST /auth/refresh-token` |
| **Reset token** | `RESET_PASS_SECRET` / `RESET_PASS_EXPIRES_IN` | `{ id, email, role }` | Emailed link query param (`?id=...&token=...`) | Resets password via `POST /auth/reset-password` (bound to matching `email`) |
| **Email verification token** | `VERIFY_EMAIL_SECRET` / `VERIFY_EMAIL_EXPIRES_IN` (default `24h`) | `{ id, email, purpose: "EMAIL_VERIFICATION" }` | Emailed link query param (`?token=...`) | Verifies account via `GET /auth/verify-email?token=...` |

### Auth Endpoints ([auth.route.ts](../src/app/modules/Auth/auth.route.ts))
- `POST /api/v1/auth/sign-up` — Public customer signup; creates user with `isEmailVerified: false` and sends verification email.
- `GET /api/v1/auth/verify-email?token=...` — Validates verification token (`purpose`, `id`, `email`) and sets `isEmailVerified: true` (idempotent if already verified).
- `POST /api/v1/auth/resend-verification` — Sends a fresh verification email for an unverified `ACTIVE` account.
- `POST /api/v1/auth/login` — Checks `status: ACTIVE`, verifies password with `bcrypt.compare`, enforces `isEmailVerified: true` (`403` otherwise), and issues access + refresh tokens.
- `POST /api/v1/auth/logout` — Clears the `refreshToken` `httpOnly` cookie.
- `POST /api/v1/auth/refresh-token` — Verifies refresh cookie, re-checks user is `ACTIVE` in DB, returns a fresh access token signed with `JWT_SECRET`.
- `POST /api/v1/auth/change-password` — Requires valid access token and old password check.
- `POST /api/v1/auth/forgot-password` — Generates short-lived reset token and emails reset link.
- `POST /api/v1/auth/reset-password` — Verifies reset token and checks `isValidToken.email === userData.email` before updating password.

### Authorization Layers
1. **Route-level RBAC** ([auth.ts](../src/app/middlewares/auth.ts)):
   - Accepts both raw token and `Bearer <token>` in `Authorization`.
   - Returns `401` if missing/invalid, and `403` on role mismatch (`SUPER_ADMIN`, `ADMIN`, `VENDOR`, `CUSTOMER`).
   - Attaches decoded payload to `req.user`.
2. **Service-level ownership checks:**
   - Enforced across `Order`, `Payment`, `Product`, `Shop`, `Review`, `RecentViewedProduct`, and `FlashSale`.

---

## Known Limitations & Future Hardening
- [x] **Logout endpoint:** Added `POST /api/v1/auth/logout` to clear the `refreshToken` cookie using matching cookie options.
- [ ] **Stateless tokens (no revocation):** Blocking/deleting a user stops `/refresh-token`, but an already-issued `accessToken` remains valid until `EXPIRES_IN` expires (no DB/Redis check or blacklist in `auth.ts`).
- [ ] **`refreshToken` returned in JSON body:** Stop returning `refreshToken` in the JSON login body once the frontend relies exclusively on the `httpOnly` cookie (reduces XSS exposure).
- [x] **Rate limiting:** Added `express-rate-limit` in [rateLimiter.ts](../src/app/middlewares/rateLimiter.ts) with `trust proxy: 1` in [app.ts](../src/app.ts): `20 req / 15 min` per IP on `/login` and `/sign-up`, and `5 req / 15 min` per IP on `/forgot-password`, `/reset-password`, and `/resend-verification` (returns `429`). *(Note: In-memory store is per serverless instance on Vercel; switch to Redis/Upstash for globally shared limits at scale.)*
- [x] **Email verification on signup:** Implemented via signed verification link (`isEmailVerified` flag, `GET /auth/verify-email`, `POST /auth/resend-verification`, enforced on login).
- [ ] **Cross-origin Vercel cookie caveat:** `sameSite` is currently unset (`Lax` default in browsers), which can block cookies across separate `.vercel.app` subdomains unless set to `sameSite: "none"` with `secure: true`.
