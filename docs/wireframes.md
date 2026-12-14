# MarketPulse — UI Wireframes & Role Access Guide

This document defines the layout, main components, interactive flows, and role-based access rules for all **13 pages** of MarketPulse.

---

## Global App Shell & Role Matrix

All authenticated pages share a persistent **App Shell**:
- **Left Sidebar**: Brand logo (*MarketPulse*), role-filtered navigation links (Dashboard, Companies, Contacts, Leads, Campaigns, Tasks, Notifications, User Management), and quick user badge at the bottom.
- **Top Bar**: Global quick search, **Notifications Bell** (with live Socket.IO unread badge and dropdown preview), and **Profile Menu** (Profile / Logout).

### Role-Based Page Access Matrix

| Page | `Admin` | `SalesManager` | `SalesRep` | `MarketingManager` |
| --- | :---: | :---: | :---: | :---: |
| 1. Login (`/login`) | Public | Public | Public | Public |
| 2. Register (`/register`) | Public | Public | Public | Public |
| 3. Dashboard (`/dashboard`) | Full | Full | Team / Own KPIs | Marketing & Intent KPIs |
| 4. Companies (`/companies`) | Full CRUD | Full CRUD | View + Edit Assigned | View + Intent Analysis |
| 5. Company Details (`/companies/:id`) | Full | Full | View + Log Activity/Lead/Task | View + Add to Campaign |
| 6. Contacts (`/contacts`) | Full CRUD | Full CRUD | CRUD (Assigned Accounts) | Read / Export |
| 7. Leads (`/leads`) | Full CRUD | Full CRUD + Reassign | CRUD (Own / Assigned) | View + Create from Intent |
| 8. Campaigns (`/campaigns`) | Full CRUD | View | View | Full CRUD |
| 9. Campaign Details (`/campaigns/:id`) | Full | View | View | Full (Add/Remove Accounts) |
| 10. Tasks (`/tasks`) | Full CRUD | Full CRUD + Assign Team | CRUD (Own Tasks) | CRUD (Own Tasks) |
| 11. Notifications (`/notifications`) | Own Feed | Own Feed | Own Feed | Own Feed |
| 12. User Management (`/users`) | **Restricted: Admin Only** | Blocked (403) | Blocked (403) | Blocked (403) |
| 13. Profile (`/profile`) | Own Profile | Own Profile | Own Profile | Own Profile |

---

## 1. Login (`/login`)
- **Access**: Public (unauthenticated only; redirects to `/dashboard` if logged in).
- **Layout**: Centered card over subtle dark-slate/gold-accent background.

```text
+------------------------------------------+
|          [ MarketPulse Logo ]            |
|     Jewellery ERP Sales Intelligence     |
|------------------------------------------|
|  Email:    [________________________]    |
|  Password: [____________________][eye]   |
|                                          |
|  [          Sign In Button           ]   |
|                                          |
|  Inline validation / API error banner    |
|  New to the team? [ Create Account -> ]  |
+------------------------------------------+
```

- **Main Components**:
  - Email & Password form inputs with client-side + server error feedback.
  - Password visibility toggle.
  - Link to `/register`.

---

## 2. Register (`/register`)
- **Access**: Public (unauthenticated only). Note: Public self-registration creates a standard account (default `SalesRep`, or restricted demo role selection; `Admin` elevates roles in User Management).
- **Layout**: Centered card matching Login.

```text
+------------------------------------------+
|          Create MarketPulse Account      |
|------------------------------------------|
|  Full Name:        [__________________]  |
|  Work Email:       [__________________]  |
|  Phone (optional): [__________________]  |
|  Password:         [__________________]  |
|  Confirm Password: [__________________]  |
|                                          |
|  [          Create Account           ]   |
|  Already registered? [ Sign In -> ]      |
+------------------------------------------+
```

- **Main Components**:
  - Registration form (`name`, `email`, `phone`, `password`, `confirmPassword`).
  - Inline password strength / match validation.
  - Redirects to `/dashboard` (or `/login`) upon success.

---

