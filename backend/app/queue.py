"""Triage jobs: the ARQ worker, and the API process when there is none.

create_ticket and the WhatsApp webhook commit a ticket with
processing_state='pending' and call enqueue_triage(ticket_id):

  - With Redis reachable the job goes to the ARQ worker (`arq
    app.queue.WorkerSettings`).
  - Without REDIS_URL, with Redis down, or with no worker running, the API
    process runs the same job on a background thread.

Both routes may see the same ticket, so a run first claims it with a
conditional UPDATE of processing_state; only one caller can win. Work lost in
a restart is found again from that column (recover_triage).
"""
from __future__ import annotations

import asyncio
import dataclasses
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from functools import wraps
from typing import Optional

import structlog
from arq import create_pool, cron
from arq.connections import ArqRedis, RedisSettings
from arq.constants import default_queue_name, health_check_key_suffix
from arq.worker import Retry
from sqlalchemy import text

from app.config import settings as app_settings

logger = structlog.get_logger(__name__)

MAX_TRIES = 3
# Far longer than a run takes with every model call timing out.
STALE_AFTER = timedelta(minutes=10)
# How long a pending ticket may wait before the sweep hands it out again.
PENDING_GRACE = timedelta(minutes=2)
TRIAGE_NODES = (
    "cx_agent", "vision_agent", "trust_fraud_agent", "deduplication_agent",
    "priority_agent", "routing_agent", "escalation_agent", "analytics_agent",
)


# ── Redis connection settings (derived from app.config) ────────

def _redis_settings() -> Optional[RedisSettings]:
    """Translate settings.REDIS_URL into an arq RedisSettings.

    Returns None when REDIS_URL is unset so callers can decide
    whether to skip enqueueing (dev without Redis) or refuse to
    start (production with a missing REDIS_URL is a config error,
    but that check lives in config.py — see _require_redis_in_prod).
    """
    from app.config import settings
    url = (settings.REDIS_URL or "").strip()
    if not url:
        return None
    # arq accepts a RedisSettings dataclass, not a URL. The
    # supported fields are host / port / password / database /
    # ssl. We parse the URL with stdlib so a URL like
    # rediss://... or redis://user:pass@host:port/0 is handled.
    from urllib.parse import urlparse, unquote
    parsed = urlparse(url)
    if parsed.scheme not in ("redis", "rediss"):
        return None
    database = 0
    if parsed.path and parsed.path != "/":
        try:
            database = int(parsed.path.lstrip("/"))
        except ValueError:
            database = 0
    return RedisSettings(
        host=parsed.hostname or "localhost",
        port=parsed.port or 6379,
        password=unquote(parsed.password) if parsed.password else None,
        database=database,
        ssl=parsed.scheme == "rediss",
    )


# ── Enqueue (called from the request thread) ───────────────────

_arq_pool: Optional[ArqRedis] = None


async def _get_pool() -> Optional[ArqRedis]:
    """The shared ARQ pool, or None when REDIS_URL is not set."""
    global _arq_pool
    if _arq_pool is not None:
        return _arq_pool
    settings = _redis_settings()
    if settings is None:
        return None
    # Fail fast: there is an in-process fallback, so there is nothing to wait for.
    _arq_pool = await create_pool(dataclasses.replace(settings, conn_retries=0, conn_timeout=1))
    return _arq_pool


async def _worker_alive(pool) -> bool:
    """A running worker refreshes its health key about every 30 seconds."""
    try:
        return bool(await pool.exists(default_queue_name + health_check_key_suffix))
    except Exception:
        return True  # cannot tell; the periodic recovery covers a missing worker


async def worker_is_running() -> bool:
    try:
        pool = await _get_pool()
        return pool is not None and bool(
            await pool.exists(default_queue_name + health_check_key_suffix)
        )
    except Exception:
        return False


