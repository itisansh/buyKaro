import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

// Tactile ceramic/vinyl palettes synced with buyKaro light & dark themes
const SCULPTURE_PALETTE = {
  light: {
    knot: "#eacbf9", // lavender
    creamBox: "#ffffef", // warm cream ceramic
    sphere: "#dbe2d1", // soft sage (--surface-alt harmony)
    bead: "#dfb4f3", // soft lilac accent
    rim: "#eacbf9",
    hemiSky: "#fffdf4",
    hemiGround: "#e0dac8",
    hemiIntensity: 1.3,
    keyIntensity: 1.55,
    rimIntensity: 2.2,
  },
  dark: {
    knot: "#b68fd0",
    creamBox: "#d9d4be",
    sphere: "#56614d",
    bead: "#a97fc4",
    rim: "#c99ce6",
    hemiSky: "#f0e8f6",
    hemiGround: "#282923",
    hemiIntensity: 1.05,
    keyIntensity: 1.45,
    rimIntensity: 2.6,
  },
};

const MAX_TILT_RAD = 0.24;
const FPS_WARMUP_FRAMES = 30;
const FPS_SAMPLE_FRAMES = 90;
const FPS_STEP1_THRESHOLD = 38;
const FPS_STEP2_THRESHOLD = 28;

// Viewport-proportional corner placements (fractions of halfWidth / halfHeight)
// so shapes frame the hero edges cleanly with the center photo unobstructed
const LAYOUT = {
  knot: { x: -0.86, y: 0.74, z: -0.15, dx: -0.34, dy: 0.28, dz: 0.18 },
  sphere: { x: -0.84, y: -0.66, z: -0.12, dx: -0.32, dy: -0.26, dz: 0.16 },
  creamBox: { x: 0.84, y: -0.68, z: 0.16, dx: 0.32, dy: -0.26, dz: 0.18 },
  bead: { x: 0.04, y: -0.84, z: 0.12, dx: 0.08, dy: -0.32, dz: 0.15 },
};

function FloatingGroup({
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
}

function getThemePalette() {
  if (typeof document === "undefined") return SCULPTURE_PALETTE.light;
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return isDark ? SCULPTURE_PALETTE.dark : SCULPTURE_PALETTE.light;
}

function isThemeTransitioning() {
  if (typeof document === "undefined") return false;
  return (
    document.documentElement.getAttribute("data-theme-transitioning") === "true"
  );
}

function createRoundedPillGeometry(
  width = 0.76,
  height = 0.44,
  depth = 0.36,
  radius = 0.18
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
    bevelSegments: 2,
    curveSegments: 8,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

function createCeramicMaterial(
  hexColor,
  metalness = 0.02,
  clearcoat = 0.35,
  clearcoatRoughness = 0.25
) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hexColor),
    roughness: 0.35,
    metalness,
    clearcoat,
    clearcoatRoughness,
  });
}

function createStandardMaterial(hexColor) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hexColor),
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

