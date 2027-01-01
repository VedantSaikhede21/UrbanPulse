"""Measure the triage pipeline and the repair check on a labelled set.

Runs the app's own code (run_triage_sync and the verification graph) against a
throwaway local database. It never touches the live site.

  python qa/ai_eval/run.py --ai off                       rule-based fallback only
  python qa/ai_eval/run.py --ai on                        real Gemini (needs GEMINI_API_KEY)
  python qa/ai_eval/run.py --ai on --app ../urbanpulse-old/backend  another version of the code

AI results and fallback results are always counted separately.
"""
import argparse
import json
import os
import statistics
import subprocess
import sys
import time
import uuid
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]

ap = argparse.ArgumentParser()
ap.add_argument("--ai", choices=["on", "off"], required=True)
ap.add_argument("--app", default=str(REPO / "backend"), help="backend folder to measure")
ap.add_argument("--rpm", type=float, default=8, help="most Gemini calls a minute; 0 = no limit")
ap.add_argument("--limit", type=int, default=0, help="only the first N reports and pairs (quick check)")
ap.add_argument("--pg", default="postgresql://postgres:postgres@localhost:5432", help="local Postgres with PostGIS")
ap.add_argument("--out", default="", help="write every row to this JSON file")
args = ap.parse_args()
args.out = os.path.abspath(args.out) if args.out else ""
sys.stdout.reconfigure(encoding="utf-8")  # Hindi and Marathi text on Windows

if not any(h in args.pg for h in ("@localhost", "@127.0.0.1")):
    sys.exit("Refusing to run: --pg must be a local database.")
key = os.environ.get("GEMINI_API_KEY", "")
if args.ai == "on" and not key:
    sys.exit("Set GEMINI_API_KEY first. Without it only the fallback would be measured.")

app_dir = Path(args.app).resolve()
db_name = f"ai_eval_{uuid.uuid4().hex[:8]}"
os.environ.update(
    DATABASE_URL=f"{args.pg}/{db_name}", ENV="development", SUPABASE_STORAGE_BUCKET="",
    TRIAGE_IN_PROCESS="false", SWEEP_INTERVAL_SECONDS="0", REDIS_URL="", SENTRY_DSN="",
    TWILIO_ACCOUNT_SID="", TWILIO_AUTH_TOKEN="",
    GEMINI_API_KEY=key if args.ai == "on" else "",
)
import psycopg2  # noqa: E402

admin = psycopg2.connect(f"{args.pg}/postgres")
admin.autocommit = True


def finish():
    admin.cursor().execute(f'DROP DATABASE IF EXISTS "{db_name}" WITH (FORCE)')


