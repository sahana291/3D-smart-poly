import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import hmac
import ipaddress
import json
import logging
import os
from pathlib import Path
import sys
import threading
import time
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request as UrlRequest, urlopen

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

_BACKEND_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _BACKEND_DIR.parent
sys.path.insert(0, str(_BACKEND_DIR))
if str(_REPO_ROOT) not in sys.path:
    sys.path.append(str(_REPO_ROOT))
_ML_DIR = _REPO_ROOT / "ml"
if _ML_DIR.is_dir() and str(_ML_DIR) not in sys.path:
    sys.path.append(str(_ML_DIR))

try:
    from research_advisory import evaluate_crop_research_advisory
except ImportError:
    evaluate_crop_research_advisory = None

try:
    from ml.fan_control.predict import predict_fan_state
except ImportError:
    predict_fan_state = None

from database import (
    PoolError,
    assert_production_database_configured,
    close_db_pool,
    create_table,
    get_db_backend,
    get_plant_growth,
    get_recent_fan_predictions,
    get_system_metadata,
    get_telemetry_snapshot,
    insert_fan_prediction_record,
    insert_sensor_data,
    reset_plant_growth,
    set_system_metadata,
)
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, GROWTH_STAGES
from simulation_runner import SIMULATION_INTERVAL_SECONDS, SimulationEngine
from smartpoly_assistant import generate_assistant_response

logger = logging.getLogger("smartpoly.api")
if not logger.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def _read_optional_secret(key: str) -> str:
    """Read setting from process env first, falling back to local .env if present."""
    direct = os.environ.get(key, "").strip()
    if direct:
        return direct
    env_file = _REPO_ROOT / ".env"
    if not env_file.is_file():
        return ""
    try:
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == key:
                return v.strip().strip("\"'")
    except OSError:
        return ""
    return ""


SMARTPOLY_ENV = os.environ.get("SMARTPOLY_ENV", "development").strip().lower()
IS_PRODUCTION = SMARTPOLY_ENV in ("prod", "production")
ADMIN_TOKEN = os.environ.get("SMARTPOLY_ADMIN_TOKEN", "").strip()
DEVICE_TOKEN = os.environ.get("SMARTPOLY_DEVICE_TOKEN", "").strip()
TRUST_PROXY = os.environ.get("SMARTPOLY_TRUST_PROXY", "false").strip().lower() == "true"
ALLOW_HTTP_ORIGINS = os.environ.get("SMARTPOLY_ALLOW_HTTP_ORIGINS", "false").strip().lower() == "true"

_SIM_ENV_SETTING = _read_optional_secret("SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR").lower()
BACKGROUND_SIMULATOR_ENABLED = (
    _SIM_ENV_SETTING == "true" if _SIM_ENV_SETTING in ("true", "false") else IS_PRODUCTION
)

_SIMULATOR_LOOP_LOCK = threading.Lock()
_SIMULATOR_ACTIVE = False

MAX_REQUEST_BODY_BYTES = 4096
CHAT_MAX_REQUEST_BODY_BYTES = 12288
READ_RATE_LIMIT_PER_MIN = max(30, int(os.environ.get("SMARTPOLY_READ_RATE_LIMIT", "240")))
WRITE_RATE_LIMIT_PER_MIN = max(1, int(os.environ.get("SMARTPOLY_WRITE_RATE_LIMIT", "5")))
CHAT_RATE_LIMIT_PER_MIN = max(10, int(os.environ.get("SMARTPOLY_CHAT_RATE_LIMIT", "30")))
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
    is_chat_route = request.url.path == "/api/assistant/chat"
    max_body_bytes = CHAT_MAX_REQUEST_BODY_BYTES if is_chat_route else MAX_REQUEST_BODY_BYTES

    # Enforce request size limit before reading body
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > max_body_bytes:
                return JSONResponse(status_code=413, content={"detail": "Request payload too large."})
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})

    if is_write:
        body = await request.body()
        if len(body) > max_body_bytes:
            return JSONResponse(status_code=413, content={"detail": "Request payload too large."})
        if is_chat_route:
            allowed, retry_after = _rate_limiter.check_hit(f"chat:{client_ip}", CHAT_RATE_LIMIT_PER_MIN, 60.0)
        else:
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
    allow_headers=["Content-Type", "X-Admin-Token", "X-Device-Token"],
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


async def require_device_access(
    request: Request,
    x_device_token: str | None = Header(default=None, alias="X-Device-Token"),
):
    client_ip = _extract_client_ip(request)
    if IS_PRODUCTION and not DEVICE_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hardware telemetry endpoint is disabled without device token.",
        )
    if not DEVICE_TOKEN:
        if not _is_loopback_ip(client_ip):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Device authentication required for non-local hardware requests.",
            )
        return
    provided = (x_device_token or "").strip()
    if not provided or not hmac.compare_digest(provided.encode("utf-8"), DEVICE_TOKEN.encode("utf-8")):
        _rate_limiter.record_auth_failure(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing device credentials.",
        )


class FanPredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    temperature: float | None = Field(default=None)
    humidity: float | None = Field(default=None)
    soil_moisture: float | None = Field(default=None)
    light_intensity: float | None = Field(default=None)
    node_id: str = Field(default="ZONE_01", max_length=32)


class HardwareTelemetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    node_id: str = Field(default="ESP8266_01", max_length=32)
    temperature: float
    humidity: float
    soil_moisture: float
    light_intensity: float
    actual_fan_status: str = Field(default="OFF", max_length=8)


class AssistantHistoryTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=1500)


class AssistantChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=600)
    history: list[AssistantHistoryTurn] = Field(default_factory=list, max_length=10)
    preferred_language: Literal["auto", "en", "ta"] = Field(default="auto")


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


_WMO_WEATHER_LABELS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    95: "Thunderstorm",
}


_MET_SYMBOL_LABELS = {
    "clearsky": "Clear sky",
    "fair": "Mostly clear",
    "partlycloudy": "Partly cloudy",
    "cloudy": "Cloudy",
    "fog": "Fog",
    "lightrain": "Light rain",
    "rain": "Moderate rain",
    "heavyrain": "Heavy rain",
    "lightrainshowers": "Light rain showers",
    "rainshowers": "Rain showers",
    "heavyrainshowers": "Heavy rain showers",
    "rainandthunder": "Thunderstorm",
    "heavyrainandthunder": "Heavy thunderstorm",
}

_WEATHER_CACHE: dict[tuple[str, str], tuple[float, dict]] = {}
_WEATHER_CACHE_TTL_SEC = 600.0
_WEATHER_STALE_MAX_SEC = 3600.0


def _is_finite_number(val: object) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def _describe_network_error(exc: Exception) -> str:
    """Summarize HTTP or transport errors safely without exposing URLs or credentials."""
    if isinstance(exc, HTTPError):
        return f"HTTPError(status={exc.code})"
    if isinstance(exc, URLError):
        reason = exc.reason
        if isinstance(reason, str):
            safe_reason = reason.split("?", 1)[0][:80]
            return f"URLError({safe_reason})"
        return f"URLError({type(reason).__name__})"
    return type(exc).__name__


def _format_met_symbol(symbol_code: object) -> str:
    if not isinstance(symbol_code, str) or not symbol_code.strip():
        return "Live Ambient"
    base = symbol_code.strip().lower().split("_", 1)[0]
    return _MET_SYMBOL_LABELS.get(base, base.replace("_", " ").capitalize())


def _fetch_open_meteo_weather(
    resolved_lat: str, resolved_lon: str, safe_location: str
) -> tuple[dict | None, str]:
    """Fetch live weather from Open-Meteo and normalize into SMARTPOLY schema."""
    om_params = urlencode(
        {
            "latitude": resolved_lat,
            "longitude": resolved_lon,
            "current": "temperature_2m,relative_humidity_2m,rain,precipitation,weather_code",
            "hourly": "temperature_2m,relative_humidity_2m,precipitation_probability",
            "timezone": "auto",
            "forecast_days": "1",
        }
    )
    om_url = f"https://api.open-meteo.com/v1/forecast?{om_params}"
    last_reason = "unknown"

    for attempt_timeout in (8.0, 10.0):
        try:
            om_data = _urlopen_json(om_url, timeout=attempt_timeout)
        except HTTPError as exc:
            last_reason = _describe_network_error(exc)
            # Immediate client/rate-limit rejection on shared IP should fail fast to secondary provider
            if exc.code in (400, 401, 403, 404, 429):
                break
            continue
        except (URLError, TimeoutError, ValueError, KeyError, OSError) as exc:
            last_reason = _describe_network_error(exc)
            continue

        if not isinstance(om_data, dict):
            last_reason = "invalid JSON payload"
            continue
        cur = om_data.get("current")
        if not isinstance(cur, dict) or not _is_finite_number(cur.get("temperature_2m")):
            last_reason = "incomplete current block"
            continue

        hourly = om_data.get("hourly") if isinstance(om_data.get("hourly"), dict) else {}
        times = hourly.get("time") if isinstance(hourly.get("time"), list) else []
        temps = hourly.get("temperature_2m") if isinstance(hourly.get("temperature_2m"), list) else []
        hums = hourly.get("relative_humidity_2m") if isinstance(hourly.get("relative_humidity_2m"), list) else []
        rains = hourly.get("precipitation_probability") if isinstance(hourly.get("precipitation_probability"), list) else []

        cur_hour_prefix = str(cur.get("time") or "")[:13]
        hour_idx = 0
        if cur_hour_prefix and times:
            for idx, ts_val in enumerate(times):
                if isinstance(ts_val, str) and ts_val.startswith(cur_hour_prefix):
                    hour_idx = idx
                    break

        fc_list = []
        for idx in range(hour_idx, min(len(times), hour_idx + 5)):
            fc_list.append(
                {
                    "time": times[idx][-5:] if isinstance(times[idx], str) else str(idx),
                    "temp_c": temps[idx] if idx < len(temps) and _is_finite_number(temps[idx]) else None,
                    "humidity_pct": hums[idx] if idx < len(hums) and _is_finite_number(hums[idx]) else None,
                    "rain_probability_pct": rains[idx] if idx < len(rains) and _is_finite_number(rains[idx]) else None,
                    "condition": "Forecast",
                }
            )

        wmo_code = cur.get("weather_code")
        condition_label = _WMO_WEATHER_LABELS.get(wmo_code, "Live Ambient")
        rain_prob_now = (
            rains[hour_idx]
            if hour_idx < len(rains) and _is_finite_number(rains[hour_idx])
            else (rains[0] if rains and _is_finite_number(rains[0]) else None)
        )
        raw_rain_mm = cur.get("rain")
        if not _is_finite_number(raw_rain_mm):
            raw_rain_mm = cur.get("precipitation")
        rain_mm = round(float(raw_rain_mm), 2) if _is_finite_number(raw_rain_mm) else None
        raw_hum = cur.get("relative_humidity_2m")

        return (
            {
                "configured": True,
                "status": "OK",
                "provider": "Open-Meteo",
                "api_requirement": "Free Open-Meteo outdoor weather feed (no API key required).",
                "current": {
                    "temperature_c": float(cur["temperature_2m"]),
                    "humidity_pct": float(raw_hum) if _is_finite_number(raw_hum) else None,
                    "rain_mm": rain_mm,
                    "rain_probability_pct": rain_prob_now,
                    "condition": condition_label,
                    "location": safe_location,
                },
                "forecast": fc_list,
                "cached": False,
            },
            "",
        )

    return None, last_reason


