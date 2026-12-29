
<p align="center">
  <img src="frontend/public/urbanpulse-icon.svg" width="64" height="64" alt="UrbanPulse">
  <h1 align="center">UrbanPulse AI</h1>
  <h3 align="center">AI-Powered Civic Infrastructure Complaint Triage System</h3>
  <p align="center">
    <i>Intelligent routing. Real-time tracking. Data-driven cities.</i>
  </p>
</p>

<br>

<p align="center">
  <a href="https://github.com/VedantSaikhede21/UrbanPulse"><img src="https://img.shields.io/github/stars/VedantSaikhede21/UrbanPulse?style=flat&logo=github&color=C6F135&label=Stars" alt="GitHub Stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat&color=C6F135" alt="License"></a>
  <a href="#"><img src="https://img.shields.io/badge/python-3.10%2B-blue?style=flat&logo=python&color=C6F135" alt="Python"></a>
  <a href="#"><img src="https://img.shields.io/badge/react-18-blue?style=flat&logo=react&color=C6F135" alt="React"></a>
  <a href="#"><img src="https://img.shields.io/badge/FastAPI-0.100%2B-green?style=flat&logo=fastapi&color=C6F135" alt="FastAPI"></a>
  <a href="#"><img src="https://img.shields.io/badge/langgraph-%E2%9C%93-blue?style=flat&color=C6F135" alt="LangGraph"></a>
  <a href="https://github.com/VedantSaikhede21/UrbanPulse/issues"><img src="https://img.shields.io/github/issues/VedantSaikhede21/UrbanPulse?style=flat&color=C6F135" alt="GitHub Issues"></a>
  <a href="https://github.com/VedantSaikhede21/UrbanPulse/blob/main/LICENSE"><img src="https://img.shields.io/badge/status-prototype-green?style=flat&color=C6F135" alt="Status"></a>
</p>

---

## Overview

UrbanPulse is a working prototype for reporting and tracking civic problems in Navi Mumbai and Panvel: potholes, water leaks, garbage, streetlights and unsafe signage. A resident files a report with a photo, a voice note and a map pin. A pipeline of eight steps then sorts it, checks for duplicates, sets a priority and a deadline, and gives it to an officer in the right department. The resident can follow every step, and a repair is only marked verified after the photos have been checked.

It was built by two people at a hackathon and has been developed further since. It is not run by, or connected to, any municipal corporation.