admin.cursor().execute(f'CREATE DATABASE "{db_name}"')
made_files = []
try:
    done = subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=app_dir,
                          capture_output=True, text=True)
    if done.returncode:
        sys.exit("Migrations failed:\n" + done.stderr[-1500:])
    sys.path.insert(0, str(app_dir))
    os.chdir(app_dir)
    import structlog
    structlog.configure(logger_factory=structlog.PrintLoggerFactory(open(os.devnull, "w")))
    from app.agents import graph
    from app.db.models import Ticket
    from app.db.session import SessionLocal
    from app.services import pipeline
    from app.services.storage import get_storage

    CATEGORIES = ["Roads & Potholes", "Water Leak", "Garbage & Sanitation",
                  "Streetlight & Electrical", "Signage & Hazards"]
    if args.ai == "on" and not graph.GEMINI_AVAILABLE:
        sys.exit("The app could not start its Gemini client.")

    # Record every Gemini request without changing what the app does with it.
    calls, last_start = [], [0.0]
    waited = [0.0]
    if args.ai == "on":
        models = graph._gemini_client.models
        real = models.generate_content

        def recorded(**kw):
            if args.rpm:
                gap = last_start[0] + 60 / args.rpm - time.monotonic()
                if gap > 0:
                    time.sleep(gap)
                    waited[0] += gap  # our own pacing is not pipeline time
            last_start[0] = t = time.monotonic()
            try:
                resp = real(**kw)
                calls.append({"ok": True, "s": time.monotonic() - t, "text": resp.text,
                              "model": getattr(resp, "model_version", None)})
                return resp
            except Exception as e:
                calls.append({"ok": False, "s": time.monotonic() - t, "error": f"{type(e).__name__}: {str(e)[:120]}"})
                raise

        models.generate_content = recorded

    def parsed(call, field, allowed):
        if not call["ok"]:
            return False
        value = graph._parse_json_response(call["text"] or "", {})
        value = value.get(field) if isinstance(value, dict) else None
        return isinstance(value, str) and value.strip().lower() in [a.lower() for a in allowed]

    db = SessionLocal()

    def triage(report, picked):
        ticket = Ticket(latitude=report["lat"], longitude=report["lng"], category=picked,
                        severity="medium", description=report["text"], status="reported", priority_score=2)
        db.add(ticket)
        db.commit()
        calls.clear()
        waited[0] = 0.0
        started = time.perf_counter()
        out = pipeline.run_triage_sync(ticket, graph.triage_graph, graph.TicketState, db)
        seconds = time.perf_counter() - started - waited[0]
        if not out["success"]:
            raise RuntimeError(out["error"])
        mine = list(calls)
        reason = next((e["reasoning"] for e in out["trace_logs"] if e["agent"] == "Vision Agent"), "")
        row = dict(id=report["id"], text=report["text"], truth=report["category"], got=out["category"],
                   sorted_by="AI" if any(parsed(c, "category", CATEGORIES) for c in mine) else "fallback",
                   seconds=round(seconds, 3), reason=reason, calls=len(mine),
                   failed=[c["error"] for c in mine if not c["ok"]],
                   models=sorted({c["model"] for c in mine if c.get("model")}))
        db.query(Ticket).filter(Ticket.id == ticket.id).delete()
        db.commit()
        return row

    def save(name):
        if not name:
            return None
        ext = Path(name).suffix
        k = get_storage().save_bytes((REPO / name).read_bytes(), ext, f"image/{ext[1:]}", prefix="ai-eval")
        made_files.append(k)
        return k

    def repair(pair):
        ticket = Ticket(latitude=19.03, longitude=73.06, category=pair["category"], severity="medium",
                        description="", status="in_progress", priority_score=2,
                        original_media_url=save(pair["before"]))
        db.add(ticket)
        db.commit()
        calls.clear()
        state = graph.TicketState(ticket_id=str(ticket.id), category=pair["category"], citizen_text="",
                                  original_media_url=ticket.original_media_url,
                                  closure_media_url=save(pair["after"]), status="resolved")
        out = graph.verification_graph.invoke(state)
        mine = list(calls)
        row = dict(id=pair["id"], what=pair["what"], should_flag=pair["should_flag"],
                   flagged=out["status"] != "verified", reason=out["verification_reason"],
                   decided_by="AI" if any(parsed(c, "status", ["verified", "needs_review"]) for c in mine) else "fallback",
                   failed=[c["error"] for c in mine if not c["ok"]])
        db.query(Ticket).filter(Ticket.id == ticket.id).delete()
        db.commit()
        return row

    def show_sorting(title, rows):
        right = [r for r in rows if r["got"] == r["truth"]]
        print(f"\n== {title}: {len(right)} of {len(rows)} correct")
        for by in ("AI", "fallback"):
            part = [r for r in rows if r["sorted_by"] == by]
            print(f"   sorted by {by}: {len(part)}, correct {sum(r['got'] == r['truth'] for r in part)}")
        print(f"   {'category':26}{'precision':>10}{'recall':>8}{'F1':>6}   right/actual, filed there")
        f1s = []
        for c in CATEGORIES:
            tp = sum(r["got"] == r["truth"] == c for r in rows)
            filed, actual = sum(r["got"] == c for r in rows), sum(r["truth"] == c for r in rows)
            p = tp / filed if filed else None
            rec = tp / actual if actual else None
            f1 = 2 * tp / (filed + actual) if filed + actual else 0.0
            f1s.append(f1)
            shown = [f"{v:.2f}" if v is not None else "n/a" for v in (p, rec)]
            print(f"   {c:26}{shown[0]:>10}{shown[1]:>8}{f1:6.2f}   {tp}/{actual}, {filed}")
        print(f"   macro F1 {statistics.mean(f1s):.2f}")
        for r in rows:
            if r["got"] != r["truth"]:
                print(f"   WRONG {r['id']}: {r['truth']} -> {r['got']} [{r['sorted_by']}] {r['text']}\n         why: {r['reason']}")
        s = [r["seconds"] for r in rows]
        print(f"   seconds per report: average {statistics.mean(s):.3f}, median {statistics.median(s):.3f}, "
              f"fastest {min(s):.3f}, slowest {max(s):.3f}")

    data = json.loads((HERE / "reports.json").read_text(encoding="utf-8"))
    pairs = json.loads((HERE / "repairs.json").read_text(encoding="utf-8"))
    if args.limit:
        data, pairs = data[:args.limit], pairs[:args.limit]
    version = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=app_dir, capture_output=True, text=True).stdout.strip()
    print(f"code {version}, AI {args.ai}, model {graph.GEMINI_MODEL if args.ai == 'on' else 'none'}, "
          f"{len(data)} reports, {len(pairs)} repair pairs")
    result = {"version": version, "ai": args.ai}
    result["unsorted"] = [triage(r, "Uncategorized") for r in data]
    show_sorting("Sender picked no type", result["unsorted"])
    if args.ai == "off":
        result["picked"] = [triage(r, r["category"]) for r in data]
        show_sorting("Sender picked the right type, AI down", result["picked"])
    else:
        rows = result["unsorted"]
        total = sum(r["calls"] for r in rows)
        failed = Counter(e for r in rows for e in r["failed"])
        print(f"   Gemini calls {total}, failed {sum(failed.values())} {dict(failed) or ''}")
        print(f"   reports with at least one failed call: {sum(bool(r['failed']) for r in rows)} of {len(rows)}")
        print(f"   model that answered: {sorted({m for r in rows for m in r['models']})}")
    rep = result["repairs"] = [repair(p) for p in pairs]
    flags = [r for r in rep if r["flagged"]]
    print(f"\n== Repair check: flagged {len(flags)} of {len(rep)}, {sum(r['should_flag'] for r in flags)} of those flags correct; "
          f"missed {sum(r['should_flag'] and not r['flagged'] for r in rep)} of {sum(r['should_flag'] for r in rep)} bad repairs; "
          f"decided by AI {sum(r['decided_by'] == 'AI' for r in rep)}")
    for r in rep:
        ok = "ok   " if r["flagged"] == r["should_flag"] else "WRONG"
        print(f"   {ok} {r['id']} {'flagged ' if r['flagged'] else 'approved'} [{r['decided_by']}] {r['what']}: {r['reason']} {r['failed'] or ''}")
    if args.out:
        Path(args.out).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    db.close()
finally:
    for k in made_files:
        get_storage().delete(k)
    finish()
