import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useWeather } from "../../context/WeatherContext";
import { getDomFlags, subscribeDomFlags } from "@/animations/domFlags.js";

// Tactile ceramic/vinyl palettes synced with buyKaro light & dark themes
const SCULPTURE_PALETTE = {
  light: {
    knot: "#eacbf9", // lavender
    creamBox: "#ffffef", // warm cream ceramic
    sphere: "#dbe2d1", // soft sage (--surface-alt harmony)
    bead: "#dfb4f3", // soft lilac accent
    emissive: "#f4e3ff",
    rim: "#eacbf9",
    hemiSky: "#fffdf4",
    hemiGround: "#e0dac8",
    hemiIntensity: 1.3,
    keyIntensity: 1.55,
    rimIntensity: 2.2,
    flashScale: 0.72,
  },
  dark: {
    knot: "#b68fd0",
    creamBox: "#d9d4be",
    sphere: "#56614d",
    bead: "#a97fc4",
    emissive: "#eacbf9",
    rim: "#c99ce6",
    hemiSky: "#f0e8f6",
    hemiGround: "#282923",
    hemiIntensity: 1.05,
    keyIntensity: 1.45,
    rimIntensity: 2.6,
    flashScale: 0.95,
  },
};

const SCULPTURE_KEYS = ["knot", "sphere", "creamBox", "bead"];

const SCULPTURE_BURST_PALETTES = {
  knot: ["#eacbf9", "#dfb4f3", "#ffffef", "#b68fd0", "#d4e6c3"],
  sphere: ["#dbe2d1", "#b8cca2", "#ffffef", "#eacbf9", "#8fa382"],
  creamBox: ["#ffffef", "#f4ecd8", "#eacbf9", "#cdd4e6", "#d9c89e"],
  bead: ["#dfb4f3", "#eacbf9", "#cdd4e6", "#ffffef", "#a97fc4"],
};

const SCULPTURE_BALLOON_COLORS = {
  knot: "#eacbf9",
  sphere: "#b8cca2",
  creamBox: "#f6ebd4",
  bead: "#dfb4f3",
};

const MAX_TILT_RAD = 0.24;
const FPS_WARMUP_FRAMES = 30;
const FPS_SAMPLE_FRAMES = 90;
const FPS_STEP1_THRESHOLD = 38;
const FPS_STEP2_THRESHOLD = 28;
const COLOR_EPS = 1e-4;
const HOVER_RAYCAST_INTERVAL_MS = 60;
const HOVER_EMISSIVE_INTENSITY = 0.22;
const HOVER_SCALE_BOOST = 0.06;

const MOBILE_DPR_CAP = 1;
const DESKTOP_DPR_CAP = [1, 1.5];
const MOBILE_CANVAS_GL = {
  alpha: true,
  antialias: false,
  powerPreference: "default",
  preserveDrawingBuffer: false,
};
const DESKTOP_CANVAS_GL = {
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
  preserveDrawingBuffer: false,
};
const CANVAS_CAMERA = { position: [0, 0, 7.2], fov: 38 };
const CANVAS_STYLE = {
  width: "100%",
  height: "100%",
  pointerEvents: "none",
  touchAction: "pan-y",
};
const KEY_LIGHT_POSITION = [4.5, 5, 6];
const RIM_LIGHT_POSITION = [-4.5, 2.5, 2.8];
const KNOT_ROTATION = [0.35, 0.45, -0.2];
const CREAM_BOX_ROTATION = [0.28, -0.34, 0.18];
const BEAD_ROTATION = [0.2, 0.35, Math.PI * 0.34];
const SCULPTURE_USER_DATA = {
  knot: { sculptureKey: "knot" },
  sphere: { sculptureKey: "sphere" },
  creamBox: { sculptureKey: "creamBox" },
  bead: { sculptureKey: "bead" },
};

// Viewport-proportional corner placements (fractions of halfWidth / halfHeight)
// so shapes frame the hero edges cleanly with the center photo unobstructed
const LAYOUT = {
  knot: { x: -0.86, y: 0.74, z: -0.15, dx: -0.34, dy: 0.28, dz: 0.18 },
  sphere: { x: -0.84, y: -0.66, z: -0.12, dx: -0.32, dy: -0.26, dz: 0.16 },
  creamBox: { x: 0.84, y: -0.68, z: 0.16, dx: 0.32, dy: -0.26, dz: 0.18 },
  bead: { x: 0.04, y: -0.84, z: 0.12, dx: 0.08, dy: -0.32, dz: 0.15 },
};

function createSpringState() {
  return {
    offsetY: 0,
    velY: 0,
    rotY: 0,
    angVelY: 0,
    rotX: 0,
    angVelX: 0,
    scalePop: 0,
    scaleVel: 0,
    hoverTarget: 0,
    hoverBoost: 0,
    flash: 0,
    lastEmissiveApplied: 0,
    needsTransform: false,
  };
}

function isColorNear(a, b) {
  return (
    Math.abs(a.r - b.r) < COLOR_EPS &&
    Math.abs(a.g - b.g) < COLOR_EPS &&
    Math.abs(a.b - b.b) < COLOR_EPS
  );
}

const FloatingGroup = memo(function FloatingGroup({
  speed = 1.4,
  rotationIntensity = 0.38,
  floatIntensity = 0.24,
  phase = 0,
  children,
}) {
  const ref = useRef(null);
  const timeRef = useRef(phase);

  useFrame((_, rawDelta) => {
    const group = ref.current;
    if (!group) return;
    timeRef.current += Math.min(rawDelta, 0.05) * speed;
    const t = timeRef.current;
    group.position.y = Math.sin(t) * floatIntensity;
    group.rotation.x = Math.cos(t * 0.7) * rotationIntensity * 0.35;
    group.rotation.y = Math.sin(t * 0.5) * rotationIntensity * 0.4;
    group.rotation.z = Math.sin(t * 0.35) * rotationIntensity * 0.25;
  });

  return <group ref={ref}>{children}</group>;
});