async def enqueue_triage(ticket_id: str) -> bool:
    """Get a committed ticket triaged, by the worker or by this process.

    Returns False only if neither could be arranged. Never raises.
    """
    try:
        pool = await _get_pool()
        if pool is not None:
            await pool.enqueue_job("triage_ticket", ticket_id, _job_id=f"triage:{ticket_id}")
            logger.info("arq_enqueued", ticket_id=ticket_id)
            if not await _worker_alive(pool):
                logger.warning("arq_no_worker", ticket_id=ticket_id)
                run_in_process(ticket_id)
            return True
    except Exception as e:
        logger.error("arq_enqueue_failed", ticket_id=ticket_id, error=str(e))
    return run_in_process(ticket_id)


# ── In-process fallback ────────────────────────────────────────

_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="triage")
_scheduled: set[str] = set()
_scheduled_lock = threading.Lock()


def run_in_process(ticket_id: str) -> bool:
    if not app_settings.TRIAGE_IN_PROCESS:
        return False
    with _scheduled_lock:
        if ticket_id in _scheduled:
            return True
        _scheduled.add(ticket_id)
    _executor.submit(_run_with_retries, ticket_id)
    return True


def _run_with_retries(ticket_id: str) -> None:
    from app.agents import runtime
    try:
        if runtime.triage_graph is None:
            runtime.load_graphs()
        for attempt in range(1, MAX_TRIES + 1):
            try:
                triage_ticket({"job_try": attempt}, ticket_id)
                return
            except Retry:
                time.sleep(attempt)
    except Exception as e:
        logger.error("triage_in_process_failed", ticket_id=ticket_id, error=str(e))
    finally:
        with _scheduled_lock:
            _scheduled.discard(ticket_id)


# ── Claiming and recovery ──────────────────────────────────────

def claim(db, ticket_id: str) -> bool:
    """Take the ticket for one run. False if another run has it or it is done."""
    won = db.execute(
        text("""
            UPDATE tickets SET processing_state = 'processing', updated_at = now()
            WHERE id = :id AND (
                processing_state = 'pending'
                OR (processing_state = 'processing' AND updated_at < now() - :stale)
            )
        """),
        {"id": ticket_id, "stale": STALE_AFTER},
    ).rowcount != 0
    db.commit()
    return won


def _waiting_tickets(pending_age: timedelta) -> list[str]:
    from app.db.session import SessionLocal
    with SessionLocal() as db:
        db.execute(
            text("""
                UPDATE tickets SET processing_state = 'pending'
                WHERE processing_state = 'processing' AND updated_at < now() - :stale
            """),
            {"stale": STALE_AFTER},
        )
        db.commit()
        rows = db.execute(
            text("""
                SELECT id FROM tickets
                WHERE processing_state = 'pending' AND updated_at <= now() - :age
                ORDER BY created_at
            """),
            {"age": pending_age},
        ).fetchall()
        return [str(r[0]) for r in rows]


async def recover_triage(pending_age: timedelta = PENDING_GRACE) -> None:
    """Hand out tickets whose triage was never run or was cut off."""
    for ticket_id in await asyncio.to_thread(_waiting_tickets, pending_age):
        await enqueue_triage(ticket_id)


def _sweep() -> None:
    from app.db.session import SessionLocal
    from app.services import escalation
    with SessionLocal() as db:
        escalation.sweep(db)


async def maintenance_loop() -> None:
    """The API process's timer. A live worker does the same from cron."""
    try:
        if app_settings.TRIAGE_IN_PROCESS:
            await recover_triage(timedelta(0))
    except Exception as e:
        logger.error("triage_recovery_failed", error=str(e))
    interval = app_settings.SWEEP_INTERVAL_SECONDS
    while interval > 0:
        try:
            if not await worker_is_running():
                await asyncio.to_thread(_sweep)
                if app_settings.TRIAGE_IN_PROCESS:
                    await recover_triage()
        except Exception as e:
            logger.error("maintenance_failed", error=str(e))
        await asyncio.sleep(interval)


# ── Job (runs in the worker process) ───────────────────────────

