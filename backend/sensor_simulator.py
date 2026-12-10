import random
from datetime import datetime

def generate_sensor_data():
    return {
        "node_id": "ZONE_01",
        "temperature": round(random.uniform(25, 38), 2),
        "humidity": round(random.uniform(45, 85), 2),
        "light": random.randint(500, 3000),
        "soil_moisture": round(random.uniform(20, 80), 2),
        "timestamp": datetime.now().isoformat()
    }

if __name__ == "__main__":
    print(generate_sensor_data())