**Live site:** [urban-pulse-eight.vercel.app](https://urban-pulse-eight.vercel.app)

![Landing page](docs/screenshots/landing.jpg)

---

## Features

| Feature | What it does |
|---------|--------------|
| **Report an issue** | Photo, voice note, text and a map pin. The pin is matched to one of ten areas, and pins outside the city are refused with a clear message. |
| **Triage pipeline** | Eight LangGraph steps: intake, vision, trust, duplicates, priority, routing, deadline and analytics. If Gemini is not available, fixed rules take over and the screen says so. |
| **Live trace** | Each step's decision and reason is streamed to the browser while the report is processed, and can be read again later. |
| **Duplicate check** | PostGIS finds open reports of the same category within 100 metres and links them. |
| **Repair check** | The officer adds an after photo and Gemini compares it with the original. When the comparison is unsure or cannot run, a supervisor has to decide. It is never approved by default. |
| **Deadlines and escalation** | Every category has its own deadline, which an admin can change. Overdue reports are escalated automatically. |
| **Ward health score** | Worked out from real reports: half is the share fixed, half is the share not overdue. An area with fewer than five reports shows no score. |
| **Public map** | Clustered reports and a heatmap, without contact details, spam or duplicates. |
| **WhatsApp** | Reports can be filed by WhatsApp through Twilio with text, a photo, a voice note and a location. |
| **Staff tools** | Officer queue, reassignment, spam marking, repair review, staff access requests, routing rules, analytics, agent monitoring and an audit log. |
| **Notifications** | Residents are told when their report is assigned, started, fixed, verified or escalated. |

### Who can do what

| Role | Access |
|------|--------|
| **Resident** | File and follow their own reports |
| **Officer** | Work on the reports assigned to them |
| **Department head** | Everything in their department, including repair review and reassignment |
| **Admin** | The whole city, including deadlines and analytics |
| **Super admin** | Everything above, plus staff accounts, routing rules, the audit log and agent monitoring |

---

## Architecture

### 8-Agent LangGraph Triage Pipeline

```
Citizen Report ──► ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐
                   │  CX Agent │→│  Vision  │→│  Trust   │→│  Dedup   │→│ Priority │
                   │ (ingest)  │ │  Agent   │ │  Agent   │ │  Agent   │ │  Agent   │
                   └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────┬─────┘
                                                                            │
                   ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
                   │Analytics │←│Escalation│←│ Routing  │←┘           │     │
                   │  Agent   │ │  Agent   │ │  Agent   │              ▼     │
                   └──────────┘ └──────────┘ └──────────┘              │
                                                                        │
                  Officer resolves ──► ┌──────────┐ ┌──────────┐       │
                                       │Verification│→│Analytics │       │
                                       │   Agent   │ │  Agent   │       │
                                       └──────────┘ └──────────┘       │
                                                                        ▼
                                                              Ticket Resolved
```

| Agent | Role | Key Capability |
|-------|------|---------------|
| **CX Agent** | Ingestion & normalisation | Parses citizen descriptions, generates structured summaries via Gemini |
| **Vision Agent** | Image analysis | Classifies category + severity from the photo and text with Gemini; falls back to the chosen category or keywords |
| **Trust & Fraud Agent** | Credibility scoring | Checks citizen reputation, flags spam (more than 10 reports in 24 hours), scores 0.0–1.0 |
| **Deduplication Agent** | Spatial duplicate detection | PostGIS `ST_DWithin` radius match — merges same-category reports within 100m |
| **Priority Agent** | Urgency scoring | Gemini-reasoned 1–3 priority tier with community-impact boost for duplicates |
| **Routing Agent** | Department assignment | Load-balanced officer dispatch — assigns to least-loaded active officer in the matching department |
| **Escalation Agent** | SLA timer | Sets the deadline from the category's target; a sweep escalates overdue reports |
| **Verification Agent** | Resolution validation | Before/after photo comparison via Gemini — sets `verified`, or `needs_review` when unsure or unavailable |
| **Analytics Agent** | Ward health | Reads the ward's current health score, which is computed from its reports |

The agents run in two compiled graphs: a **triage graph** (8 agents, sequential) and a **verification graph** (2 agents, runs on officer resolution). The triage graph streams each agent's reasoning to the frontend via SSE for a live trace experience.

### System Context

```
┌──────────────┐     HTTP/SSE      ┌──────────────────┐     LangGraph      ┌────────────────┐
│  React 18 +  │ ◄──────────────► │   FastAPI +      │ ◄──────────────► │    Gemini      │
│  Vite +      │                  │   Uvicorn        │                  │  Flash Lite    │
│  Tailwind    │                  │   REST + SSE     │                  │                │
│  (dark UI)   │                  │   Pydantic v2    │                  │  (fallback:    │
│              │                  │                  │                  │   rule-based)  │
└──────────────┘                  └────────┬─────────┘                  └────────────────┘
                                           │
                                           ▼
                                  ┌────────────────┐
                                  │   Supabase     │
                                  │  ┌──────────┐  │
                                  │  │PostgreSQL │  │
                                  │  │ + PostGIS │  │
                                  │  ├──────────┤  │
                                  │  │   Auth   │  │
                                  │  │   JWT    │  │
                                  │  ├──────────┤  │
                                  │  │ Storage  │  │
                                  │  │  Media   │  │
                                  │  └──────────┘  │
                                  └────────────────┘
```

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React 18 + TypeScript + Vite | SPA with lazy-loaded routing, `AnimatePresence` transitions |
| **Styling** | Tailwind CSS v3 + Framer Motion | Dark editorial design system (`#C6F135` brand-lime accent) |
| **Maps** | Leaflet + react-leaflet | Location pinning, ward heatmaps |
| **Backend** | FastAPI + Python 3.10+ | REST API, SSE streaming, background triage |
| **Agent Framework** | LangGraph + LangChain | 8-node triage graph plus a 2-node verification graph with shared `TicketState` schema |
| **AI** | Google Gemini (`gemini-flash-lite-latest`, set by `GEMINI_MODEL`) | Category/severity classification, multimodal photo analysis, priority reasoning |
| **Database** | Supabase (PostgreSQL + PostGIS) | Spatial queries (`ST_DWithin`, `ST_Contains`), RLS, JWT auth |
| **Auth** | Supabase Auth | Email and Google sign-in, JWT sessions, five roles enforced by the API |
| **Storage** | Supabase Storage | Report photos, voice notes, repair photos |
| **Queue** | arq + Redis (optional) | Runs triage in a worker; without Redis the API runs it in the background |
| **Messaging** | Twilio WhatsApp (optional) | Filing reports and status updates |
| **Migrations** | Alembic | Schema versioning |
| **CI / Testing** | GitHub Actions, pytest, Playwright | Backend tests against PostGIS, type-check, lint and build; browser scripts in `qa/` |

Maps use CARTO dark raster tiles when `VITE_CARTO_API_KEY` is configured, with OpenStreetMap as the no-key fallback. Both require visible CARTO/OpenStreetMap attribution.

---

## Quick Start

### Prerequisites

- Python 3.10+
- Node.js 18+
- Supabase project (free tier works)
- Google Gemini API key (optional; fixed rules are used without one)

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/VedantSaikhede21/UrbanPulse.git
cd UrbanPulse
```

### 2. Backend Setup

```bash
cd backend

# Create and activate virtual environment
python -m venv venv
source venv/bin/activate  # Linux/Mac
# venv\Scripts\activate   # Windows

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env with your Supabase and Gemini credentials

# Run database migrations
alembic upgrade head

# Start server
uvicorn app.main:app --reload
```

The API starts at `http://localhost:8000`. Docs at `http://localhost:8000/docs`.

### The first super admin

Nobody is staff on a new database. Sign up on the website, sign in once, then run this with `DATABASE_URL` set to the same database:

```bash
cd backend
python scripts/create_super_admin.py you@example.com --name "Your Name"
```

After that, new staff ask for access on the website and are approved under People and access.

### 3. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env        # add your Supabase URL and anon key
npm run dev
```

The app starts at `http://localhost:3000` and passes `/api` calls to the backend on port 8000.

To fill a local database with sample reports, run `python -m app.db.seed` in `backend/`. It replaces existing reports, so never point it at a live database.

### 4. Environment Variables

See [`.env.example`](.env.example) for all required config:

| Variable | Required | Description |
|----------|----------|-------------|
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |
| `SUPABASE_JWT_SECRET` | Yes | Used to check sign-in tokens |
| `DATABASE_URL` | Yes | PostgreSQL connection string with PostGIS |
| `GEMINI_API_KEY` | No* | Google Gemini API key |
| `VITE_CARTO_API_KEY` | No | CARTO basemap key; leave empty to use OpenStreetMap tiles |
| `SUPABASE_STORAGE_BUCKET` | No | Private bucket for photos and voice notes; files are kept on disk without it |
| `REDIS_URL` | No | Turns on the worker and shared rate limits |
| `TWILIO_*` | No | WhatsApp reports, phone linking and status messages |

*\*Without a key, reports are sorted by fixed rules and every repair photo goes to a person. On Gemini's free tier Google may use submitted content to improve its products, so use the paid tier for real photos.*

---

## Docker Deployment

Run the full stack (backend + frontend + nginx) with **one command** on Windows
or Linux:

```bash
# 1. Create the environment file (fill in real values)
cp .env.example .env        # Windows: copy .env.example .env

# 2. Build and start everything
docker compose up --build -d

# 3. Verify
docker compose ps           # both services UP
curl http://localhost:8000/api/health   # database_connected: true
# open http://localhost
```

Notes:
- `.env` is the **single source of truth** — it feeds the backend container and
  the frontend build args (`VITE_*`). It is gitignored; never commit it.
- `SUPABASE_JWT_SECRET` is **required** — production auth returns 500 without it.
- Uploads are stored in a named Docker volume (`uploads_data`) and survive
  `docker compose restart` (wiped only by `docker compose down -v`).
- Database migrations run automatically on backend startup (Alembic).
- Offline demo without Supabase: `docker compose --profile local-db up --build`
  and point `DATABASE_URL=postgresql://postgres:postgres@db:5432/postgres`.
- If port 80 or 8000 is busy, set `FRONTEND_PORT` / `BACKEND_PORT` in `.env`.

---

## Screenshots

These show sample data, with no Gemini key set, which is why the fallback notices are visible.

| | |
|---|---|
| **A report, followed to its repair** ![Report detail](docs/screenshots/report-detail.jpg) | **Officer queue and repair review** ![Officer queue](docs/screenshots/officer-queue.jpg) |
| **Ward health** ![Ward health](docs/screenshots/ward-health.jpg) | **City analytics** ![City analytics](docs/screenshots/city-analytics.jpg) |
| **Agent monitoring** ![Agent monitoring](docs/screenshots/agent-monitoring.jpg) | |

---

## Known limits

- Area boundaries are approximate, not official ward lines.
- Default deadlines are this project's own targets, not official ones.
- The AI's accuracy on local photos has not been measured yet.
- WhatsApp works through a Twilio number you supply; the Twilio sandbox is for testing only.
- The layout is made for desktop screens.

---

## Documentation

The [`docs/`](docs/) directory contains comprehensive project documentation:

| Document | Description |
|----------|-------------|
| [`RELEASE_TRUTH_MATRIX.md`](docs/RELEASE_TRUTH_MATRIX.md) | Facts checked for the hackathon release |
| [`DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) | 5-minute walkthrough script for judges/stakeholders |
| [`DEMO_OPERATOR_RUNBOOK.md`](docs/DEMO_OPERATOR_RUNBOOK.md) | Operator decisions and failure recovery for the live demo |
| [`REHEARSAL_CHECKLIST.md`](docs/REHEARSAL_CHECKLIST.md) | Rehearsal steps used for the hackathon demo |
| [`API_MATRIX.md`](docs/API_MATRIX.md) | Endpoint reference |
| [`CONTRIBUTING_DUO.md`](docs/CONTRIBUTING_DUO.md) | Two-terminal ownership model and development workflow |
| [`decisions/DECISION_LEDGER.md`](docs/decisions/DECISION_LEDGER.md) | ADR index and decision records |
| [`history/`](docs/history) | Old plans, audits and notes from the hackathon, kept for reference |

### Demo Script

For a structured 5-minute walkthrough, see [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md). It covers:

- **00:00** — Landing page & hero section
- **00:30** — Citizen reports a pothole (multi-step form)
- **01:00** — AI agent pipeline live trace (SSE stream)
- **02:00** — Officer claims & resolves ticket
- **03:00** — Analytics dashboards (City Pulse, UHS, heatmaps)
- **04:00** — Live agent trace replay
- **04:30** — Tech stack highlights
- **05:00** — Q&A

---

## Project Structure

```
UrbanPulse/
├── backend/
│   ├── app/
│   │   ├── agents/
│   │   │   └── graph.py          # 8-agent triage + 2-agent verification graphs
│   │   ├── auth/                 # Sign-in checks and who can see which report
│   │   ├── routers/              # Analytics, access, WhatsApp, health and more
│   │   ├── services/             # Deadlines, routing, evidence, notifications
│   │   ├── db/                   # Models, session, sample data
│   │   ├── queue.py              # Background triage and the escalation sweep
│   │   ├── config.py             # Pydantic settings
│   │   └── main.py               # FastAPI app
│   ├── alembic/                  # DB migrations
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── public/           # Landing, About, PublicMap
│   │   │   ├── auth/             # Login/register
│   │   │   ├── citizen/          # Report issue, dashboard, track
│   │   │   ├── officer/          # Queue, resolve
│   │   │   ├── dept/             # Department dashboard
│   │   │   ├── admin/            # Admin panels
│   │   │   └── super-admin/      # Super admin views
│   │   ├── components/           # Shared UI + layout
│   │   ├── context/              # AuthContext, etc.
│   │   └── lib/                  # Utilities
│   ├── tailwind.config.js        # Dark editorial theme
│   └── package.json
├── docs/                         # Full documentation set
├── qa/                           # Playwright E2E tests & diagnostics (e.g. diagnose_pipeline.mjs)
├── docker-compose.yml
└── .env.example
```

---

## Contributing

Contributions are welcome. This began as a hackathon project.

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

Please read [`AGENTS.md`](AGENTS.md) (AI operating contract) and [`docs/CONTRIBUTING_DUO.md`](docs/CONTRIBUTING_DUO.md) (ownership model) before submitting.

---

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.

---

<p align="center">
  Built with React, FastAPI, LangGraph, and Gemini —<br>
  <a href="https://github.com/VedantSaikhede21/UrbanPulse">GitHub</a> ·
  <a href="https://github.com/VedantSaikhede21/UrbanPulse/issues">Issues</a>
</p>
