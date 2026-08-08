# WhatsApp AI Business Assistant

A self-serve SaaS platform that lets small businesses connect their WhatsApp number and deploy an AI assistant to answer customer questions, take orders, and book appointments without needing a full support team.

## Project Vision

This product helps small businesses in Pakistan and beyond automate repetitive WhatsApp conversations such as:
- business hours and location
- pricing and availability
- product or service questions
- appointment requests
- handoff to a human when needed

The MVP focuses on a simple, reliable experience that can be tested with real businesses quickly.

## Core Product Flow

1. A business signs up
2. They complete a short onboarding wizard
3. They connect their WhatsApp number
4. The AI assistant starts responding to customer messages
5. The owner can monitor conversations and take over manually when needed

## Tech Stack

- Frontend: Next.js (App Router), Tailwind CSS
- Backend: Express + TypeScript
- Database: PostgreSQL + Prisma
- Cache/Queue: Redis + BullMQ
- AI: Claude API
- Messaging: Meta WhatsApp Business Cloud API
- Billing: Stripe
- Auth: JWT + bcrypt
- Validation: Zod

## Project Structure

- backend/: Express API and business logic
- frontend/: Next.js dashboard and landing pages
- shared/: shared types
- prisma/: database schema and Prisma configuration

## Current Development Focus

The MVP includes:
- authentication
- onboarding flow
- WhatsApp webhook handling
- basic AI replies
- conversation dashboard
- human handoff
- billing and usage limits

## Local Development

### Prerequisites
- Node.js 18+
- Docker and Docker Compose
- npm

### Setup

```bash
# Start supporting services
docker-compose up -d

# Install dependencies
cd backend && npm install
cd ../frontend && npm install

# Copy environment files
cp .env.example backend/.env.local
cp frontend/.env.example frontend/.env.local

# Run the app
# Terminal 1
cd backend && npm run dev

# Terminal 2
cd frontend && npm run dev
```

### Default URLs
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001

## Roadmap

### Phase 1 - Foundation
- project setup
- auth
- basic backend API
- WhatsApp webhook receiver
- AI reply flow

### Phase 2 - Onboarding and Knowledge Base
- business setup wizard
- knowledge base input
- working hours and multi-language support

### Phase 3 - Dashboard and Handoff
- conversation feed
- human takeover flow
- basic analytics

### Phase 4 - Billing and Pilot
- Stripe integration
- free trial and paid plan limits
- test with real beta users

## Notes

This repo is being built as a fresh foundation for the product plan above. The goal is to ship a simple but real MVP before expanding into more advanced features.
