# MarketPulse — Entity-Relationship Diagram & Schema Design

This document defines the 9 MongoDB collections (modeled via Mongoose) for **MarketPulse**, along with their relationships, key fields, enums, and critical database indexes.

---

## Mermaid ER Diagram

```mermaid
erDiagram
    USERS ||--o{ COMPANIES : "assignedTo / createdBy"
    USERS ||--o{ CONTACTS : "createdBy"
    USERS ||--o{ LEADS : "assignedTo / createdBy"
    USERS ||--o{ CAMPAIGNS : "createdBy"
    USERS ||--o{ TASKS : "assignedTo / createdBy"
    USERS ||--o{ NOTIFICATIONS : "receives (userId)"

    COMPANIES ||--o{ CONTACTS : "employs"
    COMPANIES ||--o{ LEADS : "generates"
    COMPANIES ||--o{ ACTIVITIES : "performs"
    COMPANIES ||--o{ CAMPAIGN_ACCOUNTS : "targeted in"
    COMPANIES ||--o{ TASKS : "relatedCompany (optional)"

    CONTACTS ||--o{ LEADS : "primary contact"
    CONTACTS ||--o{ ACTIVITIES : "optional actor"

    LEADS ||--o{ TASKS : "relatedLead (optional)"

    CAMPAIGNS ||--o{ CAMPAIGN_ACCOUNTS : "targets"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string role "Admin | SalesManager | SalesRep | MarketingManager"
        boolean isActive
        string phone
        date createdAt
        date updatedAt
    }

    COMPANIES {
        ObjectId _id PK
        string name
        string domain UK
        string industry
        string companySize "1-10 | 11-50 | 51-200 | 201-500 | 500+"
        string status "Prospect | Customer | Inactive"
        string city
        string state
        string website
        number annualRevenue
        number intentScore "0-100"
        string intentLevel "Low | Medium | High"
        object scoreBreakdown "points by eventType / recency"
        boolean isArchived
        ObjectId assignedTo FK
        ObjectId createdBy FK
        date createdAt
        date updatedAt
    }

    CONTACTS {
        ObjectId _id PK
        ObjectId companyId FK
        string firstName
        string lastName
        string email
        string phone
        string jobTitle
        string department
        boolean isPrimary
        string linkedInUrl
        ObjectId createdBy FK
        date createdAt
        date updatedAt
    }

    LEADS {
        ObjectId _id PK
        ObjectId companyId FK
        ObjectId contactId FK
        string title
        string status "New | Contacted | Qualified | Proposal | Negotiation | Won | Lost"
        string source
        number estimatedValue
        date expectedCloseDate
        date followUpDate
        array notes "array of {text, createdBy, createdAt}"
        ObjectId assignedTo FK
        ObjectId createdBy FK
        date createdAt
        date updatedAt
    }

    ACTIVITIES {
        ObjectId _id PK
        string eventId UK "Unique idempotency key"
        ObjectId companyId FK
        ObjectId contactId FK "nullable"
        string eventType "HOMEPAGE_VISIT | PRODUCT_VISIT | PRICING_VISIT | BROCHURE_DOWNLOAD | CONTACT_SUBMIT | REPEAT_VISIT"
        string pageUrl
        string sessionId
        object metadata "referrer, duration, utm, userAgent, etc."
        number points
        date occurredAt
        date createdAt
    }

    CAMPAIGNS {
        ObjectId _id PK
        string name
        string description
        string channel "Email | LinkedIn | Webinar | Retargeting | Direct"
        string status "Draft | Active | Paused | Completed"
        number budget
        number minIntentScore
        date startDate
        date endDate
        ObjectId createdBy FK
        date createdAt
        date updatedAt
    }

    CAMPAIGN_ACCOUNTS {
        ObjectId _id PK
        ObjectId campaignId FK
        ObjectId companyId FK
        string status "Targeted | Engaged | Converted | OptedOut"
        date addedAt
        date lastEngagementAt
        string notes
    }

    TASKS {
        ObjectId _id PK
        string title
        string description
        ObjectId assignedTo FK
        ObjectId createdBy FK
        ObjectId relatedCompany FK "either relatedCompany OR relatedLead"
        ObjectId relatedLead FK "either relatedCompany OR relatedLead"
        string priority "Low | Medium | High"
        date dueDate
        string status "Pending | In Progress | Completed | Overdue"
        date completedAt
        date createdAt
        date updatedAt
    }

    NOTIFICATIONS {
        ObjectId _id PK
        ObjectId userId FK
        string type "intent_spike | lead_assigned | task_due | campaign_update | system"
        string message
        string relatedEntityType
        ObjectId relatedEntityId
        boolean isRead
        date createdAt
    }
```

---

## Collection Notes, Enums & Required Indexes

### 1. Unique Indexes (Critical for Data Integrity)
- **`CampaignAccounts` (`campaignId` + `companyId`)**:
  - **Compound Unique Index**: `{ campaignId: 1, companyId: 1 }` with `{ unique: true }`.
  - **Why**: Prevents the same jewellery company from being added twice to the same campaign while still allowing a company to appear in multiple different campaigns.
- **`Activities` (`eventId`)**:
  - **Unique Index**: `{ eventId: 1 }` with `{ unique: true }`.
  - **Why**: Guarantees **idempotent event ingestion**. If the `demo-site/` tracker retries a network request or sends a duplicate click event with the same `eventId`, MongoDB rejects the duplicate so `intentScore` is never double-counted.
- **`Users` (`email`)** & **`Companies` (`domain`)**:
  - Unique indexes prevent duplicate user accounts and duplicate target company records.

### 2. Enumerated Values & Domain Rules
- **`Users.role`**: Must strictly be one of:
  - `Admin`
  - `SalesManager`
  - `SalesRep`
  - `MarketingManager`
- **`Companies` intent fields**:
  - `intentScore`: Numeric score (`0` to `100`).
  - `intentLevel`: Enum `'Low' | 'Medium' | 'High'` (derived from `intentScore` thresholds).
  - `scoreBreakdown`: Structured object/map storing how the score was earned (e.g., category/event-type subtotals and recency decay details) so sales reps can see *why* a company is hot.
  - `status`: Enum `'Prospect' | 'Customer' | 'Inactive'`.
  - `isArchived`: Boolean (`false` by default) for soft-deletion so historical leads, activities, and campaign metrics remain intact.
- **`Leads.notes`**:
  - Embedded subdocument array: `[{ text: String, createdBy: ObjectId(User), createdAt: Date }]`.
  - **Why embedded?** Notes belong exclusively to a single lead and are always displayed together on the Lead detail drawer/page, keeping reads to a single query.
- **`Tasks` polymorphism (`relatedCompany` OR `relatedLead`)**:
  - A task links to **one** of `relatedCompany` or `relatedLead` (enforced via Mongoose schema validation). This allows tasks for general account outreach *or* specific deal follow-ups without needing separate task tables.
  - `status`: Enum `'Pending' | 'In Progress' | 'Completed' | 'Overdue'`.
- **`Notifications`**:
  - `userId`, `type`, `message`, `isRead` (default `false`), `createdAt`.
  - Index on `{ userId: 1, isRead: 1, createdAt: -1 }` for fast unread badge counts and notification feed loading.
