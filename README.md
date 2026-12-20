# TraumaBridge AI

**Intelligent Emergency Coordination and Trauma-Care Readiness Platform**  
*IIT Madras Road Safety Innovation Challenge & Hackathon 2027*

---

## 1. Selected Theme and Problem Statement

- **Theme:** Theme 3 — *Emergency Care that Saves Crash Victims*
- **Problem Statement:** During road traffic crashes, emergency call-takers and responders frequently receive fragmented, hurried bystander reports with missing details (exact victim counts, scene hazards, visible warning signs, or ages). Manually turning unstructured narratives into clean handover briefs while simultaneously matching crash needs against trauma-care capabilities, open capacity, and proximity increases coordination overhead under time pressure.
- **Scope Note:** TraumaBridge AI is a decision-support prototype designed to assist **human** dispatchers with structured information extraction and transparent facility ranking. It does **not** diagnose injuries, make autonomous triage/dispatch decisions, or connect to real hospitals or live EMS networks.

---

## 2. Solution Overview

TraumaBridge AI combines three focused workflows in one responsive full-stack web application:

1. **Structured Crash Incident Reporting & Map Pinning** — A validated intake form supporting location text, Chennai corridor presets, interactive OpenStreetMap coordinate pinning, reported victim count, incident date/time, observed visible warning signs, and free-text scene descriptions.
2. **Server-Side AI Handover Structuring (Non-Diagnostic)** — Uses the Gemini API (`@google/genai` Interactions API, `gemini-helium`) exclusively on the Node.js backend to extract reported facts, separate explicitly missing and unknown details, flag scene hazards, and draft a concise emergency handover summary for mandatory human verification.
3. **Transparent Simulated Hospital Matching & Responder Dashboard** — Ranks 8 clearly labeled **simulated** Chennai trauma-care facilities using a deterministic 100-point rubric (Capability Match: 50 pts, Simulated Availability: 30 pts, Estimated Distance: 20 pts), computes data confidence (`High` / `Medium` / `Low`) and suitability warnings, explains every score, visualizes routes on OpenStreetMap, and enforces human verification before advancing an incident to `Dispatch Coordinated`.

---

## 3. How the Application Works

```text
Browser (React 19 + TypeScript + Tailwind v4 + Leaflet/OpenStreetMap)
   │
   │  Typed REST requests (/api/*) — no API keys in browser bundle
   ▼
Node.js + Express Backend (server.ts, port 3000)
   ├── Zod Validation & Policy Checks
   │     ├── Strict request & date validation (malformed JSON returns HTTP 400)
   │     ├── Active duplicate detection (10-minute SHA-256 fingerprint, HTTP 409)
   │     └── Status transition & human verifier enforcement (PATCH /api/incidents/:id)
   ├── Gemini Extraction Service (server/gemini.ts)
   │     ├── Calls ai.interactions.create() with gemini-helium + JSON schema
   │     ├── 30s timeout guard, transient retry, strict Zod response validation
   │     └── Rejects malformed/null/empty outputs explicitly (never fabricates AI text)
   ├── Deterministic Matching Engine (src/shared/matching.ts)
   │     ├── Haversine distance × 1.25 urban factor (simulated, not live traffic)
   │     ├── Weighted score (50 Capability / 30 Availability / 20 Distance)
   │     └── Freshness threshold (60 min), confidence rating & tie-breaker order
   ├── Reproducible Evaluation Suite (server/evaluator.ts)
   │     └── 8 deterministic verification checks + 6 live AI simulated crash scenarios
   └── Hardened Local JSON Store (server/store.ts -> data/incidents.json)
         ├── In-process async write mutex prevents concurrent lost updates
         ├── Atomic temp-file write + fsync + rename with 0600 permissions
         ├── Pre-write Zod validation & monotonic TB-### reference codes
         └── Corrupted JSON backed up safely without silently discarding data
```

