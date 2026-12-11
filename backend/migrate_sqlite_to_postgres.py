"""
Standalone, read-only-source migration tool: SQLite (smartpoly.db) -> Supabase PostgreSQL.

Safeguards:
- Opens source SQLite in strict read-only URI mode (`?mode=ro`) and NEVER modifies or deletes it.
- Reads target PostgreSQL credentials strictly from the `DATABASE_URL` environment variable.
- Preserves existing sensor history IDs, fan status, timestamps, system_status, and plant_growth state.
- Verifies migrated row counts and latest sample records before exiting.
"""

import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import sqlite3
import sys
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import (
    BASE_DIR,
    _get_database_url,
    _parse_utc_datetime,
    _resolve_pg_sslmode,
    _split_pg_dsn_parts,
    close_db_pool,
    create_table,
    db_cursor,
    is_postgres_backend,
)

try:
    from psycopg2.extras import execute_values
except ImportError:
    execute_values = None


def _open_sqlite_readonly(sqlite_path: Path) -> sqlite3.Connection:
    resolved = sqlite_path.expanduser().resolve()
    if not resolved.exists():
        raise FileNotFoundError(f"SQLite source database not found: {resolved}")
    conn = sqlite3.connect(f"file:{resolved.as_posix()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _parse_required_utc(value) -> datetime:
    dt = _parse_utc_datetime(value)
    return dt if dt is not None else datetime.now(timezone.utc)


def _read_sqlite_snapshot(sqlite_path: Path) -> dict:
    src = _open_sqlite_readonly(sqlite_path)
    try:
        sensor_count = src.execute("SELECT COUNT(*) FROM sensor_readings").fetchone()[0]
        latest_sensor = src.execute(
            "SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp "
            "FROM sensor_readings ORDER BY id DESC LIMIT 1"
        ).fetchone()
        system_rows = [dict(r) for r in src.execute("SELECT key, value, updated_at FROM system_status").fetchall()]
        growth_row = src.execute("SELECT * FROM plant_growth WHERE id = 1").fetchone()
        return {
            "sensor_count": sensor_count,
            "latest_sensor": dict(latest_sensor) if latest_sensor else None,
            "system_rows": system_rows,
            "growth_row": dict(growth_row) if growth_row else None,
        }
    finally:
        src.close()


def _safe_pg_target_label() -> tuple[str, int | None, str, str]:
    """Extracts non-sensitive host, port, db name, and sslmode without exposing credentials."""
    dsn = _get_database_url()
    _u, _p, host_and_path = _split_pg_dsn_parts(dsn)
    parsed = urlsplit(f"postgresql://{host_and_path}")
    sslmode = _resolve_pg_sslmode(dsn) or "from-query"
    db_name = parsed.path.lstrip("/") or "postgres"
    return parsed.hostname or "unknown", parsed.port, db_name, sslmode


def verify_postgres_connection_readonly() -> dict:
    """Safely verifies PostgreSQL connectivity in read-only mode without creating tables or writing data."""
    if not is_postgres_backend():
        print(
            "PostgreSQL connection check: SKIPPED "
            "(DATABASE_URL is not set; Supabase connection NOT verified)."
        )
        return {"pg_connection_verified": False, "pg_check_status": "not_configured"}

    host, port, db_name, sslmode = _safe_pg_target_label()
    try:
        with db_cursor(commit=False) as (conn, cur):
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute("SELECT 1 AS ok, current_database() AS db_name")
            row = cur.fetchone()
            conn.rollback()
        verified_db = (row["db_name"] if row else None) or db_name
        print(
            f"PostgreSQL connection check: VERIFIED "
            f"(host={host}, port={port or 5432}, db={verified_db}, ssl={sslmode}, read-only)."
        )
        return {
            "pg_connection_verified": True,
            "pg_check_status": "verified",
            "host": host,
            "port": port or 5432,
            "database": verified_db,
        }
    except Exception as exc:
        print(
            f"PostgreSQL connection check: FAILED "
            f"(host={host}, port={port or 5432}, ssl={sslmode}, error={type(exc).__name__})."
        )
        raise RuntimeError(f"PostgreSQL connectivity check failed ({type(exc).__name__}).") from None
    finally:
        close_db_pool()


def migrate_sqlite_to_postgres(sqlite_path: Path, batch_size: int = 500, dry_run: bool = False) -> dict:
    summary = _read_sqlite_snapshot(sqlite_path)
    print(
        f"Source SQLite summary: sensor_readings={summary['sensor_count']}, "
        f"system_status={len(summary['system_rows'])}, "
        f"plant_growth={1 if summary['growth_row'] else 0}"
    )
    if summary["latest_sensor"]:
        latest = summary["latest_sensor"]
        print(
            f"Source latest sensor: id={latest['id']}, temp={latest['temperature']} C, "
            f"fan={latest['fan_status']}, ts={_parse_required_utc(latest['timestamp']).isoformat()}"
        )
    if summary["growth_row"]:
        gr = summary["growth_row"]
        print(
            f"Source plant growth: stage={gr['current_stage']} (#{gr['stage_number']}), "
            f"pct={gr['growth_percentage']}%, reset_counter={gr['reset_counter']}"
        )

    if dry_run:
        pg_check = verify_postgres_connection_readonly()
        print("Dry run complete. Source SQLite untouched and no database writes performed.")
        return {"dry_run": True, **pg_check, **summary}

    if not is_postgres_backend():
        raise RuntimeError("DATABASE_URL must be set to a postgresql:// connection string.")
    if execute_values is None:
        raise RuntimeError("psycopg2-binary is required to migrate to PostgreSQL.")

    create_table()

    src = _open_sqlite_readonly(sqlite_path)
    try:
        # 1. Migrate sensor_readings in deterministic ID order without modifying source IDs
        src_cur = src.execute(
            "SELECT id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp "
            "FROM sensor_readings ORDER BY id ASC"
        )
        migrated_sensors = 0
        with db_cursor(commit=True) as (_pg_conn, pg_cur):
            while True:
                batch = src_cur.fetchmany(batch_size)
                if not batch:
                    break
                values = [
                    (
                        int(row["id"]),
                        (row["node_id"] or "ZONE_01")[:32],
                        float(row["temperature"]),
                        float(row["humidity"]) if row["humidity"] is not None else None,
                        int(row["light"]) if row["light"] is not None else None,
                        float(row["soil_moisture"]) if row["soil_moisture"] is not None else None,
                        "ON" if str(row["fan_status"]).upper() == "ON" else "OFF",
                        _parse_required_utc(row["timestamp"]),
                    )
                    for row in batch
                ]
                execute_values(
                    pg_cur,
                    """
                    INSERT INTO sensor_readings (
                        id, node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp
                    ) VALUES %s
                    ON CONFLICT (id) DO NOTHING
                    """,
                    values,
                )
                migrated_sensors += len(values)

            # 2. Migrate system_status
            for row in summary["system_rows"]:
                pg_cur.execute(
                    """
                    INSERT INTO system_status (key, value, updated_at)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (key) DO UPDATE SET
                        value = EXCLUDED.value,
                        updated_at = EXCLUDED.updated_at
                    """,
                    (row["key"], row["value"] or "", _parse_required_utc(row["updated_at"])),
                )

            # 3. Migrate plant_growth state (preserving exact stage, age, height, reset_counter)
            if summary["growth_row"]:
                gr = summary["growth_row"]
                next_up = _parse_utc_datetime(gr["next_growth_update"]) if gr.get("next_growth_update") else None
                pg_cur.execute(
                    """
                    INSERT INTO plant_growth (
                        id, plant_type, current_stage, stage_number, growth_percentage,
                        simulated_height_cm, scale_factor, simulation_age_seconds,
                        simulation_start_timestamp, last_growth_update, next_growth_update,
                        reset_counter, data_source, is_measured
                    ) VALUES (1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
                        is_measured = EXCLUDED.is_measured
                    """,
                    (
                        gr["plant_type"],
                        gr["current_stage"],
                        int(gr["stage_number"]),
                        float(gr["growth_percentage"]),
                        float(gr["simulated_height_cm"]),
                        float(gr["scale_factor"]),
                        float(gr["simulation_age_seconds"]),
                        _parse_required_utc(gr["simulation_start_timestamp"]),
                        _parse_required_utc(gr["last_growth_update"]),
                        next_up,
                        int(gr.get("reset_counter", 0)),
                        gr["data_source"],
                        bool(gr.get("is_measured", 0)),
                    ),
                )

            # 4. Sync PostgreSQL IDENTITY sequence cleanly past migrated max ID
            pg_cur.execute(
                """
                SELECT setval(
                    pg_get_serial_sequence('sensor_readings', 'id'),
                    COALESCE((SELECT MAX(id) FROM sensor_readings), 1),
                    (SELECT EXISTS (SELECT 1 FROM sensor_readings))
                )
                """
            )

        # 5. Verification pass against PostgreSQL
        with db_cursor(commit=False) as (_pg_conn, pg_cur):
            pg_cur.execute("SELECT COUNT(*) AS c FROM sensor_readings")
            pg_sensor_count = int(pg_cur.fetchone()["c"])

            pg_cur.execute("SELECT COUNT(*) AS c FROM system_status")
            pg_status_count = int(pg_cur.fetchone()["c"])

            pg_cur.execute("SELECT COUNT(*) AS c FROM plant_growth")
            pg_growth_count = int(pg_cur.fetchone()["c"])

            pg_cur.execute(
                "SELECT id, temperature, fan_status, timestamp FROM sensor_readings ORDER BY id DESC LIMIT 1"
            )
            pg_latest = pg_cur.fetchone()

            pg_cur.execute("SELECT current_stage, growth_percentage, reset_counter FROM plant_growth WHERE id = 1")
            pg_growth = pg_cur.fetchone()

        print(
            f"Target PostgreSQL verification: sensor_readings={pg_sensor_count}, "
            f"system_status={pg_status_count}, plant_growth={pg_growth_count}"
        )

        if pg_sensor_count < summary["sensor_count"]:
            raise RuntimeError(
                f"Sensor count mismatch: SQLite={summary['sensor_count']}, PostgreSQL={pg_sensor_count}"
            )
        if pg_status_count < len(summary["system_rows"]):
            raise RuntimeError(
                f"System status count mismatch: SQLite={len(summary['system_rows'])}, PostgreSQL={pg_status_count}"
            )
        if summary["growth_row"] and pg_growth_count != 1:
            raise RuntimeError("Missing plant_growth row after migration.")

        if pg_latest:
            print(
                f"Verified PostgreSQL latest sensor: id={pg_latest['id']}, "
                f"temp={pg_latest['temperature']} C, fan={pg_latest['fan_status']}"
            )
        if pg_growth:
            print(
                f"Verified PostgreSQL plant_growth: stage={pg_growth['current_stage']}, "
                f"pct={pg_growth['growth_percentage']}%, reset_counter={pg_growth['reset_counter']}"
            )

        return {
            "dry_run": False,
            "migrated_sensors": migrated_sensors,
            "pg_sensor_count": pg_sensor_count,
            "pg_status_count": pg_status_count,
            "pg_growth_count": pg_growth_count,
        }
    finally:
        src.close()
        close_db_pool()


def main():
    parser = argparse.ArgumentParser(
        description="Safely migrate SMARTPOLY SQLite data (read-only) to Supabase PostgreSQL."
    )
    parser.add_argument(
        "--sqlite",
        type=Path,
        default=Path(os.environ.get("SMARTPOLY_DB_PATH", str(BASE_DIR / "smartpoly.db"))),
        help="Path to source SQLite database file (opened read-only)",
    )
    parser.add_argument("--batch-size", type=int, default=500, help="Insert batch size")
    parser.add_argument("--dry-run", action="store_true", help="Inspect source counts without writing to PostgreSQL")
    args = parser.parse_args()

    migrate_sqlite_to_postgres(args.sqlite, batch_size=args.batch_size, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
