# Customizable WhatsApp Assistant

A multi-business SaaS foundation for AI-powered WhatsApp customer assistants. A business owner chooses an industry template, supplies approved business information and workflow instructions, captures leads or booking intent, and can take over a conversation at any time.

The first pilot market is aesthetic clinics, while the product remains configurable for restaurants, ecommerce, retail, salons, medical clinics, real estate, automotive, education, professional services, and custom businesses.

## Current status

The local application foundation is working:

- business-owner signup and login
- configurable business and assistant profiles
- six-step guided onboarding with validation, saved progress, review, and readiness tracking
- English, Urdu, and Roman Urdu response modes
- conversation inbox and human takeover
- searchable customer inbox with lead and takeover filters
- lead pipeline with new, contacted, qualified, won, and lost stages
- editable customer, requested-service, preferred-time, and staff notes fields
- live inbox and lead updates over authenticated Server-Sent Events
- WhatsApp sent, delivered, read, and failed receipt tracking
- CSV export for filtered lead lists
- structured service, price, and FAQ builder alongside free-form policies
- active-business switching for multi-clinic and multi-branch owners
- dashboard-based assistant simulator with persistent test conversations
- safe preview responses when an Anthropic key is not configured
- multilingual preview intent handling and clinic safety escalation
- visible AI provider, model, and cost status in the simulator
- lead, order, booking, quotation, reservation, and sales-intent capture
- Meta WhatsApp Cloud API webhook and outbound text-message support
- Redis/BullMQ background message processing
- AI responses grounded in business-approved information
- monthly message limits and a managed-pilot plan view
- manual bank/Raast payment requests with transaction-reference submission
- dedicated website-owner payment verification at `/admin/login`
- atomic plan activation and an administrator payment audit log
- encrypted WhatsApp access tokens at rest
- structured production logs with request IDs and dependency readiness checks
- optional Sentry error reporting for the API, worker, and Next.js frontend
- encrypted PostgreSQL backups with checksum verification and optional S3-compatible upload
- public Privacy Policy and Terms of Service pages
- Phase 1 appointment slots & automated WhatsApp reminders/follow-ups (24h/2h reminders, post-visit follow-ups, CONFIRM/CANCEL WhatsApp reply handling on BullMQ)
- personalized shareable client demo links (`/demo/<token>`) and 1-click WhatsApp demo sharing from `/dashboard/test-assistant`
- production deployment configs (`backend/Dockerfile`, `railway.json`, `render.yaml`, `frontend/vercel.json`, `npm run preflight`, and [`DEPLOYMENT.md`](./DEPLOYMENT.md))

Neon, Upstash, the backend health endpoint, and the frontend have been verified. The dashboard simulator can test saved business facts, lead capture, appointment slots, and human handoff without Meta verification. Live AI and WhatsApp messaging require Anthropic and Meta credentials (see [`DEPLOYMENT.md`](./DEPLOYMENT.md)).

## Architecture

```text
Browser
  -> Next.js frontend (port 3000)
  -> Express API (port 3001)
       -> Neon PostgreSQL via Prisma
       -> Upstash Redis via BullMQ
       -> Anthropic Messages API
       -> Meta WhatsApp Cloud API
```

## Project structure

```text
backend/   Express API, Prisma models, workers, and integrations
frontend/  Next.js landing page and business dashboard
shared/    Shared TypeScript types
```

## Prerequisites

- Node.js 24 LTS
- npm 11 or newer
- a free Neon PostgreSQL database
- a free Upstash Redis database

The project is pinned to Node 24 in `.nvmrc`. If `nvm` is installed, run `nvm use` from the repository root. Docker is not required. The included `docker-compose.yml` is only an optional alternative for computers that support Docker Desktop.

## Initial setup

### 1. Install dependencies

```bash
cd backend
npm ci

cd ../frontend
npm ci
```

### 2. Configure the backend

```bash
cd ../backend
cp .env.example .env.local
openssl rand -hex 32
```

Edit `backend/.env.local` and configure at least:

```env
DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require"
REDIS_URL="rediss://default:YOUR_UPSTASH_PASSWORD@YOUR_ENDPOINT.upstash.io:6379"
JWT_SECRET="PASTE_THE_RANDOM_VALUE_HERE"
ENCRYPTION_SECRET="PASTE_A_SECOND_DIFFERENT_RANDOM_VALUE_HERE"
FRONTEND_URL="http://localhost:3000"
MANUAL_PAYMENT_ACCOUNT_TITLE="YOUR ACCOUNT TITLE"
MANUAL_PAYMENT_BANK_NAME="YOUR BANK NAME"
MANUAL_PAYMENT_ACCOUNT_NUMBER="YOUR ACCOUNT NUMBER"
MANUAL_PAYMENT_IBAN="YOUR IBAN"
MANUAL_PAYMENT_RAAST_ID="YOUR RAAST ID"
```

Copy the complete Upstash TCP connection URL using the console's copy button. Do not copy masked asterisks, the REST URL, or the REST token. Never commit `.env.local` or paste credentials into issues, documentation, or chat.

Generate `JWT_SECRET` and `ENCRYPTION_SECRET` separately with `openssl rand -hex 32`. The JWT secret signs login sessions; the encryption secret protects stored WhatsApp access tokens. Do not reuse one value for both purposes. Authentication is delivered through an `httpOnly`, `SameSite=Lax` cookie and is marked `Secure` in production.

When upgrading an existing installation, keep the current `JWT_SECRET`, add `ENCRYPTION_SECRET`, and start the backend once. Startup migrates legacy `enc:v1` WhatsApp tokens to `enc:v2`. Rotate `JWT_SECRET` only after that migration has completed.

Anthropic and Meta variables may remain empty until those integrations are tested. In development, clearly marked dummy Raast and bank details are shown when manual payment values are empty. Production never falls back to dummy payment data: configure account title plus the Raast ID for Raast, and account title, bank name, account number, and IBAN for bank transfers before allowing customers to request paid activation.

### 3. Configure the frontend

```bash
cd ../frontend
cp .env.example .env.local
```

The development value is:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

### 4. Prepare the database

```bash
cd ../backend
npm run db:generate
npm run db:push
```

`db:push`, `db:migrate`, and `db:studio` load `backend/.env.local` automatically.

### 5. Start the application

Backend terminal:

```bash
cd backend
npm run dev
```

Frontend terminal:

```bash
cd frontend
npm run dev
```

Open:

- frontend: <http://localhost:3000>
- backend health check: <http://localhost:3001/health>

A successful health response is:

```json
{"status":"ok","service":"whatsapp-assistant-api","timestamp":"2026-08-21T12:00:00.000Z","uptimeSeconds":42}
```

The deeper readiness check at <http://localhost:3001/health/ready> verifies PostgreSQL and Redis. It returns HTTP `503` when either dependency is unavailable, without exposing connection strings or provider error details.

## Verification commands

```bash
cd backend
npm run type-check
npm test
npm run build

cd ../frontend
npm run type-check
npm run lint
npm test
npm run test:e2e
npm run build
```

The backend suite covers authentication cookies and session lifecycle, protected business CRUD, exact Meta webhook signature verification, lead workflows, message status updates, and the extracted BullMQ message processor. The frontend Vitest suite covers authentication UI behavior and active-business persistence. Playwright runs the critical onboarding, assistant simulator, and lead-stage update journeys in Chrome with isolated API fixtures, so it does not modify Neon or Upstash data.

## Production monitoring and error reporting

Production logs are written as structured JSON to stdout so the deployment platform can retain, search, and alert on them. Every API response includes an `x-request-id`; completed requests log that identifier, status, route, and duration without logging request bodies, authentication cookies, WhatsApp tokens, or database URLs.

Create one Sentry project for the backend and one for the frontend, then configure the deployment environments. Sentry remains completely disabled when its DSN is empty.

Backend:

