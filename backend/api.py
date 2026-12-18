import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import hmac
import ipaddress
import logging
import os
from pathlib import Path
import sys
import threading
import time
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent))
_ML_DIR = Path(__file__).resolve().parent.parent / "ml"
if _ML_DIR.is_dir() and str(_ML_DIR) not in sys.path:
    sys.path.append(str(_ML_DIR))

try:
    from research_advisory import evaluate_crop_research_advisory
except ImportError:
    evaluate_crop_research_advisory = None

from database import (
    PoolError,
    assert_production_database_configured,
    close_db_pool,
    create_table,
    get_db_backend,
    get_plant_growth,
    get_system_metadata,
    get_telemetry_snapshot,
    reset_plant_growth,
)
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, GROWTH_STAGES
from simulation_runner import SIMULATION_INTERVAL_SECONDS, SimulationEngine

logger = logging.getLogger("smartpoly.api")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

SMARTPOLY_ENV = os.environ.get("SMARTPOLY_ENV", "development").strip().lower()
IS_PRODUCTION = SMARTPOLY_ENV in ("prod", "production")
ADMIN_TOKEN = os.environ.get("SMARTPOLY_ADMIN_TOKEN", "").strip()
TRUST_PROXY = os.environ.get("SMARTPOLY_TRUST_PROXY", "false").strip().lower() == "true"
ALLOW_HTTP_ORIGINS = os.environ.get("SMARTPOLY_ALLOW_HTTP_ORIGINS", "false").strip().lower() == "true"

_SIM_ENV_SETTING = os.environ.get("SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR", "").strip().lower()
BACKGROUND_SIMULATOR_ENABLED = (
    _SIM_ENV_SETTING == "true" if _SIM_ENV_SETTING in ("true", "false") else IS_PRODUCTION
)

_SIMULATOR_LOOP_LOCK = threading.Lock()
_SIMULATOR_ACTIVE = False

MAX_REQUEST_BODY_BYTES = 4096
READ_RATE_LIMIT_PER_MIN = max(30, int(os.environ.get("SMARTPOLY_READ_RATE_LIMIT", "240")))
WRITE_RATE_LIMIT_PER_MIN = max(1, int(os.environ.get("SMARTPOLY_WRITE_RATE_LIMIT", "5")))
AUTH_FAIL_LIMIT_PER_5MIN = 10
AUTH_LOCKOUT_SECONDS = 300


def _resolve_allowed_origins() -> list[str]:
    dev_defaults = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]
    raw = os.environ.get("SMARTPOLY_ALLOWED_ORIGINS", "").strip()
    if not raw:
        return [] if IS_PRODUCTION else dev_defaults

    origins: list[str] = []
    for candidate in raw.split(","):
        origin = candidate.strip().strip("\"'").rstrip("/")
        if not origin or origin == "*":
            continue
        parsed = urlsplit(origin)
        scheme = (parsed.scheme or "").lower()
        netloc = (parsed.netloc or "").lower()
        if not netloc:
            continue
        normalized = f"{scheme}://{netloc}"
        if scheme == "https" or ((not IS_PRODUCTION or ALLOW_HTTP_ORIGINS) and scheme == "http"):
            if normalized not in origins:
                origins.append(normalized)
    return origins


class SlidingWindowLimiter:
    """Thread-safe per-IP sliding-window rate limiter with bounded bucket pruning."""

    def __init__(self, max_Tracked_ips: int = 4096):
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lockouts: dict[str, float] = {}
        self._max_ips = max_Tracked_ips

    def _prune_unlocked(self, now: float, oldest_window: float = 300.0):
        if len(self._buckets) > self._max_ips:
            stale_keys = [
                k for k, dq in self._buckets.items() if not dq or (now - dq[-1]) > oldest_window
            ]
            for k in stale_keys:
                self._buckets.pop(k, None)
        expired_locks = [k for k, until in self._lockouts.items() if now >= until]
        for k in expired_locks:
            self._lockouts.pop(k, None)

    def check_hit(self, key: str, limit: int, window_seconds: float) -> tuple[bool, int]:
        now = time.monotonic()
        with self._lock:
            self._prune_unlocked(now)
            lock_until = self._lockouts.get(key)
            if lock_until and now < lock_until:
                return False, max(1, int(lock_until - now))

            dq = self._buckets[key]
            cutoff = now - window_seconds
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = max(1, int(window_seconds - (now - dq[0])))
                return False, retry_after
            dq.append(now)
            return True, 0

    def record_auth_failure(self, ip: str) -> bool:
        allowed, _ = self.check_hit(f"authfail:{ip}", AUTH_FAIL_LIMIT_PER_5MIN, AUTH_LOCKOUT_SECONDS)
        if not allowed:
            with self._lock:
                self._lockouts[f"write:{ip}"] = time.monotonic() + AUTH_LOCKOUT_SECONDS
        return allowed


