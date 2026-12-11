from pathlib import Path
import sys
import time

# Ensure direct execution (`python backend/receiver.py`) resolves sibling modules cleanly
sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import create_table, set_system_metadata
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS
from simulation_runner import SIMULATION_INTERVAL_SECONDS, SimulationEngine

create_table()
set_system_metadata("SIMULATION", "sensor_simulator.py -> receiver.py")

print("SmartPoly Sensor & Accelerated Plant Growth Receiver Started!")

engine = SimulationEngine(source_label="sensor_simulator.py -> receiver.py")
engine.initialize_from_db()

while True:
    result = engine.step()
    if result is not None:
        if result["was_reset"]:
            print("[RESET] Plant growth simulation reset to Stage 1: SEEDLING")

        data = result["data"]
        growth_state = result["growth"]
        sim_age = result["simulation_age_seconds"]
        fan_status = result["fan_status"]

        print("Temperature:", data["temperature"], "°C")
        print("Humidity:", data["humidity"], "%")
        print("Light:", data["light"])
        print("Soil Moisture:", data["soil_moisture"], "%")
        print(
            "Fan Status:",
            fan_status,
            "(ACTIVE)" if sim_age >= FAN_ACTIVATION_DELAY_SECONDS else f"(ARMING {int(sim_age)}s/60s)",
        )
        print(
            f"Tulsi Growth [SIMULATED]: Stage {growth_state['stage_number']} - {growth_state['current_stage']} "
            f"({growth_state['growth_percentage']}%, {growth_state['simulated_height_cm']} cm)"
        )
        print("-" * 35)

    time.sleep(SIMULATION_INTERVAL_SECONDS)
