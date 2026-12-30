<div align="center">
  <img src="./public/logo.png" alt="KindConnect Logo" width="180" />

  <h1>KindConnect</h1>

  <p><strong>NGO resource coordination, crisis mapping, and hybrid AI decision-support platform.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/React-19-20232a?logo=react" alt="React 19" />
    <img src="https://img.shields.io/badge/Vite-8-646cff?logo=vite" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Firebase-12-ffca28?logo=firebase&logoColor=000" alt="Firebase 12" />
    <img src="https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet" alt="Leaflet" />
    <img src="https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=fff" alt="Node.js 22+" />
  </p>
</div>

## Overview

KindConnect helps non-governmental organizations (NGOs), field reporters, volunteers, and partner organizations coordinate emergency response workflows from intake to documented completion. It combines **Firebase Authentication and Firestore**, a **server-side Node.js AI proxy** for Google Gemini, and a **deterministic decision engine** so core triage, volunteer matching, clustering, resource allocation, and impact reporting remain transparent and functional even when the AI provider is unavailable.

> **Operational disclaimer:** KindConnect is a coordination and decision-support tool. It is not a replacement for official emergency services, medical triage, or psychological assessment.

## Problem Statement

Local NGOs often manage crisis intake through fragmented channels (messages, spreadsheets, verbal reports), creating recurring operational bottlenecks:

- **Delayed triage:** Critical reports can be buried behind incomplete or high-volume submissions.
- **Manual volunteer assignment:** Coordinators lack transparent ways to compare skills, proximity, availability, and current workload.
- **Duplicate incident reporting:** Multiple reports for the same incident risk double-counting affected populations and misallocating supplies.
- **Inventory blind spots:** Limited stock across partner organizations requires shortage visibility and atomic allocation updates.
- **Accountability gaps:** Reporting outcomes accurately requires verified records rather than fabricated summaries.

## Key Features

### Crisis Reporting & Assessment
- Structured incident intake with category, description, self-reported severity, affected count, and optional map coordinates.
- Privacy toggle (`protectLocation`) to fuzz precise coordinates on shared map views for vulnerable, medical, or safety incidents.
- Hybrid urgency scoring (0–100) with factor breakdowns, missing-information flags, human-review indicators, and audited coordinator overrides.

### Volunteer Coordination
- Firebase-authenticated volunteer registration with skill checkboxes and service areas.
- Weighted volunteer matching (Skills 35%, Proximity 25%, Availability 15%, Reliability 15%, Workload 10%).
- Specialized category gating (e.g., medical issues require `medical` skill), exclusion of unavailable or overloaded volunteers (`>= 3` active tasks), and deterministic tie-breaking.
- Non-diagnostic operational workload risk indicators (`Green` / `Yellow` / `Red`) derived from measurable task counts.

### Geographic Crisis Intelligence
- Interactive **Leaflet** + OpenStreetMap map integrated into the operations dashboard and report submission form.
- Accessible urgency markers, category/status filters, cluster indicators, aggregate volunteer availability (no private addresses), and an accessible list-view fallback.

### Resource Allocation & Shortage Intelligence
- NGO inventory management across six categories (`food`, `drinking_water`, `medical_supplies`, `shelter_materials`, `transportation`, `essential_equipment`) with unit validation.
- Resource requests, deterministic shortage calculation, and allocation recommendations that strictly prevent incompatible unit conversions.
- **Atomic Firestore transactions** for reserving and distributing stock to prevent negative balances, over-allocation, and race conditions.
- Draft micro-grant narratives linked to crisis clusters (marked as drafts with no fabricated cost estimates or payment processing).

### Impact Analytics & Accountability
- Deterministic metrics computed from authorized Firestore records: total/verified/resolved/outstanding reports, deduplicated verified beneficiaries, task completion rate, average and median response time, active volunteer counts, and net resource shortages.
- Date range and organization filters, category breakdown chart, CSV export, print-friendly report layout, and optional draft narrative summary.

