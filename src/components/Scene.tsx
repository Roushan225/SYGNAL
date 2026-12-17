"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, Line, useGLTF, useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { densityFor, lerp, setReady, smooth, story, visibilityAt } from "@/lib/progress";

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
        <mesh key={s} rotation-x={-Math.PI / 2} position={[s * (ROAD_W / 2 + 130), -0.02, -300]}>
          <planeGeometry args={[260, 900]} />
          <meshStandardMaterial color="#3f5240" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/* Things beside the road. The pattern is built once and slid forward with the scroll; two copies
   leapfrog each other so there is never a gap or a jump. */
const SIDE_LEN = 520;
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
  // the tower stands in a small clearing inside the wood: its pattern coordinate is its world distance modulo the pattern length
  const tz = -(TOWER_Z0 % SIDE_LEN);
  const nearTower = (x: number, z: number, r: number) => Math.hypot(x - TOWER_X, z - tz) < r;
  // a dense wood on both sides: rows of trees from the verge out to the fog
  for (const side of [-1, 1]) {
    for (let row = 0; row < 12; row++) {
      for (let z = 0; z > -SIDE_LEN; z -= 4.2) {
        if (rnd() < 0.1) continue;
        const x = side * (ROAD_W / 2 + 5 + row * 5.2 + (rnd() - 0.5) * 3.5);
        const zz = z - rnd() * 3;
        if (nearTower(x, zz, 7)) continue;
        const kind = Math.floor(rnd() * TREE_FILES.length);
        const h = (row < 2 ? 6 : 8) + rnd() * 7; // taller further back, so the wood has depth
        e.set(0, rnd() * Math.PI * 2, 0);
        q.setFromEuler(e);
        trees[kind].push(m.clone().compose(new THREE.Vector3(x, 0, zz), q.clone(), new THREE.Vector3(h * (0.85 + rnd() * 0.4), h, h * (0.85 + rnd() * 0.4))));
      }
    }
    // tall trees ringed around the tower so it stands inside the jungle
    if (side === 1) {
      for (let k = 0; k < 14; k++) {
        const ang = (k / 14) * Math.PI * 2 + rnd() * 0.3;
        const r = 9 + rnd() * 3;
        const kind = Math.floor(rnd() * TREE_FILES.length);
        const h = 13 + rnd() * 6;
        e.set(0, rnd() * Math.PI * 2, 0);
        q.setFromEuler(e);
        trees[kind].push(m.clone().compose(new THREE.Vector3(TOWER_X + Math.cos(ang) * r, 0, tz + Math.sin(ang) * r), q.clone(), new THREE.Vector3(h * 0.9, h, h * 0.9)));
      }
    }
    // far forest, bigger trees on a wider spacing, so the overview has no bare ground out to the edge
    for (let row = 0; row < 11; row++) {
      for (let z = 0; z > -SIDE_LEN; z -= 9) {
        const x = side * (ROAD_W / 2 + 70 + row * 11 + (rnd() - 0.5) * 7);
        const kind = Math.floor(rnd() * TREE_FILES.length);
        const h = 16 + rnd() * 10;
        e.set(0, rnd() * Math.PI * 2, 0);
        q.setFromEuler(e);
        trees[kind].push(m.clone().compose(new THREE.Vector3(x, 0, z - rnd() * 6), q.clone(), new THREE.Vector3(h * 0.9, h, h * 0.9)));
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
      gltfs.map((g, gi) => {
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
        // flat muted greens, one per species: reads as one calm forest from the ground and from above
        mat.map = null;
        mat.color = new THREE.Color(["#56714f", "#44604a", "#62805a", "#4d6a52"][gi % 4]);
        mat.needsUpdate = true;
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

  const grp = useRef<THREE.Group>(null);
  useFrame(() => {
    const d = story.travel - last.current;
    last.current = story.travel;
    wheels.current.forEach((w) => (w.rotation.x -= d / 0.33));
    grp.current?.scale.setScalar(story.carScale);
  });

  return (
    <group ref={grp} position={[LANES[1], 0, 0]}>
      <primitive object={prep.root} />
      <TailLights p={prep} strength={1.2} />
      <Tag id="hero" position={[0, 3.2, 0]} />
      <Tag id="coords" position={[0, 8.4, 0]} />
    </group>
  );
}

type Traffic = { url: string; lane: number; d0: number; v: number; length: number; flip?: boolean; tint?: string };

// repaint a copy of a car model so one model can stand in for several cars
function tintCar(c: THREE.Object3D, tint?: string) {
  if (!tint) return;
  const col = new THREE.Color(tint);
  c.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const out = mats.map((mt) => {
      const cl = (mt as THREE.MeshStandardMaterial).clone();
      if (/^car$|body/i.test(cl.name)) cl.color.multiply(col);
      return cl;
    });
    m.material = Array.isArray(m.material) ? out : out[0];
  });
}

// Every car in a lane drives at the same speed, so cars never pass through each other.
// Distances are metres ahead of the hero at the start. All lanes are a little slower than the hero,
// so cars drift back slowly and end up queueing behind the crash.
const TRAFFIC: Traffic[] = [
  { url: "/models/rolls-royce.glb", lane: LANES[0], d0: 34, v: 0.97, length: 5.2 },
  { url: "/models/rolls-royce.glb", lane: LANES[0], d0: 62, v: 0.97, length: 5.2, tint: "#aeb9c7" },
  { url: "/models/car-ignition.glb", lane: LANES[1], d0: 30, v: 0.985, length: 4.4 },
  { url: "/models/rolls-royce.glb", lane: LANES[1], d0: 55, v: 0.985, length: 5.2 },
  { url: "/models/rolls-royce.glb", lane: LANES[2], d0: 38, v: 0.96, length: 5.2, tint: "#6b7480" },
  { url: "/models/car-ignition.glb", lane: LANES[2], d0: 62, v: 0.96, length: 4.4 },
];

const TRAFFIC_POS = [0, 1, 2, 3].map(() => new THREE.Vector3());

function TrafficCar({ t, idx }: { t: Traffic; idx?: number }) {
  const gltf = useGLTF(t.url);
  const ref = useRef<THREE.Group>(null);
  const prep = useMemo(() => prepare(gltf.scene, t.length, (c) => tintCar(c, t.tint)), [gltf, t.length, t.tint]);
  useFrame(() => {
    if (!ref.current) return;
    const d = t.d0 + (t.v - 1) * story.travel;
    ref.current.position.set(t.lane, 0, -d);
    ref.current.scale.setScalar(story.carScale);
    if (idx !== undefined) {
      TRAFFIC_POS[idx].set(t.lane, 2.4 * story.carScale, -d);
    }
  });
  return (
    <group ref={ref} rotation-y={t.flip ? 0 : Math.PI}>
      <primitive object={prep.root} />
      <TailLights p={prep} />
    </group>
  );
}


/* ----------------------------------------------------- reveal: crash, towers, signals */

// The crash is shown compressed: really about 500 m ahead, drawn closer so it fits the shot.
function crashDistance() {
  return 686.5 - story.travel; // 60 m once the car has braked to a stop
}
const CRASH_POS = new THREE.Vector3();
const TOWER_X = 24;
const TOWER_Z0 = 660; // metres ahead of the start, fixed in the world like the trees
const TOWER_A = new THREE.Vector3(TOWER_X, 0, -TOWER_Z0);
const HERO_POS = new THREE.Vector3(LANES[1], 2.6, 0);

// A label's position in the 3D scene, projected to the screen every frame. The text itself is drawn in Story.
function Tag({ id, position, at }: { id: string; position?: [number, number, number]; at?: () => THREE.Vector3 }) {
  const ref = useRef<THREE.Group>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (at) v.copy(at());
    else if (ref.current) ref.current.getWorldPosition(v);
    v.project(camera);
    story.labels[id] = { x: v.x * 0.5 + 0.5, y: -v.y * 0.5 + 0.5, z: v.z };
  });
  return <group ref={ref} position={position} />;
}

