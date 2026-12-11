# Production Deployment & Pakistan Pilot Go-Live Guide

This guide deploys **WhatsApp Assistant** live with real **Meta WhatsApp Cloud API** + **Anthropic Claude** credentials using:

- **Frontend:** Vercel (`frontend/`)
- **Backend API + BullMQ Workers (Messages + Appointment Reminders):** Railway or Render (`backend/Dockerfile`)
- **Database:** Neon PostgreSQL
- **Queue / Rate Limiting:** Upstash Redis (TLS)

---

## 1. Provision Neon PostgreSQL & Upstash Redis

1. **Neon:** Create a project, copy the pooled or direct `DATABASE_URL` (`postgresql://...?sslmode=require`), and enable point-in-time restore.
2. **Upstash:** Create a Redis database in a low-latency region (e.g., Middle East / Singapore / EU), and copy the full `rediss://default:<password>@<host>:6379` TCP URL.

---

## 2. Deploy Backend + BullMQ Workers (Railway or Render)

Both `railway.json` and `render.yaml` are included at the repository root and build `backend/Dockerfile`, which automatically runs `npx prisma migrate deploy` on boot and starts:
- The Express HTTP API + SSE real-time stream
- The BullMQ `message-processor` worker (incoming WhatsApp messages + clinic safety + CONFIRM/CANCEL reply handling)
- The BullMQ `automation-reminders` worker (24h/2h WhatsApp reminders + post-visit follow-ups)

### Required Backend Environment Variables

Generate two **different** 32-byte secrets with `openssl rand -hex 32`:

```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://...neon.tech/neondb?sslmode=require
REDIS_URL=rediss://default:...@....upstash.io:6379
FRONTEND_URL=https://YOUR_APP.vercel.app

JWT_SECRET=<random-hex-1>
ENCRYPTION_SECRET=<random-hex-2>

# Live AI
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-haiku-4-5-20251001

# Meta WhatsApp Cloud API
META_APP_SECRET=<from Meta App Settings -> Basic -> App Secret>
WHATSAPP_WEBHOOK_VERIFY_TOKEN=<your-private-verify-token>
WHATSAPP_GRAPH_VERSION=v23.0

# Pakistan Pilot Manual Billing (Raast + Bank)
MANUAL_PAYMENT_ACCOUNT_TITLE=Your Account Title
MANUAL_PAYMENT_BANK_NAME=Meezan Bank
MANUAL_PAYMENT_ACCOUNT_NUMBER=00000000000000
MANUAL_PAYMENT_IBAN=PK00MEZN0000000000000000
MANUAL_PAYMENT_RAAST_ID=03001234567
```

### Verify Backend Health & Preflight

```bash
# Check readiness endpoint (returns 200 when Neon + Upstash are connected)
curl https://YOUR_API_DOMAIN/health/ready

# Or run the preflight script inside the backend environment
npm run preflight
```

Create your website-owner admin account (used at `/admin/login` to verify Raast payments):

```bash
npm run create-admin -- owner@yourdomain.com 'StrongPass123!' 'Website Owner'
```

---

## 3. Deploy Frontend on Vercel

1. Import `mfahim-dev/WhatsappBot` in Vercel and set **Root Directory** to `frontend`.
2. Add environment variables in Vercel:

```env
BACKEND_ORIGIN=https://YOUR_API_DOMAIN
NEXT_PUBLIC_API_URL=/api
LEGAL_OPERATOR_NAME=Your Business Name
LEGAL_CONTACT_EMAIL=support@yourdomain.com
LEGAL_JURISDICTION=Pakistan
```

3. **First-party auth cookies out of the box:** Setting `BACKEND_ORIGIN` + `NEXT_PUBLIC_API_URL=/api` enables the built-in Next.js rewrite in `frontend/next.config.mjs` (`/api/*` → `${BACKEND_ORIGIN}/api/*`), so `httpOnly` `SameSite=Lax` login cookies work seamlessly even on `.vercel.app` before attaching a custom domain.

---

## 4. Connect Real Meta WhatsApp Cloud API

1. In [Meta for Developers](https://developers.facebook.com/), open your WhatsApp app → **WhatsApp → Configuration**.
2. Set the **Callback URL** to:
   ```
   https://YOUR_API_DOMAIN/api/whatsapp/webhook
   ```
3. Set **Verify Token** to your exact `WHATSAPP_WEBHOOK_VERIFY_TOKEN` value and subscribe to the **`messages`** webhook field.
4. Generate a **Permanent System User Access Token** in Meta Business Settings (with `whatsapp_business_messaging` and `whatsapp_business_management` permissions).
5. In your app's **Business Setup → Step 6 (Review & Connect)**, either click **Connect WhatsApp with Meta** (if Embedded Signup is configured) or expand **Advanced: Configure custom Meta Cloud API credentials** and enter:
   - Business WhatsApp Number (digits with country code, e.g. `923001234567`)
   - Phone Number ID
   - WhatsApp Business Account ID
   - Permanent Access Token (stored encrypted at rest with `ENCRYPTION_SECRET`)

### Recommended Meta Utility Templates (for >24h Automated Reminders)

Meta requires approved Utility templates when initiating automated reminders more than 24 hours after a customer's last message. Submit these two templates in WhatsApp Manager and paste their exact names in **Appointments → Slot & Workflow Settings**:

1. **`appointment_reminder_v1`** (Category: Utility, Language: English or Urdu)
   - Body: `Hi {{1}}, reminder for your {{2}} appointment: {{3}}`
2. **`post_visit_followup_v1`** (Category: Utility, Language: English or Urdu)
   - Body: `Hi {{1}}, thank you for visiting for {{2}}. {{3}}`

---

## 5. Closing Your First 3–5 Pakistan Pilot Clients

1. Create a demo clinic profile in **Business Setup** using a **60-second demo preset** (select **Aesthetic Clinic (PK)**, edit the prospect's real PKR pricing + hours).
2. Open **`/dashboard/test-assistant`** and use **Send a personalized client demo**:
   - Enter the prospect's name, clinic name, and WhatsApp number.
   - Click **Create demo link** → **Send on WhatsApp** to open a prefilled English or Roman Urdu pitch with their private `/demo/<token>` sandbox link (including clickable appointment slots + 24h reminder preview at \$0 AI cost).
3. Once they say yes, onboard them in **Business Setup**, collect PKR 12,000/mo Pilot via **Plan & Usage (Raast)**, and verify activation in `/admin/login`.

---

## 6. Phase 2 Features (Ready to Activate)

All Phase 2 modules are built into this codebase and activate via environment variables:

- **Shopify / WooCommerce COD Confirmation (`/dashboard/orders`):** Set `BACKEND_PUBLIC_URL=https://YOUR_API_DOMAIN`, connect your store in **COD Orders → Shopify & WooCommerce**, and paste the generated HMAC-verified webhook URL into Shopify/WooCommerce.
- **Global USD Billing via Paddle (`/dashboard/billing`):** Set `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_ENVIRONMENT`, and `PADDLE_PRICE_STARTER_USD` / `PADDLE_PRICE_GROWTH_USD` / `PADDLE_PRICE_SCALE_USD`, and point Paddle webhooks to `https://YOUR_API_DOMAIN/api/billing/paddle/webhook`.
- **Meta Embedded Signup (60s self-serve onboarding):** Set `META_APP_ID`, `META_APP_SECRET`, and `META_EMBEDDED_SIGNUP_CONFIG_ID` on the backend (and matching `NEXT_PUBLIC_META_*` on Vercel).

