# Milestone 5 Learning Guide: Target Companies & Contacts Full-Stack Integration

---

## 1. What This Milestone Does in Business Terms

With authentication and RBAC locking down the API in Milestone 4, **MarketPulse** still displayed Stage 2 sample placeholder rows on `/companies`, empty tables on `/contacts`, and placeholder tabs on `/companies/:id`.

Milestone 5 turns **Target Account & Decision-Maker Management** into a live, database-backed workspace:
1. **Contacts REST API (`/api/contacts`)**: Full CRUD (`GET`, `POST`, `PUT`/`PATCH`, `DELETE`) with search across `firstName`, `lastName`, `email`, and `jobTitle`, filtering by `companyId` and `isPrimary`, pagination, and automatic primary-contact exclusivity per company.
2. **Company & Contact RBAC Scoping**:
   - `Admin` & `SalesManager`: full read/write across Companies and Contacts, plus `GET /api/users/assignees` to assign account owners without weakening Admin-only `GET /api/users`.
   - `SalesRep`: read-only access to assigned companies and full CRUD on Contacts belonging to companies assigned to them (`403` on unassigned companies).
   - `MarketingManager`: read-only visibility across Companies and Contacts (`403` on mutations).
3. **Live Companies Workspace (`/companies`)**: Replaced Stage 2 mock rows with live `/api/companies` queries, debounced search, filters (`intentLevel`, `status`, `companySize`, `isArchived`), sorting, pagination, shared `CompanyFormModal` (Create/Edit), and soft-archive/restore confirmation modals.
4. **Live Contacts Directory (`/contacts`)**: Searchable, filterable contacts table linked to target companies, primary decision-maker badges, and shared `ContactFormModal`.
5. **Live Company Detail Workspace (`/companies/:id`)**: Account metadata card, intent score progress bar, itemized `scoreBreakdown` panel, live **Contacts** tab with inline add/edit/delete, and Edit/Archive controls.
6. **Global TopBar Quick Search**: Queries both `/api/companies` and `/api/contacts` in parallel with a live dropdown popover linking directly to matching accounts or filtered list views.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Dedicated `/api/contacts` Resource Instead of Nesting Only Under `/api/companies/:id/contacts`
- **What we chose**: Mount top-level `/api/contacts` supporting `?companyId=...` query filtering.
- **Alternative**: Only expose `/api/companies/:companyId/contacts`.
- **Why this choice**: The `/contacts` page displays decision-makers across *all* target companies with global search and pagination, while `/companies/:id` only needs `?companyId=:id`. One top-level resource serves both screens cleanly without duplicating route/controller logic.

### Decision 2: Primary Contact Exclusivity (`isPrimary`) Inside `contact.service.js`
- **What we chose**: When creating or updating a contact with `isPrimary: true`, `contact.service.js` runs `Contact.updateMany({ companyId, isPrimary: true }, { $set: { isPrimary: false } })` before saving.
- **Alternative**: Allow multiple contacts per company to remain `isPrimary: true` simultaneously.
- **Why this choice**: Sales teams and lead-creation workflows rely on a single unambiguous primary stakeholder per jewellery business. Handling this in the service keeps both `/contacts` and `/companies/:id` consistent without requiring manual demotion by the user.

### Decision 3: Dedicated `GET /api/users/assignees` Endpoint for Account Ownership Dropdowns
- **What we chose**: Expose `GET /api/users/assignees` protected by `authorizeRoles('Admin', 'SalesManager')`, returning only active users' `_id`, `name`, `email`, and `role`.
- **Alternative**: Open `GET /api/users` to `SalesManager` or hardcode owner IDs.
- **Why this choice**: Keeping `GET /api/users` strictly `Admin`-only preserves User Management security, while `GET /api/users/assignees` gives `SalesManager` users exactly what they need to assign account owners when creating or editing companies (Least Privilege).

### Decision 4: Shared Form Modals (`CompanyFormModal` & `ContactFormModal`)
- **What we chose**: Extract `CompanyFormModal.jsx` and `ContactFormModal.jsx` as reusable components used on both list pages (`/companies`, `/contacts`) and `/companies/:id` (with `lockedCompanyId` support).
- **Alternative**: Copy-paste form state, validation, and submission handlers across multiple pages.
- **Why this choice**: Eliminates duplicated validation rules and API error handling; any new field or rule added later updates both entry points automatically.