### Security & Access Control
- Firebase Authentication (Email/Password) with role profiles in `users/{uid}`.
- Self-registration strictly limited to `citizen` or `volunteer` roles.
- Default-deny `firestore.rules` replacing expired demo rules, with role-based checks, valid task status transitions, and append-only `audit_logs`.
- Server-side AI proxy (`server/index.mjs`) verifying Firebase ID tokens against Google JWKS (`RS256`), keeping `GEMINI_API_KEY` out of frontend bundles.

## Application Workflow

```mermaid
flowchart LR
  A["Citizen / Reporter\nSubmits Report"] --> B["Firestore\nreports collection"]
  B --> C["Hybrid Urgency Engine\n(AI Proxy + Deterministic Baseline)"]
  C --> D["Cluster & Duplicate Check\n(Human Confirmation Required)"]
  D --> E["Coordinator Review\n(Override + Audit Log)"]
  E --> F["Weighted Volunteer Match\n(35/25/15/15/10)"]
  F --> G["Task Assignment\n& Status Transitions"]
  G --> H["Resource Allocation\n(Atomic Transactions)"]
  G --> I["Impact Analytics,\nCSV Export & Draft Report"]
```

## System Architecture

```mermaid
flowchart TD
  UI["React 19 + Vite 8 Frontend\n(Leaflet Map, Dashboard, Forms)"]
  Auth["Firebase Authentication\n(Email/Password + ID Tokens)"]
  DB["Cloud Firestore\n(Default-Deny Security Rules)"]
  Proxy["Node.js AI Proxy\n(server/index.mjs)"]
  Engine["Deterministic Decision Engine\n(src/utils/decisionEngine.js)"]
  Gemini["Google Gemini API\n(Server-Side Only)"]

  UI -->|"Sign In / Register"| Auth
  UI -->|"Authorized CRUD & Transactions"| DB
  UI -->|"Bearer ID Token\n/api/ai/*"| Proxy
  UI -.->|"Offline Fallback"| Engine
  Proxy -->|"Verify RS256 JWT"| Auth
  Proxy -->|"Baseline + Validation"| Engine
  Proxy -->|"GEMINI_API_KEY"| Gemini
```

## AI & Decision-Making System

KindConnect uses **heuristic deterministic algorithms** combined with optional **Gemini contextual interpretation**. It does **not** use trained machine learning models.

| Capability | Deterministic Baseline | Optional Gemini Role | Safeguards |
| --- | --- | --- | --- |
| Urgency scoring (`v2.0.0`) | Severity, logarithmic affected count, life-threat/shortage/vulnerability keywords, elapsed time, completeness | Contextual score (60/40 blend with baseline), summary, action category, missing info | Score bounded 0–100; life-threat reports floored at `>= 80`; single `scoreToLevel()` mapping |
| Volunteer matching | 35% skills, 25% proximity (Haversine or text overlap), 15% availability, 15% reliability (65 prior for new volunteers), 10% workload | Explanations for pre-ranked verified candidates | Cannot invent volunteer IDs or change scores; coordinator approval required |
| Crisis clustering | Category, geographic proximity (`<= 5 km`) or text overlap, `<= 72h` window, Jaccard similarity | Short summary reason | Never auto-deletes/merges; deduplicates likely duplicate affected counts |
| Impact scenarios | Qualitative risk notes separating facts, assumptions, and missing data | Contextual scenario narrative | No invented casualty counts or uncalibrated probabilities |
| Impact statements & grants | Factual draft template from verified record fields | Concise narrative phrasing | Marked as drafts; financial figures left null for human budgeting |

All user-supplied text passes through `sanitizeUserText()` to filter control characters and common prompt-injection markers. Requests use bounded timeouts, exponential backoff with jitter on transient HTTP errors (`429`, `5xx`), in-memory caching where safe, and sliding-window rate limiting.

## Technology Stack

Verified from `package.json`:

- **Frontend:** React `^19.2.5`, React DOM `^19.2.5`, React Router DOM `^7.14.2`, Vite `^8.0.10`, Leaflet `^1.9.4`
- **Backend / Database:** Firebase `^12.12.1` (Auth + Cloud Firestore), Node.js built-in HTTP/Crypto AI proxy (`server/index.mjs`)
- **AI Provider:** Google Gemini API (server-side only via `GEMINI_API_KEY`, default model configurable via `GEMINI_MODEL`)
- **Testing:** Vitest (unit, security invariant, and AI evaluation tests)
- **Containerization:** Docker (`node:22-alpine` + `nginx:stable-alpine`), Cloud Build (`cloudbuild.yaml`)

## Project Structure

```text
KindConnect/
├── .github/workflows/ci.yml    # CI workflow (test, build, secret leak check)
├── public/                     # Static assets including logo.png
├── server/
│   ├── auth.mjs                # Firebase RS256 JWKS token verification
│   ├── geminiClient.mjs        # Centralized Gemini HTTP client with retries/cache
│   ├── index.mjs               # Rate-limited /api/ai/* HTTP proxy
│   └── loadEnv.mjs             # Minimal zero-dependency .env loader
├── src/
│   ├── components/             # CrisisMap, ImpactAnalytics, Navbar, ProtectedRoute, badges
│   ├── context/AuthContext.jsx # Firebase Auth session & role profile context
│   ├── pages/                  # RoleSelector, AuthPage, Dashboard, SubmitReport, ReportDetail, etc.
│   ├── utils/
│   │   ├── analytics.js        # Deterministic metrics, deduplication & CSV export
│   │   ├── constants.js        # Shared enums, roles, weights, resource categories
│   │   ├── decisionEngine.js   # Shared deterministic hybrid AI engine
│   │   ├── fallbackScore.js    # Baseline score & single level mapping
│   │   └── urgencyHelpers.js   # Color/level/time formatting helpers
│   ├── App.jsx                 # Route definitions & role guards
│   ├── firebase.js             # Auth, Firestore CRUD, atomic resource transactions
│   └── gemini.js               # Authenticated proxy client with local fallbacks
├── tests/
│   ├── analytics.test.mjs      # Analytics & CSV escaping tests
│   ├── decisionEngine.test.mjs # AI engine, safety floors & matching tests
│   └── security.test.mjs       # Rules invariants & secret exposure tests
├── Dockerfile
├── cloudbuild.yaml
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
├── nginx.conf
└── vite.config.js
```

## Local Installation (Windows CMD)

### Prerequisites
- **Node.js 22 or newer** (recommended for Vite 8 and native `fetch`/`crypto` in the AI proxy)
- **npm 10+**
- Optional: Java + `firebase-tools` if running local Firebase Emulators

### 1. Clone and install dependencies

```cmd
git clone https://github.com/k1llbyt3/KindConnect.git
cd KindConnect
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` using Windows CMD:

```cmd
copy .env.example .env
```

Fill in your public Firebase client config (`VITE_FIREBASE_*`) and your **server-side** Gemini key (`GEMINI_API_KEY`, **without** the `VITE_` prefix).

> If a `VITE_GEMINI_API_KEY` was previously used in a browser build or shared environment, **revoke and rotate it** in Google AI Studio and place the new key only in `GEMINI_API_KEY`.

### 3. Run the backend AI proxy and frontend

Open two Windows CMD terminals in the `KindConnect` directory:

**Terminal 1 — AI proxy (`http://127.0.0.1:8787`):**
```cmd
npm run server
```

**Terminal 2 — Vite dev server (`http://localhost:5173`):**
```cmd
npm run dev
```

Vite proxies `/api/*` requests to `http://127.0.0.1:8787` automatically during local development.

### 4. Optional: Run Firebase Emulators

```cmd
npm run emulators
```