def _fetch_met_norway_weather(
    resolved_lat: str, resolved_lon: str, safe_location: str
) -> tuple[dict | None, str]:
    """Fetch fallback live weather from MET Norway Locationforecast 2.0 compact."""
    met_url = f"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={resolved_lat}&lon={resolved_lon}"
    try:
        met_data = _urlopen_json(met_url, timeout=10.0)
    except (HTTPError, URLError, TimeoutError, ValueError, KeyError, OSError) as exc:
        return None, _describe_network_error(exc)

    props = met_data.get("properties") if isinstance(met_data, dict) else None
    timeseries = props.get("timeseries") if isinstance(props, dict) else None
    if not isinstance(timeseries, list) or not timeseries:
        return None, "empty timeseries"

    first_entry = timeseries[0] if isinstance(timeseries[0], dict) else {}
    first_data = first_entry.get("data") if isinstance(first_entry.get("data"), dict) else {}
    instant = first_data.get("instant") if isinstance(first_data.get("instant"), dict) else {}
    details = instant.get("details") if isinstance(instant.get("details"), dict) else {}

    temp_val = details.get("air_temperature")
    if not _is_finite_number(temp_val):
        return None, "incomplete current details"

    hum_val = details.get("relative_humidity")
    next_1h = first_data.get("next_1_hours") if isinstance(first_data.get("next_1_hours"), dict) else {}
    next_6h = first_data.get("next_6_hours") if isinstance(first_data.get("next_6_hours"), dict) else {}
    next_12h = first_data.get("next_12_hours") if isinstance(first_data.get("next_12_hours"), dict) else {}

    precip_raw = (next_1h.get("details") or {}).get("precipitation_amount")
    if not _is_finite_number(precip_raw):
        precip_raw = (next_6h.get("details") or {}).get("precipitation_amount")
    rain_mm = round(float(precip_raw), 2) if _is_finite_number(precip_raw) else None

    symbol_code = (
        (next_1h.get("summary") or {}).get("symbol_code")
        or (next_6h.get("summary") or {}).get("symbol_code")
        or (next_12h.get("summary") or {}).get("symbol_code")
    )

    fc_list = []
    for entry in timeseries[1:6]:
        if not isinstance(entry, dict):
            continue
        edata = entry.get("data") if isinstance(entry.get("data"), dict) else {}
        edet = ((edata.get("instant") or {}).get("details")) or {}
        etemp = edet.get("air_temperature")
        ehum = edet.get("relative_humidity")
        esym = (
            ((edata.get("next_1_hours") or {}).get("summary") or {}).get("symbol_code")
            or ((edata.get("next_6_hours") or {}).get("summary") or {}).get("symbol_code")
        )
        ts_str = str(entry.get("time") or "")
        hhmm = ts_str[11:16] if len(ts_str) >= 16 else ts_str
        fc_list.append(
            {
                "time": hhmm,
                "temp_c": float(etemp) if _is_finite_number(etemp) else None,
                "humidity_pct": float(ehum) if _is_finite_number(ehum) else None,
                "rain_probability_pct": None,
                "condition": _format_met_symbol(esym),
            }
        )

    return (
        {
            "configured": True,
            "status": "OK",
            "provider": "MET Norway",
            "api_requirement": "Free MET Norway Locationforecast fallback (no API key required).",
            "current": {
                "temperature_c": float(temp_val),
                "humidity_pct": float(hum_val) if _is_finite_number(hum_val) else None,
                "rain_mm": rain_mm,
                "rain_probability_pct": None,
                "condition": _format_met_symbol(symbol_code),
                "location": safe_location,
            },
            "forecast": fc_list,
            "cached": False,
        },
        "",
    )