### API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Returns server status, `geminiConfigured` boolean (no secret), storage mode, and incident count |
| `GET` | `/api/hospitals` | Returns the 8 simulated facilities and simulation disclaimer |
| `GET` | `/api/scenarios` | Returns the 6 predefined simulated crash scenarios |
| `GET` | `/api/incidents` | Lists persisted incident records (newest first) |
| `GET` | `/api/incidents/:id` | Retrieves a single incident record by ID |
| `POST` | `/api/incidents` | Validates input, checks recent duplicates (`409`), runs Gemini extraction + matching, persists record (`201`) |
| `POST` | `/api/incidents/:id/extract` | Re-runs Gemini extraction and matching on an existing record |
| `PATCH` | `/api/incidents/:id` | Updates status (enforcing transition rules), human verification sign-off, or selected hospital |
| `DELETE` | `/api/incidents/:id` | Deletes an incident record (requires `X-Confirm-Destructive: true`, plus `ADMIN_ACCESS_TOKEN` if configured) |
| `POST` | `/api/incidents/reseed` | Resets store to the 2 initial simulated demonstration records (requires `X-Confirm-Destructive: true`, plus `ADMIN_ACCESS_TOKEN` if configured) |
| `POST` | `/api/evaluate/deterministic` | Runs the 8 reproducible deterministic checks (offline, no API calls) |
| `POST` | `/api/evaluate` | Runs the 6 simulated crash scenarios concurrently via `Promise.allSettled` (rate-limited, returns matched/missed concepts and top 3 facility matches) |

---

## 4. Setup and Execution Instructions

### Prerequisites
- **Node.js** `>= 22.x` (tested on `v22.24.0`)
- **npm** (or **bun**)
- A valid **Gemini API key** for live AI extraction (the 8 deterministic checks, manual-review incident saving, OpenStreetMap views, and matching algorithm still work without a key)

### Dependencies
- **Runtime:** `@google/genai`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `dotenv`, `express`, `leaflet`, `lucide-react`, `react`, `react-dom`, `tsx`, `vite`, `zod`
- **Development:** `@types/express`, `@types/leaflet`, `@types/node`, `@types/react`, `@types/react-dom`, `autoprefixer`, `esbuild`, `tailwindcss`, `typescript`

### Environment Variables
Copy `.env.example` to `.env` (never commit `.env` or real keys):
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
# Optional: when set, DELETE and reseed require X-Admin-Token or Bearer header
# ADMIN_ACCESS_TOKEN="REPLACE_WITH_LONG_RANDOM_TOKEN"
```
`GEMINI_API_KEY` and `ADMIN_ACCESS_TOKEN` are read **exclusively on the server**.

### Commands
1. **Install dependencies** (`tsx` is included in `dependencies`, so `npm start` works even after production installs):
   ```bash
   npm install
   ```
2. **Run automated backend & deterministic evaluation tests:**
   ```bash
   npm test
   ```
3. **Type-check:**
   ```bash
   npm run lint
   ```
4. **Run in development mode (Express API + Vite middleware on port 3000):**
   ```bash
   npm run dev
   ```
5. **Build and run in production mode:**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## 5. Data Sources, Simulated Facilities and Technology Components

| Component | Source / Status | Notes |
| :--- | :--- | :--- |
| Trauma-care facilities (8 records) | **SIMULATED** (`src/shared/hospitals.ts`) | Fictional facility names (`SIM-A1` through `SIM-H8`) around Chennai with simulated ER bays, ICU beds, operating theatres, blood bank reserves, and snapshot timestamps. No real hospital partnerships exist. |
| Evaluation scenarios (6 live + 8 deterministic) | **SIMULATED** (`src/shared/scenarios.ts`, `server/evaluator.ts`) | Hand-authored synthetic accident reports and edge-case hospital fixtures created strictly for hackathon testing. |
| Map tiles & rendering | OpenStreetMap + Leaflet (`1.9.x`) | Public OSM raster tiles rendered in `src/components/OsmMap.tsx`. Straight-line corridor overlays are not live road navigation. |
| AI incident extraction | Gemini API (`@google/genai`, `gemini-helium`) | Server-side Interactions API (`store: false`, `thinking_level: "minimal"`) with JSON Schema output validation. |
| Persistence | Local JSON file (`data/incidents.json` + `data/sequence.json`) | Server-side file persistence with atomic temp+`fsync`+rename writes, persisted monotonic `TB-###` sequence, fail-closed integrity validation, and corrupted-file backup. **Honesty disclosure:** Because Firebase setup was declined, there is **no cloud database** in this repository. Durable persistence across ephemeral cloud redeploys or multi-instance scaling cannot be guaranteed. |
| Security & EMS integrations | Prototype guardrails only | Includes per-IP sliding-window rate limiting on AI/evaluation routes, `256kb` request limit, `X-Confirm-Destructive: true` confirmation header, and optional `ADMIN_ACCESS_TOKEN` check. **Not secure for public emergency-service deployment** without full user authentication, RBAC, TLS termination, audit logging, and security review. No real 108/112, EHR, or ambulance dispatch integration exists. |

---

## 6. Actual Evaluation Results, Test Conditions and Known Failure Cases