## 3. Dashboard (`/dashboard`)
- **Access**: Authenticated (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager` — widgets scoped to role where appropriate).
- **Data Rule**: All KPIs and charts come from MongoDB aggregation pipelines (never hardcoded).

```text
+-----------------------------------------------------------------------+
| Dashboard                                  [Date Range: Last 30 Days] |
+-----------------+-----------------+-----------------+-----------------+
| Total Companies | High Intent     | Open Leads      | Pending Tasks   |
|      142        |      28 (Hot)   |  46 (Rs 4.2Cr)  |   12 (3 Overdue)|
+-----------------+-----------------+-----------------+-----------------+
| [Intent Distribution Donut Chart] | [Weekly Activity Trend Area Chart]|
|  High / Medium / Low              |  Pricing vs Demo vs Page Views    |
+-----------------------------------+-----------------------------------+
| [Lead Pipeline Funnel Bar Chart]  | [Top Hot Accounts Table]          |
|  New -> Contacted -> Qualified... |  Company | Score | Level | Action |
+-----------------------------------+-----------------------------------+
```

- **Main Components**:
  - **KPI Summary Cards**: Total active companies, High-intent accounts, Open pipeline value & count, Overdue/Pending tasks.
  - **Recharts Visualizations**: Intent Level distribution (Pie/Donut), Activity trend over time (Line/Area), Lead stage funnel (Bar).
  - **Top Hot Accounts Widget**: Clickable list sorted by `intentScore` descending, linking to `/companies/:id`.
  - **Upcoming Tasks / Recent Alerts Strip**: Quick action shortcuts.

---

## 4. Companies (`/companies`)
- **Access**: Authenticated (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`). Create/Archive restricted by role (`Admin`, `SalesManager`; `SalesRep` can manage assigned accounts).

```text
+-----------------------------------------------------------------------+
| Target Companies               [+ Add Company]  [Import CSV (Modal)]  |
|-----------------------------------------------------------------------|
| Search: [________]  Intent: [All v]  Status: [Prospect v] [Archived?] |
|-----------------------------------------------------------------------|
| Name           | Size    | Status   | Score | Level  | Owner   | Act  |
|----------------|--------|----------|-------|--------|---------|------|
| Zaveri Jewels  | 51-200 | Prospect |  86   | [High] | Priya S | View |
| OrnaGold Corp  | 201-500| Prospect |  54   | [Med]  | Rahul M | View |
| Kundan Exports | 11-50  | Customer |  18   | [Low]  | Priya S | View |
+-----------------------------------------------------------------------+
|                          < Prev  Page 1 of 6  Next >                  |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - **Filter & Search Toolbar**: Search by name/domain, filter by `intentLevel` (`Low`/`Medium`/`High`), `status` (`Prospect`/`Customer`/`Inactive`), `companySize`, and toggle `isArchived`.
  - **Intent Badge**: Color-coded (`High` = Red/Rose, `Medium` = Amber, `Low` = Slate/Blue) + numeric `intentScore` bar.
  - **Add/Edit Company Modal** & optional **Multer CSV Import Modal**.
  - **Pagination Controls**.

---

## 5. Company Details (`/companies/:id`)
- **Access**: Authenticated (actions tailored by role: e.g., `MarketingManager` can add to Campaign; `SalesRep`/`SalesManager` can create Lead or Task).

```text
+-----------------------------------------------------------------------+
| <- Back to Companies                                                  |
| Zaveri Jewels Pvt Ltd  [Prospect]  [Archive] [Edit]                   |
| zaverijewels.in | 51-200 employees | Mumbai, MH | Owner: Priya S      |
+-----------------------------------+-----------------------------------+
| Buying Intent Score: 86 / 100     | Score Breakdown                   |
| Level: [HIGH]  (Updated 5m ago)   | - Pricing Views: +35              |
| [========86%=========  ]          | - Demo Requests: +30              |
| [+ Simulate/Log Activity]         | - GST Compliance Docs: +21        |
+-----------------------------------+-----------------------------------+
| Tabs: [Activity Timeline] [Contacts (4)] [Leads (2)] [Tasks] [Camps]  |
|-----------------------------------------------------------------------|
| 23:04  demo_request       /demo          +30 pts   session_91a        |
| 22:50  pricing_view       /pricing       +15 pts   session_91a        |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - **Account Header Card**: Company metadata, `status`, owner, quick action buttons (`+ Create Lead`, `+ Add Task`, `+ Add to Campaign`).
  - **Intent Score & `scoreBreakdown` Panel**: Visual gauge/bar for `intentScore`, `intentLevel` badge, and itemized breakdown of how the score was calculated.
  - **Tabbed Detail Workspace**:
    - *Activity Timeline*: Chronological `Activities` (`eventType`, `pageUrl`, `occurredAt`, `points`, `metadata`).
    - *Contacts*: Decision-makers with `isPrimary` badge.
    - *Leads*: Linked opportunities.
    - *Tasks*: Linked follow-up tasks.
    - *Campaigns*: Active `CampaignAccounts` memberships.