@app.get("/api/weather/current")
def read_weather_intelligence(
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lon: float | None = Query(default=None, ge=-180.0, le=180.0),
    location: str = Query(default="Coimbatore, Tamil Nadu", max_length=80),
):
    """
    Read-only outdoor weather integration.
    - Uses OpenWeatherMap when SMARTPOLY_WEATHER_API_KEY is configured.
    - Otherwise uses Open-Meteo primary and falls back automatically to MET Norway
      (both free, key-free) backed by a 10-minute cache.
    """
    api_key = os.environ.get("SMARTPOLY_WEATHER_API_KEY", "").strip()
    env_lat = os.environ.get("SMARTPOLY_WEATHER_LAT", "").strip()
    env_lon = os.environ.get("SMARTPOLY_WEATHER_LON", "").strip()

    safe_lat = float(lat) if isinstance(lat, (int, float)) else None
    safe_lon = float(lon) if isinstance(lon, (int, float)) else None
    safe_location = location if isinstance(location, str) and location.strip() else "Coimbatore, Tamil Nadu"

    resolved_lat = f"{safe_lat:.4f}" if safe_lat is not None else (env_lat or "11.0168")
    resolved_lon = f"{safe_lon:.4f}" if safe_lon is not None else (env_lon or "76.9558")

    cache_key = (resolved_lat, resolved_lon)
    now_mono = time.monotonic()
    cached_entry = _WEATHER_CACHE.get(cache_key)
    if cached_entry and (now_mono - cached_entry[0]) < _WEATHER_CACHE_TTL_SEC:
        cached_payload = dict(cached_entry[1])
        cached_cur = dict(cached_payload.get("current") or {})
        cached_cur["location"] = safe_location
        cached_payload["current"] = cached_cur
        cached_payload["cached"] = True
        return cached_payload

    # 1. Optional OpenWeatherMap if user explicitly configures an API key
    if api_key:
        try:
            cur_url = (
                f"https://api.openweathermap.org/data/2.5/weather?lat={resolved_lat}&lon={resolved_lon}&units=metric&appid={api_key}"
            )
            cur_data = _urlopen_json(cur_url, timeout=8.0)
            fc_url = (
                f"https://api.openweathermap.org/data/2.5/forecast?lat={resolved_lat}&lon={resolved_lon}&units=metric&cnt=6&appid={api_key}"
            )
            fc_data = _urlopen_json(fc_url, timeout=8.0)

            rain_prob = None
            fc_list = []
            for entry in fc_data.get("list", [])[:5]:
                pop = entry.get("pop")
                if rain_prob is None and _is_finite_number(pop):
                    rain_prob = round(float(pop) * 100.0)
                fc_list.append(
                    {
                        "time": entry.get("dt_txt"),
                        "temp_c": entry.get("main", {}).get("temp"),
                        "humidity_pct": entry.get("main", {}).get("humidity"),
                        "rain_probability_pct": round(float(pop) * 100.0) if _is_finite_number(pop) else None,
                        "condition": (entry.get("weather") or [{}])[0].get("description"),
                    }
                )

            rain_obj = cur_data.get("rain") if isinstance(cur_data.get("rain"), dict) else {}
            rain_mm = rain_obj.get("1h") if _is_finite_number(rain_obj.get("1h")) else 0.0

            result = {
                "configured": True,
                "status": "OK",
                "provider": "OpenWeatherMap",
                "api_requirement": "Optional SMARTPOLY_WEATHER_API_KEY (or leave unset for free Open-Meteo / MET Norway)",
                "current": {
                    "temperature_c": cur_data.get("main", {}).get("temp"),
                    "humidity_pct": cur_data.get("main", {}).get("humidity"),
                    "rain_mm": round(float(rain_mm), 2),
                    "rain_probability_pct": rain_prob,
                    "condition": (cur_data.get("weather") or [{}])[0].get("description"),
                    "location": cur_data.get("name") or safe_location,
                },
                "forecast": fc_list,
                "cached": False,
            }
            _WEATHER_CACHE[cache_key] = (now_mono, result)
            return result
        except (HTTPError, URLError, TimeoutError, ValueError, KeyError, OSError) as exc:
            logger.warning("OpenWeatherMap lookup failed: %s", _describe_network_error(exc))

    # 2. Primary free weather provider: Open-Meteo
    om_result, om_err = _fetch_open_meteo_weather(resolved_lat, resolved_lon, safe_location)
    if om_result is not None:
        _WEATHER_CACHE[cache_key] = (now_mono, om_result)
        return om_result

    logger.warning("Open-Meteo lookup unavailable (%s); trying MET Norway fallback.", om_err)

    # 3. Secondary free weather provider: MET Norway Locationforecast 2.0
    met_result, met_err = _fetch_met_norway_weather(resolved_lat, resolved_lon, safe_location)
    if met_result is not None:
        _WEATHER_CACHE[cache_key] = (now_mono, met_result)
        return met_result

    logger.warning("MET Norway fallback unavailable (%s).", met_err)

    if cached_entry and (now_mono - cached_entry[0]) < _WEATHER_STALE_MAX_SEC:
        stale_payload = dict(cached_entry[1])
        stale_cur = dict(stale_payload.get("current") or {})
        stale_cur["location"] = safe_location
        stale_payload["current"] = stale_cur
        stale_payload["cached"] = True
        return stale_payload

    return {
        "configured": True,
        "status": "UNAVAILABLE",
        "provider": "Open-Meteo / MET Norway",
        "api_requirement": "Free Open-Meteo and MET Norway weather services.",
        "message": "Outdoor weather is temporarily unavailable. Please try again shortly.",
        "current": None,
        "forecast": [],
    }


