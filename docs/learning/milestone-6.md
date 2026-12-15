# Milestone 6 Learning Guide: Website Activity Tracking, Buying-Intent Scoring & Simulated Vendor Site

---

## 1. What This Milestone Does in Business Terms

In Milestone 5, **MarketPulse** connected target jewellery businesses (`Companies`) and decision-makers (`Contacts`) to live MongoDB storage—but every company's `intentScore` stayed at `0` (`Low`), `scoreBreakdown` remained empty, and the **Activity Timeline** tab was still waiting for real tracking data.

Milestone 6 brings the core **Account-Based Intelligence (ABI)** engine to life:
1. **Brief-Aligned Intent Scoring Engine (`backend/services/intentScoring.service.js`)**:
   - Canonical `Activity.eventType` enum & default weights:
     - `HOMEPAGE_VISIT`: **5**
     - `PRODUCT_VISIT`: **10**
     - `PRICING_VISIT`: **20**
     - `BROCHURE_DOWNLOAD`: **15**
     - `CONTACT_SUBMIT`: **30**
     - `REPEAT_VISIT`: **10**
   - Total `intentScore` is capped at **100** (`Low` `0–39`, `Medium` `40–69`, `High` `70–100`), with optional time-decay behind `INTENT_RECENCY_DECAY_ENABLED` (default `false`), and saves an itemized `scoreBreakdown`.
2. **Idempotent Public Activity Ingestion (`POST /api/activities`)**:
   - Accepts deduplicated events keyed by `eventId`, resolves target companies by `companyId`, `domain`, or visitor work `email` (automatically linking matching `Contacts`), returns **`200 OK` with `"duplicate ignored"`** on repeated `eventId` without reprocessing or rescoring, and generates `intent_spike` `Notification` records when an account crosses upward into `Medium` or `High` intent.
   - `GET /api/activities`, `GET /api/activities/company/:companyId`, and `POST /api/activities/company/:companyId/recalculate` remain JWT-authenticated and RBAC-scoped.
3. **Simulated Jewellery ERP Marketing Site (`demo-site/`)**: Built **SuvarnaERP**, a standalone vendor marketing portal served at `/demo-site/` with `tracker.js` mapping friendly marketing actions to canonical `Activity.eventType` names, posting to `POST /api/activities`, displaying live score updates, and providing a **Replay Last `eventId`** button to prove `200 duplicate ignored` idempotency in action.
4. **Live Company Detail Activity & Intent UI (`CompanyDetailPage.jsx` & `LogActivityModal.jsx`)**: Replaced Stage 6 placeholders with live `scoreBreakdown` cards, a filterable/paginated **Activity Timeline** tab, a `+ Log Activity` simulation modal, one-click `Recalculate`, and a direct link to test the account on `/demo-site/`.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Public `POST /api/activities` With `200 "duplicate ignored"` Idempotency
- **What we chose**: Expose `POST /api/activities` publicly (protected by `trackingRateLimiter`, `express-validator`, route-scoped CORS, and mandatory `eventId`), returning `201 Created` for new events and **`200 OK` (`message: "duplicate ignored"`)** without reprocessing or rescoring when `eventId` already exists (while `GET /api/activities` remains behind `verifyJWT` + RBAC). Note: `/track` was removed in favor of the single brief-aligned `POST /api/activities` endpoint.
- **Alternative**: Require a team JWT token on `POST /api/activities`, or fail retries with `409 Conflict`.
- **Why this choice**: External prospects browsing `demo-site/` do not have internal MarketPulse JWTs, and browser/beacon retries expect a clean `200` acknowledgment (`"duplicate ignored"`) so clients stop retrying without throwing errors, while `intentScore` never double-counts.

### Decision 2: Flat Brief Intent Weights by Default With Optional Recency-Decay Flag
- **What we chose**: Sum canonical `EVENT_WEIGHTS` capped at `100` by default (`INTENT_RECENCY_DECAY_ENABLED=false`), while keeping `getRecencyMultiplier()` available behind `INTENT_RECENCY_DECAY_ENABLED=true`.
- **Alternative**: Always decay older events by default, or use `$inc` blindly on `Company.intentScore`.
- **Why this choice**: Defaulting to exact additive brief weights (`5+10+20+15+30 = 80, High`) keeps scores predictable and immediately explainable in `scoreBreakdown`, while recomputing from the `Activities` collection lets teams enable time-decay later via `.env` without rewriting ingestion code.

