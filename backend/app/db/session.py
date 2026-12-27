import time

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.exc import DisconnectionError
from sqlalchemy.orm import sessionmaker, declarative_base
from app.config import settings

# SQLAlchemy requirement: change postgres:// to postgresql:// if needed
database_url = settings.DATABASE_URL
if database_url and database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql://", 1)

# Configure engine and sessionmaker
# Every statement is a round trip to a database that may be on another
# continent, so the settings below spend as few of them as possible.
engine = create_engine(database_url, pool_size=8, max_overflow=7)
# For requests that only read: no BEGIN before the query and no ROLLBACK after.
read_engine = engine.execution_options(isolation_level="AUTOCOMMIT")
PING_AFTER_IDLE_SECONDS = 30


@event.listens_for(engine, "checkin")
def _note_last_use(dbapi_connection, record):
    record.info["last_used"] = time.monotonic()


@event.listens_for(engine, "checkout")
def _ping_if_idle(dbapi_connection, record, proxy):
    """pool_pre_ping, but only for a connection that sat unused for a while."""
    last_used = record.info.get("last_used")
    if last_used is None or time.monotonic() - last_used < PING_AFTER_IDLE_SECONDS:
        return
    try:
        engine.dialect.do_ping(dbapi_connection)
    except Exception as error:
        raise DisconnectionError() from error  # the pool opens a new connection


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# FastAPI dependency helper
def get_db(request: Request):
    # A GET never needs a transaction: each write it may cause (a resident's row
    # at first sign-in) is a single statement.
    db = SessionLocal(bind=read_engine) if request.method == "GET" else SessionLocal()
    try:
        yield db
    finally:
        db.close()
