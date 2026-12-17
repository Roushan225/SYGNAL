"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF, useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { clamp01, lerp, setReady, smooth, story } from "@/lib/progress";

useGLTF.setDecoderPath("/draco/");

const FOG = new THREE.Color("#b9c3ca"); // early-morning fog, pale cool grey
const LANES = [-3.6, 0, 3.6];
const ROAD_W = 11.4;

/* ------------------------------------------------------------------ textures */

function useRoadTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 1024; // one period = 10 m of road
    const g = c.getContext("2d")!;
    g.fillStyle = "#3a3e43";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 60000; i++) {
      const v = 40 + Math.random() * 38;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + Math.random() * 0.4})`;
      g.fillRect(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    // darker tyre tracks and a few patches
    for (const x of [0.18, 0.5, 0.82]) {
      g.fillStyle = "rgba(20,22,26,0.18)";
      g.fillRect((x - 0.09) * 1024, 0, 0.05 * 1024, 1024);
      g.fillRect((x + 0.04) * 1024, 0, 0.05 * 1024, 1024);
    }
    g.fillStyle = "rgba(25,27,31,0.35)";
    g.fillRect(310, 120, 90, 240);
    g.fillRect(700, 600, 120, 200);
    // edge lines (solid) and lane lines (dashed)
    g.fillStyle = "#dfe3e4";
    g.fillRect(0.012 * 1024, 0, 9, 1024);
    g.fillRect(1024 - 0.012 * 1024 - 9, 0, 9, 1024);
    for (const x of [1 / 3, 2 / 3]) {
      g.fillRect(x * 1024 - 4, 0, 8, 300);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 60);
    t.anisotropy = 16;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

function useGlowTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.18, "rgba(255,255,255,0.55)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.12)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
}

/* ---------------------------------------------------------------------- road */

function Road() {
  const tex = useRoadTexture();
  useFrame(() => {
    tex.offset.y = story.travel / 10 / 1; // 1 texture period = 10 m
  });
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -300]}>
        <planeGeometry args={[ROAD_W, 700]} />
        <meshStandardMaterial map={tex} roughness={0.62} metalness={0.05} envMapIntensity={0.5} />
      </mesh>
      {/* verges */}
      {[-1, 1].map((s) => (
        <mesh key={s} rotation-x={-Math.PI / 2} position={[s * (ROAD_W / 2 + 30), -0.02, -300]}>
          <planeGeometry args={[60, 700]} />
          <meshStandardMaterial color="#59614f" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/* Things beside the road. The pattern is built once and slid forward with the scroll; two copies
   leapfrog each other so there is never a gap or a jump. */
const SIDE_LEN = 360;
const TREE_FILES = ["birch", "pine", "simple", "stylized"].map((n) => `/models/trees/${n}.glb`);

function buildSide() {
  const poles: THREE.Matrix4[] = [];
  const rails: THREE.Matrix4[] = [];
  const trees: THREE.Matrix4[][] = TREE_FILES.map(() => []);
  const bushes: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  // deterministic pseudo random so both copies match
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let z = 0; z > -SIDE_LEN; z -= 36) {
    poles.push(m.clone().compose(new THREE.Vector3(-ROAD_W / 2 - 1.6, 3.5, z), q, one));
    poles.push(m.clone().compose(new THREE.Vector3(ROAD_W / 2 + 1.6, 3.5, z - 18), q, one));
  }
  for (let z = 0; z > -SIDE_LEN; z -= 4) {
    rails.push(m.clone().compose(new THREE.Vector3(-ROAD_W / 2 - 0.5, 0.45, z), q, one));
    rails.push(m.clone().compose(new THREE.Vector3(ROAD_W / 2 + 0.5, 0.45, z), q, one));
  }
  // a dense wood on both sides: rows of trees from the verge out to the fog
  for (const side of [-1, 1]) {
    for (let row = 0; row < 10; row++) {
      for (let z = 0; z > -SIDE_LEN; z -= 4.2) {
        if (rnd() < 0.1) continue;
        const x = side * (ROAD_W / 2 + 5 + row * 5.2 + (rnd() - 0.5) * 3.5);
        const zz = z - rnd() * 3;
        const kind = Math.floor(rnd() * TREE_FILES.length);
        const h = (row < 2 ? 6 : 8) + rnd() * 7; // taller further back, so the wood has depth
        e.set(0, rnd() * Math.PI * 2, 0);
        q.setFromEuler(e);
        trees[kind].push(m.clone().compose(new THREE.Vector3(x, 0, zz), q.clone(), new THREE.Vector3(h * (0.85 + rnd() * 0.4), h, h * (0.85 + rnd() * 0.4))));
      }
    }
    // undergrowth between the road and the trees so no bare ground shows
    for (let z = 0; z > -SIDE_LEN; z -= 2.4) {
      const x = side * (ROAD_W / 2 + 2.5 + rnd() * 9);
      const r = 0.7 + rnd() * 1.3;
      bushes.push(m.clone().compose(new THREE.Vector3(x, r * 0.35, z - rnd() * 2), q, new THREE.Vector3(r * 1.5, r, r * 1.5)));
    }
  }
  return { poles, rails, trees, bushes };
}

function Inst({ mats, geometry, material, children }: { mats: THREE.Matrix4[]; geometry?: THREE.BufferGeometry; material?: THREE.Material; children?: React.ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    if (!ref.current) return;
    mats.forEach((mm, i) => ref.current!.setMatrixAt(i, mm));
    ref.current.instanceMatrix.needsUpdate = true;
  }, [mats]);
  return (
    <instancedMesh ref={ref} args={[geometry, material, mats.length]} frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

// one normalised (height 1, base on the ground, centred) geometry and material per tree file
function useTreeParts() {
  const gltfs = useGLTF(TREE_FILES);
  return useMemo(
    () =>
      gltfs.map((g) => {
        let mesh: THREE.Mesh | null = null;
        g.scene.traverse((o) => {
          if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
        });
        const src = mesh as unknown as THREE.Mesh;
        const geo = src.geometry.clone();
        src.updateWorldMatrix(true, false);
        geo.applyMatrix4(src.matrixWorld);
        geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        const c = bb.getCenter(new THREE.Vector3());
        geo.translate(-c.x, -bb.min.y, -c.z);
        geo.scale(1 / (bb.max.y - bb.min.y), 1 / (bb.max.y - bb.min.y), 1 / (bb.max.y - bb.min.y));
        const mat = (src.material as THREE.MeshStandardMaterial).clone();
        mat.side = THREE.DoubleSide;
        mat.roughness = 1;
        mat.color = new THREE.Color("#c9d2c4"); // soften the greens toward the morning haze
        return { geo, mat };
      }),
    [gltfs]
  );
}

function SideSet() {
  const data = useMemo(buildSide, []);
  const parts = useTreeParts();
  return (
    <>
      <Inst mats={data.poles}>
        <cylinderGeometry args={[0.07, 0.1, 7, 6]} />
        <meshStandardMaterial color="#6d737a" roughness={0.7} />
      </Inst>
      <Inst mats={data.rails}>
        <boxGeometry args={[0.12, 0.35, 4]} />
        <meshStandardMaterial color="#9aa1a6" roughness={0.5} metalness={0.5} />
      </Inst>
      <Inst mats={data.bushes}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#556149" roughness={1} flatShading />
      </Inst>
      {parts.map((pt, i) => (
        <Inst key={i} mats={data.trees[i]} geometry={pt.geo} material={pt.mat} />
      ))}
    </>
  );
}

function RoadSides() {
  const a = useRef<THREE.Group>(null);
  const b = useRef<THREE.Group>(null);
  useFrame(() => {
    const o = story.travel % SIDE_LEN;
    if (a.current) a.current.position.z = o;
    if (b.current) b.current.position.z = o - SIDE_LEN;
  });
  return (
    <>
      <group ref={a}>
        <SideSet />
      </group>
      <group ref={b}>
        <SideSet />
      </group>
    </>
  );
}

/* --------------------------------------------------------------------- cars */

type Prepared = { root: THREE.Group; width: number; height: number; length: number };

function prepare(source: THREE.Object3D, length: number, extra?: (c: THREE.Object3D) => void): Prepared {
  const c = source.clone(true);
  const box = new THREE.Box3().setFromObject(c);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  extra?.(c);
  c.position.set(-center.x, -box.min.y, -center.z);
  const g = new THREE.Group();
  g.add(c);
  const long = Math.max(size.x, size.z);
  const s = length / long;
  g.scale.setScalar(s);
  if (size.x > size.z) g.rotation.y = Math.PI / 2;
  const w = Math.min(size.x, size.z) * s;
  return { root: g, width: w, height: size.y * s, length };
}

function TailLights({ p, strength = 1 }: { p: Prepared; strength?: number }) {
  const tex = useGlowTexture();
  const spots: [number, number, number][] = [
    [-p.width * 0.36, p.height * 0.52, p.length / 2 + 0.05],
    [p.width * 0.36, p.height * 0.52, p.length / 2 + 0.05],
  ];
  return (
    <>
      {spots.map((pos, i) => (
        <sprite key={i} position={pos} scale={[1.5 * strength, 1.1 * strength, 1]}>
          <spriteMaterial map={tex} color="#ff2a1a" blending={THREE.AdditiveBlending} transparent depthWrite={false} opacity={0.9} />
        </sprite>
      ))}
    </>
  );
}

const BODY = new THREE.MeshPhysicalMaterial({ color: "#a0141c", metalness: 0.9, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05 });
const DETAILS = new THREE.MeshStandardMaterial({ color: "#d8dadc", metalness: 1, roughness: 0.45 });
const GLASS = new THREE.MeshPhysicalMaterial({ color: "#10161b", metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.55 });

function Hero() {
  const gltf = useGLTF("/models/ferrari.glb");
  const shadow = useTexture("/models/ferrari_ao.png");
  const wheels = useRef<THREE.Object3D[]>([]);
  const last = useRef(0);
  const prep = useMemo(() => {
    wheels.current = [];
    const p = prepare(gltf.scene.children[0] ?? gltf.scene, 4.5, (c) => {
      c.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (o.name === "body") mesh.material = BODY;
        if (["rim_fl", "rim_fr", "rim_rl", "rim_rr", "trim"].includes(o.name)) mesh.material = DETAILS;
        if (o.name === "glass") mesh.material = GLASS;
        if (o.name.startsWith("wheel_")) wheels.current.push(o);
      });
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
        new THREE.MeshBasicMaterial({ map: shadow, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.01;
      sh.renderOrder = 2;
      c.add(sh);
    });
    return p;
  }, [gltf, shadow]);

  useEffect(() => setReady(), []);

  useFrame(() => {
    const d = story.travel - last.current;
    last.current = story.travel;
    wheels.current.forEach((w) => (w.rotation.x -= d / 0.33));
  });

  return (
    <group position={[LANES[1], 0, 0]}>
      <primitive object={prep.root} />
      <TailLights p={prep} strength={1.2} />
    </group>
  );
}

type Traffic = { url: string; lane: number; d0: number; v: number; length: number; flip?: boolean };

const TRAFFIC: Traffic[] = [
  { url: "/models/rolls-royce.glb", lane: LANES[0], d0: 26, v: 1.0, length: 5.2 },
  { url: "/models/camaro-zl1.glb", lane: LANES[2], d0: 40, v: 1.03, length: 4.8, flip: true },
  { url: "/models/car-ignition.glb", lane: LANES[1], d0: 62, v: 0.99, length: 4.4 },
  { url: "/models/camaro-zl1.glb", lane: LANES[0], d0: 88, v: 1.02, length: 4.8, flip: true },
  { url: "/models/rolls-royce.glb", lane: LANES[2], d0: 112, v: 0.98, length: 5.2 },
  { url: "/models/car-ignition.glb", lane: LANES[0], d0: 138, v: 1.0, length: 4.4 },
];
const WRAP = 170;

function TrafficCar({ t }: { t: Traffic }) {
  const gltf = useGLTF(t.url);
  const ref = useRef<THREE.Group>(null);
  const prep = useMemo(() => prepare(gltf.scene, t.length), [gltf, t.length]);
  useFrame(() => {
    if (!ref.current) return;
    const d = ((t.d0 + (t.v - 1) * story.travel + 20) % WRAP + WRAP) % WRAP - 20;
    ref.current.position.set(t.lane, 0, -d);
  });
  return (
    <group ref={ref} rotation-y={t.flip ? 0 : Math.PI}>
      <primitive object={prep.root} />
      <TailLights p={prep} />
    </group>
  );
}

/* -------------------------------------------------------------- sky and light */

function SunGlow() {
  const tex = useGlowTexture();
  return (
    <sprite position={[-30, 22, -330]} scale={[260, 160, 1]}>
      <spriteMaterial map={tex} color="#ffd9a8" blending={THREE.AdditiveBlending} transparent depthWrite={false} fog={false} opacity={0.75} />
    </sprite>
  );
}

function Lights() {
  return (
    <>
      <hemisphereLight args={["#e6edf2", "#6c7168", 1.15]} />
      <directionalLight position={[-18, 14, -30]} intensity={1.6} color="#ffe2bd" />
      <directionalLight position={[10, 6, 20]} intensity={0.5} color="#cfd9e2" />
    </>
  );
}

/* ----------------------------------------------------------- camera and fog */

function Rig() {
  const { camera, scene } = useThree();
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    // smooth the scroll value so the shot glides and never jerks
    const k = 1 - Math.exp(-dt * 6);
    story.p += (story.target - story.p) * k;
    const p = story.p;
    story.travel = p * 520;

    const a = smooth(0, 0.18, p); // intro push-in
    camera.position.set(lerp(4.2, 0, a), lerp(3.4, 1.7, a), lerp(15, 6.6, a));
    look.set(lerp(0.4, 0, a), lerp(1.2, 1.1, a), lerp(-4, -14, a));
    camera.lookAt(look);
    (camera as THREE.PerspectiveCamera).fov = lerp(34, 46, a);
    camera.updateProjectionMatrix();

    const fog = scene.fog as THREE.FogExp2;
    fog.density = lerp(0.016, 0.034, smooth(0.15, 1, clamp01(p)));
  });
  return null;
}

function Content() {
  return (
    <>
      <color attach="background" args={[FOG.getStyle()]} />
      <fogExp2 attach="fog" args={[FOG.getHex(), 0.016]} />
      <Lights />
      <Environment resolution={256} frames={1} environmentIntensity={0.55}>
        <Lightformer form="rect" intensity={2.2} color="#fff1dc" position={[-6, 4, -10]} scale={[14, 6, 1]} />
        <Lightformer form="rect" intensity={1} color="#cfdbe5" position={[0, 8, 4]} scale={[20, 6, 1]} />
        <Lightformer form="ring" intensity={0.8} color="#ffffff" position={[6, 2, 8]} scale={4} />
      </Environment>
      <SunGlow />
      <Road />
      <RoadSides />
      <Hero />
      {TRAFFIC.map((t, i) => (
        <TrafficCar key={i} t={t} />
      ))}
      <Rig />
    </>
  );
}

export default function Scene() {
  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{ fov: 34, near: 0.1, far: 500, position: [4.2, 3.4, 15] }}
    >
      <Suspense fallback={null}>
        <Content />
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.85} luminanceSmoothing={0.3} />
          <Noise opacity={0.05} />
          <Vignette eskil={false} offset={0.25} darkness={0.55} />
        </EffectComposer>
      </Suspense>
    </Canvas>
  );
}

[...TREE_FILES, "/models/ferrari.glb", "/models/rolls-royce.glb", "/models/camaro-zl1.glb", "/models/car-ignition.glb"].forEach((u) => useGLTF.preload(u));
