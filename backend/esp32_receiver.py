import serial
import json
import time
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

from database import create_table, insert_sensor_data, set_system_metadata

# Change COM port according to your ESP32
SERIAL_PORT = "COM3"
BAUD_RATE = 115200

create_table()

print("SmartPoly ESP32 Receiver Started!")

try:
    esp32 = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=2)
    time.sleep(2)
    set_system_metadata("HARDWARE", f"esp32_receiver.py ({SERIAL_PORT})")

    while True:
        line = esp32.readline().decode("utf-8").strip()

        if line:
            try:
                data = json.loads(line)

                if "temperature" in data:
                    data.setdefault("fan_status", "OFF")
                    insert_sensor_data(data)
                    set_system_metadata("HARDWARE", f"esp32_receiver.py ({SERIAL_PORT})")

                    print("Received:", data)

            except json.JSONDecodeError:
                print("Invalid sensor data:", line)

except serial.SerialException as e:
    print("Serial connection error:", e)

except KeyboardInterrupt:
    print("Receiver stopped.")

finally:
    if 'esp32' in locals() and esp32.is_open:
        esp32.close()