### Decision 3: Domain & Work-Email Attribution + Automatic Contact Matching
- **What we chose**: `resolveCompanyAndContact()` accepts `companyId`, `domain`, or `email` (extracting `zaverijewels.in` from `rajesh@zaverijewels.in`), matches `Company.domain`, and automatically links `contactId` if a `Contact` with that exact email exists under the company.
- **Alternative**: Require external websites to know internal MongoDB `companyId` ObjectIds.
- **Why this choice**: A marketing site knows a visitor's domain or work email from a demo inquiry form, never an internal database `_id`. Mapping by normalized `domain` rolls website clicks up to the B2B account automatically.

### Decision 4: Per-Company Tracking Key Deferred to Stage 11 Security Hardening
- **What we chose**: Document clearly that **per-company `trackingKey` verification on public `POST /api/activities` is not yet enforced in Stage 6** (added to the Stage 11 Security Hardening Checklist in `README.md`), while protecting the endpoint today with rate limiting, strict `express-validator` rules, and archived-company guards.
- **Alternative**: Require a secret `trackingKey` header on `POST /api/activities` immediately in Stage 6.
- **Why this choice**: Keeping Stage 6 domain-based allows `demo-site/` and existing target accounts to work seamlessly during feature development, while tracking `trackingKey` / origin allowlisting explicitly for Stage 11 production hardening ensures it is not forgotten.

### Decision 5: Separate Pre-Global CORS Path for `POST /api/activities` Only
- **What we chose**: In `backend/app.js`, `(req.method === 'POST' || req.method === 'OPTIONS') && req.path === '/api/activities'` bypasses the global `CLIENT_URL`-restricted CORS middleware and uses `cors({ origin: true })`, while `GET /api/activities` and all other `/api/*` routes stay strictly locked to `CLIENT_URL`.
- **Alternative**: Open global CORS to `*` across all `/api/*` endpoints.
- **Why this choice**: Preserves strict origin protection on authenticated CRM data while allowing `demo-site/` or any external marketing domain to send tracking beacons cleanly.

---

## 3. Website Tracking & Intent Scoring Pipeline

```text
Visitor on SuvarnaERP (demo-site/tracker.js) OR Sales/Marketing User (+ Log Activity Modal)
   │  Maps friendly action -> canonical eventType (HOMEPAGE_VISIT, PRICING_VISIT, ...)
   ▼
POST /api/activities (public, rate-limited, route-scoped CORS)
   │
   ├── 1. express-validator + validateRequest (eventId, eventType in EVENT_TYPES) ──► 400
   ├── 2. Activity.findOne({ eventId }) ──► If found: 200 OK { message: "duplicate ignored" }
   ├── 3. resolveCompanyAndContact (companyId / domain / email -> Company & Contact)
   │        └── Missing company -> 404 | Archived company -> 400 | Contact mismatch -> 400
   ├── 4. Activity.create({ eventId, companyId, contactId, eventType, points, ... })
   │        └── Concurrent 11000 race on eventId -> 200 OK { message: "duplicate ignored" }
   ▼
recalculateCompanyIntent(companyId)
   ├── Sums activity points (flat weights by default; recency decay if flag enabled)
   ├── Caps intentScore (0..100), derives intentLevel (Low 0-39 / Medium 40-69 / High 70-100)
   ├── Updates Company.intentScore, intentLevel, scoreBreakdown
   └── If upward tier crossing -> creates deduplicated Notification (type: 'intent_spike')
```

---

## 4. Verification (Offline Tests, Frontend Build & Live Smoke Script)

### Offline Backend Tests & Frontend Build
```powershell
npm --prefix backend test
npm --prefix frontend run build
```
- `backend/tests/activities.test.js` verifies the `Activity` `eventType` enum and `ER-diagram.md` fields (`intentScore`, `intentLevel`, `scoreBreakdown`), the brief example (`5+10+20+15+30 = 80, High`), `Low`/`Medium`/`High` boundaries, `100` cap, optional `applyRecencyDecay` flag, `200 "duplicate ignored"` without reprocessing/rescoring, public `POST /api/activities` CORS & validation, authenticated `GET /api/activities` + `SalesRep` `403` scoping, and `/demo-site/` serving.