All metrics below were recorded by executing the real test suite against the local Node.js backend (`v22.24.0`, `2026-12-20`) with simulated inputs. These measurements validate software behavior only and do **not** represent clinical accuracy, real emergency-response improvements, or casualty/mortality reductions.

### A. Automated Backend & Persistence Tests (`npm test`)
- **Result:** **15 / 15 Passed**
- Verified:
  - Create, read, and update incident CRUD workflow
  - Persistence across a fresh `IncidentStore` instance (simulated restart)
  - Concurrent write safety across 12 simultaneous creations (zero lost updates, 100% unique IDs and `TB-###` codes)
  - Concurrent updates across multiple distinct records and serialized updates to the exact same record
  - Monotonic reference code persistence in `data/sequence.json` — codes are never reused even after deleting **all** records and restarting
  - Missing storage file auto-initialization (empty or seeded)
  - Recent duplicate submission detection (SHA-256 fingerprint within 10-minute window)
  - Corrupted `incidents.json` and `sequence.json` backed up safely without overwriting original files
  - Fail-closed `STORAGE_RECORD_INVALID` backup & error when persisted records fail schema validation
  - `data/` directory read/write permission and symlink boundary checks
  - Pre-write Zod validation rejecting invalid records (`victimCount: -3`)
  - Status transition matrix blocking unverified jumps (`Reported -> Dispatch Coordinated`)
  - All 8 deterministic evaluation checks

### B. Live Backend Restart, Security & Production Start Checks (HTTP)
- `POST /api/incidents` (valid request): HTTP `201` (`completed` extraction, unique UUID + `TB-001`)
- `POST /api/incidents` (duplicate within 10 min): HTTP `409 DUPLICATE_INCIDENT`
- `PATCH /api/incidents/seed-demo-002` (`Reported -> Dispatch Coordinated`): HTTP `400 INVALID_STATUS_TRANSITION`
- `PATCH` (`verified: true` with blank `verifiedBy`): HTTP `400 VERIFIER_NAME_REQUIRED`
- `POST /api/incidents` (`{bad json`): HTTP `400 Invalid JSON request payload.`
- `POST /api/incidents` (`incidentDateTime: "not-a-real-date"`): HTTP `400` field validation error
- `POST /api/incidents/reseed` and `DELETE /api/incidents/seed-demo-001` without `X-Confirm-Destructive`: HTTP `400 DESTRUCTIVE_CONFIRMATION_REQUIRED`
- Production start (`NODE_ENV=production node --import tsx server.ts` with `ADMIN_ACCESS_TOKEN` set): serves `dist/index.html` (`200`), `/api/health` (`200`), and rejects reseed without matching admin token (`401 ADMIN_TOKEN_REQUIRED`)
- Live `POST /api/evaluate` (`scenario-guindy-pileup`, `Promise.allSettled`): `status: success`, AI extraction `4,408 ms`, matching `1 ms`, `matchedConcepts: [fire, fuel]`, `missedConcepts: [age, time]`, returned top 3 matches with reasons and missing capabilities.
- **Actual server restart persistence check:** Created a test record, restarted the Express server, verified `GET /api/incidents/:id` returned HTTP `200` with identical fields, then deleted the test record cleanly.

### C. Deterministic Evaluation Suite (`POST /api/evaluate/deterministic` — 8/8 Passed)

| Test ID | Status | Time | Measured Outcome |
| :--- | :---: | :---: | :--- |
| `det-capability-priority` | PASS | 0.88 ms | `SIM-E5` (96.8/100, cap 50/50) outranked closer limited facility `SIM-F6` (54.5/100, cap 12.5/50) |
| `det-availability-scaling` | PASS | 0.42 ms | `SIM-G7` flagged open ER bay shortage (`4 < 6` reported victims) |
| `det-distance-missing-coords` | PASS | 8.32 ms | Assigned neutral distance (`10/20`) and lowered confidence to `Medium` |
| `det-stale-and-unavailable` | PASS | 0.20 ms | 360-min-old zero-capacity fixture flagged stale, unsuitable, `Medium` confidence, `0.5/30` availability |
| `det-tie-breaking` | PASS | 0.14 ms | Equal scores (`98/100`) ranked `SYN-A` before `SYN-B` regardless of input order |
| `det-no-suitable-facility` | PASS | 0.08 ms | Flagged `noSuitableFacility=true` when `0/3` required capabilities matched |
| `det-invalid-ai-output` | PASS | 1.44 ms | Rejected empty, malformed JSON, `null`, and wrong-typed array payloads with typed errors |
| `det-status-transitions` | PASS | 0.04 ms | Blocked `Reported -> Dispatch Coordinated`; allowed verified path |

