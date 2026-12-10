/**
 * Dual-GLB configuration for SMARTPOLY 3D Greenhouse Digital Twin.
 *
 * - `closed`: `public/models/flowerVaseclosed.glb` — initial assembled state.
 * - `open`:   `public/models/flowerVase.glb`       — separated upper canopy & base state.
 *
 * Original Blender geometry, materials, and internal object transforms are preserved intact.
 */

export const GREENHOUSE_MODELS = {
  closed: {
    id: 'closed',
    path: '/models/flowerVaseclosed.glb',
    defaultSize: [0.8001, 1.0972, 1.2039],
  },
  open: {
    id: 'open',
    path: '/models/flowerVase.glb',
    defaultSize: [1.8, 1.1, 1.2],
  },
};

// Consistent 3/4 isometric-style engineering viewing angle
export const HOME_VIEW_DIRECTION = [0.58, 0.36, 0.84];

// Target bounding-box NDC fill so the arched greenhouse occupies ~75% of the viewport
export const TARGET_VIEWPORT_FILL = 0.77;

export const CAMERA_FOV = 36;
export const CAMERA_MIN_DISTANCE = 0.65;
export const CAMERA_MAX_DISTANCE = 14.0;
