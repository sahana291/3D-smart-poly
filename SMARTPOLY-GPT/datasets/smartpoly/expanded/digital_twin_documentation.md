# 3D Digital Twin Documentation (`Greenhouse3D.jsx`, `BlenderGreenhouseViewer.jsx`, `RoseGreenhouse3D.jsx`)

## 1. Dual-Model Greenhouse Architecture
SMARTPOLY provides interactive WebGL 3D Digital Twins for both **Tulsi** and **Rose** using Three.js (`0.169.0`), React Three Fiber (`8.17.10`), and `@react-three/drei` (`9.117.3`):

### 1.1 Tulsi Blender GLB Digital Twin (`BlenderGreenhouseViewer.jsx`, `greenhouseMapping.js`)
Uses two unmodified Blender-exported GLB files inside `public/models/`:
- **`flowerVaseclosed.glb`** (`defaultSize: [0.8001, 1.0972, 1.2039]`): Initial assembled greenhouse with the arched polythene canopy enclosing the rectangular base.
- **`flowerVase.glb`** (`defaultSize: [1.8, 1.1, 1.2]`): Open/exploded state displaying the canopy and base separated cleanly.
- **Open/Close Crossfade**: Smooth `400 ms` transition (`FADE_OUT_DURATION = 0.2 s` + `FADE_IN_DURATION = 0.2 s`) ensuring both models are never displayed simultaneously.
- **Dev Console Scene Inspection (`src/utils/glbInspector.js`)**: `inspectGlbScene()` traverses loaded GLB nodes and logs bounding boxes, vertex counts, materials, and parent-child hierarchies strictly to the dev console without mutating geometry.

### 1.2 Live 3D Behavioral Synchronization
- **Exhaust Fan Blade Rotation**: Locates mesh `fan` while keeping housing `Plane001` fixed. Spins up smoothly (`FAN_TARGET_RAD_PER_SEC = 14.0 rad/s`, `FAN_SPIN_UP_LAMBDA = 3.4`) when `fan_status === "ON"` and coasts down (`FAN_COAST_DOWN_LAMBDA = 1.9`) when `"OFF"`.
- **Tulsi Accelerated Growth Animation**: `isTulsiPlantCluster()` identifies leaf-bearing plant clusters (`Sketchfab_model001..011`) grounded at `y = 0` and scales them smoothly using `growthScale` (`0.18` in Stage 1 Seedling up to `1.00` in Stage 5 Mature) alongside gentle leaf breeze oscillation. Sensors remain unscaled.

### 1.3 Rose Procedural 3D Digital Twin (`ProceduralRosePlant.jsx`, `RoseSceneModel.jsx`, `RoseGreenhouse3D.jsx`)
Because no Blender Rose GLB was present, `ProceduralRosePlant.jsx` procedurally builds stems, serrated-style curved `THREE.ShapeGeometry` leaves, sepals, calyxes, closed buds, and cupped open rose blooms that grow dynamically in height, foliage density, and bloom opening across growth stages inside the shared `60 × 40 cm` greenhouse enclosure frame.

## 2. Camera Framing, Controls & Lighting
- **`solveFramingDistance()`**: Binary-searches perspective camera distance over 8 bounding-box corners so the greenhouse occupies `TARGET_VIEWPORT_FILL = 0.77` (~75% of viewport) at `CAMERA_FOV = 36`, `HOME_VIEW_DIRECTION = [0.58, 0.36, 0.84]`, `CAMERA_MIN_DISTANCE = 0.65`, `CAMERA_MAX_DISTANCE = 14.0`.
- **User Interactions**: 360° OrbitControls rotation, zoom, pan, touch gestures, **OPEN / CLOSE GREENHOUSE** toggle, **RESET CAMERA**, **FULLSCREEN**, and responsive `CanopyOverviewKpis` + `CanopyTemperatureCard` overlays.
- **Studio Lighting**: Uses `@react-three/drei` `Environment` (`Lightformer` panels) + directional shadow-casting lighting + `ContactShadows` over warm background `#F4F3ED` / `#F5F6F1`.
