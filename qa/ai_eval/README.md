# Rerun the UrbanPulse pipeline measurements

Needs Python 3.12, Git and Docker. Commands are for PowerShell, from the repo folder.
On Mac or Linux, write `export NAME=value` instead of `$env:NAME="value"`.

The script and both test sets are in `qa/ai_eval/`.

## Setup (once)

    git fetch origin
    git checkout main
    git pull
    docker run -d --name up-eval -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgis/postgis:15-3.4
    python -m venv .venv-eval
    .venv-eval\Scripts\Activate.ps1
    pip install -r backend/requirements.txt
    git worktree add --detach ../urbanpulse-old c82d6e3

`c82d6e3` is main before the 27 December 2026 fixes. The measured current version is `26aa8ea`.

## Fallback only (no key)

    python qa/ai_eval/run.py --ai off
    python qa/ai_eval/run.py --ai off --app ../urbanpulse-old/backend

## Real Gemini

    $env:GEMINI_API_KEY="your key"
    python qa/ai_eval/run.py --ai on
    python qa/ai_eval/run.py --ai on --app ../urbanpulse-old/backend

It sends at most 8 requests a minute (`--rpm`; the 1 January 2027 run used `--rpm 14` and hit the free limit a few times), about 3 per report, and leaves that waiting out of the times.
Each run makes its own local database and deletes it afterwards. The live site is never touched.

## Backend tests

    $env:SUPABASE_JWT_SECRET="test-jwt-secret-for-ci-only-12345"
    $env:DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres"
    $env:ENV="development"
    $env:RUN_DB_TESTS="1"
    cd backend
    python -m alembic upgrade head
    python -m pytest -q

## What the sets contain

- `reports.json`: 30 text-only reports, 6 per category. 25 are the sample reports already on the site (migration 019), with the category stored there. 5 were added in Hindi, Marathi and Hinglish. They were written for the project and are not real residents' reports.
- `repairs.json`: 10 before/after pairs, 8 bad and 2 good. Separate from the 30 reports, because those have no photos. Both good pairs and 3 of the bad ones are 3D renders from the site; the rest use the repo's photos.