### Decision 5: `useCallback` Around Debounced `SearchInput` Handlers
- **What we chose**: Wrap `onSearch` callbacks in `useCallback` and only reset `page` to `1` when the search string actually changes.
- **Alternative**: Pass inline arrow functions like `onSearch={(v) => { setSearch(v); setPage(1); }}`.
- **Why this choice**: `SearchInput` depends on `[query, delay, onSearch]` in `useEffect`. Passing an unstable inline function re-triggers the debounce timer on every parent re-render; stabilizing the callback prevents redundant API calls and page resets.

---

## 3. Contacts & Company Detail Data Flow

```text
User opens /companies/:id (CompanyDetailPage)
   │
   ├──► GET /api/companies/:id ──► verifyJWT + RBAC (SalesRep checks assignedTo)
   └──► GET /api/contacts?companyId=:id ──► verifyJWT + SalesRep company scoping
          │
          ▼
   Renders Account Header + Intent Gauge + Contacts (N) Tab
          │
          ▼ (User clicks "+ Add Contact" with lockedCompanyId)
   ContactFormModal ──► POST /api/contacts
          │
          ▼
   contact.service.js:
     1. Verifies Company exists & isArchived === false
     2. Verifies SalesRep ownership if role === 'SalesRep'
     3. If isPrimary === true, clears previous isPrimary on same companyId
     4. Inserts Contact & populates companyId
```

---

## 4. Verification (Offline Tests, Frontend Build & Live Smoke Scripts)

### Offline Backend Tests & Frontend Build
```powershell
npm --prefix backend test
npm --prefix frontend run build
```
- `backend/tests/contacts.test.js` verifies `buildContactQueryOptions`, archived-company guards (`400`), missing-company (`404`), primary contact demotion, `SalesRep` ownership scoping (`403`), `MarketingManager` read-only enforcement (`403`), `/api/users/assignees` RBAC, and duplicate `domain` detection on `updateCompany` (`409`).
- `backend/tests/leads.test.js` verifies Lead schema indexes, every valid/invalid status transition (`400`), archived-company (`400`) and contact-company mismatch (`400`) guards, `Notification` creation on assignment (`lead_assigned`) and status change (`system`), `SalesRep` scoping, assignment RBAC, `MarketingManager` read-only (`403`), and `Admin`-only `DELETE`.

