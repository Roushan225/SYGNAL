"use client";

import { Component, createContext, Suspense, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, Line, useGLTF, useTexture } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { densityFor, lerp, setReady, smooth, story, visibilityAt } from "@/lib/progress";

useGLTF.setDecoderPath("/draco/");

// Distance driven (metres) at each scroll position. Steady at first, easing slower once the camera lifts so the
// car is still far from the crash when the warning arrives, then braking to a stop after the warning.
const TRAVEL = (() => {
  const N = 2000;
  const t = new Float32Array(N + 1);
  const sm = (a: number, b: number, x: number) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  for (let i = 1; i <= N; i++) {
    const p = (i - 0.5) / N;
    const speed = (700 - 313 * sm(0.6, 0.68, p)) * (1 - Math.min(1, Math.max(0, (p - 0.93) / 0.05)));
    t[i] = t[i - 1] + speed / N;
  }
  return t;
})();
function travelAt(p: number) {
  const x = Math.min(1, Math.max(0, p)) * (TRAVEL.length - 1);
  const i = Math.floor(x);
  return TRAVEL[i] + (TRAVEL[Math.min(i + 1, TRAVEL.length - 1)] - TRAVEL[i]) * (x - i);
}
// Maps the scroll position to the story position. The plain driving is shortened so the top view comes earlier;
// 42% of the scroll now reaches the point that used to be at 62%.
const LIFT_AT = 0.42;
function warp(sc: number) {
  return sc <= LIFT_AT ? (sc / LIFT_AT) * 0.62 : 0.62 + (sc - LIFT_AT) * (0.38 / (1 - LIFT_AT));
}
const STOP_GAP = 130; // metres short of the crash when the car has stopped
const CRASH_C0 = travelAt(1) + STOP_GAP;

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
    let seed = 42;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 60000; i++) {
      const v = 40 + rnd() * 38;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + rnd() * 0.4})`;
      g.fillRect(rnd() * 1024, rnd() * 1024, 1 + rnd() * 2, 1 + rnd() * 2);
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

const GlowTexContext = createContext<THREE.CanvasTexture | null>(null);

function createGlowTexture() {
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
}

function useGlowTexture() {
  const ctx = useContext(GlowTexContext);
  const fallback = useMemo(() => (ctx ? null : createGlowTexture()), [ctx]);
  return ctx ?? fallback!;
}

/* ---------------------------------------------------------------------- road */

function Road() {
  const tex = useRoadTexture();
  useFrame(() => {
    // eslint-disable-next-line react-hooks/immutability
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
  const dz = -((TOWER_Z0 + DC_Z_OFFSET) % SIDE_LEN);
  const nearTower = (x: number, z: number, r: number) => Math.hypot(x - TOWER_X, z - tz) < r || (Math.abs(x - DC_X) < 33 && Math.abs(z - dz) < 26);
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
        if (nearTower(x, z, 7)) continue;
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

function SideSet({
  data,
  parts,
}: {
  data: ReturnType<typeof buildSide>;
  parts: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[];
}) {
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
  const data = useMemo(() => buildSide(), []);
  const parts = useTreeParts();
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
        <SideSet data={data} parts={parts} />
      </group>
      <group ref={b}>
        <SideSet data={data} parts={parts} />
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
  const last = useRef(0);
  const prep = useMemo(() => {
    const wheelNodes: THREE.Object3D[] = [];
    const p = prepare(gltf.scene.children[0] ?? gltf.scene, 4.5, (c) => {
      c.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (o.name === "body") mesh.material = BODY;
        if (["rim_fl", "rim_fr", "rim_rl", "rim_rr", "trim"].includes(o.name)) mesh.material = DETAILS;
        if (o.name === "glass") mesh.material = GLASS;
        if (o.name.startsWith("wheel_")) wheelNodes.push(o);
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
    return { ...p, wheelNodes };
  }, [gltf, shadow]);

  useEffect(() => setReady(), []);

  const grp = useRef<THREE.Group>(null);
  useFrame(() => {
    const d = story.travel - last.current;
    last.current = story.travel;
    prep.wheelNodes.forEach((w) => (w.rotation.x -= d / 0.33));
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

const TRAFFIC_POS = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());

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

// The crash is drawn closer than real life so it fits the shot.
function crashDistance() {
  return CRASH_C0 - story.travel;
}
const CRASH_POS = new THREE.Vector3();
const TOWER_X = 24;

const TOWER_Z0 = travelAt(0.8) + 150; // metres ahead of the start, fixed in the world like the trees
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
      <Tag id="towerA" at={() => tmp.set(TOWER_X, 28 * (1 + 0.9 * story.lift), TOWER_A.z)} />
    </>
  );
}

const TOP_A = new THREE.Vector3();
const TOP_B = new THREE.Vector3();
const TOP_C = new THREE.Vector3();
const TOP_D = new THREE.Vector3();
const TOP_E = new THREE.Vector3();

function Link({ from, to, color, a, b, speedDot = 0.5, width = 1.4, strength = 0.6, fade }: { from: () => THREE.Vector3; to: () => THREE.Vector3; color: string; a: number; b: number; speedDot?: number; width?: number; strength?: number; fade?: [number, number, number] }) {
  const line = useRef<ComponentRef<typeof Line>>(null);
  const dot = useRef<THREE.Sprite>(null);
  const tex = useGlowTexture();
  const pts = useMemo(() => [new THREE.Vector3(), new THREE.Vector3(1, 1, 1)], []);
  useFrame(({ clock }) => {
    // fade = [from, to, level kept]: after "from" the line quietly drops to a faint level
    const dim = fade ? 1 - (1 - fade[2]) * smooth(fade[0], fade[1], story.p) : 1;
    const vis = smooth(a, b, story.p) * dim * (1 - smooth(0.965, 0.985, story.p));
    const f = from();
    const t = to();
    if (line.current) {
      line.current.geometry.setPositions([f.x, f.y, f.z, t.x, t.y, t.z]);
      line.current.visible = vis > 0.01 && story.p > 0.58;
      line.current.material.opacity = vis * strength;
      line.current.material.dashOffset = -clock.elapsedTime * 1.2;
      line.current.computeLineDistances?.();
    }
    if (dot.current) {
      const k = (clock.elapsedTime * speedDot) % 1;
      dot.current.position.lerpVectors(f, t, k);
      dot.current.visible = vis > 0.3;
      dot.current.scale.setScalar((3.5 + 2.5 * story.lift) * (0.4 + 0.6 * dim));
    }
  });
  return (
    <>
      <Line ref={line} points={pts} color={color} lineWidth={width} dashed dashSize={3} gapSize={2.6} transparent depthWrite={false} />
      <sprite ref={dot}>
        <spriteMaterial map={tex} color={color} blending={THREE.AdditiveBlending} transparent depthWrite={false} fog={false} />
      </sprite>
    </>
  );
}

/* The SYGNAL data centre: a small compound built from the city kit, in a clearing beside the tower.
   Fixed in the world like the tower. Data goes tower -> SYGNAL (it works out the stop) -> tower -> out to the cars. */
const DC_X = -72;
const DC_Z_OFFSET = 42; // metres further ahead than the tower
const DC_POS = new THREE.Vector3(DC_X, 0, 0);
const DC_FILES = ["dc-large", "dc-wide", "dc-low", "dc-small"].map((n) => `/models/city/${n}.glb`);

// timeline (scroll progress)
const REPORT_A = 0.66; // cars report to the tower
const TO_SYGNAL_A = 0.82; // tower hands the data to SYGNAL
const BACK_A = 0.875; // SYGNAL answers
const WAVE_A = 0.89; // warning ring leaves the tower
const WAVE_B = 0.925; // ring has reached the cars; the phone alert arrives

function fitBuilding(source: THREE.Object3D, footprint: number, tone: string) {
  const c = source.clone(true);
  const box = new THREE.Box3().setFromObject(c);
  const size = box.getSize(new THREE.Vector3());
  const ctr = box.getCenter(new THREE.Vector3());
  c.position.set(-ctr.x, -box.min.y, -ctr.z);
  c.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mt = (m.material as THREE.MeshStandardMaterial).clone();
    mt.map = null;
    mt.color = new THREE.Color(tone);
    mt.roughness = 0.8;
    m.material = mt;
  });
  const g = new THREE.Group();
  g.add(c);
  const k = footprint / Math.max(size.x, size.z);
  g.scale.setScalar(k);
  g.userData.h = size.y * k;
  g.userData.d = size.z * k;
  return g;
}

// The SYGNAL mark: three layers of fog over a dark tile, with the name beneath. Drawn in code so it needs no file.
function useSygnalLogo() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1d2830";
    g.beginPath();
    g.roundRect(0, 0, 512, 512, 56);
    g.fill();
    const rows: [number, number, number][] = [
      [150, 300, 1],
      [210, 360, 0.7],
      [270, 260, 0.45],
    ];
    rows.forEach(([y, w, a]) => {
      g.fillStyle = `rgba(255,243,223,${a})`;
      g.beginPath();
      g.roundRect(256 - w / 2, y - 22, w, 44, 22);
      g.fill();
    });
    const face = getComputedStyle(document.body).getPropertyValue("--font-display") || "serif";
    g.fillStyle = "#fff3df";
    g.font = `96px ${face}, serif`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText("SYGNAL", 256, 430, 440);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
}

function DataCenter() {
  const logo = useSygnalLogo();
  const gltfs = useGLTF(DC_FILES);
  const root = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Sprite>(null);
  const tex = useGlowTexture();
  const parts = useMemo(
    () => [
      { g: fitBuilding(gltfs[0].scene, 15, "#c9ced2"), at: [0, 0, 0], r: 0 },
      { g: fitBuilding(gltfs[1].scene, 13, "#aeb5ba"), at: [-14, 0, 8], r: 0 },
      { g: fitBuilding(gltfs[2].scene, 9, "#b9bfc4"), at: [12, 0, 9], r: 0 },
      { g: fitBuilding(gltfs[3].scene, 7, "#a7aeb3"), at: [11, 0, -10], r: 0 },
    ],
    [gltfs]
  );
  useFrame(({ clock }) => {
    if (!root.current) return;
    DC_POS.set(DC_X, 0, -(TOWER_Z0 + DC_Z_OFFSET) + story.travel);
    root.current.position.copy(DC_POS);
    root.current.scale.setScalar(1 + 0.3 * story.lift);
    root.current.visible = story.p > 0.5;
    // lit up while it works: from when the tower hands it the data until it has answered
    const work = smooth(TO_SYGNAL_A, TO_SYGNAL_A + 0.02, story.p) * (1 - smooth(WAVE_A + 0.01, WAVE_B, story.p));
    if (glow.current) {
      glow.current.material.opacity = work * (0.55 + 0.35 * Math.sin(clock.elapsedTime * 6));
    }
  });
  return (
    <group ref={root}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.08, 0]}>
        <planeGeometry args={[42, 32]} />
        <meshStandardMaterial color="#7d848a" roughness={1} />
      </mesh>
      {parts.map((pt, i) => (
        <group key={i} position={pt.at as [number, number, number]}>
          <primitive object={pt.g} />
        </group>
      ))}
      {/* the SYGNAL logo, upright on the face of the main building that the cars come towards */}
      <mesh position={[0, (parts[0].g.userData.h as number) * 0.62, (parts[0].g.userData.d as number) / 2 + 0.4]} renderOrder={2}>
        <planeGeometry args={[12, 12]} />
        <meshBasicMaterial map={logo} toneMapped={false} />
      </mesh>
      <sprite ref={glow} position={[0, 22, 0]} scale={[46, 30, 1]}>
        <spriteMaterial map={tex} color="#8fd6ff" blending={THREE.AdditiveBlending} transparent depthWrite={false} fog={false} opacity={0} />
      </sprite>
    </group>
  );
}

// A car flashes when the warning's dot reaches it. Cars further from the tower get it a moment later.
function Flash({ at }: { at: () => THREE.Vector3 }) {
  const sp = useRef<THREE.Sprite>(null);
  const tex = useGlowTexture();
  useFrame(() => {
    if (!sp.current) return;
    const pos = at();
    sp.current.position.copy(pos);
    const d = Math.hypot(pos.x - TOWER_X, pos.z - TOWER_A.z);
    const arrive = WAVE_A + 0.012 + d * 0.00012;
    const since = story.p - arrive;
    const k = since < 0 ? 0 : 0.35 + 0.65 * Math.exp(-since / 0.008);
    sp.current.visible = k > 0.02;
    sp.current.scale.setScalar(9 * (0.7 + 0.3 * k));
    (sp.current.material as THREE.SpriteMaterial).opacity = k * (1 - smooth(0.965, 0.985, story.p));
  });
  return (
    <sprite ref={sp} visible={false}>
      <spriteMaterial map={tex} color="#9fdcff" blending={THREE.AdditiveBlending} transparent depthWrite={false} fog={false} />
    </sprite>
  );
}

function Signals() {
  const topA = () => TOP_A.set(TOWER_X, 24 * (1 + 0.9 * story.lift), TOWER_A.z);
  const roof = () => TOP_B.set(DC_X, 17 * (1 + 0.3 * story.lift), -(TOWER_Z0 + DC_Z_OFFSET) + story.travel);
  const keep: [number, number, number] = [TO_SYGNAL_A, TO_SYGNAL_A + 0.03, 0.12];
  return (
    <>
      {/* 1. cars report to the tower: thin, quiet lines. Yellow = moving, red = stopped */}
      <Link from={() => HERO_POS.set(LANES[1], 3 * story.carScale, 0)} to={topA} color="#ffcc66" a={REPORT_A} b={REPORT_A + 0.04} fade={keep} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Link key={i} from={() => TRAFFIC_POS[i]} to={topA} color="#ffcc66" a={REPORT_A + 0.02 + i * 0.008} b={REPORT_A + 0.06 + i * 0.008} speedDot={0.35 + i * 0.04} fade={keep} />
      ))}
      {[0, 1, 2].map((i) => (
        <Link
          key={"s" + i}
          from={() => CRASH_POS.set(CRASH_CARS[i].lane * story.carScale, 3 * story.carScale, -crashDistance() + CRASH_CARS[i].dz * story.carScale)}
          to={topA}
          color="#ff5a3c"
          a={0.76 + i * 0.008}
          b={0.8 + i * 0.008}
          speedDot={0.3 + i * 0.05}
          fade={keep}
        />
      ))}
      {/* 2. tower -> SYGNAL: one strong line. 3. SYGNAL -> tower: one line back */}
      <Link from={topA} to={roof} color="#8fd6ff" a={TO_SYGNAL_A} b={TO_SYGNAL_A + 0.02} width={3} strength={0.95} speedDot={0.8} fade={[BACK_A, BACK_A + 0.02, 0.15]} />
      <Link from={roof} to={topA} color="#b6f0c8" a={BACK_A} b={BACK_A + 0.015} width={3} strength={0.95} speedDot={0.9} />
      {/* 4. warning goes out the same way the data came in: dotted lines and dots from the tower to each car */}
      <Link from={topA} to={() => HERO_POS.set(LANES[1], 3 * story.carScale, 0)} color="#9fdcff" a={WAVE_A} b={WAVE_A + 0.012} speedDot={0.5} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Link key={"w" + i} from={topA} to={() => TRAFFIC_POS[i]} color="#9fdcff" a={WAVE_A + i * 0.003} b={WAVE_A + 0.012 + i * 0.003} speedDot={0.45 + i * 0.03} />
      ))}
      <Flash at={() => HERO_POS.set(LANES[1], 3 * story.carScale, 0)} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Flash key={i} at={() => TRAFFIC_POS[i]} />
      ))}
      <Tag id="towerB" at={() => TOP_C.set(0, 11 * story.carScale, -crashDistance() - 22)} />
      <Tag id="bc" at={() => TOP_D.set(TOWER_X, 32 * (1 + 0.9 * story.lift), TOWER_A.z)} />
      <Tag id="sygnal" at={() => TOP_E.set(DC_X, 28 * (1 + 0.3 * story.lift), -(TOWER_Z0 + DC_Z_OFFSET) + story.travel)} />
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
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    const { camera, scene, size } = state;
    // smooth the scroll value so the shot glides and never jerks
    const k = 1 - Math.exp(-dt * 6);
    story.p += (warp(story.target) - story.p) * k;
    const p = story.p;

    // distance driven: steady, then the car brakes to a stop once the warning arrives
    story.travel = travelAt(p);

    const a = smooth(0, 0.18, p); // intro push-in
    const l = smooth(0.62, 0.78, p); // camera lifts for the reveal
    story.lift = l;
    story.carScale = 1 + 0.6 * l; // a little larger from above; any more and neighbouring lanes overlap

    // On narrow portrait screens, gently pull the overview camera higher/wider so both hero car and crash stay framed.
    const aspect = size.width / Math.max(1, size.height);
    const narrow = Math.max(0, 1.15 - aspect);
    const px = lerp(4.2, 0, a), py = lerp(3.4, 1.7, a), pz = lerp(15, 6.6, a);
    const bob = Math.sin(story.travel * 1.3) * 0.012 * (1 - l) * smooth(0.18, 0.26, p);
    camera.position.set(lerp(px, -34 - narrow * 16, l), lerp(py, 104 + narrow * 42, l) + bob, lerp(pz, 70 + narrow * 24, l));
    look.set(lerp(lerp(0.4, 0, a), 8, l), lerp(lerp(1.2, 1.1, a), 0, l), lerp(lerp(-4, -14, a), -75, l));
    camera.lookAt(look);
    (camera as THREE.PerspectiveCamera).fov = lerp(lerp(34, 46, a), 56 + narrow * 10, l);
    camera.updateProjectionMatrix();

    const fog = scene.fog as THREE.FogExp2;
    fog.density = densityFor(visibilityAt(p));
  });
  return null;
}

function Content() {
  const glowTex = useMemo(() => createGlowTexture(), []);
  return (
    <GlowTexContext.Provider value={glowTex}>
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
        <TrafficCar key={i} t={t} idx={i} />
      ))}
      <Crash />
      <Towers />
      <DataCenter />
      <Signals />
      <Rig />
    </GlowTexContext.Provider>
  );
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    setReady();
  }
  render() {
    if (this.state.failed) {
      return <SceneFallback />;
    }
    return this.props.children;
  }
}

function SceneFallback() {
  useEffect(() => setReady(), []);
  return (
    <div className="scene-fallback" role="region" aria-label="3D simulation fallback">
      <div className="scene-fallback-inner">
        <p className="ed-eyebrow">Simulated Demo · Fallback View</p>
        <h3>3D WebGL highway view is unavailable on this device.</h3>
        <p>
          In the interactive simulation, visibility drops from 110 m to 30 m before a 6-vehicle pile-up ahead. SYGNAL detects 3 vehicles stopped below 10 km/h and issues an upstream alert 250–300 m+ before the queue tail. Continue scrolling to explore the problem data and AWS architecture.
        </p>
      </div>
    </div>
  );
}

export default function Scene() {
  const [webglOk] = useState<boolean>(() => {
    try {
      const c = document.createElement("canvas");
      return Boolean(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch {
      return false;
    }
  });

  if (!webglOk) {
    return <SceneFallback />;
  }

  return (
    <SceneErrorBoundary>
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ fov: 34, near: 0.1, far: 900, position: [4.2, 3.4, 15] }}
        onCreated={() => setReady()}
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
    </SceneErrorBoundary>
  );
}

[...TREE_FILES, "/models/ferrari.glb", "/models/rolls-royce.glb", "/models/car-ignition.glb", "/models/radio-tower.glb", ...DC_FILES].forEach((u) => useGLTF.preload(u));