### D. Live AI Simulated Scenario Suite (`POST /api/evaluate` — 6/6 Succeeded)

*Test condition: Executed in parallel batches of 3 via live Gemini API (`gemini-helium`, `thinking_level: "minimal"`).*

| Scenario ID (Simulated) | Status | Completeness | Missing-Info Keyword Check | Top Facility (Score) | Capability Alignment | AI Time | Match Time |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `scenario-guindy-pileup` | PASS | 100% | 2/4 | `SIM-A1` (95.4) | 100% | 17,369 ms | 1 ms |
| `scenario-adyar-pedestrian` | PASS | 100% | 4/4 | `SIM-E5` (93.0) | 100% | 11,200 ms | 1 ms |
| `scenario-tambaram-burn` | PASS | 100% | 3/4 | `SIM-G7` (96.0) | 100% | 17,457 ms | 1 ms |
| `scenario-incomplete-bystander` | PASS | 100% | 4/4 | `SIM-B2` (97.0) | 100% | 13,844 ms | 1 ms |
| `scenario-mass-casualty-bus` | PASS | 100% | 2/3 | `SIM-A1` (96.2) | 100% | 2,521 ms | 1 ms |
| `scenario-cardiac-chest-impact` | PASS | 100% | 4/4 | `SIM-E5` (100.0) | 100% | 17,816 ms | 1 ms |

### Known Failure Cases & Limitations
- **Keyword evaluation sensitivity:** Word-boundary checks detected `19 / 23` (82.6%) expected missing-concept keywords across the 6 live scenarios. When Gemini expresses the same gap with synonyms (e.g., phrasing "hazardous materials" instead of `"fuel"`), strict keyword checks report a miss even when the gap was surfaced.
- **Variable Gemini API latency under parallel load:** Live extraction times ranged from `2.5 s` to `17.8 s` when running 3 scenarios concurrently; a 30-second server-side timeout prevents indefinite hangs and allows explicit manual-review fallback.
- **Single-process local JSON persistence & in-memory rate limiting:** Both the async write mutex and the IP sliding-window rate limiter operate inside **one** Node.js process; use a shared database and distributed rate limiter before multi-replica hosting.
- **Not production-hardened for real emergency dispatch:** Optional `ADMIN_ACCESS_TOKEN` protects destructive endpoints when configured, and no full user login, RBAC, or clinical certification exists.
- **Simulated routing & availability:** Distances use a `1.25×` straight-line urban multiplier at an assumed `26 km/h`, not live traffic routing or real hospital bed feeds.

---

## 7. Demo Video and Pitch Deck Links

- **Demo Video:** `[PLACEHOLDER — Insert unlisted YouTube / Google Drive demo link before submission]`
- **Pitch Deck (Slides / PDF):** `[PLACEHOLDER — Insert presentation link before submission]`
- **Repository / Source Export:** `[PLACEHOLDER — Insert GitHub repository link if applicable]`

---

## 8. Team Details and Contributions

- **Team Name:** `[TEAM NAME PLACEHOLDER]`

| Member Name | Role | Contributions |
| :--- | :--- | :--- |
| `[Member 1 Name]` | `[Role — e.g., Frontend & Map UX]` | `[Specific contributions placeholder]` |
| `[Member 2 Name]` | `[Role — e.g., Backend & AI Extraction]` | `[Specific contributions placeholder]` |
| `[Member 3 Name]` | `[Role — e.g., Matching & Evaluation]` | `[Specific contributions placeholder]` |
| `[Member 4 Name]` | `[Role — e.g., Research & Presentation]` | `[Specific contributions placeholder]` |

---

## Submission Checklist

- [x] `npm test` passing (15 / 15 persistence, validation, and deterministic checks)
- [x] `npm run lint` (`tsc --noEmit`) passing with 0 errors
- [x] `npm run build` succeeding cleanly (Vite 8, zero `__dirname` warnings)
- [x] Production start (`NODE_ENV=production npm start`) verified with `tsx` in `dependencies`
- [x] No `.env` or secret keys committed in repository (`.env.example` placeholders only)
- [x] Simulated hospital data, routes, and evaluation outputs explicitly labeled `SIMULATED`
- [x] Honest disclosures for local JSON storage, no live EMS integration, and non-diagnostic AI
- [ ] Replace demo video, pitch deck, and team member placeholders above before final submission

## License

Prepared for the IIT Madras Road Safety Innovation Challenge & Hackathon 2027.
