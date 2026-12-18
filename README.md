# SYGNAL — Fog-Crash Early-Warning System

> Built for **WeMakeDevs × AWS Winter Hacks**.  
> **Transparency notice:** All telemetry, vehicle signals, detection board metrics, and driver alerts shown in this web application are **simulated** for demonstration purposes. No live AWS pipeline or telecom broadcast channel is currently deployed.

---

## 1. Project Introduction

**SYGNAL** is an early-warning concept designed to prevent multi-vehicle highway pile-ups in dense fog. When traffic stops abruptly inside low-visibility corridors, SYGNAL detects the sudden speed collapse upstream and warns approaching drivers **250–300 metres or more** before they reach the hidden queue tail—without requiring drivers to install a dedicated mobile app.

---

## 2. Problem Statement

In dense winter fog along high-speed corridors, headlight and tail-light visibility can fall to **30 metres or less**. At highway speeds (e.g., 90 km/h, or 25 m/s), perception-reaction distance alone consumes ~37.5 m over 1.5 s before full braking even begins—meaning a stalled vehicle inside fog is often spotted too late to stop.

### Verified Context & Citations

- **34,262 road accidents in foggy/misty weather in India (2022):** According to the Ministry of Road Transport and Highways (MoRTH) *Road Accidents in India – 2022* report, cited in an official Press Information Bureau (PIB) release ([PRID 2083424](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424), 11 Dec 2024), India recorded 34,262 accidents under foggy/misty conditions in 2022 (~7.4% of 4,61,312 total accidents; prior years: 33,602 in 2019, 26,541 in 2020, and 28,934 in 2021).
- **Absence of automated road-fog warning networks:** In the same 11 December 2024 PIB release ([PRID 2083424](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424)), the Government noted that the India Meteorological Department (IMD) had no plans to deploy an advanced fog warning system on roads, while NHAI countermeasures focus on passive road safety infrastructure (retro-reflective tapes, cat's eyes, delineators, signage, crash barriers, patrols, and fixed Variable Message Signs).
- **Reported December 2025 highway pile-ups:** News outlets reported severe dense-fog chain collisions on the Delhi–Mumbai Expressway in Nuh, Haryana (15 Dec 2025, *Hindustan Times*) and the Yamuna Expressway near Mathura, UP (16 Dec 2025, [*The Indian Express*](https://indianexpress.com/article/cities/lucknow/four-killed-25-injured-in-massive-pile-up-on-yamuna-expressway-due-to-dense-fog-10422833/)). *Note: Early casualty and vehicle counts differed across initial news reports.*

---

## 3. Solution Overview

Instead of relying on drivers spotting tail lights inside a 30 m fog bank or checking a dedicated navigation app:

1. **Detect speed collapse:** Identify when multiple vehicles in the same carriageway direction drop below `10 km/h` within a short window (`< 10 s`).
2. **Track carriageway & queue tail:** Separate opposite lanes and service roads via map matching with a directional confidence score, updating the warning zone as the queue grows backward.
3. **Warn upstream early:** Deliver a clear visual alert and hands-free spoken notice (English and Hindi) to drivers **250–300 m+** behind the stopped traffic via a planned pluggable telecom alert adapter.

---

## 4. System Architecture (Implemented vs. Simulated vs. Planned)

| Stage | Description | Status in This Repository |
| --- | --- | --- |
| **1. Highway Fog & Traffic** | Vehicles travelling as visibility steps down `110 → 60 → 50 → 40 → 30 m` | **Simulated** (`Scene.tsx` Three.js `FogExp2`) |
| **2. Sudden Stop / Crash** | Stopped cluster ahead with hazard lights | **Simulated** (`CRASH_CARS` in `Scene.tsx`) |
| **3. Telemetry Ingestion** | Normalised `{ id, position, speed, direction, timestamp }` events via cell tower | **Simulated** visually · **Planned**: AWS IoT Core + Amazon Kinesis |
| **4. Map-Matching & State** | Directional disambiguation, confidence scoring, `Normal → Advisory → Stopped` | **Board threshold in demo** (`Story.tsx`) · **Planned**: AWS Lambda + Amazon Location Service + Amazon DynamoDB + Amazon EventBridge |
| **5. Upstream Alert Delivery** | Warning pushed to drivers `250–300 m+` ahead of the queue tail | **Roadmap / Simulated** via pluggable telecom adapter |
| **6. Driver Audio & Visual Alert** | Neutral `"Simulated alert"` card, WebAudio chime, English + Hindi voice | **Implemented in browser** (`audio.ts` WebAudio + `speechSynthesis`) · **Planned**: Amazon Polly |

> **Latency & Benchmarks:** No live AWS pipeline is deployed yet; therefore **no cloud latency, throughput, or detection accuracy metrics are claimed**. Real timings will be measured on live `ap-south-1` / `ap-south-2` runs before publication.

---

## 5. Technology Stack

- **Framework:** Next.js 16.5.2 (App Router, Turbopack)
- **UI & Styling:** React 19.3, TypeScript 5, Tailwind CSS 4
- **3D Rendering:** React Three Fiber 9, Three.js 0.187, `@react-three/drei` 10, `@react-three/postprocessing` 3 (with Draco mesh decompression in `public/draco/`)
- **Animation & Scroll:** GSAP 3, Lenis 1.3
- **Audio:** Web Audio API (procedural road/engine tone + alert chime) & Browser Speech Synthesis (simulated English/Hindi voice alert)

---

## 6. Project Structure (Monorepo: `frontend/` + `backend/`)

```text
SYGNAL/
├── frontend/                   # Next.js 16 web app & 3D simulation (independent root)
│   ├── public/
│   │   ├── draco/              # Draco WASM/JS decoder for compressed GLB models
│   │   └── models/             # Third-party 3D models (cars, trees, tower, city kit)
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css     # Editorial, responsive, and 3D overlay styles
│   │   │   ├── layout.tsx      # Root metadata & Geist / Instrument Serif fonts
│   │   │   └── page.tsx        # Single-page flow combining Hero, 3D Demo, and sections
│   │   ├── components/
│   │   │   ├── Hero.tsx        # Marketing hero, responsive nav, GSAP road visual
│   │   │   ├── Story.tsx       # Scroll-driven 3D story controller & DOM overlays
│   │   │   ├── Scene.tsx       # Three.js / R3F highway scene, traffic, signals, camera rig
│   │   │   ├── Problem.tsx     # Stopping-distance visual & cited MoRTH/PIB/news evidence
│   │   │   ├── HowItWorks.tsx  # Interactive 7-step flow & transparent AWS blueprint
│   │   │   ├── Team.tsx        # Verified hackathon team cards
│   │   │   ├── Contact.tsx     # Collaboration & GitHub feedback links
│   │   │   ├── HonestClose.tsx # What works now / What is simulated / What comes next
│   │   │   └── Footer.tsx      # Navigation & third-party 3D asset credits
│   │   ├── data/
│   │   │   └── team.ts         # Verified team members and project links
│   │   └── lib/
│   │       ├── audio.ts        # Procedural WebAudio engine sound, chime, speech alert
│   │       └── progress.ts     # Shared mutable scroll state (no React re-renders on scroll)
│   ├── AGENTS.md               # Next.js 16 agent rules & version-matched docs pointer
│   ├── eslint.config.mjs
│   ├── next.config.ts
│   ├── package.json
│   └── tsconfig.json
├── backend/                    # Reserved root for independent AWS backend & IaC deployment
│   └── README.md
├── CREDITS.md                  # Verified asset creators, source URLs, and licence flags
├── HANDOVER.md                 # Engineering handover notes & open architectural concerns
└── README.md
```

---

## 7. Installation & Local Development

Requires **Node.js 20.9+** (tested on Node 26.13.0) and npm.

```bash
# 1. Install frontend dependencies
cd frontend
npm install

# 2. Start the development server
npm run dev -- -p 4300
```

Open `http://localhost:4300` in your browser.

> **AWS Amplify / frontend deployment:** Set the app/monorepo root directory to `frontend`.
> **Tip if dev styles look stale:** Stop the dev server, delete `frontend/.next`, and run `npm run dev -- -p 4300` again.

---

## 8. Environment Variables

No environment variables or API keys are required to run the current `frontend/` simulation locally.

Future backend integration with AWS (`IoT Core`, `Kinesis`, `Lambda`, `Location Service`, `DynamoDB`, `EventBridge`, `Polly`) will live in `backend/` and expose endpoints configured via `frontend/.env.local` (for example `NEXT_PUBLIC_*` client variables or server-side AWS config outside the client bundle).

---

## 9. Testing & Verification

Run the static and build checks from `frontend/` after edits:

```bash
cd frontend
npx tsc --noEmit   # TypeScript type-check
npm run lint       # ESLint (Next.js + React + TypeScript rules)
npm run build      # Production Next.js build
```

Manual verification checklist:
1. Verify Hero navigation (`Problem`, `How it works`, `Demo`, `Team`) and mobile menu toggle.
2. Scroll past the Hero curtain into the 3D simulation (`#story`).
3. Toggle **Drive with sound** and confirm road noise responds to scroll velocity.
4. Scroll through the full `1500vh` track: confirm visibility drops (`110 → 60 → 50 → 40 → 30 m`), camera lifts to overview framing both your car and the crash, signals flow car → tower → SYGNAL → tower → cars, detection board transitions (`0 → 3`), phone `"Simulated alert"` appears with chime + English/Hindi voice, and the car stops `130 m` before the crash.
5. Scroll backwards below `90%` and verify the chime resets and replays once on re-entry, or click **Replay simulation** without refreshing.

---

## 10. Current Implementation Status & Limitations

- **What works:** Full interactive Hero, scroll-driven 3D fog simulation, WebAudio + bilingual browser voice demo, cited Problem breakdown, interactive 7-step architecture explorer, Team/Contact/Honest-Close sections, and responsive/accessible layouts with `prefers-reduced-motion` and WebGL fallback support.
- **Known limitations:**
  - The AWS ingestion/detection pipeline and telecom broadcast adapter are **not yet deployed**.
  - In the 3D scene, the crash is rendered closer than the labelled `500 m` / `300 m` warning range so both the approaching vehicle and crash cluster remain framed together.
  - Growing queue-tail expansion at `100–120 km/h` and opposite-carriageway confidence scoring are documented in the architecture blueprint and open concerns (`HANDOVER.md`) but not yet built into a live backend.
  - Performance on lower-powered laptops/phones has not yet been benchmarked outside the development environment.

---

## 11. Asset Credits & Licences

See [CREDITS.md](./CREDITS.md) for the full table. Summary:

- **Rolls Royce** by David Sirera — [Poly Pizza](https://poly.pizza/m/3DtJTlxgO_U) (**CC-BY 3.0**)
- **CAR Model** by Ignition Labs — [Poly Pizza](https://poly.pizza/m/5zUWP5UsLg-) (**CC-BY 3.0**)
- **Tree Collection** (Birch, Pine, Simple, Stylized) by NicolasBrueckner — [Poly Pizza](https://poly.pizza/u/NicolasBrueckner) (**CC-BY 3.0**)
- **Radio Tower** by Poly by Google — [Poly Pizza](https://poly.pizza/m/5c41ysnNFio) (**CC-BY 3.0**)
- **City Kit** (Buildings) by Kenney — [Poly Pizza](https://poly.pizza/bundle/City-Kit-0CkvGrBJ0u) (**CC0 1.0**)
- **Police Car** *(unused)* by Quaternius — [Poly Pizza](https://poly.pizza/m/BwwnUrWGmV) (**CC0 1.0**)
- **Ferrari 458 Italia** by vicent091036 (via Three.js examples) — [Sketchfab](https://sketchfab.com/3d-models/ferrari-458-italia-57bf6cc56931426e87494f554df1dab6) (**Unconfirmed** — Sketchfab page requires manual browser verification before final submission)

---

## 12. Future Roadmap

1. Verify `ap-south-1` / `ap-south-2` availability for all seven AWS services and deploy a working end-to-end detector.
2. Implement carriageway map-matching + confidence scoring (`Amazon Location Service`) and test the growing queue-tail scenario (`100–120 km/h`).
3. Measure real end-to-end cloud latency and integrate `Amazon Polly` + a pluggable telecom alert adapter.
4. Confirm the Ferrari 458 Italia Sketchfab licence manually (or swap with a verified CC0/CC-BY hero vehicle).
5. Record the 3-minute hackathon demo video and finalise the project write-up.

---

## 13. Team Credits

- **Technical Lead:** Dev Chalana
- **Team Members:** Raunak Srivastava, Saima Akhtar, Roushan Kumar

---

## 14. AHEAD Operations Platform Setup (Next.js + Python OpenCV/YOLO + AWS RDS/S3)

### Local Setup

1. **Frontend (`frontend/`):**
   ```bash
   cd frontend
   npm install
   cp .env.example .env.local
   ```
   Fill in `OPENWEATHER_API_KEY`, `GROQ_API_KEY`, `NEXT_PUBLIC_MAPPLS_API_KEY`, and (optionally) `DATABASE_URL` + `AWS_*` in `frontend/.env.local`.

2. **Python Computer Vision Backend (`backend/`):**
   ```bash
   python3 -m venv backend/.venv
   backend/.venv/bin/pip install -r backend/requirements.txt
   ```
   On first run, `ultralytics` caches `yolov8n.pt` in `backend/models/yolov8n.pt` (ignored by git).

3. **Run Locally:**
   ```bash
   cd frontend
   npm run dev -- -p 3000
   ```
   Open `http://localhost:3000/login` and select a demo role (`admin@ahead.demo`, `zone-a@ahead.demo`, `zone-b@ahead.demo`, `responder@ahead.demo`, or `driver@ahead.demo`).

### Environment Variables (`frontend/.env.example`)

- `AHEAD_SESSION_SECRET` — HMAC signing secret for HTTP-only session cookies.
- `NEXT_PUBLIC_AHEAD_DEMO_MODE` — Enables demo sign-in (`true` in development).
- `NEXT_PUBLIC_MAPPLS_API_KEY` / `MAPPLS_REST_API_KEY` — Mappls Web Maps JS SDK v3.0 & REST keys.
- `OPENWEATHER_API_KEY` / `AHEAD_WEATHER_TTL_SEC` — Server-side OpenWeather Current + Forecast API key.
- `GROQ_API_KEY` / `GROQ_MODEL` — Server-side Groq SDK key and model (`openai/gpt-oss-120b`).
- `DATABASE_URL` — Amazon RDS PostgreSQL connection string.
- `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET` — Amazon S3 video storage.

### AWS RDS PostgreSQL & S3 Setup

1. Provision an Amazon RDS PostgreSQL 15+ instance and Amazon S3 bucket.
2. Apply the schema and initial corridor seed:
   ```bash
   psql "$DATABASE_URL" -f backend/db/schema.sql
   psql "$DATABASE_URL" -f backend/db/seed.sql
   ```
3. Add `DATABASE_URL` and `AWS_*` credentials to `frontend/.env.local` (never commit `.env.local`).

### Key API Endpoints

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`
- `GET /api/ahead/weather/[zoneId]`, `POST /api/ahead/weather/[zoneId]/analyze`
- `POST/GET/DELETE /api/ahead/cameras/[cameraId]/clip`
- `POST/GET/PATCH /api/ahead/cameras/[cameraId]/analyze`
- `GET /api/ahead/cameras/[cameraId]/evidence/[jobId]/[filename]`
- `GET/POST /api/ahead/corridors`, `GET/POST/PATCH /api/ahead/corridors/[sessionId]`
- `GET /api/ahead/map/search`, `GET /api/ahead/map/route`
- `GET /api/ahead/driver/warnings`
