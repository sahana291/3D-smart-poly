from datetime import datetime
import os
from pathlib import Path
import sqlite3
import sys

import pandas as pd
import streamlit as st
from streamlit_autorefresh import st_autorefresh

# Allow importing shared database/growth helpers cleanly
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR / "backend"))

from database import DB_NAME, create_table, get_plant_growth, get_system_metadata, reset_plant_growth
from growth_simulator import FAN_ACTIVATION_DELAY_SECONDS, GROWTH_STAGES

# Ensure DB schema exists even if opened before receiver
create_table()

# Page configuration
st.set_page_config(
    page_title="SmartPoly Dashboard",
    page_icon="🌱",
    layout="wide",
)

# Auto refresh every 2 seconds
st_autorefresh(
    interval=2000,
    key="smartpoly_refresh",
)


def _format_duration(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    mins, secs = divmod(total, 60)
    return f"{mins:02d}:{secs:02d}"


def _format_ts(ts_str: str | None) -> str:
    if not ts_str:
        return "Completed"
    try:
        dt = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
        return dt.astimezone().strftime("%Y-%m-%d %H:%M:%S")
    except ValueError:
        return ts_str


def get_data():
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    df = pd.read_sql_query(
        "SELECT * FROM sensor_readings ORDER BY id DESC",
        conn,
    )
    conn.close()
    return df


# Dashboard title
st.title("🌱 SmartPoly")
st.subheader("Smart Greenhouse Monitoring System")

meta = get_system_metadata()
mode = meta.get("mode", {}).get("value", "SIMULATION")
data_source = meta.get("data_source", {}).get("value", "sensor_simulator.py -> receiver.py")

if mode == "HARDWARE":
    st.success(f"MEASURED DATA — ESP32 Hardware Connected ({data_source})")
else:
    st.info(
        f"SIMULATED DATA — Environmental sensors ({data_source}) and accelerated plant growth "
        "are simulated. Existing sensors do not directly measure plant height."
    )

st.divider()

# Load environmental and plant growth data from SQLite
df = get_data()
growth = get_plant_growth()

if not df.empty:
    latest = df.iloc[0]

    # Sensor metrics (existing functionality preserved)
    col1, col2, col3, col4, col5 = st.columns(5)

    col1.metric(
        "🌡️ Temperature",
        f"{latest['temperature']} °C",
    )

    col2.metric(
        "💧 Air Humidity",
        f"{latest['humidity']} %",
    )

    col3.metric(
        "☀️ Light Intensity",
        f"{latest['light']} lux",
    )

    col4.metric(
        "🌱 Soil Moisture",
        f"{latest['soil_moisture']} %"
        if pd.notna(latest["soil_moisture"])
        else "No data",
    )

    fan_state = latest["fan_status"]
    col5.metric(
        "🌀 Exhaust Fan",
        fan_state,
        delta="Ventilation ACTIVE" if fan_state == "ON" else "Ventilation INACTIVE",
        delta_color="normal" if fan_state == "ON" else "off",
    )

    st.divider()

    # PLANT DEVELOPMENT MONITORING (new section)
    st.subheader("🌿 PLANT DEVELOPMENT MONITORING")
    st.caption(
        "ACCELERATED PLANT GROWTH SIMULATION (SIMULATED · 3 min/stage) — "
        "Camera-based measured height is reserved for future hardware integration."
    )

    if growth:
        age_sec = float(growth.get("simulation_age_seconds", 0.0))
        stage_num = int(growth.get("stage_number", 1))
        stage_name = growth.get("current_stage", "SEEDLING")
        pct = float(growth.get("growth_percentage", 0.0))
        height_cm = float(growth.get("simulated_height_cm", 2.5))
        stage_cfg = GROWTH_STAGES[min(max(stage_num - 1, 0), len(GROWTH_STAGES) - 1)]
        countdown_sec = (
            max(0.0, stage_cfg["max_age"] - age_sec)
            if stage_num < len(GROWTH_STAGES)
            else 0.0
        )

        g1, g2, g3, g4, g5 = st.columns(5)
        g1.metric("Plant Type", growth.get("plant_type", "Tulsi"))
        g2.metric("Current Growth Stage (SIMULATED)", stage_name)
        g3.metric("Simulated Plant Height", f"{height_cm:.2f} cm")
        g4.metric("Growth Percentage (SIMULATED)", f"{pct:.1f} %")
        g5.metric("Simulation Age", _format_duration(age_sec))

        st.progress(min(1.0, max(0.0, pct / 100.0)), text=f"Growth Progress (SIMULATED): {pct:.1f}%")

        # Stage progression indicator
        stage_cols = st.columns(5)
        for idx, s in enumerate(GROWTH_STAGES):
            is_current = s["name"] == stage_name
            is_done = s["stage_number"] < stage_num
            marker = "▶ " if is_current else ("✓ " if is_done else "• ")
            stage_cols[idx].markdown(
                f"**{marker}{s['name']}**" if is_current else f"{marker}{s['name']}"
            )

        t1, t2, t3, t4 = st.columns([2, 2, 2, 1])
        t1.write(f"**Last Growth Update:** {_format_ts(growth.get('last_growth_update'))}")
        t2.write(
            f"**Next Growth Update Countdown:** "
            f"{_format_duration(countdown_sec) if stage_num < 5 else 'Mature (Completed)'}"
        )
        t3.write(
            "**Auto Fan Evaluation:** "
            + (
                "ACTIVE (≥ 1 min elapsed)"
                if age_sec >= FAN_ACTIVATION_DELAY_SECONDS
                else f"ARMING ({_format_duration(FAN_ACTIVATION_DELAY_SECONDS - age_sec)} remaining)"
            )
        )
        if t4.button("Reset Simulation", use_container_width=True):
            reset_plant_growth()
            st.rerun()

    st.divider()

    # Environmental Alerts (existing functionality preserved)
    st.subheader("⚠️ Environmental Alerts")

    if latest["temperature"] >= 32:
        st.error("High temperature detected (≥ 32°C)! Exhaust fan activated (ON).")
    elif latest["temperature"] >= 30:
        st.warning("Elevated temperature detected! Monitoring hysteresis band (28–32°C).")
    else:
        st.success("Temperature is within the demo threshold.")

    soil = latest["soil_moisture"]
    if pd.notna(soil):
        if soil < 30:
            st.warning("🌱 Low soil moisture! Plants may need watering.")
        elif soil > 70:
            st.warning("💧 High soil moisture detected.")
        else:
            st.success("🌱 Soil moisture is within the demo range.")

    st.divider()

    # Environmental Monitoring (existing charts preserved)
    st.subheader("📊 Environmental Monitoring")

    chart_data = df.sort_values("id")

    chart_col1, chart_col2 = st.columns(2)
    with chart_col1:
        st.write("Temperature Trend")
        st.line_chart(chart_data.set_index("id")["temperature"])

    with chart_col2:
        st.write("Air Humidity Trend")
        st.line_chart(chart_data.set_index("id")["humidity"])

    chart_col3, chart_col4 = st.columns(2)
    with chart_col3:
        st.write("☀️ Light Intensity")
        st.line_chart(chart_data.set_index("id")["light"])

    with chart_col4:
        st.write("🌱 Soil Moisture Trend")
        st.line_chart(chart_data.set_index("id")["soil_moisture"])

    st.divider()

    st.subheader("📋 Recent Sensor Readings")
    st.dataframe(df.head(20), use_container_width=True)

else:
    st.warning(
        "No sensor readings available. "
        "Start the Python receiver (`python backend/receiver.py`) to collect data."
    )

st.divider()
st.caption("SmartPoly | Intelligent Polyhouse Monitoring · Simulated vs. Measured Data Architecture")