_rate_limiter = SlidingWindowLimiter()


def _extract_client_ip(request: Request) -> str:
    if TRUST_PROXY:
        forwarded_for = request.headers.get("x-forwarded-for", "")
        if forwarded_for:
            first_hop = forwarded_for.split(",")[0].strip()
            try:
                return str(ipaddress.ip_address(first_hop))
            except ValueError:
                pass
    return request.client.host if request.client else "unknown"


def _is_loopback_ip(ip_str: str) -> bool:
    try:
        return ipaddress.ip_address(ip_str).is_loopback
    except ValueError:
        return ip_str in ("localhost", "testclient")


async def _background_simulator_loop(stop_event: asyncio.Event):
    engine = SimulationEngine(source_label="sensor_simulator.py -> api.py (managed)")
    try:
        await asyncio.to_thread(engine.initialize_from_db)
        logger.info("Managed background simulator started (interval=%.1fs).", SIMULATION_INTERVAL_SECONDS)
        while not stop_event.is_set():
            try:
                await asyncio.to_thread(engine.step)
            except Exception as exc:
                logger.warning("Background simulator tick failed (%s); retrying.", type(exc).__name__)
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=SIMULATION_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                continue
    except asyncio.CancelledError:
        pass
    finally:
        logger.info("Managed background simulator stopped cleanly.")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _SIMULATOR_ACTIVE
    assert_production_database_configured()
    create_table()
    if IS_PRODUCTION and len(ADMIN_TOKEN) < 24:
        logger.warning(
            "SMARTPOLY_ENV=production without a strong SMARTPOLY_ADMIN_TOKEN (>=24 chars). "
            "Admin reset endpoint will remain disabled (fail-closed)."
        )
    resolved_origins = _resolve_allowed_origins()
    if IS_PRODUCTION and not resolved_origins:
        logger.warning("SMARTPOLY_ALLOWED_ORIGINS resolved to empty list; cross-origin browser requests will fail CORS.")
    else:
        logger.info("Configured CORS origins (%d): %s", len(resolved_origins), ", ".join(resolved_origins))

    stop_event = None
    sim_task = None
    started_here = False
    if BACKGROUND_SIMULATOR_ENABLED:
        with _SIMULATOR_LOOP_LOCK:
            if not _SIMULATOR_ACTIVE:
                _SIMULATOR_ACTIVE = True
                started_here = True
        if started_here:
            stop_event = asyncio.Event()
            sim_task = asyncio.create_task(_background_simulator_loop(stop_event))
            _app.state.simulator_stop_event = stop_event
            _app.state.simulator_task = sim_task
        else:
            logger.warning("Background simulator already active; skipping duplicate loop startup.")

    try:
        yield
    finally:
        if started_here:
            if stop_event is not None:
                stop_event.set()
            if sim_task is not None:
                try:
                    await sim_task
                except asyncio.CancelledError:
                    pass
            with _SIMULATOR_LOOP_LOCK:
                _SIMULATOR_ACTIVE = False
            _app.state.simulator_task = None
            _app.state.simulator_stop_event = None
        close_db_pool()


app = FastAPI(
    title="SMARTPOLY Digital Twin API",
    version="1.2.0",
    lifespan=lifespan,
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Let outer CORSMiddleware handle CORS preflight without consuming rate-limit budget
    if request.method == "OPTIONS":
        return await call_next(request)

    client_ip = _extract_client_ip(request)
    is_write = request.method not in ("GET", "HEAD", "OPTIONS")

    # Enforce request size limit before reading body
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_REQUEST_BODY_BYTES:
                return JSONResponse(status_code=413, content={"detail": "Request payload too large."})
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})

    if is_write:
        body = await request.body()
        if len(body) > MAX_REQUEST_BODY_BYTES:
            return JSONResponse(status_code=413, content={"detail": "Request payload too large."})
        allowed, retry_after = _rate_limiter.check_hit(f"write:{client_ip}", WRITE_RATE_LIMIT_PER_MIN, 60.0)
    else:
        allowed, retry_after = _rate_limiter.check_hit(f"read:{client_ip}", READ_RATE_LIMIT_PER_MIN, 60.0)

    if not allowed:
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": str(retry_after)},
            content={"detail": "Rate limit exceeded. Please retry later."},
        )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cache-Control"] = "no-store"

    is_dev_docs = not IS_PRODUCTION and request.url.path in ("/docs", "/redoc", "/openapi.json")
    if not is_dev_docs:
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if IS_PRODUCTION:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

    return response


