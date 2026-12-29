# Build & Runtime Bugs

> **Reviewed:** 2026-12-28

## TypeScript Build Failures (`npx tsc --noEmit`)
`npx tsc --noEmit` currently fails with **40 errors**:
- **Express type mismatch (39 errors):** [package.json](../package.json) mixes `express: ^4.21.2` with `@types/express: ^5.0.0`, causing `req.params.*` to be typed as `string | string[]` across controllers and [product.service.ts](../src/app/modules/Product/product.service.ts#L75).
- **JWT typing (1 error):** [jwtHelpers.ts](../src/app/utils/jwtHelpers.ts#L4) passes `expiresIn: string`, which conflicts with newer `@types/jsonwebtoken` (`number | StringValue`).

## Logic & Runtime Bugs

### 1. Double Response in Payment Callbacks
`successPayment`, `failPayment`, and `cancelPayment` in [payment.controller.ts](../src/app/modules/Payment/payment.controller.ts#L25-L88) call `res.redirect(...)` without `return` and then call `sendResponse(...)`, triggering `ERR_HTTP_HEADERS_SENT`.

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
- **Hardcoded payment gateway URL:** Aamarpay endpoint is hardcoded to the sandbox URL (`https://sandbox.aamarpay.com/jsonpost.php`) in [payment.service.ts](../src/app/modules/Payment/payment.service.ts#L59-L62).
