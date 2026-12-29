# Frontend Migration & Impact Guide

> **Updated:** 2026-12-29

Tracks backend changes from this review/fix pass that affect the frontend client (`bazarly-client`), plus upcoming changes from the [roadmap](roadmap.md) to watch out for.

---

## Changes Already Made (Check Frontend Now)

### 1. Auth & Token Refresh
- **Email verification on signup (NEW)** ([auth.route.ts](../src/app/modules/Auth/auth.route.ts), [user.service.ts](../src/app/modules/User/user.service.ts)):
  - New customers (`POST /api/v1/auth/sign-up`, `/users/create-customer`) and vendors (`/users/create-vendor`) now start with `isEmailVerified: false` and receive a verification email linking to `${CLIENT_URL}/verify-email?token=<jwt>`.
  - `POST /api/v1/auth/login` now returns **`403`** (`"Please verify your email address before logging in"`) until verified.
  - Added `GET /api/v1/auth/verify-email?token=<jwt>` (idempotent) and `POST /api/v1/auth/resend-verification` (`{ email }`).
  - **Frontend action:** Add a `/verify-email` page that calls `GET /api/v1/auth/verify-email?token=...`, show a "check your email" message after signup, and add a "Resend verification email" action for `403` unverified login responses.
  - **Env / DB note:** Add `VERIFY_EMAIL_SECRET` (and optional `VERIFY_EMAIL_EXPIRES_IN=24h`) to `.env` / Vercel, run the Prisma migration, and backfill existing users if they should stay verified (`UPDATE users SET "isEmailVerified" = true;`).
- **JWT payloads no longer contain `status`** ([auth.service.ts](../src/app/modules/Auth/auth.service.ts)):
  - Access, refresh, and reset tokens now carry `{ id, email, role }` only (no mutable `status` claim).
  - **Frontend action:** If you decode the JWT client-side, read `user.status` from the login response (`data.user.status`) or `GET /api/v1/users/get-profile` instead of the token payload.
- **Rate limiting on auth routes (NEW)** ([rateLimiter.ts](../src/app/middlewares/rateLimiter.ts)):
  - `/login` and `/sign-up`: max `20` requests per `15 min` per IP.
  - `/forgot-password`, `/reset-password`, and `/resend-verification`: max `5` requests per `15 min` per IP.
  - Exceeding the limit returns **`429 Too Many Requests`** (`{ success: false, message }`).
  - **Frontend action:** Display the error message cleanly on `429` responses (e.g., disable resend button temporarily).
- **`POST /api/v1/auth/logout` (NEW)** ([auth.route.ts](../src/app/modules/Auth/auth.route.ts)): clears the `refreshToken` cookie (`{ success: true, message: "Logout successful", data: null }`). Call with `credentials: "include"` when logging out, then clear your client-side `accessToken`.
- **`POST /api/v1/auth/refresh-token`** ([auth.service.ts](../src/app/modules/Auth/auth.service.ts))
  - Refreshed `accessToken` is now signed with `jwt_secret` and `expires_in` (previously it mistakenly used `refresh_secret` and `refresh_expires_in`).
  - **Frontend action:** No request/response shape change. Confirm your auth interceptor properly handles `accessToken` expiring after `EXPIRES_IN` and refreshes seamlessly.
- **`POST /api/v1/auth/reset-password`** ([auth.service.ts](../src/app/modules/Auth/auth.service.ts))
  - Now returns **`403 Forbidden`** when the reset token is invalid, expired, or does not belong to the submitted `id`.
  - **Frontend action:** Ensure the reset form sends both the exact `id` and `token` from the email link query string, and handles `403` by prompting the user to request a new link.

