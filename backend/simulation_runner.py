"""Shared 2-second environmental sensor & Tulsi plant growth simulation engine."""

from datetime import datetime, timezone
import logging
import time

from database import (
    get_latest_sensor_reading,
    get_plant_growth,
    get_system_metadata,
    insert_sensor_data,
    prune_sensor_history,
    save_plant_growth,
    set_system_metadata,
)
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, compute_growth_state
from sensor_simulator import generate_sensor_data

logger = logging.getLogger("smartpoly.simulator")

SIMULATION_INTERVAL_SECONDS = 2.0
RETENTION_CHECK_INTERVAL_TICKS = 300


class SimulationEngine:
    """Single-source stateful simulation stepper used by receiver.py and FastAPI lifespan."""

    def __init__(self, source_label: str = "sensor_simulator.py -> receiver.py"):
        self.source_label = source_label
        self.simulation_age_seconds = 0.0
        self.start_ts_iso = datetime.now(timezone.utc).isoformat()
        self.observed_reset_counter = 0
        self.fan_status = "OFF"
        self.last_tick_monotonic = time.monotonic()
        self.tick_count = 0
        self._initialized = False

    def initialize_from_db(self):
        saved_growth = get_plant_growth()
        saved_latest = get_latest_sensor_reading()

        self.simulation_age_seconds = (
            float(saved_growth["simulation_age_seconds"]) if saved_growth else 0.0
        )
        self.start_ts_iso = (
            saved_growth["simulation_start_timestamp"]
            if saved_growth
            else datetime.now(timezone.utc).isoformat()
        )
        self.observed_reset_counter = (
            int(saved_growth.get("reset_counter", 0)) if saved_growth else 0
        )
        self.fan_status = (
            saved_latest["fan_status"]
            if saved_latest and self.simulation_age_seconds >= FAN_ACTIVATION_DELAY_SECONDS
            else "OFF"
        )
        self.last_tick_monotonic = time.monotonic()
        self._initialized = True

    def step(self) -> dict | None:
        if not self._initialized:
            self.initialize_from_db()

        now_monotonic = time.monotonic()
        elapsed_step = max(0.0, now_monotonic - self.last_tick_monotonic)
        self.last_tick_monotonic = now_monotonic

        # Preserve real ESP32 hardware telemetry if hardware mode is active
        meta = get_system_metadata()
        if meta.get("mode", {}).get("value") == "HARDWARE":
            return None

        # Detect external simulation reset (via FastAPI admin endpoint or Streamlit)
        current_db_growth = get_plant_growth()
        was_reset = False
        if (
            current_db_growth
            and int(current_db_growth.get("reset_counter", 0)) != self.observed_reset_counter
        ):
            self.observed_reset_counter = int(current_db_growth.get("reset_counter", 0))
            self.simulation_age_seconds = float(current_db_growth["simulation_age_seconds"])
            self.start_ts_iso = current_db_growth["simulation_start_timestamp"]
            self.fan_status = "OFF"
            was_reset = True
        else:
            self.simulation_age_seconds += elapsed_step

        now_utc = datetime.now(timezone.utc)
        growth_state = compute_growth_state(self.simulation_age_seconds, self.start_ts_iso, now_utc)
        save_plant_growth(growth_state)

        data = generate_sensor_data()

        # Preserve exact fan hysteresis thresholds (>= 32 ON, <= 28 OFF, keep prior state in between)
        if self.simulation_age_seconds >= FAN_ACTIVATION_DELAY_SECONDS:
            if data["temperature"] >= 32:
                self.fan_status = "ON"
            elif data["temperature"] <= 28:
                self.fan_status = "OFF"
        else:
            self.fan_status = "OFF"

        data["fan_status"] = self.fan_status
        insert_sensor_data(data)
        set_system_metadata("SIMULATION", self.source_label)

        self.tick_count += 1
        if self.tick_count % RETENTION_CHECK_INTERVAL_TICKS == 0:
            deleted = prune_sensor_history()
            if deleted > 0:
                logger.info("Pruned %d expired sensor history rows.", deleted)

        return {
            "data": data,
            "growth": growth_state,
            "fan_status": self.fan_status,
            "simulation_age_seconds": self.simulation_age_seconds,
            "was_reset": was_reset,
        }
