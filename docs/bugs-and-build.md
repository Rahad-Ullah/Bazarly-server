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

### 2. Client-Trusted Order Totals & Missing Stock Updates — Fixed
Updated `createOrderIntoDB` ([order.service.ts](../src/app/modules/Order/order.service.ts)) to:
- Compute `totalAmount`, item `price`, and `discount` (percentage off, clamped `0–100`) server-side from database product records, ignoring client-supplied values and restricting order creation fields.
- Validate non-empty items, positive integer quantities (aggregating duplicate `productId`s), active shop/product status, and that every product belongs to `orderData.shopId`.
- Atomically decrement product stock inside `prisma.$transaction` using conditional `updateMany` (`stock: { gte: quantity }`).

### 3. Coupon Edge Cases — Fixed
- Fixed inverted error messages and date validation in `createCouponIntoDB` and `updateCouponIntoDB` ([coupon.service.ts](../src/app/modules/Coupon/coupon.service.ts)) by merging existing + incoming dates and checking `endTime <= today` / `startTime >= endTime`.
- Updated `applyCouponIntoDB` to check `isDeleted: false`, `startTime <= now <= endTime`, per-customer `usageLimit`, and global `totalUsageLimit`, using atomic `{ increment: 1 }` inside `prisma.$transaction`.

### 4. Post-Pagination Sorting for Followed Shops — Fixed
Updated `getAllProductsFromDB` ([product.service.ts](../src/app/modules/Product/product.service.ts)) to partition counts and paginate across followed shops first and other shops second at the database level, preserving exact `meta.total` and ordering across pages.

### 5. Minor Server & Routing Issues
- **Wrong 404 status code — Fixed:** Unknown routes now return HTTP `404` instead of `400` ([app.ts](../src/app.ts#L31-L39)).
- **Premature disconnect & serverless entry — Fixed:** Moved `prisma.$disconnect()` into `SIGINT`/`SIGTERM` handlers in [server.ts](../src/server.ts) and updated [vercel.json](../vercel.json) to target `dist/app.js` (exports the Express app cleanly without calling `app.listen` or seeding on every cold start).
- **Hardcoded payment gateway URL — Fixed:** Added `AMAARPAY_BASE_URL` (defaulting to `https://sandbox.aamarpay.com`) in [config/index.ts](../src/config/index.ts) and used it in [payment.service.ts](../src/app/modules/Payment/payment.service.ts).