_GOV_COMMODITY_ALIASES = {
    "tulsi": ["tulsi", "basil"],
    "tomato": ["tomato"],
    "chilli": ["green chilli", "chilli red", "chilli"],
    "spinach": ["spinach", "palak"],
    "cucumber": ["cucumbar(kheera)", "cucumber", "kheera"],
    "brinjal": ["brinjal"],
    "okra": ["bhindi(ladies finger)", "bhindi", "okra"],
    "coriander": ["coriander(leaves)", "coriander seed", "coriander"],
    "mint": ["mint(pudina)", "pudina", "mint"],
    "capsicum": ["capsicum"],
    "amaranthus": ["amaranthus"],
    "fenugreek": ["methi(leaves)", "fenugreek", "methi"],
    "carrot": ["carrot"],
    "strawberry": ["strawberry"],
}


_EXTERNAL_JSON_HEADERS = {
    "User-Agent": "SMARTPOLY-Greenhouse/1.0 (+https://3d-smart-poly.pages.dev)",
    "Accept": "application/json",
}
_MARKET_PRICE_CACHE: dict[tuple[str, str], tuple[float, dict]] = {}
_MARKET_CACHE_TTL_SEC = 300.0


def _urlopen_json(url: str, timeout: float = 10.0) -> dict:
    req = UrlRequest(url, headers=_EXTERNAL_JSON_HEADERS)
    with urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_agmarknet_raw(api_key: str, filters: dict[str, str], limit: int = 20) -> list[dict]:
    query_items: dict[str, str] = {
        "api-key": api_key,
        "format": "json",
        "limit": str(limit),
    }
    for fk, fv in filters.items():
        if fv:
            query_items[f"filters[{fk}]"] = fv
    url = f"https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?{urlencode(query_items)}"
    payload = _urlopen_json(url, timeout=10.0)
    records = payload.get("records")
    return records if isinstance(records, list) else []


def _parse_agmarknet_rows(rows: list[dict], fallback_state: str, scope: str) -> tuple[list[dict], list[float]]:
    parsed_rows: list[dict] = []
    modal_vals: list[float] = []
    for row in rows[:8]:
        try:
            modal_qtl = float(row.get("modal_price", 0))
            min_qtl = float(row.get("min_price", 0))
            max_qtl = float(row.get("max_price", 0))
        except (TypeError, ValueError):
            continue
        if modal_qtl <= 0:
            continue
        modal_kg = round(modal_qtl / 100.0, 2)
        modal_vals.append(modal_kg)
        parsed_rows.append(
            {
                "market": row.get("market") or "Mandi",
                "district": row.get("district") or "",
                "state": row.get("state") or fallback_state,
                "commodity": row.get("commodity") or "",
                "variety": row.get("variety") or "",
                "arrival_date": row.get("arrival_date") or "",
                "modal_price_per_kg": modal_kg,
                "min_price_per_kg": round(min_qtl / 100.0, 2) if min_qtl > 0 else None,
                "max_price_per_kg": round(max_qtl / 100.0, 2) if max_qtl > 0 else None,
                "scope": scope,
            }
        )
    return parsed_rows, modal_vals


