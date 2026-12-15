# Milestone 3 Learning Guide: Backend Foundation, 9 Mongoose Models & Core Middleware

---

## 1. What This Milestone Does in Business Terms

While Stage 2 built the React App Shell for our B2B jewellery ERP sales intelligence platform, a frontend alone cannot store accounts, verify team roles, prevent duplicate tracking clicks, or protect customer data.

Milestone 3 lays the **Node.js + Express + Mongoose backend foundation** for **MarketPulse**:
1. **Environment & Database Configuration (`config/`)**: Centralizes `PORT`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, Mongoose connection lifecycle, and Socket.IO initialization (`initSocket`, `getIO`).
2. **All 9 Domain Models (`models/`)**: Encodes `User`, `Company`, `Contact`, `Lead`, `Activity`, `Campaign`, `CampaignAccount`, `Task`, and `Notification` with strict enums, embedded `Lead.notes`, `Task` single-reference XOR validation, and critical unique/compound indexes.
3. **Security & Validation Middleware (`middleware/`)**: Enforces JWT verification (`verifyJWT`), role-based access control (`authorizeRoles`), ObjectId sanitization (`validateObjectId`), `express-validator` error formatting (`validateRequest`), and unified error handling (`notFoundHandler`, `errorHandler`).
4. **Health Check & App/Server Split (`app.js`, `server.js`, `routes/health.routes.js`)**: Separates Express app creation from HTTP/Socket.IO port binding and exposes `GET /api/health` using our standard `routes → controllers → services` pipeline.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Separating `app.js` from `server.js`
- **What we chose**: `createApp()` in `backend/app.js` builds and returns the configured Express application, while `backend/server.js` connects to MongoDB, attaches Socket.IO to an HTTP server, and binds `PORT`.
- **Alternative**: Put `mongoose.connect(...)`, `app.listen(...)`, and route wiring all inside a single `server.js` file.
- **Why this choice**: Separating `createApp()` from `server.js` allows automated tests (`node --test`) to exercise Express routes and middleware in-memory without opening real network ports or requiring a live database connection on import.

### Decision 2: `passwordHash` Hidden via `select: false` AND `toJSON` Transform
- **What we chose**: On `User.model.js`, `passwordHash` has `select: false` (excluded from normal Mongoose queries) **and** the schema's `toJSON` / `toObject` transform deletes `passwordHash` and `__v`.
- **Alternative**: Rely only on manually removing `passwordHash` inside individual controllers.
- **Why this choice**: Defense in depth. Even if a future controller calls `User.create(...)` or explicitly selects `passwordHash` during login and accidentally passes the document to `res.json()`, `toJSON` guarantees the bcrypt hash is never leaked in an API response.

### Decision 3: Active-User Check Inside `verifyJWT`
- **What we chose**: After verifying the JWT cryptographic signature, `verifyJWT` queries `User.findById(userId).select('-passwordHash')` and confirms `user.isActive === true`.
- **Alternative**: Trust the decoded JWT payload (`req.user = decoded`) without checking the database.
- **Why this choice**: If an `Admin` deactivates a former employee (`isActive: false`) or changes their `role` in User Management, a stateless-only JWT would remain valid until expiration. Checking `User.findById` ensures revoked accounts are blocked immediately on their very next request (`401`).

### Decision 4: Mongoose Pre-Validate Hooks for Cross-Field Domain Rules
- **What we chose**:
  - `Task.model.js` uses a `pre('validate')` hook so a task must reference **exactly one** of `relatedCompany` or `relatedLead` (XOR rule).
  - `Campaign.model.js` validates that `endDate >= startDate` when both dates are set.
- **Alternative**: Enforce these rules only in frontend form code or duplicate `if` checks inside controllers.
- **Why this choice**: Keeping structural invariants inside the Mongoose schema guarantees data integrity whether a record is created via REST API, seed script, or CSV import.

### Decision 5: Centralized `errorHandler` Mapping Database & Auth Errors to HTTP Codes
- **What we chose**: A single `errorHandler` in `backend/middleware/error.middleware.js` maps `AppError`, Mongoose `ValidationError` (`400`), `CastError` (`400`), MongoDB duplicate key `11000` (`409`), and JWT errors (`401`) into `{ success: false, message, details }`.
- **Alternative**: Write `try { ... } catch (err) { res.status(500)... }` inside every controller.
- **Why this choice**: Combined with `asyncHandler`, controllers stay concise and focused on the happy path while every failure produces a predictable JSON shape for the React Axios client.

---

## 3. Request & Error Pipeline (Implemented in Stage 3)

```text
Incoming HTTP Request
   │
   ▼
Express Global Middleware (app.js)
   │  helmet() → cors(CLIENT_URL) → express.json() → morgan()
   ▼
API Router (/api/health, /api/companies, future /api/auth, ...)
   │  verifyJWT (Stage 4) → authorizeRoles (Stage 4) → validateObjectId(':id') → validateRequest
   ▼
Controller (controllers/*.controller.js)
   │  Calls service, sends standardized response via sendSuccess()
   ▼
Service (services/*.service.js) ──► Mongoose Models (models/*.model.js)
   │
   ├── Unmatched route ──► notFoundHandler (404 AppError)
   │
   └── Any thrown/next(err) ──► errorHandler ──► Standardized { success: false, message, details }
```

