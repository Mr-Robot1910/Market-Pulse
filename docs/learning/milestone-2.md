# Milestone 2 Learning Guide: Frontend Setup, App Shell & Reusable Components

---

## 1. What This Milestone Does in Business Terms

With the database schema and 13 page wireframes planned in Milestone 1, Milestone 2 builds the **interactive frontend skeleton** for **MarketPulse** so every team member (`Admin`, `SalesManager`, `SalesRep`, `MarketingManager`) has a consistent, mobile-friendly workspace ready to connect to live APIs starting in Stage 4.

Specifically, Milestone 2 delivers:
1. A fast **React + Vite (JavaScript)** single-page application styled with **Tailwind CSS v3** and equipped with **React Router**, **Axios**, **Recharts**, and **socket.io-client**.
2. A **responsive App Shell** (`Sidebar`, `TopBar`, `AppShell`) featuring a collapsible desktop navigation rail that converts into a slide-over drawer on mobile screens.
3. **7 reusable UI primitives** in `src/components/common/` (`Button`, `Badge`, `Loader`, `Modal`, `Toast`, debounced `SearchInput`, and paginated `Table`) so pages share identical styling, accessibility, and pagination behavior.
4. A **central API client** (`src/api/client.js`) and **UX route guard** (`ProtectedRoute`) wired across all **13 application routes**, plus placeholder pages showing what each screen will render without hardcoding fake dashboard metrics.

---

## 2. Architecture Decisions, Alternatives & Why We Chose This

### Decision 1: Central Axios Instance (`src/api/client.js`) Instead of Direct `axios` Calls in Components
- **What we chose**: Create one configured Axios instance in `frontend/src/api/client.js` with `baseURL: import.meta.env.VITE_API_URL`, a request interceptor for the JWT header, and a response interceptor for `401 Unauthorized` handling. Components and pages must never import `axios` directly.
- **Alternative**: Call `axios.get('http://localhost:5000/api/companies', { headers: { Authorization: ... } })` inside individual React components.
- **Why this choice**: Scattering base URLs and `Authorization` headers across dozens of files guarantees bugs when deploying to production or rotating token logic. Centralizing HTTP configuration in `src/api/client.js` means token attachment, timeouts, and `401` session-expiry redirects happen in **one place**.

### Decision 2: `ProtectedRoute` as a UX-Only Guard (Backend Is the Real Security Boundary)
- **What we chose**: Wrap authenticated routes in `ProtectedRoute` (`src/components/auth/ProtectedRoute.jsx`), which checks `localStorage` for a token and redirects unauthenticated visitors to `/login`.
- **Alternative**: Treat frontend route guards—or hiding the `/users` link in the sidebar—as sufficient security.
- **Why this choice**: **Frontend route guards are strictly for User Experience (UX), never security.** Any user can open browser DevTools, set a fake token in `localStorage`, or send `curl` requests directly to `/api/users`. Therefore, starting in Stage 3 & Stage 4, the Express backend verifies the cryptographic JWT signature (`verifyJWT`) and checks user roles (`authorizeRoles('Admin')`) on every protected endpoint—returning `401` or `403` regardless of what the React UI shows.

### Decision 3: Props-Driven Reusable Components in `src/components/common/`
- **What we chose**: Build `Table`, `SearchInput`, `Modal`, `Button`, `Badge`, `Loader`, and `Toast` as pure, reusable UI components controlled via props (`data`, `columns`, `page`, `totalPages`, `onPageChange`, `onSearch`).
- **Alternative**: Have `Table` fetch its own `/api/...` data internally or write separate HTML tables on every page.
- **Why this choice**: Keeping `Table` decoupled from API calls makes it usable for Companies, Contacts, Leads, Campaigns, Tasks, Notifications, and Users alike—and makes unit testing or swapping pagination state effortless.

### Decision 4: Debounced `SearchInput` (300ms Default Delay)
- **What we chose**: Buffer typing in `SearchInput` with a `setTimeout` (`delay = 300` ms) before invoking `onSearch(query)`.
- **Alternative**: Fire an API search request on every single `onChange` keystroke.
- **Why this choice**: Typing `"zaveri"` is 6 keystrokes. Without debouncing, the frontend fires 6 overlapping HTTP requests and MongoDB regex queries—wasting bandwidth and risking out-of-order responses overwriting newer results.

### Decision 5: Responsive Collapsible Sidebar + Mobile Drawer
- **What we chose**: Use one shared `NAV_ITEMS` configuration (`src/components/layout/navConfig.jsx`) rendered as a collapsible desktop `<aside>` (`w-64` vs `w-16`) on `lg+` screens and a fixed slide-over drawer with a backdrop overlay on smaller screens.
- **Alternative**: Build a separate mobile navigation menu or hide desktop links on narrow viewports.
- **Why this choice**: Sales reps often check hot accounts or follow-up tasks from phones/tablets on the go, and using a single `NAV_ITEMS` array prevents desktop and mobile menus from drifting out of sync. In collapsed desktop mode, fixed `shrink-0` sizing on the sidebar (`w-16`) and logo badge (`w-10 h-10`) prevents flex compression or clipping, while `title` and `aria-label` attributes keep icon-only links identifiable on hover and to screen readers.

### Decision 6: No Hardcoded Dashboard KPI Numbers
- **What we chose**: Render `—` placeholders and empty chart containers on `/dashboard` in Stage 2, and clearly label the 3 sample rows on `/companies` as Stage 2 mock UI data.
- **Alternative**: Hardcode fake metrics like `"142 Companies"` or `"Rs 4.2Cr"` into the dashboard JSX.
- **Why this choice**: Hardcoded numbers create the illusion that analytics work when they do not—and can accidentally ship into production. Keeping dashboard metrics blank until Stage 8's MongoDB aggregation pipelines ensures every number on the dashboard is genuinely database-driven.

