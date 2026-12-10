import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, Line } from "@react-three/drei";
import * as THREE from "three";

export type SceneMode = "idle" | "querying" | "results";

interface MatrixProps {
  mode: SceneMode;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

interface SlabDef {
  id: number;
  basePos: [number, number, number];
  rot: [number, number, number];
  scale: [number, number, number];
  phase: number;
}

function KnowledgeLattice({ mode, pointerRef }: MatrixProps) {
  const groupRef = useRef<THREE.Group>(null);
  const pulseRef = useRef<THREE.Mesh>(null);
  const slabsRef = useRef<(THREE.Mesh | null)[]>([]);
  const nodesRef = useRef<(THREE.Mesh | null)[]>([]);

  const { slabs, connections } = useMemo(() => {
    const items: SlabDef[] = [];
    const count = 11;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = i * 0.85;
      const radius = 1.15 + Math.sin(t * Math.PI) * 1.15;
      const x = Math.cos(angle) * radius;
      const y = (t - 0.5) * 3.1;
      const z = Math.sin(angle) * radius * 0.72;
      items.push({
        id: i,
        basePos: [x, y, z],
        rot: [0.22 + (i % 3) * 0.12, angle + 0.4, (i % 2 === 0 ? 1 : -1) * 0.15],
        scale: [0.78 + (i % 3) * 0.16, 1.05 + (i % 2) * 0.2, 0.06],
        phase: i * 0.55,
      });
    }
    const edges: Array<[THREE.Vector3, THREE.Vector3]> = [];
    for (let i = 0; i < count - 1; i++) {
      edges.push([new THREE.Vector3(...items[i].basePos), new THREE.Vector3(...items[i + 1].basePos)]);
      if (i + 3 < count) {
        edges.push([new THREE.Vector3(...items[i].basePos), new THREE.Vector3(...items[i + 3].basePos)]);
      }
    }
    return { slabs: items, connections: edges };
  }, []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const isQuerying = mode === "querying";
    const isResults = mode === "results";
    const isPortrait = state.size.width < 768;

    const portraitZOffset = isPortrait ? 1.1 : 0;
    const targetCamZ = (isQuerying ? 5.15 : isResults ? 6.45 : 6.0) + portraitZOffset;
    const targetCamX = pointerRef.current.x * 0.35 + (isResults && !isPortrait ? -0.35 : 0);
    const targetCamY = pointerRef.current.y * 0.22;

    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetCamX, 0.05);
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetCamY, 0.05);
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, 0.05);
    state.camera.lookAt(isResults && !isPortrait ? 0.5 : 0, 0, 0);

    if (groupRef.current) {
      const targetPosX = isPortrait ? 0 : isResults ? 2.35 : 0.25;
      const targetPosY = isResults ? 0.45 : 0;
      const targetPosZ = isResults ? -1.4 : 0;
      const baseScale = isPortrait ? 0.76 : 1.0;
      const targetScale = baseScale * (isResults ? 0.72 : isQuerying ? 0.92 : 1.0);

      groupRef.current.position.x = THREE.MathUtils.lerp(groupRef.current.position.x, targetPosX, 0.045);
      groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, targetPosY, 0.045);
      groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, targetPosZ, 0.045);
      groupRef.current.scale.setScalar(THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, 0.05));

      const spinSpeed = isQuerying ? 0.42 : 0.09;
      groupRef.current.rotation.y += delta * spinSpeed;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        pointerRef.current.y * 0.18 + 0.12,
        0.05
      );
      groupRef.current.rotation.z = THREE.MathUtils.lerp(
        groupRef.current.rotation.z,
        -pointerRef.current.x * 0.12,
        0.05
      );
    }

    slabs.forEach((slab, i) => {
      const mesh = slabsRef.current[i];
      const node = nodesRef.current[i];
      const pull = isQuerying ? 0.68 : 1.0;
      const bob = Math.sin(t * (isQuerying ? 2.2 : 0.9) + slab.phase) * 0.08;
      if (mesh) {
        mesh.position.x = THREE.MathUtils.lerp(mesh.position.x, slab.basePos[0] * pull, 0.06);
        mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, slab.basePos[1] * pull + bob, 0.06);
        mesh.position.z = THREE.MathUtils.lerp(mesh.position.z, slab.basePos[2] * pull, 0.06);
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, isResults ? 0.32 : 0.9, 0.06);
      }
      if (node) {
        node.position.x = THREE.MathUtils.lerp(node.position.x, slab.basePos[0] * pull, 0.06);
        node.position.y = THREE.MathUtils.lerp(node.position.y, slab.basePos[1] * pull + bob + 0.34, 0.06);
        node.position.z = THREE.MathUtils.lerp(node.position.z, slab.basePos[2] * pull + 0.06, 0.06);
        const nMat = node.material as THREE.MeshStandardMaterial;
        const wave = isQuerying ? 1.8 + Math.sin(t * 7 - i * 0.7) * 1.3 : isResults ? 0.45 : 0.9;
        nMat.emissiveIntensity = THREE.MathUtils.lerp(nMat.emissiveIntensity, wave, 0.1);
      }
    });

    if (pulseRef.current) {
      const idx = (t * (isQuerying ? 4.5 : 1.2)) % (slabs.length - 1);
      const i0 = Math.floor(idx);
      const frac = idx - i0;
      const a = slabs[i0].basePos;
      const b = slabs[i0 + 1].basePos;
      const pull = isQuerying ? 0.68 : 1.0;
      pulseRef.current.position.set(
        THREE.MathUtils.lerp(a[0], b[0], frac) * pull,
        THREE.MathUtils.lerp(a[1], b[1], frac) * pull,
        THREE.MathUtils.lerp(a[2], b[2], frac) * pull
      );
      pulseRef.current.scale.setScalar(isQuerying ? 1.35 : 0.65);
    }
  });

  return (
    <Float speed={mode === "querying" ? 2.2 : 1.1} rotationIntensity={0.12} floatIntensity={0.35}>
      <group ref={groupRef}>
        {slabs.map((s, idx) => (
          <React.Fragment key={s.id}>
            <mesh
              ref={(el) => {
                slabsRef.current[idx] = el;
              }}
              position={s.basePos}
              rotation={s.rot}
              scale={s.scale}
            >
              <boxGeometry args={[1, 1, 1]} />
              <meshPhysicalMaterial
                color="#1c2230"
                transmission={0.86}
                transparent
                opacity={0.9}
                roughness={0.16}
                metalness={0.08}
                thickness={0.55}
                ior={1.48}
                clearcoat={1}
                clearcoatRoughness={0.12}
                iridescence={0.32}
                reflectivity={0.85}
              />
            </mesh>
            <mesh
              ref={(el) => {
                nodesRef.current[idx] = el;
              }}
              position={[s.basePos[0], s.basePos[1] + 0.34, s.basePos[2] + 0.06]}
            >
              <sphereGeometry args={[0.048, 16, 16]} />
              <meshStandardMaterial
                color="#ff8c42"
                emissive="#f97316"
                emissiveIntensity={0.9}
                toneMapped={false}
              />
            </mesh>
          </React.Fragment>
        ))}

        {connections.map((pts, idx) => (
          <Line
            key={idx}
            points={pts}
            color={mode === "querying" ? "#f97316" : "#64748b"}
            transparent
            opacity={mode === "results" ? 0.14 : mode === "querying" ? 0.55 : 0.28}
            lineWidth={1}
          />
        ))}

        <mesh ref={pulseRef}>
          <sphereGeometry args={[0.075, 16, 16]} />
          <meshStandardMaterial
            color="#fff7ed"
            emissive="#ff5500"
            emissiveIntensity={mode === "querying" ? 3.2 : 1.2}
            toneMapped={false}
          />
        </mesh>
      </group>
    </Float>
  );
}

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export function SceneCanvas({ mode }: { mode: SceneMode }) {
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    function update(cx: number, cy: number) {
      pointerRef.current.x = (cx / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -((cy / window.innerHeight) * 2 - 1);
    }
    function onMove(e: MouseEvent) {
      update(e.clientX, e.clientY);
    }
    function onTouch(e: TouchEvent) {
      if (e.touches[0]) update(e.touches[0].clientX, e.touches[0].clientY);
    }
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchmove", onTouch);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <CanvasErrorBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 0, 6], fov: 45 }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        >
          <color attach="background" args={["#070709"]} />
          <fog attach="fog" args={["#070709", 5, 14]} />
          <ambientLight intensity={0.22} />
          <directionalLight position={[4, 6, 4]} intensity={1.1} color="#e2e8f0" />
          <pointLight position={[-3, -2, 3]} intensity={1.8} color="#f97316" distance={10} />

          <Environment resolution={256}>
            <Lightformer
              form="rect"
              intensity={2.4}
              color="#dbeafe"
              position={[-4, 4, 3]}
              scale={[6, 2, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={1.5}
              color="#f8fafc"
              position={[0, 6, -2]}
              scale={[8, 1.5, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={3.0}
              color="#f97316"
              position={[4.5, -2.5, 2]}
              scale={[4, 2, 1]}
              target={[0, 0, 0]}
            />
          </Environment>

          <KnowledgeLattice mode={mode} pointerRef={pointerRef} />
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
}