### Concrete Flow: `POST /api/companies`

```text
1. Client sends POST /api/companies
   Body: { "name": "Zaveri Jewels", "domain": "zaverijewels.in", "industry": "Retail Jewellery",
           "companySize": "51-200", "status": "Prospect", "city": "Mumbai", "annualRevenue": 25000000 }
   │
   ▼
2. Global Middleware (backend/app.js)
   - helmet() sets security headers
   - cors() checks CLIENT_URL origin
   - express.json() parses JSON body into req.body
   │
   ▼
3. Router & Validation (backend/routes/company.routes.js)
   - Mounted at /api/companies via backend/routes/index.js
   - createCompanyValidation checks:
     • name: non-empty trimmed string
     • domain: required valid hostname (e.g. zaverijewels.in)
     • companySize / status / website / annualRevenue / assignedTo: optional format/enum checks
   - validateRequest runs validationResult(req); on errors → next(AppError('Validation failed', 400, details))
   │
   ▼
4. Controller (backend/controllers/company.controller.js → createCompany)
   - Wrapped in asyncHandler so any rejected promise forwards to errorHandler
   - Passes req.body (and req.user?._id once Stage 4 JWT auth is mounted) to companyService.createCompany()
   │
   ▼
5. Service (backend/services/company.service.js → createCompany)
   - Normalizes domain to lowercase/trimmed
   - Checks Company.findOne({ domain: normalizedDomain }); if found → throws 409 AppError
   - Calls Company.create(...) to validate schema & insert into MongoDB `companies` collection
   │   (MongoDB unique index on `domain` also guarantees uniqueness under concurrent writes)
   │
   ▼
6. Response (backend/utils/apiResponse.js → sendSuccess)
   - HTTP 201 Created:
     { "success": true, "message": "Company created successfully", "data": { "_id": "...", ... } }
   - Or via errorHandler: 400 (validation error) / 409 (duplicate domain)
```

---

## 4. Key Code & Schema Rules Explained

### A. Why `Company` Uses Unique `domain` (Required) Alongside Optional `website`
- **`domain` (required, unique, lowercase)**: Normalized hostname like `zaverijewels.in`. B2B account-based intelligence relies on matching website visitors, tracking events (`demo-site/`), and contact work emails (`rajesh@zaverijewels.in`) back to a single canonical company. A full URL cannot safely enforce uniqueness (`https://zaverijewels.in/`, `http://www.zaverijewels.in`, and `https://zaverijewels.in/pricing` would look like 3 different strings), whereas normalized `domain` cleanly prevents duplicate company records.
- **`website` (optional URL)**: Stores the clickable full homepage URL (e.g. `https://www.zaverijewels.in`) for display in the UI without carrying uniqueness responsibility.

### B. Critical Indexes Preventing Duplicate Data & Slow Feeds
- **`Activity.eventId` (`unique: true`)**: Rejects duplicate tracking deliveries with MongoDB code `11000` (mapped to `409 Conflict` by `errorHandler`), making Stage 6 event ingestion idempotent.
- **`CampaignAccount` (`{ campaignId: 1, companyId: 1 }`, `unique: true`)**: Allows a jewellery company to join multiple campaigns while preventing duplicate membership inside the same campaign.
- **`Notification` (`{ userId: 1, isRead: 1, createdAt: -1 }`)**: Covers unread badge counts and sorted notification feeds in a single index scan.

### C. `Task` XOR Validation (`backend/models/Task.model.js`)
```js
const hasCompany = Boolean(this.relatedCompany);
const hasLead = Boolean(this.relatedLead);

if (hasCompany === hasLead) {
  this.invalidate(
    'relatedCompany',
    'A task must link to exactly one of relatedCompany or relatedLead'
  );
}
```
- `hasCompany === hasLead` is true when **both are null** (`false === false`) or **both are set** (`true === true`), cleanly enforcing the XOR invariant.

---

## 5. Verification (PowerShell & Automated Tests)

### PowerShell Smoke Test Commands
On Windows PowerShell, `curl.exe` often strips or mangles inline double-quoted JSON strings (`Malformed JSON in request body`). Use `Invoke-RestMethod` with `ConvertTo-Json`, or run the included smoke script from `backend/`:

```powershell
# Run the full automated smoke suite against http://localhost:5000 (or $env:MARKETPULSE_API_URL)
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-companies.ps1
```

Or run the requests manually in PowerShell:
```powershell
# 1. Health check (expect HTTP 200, database = "connected")
Invoke-RestMethod -Uri "http://localhost:5000/api/health" -Method Get

# 2. Create company (expect HTTP 201) — note city/state strings (not a nested location object)
$body = @{
  name = "Zaveri Jewels"
  domain = "zaverijewels.in"
  industry = "Retail Jewellery"
  companySize = "51-200"
  status = "Prospect"
  city = "Mumbai"
  state = "Maharashtra"
} | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:5000/api/companies" -Method Post -ContentType "application/json" -Body $body

# 3. Search + Pagination (expect HTTP 200 with total, page, limit, totalPages)
Invoke-RestMethod -Uri "http://localhost:5000/api/companies?search=zaveri&page=1&limit=10" -Method Get
```