```env
LOG_LEVEL=info
SENTRY_DSN="YOUR_BACKEND_SENTRY_DSN"
SENTRY_ENVIRONMENT=production
SENTRY_RELEASE="YOUR_GIT_COMMIT_SHA"
SENTRY_TRACES_SAMPLE_RATE=0.1
```

Frontend:

```env
SENTRY_DSN="YOUR_FRONTEND_SENTRY_DSN"
NEXT_PUBLIC_SENTRY_DSN="YOUR_FRONTEND_SENTRY_DSN"
SENTRY_ENVIRONMENT=production
NEXT_PUBLIC_SENTRY_ENVIRONMENT=production
SENTRY_RELEASE="YOUR_GIT_COMMIT_SHA"
NEXT_PUBLIC_SENTRY_RELEASE="YOUR_GIT_COMMIT_SHA"
SENTRY_TRACES_SAMPLE_RATE=0.1
NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE=0.1
```

Set `SENTRY_ORG`, `SENTRY_PROJECT`, and the secret `SENTRY_AUTH_TOKEN` only in the frontend build environment to upload production source maps. Never prefix the auth token with `NEXT_PUBLIC_`. Without the token, application error reporting still works, but minified browser stack traces will be less readable.

After deployment:

1. Point an external uptime monitor at `https://YOUR_API_DOMAIN/health/ready` every 5 minutes and alert after two consecutive failures.
2. Configure Sentry alerts for new errors, repeated worker failures, and error-rate spikes.
3. Verify a deliberate test error in a non-production environment before relying on alerts.
4. Retain the host’s structured logs and restrict log access to the website owner or authorized operators.

## Database backups and restore checks

Use two recovery layers for production PostgreSQL:

1. In Neon, enable an appropriate restore window and create a manual snapshot before every schema change or high-risk deployment.
2. Run the encrypted `pg_dump` workflow on a schedule and copy it to storage outside Neon. The local application host should not be the only copy, because many hosts have ephemeral disks.

Install PostgreSQL client tools so `pg_dump` and `pg_restore` are available. On macOS with Homebrew:

```bash
brew install libpq
brew link --force libpq
```

Generate a strong backup passphrase once, store it in a password manager and the scheduler’s secret store, and do not keep the only copy beside the backups:

```bash
openssl rand -base64 48
```

Configure `backend/.env.local` locally or the equivalent scheduler secrets in production:

```env
BACKUP_DIR="./backups"
BACKUP_RETENTION_DAYS=30
BACKUP_ENCRYPTION_PASSPHRASE="A_LONG_RANDOM_VALUE"
BACKUP_S3_URI="s3://YOUR_PRIVATE_BUCKET/whatsapp-assistant"
```

`BACKUP_S3_URI` is optional, but production needs an off-host copy. It works with the AWS CLI and S3-compatible providers; configure the provider’s normal AWS credentials and endpoint outside the repository. The command creates a custom-format PostgreSQL archive, encrypts it with AES-256 and PBKDF2, writes a SHA-256 checksum, uploads both files when configured, and removes only matching local backup files older than the retention period.

```bash
cd backend
npm run backup
npm run backup:verify -- ./backups/whatsapp-assistant-YYYYMMDDTHHMMSSZ.dump.enc
```

Schedule the backup at least daily for a live pilot and run `backup:verify` on a downloaded off-site copy at least monthly. A backup is not considered working until its checksum, decryption, archive listing, and a test restore into a separate non-production database have succeeded. Never test restoration directly against the production database.

## Legal pages and launch details

The public legal pages are available at `/privacy` and `/terms`; signup links to both. They describe the platform’s current data flow and pilot billing model, including Meta/WhatsApp, optional Anthropic processing, Neon, Upstash, Sentry, business-controlled customer conversations, clinic safety limits, and backup retention.

Set these frontend server environment values before public launch:

```env
LEGAL_OPERATOR_NAME="YOUR REGISTERED NAME OR TRADING NAME"
LEGAL_CONTACT_EMAIL="privacy@your-domain.com"
LEGAL_JURISDICTION="YOUR GOVERNING COUNTRY/PROVINCE/STATE"
```

