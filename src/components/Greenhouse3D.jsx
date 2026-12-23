import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  CAMERA_FOV,
  CAMERA_MAX_DISTANCE,
  CAMERA_MIN_DISTANCE,
  GREENHOUSE_MODELS,
  HOME_VIEW_DIRECTION,
  TARGET_VIEWPORT_FILL,
} from '../config/greenhouseMapping';
import BlenderGreenhouseViewer from './BlenderGreenhouseViewer';
import CanopyTemperatureCard from './canopy/CanopyTemperatureCard';
import CanopyOverviewKpis from './canopy/CanopyOverviewKpis';
import { useLanguage } from '../i18n/LanguageContext';

class ViewerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    this.props.onError?.(error);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

/**
 * Computes camera distance along `viewDir` so a centered bounding box of `size`
 * occupies ~75% of the available viewport width/height regardless of aspect ratio.
 */
function solveFramingDistance(size, target, viewDir, fovDeg, aspect, fillRatio = TARGET_VIEWPORT_FILL) {
  const cam = new THREE.PerspectiveCamera(fovDeg, Math.max(aspect, 0.35), 0.02, 50);
  const dir = viewDir.clone().normalize();
  const hw = size[0] * 0.5;
  const hh = size[1] * 0.5;
  const hd = size[2] * 0.5;

  const corners = [
    new THREE.Vector3(-hw, target.y - hh, -hd),
    new THREE.Vector3(-hw, target.y - hh, hd),
    new THREE.Vector3(-hw, target.y + hh, -hd),
    new THREE.Vector3(-hw, target.y + hh, hd),
    new THREE.Vector3(hw, target.y - hh, -hd),
    new THREE.Vector3(hw, target.y - hh, hd),
    new THREE.Vector3(hw, target.y + hh, -hd),
    new THREE.Vector3(hw, target.y + hh, hd),
  ];

  let lo = CAMERA_MIN_DISTANCE;
  let hi = CAMERA_MAX_DISTANCE;
  for (let iter = 0; iter < 28; iter += 1) {
    const mid = (lo + hi) * 0.5;
    cam.position.copy(target).addScaledVector(dir, mid);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < corners.length; i += 1) {
      const projected = corners[i].clone().project(cam);
      minX = Math.min(minX, projected.x);
      maxX = Math.max(maxX, projected.x);
      minY = Math.min(minY, projected.y);
      maxY = Math.max(maxY, projected.y);
    }

    const maxOccupancy = Math.max((maxX - minX) * 0.5, (maxY - minY) * 0.5);
    if (maxOccupancy > fillRatio) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return (lo + hi) * 0.5;
}

