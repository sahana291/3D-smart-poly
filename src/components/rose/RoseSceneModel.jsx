import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { GREENHOUSE_MODELS } from '../../config/greenhouseMapping';
import { applyRealLifeRoseGrowth, buildProceduralRoseGarden } from './ProceduralRosePlant';

const roseGlbCache = new Map();

const FADE_OUT_DURATION = 0.2;
const FADE_IN_DURATION = 0.2;
const FAN_TARGET_RAD_PER_SEC = 14.0;
const FAN_SPIN_UP_LAMBDA = 3.4;
const FAN_COAST_DOWN_LAMBDA = 1.9;

function loadGlbCached(modelPath) {
  if (!roseGlbCache.has(modelPath)) {
    const loader = new GLTFLoader();
    const promise = new Promise((resolve, reject) => {
      loader.load(
        modelPath,
        (gltf) => resolve(gltf),
        undefined,
        (err) => {
          roseGlbCache.delete(modelPath);
          reject(err);
        }
      );
    });
    roseGlbCache.set(modelPath, promise);
  }
  return roseGlbCache.get(modelPath);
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

function prepareRoseStage(gltf, variantKey, initialProgress01) {
  const clonedScene = gltf.scene.clone(true);
  clonedScene.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(clonedScene);
  const rawCenter = new THREE.Vector3();
  const rawSize = new THREE.Vector3();
  rawBox.getCenter(rawCenter);
  rawBox.getSize(rawSize);

  clonedScene.children.forEach((child) => {
    if (isTulsiPlantCluster(child)) {
      child.visible = false;
    }
  });

  const roseData = buildProceduralRoseGarden();
  applyRealLifeRoseGrowth(roseData, initialProgress01);
  clonedScene.add(roseData.group);

  const materialRecords = [];
  const seenMaterials = new Set();

  clonedScene.traverse((obj) => {
    if (!obj.isMesh) return;
    const isCanopy = obj.name === 'Cylinder';
    obj.castShadow = !isCanopy;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((mat) => {
      if (!mat) return mat;
      const instancedMat = mat.clone();

      if (isCanopy) {
        instancedMat.transparent = true;
        instancedMat.opacity = 0.28;
        instancedMat.roughness = 0.25;
        instancedMat.depthWrite = false;
      }

      if (!seenMaterials.has(instancedMat)) {
        seenMaterials.add(instancedMat);
        materialRecords.push({
          material: instancedMat,
          originalTransparent: Boolean(instancedMat.transparent),
          originalOpacity: typeof instancedMat.opacity === 'number' ? instancedMat.opacity : 1,
          originalDepthWrite: instancedMat.depthWrite,
        });
      }
      return instancedMat;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });

  const fanBladeMesh = clonedScene.getObjectByName('fan') || null;

  const stageGroup = new THREE.Group();
  stageGroup.name = `RoseGreenhouseStage_${variantKey}`;
  clonedScene.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  stageGroup.add(clonedScene);
  stageGroup.visible = false;

  return {
    variantKey,
    stageGroup,
    fanBladeMesh,
    roseData,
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

export default function RoseSceneModel({
  isOpen = false,
  fanStatus = 'OFF',
  growthProgress = 0.0,
  onInitialLoaded,
  onBoundsChange,
  onError,
}) {
  const targetVariant = isOpen ? 'open' : 'closed';

  const [persistentRoot] = useState(() => {
    const root = new THREE.Group();
    root.name = 'RosePersistentRoot';
    return root;
  });

  const stagesRef = useRef({ closed: null, open: null });
  const activeVariantRef = useRef('closed');
  const targetVariantRef = useRef(targetVariant);
  const fanStatusRef = useRef(fanStatus);
  const targetProgressRef = useRef(growthProgress);
  const currentProgressRef = useRef(growthProgress);

  const fadePhaseRef = useRef('idle');
  const fadeProgressRef = useRef(1);
  const fanSpeedRef = useRef(0);
  const fanAngleRef = useRef(0);
  const swayClockRef = useRef(0);
  const initialReportedRef = useRef(false);
  const [readyVersion, setReadyVersion] = useState(0);

  targetVariantRef.current = targetVariant;
  fanStatusRef.current = fanStatus;
  targetProgressRef.current = growthProgress;

  useEffect(() => {
    let mounted = true;

    Promise.all([
      loadGlbCached(GREENHOUSE_MODELS.closed.path).then((gltf) => {
        if (!mounted) return;
        const prepared = prepareRoseStage(gltf, 'closed', currentProgressRef.current);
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
        const prepared = prepareRoseStage(gltf, 'open', currentProgressRef.current);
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

    // 1. Exhaust fan rotor animation driven strictly by backend fan_status
    const goalSpeed = fanStatusRef.current === 'ON' ? FAN_TARGET_RAD_PER_SEC : 0;
    if (goalSpeed > 0) {
      fanSpeedRef.current = THREE.MathUtils.damp(fanSpeedRef.current, goalSpeed, FAN_SPIN_UP_LAMBDA, dt);
    } else {
      fanSpeedRef.current = THREE.MathUtils.damp(fanSpeedRef.current, 0, FAN_COAST_DOWN_LAMBDA, dt);
      if (fanSpeedRef.current < 0.015) fanSpeedRef.current = 0;
    }

    if (fanSpeedRef.current > 0) {
      fanAngleRef.current = (fanAngleRef.current + fanSpeedRef.current * dt) % (Math.PI * 2);
    }

    const closedFan = stagesRef.current.closed?.fanBladeMesh;
    const openFan = stagesRef.current.open?.fanBladeMesh;
    if (closedFan) closedFan.rotation.z = fanAngleRef.current;
    if (openFan) openFan.rotation.z = fanAngleRef.current;

    // 2. Real-life multi-stage Rose biological growth + gentle breeze sway
    currentProgressRef.current = THREE.MathUtils.damp(
      currentProgressRef.current,
      targetProgressRef.current,
      4.5,
      dt
    );

    const airflowBoost = 1 + (fanSpeedRef.current / FAN_TARGET_RAD_PER_SEC) * 0.7;
    const amp = 0.012 * (0.3 + 0.7 * currentProgressRef.current) * airflowBoost;
    const t = swayClockRef.current * (1.2 * airflowBoost);

    for (const key of ['closed', 'open']) {
      const st = stagesRef.current[key];
      if (!st) continue;
      applyRealLifeRoseGrowth(st.roseData, currentProgressRef.current);

      if (st.stageGroup.visible) {
        const sway = st.roseData.swayNodes;
        for (let i = 0; i < sway.length; i += 1) {
          const s = sway[i];
          s.node.rotation.x = s.baseRotX + Math.sin(t + s.phase) * amp;
          s.node.rotation.z = s.baseRotZ + Math.cos(t * 0.85 + s.phase) * amp * 0.8;
        }
      }
    }

    // 3. Smooth 400 ms Open / Close transition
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
