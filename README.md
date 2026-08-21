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

Neon, Upstash, the backend health endpoint, and the frontend have been verified. The dashboard simulator can test saved business facts, lead capture, and human handoff without Meta verification. Live AI and WhatsApp messaging still require Anthropic and Meta credentials.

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
MANUAL_PAYMENT_RAAST_ID="YOUR RAAST ID"
```

Copy the complete Upstash TCP connection URL using the console's copy button. Do not copy masked asterisks, the REST URL, or the REST token. Never commit `.env.local` or paste credentials into issues, documentation, or chat.

Generate `JWT_SECRET` and `ENCRYPTION_SECRET` separately with `openssl rand -hex 32`. The JWT secret signs login sessions; the encryption secret protects stored WhatsApp access tokens. Do not reuse one value for both purposes. Authentication is delivered through an `httpOnly`, `SameSite=Lax` cookie and is marked `Secure` in production.

When upgrading an existing installation, keep the current `JWT_SECRET`, add `ENCRYPTION_SECRET`, and start the backend once. Startup migrates legacy `enc:v1` WhatsApp tokens to `enc:v2`. Rotate `JWT_SECRET` only after that migration has completed.

Anthropic and Meta variables may remain empty until those integrations are tested. Configure all three `MANUAL_PAYMENT_*` values before allowing customers to request paid activation; the backend refuses to create a payment request when they are missing.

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
{"status":"ok","service":"whatsapp-assistant-api"}
```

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
