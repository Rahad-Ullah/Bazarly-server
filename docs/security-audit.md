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

## Medium / Hardening

- **Insecure cookie settings & token logging:** `refreshToken` cookie is set with `secure: false` and no `sameSite` option, and is logged via `console.log(refreshToken)` in [auth.controller.ts](../src/app/modules/Auth/auth.controller.ts#L11-L26).
- **Disabled TLS certificate verification:** [emailSender.ts](../src/app/utils/emailSender.ts#L13-L15) sets `tls: { rejectUnauthorized: false }`.
- **Error leakage:** [globalErrorHandler.ts](../src/app/middlewares/globalErrorHandler.ts#L10-L14) returns the raw `err` object to clients.
- **Authorization header & status code:** [auth.ts](../src/app/middlewares/auth.ts#L15-L30) reads `req.headers.authorization` directly (no `Bearer ` prefix stripping) and returns `401` for role mismatches instead of `403`.
- **Unvalidated multipart payloads:** Routes in [product.route.ts](../src/app/modules/Product/product.route.ts), [shop.route.ts](../src/app/modules/Shop/shop.route.ts), and [user.route.ts](../src/app/modules/User/user.route.ts) parse `req.body.data` inline with `JSON.parse` without Zod validation or error handling.

## Historical Note
Recent git history includes commit `d6dd98a` (*security: remove injected malware*), which removed suspicious `.vscode/` tasks (`runOn: folderOpen`) and disguised JS payloads under `public/fonts/`.
