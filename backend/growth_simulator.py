"""
Accelerated Tulsi plant growth model for SMARTPOLY Digital Twin.

IMPORTANT:
This is an ACCELERATED PLANT GROWTH SIMULATION (3 minutes per stage, 15 minutes total)
for demonstration and digital twin synchronization. It does not claim real biological
Tulsi growth occurs in 3-minute intervals, and environmental sensors (temperature,
humidity, light, soil moisture) do not directly measure plant height.
"""

from datetime import datetime, timedelta, timezone

STAGE_DURATION_SECONDS = 180.0  # 3 minutes per stage
TOTAL_GROWTH_SECONDS = STAGE_DURATION_SECONDS * 5  # 15 minutes to full maturity
FAN_ACTIVATION_DELAY_SECONDS = 60.0  # Activate automatic fan evaluation after 1 minute

GROWTH_STAGES = [
    {
        "stage_number": 1,
        "name": "SEEDLING",
        "min_age": 0.0,
        "max_age": 180.0,
        "pct_start": 0.0,
        "pct_end": 20.0,
        "height_start_cm": 2.5,
        "height_end_cm": 6.5,
        "scale_start": 0.18,
        "scale_end": 0.34,
    },
    {
        "stage_number": 2,
        "name": "EARLY GROWTH",
        "min_age": 180.0,
        "max_age": 360.0,
        "pct_start": 20.0,
        "pct_end": 40.0,
        "height_start_cm": 6.5,
        "height_end_cm": 13.0,
        "scale_start": 0.34,
        "scale_end": 0.52,
    },
    {
        "stage_number": 3,
        "name": "VEGETATIVE",
        "min_age": 360.0,
        "max_age": 540.0,
        "pct_start": 40.0,
        "pct_end": 65.0,
        "height_start_cm": 13.0,
        "height_end_cm": 21.0,
        "scale_start": 0.52,
        "scale_end": 0.70,
    },
    {
        "stage_number": 4,
        "name": "DEVELOPING",
        "min_age": 540.0,
        "max_age": 720.0,
        "pct_start": 65.0,
        "pct_end": 85.0,
        "height_start_cm": 21.0,
        "height_end_cm": 28.5,
        "scale_start": 0.70,
        "scale_end": 0.86,
    },
    {
        "stage_number": 5,
        "name": "MATURE",
        "min_age": 720.0,
        "max_age": 900.0,
        "pct_start": 85.0,
        "pct_end": 100.0,
        "height_start_cm": 28.5,
        "height_end_cm": 34.4,
        "scale_start": 0.86,
        "scale_end": 1.00,
    },
]


def compute_growth_state(
    simulation_age_seconds: float,
    start_ts_iso: str,
    now_utc: datetime | None = None,
) -> dict:
    """Computes smooth, gradual Tulsi growth metrics for a given elapsed simulation age."""
    age = max(0.0, float(simulation_age_seconds))
    now_dt = now_utc or datetime.now(timezone.utc)

    stage = GROWTH_STAGES[-1]
    for candidate in GROWTH_STAGES:
        if age < candidate["max_age"]:
            stage = candidate
            break

    span = stage["max_age"] - stage["min_age"]
    t = min(1.0, max(0.0, (age - stage["min_age"]) / span)) if span > 0 else 1.0

    growth_percentage = round(stage["pct_start"] + (stage["pct_end"] - stage["pct_start"]) * t, 2)
    simulated_height_cm = round(
        stage["height_start_cm"] + (stage["height_end_cm"] - stage["height_start_cm"]) * t, 2
    )
    scale_factor = round(stage["scale_start"] + (stage["scale_end"] - stage["scale_start"]) * t, 4)

    if stage["stage_number"] < 5:
        next_stage_countdown = round(max(0.0, stage["max_age"] - age), 1)
        next_growth_update = (now_dt + timedelta(seconds=next_stage_countdown)).isoformat()
    else:
        next_stage_countdown = 0.0
        next_growth_update = None

    return {
        "plant_type": "Tulsi",
        "current_stage": stage["name"],
        "stage_number": stage["stage_number"],
        "growth_percentage": growth_percentage,
        "simulated_height_cm": simulated_height_cm,
        "scale_factor": scale_factor,
        "simulation_age_seconds": round(age, 2),
        "simulation_start_timestamp": start_ts_iso,
        "last_growth_update": now_dt.isoformat(),
        "next_growth_update": next_growth_update,
        "next_stage_countdown_seconds": next_stage_countdown,
        "fan_control_active": age >= FAN_ACTIVATION_DELAY_SECONDS,
        "data_source": "ACCELERATED PLANT GROWTH SIMULATION",
        "is_measured": False,
    }
