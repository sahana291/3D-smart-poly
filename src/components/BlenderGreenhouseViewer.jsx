import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { GREENHOUSE_MODELS } from '../config/greenhouseMapping';
import { inspectGlbScene, logInventoryToDevConsole } from '../utils/glbInspector';

const glbPromiseCache = new Map();
const loggedModels = new Set();

// Smooth 400 ms transition (200 ms fade-out + 200 ms fade-in), zero simultaneous display
const FADE_OUT_DURATION = 0.2;
const FADE_IN_DURATION = 0.2;

// Realistic exhaust fan angular velocity (rad/s) and inertia damping
const FAN_TARGET_RAD_PER_SEC = 14.0;
const FAN_SPIN_UP_LAMBDA = 3.4;
const FAN_COAST_DOWN_LAMBDA = 1.9;

function loadGlbCached(modelPath) {
  if (!glbPromiseCache.has(modelPath)) {
    const loader = new GLTFLoader();
    const promise = new Promise((resolve, reject) => {
      loader.load(
        modelPath,
        (gltf) => resolve(gltf),
        undefined,
        (err) => {
          glbPromiseCache.delete(modelPath);
          reject(err);
        }
      );
    });
    glbPromiseCache.set(modelPath, promise);
  }
  return glbPromiseCache.get(modelPath);
}

function isTulsiPlantCluster(object) {
  let hasLeafMesh = false;
  object.traverse((child) => {
    if (child.isMesh) {
      const nameLower = (child.name || '').toLowerCase();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const hasLeafMat = mats.some((m) => (m?.name || '').toLowerCase().includes('leaf'));
      if (nameLower.includes('leaf') || hasLeafMat) {
        hasLeafMesh = true;
      }
    }
  });
  return hasLeafMesh;
}

/**
 * Prepares a persistent stage wrapper for a GLB without modifying geometry or relative transforms.
 * Separately indexes:
 * - `fanBladeMesh` (`fan` rotor) while keeping `Plane001` (housing) stationary.
 * - `plantClusters` (`Sketchfab_model001..011`) anchored at soil plane y = 0 for upward growth scaling,
 *   plus individual `leaf*` nodes for subtle breeze motion.
 */
function prepareStageModel(gltf, variantKey, modelPath, initialGrowthScale) {
  if (import.meta.env.DEV && !loggedModels.has(modelPath)) {
    loggedModels.add(modelPath);
    const inventory = inspectGlbScene(gltf.scene, modelPath);
    logInventoryToDevConsole(inventory);
  }

  const clonedScene = gltf.scene.clone(true);
  clonedScene.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(clonedScene);
  const rawCenter = new THREE.Vector3();
  const rawSize = new THREE.Vector3();
  rawBox.getCenter(rawCenter);
  rawBox.getSize(rawSize);

  const materialRecords = [];
  const seenMaterials = new Set();

  clonedScene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((mat) => {
      if (!mat) return mat;
      const instancedMat = mat.clone();
      if (!seenMaterials.has(instancedMat)) {
        seenMaterials.add(instancedMat);
        materialRecords.push({
          material: instancedMat,
          originalTransparent: Boolean(mat.transparent),
          originalOpacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
          originalDepthWrite: mat.depthWrite,
        });
      }
      return instancedMat;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });

  // 1. Identify separated exhaust fan rotor mesh (`Plane001` remains stationary)
  const fanBladeMesh = clonedScene.getObjectByName('fan') || null;
  if (import.meta.env.DEV && !fanBladeMesh) {
    console.warn(`[SMARTPOLY] Exhaust fan rotor mesh "fan" not found in ${modelPath}`);
  }

  // 2. Identify Tulsi plant root groups (`Sketchfab_model001..011`), keeping sensors untouched
  const plantClusters = [];
  clonedScene.children.forEach((child, idx) => {
    if (!isTulsiPlantCluster(child)) return;

    const leaves = [];
    child.traverse((node) => {
      if (!node.isMesh && /^leaf/i.test(node.name || '')) {
        leaves.push({
          node,
          baseRotX: node.rotation.x,
          baseRotZ: node.rotation.z,
          phase: idx * 0.73 + leaves.length * 0.59,
        });
      }
    });

    const baseScale = child.scale.clone();
    child.scale.copy(baseScale).multiplyScalar(initialGrowthScale);

    plantClusters.push({
      node: child,
      baseScale,
      leaves,
    });
  });

  const stageGroup = new THREE.Group();
  stageGroup.name = `GreenhouseStage_${variantKey}`;
  // Ground at Y = 0 and center around X = 0, Z = 0 without altering internal Blender coordinates
  clonedScene.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  stageGroup.add(clonedScene);
  stageGroup.visible = false;

  return {
    variantKey,
    stageGroup,
    fanBladeMesh,
    plantClusters,
    materialRecords,
    boundsSize: [rawSize.x, rawSize.y, rawSize.z],
    targetCenter: [0, rawSize.y * 0.5, 0],
  };
}

