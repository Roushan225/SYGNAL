# Veil: handover

Veil (placeholder name) is a **fog crash early warning**: it notices traffic that has suddenly stopped on a highway in fog and warns the cars behind, with no app to install. This repo is the marketing site plus a scroll-driven 3D demo of the idea, built for the WeMakeDevs x AWS Winter Hacks. Submission closes **Sun 20 Dec, midnight IST**. Everything here is **simulated**: nothing on the page is real-world data from our own system, and it must stay labelled that way.

## Current state (Thu 17 Dec 2026)

**Built and working**
- Marketing first screen with an animated road picture (`Hero.tsx`).
- The full scroll-driven 3D demo (`Story.tsx`, `Scene.tsx`): fog drive, crash, top view, cars reporting to the tower, tower to the Veil data centre and back, warning out to the cars, phone alert with chime and a spoken English then Hindi line (browser voices, simulated; the plan is Amazon Polly), car brakes in time.
- Wording now matches the team's design PDFs: warning 250 to 300 m or more before the queue tail, telecom delivery marked as roadmap, everything marked simulated.

**Not built**
- Problem section (use the figures from the Part 1 PDF: 10 to 12 vehicles plus 2 trucks at Nuh, Dec 2025, Business Today; signs and patrols as today's response, NHAI; a Dec 2024 government reply that IMD has no plans for a road fog warning system, PIB).
- How it works (AWS services, state machine, measured timings only), Team, honest close, footer credits. The nav links for these do nothing yet.
- The real detector on AWS and any measured numbers.

**Open concerns from review (not yet handled)**
1. Telecom position error can bleed across opposite carriageways or service roads: keep map matching, direction and a confidence score as a separate module. The design PDFs split by direction but do not mention confidence.
2. The queue tail moves backward as cars pile up: add a sixth test scenario (growing queue, car arriving at 100 to 120 km/h). The demo does not show the warning zone growing yet.
3. Check that all seven AWS services (IoT Core, Kinesis, Lambda, DynamoDB, EventBridge, Location Service, Polly) exist in ap-south-1 or ap-south-2, and measure real end-to-end delay before showing any timing.
4. Present telecom as a pluggable adapter on the roadmap; the simulator feeds normalised events (id, position, speed, direction, timestamp).
5. Show exactly what is automated: speed-collapse detection, warning zones updating as the queue grows, hands-free Hindi and English voice alerts.
6. Label every slide measured, estimated or simulated, and prioritise one working end-to-end flow over extra features.

**Naming:** the product name Veil is a placeholder and appears on the page and in the code. This repository is called SYGNAL.

## Run it

```bash
npm install
npm run dev -- -p 4300     # http://localhost:4300
npx tsc --noEmit           # type check, should print nothing
```

Node 20 or newer. Stack: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind 4, React Three Fiber 9 + drei + postprocessing, three 0.187, GSAP, Lenis. Read `AGENTS.md` before touching Next.js code: this version has breaking changes.

If styles look stale in dev, stop the server, run `rm -rf .next`, start it again. This happened once and a restart alone did not fix it.

## What the page is

One page, top to bottom:

1. **First screen** (`src/components/Hero.tsx`): marketing hero. Nav, headline "Warn the cars behind.", one line, "Watch the demo" button, and a small animated road picture (GSAP loop: car approaches, warning arrives, car brakes). It is white and scrolls away like a curtain, uncovering the 3D scene underneath.
2. **The 3D demo** (`src/components/Story.tsx` + `Scene.tsx`): a long scroll (1500vh) that drives one continuous 3D scene. Early-morning fog, a Ferrari driving, visibility stepping down 110 -> 60 -> 50 -> 40 -> 30 m, a crash ahead, the camera lifting to a top view, cars reporting to a cell tower, the tower sending to the Veil data centre, the data centre answering, the warning going back out to every car, a phone alert with a chime, the car braking in time.

Not built yet: Problem section, How it works, Team, Honest close (the nav links for these do nothing yet).

## How the demo is wired (read this before editing)

- **One scroll number drives everything.** `src/lib/progress.ts` holds a mutable `story` object (`target`, smoothed `p` from 0 to 1, `travel`, `lift`, `carScale`, projected `labels`). There is no React re-render while scrolling. `Story.tsx` updates the DOM overlays imperatively in a `requestAnimationFrame` loop. `Scene.tsx` reads `story` inside `useFrame`.
- **The story starts where its track starts.** `Story.tsx` measures the track element so the first screen above it does not shift the timeline. A new section above the demo is fine; keep the track as the last element.
- **World frame.** The hero car stays at the origin facing -z and the world scrolls past (`travel` metres). Road texture, roadside trees/poles/rails are leapfrogging instanced copies. The tower, data centre and crash are fixed in the world at `z = -Z + travel`.
- **Distance driven** is the `TRAVEL` table in `Scene.tsx` (`travelAt(p)`), with `warp()` in the same file mapping scroll to story position (the plain driving is shortened; the top view arrives at 42% of the scroll). The car stops `STOP_GAP` (130 m) short of the crash.
- **Key timeline constants** (`Scene.tsx`, `progress.ts`, labels in `Story.tsx`): visibility stops in `STOPS`; camera lift `smooth(.62,.78,p)`; signal flow `REPORT_A=.66`, `TO_VEIL_A=.82`, `BACK_A=.875`, `WAVE_A=.89`; detection board .79 to .96; phone alert and chime at .925. Change them together; they are read in both files.
- **Fog** is `FogExp2` with density `1.73 / visibility`.
- **Labels in the 3D scene** use our own `Tag` component that projects world positions into `story.labels`, drawn as DOM `.tag3d` divs. Do **not** use drei `<Html>`: it crashes under React 19 on unmount.
- **Signal lines** are the `Link` component (drei `Line`, dashed, with a moving dot). Colours: yellow = a moving car reporting, red = a stopped car reporting, light blue = the tower sending, green = the answer coming back, light blue lines again for the warning going out to cars.
- **Cars:** Ferrari is the hero (wheels spin). Traffic uses Rolls Royce and "car-ignition" models repainted with `tintCar`. Each lane has a constant speed and cars start at least 24 m apart so they never overlap. A 6-car crash cluster has blinking hazards.
- **The data centre** is four City Kit buildings on a concrete pad at the far side of the road from the tower (`DC_X = -72`), with a Veil logo drawn in code on the face the cars approach. The forest is cleared around the tower and the data centre (`nearTower`).
- **Sound** (`src/lib/audio.ts`): WebAudio brown noise plus a low engine tone that follows scroll speed, and a three-note chime. Browsers block autoplay, so it starts only from the "Drive with sound" button.
- **Performance:** about 60 fps on the dev machine in the first screen and drive, 57 in the top view. The hero Ferrari model is large (about 359k triangles, Draco-compressed, decoder in `public/draco/`). Test on a weaker laptop before the final video.

## Honesty rules (do not break these)

- Everything is labelled "Simulated demo". The crash is drawn closer than the labelled 500 m to fit the scene.
- No real-world numbers about our system. Timings on the future "How it works" section must come from **measured** runs only.
- The phone alert is not styled like an official alert and says "Simulated alert".
- Fog crash statistics: do not use the "14 fog deaths a day" figure; its source numbers do not add up. A reported example is the December 2025 Yamuna Expressway pile-up; label it "reported" because early counts differed. Check the evidence notes in the team guide before quoting anything.

## Assets and licences

All 3D models are third-party and **their licences are still unconfirmed**. They are listed in `CREDITS.md`: Ferrari (vicent091036, from the three.js examples), Rolls Royce, Police Car (unused), "CAR Model" by Ignition Labs, Tree Collection (Poly Pizza), Radio tower (Poly by Google), City Kit. Confirm each licence and add credits to the site footer and README before submitting. A practice build exists outside this repo and must not be copied in: this repo was started after the hackathon opened.

## What is left (rough priority)

1. Problem section with sourced numbers.
2. How it works: the system flow with the AWS services and measured timings. Needs the real detector running on AWS first.
3. Team and contact, honest close (what is simulated, what is real, what is next), footer with credits.
4. Check the demo end to end again: phone alert position, top-view camera framing (your car and the crash must both stay in frame), whether the outgoing warning lines should be blue or yellow/red, fps on a weaker machine.
5. Licence check for every model, README with credits, the 3-minute video, the write-up.
6. Optional: spin Lamborghini wheels on traffic cars, nicer lighting, a phone layout (not required), product name decision.

## Working notes

- The in-app preview browser throttles painting. After a reload or scroll, take a second screenshot after a few seconds before judging.
- Commits are small and each describes one change. `git log` is the history of what was tried.
