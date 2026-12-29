# Frontend Migration & Impact Guide

> **Updated:** 2026-12-29

Tracks backend changes from this review/fix pass that affect the frontend client (`bazarly-client`), plus upcoming changes from the [roadmap](roadmap.md) to watch out for.

---

## Changes Already Made (Check Frontend Now)

### 1. Auth & Token Refresh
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
- **`GET /api/v1/orders/get-single-order/:id`** ([order.service.ts](../src/app/modules/Order/order.service.ts))
  - Now returns **`404`** if the order does not exist and **`403`** unless the caller is the owning customer, owning vendor, or `ADMIN`/`SUPER_ADMIN`.
  - Response now also includes `customer` and `shop` (with `vendor`) relations alongside `orderItem` (we can trim these later with `select` if you don't need them).
- **`PATCH /api/v1/orders/change-status/:id` & `/change-payment-status/:id`** ([order.service.ts](../src/app/modules/Order/order.service.ts))
  - Now return **`404`** (previously `400`) when the order is missing and **`403`** if the vendor does not own the order's shop.

### 4. Products
- **`PATCH /api/v1/products/:id`** ([product.service.ts](../src/app/modules/Product/product.service.ts))
  - Returns **`404`** (previously `400`) if the product is missing, **`403`** if the vendor does not own it, and **`400`** if a provided `categoryId` does not exist.
  - Immutable fields (`id`, `shopId`, `createdAt`, `updatedAt`, `isDeleted`) in the request body are ignored.
- **`POST /api/v1/products/duplicate`** ([product.service.ts](../src/app/modules/Product/product.service.ts))
  - Always assigns the duplicated product to the authenticated vendor's active shop (`400` if no active shop is found); client-provided `shopId` is ignored.

### 5. Validation Error Format (Zod v4 Upgrade)
- Because `zod` was upgraded from v3 to v4, default validation error messages changed slightly (e.g., `"Invalid input: expected string, received undefined"` instead of `"Required"`).
- **Frontend action:** If your UI checks specific Zod error strings or reads deep internal fields from `error`, verify how validation error toasts/inline messages display.

---

## Unchanged (No Action Needed Right Now)
- API prefix remains `/api/v1`.
- Standard response wrapper remains `{ success, message, data, meta? }`.
- `Authorization` header still expects the raw token (no `Bearer ` prefix change yet).
- Refresh cookie name remains `refreshToken`.

---

## Upcoming Planned Changes (From Roadmap)
These items have **not** been implemented yet, so no frontend update is needed until they land:
- **Order creation:** Server will compute `totalAmount`, item `price`, and `discount` from database product records and decrement stock—UI should display server-returned totals rather than assuming client calculations.
- **Coupons:** Stricter validation (`startTime`, `isDeleted`, `totalUsageLimit`) and corrected date-range error message wording.
- **Auth middleware hardening:** Switching to `Bearer <token>` parsing (if adopted) and returning `403` instead of `401` on role mismatch.
- **Cookie flags:** Setting `secure: true` / `sameSite` on `refreshToken` (only in production so `http://localhost` keeps working).
- **Error responses & 404s:** Unknown routes returning `404` instead of `400`, and `globalErrorHandler` stopping exposure of raw `err` objects/stacks—avoid depending on raw backend error properties in UI code.
- **Multipart uploads:** Proper Zod validation and error handling for `req.body.data` JSON parsing on product, shop, and user upload routes.
