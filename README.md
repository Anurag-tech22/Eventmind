# EventMind

> **Multi-agent event orchestration platform** powered by Next.js, TypeScript, Zod v4, and Google Gemini — featuring deterministic verification gates, real-time Server-Sent Events (SSE), cross-domain consistency auditing, and a built-in offline planning engine.

EventMind transforms a high-level event brief (**event type**, **date**, **INR budget**, and **guest count**) into a validated **run-of-show schedule**, **categorized budget split**, and **owner-assigned execution checklist**. Instead of trusting raw LLM output, a three-agent pipeline iteratively drafts, deterministically validates, qualitatively critiques, and cross-checks every artifact before presenting the final plan.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Multi-Agent Pipeline & Sequence](#multi-agent-pipeline--sequence)
- [Validation & Cross-Check State Flow](#validation--cross-check-state-flow)
- [Agent Roles & Deterministic Guards](#agent-roles--deterministic-guards)
- [API Contract (`POST /api/plan`)](#api-contract-post-apiplan)
- [Engineering Pillars](#engineering-pillars)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Available Scripts](#available-scripts)
- [Deployment](#deployment)
- [License](#license)

---

## Architecture Overview

```mermaid
flowchart TB
  subgraph Client["Client Layer (React 19 / Next.js App Router)"]
    Form["EventForm (Client Validation + TZ Offset)"]
    Hook["usePlanStream (SSE Parser + AbortController)"]
    Feed["AgentTimeline (Live Status + Activity Log)"]
    View["PlanView (Tables, Checkoff, JSON & Print)"]
    Form --> Hook
    Hook --> Feed
    Hook --> View
  end

  subgraph Edge["API Security & Ingestion Boundary"]
    Route["POST /api/plan (Node.js Runtime)"]
    RL["Rate Limiter (6/min IP + 60/min Global)"]
    Body["Streaming Body Guard (2,048 UTF-8 Bytes)"]
    Schema["planRequestSchema (Zod v4 + TZ-Aware Date)"]
    Route --> RL --> Body --> Schema
  end

  subgraph Engine["Multi-Agent Orchestrator (Async Generator)"]
    MM["Mastermind Agent (Breakdown + Fallback)"]
    Group["Concurrent Task Group (schedule, budget, checklist)"]
    WH["Workhorse Agent (JSON Drafting & Repair)"]
    DA["Devil's Advocate (Exact Validators + AI Critique)"]
    XC["Cross-Check Engine (Cross-Domain Agreement)"]
    MM --> Group
    Group --> WH
    WH --> DA
    DA -- "Errors (up to MAX_REVISIONS=3)" --> WH
    DA -- "Approved / Exhausted" --> XC
    XC -- "Cross Errors on Accepted Tasks" --> WH
  end

  subgraph Providers["LLM Provider Abstraction"]
    Gemini["Gemini SDK Provider (JSON Mode + systemInstruction)"]
    Offline["Offline Heuristic Planner (Archetype Rule Engine)"]
  end

  Hook -- "POST JSON + AbortSignal" --> Route
  Schema --> MM
  MM -.-> Providers
  WH -.-> Providers
  DA -.-> Providers
  Engine -- "SSE Stream (text/event-stream)" --> Hook
```

---

## Multi-Agent Pipeline & Sequence

Independent planning domains (`schedule`, `budget`, and `checklist`) run concurrently inside `runTaskGroup`, streaming typed events in real time as each agent transitions while propagating client `AbortSignal` cancellation down to model requests and retry timers.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as PlannerApp UI
  participant API as POST /api/plan
  participant MM as Mastermind
  participant WH as Workhorse (x3 Parallel)
  participant DA as Devil's Advocate
  participant XC as Cross-Check

  User->>UI: Submit EventForm (with local tzOffsetMinutes)
  UI->>API: POST /api/plan (JSON, AbortSignal)
  API->>API: Check Rate Limits, 2KB Cap & Zod Schema
  API->>MM: Generate 3 task assignments (fallback if unreachable)
  MM-->>API: assignments
  API-->>UI: SSE event: assignments

  par Concurrent Domain Loops (schedule, budget, checklist)
    API-->>UI: SSE event: working (attempt 1)
    API->>WH: Draft domain JSON
    WH-->>API: Validated schema candidate
    API-->>UI: SSE event: reviewing
    API->>DA: Run exact domain validators + AI critique
    alt Errors found & revisions remaining (max 3)
      DA-->>API: rejected (typed issues)
      API-->>UI: SSE event: rejected
      Note over WH,DA: Workhorse revises using previous draft + issues
    else No error issues
      DA-->>API: approved (with optional warnings)
      API-->>UI: SSE event: approved
    else Revision budget exhausted
      DA-->>API: exhausted
      API-->>UI: SSE event: exhausted
    end
  end

  API->>XC: Validate schedule <-> budget <-> checklist rules
  API-->>UI: SSE event: cross-check

  opt Cross-check errors on previously accepted tasks
    API->>WH: Targeted repair pass with cross-rule guard
    WH->>DA: Re-validate domain + cross-domain constraints
    API->>XC: Re-verify full plan consistency
    API-->>UI: SSE event: cross-check
  end

  API-->>UI: SSE event: done (approved or needs-attention)
  UI->>User: Focus "Your plan" & render interactive tables
```

---

## Validation & Cross-Check State Flow

Every draft passes through layered verification gates before reaching the user:

```mermaid
stateDiagram-v2
  [*] --> SchemaGate: Raw LLM / Heuristic Text
  SchemaGate --> WorkhorseRetry: Invalid JSON or Zod Schema
  SchemaGate --> DeterministicChecks: Valid Domain Schema

  DeterministicChecks --> WorkhorseRetry: Arithmetic, Timing, or Tier Errors
  DeterministicChecks --> QualitativeCritique: Deterministic Rules Pass

  QualitativeCritique --> WorkhorseRetry: AI Critique Reports Error
  QualitativeCritique --> DomainApproved: Approved (0 Errors)
  QualitativeCritique --> DomainApproved: Critique Unavailable (Warning Added)

  WorkhorseRetry --> SchemaGate: Attempt <= MAX_REVISIONS + 1
  WorkhorseRetry --> DomainExhausted: Revision Limit Reached

  DomainApproved --> CrossDomainCheck
  DomainExhausted --> CrossDomainCheck

  CrossDomainCheck --> CrossRepairPass: Inconsistent & Task Was Accepted
  CrossDomainCheck --> PlanReady: Consistent or Max Repairs Done
  CrossRepairPass --> PlanReady: Final Cross-Check Emitted

  PlanReady --> [*]: done (approved / needs-attention)
```

---

## Agent Roles & Deterministic Guards

| Component            | Module                                                         | Primary Responsibility                                                                                  | Failure / Fallback Behavior                                                                                 |
| :------------------- | :------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------- |
| **Mastermind**       | [`src/agents/mastermind.ts`](src/agents/mastermind.ts)         | Decomposes the user brief into 3 scoped assignments (`schedule`, `budget`, `checklist`).                | Falls back cleanly to deterministic instructions if the LLM fails or omits a kind.                          |
| **Workhorse**        | [`src/agents/workhorse.ts`](src/agents/workhorse.ts)           | Produces structured JSON outputs per task and repairs drafts using structured issue feedback.           | Repairs Markdown-fenced/prose-wrapped JSON; returns typed schema errors for retry or fatal error on outage. |
| **Devil's Advocate** | [`src/agents/devilsAdvocate.ts`](src/agents/devilsAdvocate.ts) | Runs deterministic domain validators first, then requests qualitative AI critique only on clean drafts. | Emits non-blocking warning and preserves exact validation results if AI critique is unreachable.            |
| **Cross-Check**      | [`src/validators/cross.ts`](src/validators/cross.ts)           | Enforces agreement across schedule slots, budget lines, and checklist tasks.                            | Triggers targeted concurrent repairs and re-verifies consistency before emitting `done`.                    |

### Deterministic Domain Rules

- **Schedule ([`src/validators/schedule.ts`](src/validators/schedule.ts))**: Rejects past event dates, inverted slots (`end <= start`), overlapping time ranges, missing `setup` or `teardown` slots, `setup` ending after event start, and `teardown` starting before event end; warns if main runtime is under 60 minutes.
- **Budget ([`src/validators/budget.ts`](src/validators/budget.ts))**: Enforces exact equality between `budget.total`, stated INR budget, and sum of line items; rejects non-positive amounts and duplicate categories; enforces a **5–10% contingency reserve**; warns when total < ₹150/guest or catering < ₹100/guest.
- **Checklist ([`src/validators/checklist.ts`](src/validators/checklist.ts))**: Prevents duplicate task titles and past/post-event due dates; scales minimum required task counts by guest tier (`6` for `<50`, `10` for `50–199`, `14` for `200+`); requires catering (`>=50`), seating (`>=100`), and security/crowd (`>=300`) tasks.
- **Cross-Check ([`src/validators/cross.ts`](src/validators/cross.ts))**: Ensures `meal` -> `catering`, `entertainment` -> `entertainment`, and `setup` -> `venue` each have funded budget lines and checklist tasks, and ensures every funded non-contingency budget category has at least one checklist execution task.

---

## API Contract (`POST /api/plan`)

### Request Body

```json
{
  "eventType": "Tech Hackathon",
  "date": "2027-01-20",
  "budget": 500000,
  "guests": 120,
  "tzOffsetMinutes": -330
}
```

| Field             | Constraints                              | Notes                                                                        |
| :---------------- | :--------------------------------------- | :--------------------------------------------------------------------------- |
| `eventType`       | `2–60` chars, letters/numbers/` &'’,.-/` | Trimmed and strictly character-allowlisted against injection payloads.       |
| `date`            | Valid `YYYY-MM-DD`, today or future      | Evaluated against client `tzOffsetMinutes` when supplied (UTC fallback).     |
| `budget`          | Integer `1,000` – `100,000,000` (INR)    | Whole rupees only.                                                           |
| `guests`          | Integer `1` – `5,000`                    | Drives schedule arrival buffers and checklist scale thresholds.              |
| `tzOffsetMinutes` | Optional integer `-840` – `840`          | Browser `Date.prototype.getTimezoneOffset()` for local `"today"` validation. |

### Responses & SSE Event Frames

- **HTTP `400`**: Invalid JSON, schema violation, or past event date (`{ "error": "..." }`).
- **HTTP `413`**: Request payload exceeds `2,048` UTF-8 bytes (checked via `Content-Length` and streaming reader).
- **HTTP `429`**: Rate limit exceeded (`6` requests/min per client IP or `60` requests/min global burst cap, with `Retry-After: 60`).
- **HTTP `500`**: Invalid server environment configuration (`{ "error": "The server is not configured correctly." }`).
- **HTTP `200` (`text/event-stream; charset=utf-8`)**: Streams `data: <JSON>\n\n` frames validated against `agentEventSchema`:
  - `assignments` | `working` | `reviewing` | `rejected` | `approved` | `exhausted` | `cross-check` | `done` | `error`

---

## Engineering Pillars

| Pillar                | Implementation Highlights                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code Quality**      | TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, zero `any`/`!`/`@ts-ignore`; ESLint `strictTypeChecked` + `stylisticTypeChecked` + `jsx-a11y/strict` + `@next/eslint-plugin-next` (`--max-warnings 0`); Prettier enforced across all files; 100% TypeScript source tree (including [`global-css.ts`](src/styles/global-css.ts)).                                                                                       |
| **Security**          | Zod v4 validation at every input, LLM, SSE, and env boundary; streaming UTF-8 byte cap (`2,048` B); dual IP + global rate limiter with expired-key pruning that resists key-flood eviction; server-only secrets; strict security headers (`HSTS`, `X-Frame-Options: DENY`, `nosniff`, `COOP`, `CORP`, `Referrer-Policy`, `Permissions-Policy`); production `style-src` SHA-256 CSP hash; separate `systemInstruction` role isolation in Gemini calls; React-escaped output. |
| **Efficiency**        | Parallel task execution across `schedule`, `budget`, and `checklist` via `runTaskGroup`; end-to-end `AbortSignal` cancellation on client disconnect or user cancel; 30s timeout and 2 exponential-backoff retries per LLM call; cached Gemini SDK model instances; memoized UI sorting; lightweight client bundle (`133 kB` First Load JS on `/`).                                                                                                                          |
| **Testing**           | Vitest suite (`78/78` passing tests across 9 suites; **99.01%** statements/lines, **94.79%** branches, **98.29%** functions, global 90% threshold); `axe-core` audits in jsdom; real-browser Playwright E2E + `@axe-core/playwright` audits in light & dark mode with color-contrast and zero console/CSP checks; CI workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).                                                                                    |
| **Accessibility**     | WCAG 2.1 AA contrast including ≥3:1 non-text `--input-border` tokens in light & dark modes; explicit `<label>`, `aria-describedby`, `aria-invalid`, error-clear-on-edit, single `role="alert"` validation summary, focus management on errors and results; single polite `role="status"` + browsable `role="log"`; keyboard-focusable table scroll regions with `<th scope>`; interactive checklist checkboxes; `prefers-reduced-motion` and `@media print` stylesheets.    |
| **Problem Alignment** | True 3-agent collaboration with Mastermind task instructions visible in the timeline, closed-loop cross-check repairs, timezone-accurate date checks, archetype-aware offline heuristic planning (`conference/hackathon`, `wedding/celebration`, `birthday/social`, default), in-flight cancel control, and JSON/Print export.                                                                                                                                              |

---

## Project Structure

```text
eventmind/
├── .github/workflows/ci.yml      # GitHub Actions: verify + Playwright E2E
├── e2e/plan.spec.ts              # Real-browser E2E + light/dark @axe-core/playwright audits
├── src/
│   ├── agents/                   # Mastermind, Workhorse, Devil's Advocate, concurrent orchestrator
│   ├── app/
│   │   ├── api/plan/route.ts     # Hardened SSE streaming POST endpoint
│   │   ├── layout.tsx            # Document shell, skip link, inline GLOBAL_CSS
│   │   └── page.tsx              # Entry Server Component
│   ├── components/               # EventForm, AgentTimeline, PlanView, PlannerApp + a11y/unit tests
│   ├── hooks/usePlanStream.ts    # Streaming SSE client hook with UTF-8 chunk buffering & cancel
│   ├── lib/                      # Dates/TZ, env, form, formatting, JSON repair, rate-limit, retry, SSE
│   ├── llm/                      # Provider interface, Gemini SDK adapter, archetype offline planner, mock
│   ├── schemas/                  # Zod v4 contracts (event input, plan domains, review issues, SSE events)
│   ├── styles/global-css.ts      # Accessible light/dark/print CSS design tokens
│   ├── test/fixtures.ts          # Shared test fixtures
│   └── validators/               # Deterministic schedule, budget, checklist & cross-check rules
├── eslint.config.ts              # Strict TypeScript + jsx-a11y + Next.js core-web-vitals rules
├── LICENSE                       # MIT License
├── next.config.ts                # Security headers, SHA-256 style-src CSP, workspace tracing root
├── playwright.config.ts          # Isolated port configuration & Next.js webServer harness
├── tsconfig.json                 # Strict TypeScript configuration
└── vitest.config.ts              # V8 coverage & 90% threshold gates
```

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20.11`
- **npm** `>= 10`

### Installation & Local Run

```bash
git clone https://github.com/Anurag-tech22/Eventmind.git
cd Eventmind
npm ci
```

Configure optional environment variables in `.env.local` (see [`.env.example`](.env.example)):

```dotenv
# Optional. Without a key, EventMind runs the built-in offline heuristic planner.
GEMINI_API_KEY=
# Optional. Defaults to gemini-2.5-flash.
GEMINI_MODEL=gemini-2.5-flash
```

Start the development server:

```bash
npm run dev
# Open http://localhost:3000
```

> [!NOTE]
> `GEMINI_API_KEY` is completely optional. When omitted, EventMind uses its built-in archetype-aware **offline planner** (`offline-planner`), clearly labelled in the Agent activity feed. When provided, Google Gemini drives Mastermind, Workhorse, and Devil's Advocate in JSON mode with `systemInstruction` isolation and Zod validation.

---

## Available Scripts

| Command                 | Description                                                                                                                       |
| :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`           | Starts Next.js development server on port `3000`.                                                                                 |
| `npm run build`         | Builds the optimized production application.                                                                                      |
| `npm run start`         | Runs the production Next.js server.                                                                                               |
| `npm run typecheck`     | Runs `tsc --noEmit` with strict compiler flags.                                                                                   |
| `npm run lint`          | Runs ESLint across all files (`--max-warnings 0`).                                                                                |
| `npm run format`        | Formats all files with Prettier.                                                                                                  |
| `npm run format:check`  | Verifies Prettier formatting without modifying files.                                                                             |
| `npm run test`          | Executes the Vitest unit & integration test suite.                                                                                |
| `npm run test:coverage` | Runs Vitest with V8 coverage and 90% threshold gates.                                                                             |
| `npm run e2e`           | Runs Playwright Chromium E2E and `@axe-core/playwright` contrast/a11y audits (`npx playwright install chromium` first if needed). |
| `npm run verify`        | Runs `typecheck && lint && format:check && test:coverage && build`.                                                               |

---

## Deployment

### Vercel (Recommended)

1. Import `Anurag-tech22/Eventmind` into Vercel.
2. Optionally set `GEMINI_API_KEY` and `GEMINI_MODEL` in Project Environment Variables.
3. Deploy — `maxDuration = 60` and `runtime = 'nodejs'` are preconfigured on `/api/plan`.

> [!IMPORTANT]
> The built-in rate limiter ([`src/lib/rate-limit.ts`](src/lib/rate-limit.ts)) stores counters in-memory per Node.js process. For high-traffic multi-instance serverless deployments, replace it with a distributed store (such as Redis/Upstash).

---

## License

This project is licensed under the **MIT License** — see the [`LICENSE`](LICENSE) file for details.
