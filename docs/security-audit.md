# Security Audit

> **Reviewed:** 2026-12-28

## Critical / High — Resolved

### 1. Password Reset Token Not Bound to User — Fixed
Updated `resetPassword` in [auth.service.ts](../src/app/modules/Auth/auth.service.ts#L194-L234) to catch invalid/expired JWTs with `403` and verify `isValidToken.email === userData.email`.

### 2. Unverified Payment Callbacks — Fixed
Updated [payment.service.ts](../src/app/modules/Payment/payment.service.ts) to:
- Verify the authenticated customer owns the order before creating a payment, and only persist server-derived `amount` and `transactionId`.
- Verify `successPaymentIntoDB` directly against Aamarpay's transaction check endpoint (`/api/v1/trxcheck/request.php`), checking `pay_status === "Successful"` and amount match before marking payment `COMPLETED` / order `PAID`.
- Reject `/fail` and `/cancel` callbacks for mismatched `orderId` or already `COMPLETED` payments.
- Restrict `getSinglePayment` to the owning customer.

### 3. Missing Ownership Checks — Fixed
- **Orders:** `changeOrderStatusIntoDB` and `changePaymentStatusIntoDB` ([order.service.ts](../src/app/modules/Order/order.service.ts)) now verify the authenticated vendor owns the order's shop. `getSingleOrderFromDB` restricts access to the owning customer, owning vendor, or `ADMIN`/`SUPER_ADMIN`.
- **Products:** `updateProductIntoDB` and `duplicateProductIntoDB` ([product.service.ts](../src/app/modules/Product/product.service.ts)) now verify shop ownership and strip immutable fields (`id`, `shopId`, `createdAt`, `updatedAt`, `isDeleted`).

### 4. Broken Refresh Token Signing — Fixed
Updated `refreshToken` in [auth.service.ts](../src/app/modules/Auth/auth.service.ts#L98-L106) to sign new access tokens with `config.jwt.jwt_secret` and `config.jwt.expires_in`.

## Medium / Hardening — Mostly Resolved

- **Insecure cookie settings & token logging — Fixed:** Removed `console.log(refreshToken)` and set `secure: config.env === "production"` in [auth.controller.ts](../src/app/modules/Auth/auth.controller.ts). Left `sameSite` unset per project preference (note: separate `.vercel.app` subdomains may require `sameSite: "none"` with `secure: true` if browsers treat them as cross-site).
- **Disabled TLS certificate verification — Fixed:** Removed `tls: { rejectUnauthorized: false }` from [emailSender.ts](../src/app/utils/emailSender.ts).
- **Error leakage — Fixed:** [globalErrorHandler.ts](../src/app/middlewares/globalErrorHandler.ts) now formats `ZodError` cleanly (`400`) and omits raw error details/stacks outside `NODE_ENV=development`.
- **Authorization header & status code — Fixed:** [auth.ts](../src/app/middlewares/auth.ts) now strips an optional `Bearer ` prefix (raw tokens still work) and returns `403` instead of `401` on role mismatch.
- **Unvalidated multipart payloads — Improved:** Added shared [parseFormData.ts](../src/app/middlewares/parseFormData.ts) across `category`, `product`, `shop`, and `user` routes to safely handle missing/invalid JSON, and wired `CategoryValidations` on category routes. (Zod schemas for product/shop multipart create/update remain optional follow-up work.)
- **Additional ownership checks — Fixed:**
  - [shop.service.ts](../src/app/modules/Shop/shop.service.ts): `updateShopIntoDB` and `deleteShopFromDB` now verify vendor ownership (`404`/`403`) and strip immutable fields (`id`, `vendorId`, `status`, `isDeleted`, `createdAt`, `updatedAt`) on update.
  - [review.service.ts](../src/app/modules/Review/review.service.ts): `updateReviewIntoDB` and `deleteReviewIntoDB` now verify customer ownership (`404`/`403`) and strip immutable fields (`id`, `customerId`, `productId`, `isDeleted`, `createdAt`, `updatedAt`) on update.
  - [recentViewed.service.ts](../src/app/modules/RecentViewedProduct/recentViewed.service.ts): `removeRecentViewedProductFromDB` now verifies user ownership (`404`/`403`).

## Historical Note
Recent git history includes commit `d6dd98a` (*security: remove injected malware*), which removed suspicious `.vscode/` tasks (`runOn: folderOpen`) and disguised JS payloads under `public/fonts/`.
