# Security Audit

> **Reviewed:** 2026-12-28

## Critical / High

### 1. Password Reset Token Not Bound to User
In [auth.service.ts](../src/app/modules/Auth/auth.service.ts#L194-L227), `resetPassword` verifies the reset JWT signature, but never verifies that `isValidToken.email === userData.email`. Any valid reset token can reset another user's password by passing that user's `id`.

### 2. Unverified Payment Callbacks
`POST /api/v1/payments/success`, `/fail`, and `/cancel` in [payment.route.ts](../src/app/modules/Payment/payment.route.ts#L20-L22) are unauthenticated and update payment/order status solely from query parameters (`payment_id`, `order_id`) without verifying the transaction with Aamarpay.

### 3. Missing Ownership Checks
- **Orders:** `changeOrderStatusIntoDB` and `changePaymentStatusIntoDB` ([order.service.ts](../src/app/modules/Order/order.service.ts#L81-L127)) allow any vendor to modify orders belonging to other shops. `getSingleOrderFromDB` ([order.service.ts](../src/app/modules/Order/order.service.ts#L130-L140)) does not restrict access to the owning customer or vendor.
- **Products:** `updateProductIntoDB` ([product.service.ts](../src/app/modules/Product/product.service.ts#L71-L104)) does not verify that the authenticated vendor owns the target product's shop.

### 4. Broken Refresh Token Signing
In [auth.service.ts](../src/app/modules/Auth/auth.service.ts#L98-L106), `refreshToken` signs the new `accessToken` with `config.jwt.refresh_secret` and `refresh_expires_in` instead of `config.jwt.jwt_secret` and `expires_in`. As a result, refreshed tokens fail verification in [auth.ts](../src/app/middlewares/auth.ts#L21-L24).

## Medium / Hardening

- **Insecure cookie settings & token logging:** `refreshToken` cookie is set with `secure: false` and no `sameSite` option, and is logged via `console.log(refreshToken)` in [auth.controller.ts](../src/app/modules/Auth/auth.controller.ts#L11-L26).
- **Disabled TLS certificate verification:** [emailSender.ts](../src/app/utils/emailSender.ts#L13-L15) sets `tls: { rejectUnauthorized: false }`.
- **Error leakage:** [globalErrorHandler.ts](../src/app/middlewares/globalErrorHandler.ts#L10-L14) returns the raw `err` object to clients.
- **Authorization header & status code:** [auth.ts](../src/app/middlewares/auth.ts#L15-L30) reads `req.headers.authorization` directly (no `Bearer ` prefix stripping) and returns `401` for role mismatches instead of `403`.
- **Unvalidated multipart payloads:** Routes in [product.route.ts](../src/app/modules/Product/product.route.ts), [shop.route.ts](../src/app/modules/Shop/shop.route.ts), and [user.route.ts](../src/app/modules/User/user.route.ts) parse `req.body.data` inline with `JSON.parse` without Zod validation or error handling.

## Historical Note
Recent git history includes commit `d6dd98a` (*security: remove injected malware*), which removed suspicious `.vscode/` tasks (`runOn: folderOpen`) and disguised JS payloads under `public/fonts/`.