### 2. Payments
- **`POST /api/v1/payments/create`** ([payment.service.ts](../src/app/modules/Payment/payment.service.ts))
  - Now returns **`403`** if the authenticated customer does not own the order.
  - Client-supplied `amount` and `transactionId` are ignored (derived server-side from the order).
  - Now returns **`502 Bad Gateway`** (`{ success: false, message }`) if Aamarpay fails to return a `payment_url` (previously returned `200` with `data: undefined`).
  - **Frontend action:** Handle non-2xx responses (especially `403`/`502`) and check `data?.redirect_url` exists before redirecting.
- **`POST /api/v1/payments/success`, `/fail`, `/cancel`** ([payment.controller.ts](../src/app/modules/Payment/payment.controller.ts))
  - Double-response bug (`ERR_HTTP_HEADERS_SENT`) is fixed; valid callbacks redirect cleanly to:
    - `${CLIENT_URL}/payment/success?payment_id=<id>`
    - `${CLIENT_URL}/payment/failed?payment_id=<id>`
    - `${CLIENT_URL}/payment/canceled?payment_id=<id>`
  - If Aamarpay verification fails or a callback targets a mismatched/completed payment, the endpoint returns JSON `400`, `404`, or `409` instead of redirecting.
- **`GET /api/v1/payments/:id`** ([payment.service.ts](../src/app/modules/Payment/payment.service.ts))
  - Now returns **`404`** if the payment does not exist and **`403`** if it belongs to another customer.

### 3. Orders
- **`POST /api/v1/orders/create`** ([order.service.ts](../src/app/modules/Order/order.service.ts))
  - `totalAmount`, item `price`, and item `discount` are now computed server-side from database product records (`Product.discount` is treated as percentage off, clamped `0–100`). `totalAmount` is now optional in the request body.
  - Rejects empty `products`, non-positive/non-integer quantities, products not belonging to `shopId`, or insufficient stock with **`400`**.
  - **Frontend action:** Display the server-returned `data.totalAmount` (and handle `400` out-of-stock / unavailable product messages cleanly).