The included text is a practical product-specific draft, not legal advice. Before accepting paying customers, have a qualified lawyer review it for the operator’s actual legal identity, Pakistan and target-market privacy/consumer rules, clinic or health-data obligations, refund policy, tax position, cross-border processing, and any required data-processing agreement with business customers.

## Test Assistant simulator

After creating a business, open <http://localhost:3000/dashboard/test-assistant>. The simulator saves messages to the real Conversations inbox and creates a test lead when it detects booking or sales intent. Use **Reset test** to remove the simulator conversation and its test lead.

Without `ANTHROPIC_API_KEY`, responses are clearly labeled **Preview mode** and use deterministic matching against saved hours, address, booking instructions, and knowledge-base facts. This mode makes no external AI calls and reports `$0 API cost`. It supports English, Urdu, and Roman Urdu intent detection, refuses clinic diagnosis or treatment-suitability requests, and escalates urgent symptoms.

When a separately billed Anthropic Console API key is configured, the same page switches to live AI mode automatically. Claude.ai Free/Pro accounts and Anthropic API billing are separate; do not paste Claude website session credentials into this project.

The default future live model is `claude-haiku-4-5-20251001` to keep pilot reply costs lower. Current provider, model, and token-price information is visible above the simulator chat.

## Guided business onboarding

Business Setup is divided into six saved steps:

1. business profile and industry
2. approved services, products, prices, policies, and FAQs
3. address, opening hours, and escalation contact
4. lead, order, quotation, or booking instructions
5. assistant name, language, welcome message, and optional rules
6. readiness review and optional Meta WhatsApp credentials

WhatsApp credentials do not block profile completion or simulator testing. The dashboard reports profile readiness separately from the Meta connection status.

## Meta WhatsApp connection

Meta requires a publicly reachable HTTPS backend; `localhost` cannot receive Meta webhooks. After deployment, configure:

```text
Webhook URL: https://YOUR_API_DOMAIN/api/whatsapp/webhook
Verification token: the value of WHATSAPP_WEBHOOK_VERIFY_TOKEN
```

Business Setup stores each business's WhatsApp number, Meta phone-number ID, WhatsApp Business Account ID, and access token. Configure `META_APP_SECRET` before production; unsigned webhook payloads are accepted only during development.

## Manual pilot billing and website-owner login

The pilot deliberately uses bank or Raast transfers instead of Stripe or another paid gateway:

1. A customer selects Pilot or Growth on **Plan & usage**.
2. The backend creates one pending invoice and shows the configured payment details.
3. The customer transfers the exact amount and submits the bank/Raast transaction reference.
4. The website owner checks that reference in their own bank account.
5. The owner signs in at <http://localhost:3000/admin/login> and approves or rejects the payment.
6. Approval updates the payment, activates the plan, resets the billing-cycle start, and records the decision in one database transaction.

There is no receipt-image upload and no secret-header approval endpoint. Ordinary business accounts cannot enter the owner console, and the owner session uses a separate `httpOnly` cookie.

Create the single website-owner account by adding these values to `backend/.env.local`:

```env
ADMIN_EMAIL="owner@example.com"
ADMIN_PASSWORD="USE_A_STRONG_UNIQUE_PASSWORD"
ADMIN_NAME="Website Owner"
```

Then run:

```bash
cd backend
npm run db:generate
npm run db:push
npm run create-admin
```

The password is read from `.env.local`, not a command argument, so it is not stored in shell history. Remove `ADMIN_PASSWORD` from `.env.local` after the account is created. Keep `/admin/login` private and use it only for the website owner.

## Pilot success criteria

1. A customer asks about an approved service, price, policy, location, or business hour.
2. The assistant answers only from saved business information.
3. A booking, quotation, reservation, viewing, order, or consultation request creates a lead.
4. A request for a person enables human takeover.
5. Staff can reply from the inbox and later resume the assistant.

Billing remains manually managed for the first pilot businesses. Add an automated payment gateway only after the offer and retention are validated, then add Meta Embedded Signup.
