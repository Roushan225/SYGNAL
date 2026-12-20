import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { detect } from "./index.mjs";

const t0 = Date.now();
const car = (id, km, speeds) => speeds.map((s, i) => ({ vehicleId: id, km, speedKmh: s, observedAt: t0 + i * 1000 }));
const cases = {
  crash: [...car("c1", 14.56, [100, 30, 0]), ...car("c2", 14.48, [100, 100, 0])],
  "normal traffic": [...car("a", 14.5, [100, 98, 101]), ...car("b", 14.4, [95, 96, 94])],
  "one car stops": [...car("a", 14.5, [100, 0, 0]), ...car("b", 14.4, [95, 96, 94])],
  "parked cars": [...car("a", 14.5, [0, 0, 0]), ...car("b", 14.45, [0, 0, 0])],
  "stops far apart": [...car("a", 14.9, [100, 0]), ...car("b", 13.9, [100, 0])],
};
for (const [name, readings] of Object.entries(cases)) {
  const alert = detect(readings);
  assert.equal(Boolean(alert), name === "crash", name);
  console.log("pass:", name, "->", alert ? `alert at ${alert.segmentId}` : "no alert");
}
if (process.argv[2]) {
  for (const name of ["crash", "normal traffic"]) {
    writeFileSync(`${process.argv[2]}/${name.split(" ")[0]}.json`, JSON.stringify({ readings: cases[name] }));
  }
}