### Live Server Smoke Tests (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-companies.ps1
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-contacts.ps1
powershell -ExecutionPolicy Bypass -File .\backend\scripts\smoke-leads.ps1
```
- `smoke-contacts.ps1` verifies `401` unauthenticated rejection, `GET /api/users/assignees`, creating two contacts with `isPrimary: true` (confirming automatic demotion of the first), `companyId` + `search` filtering, `PATCH /api/contacts/:id`, `DELETE /api/contacts/:id` + `404` verification, and database cleanup.
- `smoke-leads.ps1` verifies `401` unauthenticated rejection, archived-company & contact-company mismatch `400` rejections, `SalesRep` assignment `403`, `MarketingManager` read-only `403`, invalid `New → Converted` (`400`), full valid transition chain (`New → Contacted → Qualified → Proposal → Negotiation → Converted`), terminal `Converted → Lost` (`400`), `PUT /api/leads/:id`, `POST /api/leads/:id/notes`, live MongoDB `Notification` persistence, `Admin`-only `DELETE /api/leads/:id`, and full cleanup.

---

## 4A. Leads Pipeline API, Transition Table & Notifications

### Lead Status Transition Table (Enforced in `backend/services/lead.service.js`)
Every status change—whether via `PATCH /api/leads/:id/status` or `PUT /api/leads/:id`—must follow the state machine below; invalid transitions return **`400 Bad Request`**:

| Current Status | Allowed Next Statuses | Terminal? |
| --- | --- | :---: |
| `New` | `Contacted`, `Lost` | No |
| `Contacted` | `Qualified`, `Lost` | No |
| `Qualified` | `Proposal`, `Lost` | No |
| `Proposal` | `Negotiation`, `Converted`, `Lost` | No |
| `Negotiation` | `Converted`, `Lost` | No |
| `Lost` | `New` (re-opened) | No |
| `Converted` | *(none)* | **Yes** |

### Leads Endpoints & RBAC Summary
- **Endpoints (`/api/leads`)**: `GET /` (search, `status`, `assignedTo`, `companyId`, pagination), `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/status`, `POST /:id/notes`, `DELETE /:id` (`Admin` only).
- **RBAC**:
  - `Admin` & `SalesManager`: full read/write access and sole authority to assign/reassign `assignedTo`; `DELETE /api/leads/:id` is restricted strictly to `Admin`.
  - `SalesRep`: reads and updates only leads where `assignedTo === req.user._id` (`403` on unassigned leads or attempting to assign leads to another user).
  - `MarketingManager`: **read-only** (`GET /api/leads` and `GET /api/leads/:id` allowed; `403 Forbidden` on `POST`, `PUT`, `PATCH`, `DELETE`).
- **Integrity & Notifications**:
  - `createLead` and `updateLead` verify the target `Company` exists and has `isArchived === false` (`400` if archived), and when `contactId` is provided, verify `Contact.companyId === Lead.companyId` (`400` on mismatch).
  - Assigning or reassigning a lead creates a `Notification` (`type: 'lead_assigned'`) for the assignee; changing lead status creates a `Notification` (`type: 'system'`) recording the `from → to` transition.

---

## 5. 10 Likely Placement Interview Questions & Model Answers

1. **Q: Why did you link `Contact` to `Company` via `companyId` ObjectId reference instead of embedding contacts inside `Company`?**
   **A:** Contacts are queried, searched, and paginated independently on `/contacts`, and referenced by `Leads` and `Activities` (`contactId`). Referencing via `companyId` with an index (`{ companyId: 1 }`) avoids bloating `Company` documents and supports direct `.populate()` across modules.

2. **Q: Why block adding contacts to an archived company (`isArchived: true`)?**
   **A:** Archived accounts are soft-deleted and hidden from active sales workflows. Allowing new contacts on an archived company would create orphaned workflow data, whereas restoring the company first re-enables contact creation cleanly.

3. **Q: How does `SalesRep` RBAC work differently for `Companies` vs. `Contacts`?**
   **A:** `Admin` and `SalesManager` control company assignment (`Company` writes are restricted to them), while `SalesRep` users are empowered to add and maintain decision-maker `Contacts` for the specific companies assigned to them (`assignedTo === req.user._id`).

4. **Q: How do you guarantee only one primary contact exists per company without a database-level partial unique index race?**
   **A:** When `isPrimary: true` is submitted in `createContact` or `updateContact`, the service clears `isPrimary: false` on other contacts matching `companyId` before/during save, and we can add a partial unique index `{ companyId: 1 }` (`partialFilterExpression: { isPrimary: true }`) in production for strict concurrency enforcement.

5. **Q: Why did you add `GET /api/users/assignees` instead of letting `SalesManager` call `GET /api/users`?**
   **A:** Following the Principle of Least Privilege, `GET /api/users` is part of Admin-only User Management. A dedicated `/api/users/assignees` endpoint exposes only minimal active-user identity fields (`_id`, `name`, `email`, `role`) needed to assign account owners.

6. **Q: Why does `Company` `updateCompany` check for duplicate `domain` before calling `findByIdAndUpdate`?**
   **A:** Checking `Company.findOne({ domain, _id: { $ne: id } })` provides an explicit, field-level `409 Conflict` validation payload (`details: [{ field: 'domain', ... }]`) while MongoDB's unique index on `domain` remains the final concurrency safeguard.

7. **Q: Why extract `CompanyFormModal` and `ContactFormModal` into shared components instead of writing forms inside `CompaniesPage` and `ContactsPage`?**
   **A:** Both `/companies` and `/companies/:id` edit companies, and both `/contacts` and `/companies/:id` create/edit contacts. Shared modal components prevent form drift, duplicated regex validation, and inconsistent error messages.

8. **Q: How does the TopBar global search stay responsive without firing excessive API requests?**
   **A:** `SearchInput` debounces typing by 350ms, skips queries shorter than 2 characters, and runs `getCompanies` and `getContacts` in parallel via `Promise.all` with `limit: 4`, displaying instant jump-links and outside-click dismissal.

9. **Q: Why pass `useCallback` to `SearchInput`'s `onSearch` prop?**
   **A:** Because `SearchInput` lists `onSearch` in its `useEffect` dependency array, passing a newly created inline function on every render would reset the debounce timer and trigger spurious API calls.

10. **Q: What is the difference between soft archiving a `Company` (`DELETE /api/companies/:id`) and deleting a `Contact` (`DELETE /api/contacts/:id`)?**
    **A:** Companies sit at the root of historical analytics (`Leads`, `Activities`, `CampaignAccounts`, `Tasks`), so archiving preserves referential integrity. Individual contacts without downstream locks can be deleted cleanly via `findByIdAndDelete`.