// spaced so no two cars overlap
const CRASH_CARS = [
  { url: "/models/rolls-royce.glb", lane: -3.8, dz: 0, yaw: 0.3, length: 5.2, flip: false, tint: undefined as string | undefined },
  { url: "/models/rolls-royce.glb", lane: 0.2, dz: -5, yaw: -0.4, length: 5.2, flip: false, tint: "#c9d3e0" },
  { url: "/models/car-ignition.glb", lane: 3.8, dz: 1, yaw: 0.2, length: 4.4, flip: false },
  { url: "/models/car-ignition.glb", lane: -3.6, dz: -12, yaw: 1.0, length: 4.4, flip: false },
  { url: "/models/rolls-royce.glb", lane: 3.8, dz: -11, yaw: -0.3, length: 5.2, flip: false },
  { url: "/models/car-ignition.glb", lane: 0, dz: -19, yaw: 0.7, length: 4.4, flip: false },
];

function Hazard({ p }: { p: Prepared }) {
  const tex = useGlowTexture();
  const mats = useRef<THREE.SpriteMaterial[]>([]);
  useFrame(({ clock }) => {
    const on = Math.sin(clock.elapsedTime * 7) > 0 ? 1 : 0.15;
    mats.current.forEach((m) => m && (m.opacity = on));
  });
  const spots: [number, number, number][] = [
    [-p.width * 0.4, p.height * 0.55, p.length / 2],
    [p.width * 0.4, p.height * 0.55, p.length / 2],
    [-p.width * 0.4, p.height * 0.55, -p.length / 2],
    [p.width * 0.4, p.height * 0.55, -p.length / 2],
  ];
  return (
    <>
      {spots.map((pos, i) => (
        <sprite key={i} position={pos} scale={[1.6, 1.2, 1]}>
          <spriteMaterial ref={(m) => { if (m) mats.current[i] = m; }} map={tex} color="#ffa51f" blending={THREE.AdditiveBlending} transparent depthWrite={false} />
        </sprite>
      ))}
    </>
  );
}

