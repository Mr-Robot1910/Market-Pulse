# Milestone 4 Learning Guide: Authentication, RBAC & Auth UI Integration

---

## 1. What This Milestone Does in Business Terms

In Milestone 3, we built the 9 MongoDB models, error handling, and the `/api/companies` endpoints, leaving route protection for Stage 4. Without authentication and role checks, anyone on the internet could read target jewellery accounts, create fake companies, or modify team permissions.

Milestone 4 locks down **MarketPulse** end-to-end with **Authentication (who you are)** and **Role-Based Access Control / Authorization (what you are allowed to do)**:
1. **Password Security & Registration (`POST /api/auth/register`)**: Validates input with `express-validator`, prevents duplicate email accounts (`409 Conflict`), hashes passwords with `bcryptjs` (configurable `BCRYPT_SALT_ROUNDS`, default `10`), assigns the safe default `SalesRep` role, and never exposes `passwordHash`.
2. **JWT Sign-In & Profile Management (`POST /api/auth/login`, `GET/PUT /api/auth/me`, `PUT /api/auth/password`, `POST /api/auth/logout`)**: Issues signed JWTs (`JWT_EXPIRES_IN`), prevents email enumeration by returning the same `401` message for unknown emails and wrong passwords, allows users to edit only their own `name`/`phone` (blocking self-role escalation), and verifies `currentPassword` (`400` if wrong) before changing passwords.
3. **Admin User Management (`GET /api/users`, `PATCH /api/users/:id/role`)**: Restricted strictly to `Admin` users via `verifyJWT` + `authorizeRoles('Admin')`, validating role updates against the `Admin | SalesManager | SalesRep | MarketingManager` enum.
4. **RBAC on `/api/companies`**:
   - `Admin` & `SalesManager`: read and write all companies.
   - `MarketingManager`: read-only access to companies (`403` on writes).
   - `SalesRep`: read-only access scoped strictly to companies where `assignedTo === req.user._id` (`403` on unassigned companies or writes).
   - `GET /api/health`: remains public for uptime monitoring.