@app.get("/api/market/prices")
def read_government_market_prices(
    crop: str = Query(default="tomato", max_length=60),
    state: str = Query(default="Tamil Nadu", max_length=60),
):
    """
    Read-only Indian Government Mandi (Agmarknet / data.gov.in) price lookup.
    Reads SMARTPOLY_GOV_MARKET_API_KEY from environment or local .env; never
    fabricates prices when unconfigured or unreachable.
    """
    api_key = _read_optional_secret("SMARTPOLY_GOV_MARKET_API_KEY")
    crop_key = crop.strip().lower()
    aliases = _GOV_COMMODITY_ALIASES.get(crop_key, [crop.strip() or "Tomato"])
    primary_commodity = aliases[0].title() if aliases[0].islower() else aliases[0]
    official_links = [
        {"name": "Agmarknet Portal (Govt. of India)", "url": "https://agmarknet.gov.in/"},
        {"name": "e-NAM National Market Trade Data", "url": "https://enam.gov.in/web/dashboard/trade-data"},
    ]

    if not api_key:
        return {
            "configured": False,
            "status": "UNAVAILABLE",
            "provider": "Agmarknet / data.gov.in",
            "commodity": primary_commodity,
            "state": state,
            "average_modal_price_per_kg": None,
            "records": [],
            "official_links": official_links,
            "message": "Government API key (SMARTPOLY_GOV_MARKET_API_KEY) not configured on server.",
        }

    cache_key = (crop_key, state.strip().lower())
    now_ts = time.monotonic()
    cached = _MARKET_PRICE_CACHE.get(cache_key)
    if cached and (now_ts - cached[0]) < _MARKET_CACHE_TTL_SEC:
        return cached[1]

    try:
        # 1. Try direct state + primary commodity filter
        raw_rows = _fetch_agmarknet_raw(api_key, {"state": state, "commodity": primary_commodity}, limit=12)
        scope = "State Mandi"

        # 2. If empty, scan up to 100 state rows locally to catch Agmarknet naming variations
        if not raw_rows:
            state_rows = _fetch_agmarknet_raw(api_key, {"state": state}, limit=100)
            raw_rows = [
                r for r in state_rows
                if any(al in str(r.get("commodity", "")).lower() for al in aliases)
            ]

        # 3. If still empty in selected state today, fall back cleanly to national Agmarknet records
        if not raw_rows:
            for al in aliases[:2]:
                cand = al.title() if al.islower() else al
                nat_rows = _fetch_agmarknet_raw(api_key, {"commodity": cand}, limit=12)
                if nat_rows:
                    raw_rows = nat_rows
                    scope = "National Mandi"
                    break

        parsed_rows, modal_vals = _parse_agmarknet_rows(raw_rows, state, scope)
        avg_kg = round(sum(modal_vals) / len(modal_vals), 2) if modal_vals else None
        result = {
            "configured": True,
            "status": "OK" if parsed_rows else "NO_RECORDS",
            "provider": "Agmarknet / data.gov.in",
            "commodity": (parsed_rows[0]["commodity"] if parsed_rows else primary_commodity),
            "state": state,
            "scope": scope if parsed_rows else None,
            "average_modal_price_per_kg": avg_kg,
            "records": parsed_rows,
            "official_links": official_links,
            "message": "" if parsed_rows else f"No daily mandi records returned today for {primary_commodity}.",
        }
        if parsed_rows:
            _MARKET_PRICE_CACHE[cache_key] = (now_ts, result)
        return result
    except HTTPError as exc:
        return {
            "configured": True,
            "status": "UNAVAILABLE",
            "provider": "Agmarknet / data.gov.in",
            "commodity": primary_commodity,
            "state": state,
            "average_modal_price_per_kg": None,
            "records": [],
            "official_links": official_links,
            "message": f"Government mandi API rejected request (HTTP {exc.code}). Verify API key quota.",
        }
    except (URLError, TimeoutError, ValueError, KeyError):
        return {
            "configured": True,
            "status": "UNAVAILABLE",
            "provider": "Agmarknet / data.gov.in",
            "commodity": primary_commodity,
            "state": state,
            "average_modal_price_per_kg": None,
            "records": [],
            "official_links": official_links,
            "message": "Government mandi feed unreachable or timed out.",
        }


