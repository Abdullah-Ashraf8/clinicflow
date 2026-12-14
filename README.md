# ClinicFlow — Smart Outpatient Triage & Dynamic Queue Orchestrator

**ClinicFlow** is a local-first outpatient clinic triage and queue management web application engineered using structured Software Engineering principles and Gang-of-Four (GoF) object-oriented design patterns.

Outpatient clinics and polyclinics often suffer from severe waiting-room bottlenecks during peak hours because manual reception logs rely on rigid first-come-first-served ordering, leading to delayed care for critical cases, manual errors when calculating tiered syndicate or insurance discounts, and zero operational auditability. **ClinicFlow** solves these challenges by enforcing a guarded finite-state clinical lifecycle, enabling runtime switching between queue prioritization algorithms, automating tiered billing breakdowns, and persisting every state mutation to an event-driven audit log.

### Core Architectural Patterns

- **Factory Pattern (`VisitFactory`):** Standardizes creation of `WALK_IN`, `SCHEDULED`, and `EMERGENCY` visits with automatic initial lifecycle states, triage severity scores (`1–5`), and consultation fees.
- **State Pattern (`VisitStateMachine`):** Enforces valid sequential progression (`SCHEDULED` → `CHECKED_IN` → `TRIAGED` → `IN_CONSULTATION` → `COMPLETED`) and blocks illegal jumps or cancellations once a consultation begins.
- **Strategy Pattern (`QueueStrategies` & `BillingStrategies`):** Hot-swaps waiting-room ranking algorithms (`FIFO`, `SEVERITY`, `FAST_TRACK`) with dynamic ETA recalculation and computes tiered checkout billing (`CASH` 100%, `SYNDICATE` 30% discount, `INSURANCE` 80/20 co-pay).
- **Observer Pattern (`ClinicEventBus`):** Decouples domain state transitions (`VISIT_CREATED`, `STATE_CHANGED`, `STRATEGY_SWITCHED`) from database audit persistence (`AuditPersistenceObserver`) and live KPI cache updates (`MetricsCacheObserver`).

---