function getThemePalette(themeName = getDomFlags().theme) {
  return themeName === "dark" ? SCULPTURE_PALETTE.dark : SCULPTURE_PALETTE.light;
}

function createRoundedPillGeometry(
  width = 0.76,
  height = 0.44,
  depth = 0.36,
  radius = 0.18,
  { curveSegments = 8, bevelSegments = 2 } = {}
) {
  const innerW = width - radius * 2;
  const innerH = height - radius * 2;
  const shape = new THREE.Shape();
  const x = -innerW / 2;
  const y = -innerH / 2;

  shape.moveTo(x, y - radius);
  shape.lineTo(x + innerW, y - radius);
  shape.quadraticCurveTo(x + innerW + radius, y - radius, x + innerW + radius, y);
  shape.lineTo(x + innerW + radius, y + innerH);
  shape.quadraticCurveTo(
    x + innerW + radius,
    y + innerH + radius,
    x + innerW,
    y + innerH + radius
  );
  shape.lineTo(x, y + innerH + radius);
  shape.quadraticCurveTo(x - radius, y + innerH + radius, x - radius, y + innerH);
  shape.lineTo(x - radius, y);
  shape.quadraticCurveTo(x - radius, y - radius, x, y - radius);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, depth - radius * 1.4),
    bevelEnabled: true,
    bevelThickness: radius * 0.7,
    bevelSize: radius * 0.12,
    bevelSegments,
    curveSegments,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

function createCeramicMaterial(
  hexColor,
  emissiveHex,
  metalness = 0.02,
  clearcoat = 0.35,
  clearcoatRoughness = 0.25
) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hexColor),
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness,
    clearcoat,
    clearcoatRoughness,
  });
}

function createStandardMaterial(hexColor, emissiveHex) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hexColor),
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: 0,
    roughness: 0.42,
  });
}

function applyDrift(ref, spec, halfW, halfH, progress) {
  if (!ref.current) return;
  ref.current.position.set(
    (spec.x + spec.dx * progress) * halfW,
    (spec.y + spec.dy * progress) * halfH,
    spec.z + spec.dz * progress
  );
}