Set `VITE_USE_FIREBASE_EMULATORS=true` in `.env` to point the frontend at the local Auth (`9099`) and Firestore (`8080`) emulators.

## Environment Variables

| Variable | Location | Required | Purpose |
| --- | --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Frontend | Yes | Public Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Frontend | Yes | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Frontend | Yes | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Frontend | Yes | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Frontend | Yes | Firebase sender ID |
| `VITE_FIREBASE_APP_ID` | Frontend | Yes | Firebase web app ID |
| `VITE_AI_API_URL` | Frontend | Optional | Base URL of AI proxy in production (blank in dev) |
| `VITE_USE_FIREBASE_EMULATORS` | Frontend | Optional | Set `true` to connect to local Auth/Firestore emulators |
| `GEMINI_API_KEY` | Backend only | Optional | Server-side Gemini API key (if omitted, deterministic fallbacks run) |
| `GEMINI_MODEL` | Backend only | Optional | Gemini model identifier (default: `gemini-2.0-flash`) |
| `FIREBASE_PROJECT_ID` | Backend only | Yes (prod) | Used to verify JWT `aud`/`iss` claims |
| `AI_SERVER_PORT` | Backend only | Optional | AI proxy listen port (default: `8787`) |
| `ALLOWED_ORIGINS` | Backend only | Optional | Comma-separated CORS allowlist |

## Security & Privacy

- **Authentication & RBAC:** Enforced via Firebase Authentication and `firestore.rules`. Self-registration only permits `citizen` or `volunteer`. Coordinator, Partner NGO, and Admin roles must be assigned directly by an administrator in Firestore (`users/{uid}`).
- **Protected AI credentials:** Gemini credentials are read solely by `server/index.mjs` and are never embedded in the Vite bundle, `Dockerfile`, or `cloudbuild.yaml`.
- **Location privacy:** Reports include a privacy toggle to fuzz coordinates on shared map views. Private volunteer home addresses are not displayed.
- **Auditability:** Urgency overrides, cluster confirmations/dismissals, task assignments, inventory additions, allocations, and distributions write to append-only `audit_logs`.
- **Limitations:** This is a community coordination platform and has not undergone formal security penetration testing or regulatory certification (e.g., HIPAA/SOC 2).

## Testing

```cmd
npm test
npm run build
```

Verified locally:
- `npm test` — 3 test files, 17 passing unit/evaluation/security-invariant tests.
- `npm run build` — production Vite bundle builds cleanly with zero `VITE_GEMINI_API_KEY` references in `dist/`.

## Deployment

`Dockerfile` and `cloudbuild.yaml` build the static frontend container (via Artifact Registry substitutions, without Gemini secrets) and serve it on port `8080` with Nginx security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

Deploy `server/index.mjs` separately as a Node.js 22+ service (e.g., Cloud Run or any Node host) with `GEMINI_API_KEY`, `FIREBASE_PROJECT_ID`, and `ALLOWED_ORIGINS` set in runtime environment variables, and pass its URL via `VITE_AI_API_URL` when building the frontend.

> Do not deploy new Firestore rules or cloud resources to a live production project without explicit approval and testing.

## Limitations & Roadmap

- **Gemini quotas & availability:** Rate limits or network failures automatically degrade to clearly labeled deterministic fallbacks.
- **Heuristic algorithms:** Urgency weights, volunteer match weights, and resource baselines are initial engineering heuristics and should be calibrated with real operational history.
- **Map tiles & geocoding:** Uses free OpenStreetMap tiles (subject to tile usage policy). Manual pin selection is supported; automated address geocoding is not integrated.
- **Emulator rule tests:** Full `@firebase/rules-unit-testing` integration tests require running the Firestore emulator in a test environment.

## Contribution & License

Contributions are welcome via feature branches and pull requests. Please ensure `npm test` and `npm run build` pass before opening a PR.

No formal `LICENSE` file is currently present in this repository. Please confirm licensing terms with the repository owner before redistributing or deploying commercially.
