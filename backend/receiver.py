from datetime import datetime, timezone
from pathlib import Path
import sys
import time

# Ensure direct execution (`python backend/receiver.py`) resolves sibling modules cleanly
sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import (
    create_table,
    get_latest_sensor_reading,
    get_plant_growth,
    insert_sensor_data,
    save_plant_growth,
    set_system_metadata,
)
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, compute_growth_state
from sensor_simulator import generate_sensor_data

create_table()
set_system_metadata("SIMULATION", "sensor_simulator.py -> receiver.py")

print("SmartPoly Sensor & Accelerated Plant Growth Receiver Started!")

# Resume persisted growth and fan state from SQLite rather than resetting on restart
saved_growth = get_plant_growth()
saved_latest = get_latest_sensor_reading()

simulation_age_seconds = float(saved_growth["simulation_age_seconds"]) if saved_growth else 0.0
start_ts_iso = (
    saved_growth["simulation_start_timestamp"]
    if saved_growth
    else datetime.now(timezone.utc).isoformat()
)
observed_reset_counter = int(saved_growth.get("reset_counter", 0)) if saved_growth else 0
fan_status = saved_latest["fan_status"] if saved_latest and simulation_age_seconds >= FAN_ACTIVATION_DELAY_SECONDS else "OFF"

last_tick_monotonic = time.monotonic()

while True:
    now_monotonic = time.monotonic()
    elapsed_step = max(0.0, now_monotonic - last_tick_monotonic)
    last_tick_monotonic = now_monotonic

    # Detect external simulation reset (via FastAPI or Streamlit dashboard)
    current_db_growth = get_plant_growth()
    if current_db_growth and int(current_db_growth.get("reset_counter", 0)) != observed_reset_counter:
        observed_reset_counter = int(current_db_growth.get("reset_counter", 0))
        simulation_age_seconds = float(current_db_growth["simulation_age_seconds"])
        start_ts_iso = current_db_growth["simulation_start_timestamp"]
        fan_status = "OFF"
        print("[RESET] Plant growth simulation reset to Stage 1: SEEDLING")
    else:
        simulation_age_seconds += elapsed_step

    now_utc = datetime.now(timezone.utc)
    growth_state = compute_growth_state(simulation_age_seconds, start_ts_iso, now_utc)
    save_plant_growth(growth_state)

    data = generate_sensor_data()

    # Activate automatic fan-control evaluation after the first minute;
    # preserve exact hysteresis thresholds (>= 32 ON, <= 28 OFF, keep prior state in between).
    if simulation_age_seconds >= FAN_ACTIVATION_DELAY_SECONDS:
        if data["temperature"] >= 32:
            fan_status = "ON"
        elif data["temperature"] <= 28:
            fan_status = "OFF"
    else:
        fan_status = "OFF"

    data["fan_status"] = fan_status

    # Store all sensor readings
    insert_sensor_data(data)
    set_system_metadata("SIMULATION", "sensor_simulator.py -> receiver.py")

    print("Temperature:", data["temperature"], "°C")
    print("Humidity:", data["humidity"], "%")
    print("Light:", data["light"])
    print("Soil Moisture:", data["soil_moisture"], "%")
    print(
        "Fan Status:",
        fan_status,
        "(ACTIVE)" if simulation_age_seconds >= FAN_ACTIVATION_DELAY_SECONDS else f"(ARMING {int(simulation_age_seconds)}s/60s)",
    )
    print(
        f"Tulsi Growth [SIMULATED]: Stage {growth_state['stage_number']} - {growth_state['current_stage']} "
        f"({growth_state['growth_percentage']}%, {growth_state['simulated_height_cm']} cm)"
    )

    print("-" * 35)

    time.sleep(2)
