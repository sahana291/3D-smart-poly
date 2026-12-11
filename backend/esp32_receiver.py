import json
import os
from pathlib import Path
import sys
import time

import serial

sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import create_table, insert_sensor_data, set_system_metadata

SERIAL_PORT = os.environ.get("SMARTPOLY_SERIAL_PORT", "COM3")
try:
    BAUD_RATE = int(os.environ.get("SMARTPOLY_BAUD_RATE", "115200"))
except ValueError:
    BAUD_RATE = 115200

MAX_SERIAL_LINE_BYTES = 1024

create_table()

print("SmartPoly ESP32 Receiver Started!")

esp32 = None
try:
    esp32 = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=2)
    time.sleep(2)
    set_system_metadata("HARDWARE", f"esp32_receiver.py ({SERIAL_PORT})")

    while True:
        raw_bytes = esp32.readline(MAX_SERIAL_LINE_BYTES + 1)
        if not raw_bytes:
            continue

        if len(raw_bytes) > MAX_SERIAL_LINE_BYTES:
            print("Rejected oversized serial payload.")
            continue

        line = raw_bytes.decode("utf-8", errors="replace").strip()
        if not line:
            continue

        try:
            data = json.loads(line)
            if not isinstance(data, dict):
                print("Rejected non-object serial payload.")
                continue

            data.setdefault("node_id", "ESP32_01")
            data.setdefault("fan_status", "OFF")

            insert_sensor_data(data, strict_fields=True)
            set_system_metadata("HARDWARE", f"esp32_receiver.py ({SERIAL_PORT})")
            print("Received valid hardware reading from", data["node_id"])

        except (json.JSONDecodeError, ValueError, TypeError) as exc:
            print("Rejected invalid sensor payload:", exc)

except serial.SerialException:
    print(f"Serial connection unavailable on configured port ({SERIAL_PORT}).")

except KeyboardInterrupt:
    print("Receiver stopped.")

finally:
    if esp32 is not None and esp32.is_open:
        esp32.close()