function SculptureCluster({
  scrollProgressRef,
  pointerRef,
  contextLostRef,
  frameloop,
  onReady,
  onLowQuality,
  onDowngrade,
}) {
  const { gl, scene, camera, viewport } = useThree();
  const [lowQuality, setLowQuality] = useState(false);

  const clusterRef = useRef(null);
  const knotDriftRef = useRef(null);
  const sphereDriftRef = useRef(null);
  const creamBoxDriftRef = useRef(null);
  const beadDriftRef = useRef(null);

  const hemiLightRef = useRef(null);
  const keyLightRef = useRef(null);
  const rimLightRef = useRef(null);

  const internalPointerRef = useRef({ x: 0, y: 0 });
  const smoothedScrollRef = useRef(0);
  const isMountedRef = useRef(false);
  const hasFiredReadyRef = useRef(false);
  const frameloopRef = useRef(frameloop);
  const standardMaterialsRef = useRef(null);
  const activeMaterialsRef = useRef(null);

  // Adaptive FPS governor state (0 = sampling full quality, 1 = sampling downgraded, 2 = settled)
  const governorRef = useRef({ stage: 0, warmup: 0, frames: 0, elapsed: 0 });

  const onReadyRef = useRef(onReady);
  const onLowQualityRef = useRef(onLowQuality);
  const onDowngradeRef = useRef(onDowngrade);

  useEffect(() => {
    frameloopRef.current = frameloop;
  }, [frameloop]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onLowQualityRef.current = onLowQuality;
    onDowngradeRef.current = onDowngrade;
  }, [onReady, onLowQuality, onDowngrade]);

  const resources = useMemo(() => {
    const initial = getThemePalette();

    const geometries = {
      knot: new THREE.TorusKnotGeometry(0.65, 0.2, 96, 16, 2, 3),
      sphere: new THREE.SphereGeometry(0.37, 24, 20),
      creamBox: createRoundedPillGeometry(0.76, 0.44, 0.36, 0.18),
      bead: new THREE.CapsuleGeometry(0.11, 0.24, 6, 12),
    };

    const materials = {
      knot: createCeramicMaterial(initial.knot, 0.02, 0.35, 0.25),
      sphere: createCeramicMaterial(initial.sphere, 0.0, 0.34, 0.28),
      creamBox: createCeramicMaterial(initial.creamBox, 0.0, 0.32, 0.26),
      bead: createCeramicMaterial(initial.bead, 0.02, 0.36, 0.24),
    };

    const targets = {
      knot: new THREE.Color(initial.knot),
      sphere: new THREE.Color(initial.sphere),
      creamBox: new THREE.Color(initial.creamBox),
      bead: new THREE.Color(initial.bead),
      rim: new THREE.Color(initial.rim),
      hemiSky: new THREE.Color(initial.hemiSky),
      hemiGround: new THREE.Color(initial.hemiGround),
      hemiIntensity: initial.hemiIntensity,
      keyIntensity: initial.keyIntensity,
      rimIntensity: initial.rimIntensity,
    };

    return { geometries, materials, targets, initial };
  }, []);

  if (!activeMaterialsRef.current) {
    activeMaterialsRef.current = resources.materials;
  }

  const snapPaletteToTargets = () => {
    const activeMats = activeMaterialsRef.current || resources.materials;
    const { targets } = resources;

    activeMats.knot.color.copy(targets.knot);
    activeMats.sphere.color.copy(targets.sphere);
    activeMats.creamBox.color.copy(targets.creamBox);
    activeMats.bead.color.copy(targets.bead);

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
  };

  // Sync dark/light palette targets via MutationObserver
  // Snap + single manual render on VT transitions or while paused off-screen (frameloop === "never")
  useEffect(() => {
    if (
      typeof document === "undefined" ||
      typeof MutationObserver === "undefined"
    ) {
      return undefined;
    }

    const syncTargets = () => {
      const next = getThemePalette();
      const { targets } = resources;
      targets.knot.set(next.knot);
      targets.sphere.set(next.sphere);
      targets.creamBox.set(next.creamBox);
      targets.bead.set(next.bead);
      targets.rim.set(next.rim);
      targets.hemiSky.set(next.hemiSky);
      targets.hemiGround.set(next.hemiGround);
      targets.hemiIntensity = next.hemiIntensity;
      targets.keyIntensity = next.keyIntensity;
      targets.rimIntensity = next.rimIntensity;

      if (isThemeTransitioning() || frameloopRef.current === "never") {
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

    const observer = new MutationObserver(syncTargets);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => observer.disconnect();
  }, [gl, scene, camera, resources, contextLostRef]);

  // Fallback pointer tracking only when HeroSection does not pass a shared pointerRef
  useEffect(() => {
    if (pointerRef || typeof window === "undefined") return undefined;

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      internalPointerRef.current.x = THREE.MathUtils.clamp(
        (event.clientX / w - 0.5) * 2,
        -1,
        1
      );
      internalPointerRef.current.y = THREE.MathUtils.clamp(
        (event.clientY / h - 0.5) * 2,
        -1,
        1
      );
    };

    const handlePointerLeave = () => {
      internalPointerRef.current.x = 0;
      internalPointerRef.current.y = 0;
    };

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
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        handlePointerLeave
      );
      window.removeEventListener("blur", handlePointerLeave);
    };
  }, [pointerRef]);

  // Dispose manually created geometries/materials cleanly on unmount (R3F v9 owns gl disposal)
  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      queueMicrotask(() => {
        if (isMountedRef.current || gl?.domElement?.isConnected) return;

        Object.values(resources.geometries).forEach((geometry) => {
          geometry.dispose();
        });
        Object.values(resources.materials).forEach((material) => {
          material.dispose();
        });
        if (standardMaterialsRef.current) {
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

  useFrame((_, rawDelta) => {
    // Fire onReady once the first WebGL frame runs so HeroCanvas can cross-fade in smoothly
    if (!hasFiredReadyRef.current) {
      hasFiredReadyRef.current = true;
      requestAnimationFrame(() => {
        if (isMountedRef.current) onReadyRef.current?.();
      });
    }

    // Adaptive FPS Governor: skip initial warmup frames so shader compile never downgrades 3D
    const gov = governorRef.current;
    if (
      frameloop === "always" &&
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
              // Step 1: drop DPR to 1 via HeroScene state and switch to zero-clearcoat MeshStandardMaterial
              if (!standardMaterialsRef.current) {
                const cur = resources.materials;
                standardMaterialsRef.current = {
                  knot: createStandardMaterial(cur.knot.color.getHex()),
                  sphere: createStandardMaterial(cur.sphere.color.getHex()),
                  creamBox: createStandardMaterial(cur.creamBox.color.getHex()),
                  bead: createStandardMaterial(cur.bead.color.getHex()),
                };
              }
              activeMaterialsRef.current = standardMaterialsRef.current;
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
    const snap = isThemeTransitioning();
    const colorLerp = snap ? 1 : 1 - Math.exp(-delta * 6);
    const motionLerp = 1 - Math.exp(-delta * 4.5);

    const activeMats = activeMaterialsRef.current || resources.materials;
    const { targets } = resources;

    // 1. Sync ceramic materials & studio lights (instant snap during View Transition, smooth otherwise)
    if (snap) {
      snapPaletteToTargets();
    } else {
      activeMats.knot.color.lerp(targets.knot, colorLerp);
      activeMats.sphere.color.lerp(targets.sphere, colorLerp);
      activeMats.creamBox.color.lerp(targets.creamBox, colorLerp);
      activeMats.bead.color.lerp(targets.bead, colorLerp);

      if (hemiLightRef.current) {
        hemiLightRef.current.color.lerp(targets.hemiSky, colorLerp);
        hemiLightRef.current.groundColor.lerp(targets.hemiGround, colorLerp);
        hemiLightRef.current.intensity = THREE.MathUtils.lerp(
          hemiLightRef.current.intensity,
          targets.hemiIntensity,
          colorLerp
        );
      }
      if (keyLightRef.current) {
        keyLightRef.current.intensity = THREE.MathUtils.lerp(
          keyLightRef.current.intensity,
          targets.keyIntensity,
          colorLerp
        );
      }
      if (rimLightRef.current) {
        rimLightRef.current.color.lerp(targets.rim, colorLerp);
        rimLightRef.current.intensity = THREE.MathUtils.lerp(
          rimLightRef.current.intensity,
          targets.rimIntensity,
          colorLerp
        );
      }
    }

    // 2. Gentle whole-cluster tilt synced with hero pointerRef (±0.24 rad max)
    const activePointer = pointerRef?.current ?? internalPointerRef.current;
    const px = THREE.MathUtils.clamp(activePointer.x || 0, -1, 1);
    const py = THREE.MathUtils.clamp(activePointer.y || 0, -1, 1);
    if (clusterRef.current) {
      const targetRotY = px * MAX_TILT_RAD;
      const targetRotX = py * MAX_TILT_RAD;
      clusterRef.current.rotation.y = THREE.MathUtils.lerp(
        clusterRef.current.rotation.y,
        targetRotY,
        motionLerp
      );
      clusterRef.current.rotation.x = THREE.MathUtils.lerp(
        clusterRef.current.rotation.x,
        targetRotX,
        motionLerp
      );
    }

    // 3. Radial outward drift driven by external scrollProgressRef (zero React re-renders)
    const rawProgress = scrollProgressRef?.current ?? 0;
    const clampedProgress = THREE.MathUtils.clamp(
      Number.isFinite(rawProgress) ? rawProgress : 0,
      0,
      1
    );
    smoothedScrollRef.current = THREE.MathUtils.lerp(
      smoothedScrollRef.current,
      clampedProgress,
      motionLerp
    );
    const s = smoothedScrollRef.current;

    applyDrift(knotDriftRef, LAYOUT.knot, halfW, halfH, s);
    applyDrift(sphereDriftRef, LAYOUT.sphere, halfW, halfH, s);
    applyDrift(creamBoxDriftRef, LAYOUT.creamBox, halfW, halfH, s);
    applyDrift(beadDriftRef, LAYOUT.bead, halfW, halfH, s);
  });

  const materials =
    lowQuality && standardMaterialsRef.current
      ? standardMaterialsRef.current
      : resources.materials;

  return (
    <>
      {/* Studio lighting: warm hemisphere, soft directional key, gentle lavender point rim */}
      <hemisphereLight
        ref={hemiLightRef}
        color={resources.initial.hemiSky}
        groundColor={resources.initial.hemiGround}
        intensity={resources.initial.hemiIntensity}
      />
      <directionalLight
        ref={keyLightRef}
        position={[4.5, 5, 6]}
        color="#fff8ea"
        intensity={resources.initial.keyIntensity}
      />
      <pointLight
        ref={rimLightRef}
        position={[-4.5, 2.5, 2.8]}
        color={resources.initial.rim}
        intensity={resources.initial.rimIntensity}
        distance={14}
        decay={2}
      />

      <group ref={clusterRef}>
        {/* 1. Lavender Torus Knot — outer upper-left edge */}
        <group
          ref={knotDriftRef}
          position={[LAYOUT.knot.x * halfW, LAYOUT.knot.y * halfH, LAYOUT.knot.z]}
          scale={pieceScale}
        >
          <FloatingGroup speed={1.35} rotationIntensity={0.4} floatIntensity={0.22} phase={0.2}>
            <mesh
              geometry={resources.geometries.knot}
              material={materials.knot}
              scale={0.56}
              rotation={[0.35, 0.45, -0.2]}
            />
          </FloatingGroup>
        </group>

        {/* 2. Soft Sage Sphere — outer lower-left edge */}
        <group
          ref={sphereDriftRef}
          position={[
            LAYOUT.sphere.x * halfW,
            LAYOUT.sphere.y * halfH,
            LAYOUT.sphere.z,
          ]}
          scale={pieceScale}
        >
          <FloatingGroup speed={1.2} rotationIntensity={0.3} floatIntensity={0.2} phase={1.7}>
            <mesh
              geometry={resources.geometries.sphere}
              material={materials.sphere}
            />
          </FloatingGroup>
        </group>

        {/* 3. Cream Rounded Pill — outer lower-right edge */}
        <group
          ref={creamBoxDriftRef}
          position={[
            LAYOUT.creamBox.x * halfW,
            LAYOUT.creamBox.y * halfH,
            LAYOUT.creamBox.z,
          ]}
          scale={pieceScale}
        >
          <FloatingGroup speed={1.45} rotationIntensity={0.42} floatIntensity={0.22} phase={3.1}>
            <mesh
              geometry={resources.geometries.creamBox}
              material={materials.creamBox}
              rotation={[0.28, -0.34, 0.18]}
            />
          </FloatingGroup>
        </group>

        {/* 4. Lilac Accent Capsule — bottom-center edge */}
        <group
          ref={beadDriftRef}
          position={[LAYOUT.bead.x * halfW, LAYOUT.bead.y * halfH, LAYOUT.bead.z]}
          scale={pieceScale}
        >
          <FloatingGroup speed={1.55} rotationIntensity={0.45} floatIntensity={0.18} phase={4.6}>
            <mesh
              geometry={resources.geometries.bead}
              material={materials.bead}
              rotation={[0.2, 0.35, Math.PI * 0.34]}
            />
          </FloatingGroup>
        </group>
      </group>
    </>
  );
}

export default function HeroScene({
  scrollProgressRef,
  pointerRef,
  frameloop = "always",
  onContextLost,
  onReady,
  onDowngrade,
}) {
  const [dprCap, setDprCap] = useState([1, 1.75]);
  const [canvasEl, setCanvasEl] = useState(null);
  const contextLostRef = useRef(false);
  const onContextLostRef = useRef(onContextLost);

  useEffect(() => {
    onContextLostRef.current = onContextLost;
  }, [onContextLost]);

  useEffect(() => {
    if (!canvasEl) return undefined;

    const handleLost = (event) => {
      event.preventDefault();
      contextLostRef.current = true;
      onContextLostRef.current?.();
    };

    canvasEl.addEventListener("webglcontextlost", handleLost, false);

    return () => {
      canvasEl.removeEventListener("webglcontextlost", handleLost, false);
    };
  }, [canvasEl]);

  const handleCreated = ({ gl }) => {
    setCanvasEl(gl?.domElement || null);
  };

  return (
    <Canvas
      dpr={dprCap}
      frameloop={frameloop}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
      }}
      camera={{ position: [0, 0, 7.2], fov: 38 }}
      aria-hidden="true"
      style={{ width: "100%", height: "100%", pointerEvents: "none" }}
      onCreated={handleCreated}
    >
      <SculptureCluster
        scrollProgressRef={scrollProgressRef}
        pointerRef={pointerRef}
        contextLostRef={contextLostRef}
        frameloop={frameloop}
        onReady={onReady}
        onLowQuality={() => setDprCap(1)}
        onDowngrade={onDowngrade}
      />
    </Canvas>
  );
}
