# Milestone 1 Learning Guide: Requirements, Data Modeling & Architecture Planning

---

## 1. What This Milestone Does in Business Terms

Before writing a single line of application code, software teams align on **who uses the product, what data it stores, and how every screen works**.

For **MarketPulse**, our client is a fictional B2B **jewellery ERP software vendor**. Selling ERP software to jewellery businesses (retail chains, bullion dealers, diamond manufacturers) is expensive and slow—multiple people at a target company research the vendor's website before ever booking a demo.

In Milestone 1, we translated that business problem into:
1. A clean **project skeleton** (`backend/`, `frontend/`, `demo-site/`, `docs/`) so marketing tracking, backend APIs, and the React dashboard stay neatly separated.
2. A **9-collection database blueprint** (`docs/ER-diagram.md`) capturing target companies, contacts, buying-intent scores (`intentScore`, `intentLevel`, `scoreBreakdown`), website activities, leads, ABM campaigns, tasks, notifications, and team roles (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`).
3. **13 page wireframes** (`docs/wireframes.md`) mapping out every screen and who is allowed to access it.
4. **Git hygiene** (`.gitignore`) so secrets like database passwords never leak into version control.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Layered Backend (`routes → middleware → controllers → services → models`)
- **What we chose**: Separate `routes/`, `middleware/`, `controllers/`, `services/`, and `models/` folders.
- **Alternative**: Put database queries and scoring logic directly inside Express route handlers (`app.post('/api/activities', ...)`).
- **Why this choice**: Keeping business logic (like intent score calculation) inside `services/` means controllers only handle HTTP (`req`/`res` and status codes), routes only map URLs + validation, and the same service function can later be called by a REST API, a Socket.IO event, or a CSV import job without duplicating code.

### Decision 2: `CampaignAccounts` as a Separate Join Collection (Referencing vs. Embedding)
- **What we chose**: A dedicated `CampaignAccounts` collection linking `campaignId` and `companyId`, with a compound unique index `(campaignId, companyId)`.
- **Alternative**: Store an array of `companyIds` inside each `Campaign` document.
- **Why this choice**: A large campaign can target hundreds or thousands of companies, and we need per-company campaign tracking (`status`: `Targeted`, `Engaged`, `Converted`, `OptedOut`, plus `lastEngagementAt`). A separate collection avoids growing `Campaign` documents toward MongoDB's 16 MB limit, prevents duplicate targeting via the unique compound index, and makes querying "which campaigns is Company X in?" fast in both directions.

### Decision 3: Embedded `notes` Array in `Leads`
- **What we chose**: Embed `notes: [{ text, createdBy, createdAt }]` directly inside the `Leads` document.
- **Alternative**: Create a 10th collection called `LeadNotes`.
- **Why this choice**: A lead typically has a small, bounded number of sales notes, and notes are always read together with the lead itself. Embedding lets us fetch a lead and its entire note history in **one MongoDB query** instead of joining two collections. (Notice the contrast: bounded child data → embed; unbounded or many-to-many data like `Activities` and `CampaignAccounts` → separate collection.)

### Decision 4: `Activities.eventId` Unique Index for Idempotency
- **What we chose**: Require a unique `eventId` on every tracked website activity.
- **Alternative**: Trust the frontend tracker to send each click only once.
- **Why this choice**: Networks fail and browsers retry requests. If a prospect clicks "Request Demo" and the browser sends the request twice, a unique index on `eventId` ensures MongoDB stores it **only once**, preventing inflated `intentScore` numbers.

### Decision 5: Soft Delete (`isArchived`) on `Companies` & `isActive` on `Users`
- **What we chose**: Boolean flags (`isArchived` on `Companies`, `isActive` on `Users`) instead of hard `deleteOne()`.
- **Alternative**: Permanently delete companies and users from MongoDB.
- **Why this choice**: If you delete a company or a sales rep who left the company, past `Leads`, `Activities`, `Tasks`, and `CampaignAccounts` would point to broken ObjectIds (orphan references), ruining dashboard revenue and historical analytics.

### Decision 6: JavaScript + Node 20 LTS + Tailwind CSS v3 + Local MongoDB First
- **What we chose**: Plain JavaScript across MERN, Node 20 LTS, Tailwind CSS v3, and local MongoDB during development (switching to Atlas URI in `.env` at Stage 11 deployment).
- **Alternative**: TypeScript + Tailwind v4 + cloud Atlas from Day 1.
- **Why this choice**: Using one language (JavaScript) reduces boilerplate and lets us move faster across all 11 milestones while keeping clean structure via JSDoc/validation. Developing against local MongoDB works offline, starts in milliseconds, and mirrors the exact Mongoose code we will deploy to Atlas later just by swapping `MONGO_URI` in `.env`.

---

## 3. Planned Request-to-Response Flow (Applied Starting Stage 3)

> Stage 1 creates the planning docs and folder skeleton—no REST endpoints exist yet. Here is the standard pipeline every API route will follow starting in Stage 3 (Backend):

```text
React (Axios)
   │  HTTP request + JWT Authorization header
   ▼
Express Route (routes/*.routes.js)
   │  Matches URL + HTTP method, runs express-validator rules
   ▼
Middleware (middleware/*.js)
   │  1. verifyJWT (attaches req.user)
   │  2. authorizeRoles('Admin', 'SalesManager', ...)
   │  3. validateObjectId(':id') -> returns 400 if malformed
   ▼
Controller (controllers/*.controller.js)
   │  Extracts clean params/body, calls service, never writes DB queries
   ▼
Service (services/*.service.js)
   │  Executes business rules (e.g., intent scoring, ownership checks)
   ▼
Mongoose Model (models/*.model.js) ──► MongoDB
   │  Validates schema, enforces unique indexes, runs queries/aggregations
   ▼
Response Formatter (utils/apiResponse.js)
   │  Returns consistent JSON: { success: true/false, data, message }
```

---

## 4. Key Schema & Config Snippets Explained

### A. `.gitignore` Exception Pattern
```gitignore
.env
.env.local
.env.*.local
!.env.example
```
- **Why `!.env.example` matters**: By ignoring `.env` we protect database URIs and JWT secrets from ever being pushed to GitHub. Adding `!.env.example` tells Git: *"Still track the template file `.env.example` (which has dummy keys and empty values) so teammates know which environment variables are required."*

### B. `Tasks` Single-Reference Rule (`relatedCompany` OR `relatedLead`)
In `docs/ER-diagram.md`, `Tasks` has two optional foreign keys: `relatedCompany` and `relatedLead`.
- **Why not a generic `relatedId` string?** Storing an explicit `relatedCompany` or `relatedLead` lets Mongoose `.populate('relatedCompany', 'name intentLevel')` work natively and cleanly, while a pre-save validation check ensures **at least one (and only one)** of the two is provided.

---

## 5. 10 Likely Placement Interview Questions & Model Answers

1. **Q: Why did you choose MongoDB over a relational database like PostgreSQL for MarketPulse?**
   **A:** MarketPulse stores flexible website activity `metadata` (UTMs, page properties, referrers), structured `scoreBreakdown` objects, and embedded lead `notes` whose shape evolves quickly. MongoDB's document model maps naturally to JavaScript JSON objects, while Mongoose still gives us strict schemas, enums, and indexes where needed.

2. **Q: In MongoDB, when do you embed a subdocument vs. reference another collection?**
   **A:** Embed when the child data is small, bounded, and almost always read with the parent—like `notes` inside `Leads`. Reference a separate collection when the child data grows without limit or needs independent querying—like `Activities` per `Company` or `CampaignAccounts` linking `Campaigns` and `Companies`.

3. **Q: Why did you create `CampaignAccounts` instead of storing an array of company IDs inside `Campaigns`?**
   **A:** Each company inside a campaign has its own relationship state (`status`: Targeted/Engaged/Converted, `addedAt`, `lastEngagementAt`). Putting that in `CampaignAccounts` with a compound unique index on `(campaignId, companyId)` prevents duplicates, avoids document bloat, and makes per-campaign funnel aggregations fast.

4. **Q: What is idempotency, and how does `Activities.eventId` enforce it?**
   **A:** Idempotency means processing the same request multiple times produces the exact same result as processing it once. By putting a unique index on `eventId` in `Activities`, retried tracking requests from the browser are safely rejected as duplicates instead of inflating a company's `intentScore`.

5. **Q: Why separate `controllers/` and `services/` instead of putting everything in `routes/`?**
   **A:** Separation of concerns. Routes handle URL mapping and input validation, controllers handle HTTP request/response formatting, and services hold reusable business logic (like intent scoring). This makes the codebase easier to test, read, and reuse across REST endpoints and Socket.IO handlers.

6. **Q: Why use `isArchived` on `Companies` and `isActive` on `Users` instead of deleting records?**
   **A:** Hard-deleting a company or user breaks foreign-key references in `Leads`, `Tasks`, `Activities`, and audit logs. Soft archiving hides inactive records from active workflows while preserving historical reporting accuracy.

7. **Q: What is the difference between Authentication and Authorization in your design?**
   **A:** Authentication verifies *who* you are (login with email/password + JWT token). Authorization verifies *what* your role (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`) allows you to do—for example, only `Admin` can access User Management.

8. **Q: Why should `.env` be in `.gitignore` while `.env.example` is committed?**
   **A:** `.env` holds real secrets (JWT secret, MongoDB Atlas credentials) that must never enter Git history. `.env.example` documents the required variable *names* with safe placeholder values so anyone cloning the repo can set up the project immediately.

9. **Q: Why compute dashboard metrics with MongoDB Aggregation Pipelines instead of fetching all documents into Node.js?**
   **A:** Fetching thousands of `Companies` or `Activities` into Node.js wastes memory and network bandwidth. MongoDB aggregation pipelines (`$match`, `$group`, `$sort`) run inside the database engine and return only the summarized counts and chart series.

10. **Q: Why validate MongoDB `ObjectId`s in middleware before querying the database?**
    **A:** Passing an invalid string like `/api/companies/abc` to `Model.findById()` throws a Mongoose `CastError` (which looks like a 500 server crash if unhandled). Validating `mongoose.Types.ObjectId.isValid(id)` upfront returns a clean `400 Bad Request` and saves an unnecessary DB round-trip.