### Expected Status Codes
- `GET /api/health` → **`200 OK`** (`data.database === "connected"`)
- `POST /api/companies` (new valid domain) → **`201 Created`** (returns `data._id`)
- `POST /api/companies` (duplicate `domain`) → **`409 Conflict`**
- `GET /api/companies?search=zaveri&page=1&limit=10` → **`200 OK`** (returns `companies`, `total`, `page`, `limit`, `totalPages`)
- Invalid payload or malformed ObjectId → **`400 Bad Request`**

### Common Causes of `400` and `500` Errors
- **`400 Bad Request`**:
  - Mangled JSON quoting from `curl.exe` in PowerShell (`entity.parse.failed` → `"Malformed JSON in request body"`).
  - Invalid `domain` format (must match hostname regex like `zaverijewels.in`, without `https://` or paths).
  - Invalid `companySize` (must be one of `1-10`, `11-50`, `51-200`, `201-500`, `500+`) or `status` (`Prospect`, `Customer`, `Inactive`).
  - `website` provided without `http://` or `https://` protocol.
  - Malformed `:id` parameter on `/api/companies/:id`.
- **`500 Internal Server Error`**:
  - Transient MongoDB Atlas TLS/network drops or IP allowlist rejections (`[db] MongoDB disconnected` / driver errors). In `NODE_ENV=production`, `errorHandler` hides raw driver errors and returns a generic `"Internal server error"`, while `NODE_ENV=development` surfaces the detailed error message for debugging.

---

## 6. 10 Likely Placement Interview Questions & Model Answers

1. **Q: Why did you split `app.js` and `server.js` in Express?**
   **A:** `app.js` creates and configures Express middleware and routes without calling `.listen()`, while `server.js` connects MongoDB, attaches Socket.IO, and binds the TCP port. This makes the Express app directly testable in isolation and keeps startup/shutdown logic separate from routing.

2. **Q: How does `errorHandler` distinguish operational errors from unexpected server bugs?**
   **A:** Operational errors (bad ObjectIds, unauthorized requests, missing routes, validation failures) are wrapped in our `AppError` class with explicit `statusCode` and `isOperational = true`. Unexpected runtime bugs default to `500`, log the stack trace on the server, and hide internal error messages in production.

3. **Q: Why return HTTP `409 Conflict` for MongoDB error code `11000`?**
   **A:** Error `11000` means a unique index constraint was violated (such as duplicate `User.email`, `Company.domain`, `Activity.eventId`, or `CampaignAccount` pair). `409 Conflict` accurately signals to the client that the resource already exists, rather than a generic `500` server crash.

4. **Q: What happens in Mongoose if you put `unique: true` on a schema field AND also call `schema.index({ field: 1 }, { unique: true })`?**
   **A:** Mongoose logs a duplicate index warning at startup because it attempts to build the same index twice. Defining `unique: true` in one place—on the field for single-field indexes and via `schema.index()` for compound indexes—keeps index definitions clean.

5. **Q: Why use `bcryptjs` `select: false` plus a `toJSON` transform on `User.passwordHash`?**
   **A:** `select: false` prevents queries like `User.find()` from fetching `passwordHash` by default, while `toJSON` ensures that even newly created documents or login queries that explicitly `.select('+passwordHash')` never leak the hash when serialized into JSON.

6. **Q: Why check the database inside `verifyJWT` instead of trusting the JWT payload alone?**
   **A:** A signed JWT cannot be revoked mid-flight without server state. Fetching the user in `verifyJWT` checks `isActive` and reads the latest `role`, so deactivated accounts are blocked immediately.

7. **Q: How does `validateObjectId` prevent `500` errors on malformed URLs?**
   **A:** Passing an invalid string like `/api/companies/xyz` to `findById()` triggers a Mongoose `CastError`. Checking `mongoose.Types.ObjectId.isValid(id)` in route middleware returns a clean `400 Bad Request` before hitting MongoDB.

8. **Q: Why use `asyncHandler` around async Express controllers?**
   **A:** In Express 4, rejected promises inside `async` route handlers are not automatically forwarded to error middleware unless passed to `next(err)`. `asyncHandler` wraps the handler with `Promise.resolve(...).catch(next)` so async errors always reach `errorHandler`.

9. **Q: How does `Task` avoid creating separate `CompanyTasks` and `LeadTasks` collections?**
   **A:** `Task` stores two optional references—`relatedCompany` and `relatedLead`—and enforces an XOR rule in `pre('validate')` so every task links to exactly one parent entity while preserving native Mongoose `.populate()` support.

10. **Q: Why mount `helmet()` and restrict `cors()` origin to `CLIENT_URL`?**
    **A:** `helmet()` sets defensive HTTP security headers (like `X-Content-Type-Options` and `X-Frame-Options`), while configuring `cors({ origin: env.CLIENT_URL, credentials: true })` prevents arbitrary third-party websites from making authenticated cross-origin requests to the API.
