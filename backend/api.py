from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
import sys

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import (
    DB_NAME,
    create_table,
    get_latest_sensor_reading,
    get_plant_growth,
    get_recent_sensor_readings,
    get_system_metadata,
    reset_plant_growth,
)
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, GROWTH_STAGES


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_table()
    yield


app = FastAPI(title="SMARTPOLY Digital Twin API", version="1.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _parse_sqlite_utc(ts_str: str | None) -> datetime | None:
    if not ts_str:
        return None
    try:
        dt = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _format_reading(row: dict, mode: str, data_source: str, fan_control_active: bool) -> dict:
    ts_dt = _parse_sqlite_utc(row.get("timestamp"))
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


def _resolve_source_info(latest_row: dict | None, growth_row: dict | None):
    meta = get_system_metadata()
    mode = meta.get("mode", {}).get("value", "SIMULATION")
    data_source = meta.get("data_source", {}).get("value", "sensor_simulator.py -> receiver.py")

    now_utc = datetime.now(timezone.utc)
    ts_dt = _parse_sqlite_utc(latest_row.get("timestamp")) if latest_row else None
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
    latest = get_latest_sensor_reading()
    if not latest:
        raise HTTPException(status_code=503, detail="No sensor readings available in database yet.")
    growth = get_plant_growth()
    mode, data_source, _, _, _, fan_control_active = _resolve_source_info(latest, growth)
    return _format_reading(latest, mode, data_source, fan_control_active)


@app.get("/api/sensors/history")
def read_sensor_history(limit: int = Query(default=50, ge=1, le=500)):
    rows = get_recent_sensor_readings(limit=limit)
    latest = rows[0] if rows else None
    growth = get_plant_growth()
    mode, data_source, _, _, _, fan_control_active = _resolve_source_info(latest, growth)
    return {
        "count": len(rows),
        "mode": mode,
        "data_source": data_source,
        "readings": [_format_reading(r, mode, data_source, fan_control_active) for r in rows],
    }


@app.get("/api/system/status")
def read_system_status():
    latest = get_latest_sensor_reading()
    growth = get_plant_growth()
    mode, data_source, simulation_status, ts_dt, age_seconds, fan_control_active = _resolve_source_info(
        latest, growth
    )
    return {
        "simulation_status": simulation_status,
        "mode": mode,
        "data_source": data_source,
        "last_update": ts_dt.isoformat() if ts_dt else None,
        "fan_status": latest["fan_status"] if latest else "OFF",
        "fan_control_active": fan_control_active,
        "age_seconds": age_seconds,
        "database_path": str(DB_NAME),
    }


@app.get("/api/plant/growth")
def read_plant_growth():
    growth = get_plant_growth()
    if not growth:
        raise HTTPException(status_code=503, detail="Plant growth state not initialized.")
    return _format_growth(growth)


@app.post("/api/plant/growth/reset")
def trigger_plant_growth_reset():
    reset_state = reset_plant_growth()
    return _format_growth(reset_state)
