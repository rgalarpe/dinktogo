# DinkToGo — Pickleball Court Booking Platform

**DinkToGo** is a modern, city-wide pickleball court booking web application built for **Cagayan de Oro (CDO), Philippines**. It connects pickleball players, local court owners, and city administrators in one fast, mobile-friendly platform—designed to eliminate manual chat scheduling, prevent double-bookings, and streamline court operations.

---

## What DinkToGo Does

### For Players
- **Discover Courts Easily:** Search active venues by name or street address, view hourly rates (`₱`) and operating hours, and browse paginated venue listings.
- **Live Hourly Availability:** Check real-time open, pending, booked, or maintenance slots in Philippine Time (`Asia/Manila`, UTC+8) up to 30 days in advance.
- **No Double-Bookings:** Reserve 1 to 3 consecutive hours with database-level slot locking—two players can never accidentally book the same court at the same time.
- **Simple Offline Payment Proof:** When a court owner requests payment (e.g., GCash, Maya, or bank transfer), players can submit the last 5 digits of their reference number and/or a receipt screenshot (automatically compressed in the browser for fast, lightweight uploads).
- **Fair Cancellation & Refund Tracking:** Pending unpaid bookings can be cancelled immediately. Once approved, players can request cancellation at least 3 hours before start time and view refund proof provided by the court owner.
- **Instant Alerts & Profile Control:** Stay updated with real-time unread alert counters and update personal contact details anytime.

### For Court Owners
- **At-a-Glance Operations Dashboard:** View a 14-day bookings trend chart, today's booked revenue and court-hours, live court utilization ring, and the next upcoming check-in countdown.
- **Streamlined Booking Queue:** Default **Needs Action** filter surfaces pending requests, submitted payment proofs, and cancellation requests first—with 10-per-page pagination and one-line actions (**Approve**, **Deny**, **Request Payment**, **View Proof**, **Completed**, **No-Show**).
- **Refund Proof Accountability:** Approving a cancellation on a paid booking prompts the owner for refund reference digits or a compressed refund screenshot, sent directly to the player.
- **Walk-In & Availability Control:** Log phone/walk-in players directly onto the schedule and block courts for maintenance or private events (with automatic conflict warnings if bookings overlap).
- **Self-Service Venue & Court Settings:** Update venue name, address, operating hours, and payment instructions; edit court names, surfaces, and hourly rates; add new courts; or submit additional venues.

### For City Administrators
- **City-Wide Platform Overview:** Monitor total CDO bookings, today's booked court revenue, and city-wide court utilization across all active venues.
- **Venue & Owner Onboarding:** Approve, pause, or resume court venues, review new court owner applications, and inspect any venue's dashboard in strict read-only mode.
- **Account Governance:** Suspend or reactivate player and owner accounts with immediate enforcement, while maintaining strict role separation (admins cannot interfere with a court owner's booking approvals).

---

## Key Highlights

- **Zero Double-Booking Guarantee:** Enforced directly at the database layer with transactional locking and idempotent booking requests.
- **Automatic Hold Expiry:** Pending reservations hold a court for up to 12 hours and automatically release if the hold expires or the scheduled start time passes.
- **Passwordless Google Sign-In:** Verified Google email onboarding with secure `HttpOnly` signed session cookies—no passwords to remember or leak.
- **Fast & Accessible on Every Device:** High-contrast neobrutalist light-mode design, keyboard-accessible dialogs and tables, lazy-loaded dashboards, and a lightweight customer bundle (< 140 KB gzipped).
- **Cost-Efficient Cloud Architecture:** Engineered to run reliably on always-free cloud tiers with zero third-party storage, analytics, or charting bloat.

---

## Technology Overview

| Layer | Technology | Role |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite, React Router v7 | Fast single-page web app with accessible, responsive UI |
| **API & Hosting** | Cloudflare Pages & Pages Functions | Global edge hosting and secure serverless API endpoints |
| **Database** | Oracle Autonomous AI Database (via ORDS OAuth2) | Transactional storage, slot-conflict prevention, and scheduled hold expiry |
| **Authentication** | Google Identity Services (GIS) + HMAC-SHA256 Cookies | Verified email signup and passwordless sign-in |
| **Testing** | Vitest, Testing Library, Playwright | Unit, API concurrency/role-guard, and end-to-end smoke tests |

---

## Project Structure

```text
├── src/            # React frontend (venues, booking, auth, notifications, owner & admin portals)
├── functions/      # Cloudflare Pages Functions API (/api/*) and auth/security helpers
├── shared/         # Shared TypeScript types, Zod validation schemas, and slot/metric domain logic
├── public/         # Static assets (favicon) and strict HTTP security headers (_headers)
└── tests/          # Unit tests, API concurrency/role-guard tests, and Playwright E2E smoke tests
```

---

## Development Scripts

```bash
# Install dependencies (Node 20+)
npm install

# Build production frontend bundle
npm run build

# Run full-stack locally (Cloudflare Pages + Functions on http://localhost:8788)
npm run dev:pages

# Quality checks
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run test:e2e
```

---

&copy; 2026 [rommel.is-a.dev](https://rommel.is-a.dev)