function CameraController({ boundsInfo, resetSignal }) {
  const controlsRef = useRef();
  const { camera, size: viewport } = useThree();

  const homeDir = useMemo(() => new THREE.Vector3(...HOME_VIEW_DIRECTION).normalize(), []);
  const goalPosRef = useRef(new THREE.Vector3());
  const goalTargetRef = useRef(new THREE.Vector3(0, 0.55, 0));
  const isAnimatingRef = useRef(false);
  const initializedRef = useRef(false);

  const aspect = viewport.height > 0 ? viewport.width / viewport.height : 16 / 9;

  useEffect(() => {
    if (!boundsInfo) return;
    const target = new THREE.Vector3(...boundsInfo.target);

    if (!initializedRef.current) {
      const dist = solveFramingDistance(boundsInfo.size, target, homeDir, CAMERA_FOV, aspect);
      const pos = target.clone().addScaledVector(homeDir, dist);
      camera.position.copy(pos);
      goalPosRef.current.copy(pos);
      goalTargetRef.current.copy(target);
      if (controlsRef.current) {
        controlsRef.current.target.copy(target);
        controlsRef.current.update();
      }
      isAnimatingRef.current = false;
      initializedRef.current = true;
      return;
    }

    const currentTarget = controlsRef.current ? controlsRef.current.target : goalTargetRef.current;
    const currentDir = camera.position.clone().sub(currentTarget);
    if (currentDir.lengthSq() < 1e-5) {
      currentDir.copy(homeDir);
    } else {
      currentDir.normalize();
    }

    const nextDist = solveFramingDistance(boundsInfo.size, target, currentDir, CAMERA_FOV, aspect);
    goalTargetRef.current.copy(target);
    goalPosRef.current.copy(target).addScaledVector(currentDir, nextDist);
    isAnimatingRef.current = true;
  }, [boundsInfo, aspect, camera, homeDir]);

  useEffect(() => {
    if (!resetSignal || !boundsInfo) return;
    const target = new THREE.Vector3(...boundsInfo.target);
    const dist = solveFramingDistance(boundsInfo.size, target, homeDir, CAMERA_FOV, aspect);
    goalTargetRef.current.copy(target);
    goalPosRef.current.copy(target).addScaledVector(homeDir, dist);
    isAnimatingRef.current = true;
  }, [resetSignal, boundsInfo, aspect, homeDir]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (isAnimatingRef.current) {
      const lambda = 7.0;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, goalPosRef.current.x, lambda, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, goalPosRef.current.y, lambda, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, goalPosRef.current.z, lambda, delta);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, goalTargetRef.current.x, lambda, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, goalTargetRef.current.y, lambda, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, goalTargetRef.current.z, lambda, delta);

      if (
        camera.position.distanceTo(goalPosRef.current) < 0.004 &&
        controls.target.distanceTo(goalTargetRef.current) < 0.004
      ) {
        isAnimatingRef.current = false;
      }
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      enableRotate
      enableZoom
      enablePan
      minDistance={CAMERA_MIN_DISTANCE}
      maxDistance={CAMERA_MAX_DISTANCE}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI / 2 - 0.02}
      onStart={() => {
        isAnimatingRef.current = false;
      }}
    />
  );
}

function StudioLighting({ isOpen }) {
  return (
    <>
      <ambientLight intensity={0.5} color="#f7f6f0" />
      <hemisphereLight args={['#f4f3ed', '#aba596', 0.65]} />
      <directionalLight
        position={[3.0, 4.6, 2.8]}
        intensity={1.55}
        color="#fffaf0"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.2}
        shadow-camera-far={14}
        shadow-camera-left={-2.2}
        shadow-camera-right={2.2}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-2.2}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-2.4, 2.0, -1.8]} intensity={0.45} color="#dce3d8" />

      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#fffaf0"
          scale={[4, 3, 1]}
          position={[3, 4, 3]}
          target={[0, 0.5, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#e3e7de"
          scale={[3.5, 3.5, 1]}
          position={[-3, 2.5, -2]}
          target={[0, 0.5, 0]}
        />
      </Environment>

      <ContactShadows
        position={[0, -0.001, 0]}
        opacity={0.24}
        scale={isOpen ? 4.4 : 3.2}
        blur={2.1}
        far={2.2}
        color="#242923"
      />
    </>
  );
}