const SculptureCluster = memo(function SculptureCluster({
  scrollProgressRef,
  pointerRef,
  interactionRef,
  contextLostRef,
  frameloopRef,
  mobileTier = false,
  onReady,
  onLowQuality,
  onDowngrade,
}) {
  const { gl, scene, camera, viewport } = useThree();
  const { emitBurst, launchBalloon, reducedMotion } = useWeather();
  const [lowQuality, setLowQuality] = useState(false);

  const clusterRef = useRef(null);
  const knotDriftRef = useRef(null);
  const sphereDriftRef = useRef(null);
  const creamBoxDriftRef = useRef(null);
  const beadDriftRef = useRef(null);

  const impulseRefs = useRef({
    knot: null,
    sphere: null,
    creamBox: null,
    bead: null,
  });
  const meshRefs = useRef({
    knot: null,
    sphere: null,
    creamBox: null,
    bead: null,
  });
  const springsRef = useRef({
    knot: createSpringState(),
    sphere: createSpringState(),
    creamBox: createSpringState(),
    bead: createSpringState(),
  });

  // Reusable raycaster, math vectors & hit target list (zero per-tap allocations)
  const raycasterRef = useRef(null);
  const ndcVecRef = useRef(null);
  const projVecRef = useRef(null);
  const hitTargetsRef = useRef([]);
  if (!raycasterRef.current) raycasterRef.current = new THREE.Raycaster();
  if (!ndcVecRef.current) ndcVecRef.current = new THREE.Vector2();
  if (!projVecRef.current) projVecRef.current = new THREE.Vector3();

  const hemiLightRef = useRef(null);
  const keyLightRef = useRef(null);
  const rimLightRef = useRef(null);

  const internalPointerRef = useRef({ x: 0, y: 0 });
  const hoveredKeyRef = useRef(null);
  const smoothedScrollRef = useRef(0);
  const lastAppliedDriftRef = useRef({ scroll: -1, halfW: -1, halfH: -1 });
  const isMountedRef = useRef(false);
  const hasFiredReadyRef = useRef(false);
  const readyRafRef = useRef(null);
  const standardMaterialsRef = useRef(null);
  const activeMaterialsRef = useRef(null);
  const flashScaleRef = useRef(SCULPTURE_PALETTE.light.flashScale);
  const themeTransitioningRef = useRef(false);
  const paletteDirtyRef = useRef(false);
  const lastThemeRef = useRef(null);

  const emitBurstRef = useRef(emitBurst);
  const launchBalloonRef = useRef(launchBalloon);
  const reducedMotionRef = useRef(reducedMotion);

  // Adaptive FPS governor state (0 = sampling full quality, 1 = sampling downgraded, 2 = settled)
  const governorRef = useRef({ stage: 0, warmup: 0, frames: 0, elapsed: 0 });

  const onReadyRef = useRef(onReady);
  const onLowQualityRef = useRef(onLowQuality);
  const onDowngradeRef = useRef(onDowngrade);

  const impulseRefCallbacks = useMemo(
    () =>
      Object.fromEntries(
        SCULPTURE_KEYS.map((key) => [
          key,
          (el) => {
            impulseRefs.current[key] = el;
          },
        ])
      ),
    []
  );

  const meshRefCallbacks = useMemo(
    () =>
      Object.fromEntries(
        SCULPTURE_KEYS.map((key) => [
          key,
          (el) => {
            meshRefs.current[key] = el;
          },
        ])
      ),
    []
  );

  useEffect(() => {
    emitBurstRef.current = emitBurst;
    launchBalloonRef.current = launchBalloon;
    reducedMotionRef.current = reducedMotion;
  }, [emitBurst, launchBalloon, reducedMotion]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onLowQualityRef.current = onLowQuality;
    onDowngradeRef.current = onDowngrade;
  }, [onReady, onLowQuality, onDowngrade]);

  const resources = useMemo(() => {
    const initial = getThemePalette(getDomFlags().theme);
    flashScaleRef.current = initial.flashScale;

    const geometries = mobileTier
      ? {
          knot: new THREE.TorusKnotGeometry(0.65, 0.2, 48, 10, 2, 3),
          sphere: new THREE.SphereGeometry(0.37, 16, 12),
          creamBox: createRoundedPillGeometry(0.76, 0.44, 0.36, 0.18, {
            curveSegments: 4,
            bevelSegments: 1,
          }),
          bead: new THREE.CapsuleGeometry(0.11, 0.24, 4, 8),
        }
      : {
          knot: new THREE.TorusKnotGeometry(0.65, 0.2, 96, 16, 2, 3),
          sphere: new THREE.SphereGeometry(0.37, 24, 20),
          creamBox: createRoundedPillGeometry(0.76, 0.44, 0.36, 0.18),
          bead: new THREE.CapsuleGeometry(0.11, 0.24, 6, 12),
        };

    const materials = mobileTier
      ? {
          knot: createStandardMaterial(initial.knot, initial.emissive),
          sphere: createStandardMaterial(initial.sphere, initial.emissive),
          creamBox: createStandardMaterial(initial.creamBox, initial.emissive),
          bead: createStandardMaterial(initial.bead, initial.emissive),
        }
      : {
          knot: createCeramicMaterial(initial.knot, initial.emissive, 0.02, 0.35, 0.25),
          sphere: createCeramicMaterial(initial.sphere, initial.emissive, 0.0, 0.34, 0.28),
          creamBox: createCeramicMaterial(initial.creamBox, initial.emissive, 0.0, 0.32, 0.26),
          bead: createCeramicMaterial(initial.bead, initial.emissive, 0.02, 0.36, 0.24),
        };

    const targets = {
      knot: new THREE.Color(initial.knot),
      sphere: new THREE.Color(initial.sphere),
      creamBox: new THREE.Color(initial.creamBox),
      bead: new THREE.Color(initial.bead),
      emissive: new THREE.Color(initial.emissive),
      rim: new THREE.Color(initial.rim),
      hemiSky: new THREE.Color(initial.hemiSky),
      hemiGround: new THREE.Color(initial.hemiGround),
      hemiIntensity: initial.hemiIntensity,
      keyIntensity: initial.keyIntensity,
      rimIntensity: initial.rimIntensity,
      flashScale: initial.flashScale,
    };

    return { geometries, materials, targets, initial };
  }, [mobileTier]);

  const currentResourcesRef = useRef(resources);
  currentResourcesRef.current = resources;

  if (!activeMaterialsRef.current) {
    activeMaterialsRef.current = resources.materials;
  }

  useLayoutEffect(() => {
    activeMaterialsRef.current =
      !mobileTier && lowQuality && standardMaterialsRef.current
        ? standardMaterialsRef.current
        : resources.materials;
    for (const key of SCULPTURE_KEYS) {
      springsRef.current[key].lastEmissiveApplied = -1;
    }
    paletteDirtyRef.current = true;
    lastThemeRef.current = null;
  }, [resources, mobileTier, lowQuality]);

  // Expose imperative pointer tap handler via interactionRef for HeroSection
  useEffect(() => {
    if (!interactionRef) return undefined;

    const handlePointerTap = ({ clientX, clientY, isDoubleTap = false }) => {
      const flags = getDomFlags();
      if (
        contextLostRef.current ||
        reducedMotionRef.current ||
        flags.modalOpen ||
        flags.tabHidden
      ) {
        return false;
      }

      const canvasEl = gl?.domElement;
      if (!canvasEl || !camera) return false;

      const rect = canvasEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return false;
      }

      const ndc = ndcVecRef.current;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      camera.updateMatrixWorld();
      clusterRef.current?.updateMatrixWorld(true);

      const targets = hitTargetsRef.current;
      targets.length = 0;
      for (const key of SCULPTURE_KEYS) {
        const mesh = meshRefs.current[key];
        if (mesh) targets.push(mesh);
      }
      if (targets.length === 0) return false;

      const raycaster = raycasterRef.current;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length === 0) return false;

      const hit = hits[0];
      const key = hit.object?.userData?.sculptureKey;
      if (!key || !springsRef.current[key]) return false;

      // Apply damped spring impulse purely via refs (zero React re-renders)
      const spring = springsRef.current[key];
      const spinDir = Math.random() > 0.5 ? 1 : -1;
      if (isDoubleTap) {
        spring.velY = Math.min(spring.velY + 4.0, 5.8);
        spring.angVelY = THREE.MathUtils.clamp(
          spring.angVelY + spinDir * 10.0,
          -14,
          14
        );
        spring.angVelX = THREE.MathUtils.clamp(
          spring.angVelX + (Math.random() - 0.5) * 5.0,
          -8,
          8
        );
        spring.scalePop = Math.min(spring.scalePop + 0.12, 0.24);
        spring.scaleVel = Math.min(spring.scaleVel + 3.2, 5.0);
        spring.flash = 1;
      } else {
        spring.velY = Math.min(spring.velY + 3.1, 4.9);
        spring.angVelY = THREE.MathUtils.clamp(
          spring.angVelY + spinDir * 7.2,
          -12,
          12
        );
        spring.angVelX = THREE.MathUtils.clamp(
          spring.angVelX + (Math.random() - 0.5) * 3.8,
          -7,
          7
        );
        spring.scalePop = Math.min(spring.scalePop + 0.09, 0.2);
        spring.scaleVel = Math.min(spring.scaleVel + 2.4, 4.2);
        spring.flash = 1;
      }
      spring.needsTransform = true;

      // Project hit world position to viewport screen coords so FxOverlayCanvas escapes hero overflow-hidden
      const proj = projVecRef.current;
      proj.copy(hit.point).project(camera);
      const screenX = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
      const screenY = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
      const palette = SCULPTURE_BURST_PALETTES[key];

      if (isDoubleTap) {
        launchBalloonRef.current?.(screenX, screenY, {
          color: SCULPTURE_BALLOON_COLORS[key],
          kind: "ornament",
        });
        emitBurstRef.current?.(screenX, screenY, {
          kind: "sparkle",
          count: 14,
          spread: 0.95,
          palette,
        });
      } else {
        emitBurstRef.current?.(screenX, screenY, {
          kind: "confetti",
          count: 22,
          spread: 1.05,
          palette,
        });
      }

      return true;
    };

    interactionRef.current = { handlePointerTap };

    return () => {
      if (interactionRef.current?.handlePointerTap === handlePointerTap) {
        interactionRef.current = null;
      }
    };
  }, [gl, camera, interactionRef, contextLostRef]);

  const snapPaletteToTargets = useCallback(() => {
    const activeMats = activeMaterialsRef.current || resources.materials;
    const { targets } = resources;

    activeMats.knot.color.copy(targets.knot);
    activeMats.sphere.color.copy(targets.sphere);
    activeMats.creamBox.color.copy(targets.creamBox);
    activeMats.bead.color.copy(targets.bead);

    for (const key of SCULPTURE_KEYS) {
      activeMats[key].emissive.copy(targets.emissive);
    }
    flashScaleRef.current = targets.flashScale;

    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(targets.hemiSky);
      hemiLightRef.current.groundColor.copy(targets.hemiGround);
      hemiLightRef.current.intensity = targets.hemiIntensity;
    }
    if (keyLightRef.current) {
      keyLightRef.current.intensity = targets.keyIntensity;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.copy(targets.rim);
      rimLightRef.current.intensity = targets.rimIntensity;
    }
    paletteDirtyRef.current = false;
  }, [resources]);

  // Sync dark/light palette targets & theme-transition flag via shared domFlags store
  // Snap + single manual render on VT transitions or while paused off-screen (frameloop === "never")
  useEffect(() => {
    const syncTargets = (flags = getDomFlags()) => {
      const transitioning = flags.themeTransitioning;
      themeTransitioningRef.current = transitioning;

      const themeName = flags.theme;
      const themeChanged = themeName !== lastThemeRef.current;

      if (themeChanged) {
        lastThemeRef.current = themeName;
        const next = getThemePalette(themeName);
        const { targets } = resources;
        targets.knot.set(next.knot);
        targets.sphere.set(next.sphere);
        targets.creamBox.set(next.creamBox);
        targets.bead.set(next.bead);
        targets.emissive.set(next.emissive);
        targets.rim.set(next.rim);
        targets.hemiSky.set(next.hemiSky);
        targets.hemiGround.set(next.hemiGround);
        targets.hemiIntensity = next.hemiIntensity;
        targets.keyIntensity = next.keyIntensity;
        targets.rimIntensity = next.rimIntensity;
        targets.flashScale = next.flashScale;
        flashScaleRef.current = next.flashScale;
        paletteDirtyRef.current = true;
      }

      if (
        (transitioning && paletteDirtyRef.current) ||
        (themeChanged && frameloopRef.current === "never")
      ) {
        snapPaletteToTargets();
        if (hasFiredReadyRef.current && !contextLostRef.current) {
          try {
            gl.render(scene, camera);
          } catch {
            // Ignore transient render errors during teardown/context loss
          }
        }
      }
    };

    syncTargets();
    return subscribeDomFlags(syncTargets);
  }, [gl, scene, camera, resources, contextLostRef, frameloopRef, snapPaletteToTargets]);

  // Desktop hover discoverability: throttled raycasting (~60ms) updating spring refs (zero React re-renders)
  useEffect(() => {
    if (mobileTier || typeof window === "undefined") {
      hoveredKeyRef.current = null;
      for (const key of SCULPTURE_KEYS) {
        springsRef.current[key].hoverTarget = 0;
      }
      return undefined;
    }

    let cachedRect = null;
    let lastRaycastTime = 0;

    const clearHover = () => {
      if (hoveredKeyRef.current === null) return;
      hoveredKeyRef.current = null;
      for (const key of SCULPTURE_KEYS) {
        springsRef.current[key].hoverTarget = 0;
      }
    };

    const setHoveredKey = (nextKey) => {
      if (hoveredKeyRef.current === nextKey) return;
      hoveredKeyRef.current = nextKey;
      for (const key of SCULPTURE_KEYS) {
        springsRef.current[key].hoverTarget = key === nextKey ? 1 : 0;
      }
    };

    const invalidateRect = () => {
      cachedRect = null;
    };

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      const flags = getDomFlags();
      if (
        contextLostRef.current ||
        reducedMotionRef.current ||
        frameloopRef.current === "never" ||
        flags.tabHidden ||
        flags.modalOpen
      ) {
        clearHover();
        return;
      }

      const canvasEl = gl?.domElement;
      if (!canvasEl || !camera) return;

      if (!cachedRect) {
        const nextRect = canvasEl.getBoundingClientRect();
        if (nextRect.width <= 0 || nextRect.height <= 0) {
          clearHover();
          return;
        }
        cachedRect = nextRect;
      }

      const { clientX, clientY } = event;
      if (
        clientX < cachedRect.left ||
        clientX > cachedRect.right ||
        clientY < cachedRect.top ||
        clientY > cachedRect.bottom
      ) {
        clearHover();
        return;
      }

      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - lastRaycastTime < HOVER_RAYCAST_INTERVAL_MS) return;
      lastRaycastTime = now;

      const ndc = ndcVecRef.current;
      ndc.x = ((clientX - cachedRect.left) / cachedRect.width) * 2 - 1;
      ndc.y = -((clientY - cachedRect.top) / cachedRect.height) * 2 + 1;

      camera.updateMatrixWorld();
      clusterRef.current?.updateMatrixWorld(true);

      const targets = hitTargetsRef.current;
      targets.length = 0;
      for (const key of SCULPTURE_KEYS) {
        const mesh = meshRefs.current[key];
        if (mesh) targets.push(mesh);
      }
      if (targets.length === 0) {
        clearHover();
        return;
      }

      const raycaster = raycasterRef.current;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(targets, false);
      const hitKey = hits[0]?.object?.userData?.sculptureKey ?? null;
      setHoveredKey(hitKey && springsRef.current[hitKey] ? hitKey : null);
    };

    const handleLeave = () => {
      cachedRect = null;
      clearHover();
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("scroll", invalidateRect, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", invalidateRect, { passive: true });
    document.documentElement.addEventListener("pointerleave", handleLeave, {
      passive: true,
    });
    window.addEventListener("blur", handleLeave, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("scroll", invalidateRect, { capture: true });
      window.removeEventListener("resize", invalidateRect);
      document.documentElement.removeEventListener("pointerleave", handleLeave);
      window.removeEventListener("blur", handleLeave);
      clearHover();
    };
  }, [mobileTier, gl, camera, contextLostRef, frameloopRef]);

  // Fallback pointer tracking only when HeroSection does not pass a shared pointerRef
  useEffect(() => {
    if (pointerRef || typeof window === "undefined") return undefined;

    let cachedW = window.innerWidth || 1;
    let cachedH = window.innerHeight || 1;

    const handleResize = () => {
      cachedW = window.innerWidth || 1;
      cachedH = window.innerHeight || 1;
    };

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      internalPointerRef.current.x = THREE.MathUtils.clamp(
        (event.clientX / cachedW - 0.5) * 2,
        -1,
        1
      );
      internalPointerRef.current.y = THREE.MathUtils.clamp(
        (event.clientY / cachedH - 0.5) * 2,
        -1,
        1
      );
    };

    const handlePointerLeave = () => {
      internalPointerRef.current.x = 0;
      internalPointerRef.current.y = 0;
    };

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    document.documentElement.addEventListener(
      "pointerleave",
      handlePointerLeave,
      { passive: true }
    );
    window.addEventListener("blur", handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        handlePointerLeave
      );
      window.removeEventListener("blur", handlePointerLeave);
    };
  }, [pointerRef]);

  // Dispose manually created geometries/materials cleanly on unmount or tier swap (R3F v9 owns gl disposal)
  useEffect(() => {
    isMountedRef.current = true;
    const localResources = resources;

    return () => {
      isMountedRef.current = false;
      if (
        readyRafRef.current !== null &&
        typeof cancelAnimationFrame === "function"
      ) {
        cancelAnimationFrame(readyRafRef.current);
        readyRafRef.current = null;
      }
      queueMicrotask(() => {
        const replaced = currentResourcesRef.current !== localResources;
        if (!replaced && (isMountedRef.current || gl?.domElement?.isConnected)) {
          return;
        }

        Object.values(localResources.geometries).forEach((geometry) => {
          geometry.dispose();
        });
        Object.values(localResources.materials).forEach((material) => {
          material.dispose();
        });
        if (!replaced && standardMaterialsRef.current) {
          Object.values(standardMaterialsRef.current).forEach((material) => {
            material.dispose();
          });
          standardMaterialsRef.current = null;
        }
      });
    };
  }, [gl, resources]);

  const halfW = viewport.width / 2;
  const halfH = viewport.height / 2;
  const pieceScale = THREE.MathUtils.clamp(
    Math.min(viewport.width, viewport.height) / 5.0,
    0.78,
    1.15
  );

  // Sync corner drift positions on mount and viewport resize without passing volatile JSX position arrays
  useLayoutEffect(() => {
    const scrollP = smoothedScrollRef.current;
    applyDrift(knotDriftRef, LAYOUT.knot, halfW, halfH, scrollP);
    applyDrift(sphereDriftRef, LAYOUT.sphere, halfW, halfH, scrollP);
    applyDrift(creamBoxDriftRef, LAYOUT.creamBox, halfW, halfH, scrollP);
    applyDrift(beadDriftRef, LAYOUT.bead, halfW, halfH, scrollP);
    lastAppliedDriftRef.current.scroll = scrollP;
    lastAppliedDriftRef.current.halfW = halfW;
    lastAppliedDriftRef.current.halfH = halfH;
  }, [halfW, halfH]);

  useFrame((_, rawDelta) => {
    // Fire onReady once the first WebGL frame runs so HeroCanvas can cross-fade in smoothly
    if (!hasFiredReadyRef.current) {
      hasFiredReadyRef.current = true;
      readyRafRef.current = requestAnimationFrame(() => {
        readyRafRef.current = null;
        if (isMountedRef.current) onReadyRef.current?.();
      });
    }

    // Adaptive FPS Governor: skip initial warmup frames so shader compile never downgrades 3D
    const gov = governorRef.current;
    if (
      frameloopRef.current === "always" &&
      gov.stage < 2 &&
      rawDelta > 0 &&
      rawDelta < 0.25
    ) {
      if (gov.warmup < FPS_WARMUP_FRAMES) {
        gov.warmup += 1;
      } else {
        gov.frames += 1;
        gov.elapsed += rawDelta;

        if (gov.frames >= FPS_SAMPLE_FRAMES && gov.elapsed > 0) {
          const avgFps = gov.frames / gov.elapsed;

          if (gov.stage === 0) {
            if (avgFps < FPS_STEP1_THRESHOLD) {
              // Step 1: drop DPR to 1 via HeroScene state and switch to zero-clearcoat MeshStandardMaterial (desktop only; mobile already starts on MeshStandardMaterial)
              if (!mobileTier) {
                if (!standardMaterialsRef.current) {
                  const cur = resources.materials;
                  const emissiveHex = resources.targets.emissive.getHex();
                  standardMaterialsRef.current = {
                    knot: createStandardMaterial(cur.knot.color.getHex(), emissiveHex),
                    sphere: createStandardMaterial(cur.sphere.color.getHex(), emissiveHex),
                    creamBox: createStandardMaterial(cur.creamBox.color.getHex(), emissiveHex),
                    bead: createStandardMaterial(cur.bead.color.getHex(), emissiveHex),
                  };
                }
                activeMaterialsRef.current = standardMaterialsRef.current;
                paletteDirtyRef.current = true;
              }
              setLowQuality(true);
              onLowQualityRef.current?.();
              gov.stage = 1;
              gov.frames = 0;
              gov.elapsed = 0;
            } else {
              gov.stage = 2;
            }
          } else if (gov.stage === 1) {
            gov.stage = 2;
            if (avgFps < FPS_STEP2_THRESHOLD) {
              // Step 2: gracefully fall back to static SVG layer
              onDowngradeRef.current?.();
              return;
            }
          }
        }
      }
    }

    const delta = Math.min(rawDelta, 0.05);
    const snap = themeTransitioningRef.current;
    const motionLerp = 1 - Math.exp(-delta * 4.5);

    const activeMats = activeMaterialsRef.current || resources.materials;
    const { targets } = resources;

    // 1. Sync ceramic materials & studio lights only while converging (zero DOM reads per frame)
    if (paletteDirtyRef.current) {
      if (snap) {
        snapPaletteToTargets();
      } else {
        const colorLerp = 1 - Math.exp(-delta * 6);
        activeMats.knot.color.lerp(targets.knot, colorLerp);
        activeMats.sphere.color.lerp(targets.sphere, colorLerp);
        activeMats.creamBox.color.lerp(targets.creamBox, colorLerp);
        activeMats.bead.color.lerp(targets.bead, colorLerp);

        let converged =
          isColorNear(activeMats.knot.color, targets.knot) &&
          isColorNear(activeMats.sphere.color, targets.sphere) &&
          isColorNear(activeMats.creamBox.color, targets.creamBox) &&
          isColorNear(activeMats.bead.color, targets.bead);

        for (const key of SCULPTURE_KEYS) {
          activeMats[key].emissive.lerp(targets.emissive, colorLerp);
          if (converged && !isColorNear(activeMats[key].emissive, targets.emissive)) {
            converged = false;
          }
        }

        if (hemiLightRef.current) {
          hemiLightRef.current.color.lerp(targets.hemiSky, colorLerp);
          hemiLightRef.current.groundColor.lerp(targets.hemiGround, colorLerp);
          hemiLightRef.current.intensity = THREE.MathUtils.lerp(
            hemiLightRef.current.intensity,
            targets.hemiIntensity,
            colorLerp
          );
          if (
            converged &&
            (!isColorNear(hemiLightRef.current.color, targets.hemiSky) ||
              !isColorNear(hemiLightRef.current.groundColor, targets.hemiGround) ||
              Math.abs(hemiLightRef.current.intensity - targets.hemiIntensity) >= COLOR_EPS)
          ) {
            converged = false;
          }
        }
        if (keyLightRef.current) {
          keyLightRef.current.intensity = THREE.MathUtils.lerp(
            keyLightRef.current.intensity,
            targets.keyIntensity,
            colorLerp
          );
          if (
            converged &&
            Math.abs(keyLightRef.current.intensity - targets.keyIntensity) >= COLOR_EPS
          ) {
            converged = false;
          }
        }
        if (rimLightRef.current) {
          rimLightRef.current.color.lerp(targets.rim, colorLerp);
          rimLightRef.current.intensity = THREE.MathUtils.lerp(
            rimLightRef.current.intensity,
            targets.rimIntensity,
            colorLerp
          );
          if (
            converged &&
            (!isColorNear(rimLightRef.current.color, targets.rim) ||
              Math.abs(rimLightRef.current.intensity - targets.rimIntensity) >= COLOR_EPS)
          ) {
            converged = false;
          }
        }

        if (converged) {
          snapPaletteToTargets();
        }
      }
    }

    // 2. Gentle whole-cluster tilt synced with hero pointerRef (±0.24 rad max)
    const activePointer = pointerRef?.current ?? internalPointerRef.current;
    const px = THREE.MathUtils.clamp(activePointer.x || 0, -1, 1);
    const py = THREE.MathUtils.clamp(activePointer.y || 0, -1, 1);
    const cluster = clusterRef.current;
    if (cluster) {
      const targetRotY = px * MAX_TILT_RAD;
      const targetRotX = py * MAX_TILT_RAD;
      const diffY = targetRotY - cluster.rotation.y;
      const diffX = targetRotX - cluster.rotation.x;
      if (Math.abs(diffY) > 1e-4 || Math.abs(diffX) > 1e-4) {
        cluster.rotation.y =
          Math.abs(diffY) < 1e-4
            ? targetRotY
            : cluster.rotation.y + diffY * motionLerp;
        cluster.rotation.x =
          Math.abs(diffX) < 1e-4
            ? targetRotX
            : cluster.rotation.x + diffX * motionLerp;
      }
    }

    // 3. Radial outward drift driven by external scrollProgressRef (zero React re-renders)
    const rawProgress = scrollProgressRef?.current ?? 0;
    const clampedProgress = THREE.MathUtils.clamp(
      Number.isFinite(rawProgress) ? rawProgress : 0,
      0,
      1
    );
    const scrollDiff = clampedProgress - smoothedScrollRef.current;
    if (Math.abs(scrollDiff) > 1e-4) {
      smoothedScrollRef.current =
        smoothedScrollRef.current + scrollDiff * motionLerp;
    } else if (smoothedScrollRef.current !== clampedProgress) {
      smoothedScrollRef.current = clampedProgress;
    }
    const scrollP = smoothedScrollRef.current;
    const lastDrift = lastAppliedDriftRef.current;
    if (
      lastDrift.scroll !== scrollP ||
      lastDrift.halfW !== halfW ||
      lastDrift.halfH !== halfH
    ) {
      applyDrift(knotDriftRef, LAYOUT.knot, halfW, halfH, scrollP);
      applyDrift(sphereDriftRef, LAYOUT.sphere, halfW, halfH, scrollP);
      applyDrift(creamBoxDriftRef, LAYOUT.creamBox, halfW, halfH, scrollP);
      applyDrift(beadDriftRef, LAYOUT.bead, halfW, halfH, scrollP);
      lastDrift.scroll = scrollP;
      lastDrift.halfW = halfW;
      lastDrift.halfH = halfH;
    }

    // 4. Per-sculpture damped spring impulses (tap hop, spin, scale pop, emissive flash)
    const flashScale = flashScaleRef.current;
    for (const key of SCULPTURE_KEYS) {
      const sp = springsRef.current[key];
      let activeTransform = false;

      // Vertical hop spring
      if (Math.abs(sp.offsetY) > 1e-4 || Math.abs(sp.velY) > 1e-4) {
        const accY = -140 * sp.offsetY - 14 * sp.velY;
        sp.velY += accY * delta;
        sp.offsetY += sp.velY * delta;
        if (Math.abs(sp.offsetY) < 1e-4 && Math.abs(sp.velY) < 1e-3) {
          sp.offsetY = 0;
          sp.velY = 0;
        } else {
          activeTransform = true;
        }
      }

      // Rotational spin spring returning softly to base orientation
      if (
        Math.abs(sp.rotY) > 1e-4 ||
        Math.abs(sp.angVelY) > 1e-4 ||
        Math.abs(sp.rotX) > 1e-4 ||
        Math.abs(sp.angVelX) > 1e-4
      ) {
        sp.angVelY += (-28 * sp.rotY - 7.5 * sp.angVelY) * delta;
        sp.rotY += sp.angVelY * delta;
        sp.angVelX += (-32 * sp.rotX - 8 * sp.angVelX) * delta;
        sp.rotX += sp.angVelX * delta;

        if (Math.abs(sp.rotY) < 1e-4 && Math.abs(sp.angVelY) < 1e-3) {
          sp.rotY = 0;
          sp.angVelY = 0;
        } else {
          activeTransform = true;
        }
        if (Math.abs(sp.rotX) < 1e-4 && Math.abs(sp.angVelX) < 1e-3) {
          sp.rotX = 0;
          sp.angVelX = 0;
        } else {
          activeTransform = true;
        }
      }

      // Scale pop spring
      if (Math.abs(sp.scalePop) > 1e-4 || Math.abs(sp.scaleVel) > 1e-4) {
        const accS = -180 * sp.scalePop - 16 * sp.scaleVel;
        sp.scaleVel += accS * delta;
        sp.scalePop += sp.scaleVel * delta;
        if (Math.abs(sp.scalePop) < 1e-4 && Math.abs(sp.scaleVel) < 1e-3) {
          sp.scalePop = 0;
          sp.scaleVel = 0;
        } else {
          activeTransform = true;
        }
      }

      // Smooth hover discoverability boost (0 -> 1)
      const hoverDiff = sp.hoverTarget - sp.hoverBoost;
      if (Math.abs(hoverDiff) > 1e-4) {
        const hoverLerp = 1 - Math.exp(-delta * 10);
        sp.hoverBoost =
          Math.abs(hoverDiff) < 1e-3
            ? sp.hoverTarget
            : sp.hoverBoost + hoverDiff * hoverLerp;
        if (sp.hoverTarget === 0 && sp.hoverBoost < 1e-3) {
          sp.hoverBoost = 0;
        }
        activeTransform = true;
      }

      if (activeTransform || sp.needsTransform) {
        const group = impulseRefs.current[key];
        if (group) {
          group.position.y = sp.offsetY;
          group.rotation.set(sp.rotX, sp.rotY, 0);
          group.scale.setScalar(1 + sp.scalePop + sp.hoverBoost * HOVER_SCALE_BOOST);
        }
        sp.needsTransform = activeTransform;
      }

      // Brief ceramic emissive flash decay blended with hover glow
      if (sp.flash > 0) {
        sp.flash = Math.max(0, sp.flash - delta * 3.8);
      }
      const targetEmissive = Math.max(
        sp.flash * flashScale,
        sp.hoverBoost * HOVER_EMISSIVE_INTENSITY
      );
      if (
        Math.abs(targetEmissive - sp.lastEmissiveApplied) > 1e-4 ||
        (targetEmissive === 0 && sp.lastEmissiveApplied !== 0)
      ) {
        sp.lastEmissiveApplied = targetEmissive;
        const mat = activeMats[key];
        if (mat) {
          mat.emissiveIntensity = targetEmissive;
        }
      }
    }
  });

  const materials =
    !mobileTier && lowQuality && standardMaterialsRef.current
      ? standardMaterialsRef.current
      : resources.materials;

  return (
    <>
      {/* Studio lighting: warm hemisphere, soft directional key, gentle lavender point rim (desktop only) */}
      <hemisphereLight
        ref={hemiLightRef}
        color={resources.initial.hemiSky}
        groundColor={resources.initial.hemiGround}
        intensity={resources.initial.hemiIntensity}
      />
      <directionalLight
        ref={keyLightRef}
        position={KEY_LIGHT_POSITION}
        color="#fff8ea"
        intensity={resources.initial.keyIntensity}
      />
      {!mobileTier && (
        <pointLight
          ref={rimLightRef}
          position={RIM_LIGHT_POSITION}
          color={resources.initial.rim}
          intensity={resources.initial.rimIntensity}
          distance={14}
          decay={2}
        />
      )}

      <group ref={clusterRef}>
        {/* 1. Lavender Torus Knot — outer upper-left edge */}
        <group ref={knotDriftRef} scale={pieceScale}>
          <FloatingGroup speed={1.35} rotationIntensity={0.4} floatIntensity={0.22} phase={0.2}>
            <group ref={impulseRefCallbacks.knot}>
              <mesh
                ref={meshRefCallbacks.knot}
                userData={SCULPTURE_USER_DATA.knot}
                geometry={resources.geometries.knot}
                material={materials.knot}
                scale={0.56}
                rotation={KNOT_ROTATION}
              />
            </group>
          </FloatingGroup>
        </group>

        {/* 2. Soft Sage Sphere — outer lower-left edge */}
        <group ref={sphereDriftRef} scale={pieceScale}>
          <FloatingGroup speed={1.2} rotationIntensity={0.3} floatIntensity={0.2} phase={1.7}>
            <group ref={impulseRefCallbacks.sphere}>
              <mesh
                ref={meshRefCallbacks.sphere}
                userData={SCULPTURE_USER_DATA.sphere}
                geometry={resources.geometries.sphere}
                material={materials.sphere}
              />
            </group>
          </FloatingGroup>
        </group>

        {/* 3. Cream Rounded Pill — outer lower-right edge */}
        <group ref={creamBoxDriftRef} scale={pieceScale}>
          <FloatingGroup speed={1.45} rotationIntensity={0.42} floatIntensity={0.22} phase={3.1}>
            <group ref={impulseRefCallbacks.creamBox}>
              <mesh
                ref={meshRefCallbacks.creamBox}
                userData={SCULPTURE_USER_DATA.creamBox}
                geometry={resources.geometries.creamBox}
                material={materials.creamBox}
                rotation={CREAM_BOX_ROTATION}
              />
            </group>
          </FloatingGroup>
        </group>

        {/* 4. Lilac Accent Capsule — bottom-center edge */}
        <group ref={beadDriftRef} scale={pieceScale}>
          <FloatingGroup speed={1.55} rotationIntensity={0.45} floatIntensity={0.18} phase={4.6}>
            <group ref={impulseRefCallbacks.bead}>
              <mesh
                ref={meshRefCallbacks.bead}
                userData={SCULPTURE_USER_DATA.bead}
                geometry={resources.geometries.bead}
                material={materials.bead}
                rotation={BEAD_ROTATION}
              />
            </group>
          </FloatingGroup>
        </group>
      </group>
    </>
  );
});