function CrashCar({ c }: { c: (typeof CRASH_CARS)[number] }) {
  const gltf = useGLTF(c.url);
  const ref = useRef<THREE.Group>(null);
  const prep = useMemo(() => prepare(gltf.scene, c.length, (o) => tintCar(o, c.tint)), [gltf, c.length, c.tint]);
  useFrame(() => {
    if (!ref.current) return;
    ref.current.position.set(c.lane * story.carScale, 0, -crashDistance() + c.dz * story.carScale);
    ref.current.scale.setScalar(story.carScale);
  });
  return (
    <group ref={ref} rotation-y={(c.flip ? 0 : Math.PI) + c.yaw}>
      <primitive object={prep.root} />
      <Hazard p={prep} />
    </group>
  );
}

function Crash() {
  const tmp = useMemo(() => new THREE.Vector3(), []);
  return (
    <>
      {CRASH_CARS.map((c, i) => (
        <CrashCar key={i} c={c} />
      ))}
      <Tag id="crash" at={() => tmp.set(0, 8 * story.carScale, -crashDistance() - 4)} />
    </>
  );
}

function TowerModel() {
  const gltf = useGLTF("/models/radio-tower.glb");
  const ref = useRef<THREE.Group>(null);
  const obj = useMemo(() => {
    const c = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = box.getSize(new THREE.Vector3());
    const ctr = box.getCenter(new THREE.Vector3());
    c.position.set(-ctr.x, -box.min.y, -ctr.z);
    const g = new THREE.Group();
    g.add(c);
    g.scale.setScalar(26 / size.y);
    return g;
  }, [gltf]);
  useFrame(() => {
    if (!ref.current) return;
    // fixed in the world: it moves past with the trees, never against them
    TOWER_A.z = -TOWER_Z0 + story.travel;
    ref.current.position.set(TOWER_X, 0, TOWER_A.z);
    ref.current.scale.setScalar(1 + 0.9 * story.lift);
    ref.current.visible = story.p > 0.5;
  });
  return (
    <group ref={ref}>
      <primitive object={obj} />
    </group>
  );
}

function Towers() {
  const tmp = useMemo(() => new THREE.Vector3(), []);
  return (
    <>
      <TowerModel />
      <Tag id="towerA" at={() => tmp.set(TOWER_X, 36 * (1 + 0.9 * story.lift), TOWER_A.z)} />
    </>
  );
}

const TOP_A = new THREE.Vector3();
const TOP_C = new THREE.Vector3();