---

## 6. Contacts (`/contacts`)
- **Access**: Authenticated (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager` — `MarketingManager` read-only if restricted from sales edits).

```text
+-----------------------------------------------------------------------+
| Contacts                                              [+ Add Contact] |
|-----------------------------------------------------------------------|
| Search: [Name / Email / Job Title]   Company: [All Companies v]       |
|-----------------------------------------------------------------------|
| Name           | Job Title       | Company        | Email      | Prim |
|----------------|-----------------|----------------|------------|------|
| Rajesh Zaveri  | Managing Dir.   | Zaveri Jewels  | rajesh@... | [*]  |
| Meera Shah     | Finance Head    | Zaveri Jewels  | meera@...  |      |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Searchable, filterable contacts table linked to `Companies`.
  - Primary contact indicator (`isPrimary`).
  - **Add/Edit Contact Modal** (requires selecting a `Company`).

---

## 7. Leads (`/leads`)
- **Access**: Authenticated (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`). `SalesRep` sees own/assigned leads; `SalesManager` & `Admin` can reassign leads across reps.

```text
+-----------------------------------------------------------------------+
| Leads Pipeline                    [View: Board | Table]   [+ New Lead]|
|-----------------------------------------------------------------------|
| [ New (5) ]     [ Contacted (4) ]  [ Qualified (3) ]  [ Proposal (2) ]|
| +------------+  +---------------+  +---------------+  +-------------+ |
| | Zaveri ERP |  | OrnaGold POS  |  | Ratna Bullion |  | ...         | |
| | Rs 12L     |  | Rs 8.5L       |  | Rs 25L        |  |             | |
| | Follow:Dec |  | Follow:Dec 18 |  | Close: Jan 15 |  |             | |
| +------------+  +---------------+  +---------------+  +-------------+ |
+-----------------------------------------------------------------------+
| Slide-over Lead Detail Drawer:                                        |
|  Status Dropdown | Estimated Value | Expected Close | Follow-Up Date  |
|  Notes History: [{ text, createdBy, createdAt }] + [Add Note Input]   |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - **Kanban / Table View Toggle**: Group by lead `status` (`New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Won`, `Lost`).
  - **Lead Detail Drawer**: Edit `estimatedValue`, `expectedCloseDate`, `followUpDate`, `assignedTo`, and append timestamped entries to `notes`.
  - **Create Lead Modal**: Select `companyId`, optional `contactId`, `source`, and initial value.

---

## 8. Campaigns (`/campaigns`)
- **Access**: Authenticated (`MarketingManager` and `Admin` have full CRUD; `SalesManager` and `SalesRep` have read-only visibility into active ABM campaigns).

```text
+-----------------------------------------------------------------------+
| ABM Campaigns                                       [+ New Campaign]  |
|-----------------------------------------------------------------------|
| Status: [All v]   Channel: [All v]   Search: [________]               |
|-----------------------------------------------------------------------|
| Name                 | Channel  | Min Intent | Status | Accounts | Act|
|----------------------|----------|------------|--------|----------|----|
| Q4 GST ERP Push      | LinkedIn |    60+     | Active |    18    |Open|
| Bullion Suite Launch | Email    |    40+     | Draft  |     9    |Open|
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Campaigns table/cards showing `channel`, `status`, `budget`, `minIntentScore`, `startDate`, `endDate`, and count of `CampaignAccounts`.
  - **Create/Edit Campaign Modal** (visible to `Admin` and `MarketingManager`).

---

## 9. Campaign Details (`/campaigns/:id`)
- **Access**: Authenticated (`MarketingManager` and `Admin` can manage target accounts and campaign status; Sales roles have read-only view).

```text
+-----------------------------------------------------------------------+
| <- Back to Campaigns                                                  |
| Q4 GST ERP Push   [Active]   Channel: LinkedIn   Min Intent: 60       |
| Budget: Rs 1,50,000   |   Dates: Dec 01, 2026 - Jan 31, 2027          |
+-----------------------------------------------------------------------+
| Summary: Targeted (18) | Engaged (7) | Converted (2) | OptedOut (1)   |
+-----------------------------------------------------------------------+
| Targeted Accounts (CampaignAccounts)    [+ Add Qualifying Accounts]   |
|-----------------------------------------------------------------------|
| Company        | Intent Score | Campaign Status | Last Engaged | Act  |
|----------------|--------------|-----------------|--------------|------|
| Zaveri Jewels  |   86 (High)  | [Engaged v]     | Dec 14       | Remv |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Campaign header & lifecycle controls (`Draft`, `Active`, `Paused`, `Completed`).
  - Funnel counters aggregated from `CampaignAccounts`.
  - **Add Qualifying Accounts Modal**: Auto-suggests companies whose `intentScore >= campaign.minIntentScore` (respecting unique `campaignId + companyId`).
  - Inline status dropdown per `CampaignAccount` (`Targeted`, `Engaged`, `Converted`, `OptedOut`).

---

## 10. Tasks (`/tasks`)
- **Access**: Authenticated (all roles manage their own tasks; `Admin` and `SalesManager` can view and assign tasks across the team).

```text
+-----------------------------------------------------------------------+
| Tasks & Follow-Ups                                       [+ New Task] |
|-----------------------------------------------------------------------|
| Filter: [My Tasks | All Team]  Status: [Pending v]  Priority: [All v] |
|-----------------------------------------------------------------------|
| [ ] Call Rajesh Zaveri re: Demo | Company: Zaveri | High | Due Dec 15 |
| [ ] Send ERP Proposal PDF       | Lead: OrnaGold  | Med  | [Overdue]  |
| [x] Verify GST module specs     | Company: Kundan | Low  | Completed  |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Task checklist with quick status toggle (`Pending`, `In Progress`, `Completed`, `Overdue`).
  - Badge showing whether task is linked to `relatedCompany` **or** `relatedLead` (clickable link).
  - **Create/Edit Task Modal** with radio toggle: *Link to Company* vs *Link to Lead*.

---

## 11. Notifications (`/notifications`)
- **Access**: Authenticated (every user views only their own `Notifications` filtered by `userId`).

```text
+-----------------------------------------------------------------------+
| Notifications (3 Unread)                        [Mark All as Read]    |
|-----------------------------------------------------------------------|
| Filter: [All | Unread]   Type: [All v]                                |
|-----------------------------------------------------------------------|
| [*] [Intent Spike] Zaveri Jewels reached High Intent (86)   2m ago    |
| [*] [Lead Assigned] Priya assigned "OrnaGold POS" to you    1h ago    |
| [ ] [Task Due] Follow-up call with Kundan Exports is due    Yesterday |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Real-time Socket.IO stream updating the list and header bell badge live without page refresh.
  - Individual *Mark as Read* + *Mark All as Read* actions.
  - Clickable notification rows navigating to the referenced Company, Lead, or Task.

---

## 12. User Management (`/users`)
- **Access**: **Role-Restricted — `Admin` ONLY**. (Hidden from sidebar for other roles; backend returns `403 Forbidden` and frontend shows an Access Denied guard if navigated directly.)

```text
+-----------------------------------------------------------------------+
| User Management (Admin Only)                            [+ Add User]  |
|-----------------------------------------------------------------------|
| Search: [Name / Email]   Role: [All v]   Status: [Active v]           |
|-----------------------------------------------------------------------|
| Name      | Email               | Role             | Active | Actions |
|-----------|---------------------|------------------|--------|---------|
| Arjun K   | arjun@marketpulse   | [Admin        v] | [On]   | Reset   |
| Priya S   | priya@marketpulse   | [SalesRep     v] | [On]   | Disable |
| Neha R    | neha@marketpulse    | [MarketingMgr v] | [Off]  | Enable  |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Team directory table with role dropdown (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`).
  - Active/Inactive toggle (`isActive`) to revoke access without deleting historical audit trails.
  - **Create User Modal** (admin-provisioned accounts).

---

## 13. Profile (`/profile`)
- **Access**: Authenticated (every user can view and update their own profile).

```text
+-----------------------------------------------------------------------+
| My Profile                                                            |
|-----------------------------------------------------------------------+
| Account Details                    | Change Password                  |
| Name:  [Priya Sharma            ]  | Current Password: [___________]  |
| Email: priya@marketpulse.in (ro)   | New Password:     [___________]  |
| Phone: [+91 98xxxxxx            ]  | Confirm Password: [___________]  |
| Role:  [SalesRep] (read-only)      |                                  |
| [ Save Profile Changes ]           | [ Update Password ]              |
+-----------------------------------------------------------------------+
```

- **Main Components**:
  - Profile edit form (`name`, `phone`; `role` and `email` displayed read-only to prevent privilege escalation).
  - Change Password form (verifies current password via `bcrypt` before hashing the new password).
