# Architecture & Overview

> **Reviewed:** 2026-12-28

**Bazarly Server** is a multi-vendor e-commerce REST API built with **Node.js**, **Express 4**, **TypeScript**, and **Prisma 6 (PostgreSQL)**, configured for deployment on Vercel ([vercel.json](../vercel.json)). It has **17 feature modules** and **17 Prisma migrations**.

## Tech Stack & Integrations
- **Core:** Express `4.21.2`, TypeScript `5.7.2`, Prisma `6.0.1` (PostgreSQL), Zod `3.23.8`
- **Auth & Security:** `bcrypt`, `jsonwebtoken` (access, refresh, and reset tokens), `cookie-parser`
- **Media & Comms:** `multer` (memory storage) + Cloudinary ([fileUploader.ts](../src/app/utils/fileUploader.ts)), Nodemailer via Gmail SMTP ([emailSender.ts](../src/app/utils/emailSender.ts))
- **Payments:** Aamarpay sandbox via `axios` ([payment.service.ts](../src/app/modules/Payment/payment.service.ts))
- **CORS:** Hardcoded to `http://localhost:5173` and `https://bazarly-client.vercel.app` ([app.ts](../src/app.ts#L9-L14))

## Project Structure & API Surface
All routes are mounted under `/api/v1` in [routes/index.ts](../src/app/routes/index.ts), following a modular `route → controller → service → validation` layout:

| Area | Modules / Routes |
|---|---|
| Auth & Users | `/auth`, `/users`, `/admins`, `/vendors`, `/customers` |
| Catalog & Shops | `/shops`, `/categories`, `/products`, `/flash-sales`, `/followed-shops`, `/recent-viewed-products` |
| Orders & Checkout | `/orders`, `/order-items`, `/payments`, `/coupons` |
| Engagement | `/reviews`, `/newsletters` |

## Database Schema
The Prisma schema ([schema.prisma](../prisma/schema.prisma)) defines **17 models** with role-based access (`SUPER_ADMIN`, `ADMIN`, `VENDOR`, `CUSTOMER`):
- `User`, `Admin`, `Customer`, `Vendor`
- `Shop`, `Category`, `Product`, `FlashSale`
- `Order`, `OrderItem`, `Payment`
- `Coupon`, `CustomerCoupon`
- `Review`, `FollowedShop`, `RecentViewedProduct`, `Newsletter`

All schema models (aside from join tables) now have corresponding route modules.

## Repository & Hygiene Status
- **Tests & Docs:** Root [README.md](../README.md) documents setup, scripts, and environment variables. Vitest + Supertest suite is split into `tests/unit/` (15 files, 85 unit tests covering all services + utils) and `tests/integration/` (6 files, 43 mocked HTTP/route integration tests covering auth, orders, payments, flash sales, rate limiting, and product/shop multipart validation) — **128 tests passing across 21 files**. Database integration tests against a real PostgreSQL instance are not added yet.
- **Git state:** `yarn.lock` is deleted in the working tree (and now ignored in `.gitignore`).
