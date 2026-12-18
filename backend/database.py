"""Dual SQLite (local dev) and PostgreSQL (Supabase/Render production) database adapter."""

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import logging
import math
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
from urllib.parse import parse_qs, quote, urlsplit

try:
    import psycopg2
    from psycopg2.extras import RealDictCursor
    from psycopg2.pool import PoolError, ThreadedConnectionPool
except ImportError:  # Allows SQLite-only local usage even if psycopg2 is absent
    psycopg2 = None
    RealDictCursor = None
    ThreadedConnectionPool = None

    class PoolError(Exception):
        pass

from growth_simulator import compute_growth_state

logger = logging.getLogger("smartpoly.db")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

BASE_DIR = Path(__file__).resolve().parent.parent
DB_NAME = Path(os.environ.get("SMARTPOLY_DB_PATH", str(BASE_DIR / "smartpoly.db"))).expanduser().resolve()

NODE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
SENSOR_ALLOWED_KEYS = frozenset(
    {"node_id", "temperature", "humidity", "light", "soil_moisture", "fan_status", "timestamp"}
)

_POOL_LOCK = threading.Lock()
_CHECKOUT_COND = threading.Condition(_POOL_LOCK)
_ACTIVE_CHECKOUTS = 0
_PG_POOL = None
_PG_POOL_DSN = None
_PG_SEMAPHORE = None
_PG_POOL_MAXCONN = 5


_PERCENT_ENCODED_RE = re.compile(r"^(?:[A-Za-z0-9\-._~]|%[0-9A-Fa-f]{2})*$")


def _encode_uri_credential(value: str) -> str:
    """Percent-encodes reserved URI characters without double-encoding already encoded values."""
    if value == "":
        return ""
    if _PERCENT_ENCODED_RE.match(value):
        return value
    return quote(value, safe="")


def _split_pg_dsn_parts(raw_dsn: str) -> tuple[str | None, str | None, str]:
    """Splits `postgresql://[user[:pass]@]host[:port]/db?query` safely even with `@#[:]/?` in password."""
    cleaned = raw_dsn.strip()
    if cleaned.startswith("postgres://"):
        cleaned = "postgresql://" + cleaned[len("postgres://") :]
    if not cleaned.startswith("postgresql://"):
        raise ValueError("Invalid PostgreSQL URI scheme.")

    rest = cleaned[len("postgresql://") :]
    if "@" in rest:
        userinfo, host_and_path = rest.rsplit("@", 1)
        if ":" in userinfo:
            raw_user, raw_pass = userinfo.split(":", 1)
            return raw_user, raw_pass, host_and_path
        return userinfo, None, host_and_path

    return None, None, rest


def build_postgres_url(
    host: str,
    user: str,
    password: str = "",
    port: int | str = 5432,
    database: str = "postgres",
    sslmode: str | None = None,
) -> str:
    """Constructs a PostgreSQL URI from separate credentials using RFC 3986 percent-encoding."""
    clean_host = host.strip()
    clean_port = int(port)
    clean_db = database.strip().lstrip("/") or "postgres"
    enc_user = _encode_uri_credential(user.strip())

    auth = enc_user
    if password:
        enc_pass = _encode_uri_credential(password)
        auth = f"{enc_user}:{enc_pass}"

    uri = f"postgresql://{auth}@{clean_host}:{clean_port}/{clean_db}"
    if sslmode:
        uri = f"{uri}?sslmode={quote(sslmode.strip(), safe='')}"
    return uri


def normalize_postgres_dsn(raw_dsn: str) -> str:
    """Safely normalizes a PostgreSQL connection URI without failing on unencoded password brackets."""
    raw_user, raw_pass, host_and_path = _split_pg_dsn_parts(raw_dsn)
    # Validate host_and_path cleanly with urlsplit now that userinfo/brackets are separated
    parsed_host = urlsplit(f"postgresql://{host_and_path}")
    if not parsed_host.hostname:
        raise ValueError("PostgreSQL URI is missing a valid hostname.")

    if raw_user is None:
        return f"postgresql://{host_and_path}"

    enc_user = _encode_uri_credential(raw_user)
    if raw_pass is not None:
        enc_pass = _encode_uri_credential(raw_pass)
        return f"postgresql://{enc_user}:{enc_pass}@{host_and_path}"
    return f"postgresql://{enc_user}@{host_and_path}"


def _get_database_url() -> str:
    raw = os.environ.get("DATABASE_URL", "").strip()
    if raw:
        if raw.startswith("postgres://") or raw.startswith("postgresql://"):
            return normalize_postgres_dsn(raw)
        return raw

    pg_host = (os.environ.get("SMARTPOLY_PG_HOST") or os.environ.get("PGHOST") or "").strip()
    pg_user = (os.environ.get("SMARTPOLY_PG_USER") or os.environ.get("PGUSER") or "").strip()
    if pg_host and pg_user:
        pg_pass = os.environ.get("SMARTPOLY_PG_PASSWORD") or os.environ.get("PGPASSWORD") or ""
        pg_port = (os.environ.get("SMARTPOLY_PG_PORT") or os.environ.get("PGPORT") or "5432").strip()
        pg_db = (os.environ.get("SMARTPOLY_PG_DATABASE") or os.environ.get("PGDATABASE") or "postgres").strip()
        pg_ssl = (os.environ.get("SMARTPOLY_PG_SSLMODE") or os.environ.get("PGSSLMODE") or "").strip() or None
        return build_postgres_url(
            host=pg_host,
            user=pg_user,
            password=pg_pass,
            port=pg_port,
            database=pg_db,
            sslmode=pg_ssl,
        )

    return ""