function applyFadeOpacity(materialRecords, factor) {
  const clamped = THREE.MathUtils.clamp(factor, 0, 1);
  const isAtRest = clamped >= 0.999;

  for (let i = 0; i < materialRecords.length; i += 1) {
    const rec = materialRecords[i];
    const mat = rec.material;
    if (isAtRest) {
      if (mat.transparent !== rec.originalTransparent) {
        mat.transparent = rec.originalTransparent;
        mat.needsUpdate = true;
      }
      mat.opacity = rec.originalOpacity;
      mat.depthWrite = rec.originalDepthWrite;
    } else {
      if (!mat.transparent) {
        mat.transparent = true;
        mat.needsUpdate = true;
      }
      mat.opacity = rec.originalOpacity * clamped;
      mat.depthWrite = rec.originalTransparent ? false : rec.originalDepthWrite;
    }
  }
}

export default function BlenderGreenhouseViewer({
  isOpen = false,
  fanStatus = 'OFF',
  growthScale = 0.18,
  onInitialLoaded,
  onBoundsChange,
  onError,
}) {
  const targetVariant = isOpen ? 'open' : 'closed';

  const [persistentRoot] = useState(() => {
    const root = new THREE.Group();
    root.name = 'GreenhousePersistentRoot';
    return root;
  });

  const stagesRef = useRef({ closed: null, open: null });
  const activeVariantRef = useRef('closed');
  const targetVariantRef = useRef(targetVariant);
  const fanStatusRef = useRef(fanStatus);
  const targetGrowthScaleRef = useRef(growthScale);
  const currentGrowthScaleRef = useRef(growthScale);

  const fadePhaseRef = useRef('idle');
  const fadeProgressRef = useRef(1);
  const fanSpeedRef = useRef(0);
  const fanAngleRef = useRef(0);
  const swayClockRef = useRef(0);
  const initialReportedRef = useRef(false);
  const [readyVersion, setReadyVersion] = useState(0);

  targetVariantRef.current = targetVariant;
  fanStatusRef.current = fanStatus;
  targetGrowthScaleRef.current = growthScale;

  useEffect(() => {
    let mounted = true;

    Promise.all([
      loadGlbCached(GREENHOUSE_MODELS.closed.path).then((gltf) => {
        if (!mounted) return;
        const prepared = prepareStageModel(
          gltf,
          'closed',
          GREENHOUSE_MODELS.closed.path,
          currentGrowthScaleRef.current
        );
        prepared.stageGroup.visible = true;
        stagesRef.current.closed = prepared;
        persistentRoot.add(prepared.stageGroup);
        setReadyVersion((v) => v + 1);

        if (!initialReportedRef.current) {
          initialReportedRef.current = true;
          onBoundsChange?.({
            variant: 'closed',
            size: prepared.boundsSize,
            target: prepared.targetCenter,
          });
          onInitialLoaded?.();
        }
      }),
      loadGlbCached(GREENHOUSE_MODELS.open.path).then((gltf) => {
        if (!mounted) return;
        const prepared = prepareStageModel(
          gltf,
          'open',
          GREENHOUSE_MODELS.open.path,
          currentGrowthScaleRef.current
        );
        prepared.stageGroup.visible = false;
        stagesRef.current.open = prepared;
        persistentRoot.add(prepared.stageGroup);
        setReadyVersion((v) => v + 1);
      }),
    ]).catch((err) => {
      if (!mounted) return;
      onError?.(err);
    });

    return () => {
      mounted = false;
      const closedStage = stagesRef.current.closed;
      const openStage = stagesRef.current.open;
      if (closedStage) persistentRoot.remove(closedStage.stageGroup);
      if (openStage) persistentRoot.remove(openStage.stageGroup);
    };
  }, [onBoundsChange, onError, onInitialLoaded, persistentRoot]);

  useEffect(() => {
    const desired = targetVariant;
    const current = activeVariantRef.current;

    if (desired !== current) {
      if (stagesRef.current[desired] && stagesRef.current[current]) {
        fadePhaseRef.current = 'fading-out';
      }
    } else if (fadePhaseRef.current === 'fading-out') {
      fadePhaseRef.current = 'fading-in';
    }
  }, [targetVariant, readyVersion]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    swayClockRef.current += dt;

    // 1. Automatic 3D exhaust fan rotor animation driven strictly by backend fan_status
    const goalSpeed = fanStatusRef.current === 'ON' ? FAN_TARGET_RAD_PER_SEC : 0;
    if (goalSpeed > 0) {
      fanSpeedRef.current = THREE.MathUtils.damp(
        fanSpeedRef.current,
        goalSpeed,
        FAN_SPIN_UP_LAMBDA,
        dt
      );
    } else {
      fanSpeedRef.current = THREE.MathUtils.damp(
        fanSpeedRef.current,
        0,
        FAN_COAST_DOWN_LAMBDA,
        dt
      );
      if (fanSpeedRef.current < 0.015) {
        fanSpeedRef.current = 0;
      }
    }

    if (fanSpeedRef.current > 0) {
      fanAngleRef.current = (fanAngleRef.current + fanSpeedRef.current * dt) % (Math.PI * 2);
    }

    const closedFan = stagesRef.current.closed?.fanBladeMesh;
    const openFan = stagesRef.current.open?.fanBladeMesh;
    if (closedFan) closedFan.rotation.z = fanAngleRef.current;
    if (openFan) openFan.rotation.z = fanAngleRef.current;

    // 2. Gradual Tulsi plant growth scaling from soil base (y = 0) + subtle natural leaf motion
    currentGrowthScaleRef.current = THREE.MathUtils.damp(
      currentGrowthScaleRef.current,
      targetGrowthScaleRef.current,
      3.0,
      dt
    );

    const airflowBoost = 1 + (fanSpeedRef.current / FAN_TARGET_RAD_PER_SEC) * 0.65;
    const swayAmplitude = 0.014 * (0.35 + 0.65 * currentGrowthScaleRef.current) * airflowBoost;
    const t = swayClockRef.current * (1.25 * airflowBoost);

    for (const stageKey of ['closed', 'open']) {
      const stage = stagesRef.current[stageKey];
      if (!stage) continue;

      const clusters = stage.plantClusters;
      for (let i = 0; i < clusters.length; i += 1) {
        const plant = clusters[i];
        plant.node.scale.copy(plant.baseScale).multiplyScalar(currentGrowthScaleRef.current);

        // Apply subtle breeze motion only on the currently visible model
        if (stage.stageGroup.visible) {
          const leaves = plant.leaves;
          for (let j = 0; j < leaves.length; j += 1) {
            const leaf = leaves[j];
            leaf.node.rotation.x = leaf.baseRotX + Math.sin(t + leaf.phase) * swayAmplitude;
            leaf.node.rotation.z = leaf.baseRotZ + Math.cos(t * 0.85 + leaf.phase) * swayAmplitude * 0.7;
          }
        }
      }
    }

    // 3. Smooth 400 ms single-model transition without simultaneous visibility
    const activeStage = stagesRef.current[activeVariantRef.current];
    if (!activeStage) return;

    const phase = fadePhaseRef.current;
    if (phase === 'fading-out') {
      fadeProgressRef.current = Math.max(0, fadeProgressRef.current - dt / FADE_OUT_DURATION);
      const eased =
        fadeProgressRef.current * fadeProgressRef.current * (3 - 2 * fadeProgressRef.current);
      applyFadeOpacity(activeStage.materialRecords, eased);

      if (fadeProgressRef.current <= 0.001) {
        const nextKey = targetVariantRef.current;
        const nextStage = stagesRef.current[nextKey];
        if (nextStage) {
          activeStage.stageGroup.visible = false;
          applyFadeOpacity(activeStage.materialRecords, 1);

          applyFadeOpacity(nextStage.materialRecords, 0);
          nextStage.stageGroup.visible = true;

          activeVariantRef.current = nextKey;
          fadeProgressRef.current = 0;
          fadePhaseRef.current = 'fading-in';

          onBoundsChange?.({
            variant: nextKey,
            size: nextStage.boundsSize,
            target: nextStage.targetCenter,
          });
        }
      }
    } else if (phase === 'fading-in') {
      fadeProgressRef.current = Math.min(1, fadeProgressRef.current + dt / FADE_IN_DURATION);
      const eased =
        fadeProgressRef.current * fadeProgressRef.current * (3 - 2 * fadeProgressRef.current);
      applyFadeOpacity(activeStage.materialRecords, eased);

      if (fadeProgressRef.current >= 0.999) {
        fadeProgressRef.current = 1;
        fadePhaseRef.current = 'idle';
        applyFadeOpacity(activeStage.materialRecords, 1);
      }
    }
  });

  return <primitive object={persistentRoot} />;
}