# Register CORSMiddleware AFTER security_and_rate_limit_middleware so it runs OUTERMOST
# (guaranteeing ACAO headers on 200, 4xx/429 rate-limit, and OPTIONS preflight responses).
app.add_middleware(
    CORSMiddleware,
    allow_origins=_resolve_allowed_origins(),
    allow_origin_regex=os.environ.get("SMARTPOLY_ALLOWED_ORIGIN_REGEX", "").strip() or None,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Admin-Token"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException):
    detail = exc.detail if isinstance(exc.detail, str) and exc.status_code < 500 else "Request could not be processed."
    return JSONResponse(status_code=exc.status_code, content={"detail": detail})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, _exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": "Invalid request parameters."})


@app.exception_handler(PoolError)
async def pool_exhausted_handler(_request: Request, _exc: PoolError):
    logger.warning("Returning HTTP 503 due to exhausted database connection pool.")
    return JSONResponse(status_code=503, content={"detail": "Database temporarily busy. Please retry."})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception):
    logger.error("Unhandled API error: %s", type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})


def _reset_requires_auth() -> bool:
    return IS_PRODUCTION or bool(ADMIN_TOKEN)


async def require_admin_access(
    request: Request,
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
):
    client_ip = _extract_client_ip(request)

    if IS_PRODUCTION:
        if not ADMIN_TOKEN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Simulation reset is disabled in production.",
            )
    elif not ADMIN_TOKEN:
        # Local development convenience: allow localhost callers when no admin token is set
        if not _is_loopback_ip(client_ip):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin authentication required for non-local requests.",
            )
        return

    provided = (x_admin_token or "").strip()
    if not provided or not hmac.compare_digest(provided.encode("utf-8"), ADMIN_TOKEN.encode("utf-8")):
        _rate_limiter.record_auth_failure(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing admin credentials.",
        )