def is_production_env() -> bool:
    return os.environ.get("SMARTPOLY_ENV", "development").strip().lower() in ("prod", "production")


def get_db_backend() -> str:
    raw = os.environ.get("DATABASE_URL", "").strip()
    if raw.startswith(("postgresql://", "postgres://")):
        return "postgres"
    pg_host = (os.environ.get("SMARTPOLY_PG_HOST") or os.environ.get("PGHOST") or "").strip()
    pg_user = (os.environ.get("SMARTPOLY_PG_USER") or os.environ.get("PGUSER") or "").strip()
    if pg_host and pg_user:
        return "postgres"
    if is_production_env():
        return "unconfigured"
    return "sqlite"


def is_postgres_backend() -> bool:
    return get_db_backend() == "postgres"


def assert_production_database_configured():
    """Fails closed in production when DATABASE_URL is absent (disables SQLite fallback)."""
    if is_production_env() and not is_postgres_backend():
        raise RuntimeError(
            "SMARTPOLY_ENV=production requires DATABASE_URL (PostgreSQL); SQLite fallback is disabled."
        )


def _resolve_pg_sslmode(dsn: str) -> str | None:
    _raw_user, _raw_pass, host_and_path = _split_pg_dsn_parts(dsn)
    parsed = urlsplit(f"postgresql://{host_and_path}")
    query_params = {k.lower(): v for k, v in parse_qs(parsed.query).items()}
    if "sslmode" in query_params:
        return None
    host = (parsed.hostname or "").lower()
    if host in ("localhost", "127.0.0.1", "::1"):
        return "prefer"
    return "require"


def _pool_config() -> tuple[int, int, float]:
    maxconn = max(2, min(20, int(os.environ.get("SMARTPOLY_DB_POOL_MAX", "5"))))
    minconn = max(1, min(maxconn, int(os.environ.get("SMARTPOLY_DB_POOL_MIN", "1"))))
    wait_timeout = max(0.2, min(30.0, float(os.environ.get("SMARTPOLY_DB_POOL_TIMEOUT", "5.0"))))
    return minconn, maxconn, wait_timeout


def _ensure_pg_gate(pool) -> tuple[threading.Semaphore, int]:
    """Ensures a concurrency semaphore matching the active pool's maxconn exists."""
    global _PG_SEMAPHORE, _PG_POOL_MAXCONN
    with _POOL_LOCK:
        _, cfg_max, _ = _pool_config()
        pool_max = int(getattr(pool, "maxconn", cfg_max) or cfg_max)
        if _PG_SEMAPHORE is None or _PG_POOL_MAXCONN != pool_max:
            _PG_POOL_MAXCONN = max(1, pool_max)
            _PG_SEMAPHORE = threading.Semaphore(_PG_POOL_MAXCONN)
        return _PG_SEMAPHORE, _PG_POOL_MAXCONN


def _get_pg_pool():
    global _PG_POOL, _PG_POOL_DSN, _PG_SEMAPHORE, _PG_POOL_MAXCONN
    dsn = _get_database_url()
    if not dsn.startswith("postgresql://"):
        raise RuntimeError("DATABASE_URL is not configured for PostgreSQL.")
    if psycopg2 is None or ThreadedConnectionPool is None:
        raise RuntimeError("psycopg2-binary is required when DATABASE_URL is configured.")

    with _POOL_LOCK:
        if _PG_POOL is not None and _PG_POOL_DSN == dsn:
            return _PG_POOL

        if _PG_POOL is not None:
            try:
                _PG_POOL.closeall()
            except Exception:
                pass
            _PG_POOL = None

        minconn, maxconn, _ = _pool_config()
        kwargs = {
            "minconn": minconn,
            "maxconn": maxconn,
            "dsn": dsn,
            "connect_timeout": 5,
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 3,
        }
        sslmode = _resolve_pg_sslmode(dsn)
        if sslmode:
            kwargs["sslmode"] = sslmode

        _PG_POOL = ThreadedConnectionPool(**kwargs)
        _PG_POOL_DSN = dsn
        _PG_POOL_MAXCONN = maxconn
        _PG_SEMAPHORE = threading.Semaphore(maxconn)
        return _PG_POOL


def close_db_pool(wait_seconds: float = 5.0):
    """Waits briefly for active checkouts, then closes the PostgreSQL connection pool cleanly."""
    global _PG_POOL, _PG_POOL_DSN, _PG_SEMAPHORE
    deadline = time.monotonic() + max(0.0, wait_seconds)
    with _CHECKOUT_COND:
        while _ACTIVE_CHECKOUTS > 0:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                logger.warning(
                    "Closing database pool with %d active checkout(s) still in flight.",
                    _ACTIVE_CHECKOUTS,
                )
                break
            _CHECKOUT_COND.wait(timeout=remaining)

        if _PG_POOL is not None:
            try:
                _PG_POOL.closeall()
            except Exception as exc:
                logger.warning("Ignored pool shutdown error (%s).", type(exc).__name__)
            _PG_POOL = None
            _PG_POOL_DSN = None
            _PG_SEMAPHORE = None