def triage_ticket(ctx: dict, ticket_id: str) -> dict:
    """ARQ job function, also called directly by the in-process runner.

    Opens its own DB session. A failed attempt leaves the ticket 'pending'
    and raises Retry; only the last attempt marks it 'failed'.
    """
    from app.db.session import SessionLocal
    from app.db.models import Ticket
    from app.agents import runtime
    from app.services import pipeline

    if runtime.triage_graph is None or runtime.TicketState is None:
        # The worker started before the backend finished loading
        # graphs. Retry shortly; arq's Retry() handles backoff.
        raise RuntimeError("agent graphs not loaded yet; retry")

    db = SessionLocal()
    try:
        ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if ticket is None:
            # Idempotency: the ticket was deleted between enqueue
            # and pickup (admin cleanup, for example). No-op.
            logger.info("arq_ticket_missing", ticket_id=ticket_id)
            return {"ok": True, "skipped": "missing"}
        if not claim(db, ticket_id):
            return {"ok": True, "skipped": "claimed"}
        db.refresh(ticket)

        # Staff already have it (or it predates processing_state): running
        # the agents now would only reassign it.
        if (getattr(ticket, "status", None) in ("in_progress", "resolved", "verified", "needs_review")
                or getattr(ticket, "assigned_officer_id", None)):
            ticket.processing_state = "completed"
            db.commit()
            return {"ok": True, "skipped": "handled"}

        # An attempt that was cut off leaves half a trace behind.
        db.execute(
            text("DELETE FROM agent_logs WHERE ticket_id = :id AND node_name = ANY(:nodes)"),
            {"id": ticket_id, "nodes": list(TRIAGE_NODES)},
        )
        db.commit()

        result = pipeline.run_triage_sync(
            ticket, runtime.triage_graph, runtime.TicketState, db
        )
        if not result.get("success"):
            raise RuntimeError(result.get("error") or "triage failed")
        ticket.processing_state = "completed"
        db.commit()

        try:
            from app.services import cache
            cache.invalidate_analytics_sync()
        except Exception:
            pass

        return {
            "ok": True,
            "category": result.get("category"),
            "priority": result.get("priority_score"),
        }
    except Exception as e:
        db.rollback()
        last = (ctx or {}).get("job_try", 1) >= MAX_TRIES
        logger.warning("triage_attempt_failed", ticket_id=ticket_id, last=last, error=str(e))
        try:
            ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
            if ticket is not None:
                ticket.processing_state = "failed" if last else "pending"
                db.commit()
        except Exception:
            db.rollback()
        if last:
            return {"ok": False}
        raise Retry(defer=10) from e
    finally:
        db.close()


@wraps(triage_ticket)
async def triage_ticket_async(ctx: dict, ticket_id: str) -> dict:
    return await asyncio.to_thread(triage_ticket, ctx, ticket_id)


async def maintenance(ctx: dict) -> None:
    await asyncio.to_thread(_sweep)
    await recover_triage()


def _cron_jobs() -> list:
    seconds = app_settings.SWEEP_INTERVAL_SECONDS
    if seconds <= 0:
        return []
    every = min(max(seconds // 60, 1), 60)
    return [cron(maintenance, minute=set(range(0, 60, every)), run_at_startup=True)]


async def load_worker_graphs(ctx: dict) -> None:
    from app.agents import runtime
    runtime.load_graphs()


# ── Worker settings (used by `arq app.queue.WorkerSettings`) ──

class WorkerSettings:
    """arq worker config. Run with: `arq app.queue.WorkerSettings`.

    The maximum 1-job concurrency is deliberate: the LangGraph
    pipeline is a single, multi-second synchronous unit; running
    more than one in the same worker just lets a slow Gemini call
    head-of-line block another. Horizontal scale comes from
    running more worker containers, not more concurrency per
    worker.
    """
    functions = [triage_ticket_async]
    cron_jobs = _cron_jobs()
    max_tries = MAX_TRIES
    # A stored result would block the same job id, so a retry could not enqueue.
    keep_result = 0
    redis_settings = _redis_settings() or RedisSettings(host="localhost", port=6379)
    on_startup = load_worker_graphs
    max_jobs = 1
    job_timeout = 300  # 5 minutes — well above any real pipeline run
    health_check_interval = 30
