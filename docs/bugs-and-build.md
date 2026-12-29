# Build & Runtime Bugs

> **Reviewed:** 2026-12-28

## TypeScript Build Failures (`npx tsc --noEmit`) — Resolved
- **Express type mismatch (39 errors):** Fixed by pinning `@types/express` from `^5.0.0` to `^4.17.25` in [package.json](../package.json) to match `express: ^4.21.2`.
- **JWT typing (1 error):** Fixed in [jwtHelpers.ts](../src/app/utils/jwtHelpers.ts#L1-L9) by typing `secret: Secret` and casting `expiresIn as SignOptions["expiresIn"]`.
- Both `npx tsc --noEmit` and `npm run build` now pass with exit code `0`.

## Remaining Dependency Vulnerabilities (`npm audit`) — Resolved
- Initial `npm audit fix` reduced vulnerabilities from **23** to **4** (3 high, 1 critical).
- Upgrading `nodemailer` (`11.4.1`, removed `@types/nodemailer`), `zod` (`4.6.7`, migrated `AnyZodObject` → `ZodObject` and `required_error` → `error`), and `bcrypt` (`6.0.0`, which drops `@mapbox/node-pre-gyp` and `tar`) reduced `npm audit` to **0 vulnerabilities**.

## Logic & Runtime Bugs

### 1. Double Response in Payment Callbacks — Fixed
Added `return` before `res.redirect(...)` in `successPayment`, `failPayment`, and `cancelPayment` in [payment.controller.ts](../src/app/modules/Payment/payment.controller.ts#L25-L88) to prevent `ERR_HTTP_HEADERS_SENT`.

### 2. Client-Trusted Order Totals & Missing Stock Updates
`createOrderIntoDB` ([order.service.ts](../src/app/modules/Order/order.service.ts#L19-L78)):
- Trusts client-supplied `totalAmount`, item `price`, and `discount` instead of computing them from database product records.
- Does not verify that ordered products belong to `orderData.shopId`.
- Does not decrement product stock.

### 3. Coupon Edge Cases
- **Inverted error message:** `createCouponIntoDB` and `updateCouponIntoDB` ([coupon.service.ts](../src/app/modules/Coupon/coupon.service.ts#L29-L34)) throw `"Start time and end time must be before now"` when rejecting past dates.
- **Incomplete checks & race condition:** `applyCouponIntoDB` ([coupon.service.ts](../src/app/modules/Coupon/coupon.service.ts#L197-L260)) does not check `startTime`, `isDeleted`, or `totalUsageLimit`, and increments `usedCount` non-atomically (`couponData.usedCount + 1`) instead of using `{ increment: 1 }`.

### 4. Post-Pagination Sorting for Followed Shops
`getAllProductsFromDB` ([product.service.ts](../src/app/modules/Product/product.service.ts#L244-L265)) prioritizes followed shops in JavaScript *after* `skip`/`take` pagination, so prioritization only affects the current page.

### 5. Minor Server & Routing Issues
- **Wrong 404 status code:** Unknown routes return HTTP `400` instead of `404` ([app.ts](../src/app.ts#L31-L39)).
- **Premature disconnect & serverless entry:** [server.ts](../src/server.ts#L28-L30) calls `prisma.$disconnect()` in the `finally` block right after seeding while the server is running. [vercel.json](../vercel.json) also targets `dist/server.js`, which calls `app.listen(...)` unconditionally instead of exporting the Express app.
- **Hardcoded payment gateway URL — Fixed:** Added `AMAARPAY_BASE_URL` (defaulting to `https://sandbox.aamarpay.com`) in [config/index.ts](../src/config/index.ts) and used it in [payment.service.ts](../src/app/modules/Payment/payment.service.ts).