def _ensure_db_parent():
    DB_NAME.parent.mkdir(parents=True, exist_ok=True)


def get_connection():
    """Returns a SQLite connection (local dev) or a pooled PostgreSQL connection."""
    assert_production_database_configured()
    if is_postgres_backend():
        return _get_pg_pool().getconn()

    _ensure_db_parent()
    conn = sqlite3.connect(DB_NAME, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA busy_timeout=10000")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def _safe_pg_return(pool, conn, close_conn: bool):
    """Returns or closes a PostgreSQL connection safely without raising during pool teardown."""
    try:
        pool.putconn(conn, close=close_conn)
    except Exception:
        try:
            conn.close()
        except Exception:
            pass


def _should_discard_pg_conn(conn, exc: BaseException | None) -> bool:
    if getattr(conn, "closed", 0):
        return True
    if exc is not None and psycopg2 is not None:
        conn_errors = tuple(
            err for err in (getattr(psycopg2, "OperationalError", None), getattr(psycopg2, "InterfaceError", None)) if err
        )
        if conn_errors and isinstance(exc, conn_errors):
            return True
    return False


@contextmanager
def db_cursor(commit: bool = False):
    """Context-managed cursor that bounds pool concurrency, cleans transactions, and prevents leaks."""
    global _ACTIVE_CHECKOUTS
    assert_production_database_configured()
    use_pg = is_postgres_backend()

    if not use_pg:
        conn = get_connection()
        cursor = None
        try:
            cursor = conn.cursor()
            yield conn, cursor
            if commit:
                conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass
            raise
        finally:
            if cursor is not None:
                try:
                    cursor.close()
                except Exception:
                    pass
            try:
                conn.close()
            except Exception:
                pass
        return

    pool = _get_pg_pool()
    sem, maxconn = _ensure_pg_gate(pool)
    _, _, wait_timeout = _pool_config()

    if not sem.acquire(timeout=wait_timeout):
        with _POOL_LOCK:
            active_now = _ACTIVE_CHECKOUTS
        logger.warning(
            "PostgreSQL connection pool exhausted (maxconn=%d, active=%d, wait_timeout=%.1fs).",
            maxconn,
            active_now,
            wait_timeout,
        )
        raise PoolError("connection pool exhausted")

    conn = None
    cursor = None
    discard_conn = False
    try:
        with _CHECKOUT_COND:
            _ACTIVE_CHECKOUTS += 1

        try:
            conn = pool.getconn()
        except PoolError:
            with _POOL_LOCK:
                active_now = _ACTIVE_CHECKOUTS
            logger.warning(
                "PostgreSQL pool.getconn() exhausted (maxconn=%d, active=%d).",
                maxconn,
                active_now,
            )
            raise

        if getattr(conn, "closed", 0):
            _safe_pg_return(pool, conn, close_conn=True)
            conn = None
            conn = pool.getconn()

        cursor = conn.cursor(cursor_factory=RealDictCursor)
        yield conn, cursor
        if commit:
            conn.commit()
        else:
            # Clear read transaction cleanly so pooled sessions never stay 'idle in transaction'
            conn.rollback()
    except Exception as exc:
        if conn is not None:
            try:
                conn.rollback()
            except Exception:
                discard_conn = True
            if _should_discard_pg_conn(conn, exc):
                discard_conn = True
        raise
    finally:
        if cursor is not None:
            try:
                cursor.close()
            except Exception:
                discard_conn = True
        if conn is not None:
            if getattr(conn, "closed", 0):
                discard_conn = True
            _safe_pg_return(pool, conn, close_conn=discard_conn)
        with _CHECKOUT_COND:
            _ACTIVE_CHECKOUTS = max(0, _ACTIVE_CHECKOUTS - 1)
            _CHECKOUT_COND.notify_all()
        sem.release()


def _parse_utc_datetime(value) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except ValueError:
            return None
    return None


def _normalize_ts_iso(value) -> str | None:
    if value is None:
        return None
    dt = _parse_utc_datetime(value)
    if dt is not None:
        return dt.isoformat()
    return str(value)


def _normalize_sensor_row(row) -> dict:
    d = dict(row)
    d["timestamp"] = _normalize_ts_iso(d.get("timestamp"))
    return d


def _normalize_growth_row(row) -> dict:
    d = dict(row)
    d["simulation_start_timestamp"] = _normalize_ts_iso(d.get("simulation_start_timestamp"))
    d["last_growth_update"] = _normalize_ts_iso(d.get("last_growth_update"))
    d["next_growth_update"] = _normalize_ts_iso(d.get("next_growth_update"))
    d["is_measured"] = bool(d.get("is_measured", False))
    return d


def _parse_finite_float(value, field: str, min_val: float, max_val: float, allow_none: bool = False):
    if value is None:
        if allow_none:
            return None
        raise ValueError(f"Missing required numeric field: {field}")
    if isinstance(value, bool):
        raise ValueError(f"Invalid boolean value for numeric field: {field}")
    num = float(value)
    if not math.isfinite(num) or num < min_val or num > max_val:
        raise ValueError(f"Out-of-range value for {field}")
    return round(num, 2)


def validate_sensor_payload(data: dict, strict_fields: bool = False) -> dict:
    """Validates and normalizes environmental sensor payloads before storage."""
    if not isinstance(data, dict):
        raise ValueError("Sensor payload must be a JSON object.")

    if strict_fields:
        unexpected = set(data.keys()) - SENSOR_ALLOWED_KEYS
        if unexpected:
            raise ValueError(f"Unexpected payload fields: {', '.join(sorted(unexpected))}")

    raw_node = data.get("node_id", "ZONE_01")
    node_id = str(raw_node).strip() if raw_node is not None else "ZONE_01"
    if not NODE_ID_PATTERN.match(node_id):
        raise ValueError("Invalid node_id format.")

    temperature = _parse_finite_float(data.get("temperature"), "temperature", -20.0, 85.0, allow_none=False)
    humidity = _parse_finite_float(
        data.get("humidity"), "humidity", 0.0, 100.0, allow_none=not strict_fields
    )

    raw_light = data.get("light")
    if raw_light is None:
        if strict_fields:
            raise ValueError("Missing required numeric field: light")
        light = None
    else:
        light_num = _parse_finite_float(raw_light, "light", 0.0, 200000.0, allow_none=False)
        light = int(round(light_num))

    soil_moisture = _parse_finite_float(
        data.get("soil_moisture"), "soil_moisture", 0.0, 100.0, allow_none=not strict_fields
    )

    fan_status = str(data.get("fan_status", "OFF")).strip().upper()
    if fan_status not in ("ON", "OFF"):
        raise ValueError("fan_status must be ON or OFF.")

    return {
        "node_id": node_id,
        "temperature": temperature,
        "humidity": humidity,
        "light": light,
        "soil_moisture": soil_moisture,
        "fan_status": fan_status,
    }


def _create_tables_postgres(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sensor_readings (
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            node_id VARCHAR(32) NOT NULL DEFAULT 'ZONE_01',
            temperature DOUBLE PRECISION NOT NULL,
            humidity DOUBLE PRECISION,
            light INTEGER,
            soil_moisture DOUBLE PRECISION,
            fan_status VARCHAR(3) NOT NULL DEFAULT 'OFF' CHECK (fan_status IN ('ON', 'OFF')),
            timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_sensor_readings_ts
        ON sensor_readings (timestamp DESC)
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS fan_prediction_history (
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            node_id VARCHAR(32) NOT NULL DEFAULT 'ZONE_01',
            timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            temperature DOUBLE PRECISION NOT NULL,
            humidity DOUBLE PRECISION NOT NULL,
            soil_moisture DOUBLE PRECISION NOT NULL,
            light_intensity DOUBLE PRECISION NOT NULL,
            predicted_fan_status VARCHAR(16) NOT NULL,
            actual_fan_status VARCHAR(16) NOT NULL,
            model_version VARCHAR(32) NOT NULL,
            dataset_type VARCHAR(64) NOT NULL,
            prediction_confidence DOUBLE PRECISION
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_fan_prediction_ts
        ON fan_prediction_history (timestamp DESC)
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS system_status (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS plant_growth (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            plant_type TEXT NOT NULL DEFAULT 'Tulsi',
            current_stage TEXT NOT NULL DEFAULT 'SEEDLING',
            stage_number INTEGER NOT NULL DEFAULT 1,
            growth_percentage DOUBLE PRECISION NOT NULL DEFAULT 0.0,
            simulated_height_cm DOUBLE PRECISION NOT NULL DEFAULT 2.5,
            scale_factor DOUBLE PRECISION NOT NULL DEFAULT 0.18,
            simulation_age_seconds DOUBLE PRECISION NOT NULL DEFAULT 0.0,
            simulation_start_timestamp TIMESTAMPTZ NOT NULL,
            last_growth_update TIMESTAMPTZ NOT NULL,
            next_growth_update TIMESTAMPTZ,
            reset_counter INTEGER NOT NULL DEFAULT 0,
            data_source TEXT NOT NULL DEFAULT 'ACCELERATED PLANT GROWTH SIMULATION',
            is_measured BOOLEAN NOT NULL DEFAULT FALSE
        )
    """)

    cursor.execute("SELECT id FROM plant_growth WHERE id = 1")
    if cursor.fetchone() is None:
        now_utc = datetime.now(timezone.utc)
        initial = compute_growth_state(0.0, now_utc.isoformat(), now_utc)
        cursor.execute(
            """
            INSERT INTO plant_growth (
                id, plant_type, current_stage, stage_number, growth_percentage,
                simulated_height_cm, scale_factor, simulation_age_seconds,
                simulation_start_timestamp, last_growth_update, next_growth_update,
                reset_counter, data_source, is_measured
            ) VALUES (1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, %s, FALSE)
            ON CONFLICT (id) DO NOTHING
            """,
            (
                initial["plant_type"],
                initial["current_stage"],
                initial["stage_number"],
                initial["growth_percentage"],
                initial["simulated_height_cm"],
                initial["scale_factor"],
                initial["simulation_age_seconds"],
                initial["simulation_start_timestamp"],
                initial["last_growth_update"],
                initial["next_growth_update"],
                initial["data_source"],
            ),
        )


def _create_tables_sqlite(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sensor_readings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_id TEXT,
            temperature REAL,
            humidity REAL,
            light INTEGER,
            soil_moisture REAL,
            fan_status TEXT DEFAULT 'OFF',
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("PRAGMA table_info(sensor_readings)")
    columns = [row[1] for row in cursor.fetchall()]

    if "fan_status" not in columns:
        cursor.execute("""
            ALTER TABLE sensor_readings
            ADD COLUMN fan_status TEXT DEFAULT 'OFF'
        """)

    if "soil_moisture" not in columns:
        cursor.execute("""
            ALTER TABLE sensor_readings
            ADD COLUMN soil_moisture REAL
        """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS system_status (
            key TEXT PRIMARY KEY,
            value TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS plant_growth (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            plant_type TEXT NOT NULL DEFAULT 'Tulsi',
            current_stage TEXT NOT NULL DEFAULT 'SEEDLING',
            stage_number INTEGER NOT NULL DEFAULT 1,
            growth_percentage REAL NOT NULL DEFAULT 0.0,
            simulated_height_cm REAL NOT NULL DEFAULT 2.5,
            scale_factor REAL NOT NULL DEFAULT 0.18,
            simulation_age_seconds REAL NOT NULL DEFAULT 0.0,
            simulation_start_timestamp TEXT NOT NULL,
            last_growth_update TEXT NOT NULL,
            next_growth_update TEXT,
            reset_counter INTEGER NOT NULL DEFAULT 0,
            data_source TEXT NOT NULL DEFAULT 'ACCELERATED PLANT GROWTH SIMULATION',
            is_measured INTEGER NOT NULL DEFAULT 0
        )
    """)

    cursor.execute("SELECT id FROM plant_growth WHERE id = 1")
    if cursor.fetchone() is None:
        now_utc = datetime.now(timezone.utc)
        initial = compute_growth_state(0.0, now_utc.isoformat(), now_utc)
        cursor.execute(
            """
            INSERT INTO plant_growth (
                id, plant_type, current_stage, stage_number, growth_percentage,
                simulated_height_cm, scale_factor, simulation_age_seconds,
                simulation_start_timestamp, last_growth_update, next_growth_update,
                reset_counter, data_source, is_measured
            ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0)
            """,
            (
                initial["plant_type"],
                initial["current_stage"],
                initial["stage_number"],
                initial["growth_percentage"],
                initial["simulated_height_cm"],
                initial["scale_factor"],
                initial["simulation_age_seconds"],
                initial["simulation_start_timestamp"],
                initial["last_growth_update"],
                initial["next_growth_update"],
                initial["data_source"],
            ),
        )

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_sensor_readings_ts
        ON sensor_readings(timestamp)
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS fan_prediction_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_id TEXT NOT NULL DEFAULT 'ZONE_01',
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            temperature REAL NOT NULL,
            humidity REAL NOT NULL,
            soil_moisture REAL NOT NULL,
            light_intensity REAL NOT NULL,
            predicted_fan_status TEXT NOT NULL,
            actual_fan_status TEXT NOT NULL,
            model_version TEXT NOT NULL,
            dataset_type TEXT NOT NULL,
            prediction_confidence REAL
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_fan_prediction_ts
        ON fan_prediction_history(timestamp)
    """)


def create_table():
    pg = is_postgres_backend()
    with db_cursor(commit=True) as (_conn, cursor):
        if pg:
            _create_tables_postgres(cursor)
        else:
            _create_tables_sqlite(cursor)

    if not pg and os.name == "posix" and DB_NAME.exists():
        os.chmod(DB_NAME, 0o600)

    print("SmartPoly database created successfully!")


def _growth_update_sql(pg: bool) -> str:
    if pg:
        return """
        UPDATE plant_growth
        SET plant_type = %s, current_stage = %s, stage_number = %s,
            growth_percentage = %s, simulated_height_cm = %s, scale_factor = %s,
            simulation_age_seconds = %s, simulation_start_timestamp = %s,
            last_growth_update = %s, next_growth_update = %s,
            data_source = %s, is_measured = %s
        WHERE id = 1
        """
    return """
        UPDATE plant_growth
        SET plant_type = ?, current_stage = ?, stage_number = ?,
            growth_percentage = ?, simulated_height_cm = ?, scale_factor = ?,
            simulation_age_seconds = ?, simulation_start_timestamp = ?,
            last_growth_update = ?, next_growth_update = ?,
            data_source = ?, is_measured = ?
        WHERE id = 1
        """


def _growth_update_params(state: dict, pg: bool) -> tuple:
    is_measured_val = bool(state.get("is_measured")) if pg else (1 if state.get("is_measured") else 0)
    return (
        state["plant_type"],
        state["current_stage"],
        state["stage_number"],
        state["growth_percentage"],
        state["simulated_height_cm"],
        state["scale_factor"],
        state["simulation_age_seconds"],
        state["simulation_start_timestamp"],
        state["last_growth_update"],
        state["next_growth_update"],
        state["data_source"],
        is_measured_val,
    )


def _sensor_insert_sql(pg: bool) -> str:
    if pg:
        return """
        INSERT INTO sensor_readings
        (node_id, temperature, humidity, light, soil_moisture, fan_status)
        VALUES (%s, %s, %s, %s, %s, %s)
        """
    return """
        INSERT INTO sensor_readings
        (node_id, temperature, humidity, light, soil_moisture, fan_status)
        VALUES (?, ?, ?, ?, ?, ?)
        """


def _status_upsert_sql(pg: bool) -> str:
    if pg:
        return """
        INSERT INTO system_status (key, value, updated_at)
        VALUES (%s, %s, NOW())
        ON CONFLICT (key) DO UPDATE SET
            value = EXCLUDED.value,
            updated_at = NOW()
        """
    return """
        INSERT INTO system_status (key, value, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = CURRENT_TIMESTAMP
        """


def set_system_metadata(mode: str, data_source: str):
    pg = is_postgres_backend()
    with db_cursor(commit=True) as (_conn, cursor):
        cursor.executemany(_status_upsert_sql(pg), [("mode", mode), ("data_source", data_source)])


def get_system_metadata():
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute("SELECT key, value, updated_at FROM system_status")
        rows = cursor.fetchall()
    return {
        row["key"]: {
            "value": row["value"],
            "updated_at": _normalize_ts_iso(row["updated_at"]),
        }
        for row in rows
    }


def get_plant_growth():
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute("SELECT * FROM plant_growth WHERE id = 1")
        row = cursor.fetchone()
    if not row:
        return None
    return _normalize_growth_row(row)


def save_plant_growth(state: dict):
    pg = is_postgres_backend()
    with db_cursor(commit=True) as (_conn, cursor):
        cursor.execute(_growth_update_sql(pg), _growth_update_params(state, pg))


def reset_plant_growth():
    pg = is_postgres_backend()
    now_utc = datetime.now(timezone.utc)
    initial = compute_growth_state(0.0, now_utc.isoformat(), now_utc)

    with db_cursor(commit=True) as (_conn, cursor):
        cursor.execute("SELECT COALESCE(reset_counter, 0) AS rc FROM plant_growth WHERE id = 1")
        row = cursor.fetchone()
        next_rc = (row["rc"] + 1) if row else 1

        if pg:
            cursor.execute(
                """
                INSERT INTO plant_growth (
                    id, plant_type, current_stage, stage_number, growth_percentage,
                    simulated_height_cm, scale_factor, simulation_age_seconds,
                    simulation_start_timestamp, last_growth_update, next_growth_update,
                    reset_counter, data_source, is_measured
                ) VALUES (1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, FALSE)
                ON CONFLICT (id) DO UPDATE SET
                    plant_type = EXCLUDED.plant_type,
                    current_stage = EXCLUDED.current_stage,
                    stage_number = EXCLUDED.stage_number,
                    growth_percentage = EXCLUDED.growth_percentage,
                    simulated_height_cm = EXCLUDED.simulated_height_cm,
                    scale_factor = EXCLUDED.scale_factor,
                    simulation_age_seconds = EXCLUDED.simulation_age_seconds,
                    simulation_start_timestamp = EXCLUDED.simulation_start_timestamp,
                    last_growth_update = EXCLUDED.last_growth_update,
                    next_growth_update = EXCLUDED.next_growth_update,
                    reset_counter = EXCLUDED.reset_counter,
                    data_source = EXCLUDED.data_source,
                    is_measured = FALSE
                """,
                (
                    initial["plant_type"],
                    initial["current_stage"],
                    initial["stage_number"],
                    initial["growth_percentage"],
                    initial["simulated_height_cm"],
                    initial["scale_factor"],
                    initial["simulation_age_seconds"],
                    initial["simulation_start_timestamp"],
                    initial["last_growth_update"],
                    initial["next_growth_update"],
                    next_rc,
                    initial["data_source"],
                ),
            )
        else:
            cursor.execute(
                """
                INSERT INTO plant_growth (
                    id, plant_type, current_stage, stage_number, growth_percentage,
                    simulated_height_cm, scale_factor, simulation_age_seconds,
                    simulation_start_timestamp, last_growth_update, next_growth_update,
                    reset_counter, data_source, is_measured
                ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                ON CONFLICT(id) DO UPDATE SET
                    plant_type = excluded.plant_type,
                    current_stage = excluded.current_stage,
                    stage_number = excluded.stage_number,
                    growth_percentage = excluded.growth_percentage,
                    simulated_height_cm = excluded.simulated_height_cm,
                    scale_factor = excluded.scale_factor,
                    simulation_age_seconds = excluded.simulation_age_seconds,
                    simulation_start_timestamp = excluded.simulation_start_timestamp,
                    last_growth_update = excluded.last_growth_update,
                    next_growth_update = excluded.next_growth_update,
                    reset_counter = excluded.reset_counter,
                    data_source = excluded.data_source,
                    is_measured = 0
                """,
                (
                    initial["plant_type"],
                    initial["current_stage"],
                    initial["stage_number"],
                    initial["growth_percentage"],
                    initial["simulated_height_cm"],
                    initial["scale_factor"],
                    initial["simulation_age_seconds"],
                    initial["simulation_start_timestamp"],
                    initial["last_growth_update"],
                    initial["next_growth_update"],
                    next_rc,
                    initial["data_source"],
                ),
            )

    return get_plant_growth()


def insert_sensor_data(data, strict_fields: bool = False):
    clean = validate_sensor_payload(data, strict_fields=strict_fields)
    pg = is_postgres_backend()
    with db_cursor(commit=True) as (_conn, cursor):
        cursor.execute(
            _sensor_insert_sql(pg),
            (
                clean["node_id"],
                clean["temperature"],
                clean["humidity"],
                clean["light"],
                clean["soil_moisture"],
                clean["fan_status"],
            ),
        )


def persist_simulation_tick(growth_state: dict, sensor_data: dict, mode: str, data_source: str):
    """Persists plant growth, sensor reading, and metadata in ONE atomic pooled transaction."""
    clean = validate_sensor_payload(sensor_data, strict_fields=False)
    pg = is_postgres_backend()
    with db_cursor(commit=True) as (_conn, cursor):
        cursor.execute(_growth_update_sql(pg), _growth_update_params(growth_state, pg))
        cursor.execute(
            _sensor_insert_sql(pg),
            (
                clean["node_id"],
                clean["temperature"],
                clean["humidity"],
                clean["light"],
                clean["soil_moisture"],
                clean["fan_status"],
            ),
        )
        cursor.executemany(_status_upsert_sql(pg), [("mode", mode), ("data_source", data_source)])


def get_sensor_data():
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute("SELECT * FROM sensor_readings ORDER BY id DESC")
        return cursor.fetchall()


def get_latest_sensor_reading():
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute("""
            SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
            FROM sensor_readings
            ORDER BY id DESC
            LIMIT 1
        """)
        row = cursor.fetchone()
    return _normalize_sensor_row(row) if row else None


def get_recent_sensor_readings(limit: int = 50):
    safe_limit = max(1, min(int(limit), 500))
    pg = is_postgres_backend()
    sql = (
        """
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT %s
        """
        if pg
        else """
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT ?
        """
    )
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute(sql, (safe_limit,))
        rows = cursor.fetchall()
    return [_normalize_sensor_row(r) for r in rows]


def get_telemetry_snapshot(history_limit: int = 0) -> dict:
    """Fetches latest reading, plant growth, metadata, and optional history using ONE connection."""
    pg = is_postgres_backend()
    safe_limit = max(0, min(int(history_limit), 500))
    history_sql = (
        """
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT %s
        """
        if pg
        else """
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT ?
        """
    )

    with db_cursor(commit=False) as (_conn, cursor):
        if safe_limit > 0:
            cursor.execute(history_sql, (safe_limit,))
            readings = [_normalize_sensor_row(r) for r in cursor.fetchall()]
            latest = readings[0] if readings else None
        else:
            cursor.execute("""
                SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
                FROM sensor_readings
                ORDER BY id DESC
                LIMIT 1
            """)
            latest_row = cursor.fetchone()
            latest = _normalize_sensor_row(latest_row) if latest_row else None
            readings = []

        cursor.execute("SELECT * FROM plant_growth WHERE id = 1")
        growth_row = cursor.fetchone()
        growth = _normalize_growth_row(growth_row) if growth_row else None

        cursor.execute("SELECT key, value, updated_at FROM system_status")
        meta = {
            row["key"]: {
                "value": row["value"],
                "updated_at": _normalize_ts_iso(row["updated_at"]),
            }
            for row in cursor.fetchall()
        }

    return {
        "latest": latest,
        "readings": readings,
        "growth": growth,
        "meta": meta,
    }


def prune_sensor_history(
    max_rows: int | None = None,
    retention_hours: float | None = None,
) -> int:
    """Prunes older sensor_readings rows safely according to retention settings."""
    if max_rows is None:
        max_rows = int(os.environ.get("SMARTPOLY_MAX_SENSOR_ROWS", "10000"))
    if retention_hours is None:
        retention_hours = float(os.environ.get("SMARTPOLY_RETENTION_HOURS", "0"))

    safe_max_rows = max(0, int(max_rows))
    safe_hours = max(0.0, float(retention_hours))
    if safe_max_rows == 0 and safe_hours == 0.0:
        return 0

    pg = is_postgres_backend()
    deleted = 0
    with db_cursor(commit=True) as (_conn, cursor):
        if safe_hours > 0.0:
            cutoff_dt = datetime.now(timezone.utc) - timedelta(hours=safe_hours)
            if pg:
                cursor.execute("DELETE FROM sensor_readings WHERE timestamp < %s", (cutoff_dt,))
            else:
                cutoff_str = cutoff_dt.strftime("%Y-%m-%d %H:%M:%S")
                cursor.execute("DELETE FROM sensor_readings WHERE timestamp < ?", (cutoff_str,))
            deleted += max(0, cursor.rowcount or 0)

        if safe_max_rows > 0:
            if pg:
                cursor.execute(
                    """
                    DELETE FROM sensor_readings
                    WHERE id NOT IN (
                        SELECT id FROM sensor_readings ORDER BY id DESC LIMIT %s
                    )
                    """,
                    (safe_max_rows,),
                )
            else:
                cursor.execute(
                    """
                    DELETE FROM sensor_readings
                    WHERE id NOT IN (
                        SELECT id FROM sensor_readings ORDER BY id DESC LIMIT ?
                    )
                    """,
                    (safe_max_rows,),
                )
            deleted += max(0, cursor.rowcount or 0)

    return deleted


def insert_fan_prediction_record(record: dict) -> bool:
    """
    Persists one prediction record to fan_prediction_history, avoiding consecutive
    identical duplicate rows. Returns True if inserted, False if deduplicated.
    """
    pg = is_postgres_backend()
    node_id = str(record.get("node_id") or "ZONE_01").strip()[:32] or "ZONE_01"
    if not NODE_ID_PATTERN.match(node_id):
        raise ValueError("Invalid node_id format.")

    temp = round(float(record["temperature"]), 2)
    hum = round(float(record["humidity"]), 2)
    soil = round(float(record["soil_moisture"]), 2)
    lux = round(float(record["light_intensity"]), 1)
    pred = str(record["predicted_fan_status"]).strip().upper()
    actual = str(record.get("actual_fan_status") or "UNKNOWN").strip().upper()
    version = str(record["model_version"]).strip()[:32]
    dataset_type = str(record["dataset_type"]).strip()[:64]
    conf = (
        None
        if record.get("prediction_confidence") is None
        else round(float(record["prediction_confidence"]), 4)
    )

    with db_cursor(commit=True) as (_conn, cursor):
        cursor.execute(
            """
            SELECT node_id, temperature, humidity, soil_moisture, light_intensity,
                   predicted_fan_status, actual_fan_status, model_version
            FROM fan_prediction_history
            ORDER BY id DESC
            LIMIT 1
            """
        )
        last = cursor.fetchone()
        if last is not None:
            last_d = dict(last)
            if (
                last_d.get("node_id") == node_id
                and round(float(last_d.get("temperature", -999)), 2) == temp
                and round(float(last_d.get("humidity", -999)), 2) == hum
                and round(float(last_d.get("soil_moisture", -999)), 2) == soil
                and round(float(last_d.get("light_intensity", -999)), 1) == lux
                and str(last_d.get("predicted_fan_status", "")).upper() == pred
                and str(last_d.get("actual_fan_status", "")).upper() == actual
                and str(last_d.get("model_version", "")) == version
            ):
                return False

        insert_sql = (
            """
            INSERT INTO fan_prediction_history (
                node_id, temperature, humidity, soil_moisture, light_intensity,
                predicted_fan_status, actual_fan_status, model_version, dataset_type, prediction_confidence
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            if pg
            else """
            INSERT INTO fan_prediction_history (
                node_id, temperature, humidity, soil_moisture, light_intensity,
                predicted_fan_status, actual_fan_status, model_version, dataset_type, prediction_confidence
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """
        )
        cursor.execute(
            insert_sql,
            (node_id, temp, hum, soil, lux, pred, actual, version, dataset_type, conf),
        )
    return True


def get_recent_fan_predictions(limit: int = 20) -> list[dict]:
    """Returns newest stored fan_prediction_history records cleanly normalized."""
    safe_limit = max(1, min(int(limit), 200))
    pg = is_postgres_backend()
    sql = (
        """
        SELECT id, node_id, timestamp, temperature, humidity, soil_moisture, light_intensity,
               predicted_fan_status, actual_fan_status, model_version, dataset_type, prediction_confidence
        FROM fan_prediction_history
        ORDER BY id DESC
        LIMIT %s
        """
        if pg
        else """
        SELECT id, node_id, timestamp, temperature, humidity, soil_moisture, light_intensity,
               predicted_fan_status, actual_fan_status, model_version, dataset_type, prediction_confidence
        FROM fan_prediction_history
        ORDER BY id DESC
        LIMIT ?
        """
    )
    with db_cursor(commit=False) as (_conn, cursor):
        cursor.execute(sql, (safe_limit,))
        rows = cursor.fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["timestamp"] = _normalize_ts_iso(d.get("timestamp"))
        out.append(d)
    return out


def backup_database(backup_dir: Path | str | None = None, retain: int = 14) -> Path:
    """Creates a consistent online SQLite snapshot and prunes backups older than `retain`."""
    if is_postgres_backend():
        raise RuntimeError(
            "backup_database() applies to local SQLite only; use Supabase automated backups or pg_dump for PostgreSQL."
        )

    target_dir = Path(
        backup_dir
        or os.environ.get("SMARTPOLY_BACKUP_DIR")
        or (DB_NAME.parent / "backups")
    ).expanduser().resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = target_dir / f"{DB_NAME.stem}-{timestamp}.db"

    src_conn = get_connection()
    dst_conn = sqlite3.connect(backup_path, timeout=15.0)
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    if os.name == "posix" and backup_path.exists():
        os.chmod(backup_path, 0o600)

    safe_retain = max(1, int(retain))
    existing = sorted(target_dir.glob(f"{DB_NAME.stem}-*.db"), reverse=True)
    for stale in existing[safe_retain:]:
        stale.unlink(missing_ok=True)

    return backup_path


if __name__ == "__main__":
    create_table()