5. **Brute-Force & Transport Hardening**: `express-rate-limit` (`10` requests / `15` minutes by default) on `/api/auth/login` and `/api/auth/register`, alongside `helmet()` security headers and `cors({ origin: CLIENT_URL, credentials: true })`.
6. **Live React Auth Integration**: Replaced Stage 2 mock login/registration in `LoginPage.jsx` and `RegisterPage.jsx` with real API calls through `src/api/client.js`, storing tokens in `authStorage.js`, attaching `Authorization: Bearer <token>` headers, redirecting to `/login` on `401`, and showing clear inline error alerts on failed sign-in/sign-up.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Client-Side JWT Logout (`POST /api/auth/logout`) vs. Server-Side Token Blacklist
- **How JWT logout works in Stage 4**: JWTs are stateless—once the server signs a token with `JWT_SECRET`, the token remains cryptographically valid until `exp` (`JWT_EXPIRES_IN`). Therefore, `POST /api/auth/logout` returns `200 OK` as an explicit sign-out acknowledgment, and **logout happens client-side** by removing `marketpulse_token` and `marketpulse_user` from `localStorage` (`clearToken()` in `authStorage.js`).
- **What a server-side token blacklist would add**:
  - If an attacker steals a JWT from a user's browser before expiration, deleting the token from `localStorage` does **not** invalidate that stolen copy on the server.
  - A **token blacklist (denylist)** (typically stored in **Redis** with a TTL equal to the token's remaining lifetime, or in MongoDB using a unique `jti` token ID + TTL index) lets `POST /api/auth/logout` record the revoked token so `verifyJWT` rejects it immediately—even before `exp`.
  - **Trade-off**: A blacklist adds state and a lookup on every authenticated request, trading away pure statelessness for immediate per-token revocation. For MarketPulse, `verifyJWT` already checks `user.isActive` in MongoDB (so an Admin can immediately lock out a compromised account), while a Redis `jti` blacklist is a clean future production enhancement if strict single-token logout revocation is required.

### Decision 2: Identical Generic `401` Message for Wrong Email and Wrong Password
- **What we chose**: `loginUser` throws `401 Invalid email or password` whether the email is missing in MongoDB or `bcrypt.compare` returns `false`.
- **Alternative**: Return `404 User not found` for unknown emails and `401 Wrong password` for bad passwords.
- **Why this choice**: Distinct messages allow attackers to run **account enumeration**—probing which corporate email addresses exist in MarketPulse before launching targeted credential-stuffing or phishing attacks.

### Decision 3: Public Registration Defaults to `SalesRep` (No Self-Selected Role)
- **What we chose**: `POST /api/auth/register` ignores any `role` field in the request body and always creates accounts with `role: 'SalesRep'`. Only an `Admin` can elevate roles via `PATCH /api/users/:id/role`.
- **Alternative**: Trust `req.body.role` during registration.
- **Why this choice**: Allowing callers to pass `role: 'Admin'` on a public endpoint is a classic **Broken Access Control / Privilege Escalation** vulnerability. Similarly, `PUT /api/auth/me` strictly allowlists `['name', 'phone']` so users cannot promote themselves when updating their profile.

### Decision 4: `SalesRep` Company Scoping via `assignedTo`
- **What we chose**: Because `Company.model.js` already defines `assignedTo: ObjectId (ref 'User')`, `SalesRep` users can `GET /api/companies` (automatically filtered to `{ assignedTo: req.user._id }`) and `GET /api/companies/:id` only for companies assigned to them (receiving `403 Forbidden` for unassigned companies), while all company writes (`POST`, `PUT`, `PATCH`, `DELETE`) are restricted to `Admin` and `SalesManager`.
- **Alternative**: Block `SalesRep` from all company reads, or let `SalesRep` read every company in the database.
- **Why this choice**: Using the existing `assignedTo` ownership field follows the **Principle of Least Privilege**—reps see their own territory accounts without leaking other reps' prospects or allowing unauthorized mutations.

### Decision 5: `verifyJWT` Active-User Check & `express-rate-limit` on Auth Routes
- **What we chose**:
  - `verifyJWT` validates the `Bearer` header, verifies the signature with `env.JWT_SECRET`, validates `mongoose.Types.ObjectId.isValid(userId)`, queries `User.findById(userId).select('-passwordHash')`, and rejects inactive accounts (`!user.isActive`) with `401`.
  - `authRateLimiter` (`express-rate-limit`) limits `POST /api/auth/login` and `POST /api/auth/register` to `AUTH_RATE_LIMIT_MAX` (`10`) requests per `AUTH_RATE_LIMIT_WINDOW_MS` (`15` minutes) per IP, returning `429 Too Many Requests`.
- **Why this choice**: Rate limiting stops automated brute-force password guessing and spam account creation, while the DB active-user check ensures deactivated employees are blocked on their very next request.

### Decision 6: Frontend `401` Interceptor Guard on `/login` and `/register`
- **What we chose**: `frontend/src/api/client.js` attaches `Authorization: Bearer <token>` on every request via `getToken()`, and on `401` clears local auth storage and redirects (`window.location.assign('/login')`) **only when the user is not already on `/login` or `/register`**.
- **Why this choice**: When a user types a wrong password on `/login`, `POST /api/auth/login` legitimately returns `401`. Skipping the redirect on `/login` lets `LoginPage.jsx` catch the error and show a clear inline alert instead of reloading the page and wiping out the message.

---

## 3. Authentication & RBAC Request Flow

```text
React LoginPage / RegisterPage
   │  POST /api/auth/login or /api/auth/register (via src/api/client.js)
   ▼
authRateLimiter (max 10 req / 15 min) ──► 429 Too Many Requests if exceeded
   ▼
express-validator + validateRequest ──► 400 Validation failed
   ▼
authService (bcryptjs hash/compare + JWT sign)
   │  Returns { user (no passwordHash), token }
   ▼
Frontend stores token + user in authStorage.js (localStorage)

Subsequent Protected Request (e.g., GET /api/companies or GET /api/users):
React -> client.js adds "Authorization: Bearer <token>"
   ▼
verifyJWT
   ├── Missing / malformed / expired token ──► 401 Unauthorized
   ├── User missing or isActive === false   ──► 401 Unauthorized
   └── Valid active user                    ──► attaches req.user
   ▼
authorizeRoles(...allowedRoles)
   ├── Role not in allowedRoles             ──► 403 Forbidden
   └── Allowed role                         ──► Controller -> Service (e.g., SalesRep assignedTo filter)
```

---

## 4. Key Code Patterns Explained

### A. Shared `sanitizeUser` & Password Exclusion
```js
function sanitizeUser(user) {
  if (!user) return null;
  const obj = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete obj.passwordHash;
  delete obj.__v;
  return obj;
}
```
- Combined with `select: false` and `toJSON` on `User.model.js`, `sanitizeUser` guarantees `passwordHash` is stripped whether a service returns a Mongoose document or a mocked plain object in offline tests.

### B. `SalesRep` Ownership Enforcement in `company.service.js`
```js
if (currentUser && currentUser.role === ROLES.SALES_REP) {
  const assignedId = company.assignedTo?._id
    ? company.assignedTo._id.toString()
    : company.assignedTo
      ? company.assignedTo.toString()
      : null;

  if (!assignedId || assignedId !== currentUser._id.toString()) {
    throw new AppError('Forbidden: you can only view companies assigned to you.', 403);
  }
}
```
- Notice we handle both populated (`assignedTo._id`) and unpopulated (`ObjectId`) shapes so changing `.populate()` never breaks authorization checks.

---

## 5. Verification (Unit Tests & Live Smoke Scripts)

### Offline Unit Tests (`backend/tests/auth.test.js` & `foundation.test.js`)
```powershell
npm --prefix backend test
```
- Runs completely offline without calling `mongoose.connect`.
- Covers password hashing, `409` duplicate email, generic `401` login failures, `PUT /api/auth/me` role-change protection, `PUT /api/auth/password` `400` check, `verifyJWT` missing/malformed/expired/inactive checks, `authorizeRoles` `403`, `/api/users` Admin RBAC, `/api/companies` role matrix + `SalesRep` scoping, `express-rate-limit` `429`, `helmet`, and `cors`.

### Live Server Smoke Tests (PowerShell)
```powershell
# Auth, RBAC, User Management, Profile & Password checks
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-auth.ps1

# Authenticated Companies CRUD + 401 unauthenticated check
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-companies.ps1
```

---

## 6. 10 Likely Placement Interview Questions & Model Answers

1. **Q: What is the difference between HTTP `401 Unauthorized` and `403 Forbidden`?**
   **A:** `401` means the request lacks valid authentication credentials (missing, malformed, or expired JWT, or deactivated account). `403` means the server knows who the user is (valid JWT), but their role or ownership permissions do not allow that action (e.g., a `SalesRep` calling `GET /api/users`).

2. **Q: Why does `POST /api/auth/login` return the exact same error message for a wrong email and a wrong password?**
   **A:** Returning `"User not found"` vs. `"Wrong password"` leaks which emails are registered in the system (account enumeration). A uniform `"Invalid email or password"` response prevents attackers from harvesting valid team emails.

3. **Q: How does JWT logout work, and what would a token blacklist add?**
   **A:** Because JWTs are stateless, `POST /api/auth/logout` returns `200` and the client deletes the token from `localStorage`. However, a copied JWT stays valid until `exp`. Adding a server-side token blacklist (storing revoked `jti` IDs in Redis with TTL = remaining expiry) lets the backend reject logged-out tokens immediately before expiration.

4. **Q: Why do we hash passwords with `bcryptjs` and a salt instead of SHA-256?**
   **A:** SHA-256 is designed to be fast, allowing GPUs to brute-force billions of guesses per second. `bcryptjs` is intentionally slow (controlled by `BCRYPT_SALT_ROUNDS`, default `10`) and embeds a unique per-user random salt, defeating rainbow tables and slowing brute-force attacks.

5. **Q: Why does `verifyJWT` query `User.findById` on every request instead of trusting only the JWT payload?**
   **A:** If an Admin revokes an employee (`isActive: false`) or changes their `role`, a previously issued JWT still carries the old role and remains valid until expiration. Querying MongoDB ensures deactivated users are rejected (`401`) and role changes take effect immediately.

6. **Q: Why must `POST /api/auth/register` ignore `req.body.role` and force `SalesRep`?**
   **A:** Public registration endpoints are untrusted. If the backend accepted `role` from the request body, any attacker could send `{"role": "Admin"}` and gain full administrative access. Role elevation must be restricted to an Admin-only endpoint (`PATCH /api/users/:id/role`).

7. **Q: Why did you apply `express-rate-limit` specifically to `/api/auth/login` and `/api/auth/register`?**
   **A:** Those public endpoints are prime targets for credential stuffing, password brute-forcing, and automated spam sign-ups. Limiting them to `10` requests per `15` minutes (`429 Too Many Requests`) stops automated attacks without throttling normal authenticated API usage.

8. **Q: Why do you return `400 Bad Request` instead of `401` on `PUT /api/auth/password` when `currentPassword` is wrong?**
   **A:** The user is already authenticated with a valid JWT; `401` would trigger the frontend Axios interceptor to wipe their session and redirect to `/login`. Returning `400` signals a validation/input failure on the current-password field while keeping them logged in to retry.

9. **Q: How does your Axios `401` response interceptor avoid breaking failed login attempts?**
   **A:** Before calling `window.location.assign('/login')`, the interceptor checks `window.location.pathname !== '/login' && window.location.pathname !== '/register'`. That way, a `401 Invalid email or password` from `/login` stays on the page so the user sees the inline error banner.

10. **Q: How does `helmet()` + `cors({ origin: CLIENT_URL })` protect the API alongside JWT auth?**
    **A:** `helmet()` sets defensive HTTP headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options`, etc.) against clickjacking and MIME-sniffing, while `cors({ origin: CLIENT_URL })` instructs browsers to block arbitrary third-party origins from reading responses from our API.