def _build_fan_prediction_response(
    sensor_payload: dict,
    actual_fan_status: str,
    node_id: str,
    persist_history: bool = False,
) -> dict:
    if predict_fan_state is None:
        raise HTTPException(status_code=503, detail="Predictive fan model service is unavailable.")

    ml_out = predict_fan_state(
        sensor_payload,
        prev_fan_status=actual_fan_status if actual_fan_status in ("ON", "OFF") else "OFF",
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    pred = ml_out["prediction"]
    actual_clean = str(actual_fan_status or "UNKNOWN").upper()

    if ml_out["status"] == "success" and persist_history:
        try:
            vi = ml_out["validated_inputs"]
            insert_fan_prediction_record(
                {
                    "node_id": node_id,
                    "temperature": vi["temperature"],
                    "humidity": vi["humidity"],
                    "soil_moisture": vi["soil_moisture"],
                    "light_intensity": vi["light_intensity"],
                    "predicted_fan_status": pred,
                    "actual_fan_status": actual_clean,
                    "model_version": ml_out["model_version"],
                    "dataset_type": ml_out["dataset_type"],
                    "prediction_confidence": ml_out.get("confidence"),
                }
            )
        except Exception as exc:
            logger.warning("Failed to record fan prediction history (%s).", type(exc).__name__)

    pending_command = ml_out["status"] == "success" and actual_clean in ("ON", "OFF") and pred != actual_clean
    return {
        "status": ml_out["status"],
        "model": ml_out["model"],
        "model_type": ml_out["model_type"],
        "model_version": ml_out["model_version"],
        "dataset_type": ml_out["dataset_type"],
        "prediction": pred,
        "confidence": ml_out.get("confidence"),
        "actual_fan_status": actual_clean,
        "relay_confirmed": actual_clean in ("ON", "OFF") and pred == actual_clean,
        "pending_command": pending_command,
        "safety_override_status": ml_out["safety_override_status"],
        "safety_rule_state": ml_out["safety_rule_state"],
        "features_used": ml_out["features_used"],
        "sensor_availability": ml_out["sensor_availability"],
        "last_prediction_time": now_iso,
        "model_status": "READY" if ml_out["status"] == "success" else "SENSOR_UNAVAILABLE",
    }


@app.post("/api/fan-control/predict")
def predict_predictive_fan_control(payload: FanPredictRequest):
    """Runs 4-sensor Random Forest fan prediction while strictly preserving actual relay distinction."""
    raw = {
        "temperature": payload.temperature,
        "humidity": payload.humidity,
        "soil_moisture": payload.soil_moisture,
        "light_intensity": payload.light_intensity,
    }
    has_invalid = False
    for k, v in raw.items():
        if v is not None:
            from ml.fan_control.feature_config import SENSOR_BOUNDS

            lo, hi = SENSOR_BOUNDS[k]
            if not (lo <= float(v) <= hi) or float(v) != float(v):
                has_invalid = True
    if has_invalid:
        raise HTTPException(status_code=422, detail="One or more sensor values are outside valid bounds.")

    snap = get_telemetry_snapshot(history_limit=0)
    latest = snap.get("latest")
    actual_fan = str(latest.get("fan_status", "UNKNOWN")).upper() if latest else "UNKNOWN"
    return _build_fan_prediction_response(
        raw,
        actual_fan_status=actual_fan,
        node_id=payload.node_id,
        persist_history=True,
    )


@app.get("/api/fan-control/latest")
def read_latest_fan_prediction(history_limit: int = Query(default=10, ge=1, le=50)):
    """Read-only predictive fan status evaluated over latest live telemetry."""
    snap = get_telemetry_snapshot(history_limit=0)
    latest = snap.get("latest")
    if not latest:
        raise HTTPException(status_code=503, detail="No sensor readings available in database yet.")
    actual_fan = str(latest.get("fan_status", "OFF")).upper()
    out = _build_fan_prediction_response(
        {
            "temperature": latest.get("temperature"),
            "humidity": latest.get("humidity"),
            "soil_moisture": latest.get("soil_moisture"),
            "light_intensity": latest.get("light"),
        },
        actual_fan_status=actual_fan,
        node_id=str(latest.get("node_id") or "ZONE_01"),
        persist_history=False,
    )
    out["history"] = get_recent_fan_predictions(limit=history_limit)
    out["telemetry"] = {
        "temperature": latest.get("temperature"),
        "humidity": latest.get("humidity"),
        "soil_moisture": latest.get("soil_moisture"),
        "light_intensity": latest.get("light"),
    }
    return out


@app.post("/api/fan-control/hardware", dependencies=[Depends(require_device_access)])
def ingest_hardware_fan_telemetry(payload: HardwareTelemetryRequest):
    """
    Authenticated ESP8266 NodeMCU hardware telemetry endpoint:
    validates all 4 sensors, persists sensor reading + confirmed actual relay status,
    and returns ML fan prediction + deterministic safety override.
    """
    actual_clean = payload.actual_fan_status.strip().upper()
    if actual_clean not in ("ON", "OFF"):
        raise HTTPException(status_code=422, detail="actual_fan_status must be ON or OFF.")

    raw_four = {
        "temperature": payload.temperature,
        "humidity": payload.humidity,
        "soil_moisture": payload.soil_moisture,
        "light_intensity": payload.light_intensity,
    }
    pred_out = _build_fan_prediction_response(
        raw_four,
        actual_fan_status=actual_clean,
        node_id=payload.node_id,
        persist_history=False,
    )
    if pred_out["status"] != "success":
        raise HTTPException(status_code=422, detail="One or more sensor values are invalid or out of range.")

    insert_sensor_data(
        {
            "node_id": payload.node_id,
            "temperature": payload.temperature,
            "humidity": payload.humidity,
            "light": payload.light_intensity,
            "soil_moisture": payload.soil_moisture,
            "fan_status": actual_clean,
        },
        strict_fields=True,
    )
    set_system_metadata("HARDWARE", f"esp8266_http ({payload.node_id})")
    insert_fan_prediction_record(
        {
            "node_id": payload.node_id,
            "temperature": payload.temperature,
            "humidity": payload.humidity,
            "soil_moisture": payload.soil_moisture,
            "light_intensity": payload.light_intensity,
            "predicted_fan_status": pred_out["prediction"],
            "actual_fan_status": actual_clean,
            "model_version": pred_out["model_version"],
            "dataset_type": pred_out["dataset_type"],
            "prediction_confidence": pred_out.get("confidence"),
        }
    )

    # Deterministic safety rule remains authoritative over ML advisory
    if payload.temperature >= 32.0:
        recommended_relay = "ON"
    elif payload.temperature <= 28.0:
        recommended_relay = "OFF"
    else:
        recommended_relay = pred_out["prediction"]

    pred_out["recommended_relay_status"] = recommended_relay
    pred_out["min_switch_hold_ms"] = 15000
    return pred_out


@app.post("/api/plant/growth/reset", dependencies=[Depends(require_admin_access)])
async def trigger_plant_growth_reset(request: Request):
    # Reject unexpected body payloads cleanly
    raw_body = await request.body()
    if raw_body.strip():
        raise HTTPException(status_code=400, detail="Unexpected request body for reset operation.")
    reset_state = reset_plant_growth()
    return _format_growth(reset_state)


@app.post("/api/assistant/chat")
def chat_with_smartpoly_assistant(payload: AssistantChatRequest):
    """
    Domain-restricted SMARTPOLY AI Assistant endpoint.
    Gathers current telemetry safely from SQLite/PostgreSQL without modifying
    existing sensor/ML/DB state, enforces strict SMARTPOLY-only domain rules,
    and keeps optional external AI keys strictly server-side.
    """
    telemetry_ctx: dict = {"data_status": "UNAVAILABLE", "latest": None, "growth": None, "fan_ml": None}
    try:
        snap = get_telemetry_snapshot(history_limit=0)
        latest = snap.get("latest")
        growth_row = snap.get("growth")
        if latest:
            mode, _source, sim_status, _ts, _age, _fan_active = _resolve_source_info(
                latest, growth_row, meta=snap.get("meta")
            )
            if mode == "HARDWARE":
                data_status = "HARDWARE LIVE"
            elif sim_status == "RUNNING":
                data_status = "SIMULATED LIVE"
            elif sim_status == "STALE":
                data_status = "SIMULATED (PAUSED / STALE)"
            else:
                data_status = "UNAVAILABLE"

            fan_ml = None
            if predict_fan_state is not None:
                try:
                    fan_ml = _build_fan_prediction_response(
                        {
                            "temperature": latest.get("temperature"),
                            "humidity": latest.get("humidity"),
                            "soil_moisture": latest.get("soil_moisture"),
                            "light_intensity": latest.get("light"),
                        },
                        actual_fan_status=str(latest.get("fan_status", "OFF")).upper(),
                        node_id=str(latest.get("node_id") or "ZONE_01"),
                        persist_history=False,
                    )
                except Exception:
                    fan_ml = None

            telemetry_ctx = {
                "data_status": data_status,
                "mode": mode,
                "latest": latest,
                "growth": _format_growth(growth_row) if growth_row else None,
                "fan_ml": fan_ml,
            }
        elif growth_row:
            telemetry_ctx["growth"] = _format_growth(growth_row)
    except Exception:
        telemetry_ctx = {"data_status": "UNAVAILABLE", "latest": None, "growth": None, "fan_ml": None}

    def _assistant_stress_lookup(crop_name: str):
        try:
            return _read_crop_advisory(crop_name)
        except HTTPException:
            if evaluate_crop_research_advisory is not None:
                return evaluate_crop_research_advisory(
                    crop=crop_name,
                    temperature_c=None,
                    humidity_pct=None,
                    soil_moisture_pct=None,
                    light_intensity_lux=None,
                    bh1750_attached=False,
                )
            return None

    def _assistant_weather_lookup():
        try:
            return read_weather_intelligence(
                lat=11.0168,
                lon=76.9558,
                location="Coimbatore, Tamil Nadu",
            )
        except Exception:
            return None

    history_dicts = [{"role": h.role, "content": h.content} for h in payload.history]
    return generate_assistant_response(
        message=payload.message,
        history=history_dicts,
        telemetry_ctx=telemetry_ctx,
        preferred_language=payload.preferred_language,
        stress_evaluator=_assistant_stress_lookup,
        market_price_lookup=lambda crop, state="Tamil Nadu": read_government_market_prices(
            crop=crop,
            state=state,
        ),
        weather_lookup=_assistant_weather_lookup,
    )