def _parse_utc(ts_value) -> datetime | None:
    if ts_value is None:
        return None
    if isinstance(ts_value, datetime):
        dt = ts_value if ts_value.tzinfo is not None else ts_value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    if not isinstance(ts_value, str):
        return None
    try:
        dt = datetime.fromisoformat(ts_value.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _format_reading(row: dict, mode: str, data_source: str, fan_control_active: bool) -> dict:
    ts_dt = _parse_utc(row.get("timestamp"))
    return {
        "id": row["id"],
        "node_id": row["node_id"],
        "temperature": row["temperature"],
        "humidity": row["humidity"],
        "light_intensity": row["light"],
        "soil_moisture": row["soil_moisture"],
        "fan_status": row["fan_status"],
        "fan_control_active": fan_control_active,
        "timestamp": ts_dt.isoformat() if ts_dt else row.get("timestamp"),
        "mode": mode,
        "data_source": data_source,
    }


def _resolve_source_info(latest_row: dict | None, growth_row: dict | None, meta: dict | None = None):
    if meta is None:
        meta = get_system_metadata()
    mode = meta.get("mode", {}).get("value", "SIMULATION")
    data_source = meta.get("data_source", {}).get("value", "sensor_simulator.py -> receiver.py")

    now_utc = datetime.now(timezone.utc)
    ts_dt = _parse_utc(latest_row.get("timestamp")) if latest_row else None
    age_seconds = round(max(0.0, (now_utc - ts_dt).total_seconds()), 2) if ts_dt else None

    if mode == "HARDWARE":
        simulation_status = "INACTIVE"
        fan_control_active = True
    elif age_seconds is not None and age_seconds <= 8.0:
        simulation_status = "RUNNING"
        sim_age = float(growth_row.get("simulation_age_seconds", 0.0)) if growth_row else 0.0
        fan_control_active = sim_age >= FAN_ACTIVATION_DELAY_SECONDS
    elif latest_row is None:
        simulation_status = "WAITING_FOR_DATA"
        fan_control_active = False
    else:
        simulation_status = "STALE"
        fan_control_active = False

    return mode, data_source, simulation_status, ts_dt, age_seconds, fan_control_active


def _format_growth(row: dict) -> dict:
    age = float(row.get("simulation_age_seconds", 0.0))
    stage_num = int(row.get("stage_number", 1))
    stage_cfg = GROWTH_STAGES[min(max(stage_num - 1, 0), len(GROWTH_STAGES) - 1)]
    next_countdown = (
        round(max(0.0, stage_cfg["max_age"] - age), 1) if stage_num < len(GROWTH_STAGES) else 0.0
    )

    return {
        "plant_type": row["plant_type"],
        "current_stage": row["current_stage"],
        "stage_number": stage_num,
        "growth_percentage": row["growth_percentage"],
        "simulated_height_cm": row["simulated_height_cm"],
        "scale_factor": row["scale_factor"],
        "simulation_age_seconds": row["simulation_age_seconds"],
        "simulation_start_timestamp": row["simulation_start_timestamp"],
        "last_growth_update": row["last_growth_update"],
        "next_growth_update": row["next_growth_update"],
        "next_stage_countdown_seconds": next_countdown,
        "fan_control_active": age >= FAN_ACTIVATION_DELAY_SECONDS,
        "data_source": row["data_source"],
        "is_measured": bool(row.get("is_measured", False)),
    }


@app.get("/api/sensors/latest")
def read_latest_sensor():
    snap = get_telemetry_snapshot(history_limit=0)
    latest = snap["latest"]
    if not latest:
        raise HTTPException(status_code=503, detail="No sensor readings available in database yet.")
    mode, data_source, _, _, _, fan_control_active = _resolve_source_info(
        latest, snap["growth"], meta=snap["meta"]
    )
    return _format_reading(latest, mode, data_source, fan_control_active)


@app.get("/api/sensors/history")
def read_sensor_history(limit: int = Query(default=50, ge=1, le=500)):
    snap = get_telemetry_snapshot(history_limit=limit)
    rows = snap["readings"]
    latest = snap["latest"]
    mode, data_source, _, _, _, fan_control_active = _resolve_source_info(
        latest, snap["growth"], meta=snap["meta"]
    )
    return {
        "count": len(rows),
        "mode": mode,
        "data_source": data_source,
        "readings": [_format_reading(r, mode, data_source, fan_control_active) for r in rows],
    }


@app.get("/api/system/status")
def read_system_status():
    snap = get_telemetry_snapshot(history_limit=0)
    latest = snap["latest"]
    mode, data_source, simulation_status, ts_dt, age_seconds, fan_control_active = _resolve_source_info(
        latest, snap["growth"], meta=snap["meta"]
    )
    return {
        "simulation_status": simulation_status,
        "mode": mode,
        "data_source": data_source,
        "last_update": ts_dt.isoformat() if ts_dt else None,
        "fan_status": latest["fan_status"] if latest else "OFF",
        "fan_control_active": fan_control_active,
        "age_seconds": age_seconds,
        "reset_requires_auth": _reset_requires_auth(),
        "database_backend": get_db_backend(),
    }


@app.get("/api/plant/growth")
def read_plant_growth():
    growth = get_plant_growth()
    if not growth:
        raise HTTPException(status_code=503, detail="Plant growth state not initialized.")
    return _format_growth(growth)


def _read_crop_advisory(crop: str):
    if evaluate_crop_research_advisory is None:
        raise HTTPException(status_code=503, detail="Crop research advisory module is unavailable.")
    snap = get_telemetry_snapshot(history_limit=2)
    latest = snap["latest"]
    if not latest:
        raise HTTPException(status_code=503, detail="No sensor readings available in database yet.")
    mode, data_source, _, ts_dt, _, _ = _resolve_source_info(
        latest, snap["growth"], meta=snap["meta"]
    )
    readings = snap.get("readings") or []
    prev_fan = readings[1].get("fan_status") if len(readings) > 1 else latest.get("fan_status", "OFF")
    growth_stage = int(snap["growth"]["stage_number"]) if snap.get("growth") else None
    light_val = latest.get("light")

    return evaluate_crop_research_advisory(
        crop=crop,
        temperature_c=latest.get("temperature"),
        humidity_pct=latest.get("humidity"),
        soil_moisture_pct=latest.get("soil_moisture"),
        soil_calibration_profile=None,
        light_intensity_lux=light_val,
        bh1750_attached=False if light_val is None else None,
        fan_status=latest.get("fan_status"),
        prev_fan_status=str(prev_fan or "OFF"),
        mode=mode,
        data_source=data_source,
        growth_stage=growth_stage,
        timestamp=ts_dt.isoformat() if ts_dt else latest.get("timestamp"),
    )


@app.get("/api/advisory/tulsi")
def read_tulsi_research_advisory():
    """Optional read-only Tulsi stress advisory over current telemetry (no synthetic ML)."""
    return _read_crop_advisory("tulsi")


@app.get("/api/advisory/rose")
def read_rose_research_advisory():
    """Optional read-only Rose stress advisory over current telemetry (no synthetic ML)."""
    return _read_crop_advisory("rose")


@app.post("/api/plant/growth/reset", dependencies=[Depends(require_admin_access)])
async def trigger_plant_growth_reset(request: Request):
    # Reject unexpected body payloads cleanly
    raw_body = await request.body()
    if raw_body.strip():
        raise HTTPException(status_code=400, detail="Unexpected request body for reset operation.")
    reset_state = reset_plant_growth()
    return _format_growth(reset_state)
