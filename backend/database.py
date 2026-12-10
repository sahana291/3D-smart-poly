from datetime import datetime, timezone
import os
from pathlib import Path
import sqlite3

from growth_simulator import compute_growth_state

BASE_DIR = Path(__file__).resolve().parent.parent
DB_NAME = Path(os.environ.get("SMARTPOLY_DB_PATH", str(BASE_DIR / "smartpoly.db")))


def get_connection():
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn


def create_table():
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    cursor = conn.cursor()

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

    # Check existing columns
    cursor.execute("PRAGMA table_info(sensor_readings)")
    columns = [row[1] for row in cursor.fetchall()]

    # Add missing columns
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

    # Metadata table to cleanly separate SIMULATION MODE vs HARDWARE MODE
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS system_status (
            key TEXT PRIMARY KEY,
            value TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Persistent accelerated Tulsi plant growth state (never reset on web refresh)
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

    # Seed initial plant_growth row once if missing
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

    conn.commit()
    conn.close()

    print("SmartPoly database created successfully!")


def set_system_metadata(mode: str, data_source: str):
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    cursor = conn.cursor()
    cursor.executemany(
        """
        INSERT INTO system_status (key, value, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = CURRENT_TIMESTAMP
        """,
        [
            ("mode", mode),
            ("data_source", data_source),
        ],
    )
    conn.commit()
    conn.close()


def get_system_metadata():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT key, value, updated_at FROM system_status")
    rows = {row["key"]: {"value": row["value"], "updated_at": row["updated_at"]} for row in cursor.fetchall()}
    conn.close()
    return rows


def get_plant_growth():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM plant_growth WHERE id = 1")
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    result = dict(row)
    result["is_measured"] = bool(result.get("is_measured", 0))
    return result


def save_plant_growth(state: dict):
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    cursor = conn.cursor()
    cursor.execute(
        """
        UPDATE plant_growth
        SET plant_type = ?,
            current_stage = ?,
            stage_number = ?,
            growth_percentage = ?,
            simulated_height_cm = ?,
            scale_factor = ?,
            simulation_age_seconds = ?,
            simulation_start_timestamp = ?,
            last_growth_update = ?,
            next_growth_update = ?,
            data_source = ?,
            is_measured = ?
        WHERE id = 1
        """,
        (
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
            1 if state.get("is_measured") else 0,
        ),
    )
    conn.commit()
    conn.close()


def reset_plant_growth():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COALESCE(reset_counter, 0) AS rc FROM plant_growth WHERE id = 1")
    row = cursor.fetchone()
    next_rc = (row["rc"] + 1) if row else 1

    now_utc = datetime.now(timezone.utc)
    initial = compute_growth_state(0.0, now_utc.isoformat(), now_utc)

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
    conn.commit()
    conn.close()
    return get_plant_growth()


def insert_sensor_data(data):
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    cursor = conn.cursor()

    cursor.execute("""
        INSERT INTO sensor_readings
        (node_id, temperature, humidity, light, soil_moisture, fan_status)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (
        data["node_id"],
        data["temperature"],
        data["humidity"],
        data["light"],
        data["soil_moisture"],
        data.get("fan_status", "OFF")
    ))

    conn.commit()
    conn.close()


def get_sensor_data():
    conn = sqlite3.connect(DB_NAME, timeout=10.0)
    cursor = conn.cursor()

    cursor.execute("""
        SELECT * FROM sensor_readings
        ORDER BY id DESC
    """)

    data = cursor.fetchall()
    conn.close()

    return data


def get_latest_sensor_reading():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT 1
    """)
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


def get_recent_sensor_readings(limit: int = 50):
    safe_limit = max(1, min(int(limit), 500))
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
        FROM sensor_readings
        ORDER BY id DESC
        LIMIT ?
    """, (safe_limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


if __name__ == "__main__":
    create_table()
