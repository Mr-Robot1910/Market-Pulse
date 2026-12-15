# MarketPulse

**B2B Sales & Marketing Intelligence Platform (Account-Based Marketing for a Jewellery ERP Vendor)**

---

## Problem Statement

Selling enterprise ERP software to jewellery businesses—such as multi-branch retail jewellers, bullion wholesalers, and diamond/gold manufacturers—involves long sales cycles and multiple decision-makers (owners, finance heads, inventory managers, and IT leads). Traditional CRMs track individual form submissions, which means sales teams miss crucial buying signals when multiple people from the same jewellery company quietly research ERP pricing, GST/hallmarking compliance, or multi-store inventory modules across the vendor's website.

**MarketPulse** solves this by shifting focus from isolated clicks to **account-level intelligence**. It aggregates website activities per company, computes explainable buying-intent scores (`intentScore`, `intentLevel`, and `scoreBreakdown`), helps marketing teams target high-intent accounts with focused campaigns, guides sales reps through leads and follow-up tasks, and surfaces real-time alerts and MongoDB-powered analytics on a unified dashboard.

---

## Core Features

- **Role-Based Access Control (RBAC)**: JWT authentication with four distinct roles—`Admin`, `SalesManager`, `SalesRep`, and `MarketingManager`.
- **Target Account Directory (`Companies` & `Contacts`)**: Track jewellery businesses (`Prospect`, `Customer`, `Inactive`), company sizes, assigned owners, soft archiving (`isArchived`), and decision-maker contacts.
- **Website Activity Tracking & Buying-Intent Engine**: Ingest deduplicated tracking events (`eventId`, returning `200 "duplicate ignored"` on repeats) via `POST /api/activities` from the vendor website (and simulated `demo-site/`), computing `intentScore` (0–100), `intentLevel` (`Low` 0–39, `Medium` 40–69, `High` 70–100), and `scoreBreakdown`.
- **Lead Pipeline Management**: Track qualified opportunities with `estimatedValue`, `expectedCloseDate`, `followUpDate`, and timestamped collaboration `notes`.
- **Account-Based Campaigns**: Run targeted campaigns with `minIntentScore` thresholds and track per-account engagement via `CampaignAccounts`.
- **Task Management**: Assign and track follow-ups (`Pending`, `In Progress`, `Completed`, `Overdue`) linked to either a company or a lead.
- **Real-Time Notifications**: Live Socket.IO alerts when an account crosses an intent threshold, a lead is assigned, or a task becomes due.
- **Analytics Dashboard**: Live KPIs and charts powered directly by MongoDB aggregation pipelines (never hardcoded).

---

## Tech Stack

- **Runtime**: Node.js 20 LTS (JavaScript)
- **Frontend**: React (Vite), React Router, Axios, Tailwind CSS v3, Recharts, Socket.IO Client
- **Backend**: Node.js, Express, Mongoose, JWT, bcrypt, Socket.IO, express-validator, Multer (optional CSV import)
- **Database**: MongoDB (local instance for development; MongoDB Atlas for deployment)

---

## Project Structure

```text
MarketPulse/
├── backend/              # Express + Mongoose API & Socket.IO server (JavaScript)
│   ├── config/           # Environment, MongoDB, and Socket.IO setup
│   ├── controllers/      # HTTP request parsing and response formatting
│   ├── middleware/       # Auth, RBAC, ObjectId validation, error handling
│   ├── models/           # Mongoose schemas and indexes
│   ├── routes/           # Express route definitions + express-validator rules
│   ├── services/         # Business logic, intent scoring, DB aggregations
│   └── utils/            # Response helpers, custom errors, constants
├── frontend/             # React (Vite) + Tailwind CSS v3 SPA (JavaScript)
│   ├── public/           # Static assets
│   └── src/
│       ├── api/          # Axios client and API service modules
│       ├── components/   # Reusable UI, layout, charts, badges
│       ├── context/      # AuthContext and SocketContext
│       ├── hooks/        # Custom React hooks
│       ├── pages/        # 13 application pages
│       └── utils/        # Formatters and UI helpers
├── demo-site/            # Simulated jewellery ERP marketing site (SuvarnaERP tracker)
├── docs/                 # Architecture & learning documentation
│   ├── ER-diagram.md     # MongoDB collection schema & Mermaid ER diagram
│   ├── wireframes.md     # Page-by-page UI wireframes & role matrix
│   └── learning/         # Milestone-by-milestone mentor guides & interview Q&A
└── .gitignore            # Excludes node_modules, .env, dist, and logs
```

---

## Setup & Installation (Placeholder)

> Setup commands and environment variable instructions will be completed as the backend and frontend are scaffolded in upcoming milestones.

### Prerequisites
- Node.js 20 LTS
- npm
- MongoDB (running locally for development; MongoDB Atlas URI for Stage 11 deployment)

### Setup Steps
1. Install frontend dependencies and start the Vite development server:
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev
   ```
2. Configure `backend/.env` from `backend/.env.example` (`PORT`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`).
3. Install backend dependencies, run foundation tests, and start the Express API server:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm test
   npm run dev
   ```
4. Wire live authentication and frontend API integration in Stage 4.

---

## Stage 11 Security Hardening Checklist

- [ ] **Per-company tracking key on `POST /api/activities`**: Require and verify a per-company `trackingKey` (e.g., `Company.trackingKey` matched against `x-tracking-key` header / payload) on public activity ingestion. Not yet enforced in Stage 6 so domain-based `demo-site/` tracking works cleanly during development.
- [ ] **Production CORS & environment secrets**: Restrict `CLIENT_URL` and `DEMO_SITE_URL` to deployed HTTPS origins and enforce strong `JWT_SECRET` rotation.

---

## Documentation Index

- [Entity-Relationship Diagram](docs/ER-diagram.md)
- [UI Wireframes & Role Matrix](docs/wireframes.md)
- [Milestone 1 Learning Guide](docs/learning/milestone-1.md)
- [Milestone 2 Learning Guide](docs/learning/milestone-2.md)
- [Milestone 3 Learning Guide](docs/learning/milestone-3.md)
- [Milestone 4 Learning Guide](docs/learning/milestone-4.md)
- [Milestone 5 Learning Guide](docs/learning/milestone-5.md)
- [Milestone 6 Learning Guide](docs/learning/milestone-6.md)
