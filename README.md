# Bazarly Server

Multi-vendor e-commerce REST API built with Node.js, Express 4, TypeScript, and Prisma (PostgreSQL).

For architecture, security notes, and migration guides, see [docs/README.md](docs/README.md).

## Getting Started

### Prerequisites
- Node.js 18+ (tested on Node 24)
- PostgreSQL database
- Cloudinary account (media uploads)
- Gmail SMTP app password (password reset emails)
- Aamarpay store credentials (payments)

### Installation

```bash
npm install
npx prisma migrate deploy
npm run dev
```

### Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start dev server with `ts-node-dev` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npx tsc --noEmit` | Type-check without emitting |
| `npm test` | Run all tests (unit + mocked route integration) |
| `npm run test:unit` | Run unit tests (`tests/unit/`) |
| `npm run test:integration` | Run route integration tests (`tests/integration/`) |
| `npm run test:watch` | Run tests in watch mode |

## Environment Variables

Create a `.env` file in the project root with the following variables:

```env
# Server
NODE_ENV=development
PORT=5000
DATABASE_URL=postgresql://user:password@localhost:5432/bazarly

# Seeded Super Admin
SUPER_ADMIN_NAME=Super Admin
SUPER_ADMIN_EMAIL=admin@example.com
SUPER_ADMIN_PHONE=01700000000
SUPER_ADMIN_PASS=change_me

# Site URLs
SERVER_URL=http://localhost:5000/api/v1
CLIENT_URL=http://localhost:5173

# JWT
JWT_SECRET=your_jwt_secret
EXPIRES_IN=1d
REFRESH_SECRET=your_refresh_secret
REFRESH_EXPIRES_IN=30d
RESET_PASS_SECRET=your_reset_pass_secret
RESET_PASS_EXPIRES_IN=5m
VERIFY_EMAIL_SECRET=your_verify_email_secret
VERIFY_EMAIL_EXPIRES_IN=24h

# Email (Gmail SMTP)
EMAIL=your_email@gmail.com
APP_PASS=your_gmail_app_password

# Cloudinary
CLOUDINARY_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Aamarpay (defaults to sandbox if AMAARPAY_BASE_URL is omitted)
AMAARPAY_BASE_URL=https://sandbox.aamarpay.com
AMAARPAY_STORE_ID=your_store_id
AMAARPAY_SIGN_KEY=your_sign_key
```