export default function HeroScene({
  scrollProgressRef,
  pointerRef,
  interactionRef,
  frameloop = "always",
  mobileTier = false,
  onContextLost,
  onContextRestored,
  onReady,
  onDowngrade,
}) {
  const [dprCap, setDprCap] = useState(() =>
    mobileTier ? MOBILE_DPR_CAP : DESKTOP_DPR_CAP
  );
  const contextLostRef = useRef(false);
  const frameloopRef = useRef(frameloop);
  const cleanupContextListenersRef = useRef(null);
  const onContextLostRef = useRef(onContextLost);
  const onContextRestoredRef = useRef(onContextRestored);

  useLayoutEffect(() => {
    frameloopRef.current = frameloop;
  }, [frameloop]);

  useEffect(() => {
    onContextLostRef.current = onContextLost;
    onContextRestoredRef.current = onContextRestored;
  }, [onContextLost, onContextRestored]);

  useEffect(() => {
    return () => {
      cleanupContextListenersRef.current?.();
      cleanupContextListenersRef.current = null;
    };
  }, []);

  const handleLowQuality = useCallback(() => {
    setDprCap(MOBILE_DPR_CAP);
  }, []);

  const handleCreated = useCallback(({ gl, scene, camera }) => {
    cleanupContextListenersRef.current?.();
    const el = gl?.domElement;
    if (!el) return;

    const handleLost = (event) => {
      event.preventDefault();
      contextLostRef.current = true;
      onContextLostRef.current?.();
    };

    const handleRestored = () => {
      contextLostRef.current = false;
      try {
        gl.render(scene, camera);
      } catch {
        // Ignore transient render errors while restoring WebGL resources
      }
      onContextRestoredRef.current?.();
    };

    el.addEventListener("webglcontextlost", handleLost, false);
    el.addEventListener("webglcontextrestored", handleRestored, false);

    cleanupContextListenersRef.current = () => {
      el.removeEventListener("webglcontextlost", handleLost, false);
      el.removeEventListener("webglcontextrestored", handleRestored, false);
    };
  }, []);

  return (
    <Canvas
      dpr={mobileTier ? MOBILE_DPR_CAP : dprCap}
      frameloop={frameloop}
      gl={mobileTier ? MOBILE_CANVAS_GL : DESKTOP_CANVAS_GL}
      camera={CANVAS_CAMERA}
      aria-hidden="true"
      style={CANVAS_STYLE}
      onCreated={handleCreated}
    >
      <SculptureCluster
        scrollProgressRef={scrollProgressRef}
        pointerRef={pointerRef}
        interactionRef={interactionRef}
        contextLostRef={contextLostRef}
        frameloopRef={frameloopRef}
        mobileTier={mobileTier}
        onReady={onReady}
        onLowQuality={handleLowQuality}
        onDowngrade={onDowngrade}
      />
    </Canvas>
  );
}