export default function Greenhouse3D({ telemetry, onOpenAnalytics }) {
  const stageRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [glbLoaded, setGlbLoaded] = useState(false);
  const [glbError, setGlbError] = useState('');
  const { lang, t } = useLanguage();
  const [boundsInfo, setBoundsInfo] = useState(() => ({
    variant: 'closed',
    size: GREENHOUSE_MODELS.closed.defaultSize,
    target: [0, GREENHOUSE_MODELS.closed.defaultSize[1] * 0.5, 0],
  }));

  const {
    connectionState,
    sensorData,
    sensorHistory = [],
    systemStatus,
    plantGrowth,
    fanControl,
    fanStatus,
    growthScale,
    isResetting,
    resetRequiresAuth,
    resetError,
    clearResetError,
    resetSimulation,
  } = telemetry;

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const handleResetCamera = useCallback(() => {
    setResetSignal(Date.now());
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  const handleInitialLoaded = useCallback(() => {
    setGlbLoaded(true);
    setGlbError('');
  }, []);

  const handleBoundsChange = useCallback((nextBounds) => {
    setBoundsInfo(nextBounds);
  }, []);

  const handleError = useCallback((err) => {
    setGlbError(err?.message || 'Failed to load greenhouse GLB model');
    setGlbLoaded(true);
  }, []);

  const formattedDate = useMemo(() => {
    const raw = sensorData?.timestamp;
    try {
      const d = raw ? new Date(raw) : new Date();
      if (Number.isNaN(d.getTime())) return t('twin.liveMonitoring');
      return d.toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return t('twin.liveMonitoring');
    }
  }, [sensorData?.timestamp, lang, t]);

  const jumpToSensors = useCallback(() => {
    if (onOpenAnalytics) {
      onOpenAnalytics();
      return;
    }
    const el = document.getElementById('sensor-visualisation');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [onOpenAnalytics]);

  return (
    <section className="canopy-overview-section" aria-label="SMARTPOLY Tulsi Greenhouse Overview">
      <div className="canopy-hero-split">
        {/* Left Editorial + Live Temperature Trend Column */}
        <div className="canopy-hero-left">
          <div className="canopy-meta-bar">
            <span className="canopy-kicker">{t('twin.tulsiKicker')}</span>
            <span className="canopy-date">{formattedDate}</span>
          </div>

          <h1 className="canopy-hero-h1">{t('twin.tulsiHeroTitle')}</h1>
          <p className="canopy-hero-sub">{t('twin.tulsiHeroSub')}</p>

          <CanopyTemperatureCard
            sensorData={sensorData}
            sensorHistory={sensorHistory}
            connectionState={connectionState}
            isHardware={(systemStatus?.mode || sensorData?.mode) === 'HARDWARE'}
            targetMin={20}
            targetMax={32}
            targetLabel={t('sensors.targetRange')}
            onInspectDetail={jumpToSensors}
          />
        </div>

        {/* Right Primary 3D Greenhouse Showcase */}
        <main
          ref={stageRef}
          className={`canopy-stage-frame ${isFullscreen ? 'is-fullscreen' : ''}`}
          aria-label="SMARTPOLY 3D Digital Twin Viewport"
        >
          {!glbLoaded && (
            <div className="stage-loading" role="status" aria-live="polite">
              <div className="spinner-rect" />
              <span>{t('twin.loadingModel')}</span>
            </div>
          )}

          {glbError && (
            <div className="stage-error" role="alert">
              <span>{glbError}</span>
            </div>
          )}

          <Canvas
            shadows="soft"
            dpr={[1, 2]}
            camera={{
              fov: CAMERA_FOV,
              near: 0.02,
              far: 40,
            }}
          >
            <color attach="background" args={['#EBF2F4']} />
            <StudioLighting isOpen={isOpen} />

            <ViewerErrorBoundary onError={handleError}>
              <BlenderGreenhouseViewer
                isOpen={isOpen}
                fanStatus={fanStatus}
                growthScale={growthScale}
                onInitialLoaded={handleInitialLoaded}
                onBoundsChange={handleBoundsChange}
                onError={handleError}
              />
            </ViewerErrorBoundary>

            <CameraController boundsInfo={boundsInfo} resetSignal={resetSignal} />
          </Canvas>

          {/* Bottom-left camera controls: Reset Camera & Fullscreen */}
          <div className="canopy-stage-controls-left" role="group" aria-label="Camera Controls">
            <button type="button" className="canopy-glass-btn" onClick={handleResetCamera}>
              {t('twin.resetCamera')}
            </button>
            <button type="button" className="canopy-glass-btn" onClick={handleToggleFullscreen}>
              {isFullscreen ? t('twin.exitFullscreen') : t('twin.fullscreen')}
            </button>
          </div>

          {/* Bottom-right Open/Close Greenhouse toggle */}
          <div className="canopy-stage-controls-right">
            <button
              type="button"
              className={`canopy-toggle-pill ${isOpen ? 'is-open' : ''}`}
              onClick={handleToggleOpen}
              aria-pressed={isOpen}
            >
              {isOpen ? t('twin.closeGreenhouse') : t('twin.openGreenhouse')}
            </button>
          </div>
        </main>
      </div>

      {/* Bottom Pastel KPI Strip — All 4 SMARTPOLY Telemetry Sensors */}
      <CanopyOverviewKpis
        sensorData={sensorData}
        connectionState={connectionState}
        fanStatus={fanStatus}
        onJumpToSection={jumpToSensors}
      />
    </section>
  );
}