- **`GET /api/v1/orders/get-single-order/:id`** ([order.service.ts](../src/app/modules/Order/order.service.ts))
  - Now returns **`404`** if the order does not exist and **`403`** unless the caller is the owning customer, owning vendor, or `ADMIN`/`SUPER_ADMIN`.
  - Response now also includes `customer` and `shop` (with `vendor`) relations alongside `orderItem` (we can trim these later with `select` if you don't need them).
- **`PATCH /api/v1/orders/change-status/:id` & `/change-payment-status/:id`** ([order.service.ts](../src/app/modules/Order/order.service.ts))
  - Now return **`404`** (previously `400`) when the order is missing and **`403`** if the vendor does not own the order's shop.

### 4. Coupons
- **`POST /api/v1/coupons/create` & `PATCH /api/v1/coupons/:id`** ([coupon.service.ts](../src/app/modules/Coupon/coupon.service.ts))
  - Date validation error message fixed from `"Start time and end time must be before now"` to `"Coupon end time must be in the future"`.
  - Updates can now omit unchanged `startTime`/`endTime` fields.
- **`POST /api/v1/coupons/apply`** ([coupon.service.ts](../src/app/modules/Coupon/coupon.service.ts))
  - Now checks `isDeleted: false`, `startTime <= now <= endTime`, per-customer `usageLimit`, and global `totalUsageLimit` (returning **`400`** `"Coupon usage limit has been reached"` when exhausted).

### 5. Products
- **`GET /api/v1/products`** ([product.service.ts](../src/app/modules/Product/product.service.ts))
  - Followed-shop prioritization now runs before pagination, so page 1+ ordering may differ slightly from before (now consistently showing followed-shop products first across all pages).
- **`PATCH /api/v1/products/:id`** ([product.service.ts](../src/app/modules/Product/product.service.ts))
  - Returns **`404`** (previously `400`) if the product is missing, **`403`** if the vendor does not own it, and **`400`** if a provided `categoryId` does not exist.
  - Immutable fields (`id`, `shopId`, `createdAt`, `updatedAt`, `isDeleted`) in the request body are ignored.
- **`POST /api/v1/products/duplicate`** ([product.service.ts](../src/app/modules/Product/product.service.ts))
  - Always assigns the duplicated product to the authenticated vendor's active shop (`400` if no active shop is found); client-provided `shopId` is ignored.

### 6. Auth Header, Cookie, Error Format & 404s
- **Authorization header** ([auth.ts](../src/app/middlewares/auth.ts)): now accepts both raw token and `Bearer <token>`, and returns **`403`** (instead of `401`) on role mismatch.
- **`refreshToken` cookie** ([auth.controller.ts](../src/app/modules/Auth/auth.controller.ts)): `secure` is now `true` when `NODE_ENV=production` (`false` locally). `sameSite` was left unset as requested.
  - **Note:** On separate `.vercel.app` subdomains without a custom domain, Chromium/Firefox default an omitted `SameSite` attribute to `Lax`, which can block cross-site cookies on XHR/fetch. If refresh fails in production on Vercel, switch to `sameSite: "none"` with `secure: true`.
- **Global error responses** ([globalErrorHandler.ts](../src/app/middlewares/globalErrorHandler.ts)):
  - Validation errors (`ZodError`) now return **`400`** with `{ success: false, message: "Validation error", error: [{ path, message }] }`.
  - Non-validation errors omit `error` details/stacks outside `NODE_ENV=development`.
  - **Frontend action:** Display `message` (and `error[].message` for validation errors) instead of relying on raw `error.stack` or internal Prisma/Node properties.
- **Unknown API routes** ([app.ts](../src/app.ts)): now return **`404`** instead of `400`.
- **Multipart uploads** ([parseFormData.ts](../src/app/middlewares/parseFormData.ts)): missing or invalid JSON in the `data` form-data field now returns **`400`** cleanly across `/categories`, `/products`, `/shops`, and `/users/update-profile`. Zod validation is now active on `/categories/create`, `PATCH /categories/:id`, `/products/create`, `PATCH /products/:id` (`shopId` optional on create/duplicate), `/shops/create`, and `PATCH /shops/:id`.
- **New FlashSale API (`/api/v1/flash-sales`)**:
  - Public: `GET /api/v1/flash-sales` (supports `searchTerm`, `productId`, `activeOnly=true`, pagination) and `GET /api/v1/flash-sales/:id`.
  - Authenticated (`ADMIN`, `SUPER_ADMIN`, owning `VENDOR`): `POST /api/v1/flash-sales/create`, `PATCH /api/v1/flash-sales/:id`, `DELETE /api/v1/flash-sales/:id` (soft delete). Rejects overlapping flash sales on the same product (`409`) and enforces `0 < discountPercent <= 100`.
- **Additional ownership checks (`Shop`, `Review`, `RecentViewedProduct`)**:
  - `PATCH /api/v1/shops/:id` & `DELETE /api/v1/shops/:id`: return **`404`** when missing and **`403`** if not owned by the authenticated vendor; immutable fields (`id`, `vendorId`, `status`, `isDeleted`, timestamps) are ignored on update.
  - `PATCH /api/v1/reviews/:id` & `DELETE /api/v1/reviews/:id`: return **`404`** when missing and **`403`** if not owned by the authenticated customer; immutable fields (`id`, `customerId`, `productId`, `isDeleted`, timestamps) are ignored on update.
  - `DELETE /api/v1/recent-viewed-products/:id`: returns **`404`** when missing and **`403`** if not owned by the authenticated user.

---

## Unchanged (No Action Needed Right Now)
- API prefix remains `/api/v1`.
- Standard response wrapper remains `{ success, message, data, meta? }`.
- `Authorization` header still accepts the raw token (`Bearer <token>` is also now supported).
- Refresh cookie name remains `refreshToken`.

---

## Upcoming Planned Changes (From Roadmap)
No breaking API contract changes remain in the roadmap—only internal/testing follow-ups (integration tests, unused schema models `FlashSale`/`AdminActivity`, and optional Zod schemas for product/shop multipart uploads).