### Live Server Smoke Test (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-activities.ps1
```
- Verifies `GET /demo-site/`, `401` on unauthenticated `GET /api/activities`, public `POST /api/activities` brief progression (`35 Low` -> `200 duplicate ignored` -> `80 High`), persisted `intent_spike` `Notification`, `SalesRep` `403` isolation, 5-event deduplicated timeline retrieval, and automatic cleanup.

---

## 5. 10 Likely Placement Interview Questions & Model Answers

1. **Q: Why does repeated `eventId` return `200` `"duplicate ignored"` instead of `500` or forcing the client to treat retries as failures?**
   **A:** Tracking beacons and browser retries should succeed idempotently. Checking `eventId` (backed by a MongoDB unique index) and returning `200` `"duplicate ignored"` without creating another `Activity` or recalculating `intentScore` tells the client the event is safely accounted for while protecting score accuracy.

2. **Q: Why put `enum: EVENT_TYPES` on `Activity.model.js` as well as in `express-validator`?**
   **A:** Defense in depth. Route validation catches malformed HTTP payloads with a clean `400` response, while the Mongoose schema enum ensures seed scripts, imports, and internal services can never persist non-canonical event names.

3. **Q: How does `demo-site/` attribute an anonymous website visit to a specific `Company` without exposing database IDs?**
   **A:** `POST /api/activities` accepts a normalized `domain` (e.g., `zaverijewels.in`) or extracts the domain from a submitted work `email` (e.g., `rajesh@zaverijewels.in`), matching `Company.domain`—and automatically links `contactId` if a `Contact` with that email already exists.

4. **Q: Why is `POST /api/activities` public while `GET /api/activities` requires JWT?**
   **A:** External prospects browsing the marketing site do not have employee logins, so ingestion (`POST`) must be public and rate-limited. Reading account timelines (`GET`) exposes internal sales intelligence and therefore requires `verifyJWT` plus `SalesRep` territory scoping.

5. **Q: What security risk exists with unauthenticated domain-based tracking, and how will Stage 11 address it?**
   **A:** Without a per-company `trackingKey` or signed origin check, an external caller who knows a company's domain could submit synthetic events. Stage 6 mitigates abuse with `trackingRateLimiter` and strict schema validation, and Stage 11 adds per-company `trackingKey` verification (`x-tracking-key`) and domain allowlisting.

6. **Q: Why recompute `intentScore` from `Activities` instead of using `$inc` on `Company`?**
   **A:** Recomputing from the `Activities` log keeps `scoreBreakdown` auditable, supports toggling `INTENT_RECENCY_DECAY_ENABLED`, and prevents score drift under concurrent updates or event cleanup.

7. **Q: How did you configure CORS so `POST /api/activities` works from `demo-site/` without opening `GET /api/activities`?**
   **A:** In `backend/app.js`, only `POST` and `OPTIONS` on `/api/activities` skip the `CLIENT_URL`-restricted CORS middleware and use `cors({ origin: true })`, keeping all `GET` and CRM mutation routes locked to `CLIENT_URL`.

8. **Q: Why trigger `intent_spike` notifications only on upward tier crossings (`Low -> Medium` or `< High -> High`)?**
   **A:** Notifying reps on every click causes alert fatigue. Triggering once per upward tier crossing surfaces meaningful buying momentum while keeping notifications high-signal.

9. **Q: Why cap `intentScore` at `100` while storing `rawScore` in `scoreBreakdown`?**
   **A:** Capping at `100` provides a consistent `0–100` scale for the `Low (0–39) / Medium (40–69) / High (70–100)` tiers and UI progress bars, while `rawScore` shows total accumulated activity volume.

10. **Q: Why keep `demo-site/tracker.js` as an external script instead of inline `<script>` tags?**
    **A:** `helmet()` enforces a `Content-Security-Policy` (`script-src 'self'`) by default. External `.js` and `.css` files work cleanly under strict CSP without weakening backend security headers.