function Link({ from, to, color, a, b, speedDot = 0.5 }: { from: () => THREE.Vector3; to: () => THREE.Vector3; color: string; a: number; b: number; speedDot?: number }) {
  const line = useRef<any>(null);
  const dot = useRef<THREE.Sprite>(null);
  const tex = useGlowTexture();
  const pts = useMemo(() => [new THREE.Vector3(), new THREE.Vector3(1, 1, 1)], []);
  useFrame(({ clock }) => {
    const vis = smooth(a, b, story.p);
    const f = from();
    const t = to();
    if (line.current) {
      line.current.geometry.setPositions([f.x, f.y, f.z, t.x, t.y, t.z]);
      line.current.visible = vis > 0.01 && story.p > 0.58;
      line.current.material.opacity = vis * 0.95;
      line.current.material.dashOffset = -clock.elapsedTime * 1.2;
      line.current.computeLineDistances?.();
    }
    if (dot.current) {
      const k = (clock.elapsedTime * speedDot) % 1;
      dot.current.position.lerpVectors(f, t, k);
      dot.current.visible = vis > 0.3;
      dot.current.scale.setScalar(5 + 3 * story.lift);
    }
  });
  return (
    <>
      <Line ref={line} points={pts} color={color} lineWidth={2.2} dashed dashSize={3} gapSize={2.2} transparent depthWrite={false} />
      <sprite ref={dot}>
        <spriteMaterial map={tex} color={color} blending={THREE.AdditiveBlending} transparent depthWrite={false} fog={false} />
      </sprite>
    </>
  );
}

function Signals() {
  const topA = () => TOP_A.set(TOWER_X, 24 * (1 + 0.9 * story.lift), TOWER_A.z);
  return (
    <>
      <Link from={() => HERO_POS.set(LANES[1], 3 * story.carScale, 0)} to={topA} color="#ffcc66" a={0.72} b={0.76} />
      {[0, 1, 2].map((i) => (
        <Link key={i} from={() => TRAFFIC_POS[i]} to={topA} color="#ffcc66" a={0.75 + i * 0.01} b={0.79 + i * 0.01} speedDot={0.4 + i * 0.07} />
      ))}
      {[0, 1, 2].map((i) => (
        <Link
          key={"s" + i}
          from={() => CRASH_POS.set(CRASH_CARS[i].lane * story.carScale, 3 * story.carScale, -crashDistance() + CRASH_CARS[i].dz * story.carScale)}
          to={topA}
          color="#ff5a3c"
          a={0.78 + i * 0.01}
          b={0.82 + i * 0.01}
          speedDot={0.3 + i * 0.05}
        />
      ))}
      <Tag id="towerB" at={() => TOP_C.set(0, 13 * story.carScale, -crashDistance() - 22)} />
    </>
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

    // distance driven: steady, then the car brakes to a stop once the warning arrives
    const brake = Math.min(1, Math.max(0, (p - 0.86) / 0.07));
    story.travel = 700 * (Math.min(p, 0.86) + 0.035 * (2 * brake - brake * brake));

    const a = smooth(0, 0.18, p); // intro push-in
    const l = smooth(0.62, 0.78, p); // camera lifts for the reveal
    story.lift = l;
    story.carScale = 1 + 0.6 * l; // a little larger from above; any more and neighbouring lanes overlap

    const px = lerp(4.2, 0, a), py = lerp(3.4, 1.7, a), pz = lerp(15, 6.6, a);
    const bob = Math.sin(story.travel * 1.3) * 0.012 * (1 - l) * smooth(0.18, 0.26, p);
    camera.position.set(lerp(px, -50, l), lerp(py, 84, l) + bob, lerp(pz, 50, l));
    look.set(lerp(lerp(0.4, 0, a), 8, l), lerp(lerp(1.2, 1.1, a), 0, l), lerp(lerp(-4, -14, a), -105, l));
    camera.lookAt(look);
    (camera as THREE.PerspectiveCamera).fov = lerp(lerp(34, 46, a), 50, l);
    camera.updateProjectionMatrix();

    const fog = scene.fog as THREE.FogExp2;
    fog.density = densityFor(visibilityAt(p));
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
        <TrafficCar key={i} t={t} idx={i < 4 ? i : undefined} />
      ))}
      <Crash />
      <Towers />
      <Signals />
      <Rig />
    </>
  );
}

export default function Scene() {
  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{ fov: 34, near: 0.1, far: 900, position: [4.2, 3.4, 15] }}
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

[...TREE_FILES, "/models/ferrari.glb", "/models/rolls-royce.glb", "/models/car-ignition.glb", "/models/radio-tower.glb"].forEach((u) => useGLTF.preload(u));
