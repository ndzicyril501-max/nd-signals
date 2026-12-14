from sqlalchemy import inspect, text
from sqlmodel import SQLModel, Session, create_engine

from app.config import DATABASE_PATH

engine = create_engine(f"sqlite:///{DATABASE_PATH}", connect_args={"check_same_thread": False})

# Tables from the previous (short-only) strategy. Their schema is
# incompatible with the current one, so they are renamed out of the way
# (never dropped) the first time the new code starts against an old DB.
_LEGACY_SUFFIX = "_legacy_v1"


def _archive_legacy_tables():
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    old_signal = "signal" in tables and "setup_key" not in {c["name"] for c in insp.get_columns("signal")}
    with engine.begin() as conn:
        for name in (["signalstate"] if "signalstate" in tables else []) + (["signal"] if old_signal else []):
            legacy = name + _LEGACY_SUFFIX
            n = 2
            while legacy in tables:
                legacy, n = f"{name}{_LEGACY_SUFFIX}_{n}", n + 1
            for idx in insp.get_indexes(name):
                conn.execute(text(f'DROP INDEX IF EXISTS "{idx["name"]}"'))
            conn.execute(text(f'ALTER TABLE "{name}" RENAME TO "{legacy}"'))
            print(f"[db] archived old-strategy table {name} -> {legacy}")


def init_db():
    import app.models  # noqa: F401 -- register tables on the metadata
    _archive_legacy_tables()
    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