---

## 3. Frontend Routing, Request & Guard Flow

```text
Browser URL (/companies, /dashboard, /users, ...)
   │
   ▼
React Router (<Routes> in src/App.jsx)
   ├── /login, /register ──► Public Auth Pages (redirect to /dashboard if token exists)
   │
   └── Authenticated Routes ──► <ProtectedRoute> (UX-only token check)
                                     │
                 no token ───────────┴──────────► Redirect to /login
                 token present
                     │
                     ▼
                 <AppShell> (Collapsible Sidebar + Mobile Drawer + TopBar)
                     │
                     ▼
                 Page Component (uses common/ Table, SearchInput, Modal, Toast)
                     │  (Stage 4+) calls service function in src/api/*.js
                     ▼
                 src/api/client.js (Axios + VITE_API_URL + Bearer token + 401 handler)
                     │
                     ▼
                 Express Backend API (REAL security boundary: JWT + RBAC + DB)
```

---

## 4. Key Code & Config Snippets Explained

### A. Central API Client (`frontend/src/api/client.js`)
```js
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});
```
- **Why `import.meta.env.VITE_API_URL`?** Vite exposes only environment variables prefixed with `VITE_` to browser code. Changing the backend URL between local dev (`http://localhost:5000/api`) and Stage 11 production deployment requires editing only `.env`, never source code.
- **Response `401` interceptor**: If the backend rejects an expired or tampered JWT with `401`, `apiClient` clears local auth storage and sends the user back to `/login`.

### B. `frontend/.env.example` (Without Creating `.env`)
```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```
- Committed as a safe template so any developer knows which variables Vite expects, while `.env` remains gitignored.

### C. `ProtectedRoute` (`frontend/src/components/auth/ProtectedRoute.jsx`)
- Checks `getToken()` and preserves `state={{ from: location }}` when redirecting to `/login`, so after signing in the user returns to the exact deep link (like `/companies/123`) they originally requested.

### D. Router Future Flags & Empty Favicon (`App.jsx` & `index.html`)
- Passing `future={{ v7_startTransition: true, v7_relativeSplatPath: true }}` to `BrowserRouter` opts into React Router v7's `React.startTransition` state updates and relative splat path resolution early to silence v6 deprecation warnings, while `<link rel="icon" href="data:," />` provides a valid empty icon so browsers do not log a `404` for `/favicon.ico`.

---

## 5. 10 Likely Placement Interview Questions & Model Answers

1. **Q: Why is a React `ProtectedRoute` NOT a real security boundary?**
   **A:** React runs entirely in the user's browser, where anyone can inspect JavaScript, modify `localStorage`, or call backend endpoints directly with `curl` or Postman. `ProtectedRoute` only improves UX by redirecting logged-out users; real security lives in backend JWT signature verification and role-based middleware.

2. **Q: Why create a central Axios instance (`src/api/client.js`) instead of calling `axios.get()` directly in components?**
   **A:** A central instance avoids duplicating `baseURL`, timeouts, `Authorization` header injection, and global `401` error handling across components, and keeps UI components decoupled from HTTP transport details.

3. **Q: How does debouncing work in `SearchInput`, and why is it important?**
   **A:** A `useEffect` schedules a `setTimeout` (e.g., 300ms) whenever the input value changes and clears the previous timer in its cleanup function. Only after the user pauses typing for 300ms does `onSearch` fire, preventing excessive API calls and race conditions.

4. **Q: Why does Vite require environment variables to start with `VITE_`?**
   **A:** It is a safety guardrail so sensitive server-side secrets (like database credentials or `JWT_SECRET` in a monorepo) are never accidentally bundled into public client-side JavaScript.

5. **Q: Why did you choose Tailwind CSS v3 utility classes with reusable components like `Button` and `Table`?**
   **A:** Tailwind accelerates responsive layout development (`lg:flex`, `sm:px-6`), while wrapping common patterns in `src/components/common/` prevents long utility strings from being copy-pasted across 13 pages.

6. **Q: What is the benefit of passing `data` and `onPageChange` to `Table` via props rather than fetching inside `Table`?**
   **A:** It follows the container/presentational pattern: the `Table` stays purely concerned with rendering rows, loading/empty states, and pagination controls, while parent pages control filtering, caching, and API endpoints.

7. **Q: How did you make the App Shell responsive for both desktop and mobile users?**
   **A:** On `lg` and wider screens, `Sidebar` renders inline in the flex layout with an expand/collapse toggle (`w-64` vs `w-20`). On smaller screens, it hides inline and opens as a fixed `z-50` drawer with a backdrop overlay triggered from the `TopBar` hamburger button.

8. **Q: Why use React Context (`ToastProvider` + `useToast`) for toast notifications?**
   **A:** Any page, modal, or form deeply nested inside `AppShell` can trigger a consistent notification without prop-drilling callback functions through every intermediate component.

9. **Q: Why does Axios's `401` response interceptor check `currentPath !== '/login'` before redirecting?**
   **A:** If a failed login request itself returns `401 Invalid credentials`, redirecting unconditionally would reload `/login` and wipe out the inline error banner before the user could read it.

10. **Q: What is the difference between `BrowserRouter` routes `/companies` and `/companies/:id`?**
    **A:** `/companies` is a static collection route listing accounts, while `:id` is a dynamic URL parameter read via `useParams()` inside `CompanyDetailPage` so one component can display any company's details based on the URL.