## Tech Stack & Used Tools

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma_ORM-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript_ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)
![Supertest](https://img.shields.io/badge/Supertest-4B5563?style=for-the-badge&logo=testinglibrary&logoColor=white)
![Git](https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white)
![GitHub](https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white)

---

## Project Structure

```text
clinicflow/
├── docs/                                    # SRS, Agile backlog, UML diagrams & test matrix
├── prisma/
│   ├── schema.prisma                        # Relational data model (Doctor, PatientVisit, AuditLog, ClinicConfig)
│   ├── seed.js                              # Deterministic seed script (4 doctors, 15 visits, initial logs)
│   └── dev.db                               # Embedded local SQLite database
├── public/
│   ├── index.html                           # Single-page outpatient triage & queue dashboard
│   ├── css/
│   │   └── styles.css                       # Responsive CSS Grid layout, severity badges & modals
│   └── js/
│       ├── api.js                           # REST API client wrapper
│       ├── charts.js                        # Dynamic inline SVG revenue-by-tier analytics chart
│       └── app.js                           # Reactive UI state rendering, filters & toast notifications
├── src/
│   ├── app.js                               # Express app configuration & centralized error middleware
│   ├── server.js                            # HTTP server entry point (http://localhost:3000)
│   ├── controllers/
│   │   └── visitController.js               # REST route handlers & HTTP input validation
│   ├── services/
│   │   └── visitService.js                  # Core domain orchestration across patterns & repository
│   ├── repositories/
│   │   └── visitRepository.js               # Prisma ORM data access & atomic database reset
│   └── patterns/
│       ├── VisitFactory.js                  # Creational Factory for WALK_IN, SCHEDULED & EMERGENCY visits
│       ├── states/
│       │   └── VisitStateMachine.js         # GoF State pattern guarding clinical visit transitions
│       ├── strategies/
│       │   ├── QueueStrategies.js           # FIFO, SEVERITY & FAST_TRACK queue ranking + ETA calculation
│       │   └── BillingStrategies.js         # CASH, SYNDICATE & INSURANCE fee calculation strategies
│       └── observers/
│           └── ClinicEventBus.js            # Publish-subscribe event bus & audit/metrics observers
├── tests/
│   ├── patterns.test.js                     # 7 Jest unit tests covering Factory, State, Strategy patterns
│   └── api.integration.test.js              # 3 Supertest & Observer integration tests on isolated test.db
├── package.json                             # Dependencies, npm scripts & Jest configuration
└── README.md                                # Project overview, setup instructions & sprint summary
```

---

## Agile Development Sprints

ClinicFlow was delivered across three iterative Scrum-Kanban micro-sprints within a 36-hour engineering cycle:

| Sprint                                 | Window      | Scope & Key Tasks                                                                                                                                                                                                                                                                                                                                                                         | Milestone Deliverable                                                                         |
| :------------------------------------- | :---------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **Sprint 1: Architecture & Core DB**   | Hours 0–10  | • Initialize repository, `main`/`dev` branches, Express skeleton & error middleware (`S1-01`)<br>• Design Prisma SQLite schema (`Doctor`, `PatientVisit`, `AuditLog`, `ClinicConfig`) & run migrations (`S1-02`)<br>• Build deterministic seed script (`prisma/seed.js`) with 4 doctors & 15 visits (`S1-03`)<br>• Define GoF pattern interfaces & configure Jest + Supertest (`S1-04`)   | **M1:** Migrated SQLite database (`dev.db`) with 15 seeded visits and live `GET /api/health`  |
| **Sprint 2: Patterns, API & Frontend** | Hours 10–24 | • Implement `VisitStateMachine` enforcing legal clinical transitions (`S2-01`)<br>• Implement `QueueStrategies` (3 ranking algorithms) & `BillingStrategies` (3 tiers) (`S2-02`)<br>• Implement `VisitFactory`, `ClinicEventBus`, `VisitService` & REST controllers (`S2-03`)<br>• Build responsive dashboard UI (`index.html`, CSS Grid, Vanilla JS) with inline SVG KPI chart (`S2-04`) | **M2:** End-to-end interactive dashboard with live queue sorting, tiered billing & audit feed |
| **Sprint 3: Testing, UML & Demo**      | Hours 24–36 | • Write 10 automated Jest & Supertest unit/integration tests against isolated test DB (`S3-01`)<br>• Finalize SRS, User Stories, Test Matrix & 4 UML diagrams aligned 1:1 with code (`S3-02`)<br>• Add one-click Demo Reset (`POST /api/admin/reset`) & pattern tooltips (`S3-03`)<br>• Cross-review PRs, merge `dev` → `main`, tag `v1.0.0` & finalize `README.md` (`S3-04`)             | **M3 (`v1.0.0`):** 100% passing test suite (`10/10`), complete documentation & release tag    |

---

## Local Setup & Execution Instructions

### Prerequisites

- **Node.js** (v18.0.0 or higher recommended) and **npm**
- **Git**
- Runs **100% offline** on Windows, macOS, and Linux using embedded SQLite—no external database server or API keys required.

### 1. Clone the Repository

```bash
git clone [https://github.com/Abdullah-Ashraf8/clinicflow.git](https://github.com/Abdullah-Ashraf8/clinicflow.git)
cd clinicflow
```

### 2. Install Dependencies

Install Express, Prisma ORM, Jest, and Supertest:

```bash
npm install
```

### 3. Initialize & Seed the Local Database (Optional on Fresh Clone)

The repository ships with a pre-seeded `prisma/dev.db`. To regenerate the Prisma client or re-seed the 4 doctors and 15 baseline outpatient visits manually:

```bash
npx prisma generate
npx prisma db push
npm run db:seed
```

### 4. Run the Automated Test Suite

Execute all 10 unit and REST API integration tests (Jest + Supertest) against an isolated SQLite test database (`prisma/test.db`) without modifying `prisma/dev.db`:

```bash
npm test
```

Expected result: `2 passed` test suites, `10 passed, 0 failed` tests, exit code `0`.

### 5. Start the Application

Launch the local Express server:

```bash
npm start
```

Open your browser and navigate to:

```text
http://localhost:3000
```

---

## REST API Endpoints Overview

| Method  | Endpoint                     | Description                                                                                                |
| :------ | :--------------------------- | :--------------------------------------------------------------------------------------------------------- |
| `GET`   | `/api/health`                | Health check returning `{ "status": "ok" }`                                                                |
| `GET`   | `/api/queue`                 | Retrieves active ranking strategy, ranked waiting queue with ETAs, all visits, and doctors                 |
| `POST`  | `/api/visits`                | Registers a new patient visit (`WALK_IN`, `SCHEDULED`, `EMERGENCY`) via `VisitFactory`                     |
| `PATCH` | `/api/visits/:id/transition` | Transitions a visit (`ADVANCE` or `CANCEL`) through `VisitStateMachine` and computes billing on completion |
| `PUT`   | `/api/config/strategy`       | Switches active queue strategy (`FIFO`, `SEVERITY`, `FAST_TRACK`) at runtime                               |
| `GET`   | `/api/audit`                 | Fetches reverse-chronological `AuditLog` entries emitted by `ClinicEventBus`                               |
| `GET`   | `/api/metrics`               | Returns clinic KPIs (waiting count, average wait time, completed visits, and revenue by tier)              |
| `POST`  | `/api/admin/reset`           | Resets the SQLite database back to the deterministic 15-visit demo baseline                                |

---

## Team Members

- **Abdullah Ashraf Taha**
- **Abdelrahman Fathy Fathy**
- **Ziad Wael Qasim**
- **Salem Mahgoub Salem**
