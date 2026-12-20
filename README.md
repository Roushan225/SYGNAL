# SYGNAL — Fog-Crash Early-Warning & Highway Safety Platform

> Built for **WeMakeDevs × AWS Winter Hacks**  
> **Transparency note:** Some views use **live external services** (AWS Lambda detector, DynamoDB cooldown table, Amazon RDS PostgreSQL, Amazon Polly, OpenWeather, Open-Meteo, Groq, Nominatim/OSRM, and n8n/Telegram webhooks), while the 3D highway crash scenes, NH-XX demo corridor topology, and demo traffic streams are **simulated** for safe, repeatable demonstrations. Telecom cell-broadcast delivery is planned behind a pluggable adapter.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [The Problem & Verified Context](#2-the-problem--verified-context)
3. [Key Features Highlight](#3-key-features-highlight)
4. [System Architecture](#4-system-architecture)
5. [End-to-End Detection & Alert Flow](#5-end-to-end-detection--alert-flow)
6. [Technology Stack](#6-technology-stack)
7. [Application Pages & Routes](#7-application-pages--routes)
8. [API Endpoints Reference](#8-api-endpoints-reference)
9. [Repository Structure](#9-repository-structure)
10. [Local Setup & Development](#10-local-setup--development)
11. [Environment Variables](#11-environment-variables)
12. [AWS, Database & Automation Setup](#12-aws-database--automation-setup)
13. [Verification & Smoke Tests](#13-verification--smoke-tests)
14. [Known Limitations & Roadmap](#14-known-limitations--roadmap)
15. [Team & Credits](#15-team--credits)

---

## 1. Project Overview

**SYGNAL** is a full-stack **fog-crash early-warning, driver navigation, and highway operations platform** built to prevent multi-vehicle highway pile-ups in dense fog.

Instead of waiting for drivers to spot tail lights inside a 30 m fog bank, SYGNAL combines:
- **Upstream speed-collapse detection** (AWS Lambda + DynamoDB deduplication) when 2+ vehicles drop rapidly from `≥ 60 km/h` to `< 10 km/h` in the same carriageway.
- **Multi-channel real-time alerts** (bilingual English + Hindi voice via Amazon Polly / browser speech, n8n → Telegram alerts, and live SSE in-app alerts).
- **A keyless, real-world Driver Navigation Cockpit** (`/driver`) powered by Leaflet, Esri/OpenStreetMap tiles, OSRM turn-by-turn routing with alternate routes, Open-Meteo live fog/visibility alerts, and nearby safe pull-over stop suggestions.
- **A Highway Operations Control Room** (`/dashboard/*`) featuring a live night-road wall, Incident Queue, 3-camera YOLOv8/OpenCV Corridor Video Analysis, Groq AI risk reasoning, and Weather Intelligence with interactive 12-hour forecast charts.
- **Interactive 3D Fog-Crash Demonstrations** (`/`, `/intro`, `/fog-test`, `/fog-test/setup`) that visually walk judges through the problem, detection pipeline, and upstream warning delivery.

---

## 2. The Problem & Verified Context

In dense winter fog along high-speed corridors, headlight and tail-light visibility can drop to **30 metres or less**. At highway speeds (`90 km/h` = `25 m/s`), perception-reaction distance alone consumes `~37.5 m` over `1.5 s` before braking even starts—leaving stalled vehicles inside fog almost impossible to avoid.

### Cited Context
- **34,262 foggy/misty road accidents in India (2022):** According to MoRTH's *Road Accidents in India – 2022* report cited in Press Information Bureau release [PRID 2083424](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2083424) (11 Dec 2024), foggy/misty weather accounted for `34,262` accidents (`~7.4%` of `461,312` total; prior years: `33,602` in 2019, `26,541` in 2020, `28,934` in 2021).
- **Gap in automated road-fog warning networks:** The same PIB release noted IMD had no plans to deploy an advanced road-fog warning system, while NHAI measures focus on passive infrastructure (retro-reflective tapes, delineators, cat's eyes, barriers, patrols, and fixed VMS signs).
- **Reported December 2025 dense-fog pile-ups:** Media reported severe fog chain collisions on the Delhi–Mumbai Expressway (Nuh, Haryana, 15 Dec 2025) and the Yamuna Expressway (Mathura, UP, 16 Dec 2025, [*The Indian Express*](https://indianexpress.com/article/cities/lucknow/four-killed-25-injured-in-massive-pile-up-on-yamuna-expressway-due-to-dense-fog-10422833/)).

---

## 3. Key Features Highlight

### A. Real-Time Keyless Driver Navigation Cockpit (`/driver`)
- **Theme:** Obsidian-black & signal-red automotive cockpit (`driver-cockpit.css`) matched to the SYGNAL Road & Weather palette (`#080a0d`, `#0e1116`, `#ef1200`, `#f2c483`, `#7cb7ff`, `#4ade80`) with slim dark scrollbars and high-contrast `tabular-nums` typography.
- **Real Interactive Street Map (`DriverLiveMap.tsx`):**
  - Default **`Satellite`** (Esri World Imagery + place/boundary labels), plus **`OSM`**, **`Streets`** (Esri World Street Map), and **`Dark`** (Esri World Dark Gray + reference labels) — **zero API keys required**.
  - **`Schematic`** toggle switches to the offline SVG corridor diagram (`CorridorVectorMap.tsx`) with dark-themed buttons and legend.
  - **`Pin Dest`** mode lets drivers click anywhere on the map to route there.
  - Corridor zones (`ZONE A`, `ZONE B · FOG BASIN`, `ZONE C`), risk-tinted directed segments with directional `▲` chevrons, labeled camera status pills (`C1 · KM 12`…), translucent fog/hazard radius halos, non-overlapping callout badges (`FOG` on the right, `FILTERED · NB` on the left), toggleable **Legend**, and metric scale bar.
- **Turn-by-Turn Navigation (`DriverNavigationClient.tsx` + `/api/ahead/map/route`):**
  - Real driving routes via **OSRM** (`steps=true&alternatives=true`), with automatic **Mappls** priority when configured and **NH-XX corridor graph** fallback in simulation demos.
  - Debounced live India-wide destination search via **Nominatim (OSM)** with proximity `viewbox` bias.
  - Floating HUD banner with directional SVG maneuver arrows, live distance to next turn, GPS speed (`km/h`), next-step preview (`Then: ...`), remaining route distance, ETA, IST arrival clock, and progress bar.
  - Expandable **`Steps (N)`** turn-by-turn list highlighting the active maneuver.
  - **Alternate Route Comparison:** Dashed clickable alternate routes on the map + selector buttons in the Route Preview card.
  - **Live GPS Tracking & Auto-Rerouting:** Uses `navigator.geolocation.watchPosition` with fresh refs (no stale closures), automatic off-route rerouting (`> 120 m` cross-track, `12 s` cooldown), arrival detection (`60 m`), and browser `speechSynthesis` voice guidance.
  - **Exact polyline split & demo arrow sync:** `splitPolylineAtPoint` joins the gray (traveled) / red (remaining) line directly under the vehicle arrow tip; `routeOverrideActive` keeps the arrow synced smoothly when switching to a safe stop or alternate route in demo mode.
- **Live Open-Meteo Route Weather & Fog Alerts (`/api/ahead/weather/route`):**
  - Zero-API-key batch weather checks at up to **5 checkpoints** (`Start`, `Mid-route`, `Destination`) with a 2-minute grid cache, re-checked every 3 minutes while navigating.
  - Classifies `high` (dense fog `< 200 m`), `warning` (WMO fog `45`/`48`, `< 1000 m`, or severe rain/storm), and `advisory` (mist `< 2.5 km` or humid `< 4 km`).
  - Displays a **`LIVE` Weather card** (emerald Visibility, patrol-blue Humidity, crimson Wind), a map weather chip, a red floating in-app toast alert, a top card in **Active Hazards Ahead**, and one-shot voice alert.
- **Safe Pull-Over Stops (`/api/ahead/safety/stops`):**
  - Automatically suggests nearest **Fuel**, **Parking**, **Rest Area**, **Hospital**, and **Police** stops when fog/low visibility/queue hazards are active.
  - Uses real **Nominatim bounded search** (2-min cache) for live routes (e.g., Sakchi) and explicitly labelled **`DEMO`** safe bays on the NH-XX simulation corridor, with one-tap **`Route`** redirection.

### B. Sudden-Stop Detector (AWS Lambda + DynamoDB)
- **Lambda function:** [`backend/lambda/detector/index.mjs`](backend/lambda/detector/index.mjs)
- **Detection rule:** Triggers `CRITICAL` alert when **`≥ 2` vehicles** in the same direction drop from **`≥ 60 km/h` → `< 10 km/h`** within `15 s` memory / `10 s` stop window inside a **`0.15 km`** cluster.
- **Deduplication:** Writes to DynamoDB (`sygnal-alerts` by default) with a conditional **`60 s` cooldown** per road segment (`A1-E-<km>`) so duplicate readings never spam drivers.
- **Output:** Computes upstream `warnFromKm` (`300 m` ahead of queue tail) plus bilingual **English** and **Hindi** alert messages.
- **Fallback:** Can run either on AWS Lambda (`AHEAD_DETECTOR_FUNCTION=sygnal-detector`) or directly inside the Next.js server (`frontend/src/lib/ahead/accident.ts`).

### C. Bilingual Voice Alerts & n8n → Telegram Automation
- **Amazon Polly** (`@aws-sdk/client-polly`) synthesizes spoken English & Hindi accident warnings (`/api/ahead/accident/voice`), with pre-generated fallback clips in `frontend/public/voice/english.mp3` and `hindi.mp3`.
- **Browser WebAudio + SpeechSynthesis** provides procedural road hum, warning chimes, and spoken turn/hazard alerts directly in the browser.
- **n8n Webhooks + Telegram:** Server-side authenticated webhook calls (`x-fogwarn-secret` header) trigger:
  - Driver warning (`N8N_DRIVER_WEBHOOK_URL`)
  - Authority / control-room report (`N8N_AUTHORITY_WEBHOOK_URL`)
  - Safe-stop advisory and patrol dispatch messages during live demo runs.

### D. Direction-Aware Hazard Engine & 7 Relevance Gates
- Located in [`route-matching.ts`](frontend/src/lib/ahead/route-matching.ts), [`hazard-engine.ts`](frontend/src/lib/ahead/hazard-engine.ts), and [`topology.ts`](frontend/src/lib/ahead/topology.ts).
- Evaluates **7 strict gates** before dispatching a warning to a driver:
  1. Valid active navigation route
  2. Strict **simulation vs. live isolation** (synthetic hazards never leak to live drivers)
  3. Observation freshness (`fresh ≤ 120 s`, `delayed ≤ 300 s`, `stale`/`unknown` skipped)
  4. Confidence threshold (`≥ 0.50`)
  5. Matching **directed carriageway** (strictly rejects opposite Northbound vs. Southbound events)
  6. Hazard positioned **ahead** of the driver along route geometry (`≥ -400 m`)
  7. Eligible hazard lifecycle state
- **5 coordinated simulation scenarios** (`scenarios.ts`): *Fog + Traffic Slowdown*, *Fog Ahead*, *Traffic Slowing*, *Possible Queue / Cluster*, and *Normal Highway*.
- **Real-time delivery (`delivery.ts`):** Server-Sent Events (SSE) hub at `/api/ahead/delivery/stream` with automatic bounded-polling fallback.

### E. Control Room, Live Road Wall & Incident Queue
- **Control Room Wall (`/dashboard`):** Full-screen dark night-highway wall (`RoadWall.tsx` + `ControlShell.tsx`) with animated simulated traffic along NH-XX (`km 10–46`), live clock/weather, latest incidents list, and red alarm overlay when an accident triggers.
- **Accident Pop-Up & Timeline (`AccidentPopup.tsx` + `response-log.ts`):** Displays real-time step-by-step response timeline (detection → driver warning → control room → safe stop → patrol sent → road cleared).
- **Live Demo Control Room (`/dashboard/demo`):** Side-by-side operator view synchronized with `/driver` over SSE, featuring `Run / Pause / Resume / Stop / Replay`, correlated hazards, opposite-lane rejections, safe pull-over stop suggestions, and **`How AHEAD Works`** live trace (`SystemTracePanel.tsx`).
- **Incident Queue (`/dashboard/incidents`):** Lists active/sent/cleared accidents (highlighting linked alert IDs) plus hazards extracted from uploaded camera videos.

### F. Weather Intelligence (`/dashboard/weather`)
- Styled in the cohesive **SYGNAL Road** night-obsidian, layered-crimson, headlight-gold, patrol-blue, and cleared-emerald palette.
- **Live OpenWeather gauges:** Temperature card (thermal scale bar), radial **SVG Visibility & Fog gauge**, Humidity & Rain meter, and rotating **SVG Wind Compass**.
- **Interactive 12-Hour Live Forecast Charts (Open-Meteo):**
  - **Visibility & Fog Thresholds** area chart with dashed `1 km` fog & `2.5 km` mist threshold lines and hover readouts.
  - **Temperature & Humidity Profile** (gold→ember→red spline over patrol-blue humidity bars) with hover readouts.
  - **12-Hour Wind Speed (km/h) & Rain** bar strip.
- **Groq Safety Assessment:** `LOW → MODERATE → HIGH → CRITICAL` risk spectrum meter, executive summary, and color-coded operational cards (Hazards, Driving Precautions, Operator Actions, Driver Advisories).

### G. Multi-Camera Corridor Monitoring & Computer Vision (`/dashboard/corridor`)
- **3-camera continuous pipeline** (`Upstream → Midstream → Downstream`) per zone with clip upload, playback, replace, and individual inspection (`/dashboard/cameras/[cameraId]`).
- **Python FastAPI + OpenCV + YOLOv8 Worker (`backend/main.py` & `backend/video_analyzer.py`):**
  - Detects and tracks vehicles across sampled frames.
  - Computes relative movement trend (`slowing`, `stationary`, `accelerating`, `steady`), vehicle density (`veh/frame`), spacing/clustering, queue formation, blur/fog quality indicators, and annotated evidence frames.
  - Refuses to fabricate absolute `km/h` speeds on uncalibrated cameras (`calibrated_for_speed = false`).
- **Groq Consolidated Corridor Reasoning (`groq-engine.ts`):** Synthesizes weather + all 3 cameras' CV metrics into structured briefs and **Operator-Managed Actions** (`In Progress`, `Mark as Done`, `Dismiss` with reason) backed by RDS audit logging (`/dashboard/history`).

### H. Interactive 3D Fog-Crash Story & Role-Based Auth
- **Landing (`/`):** Editorial hero + scroll-driven Three.js / React Three Fiber 3D highway fog simulation (`Scene.tsx`, `Story.tsx`), cited MoRTH/PIB/news context (`Problem.tsx`), interactive 7-step architecture explorer (`HowItWorks.tsx`), team & credits.
- **Intro (`/intro`) & Film Demo (`/fog-test`, `/fog-test/setup`):** Title screen cross-fading to the configurable live film demo (`?live=1` invokes real AWS Lambda, DynamoDB, RDS, Polly, and n8n/Telegram). Press **`P`** to autoplay the presentation take.
- **Role-Aware Sign-In (`/login`):** SYGNAL red/black/white editorial login page with HMAC-signed HTTP-only session cookies and server-side RBAC scope enforcement (`highway_admin`, `zone_operator`, `driver`), plus matching **`403 · Scope Restricted`** screen (`AccessDenied.tsx`).

---

## 4. System Architecture

```mermaid
flowchart TB
    subgraph Client["Next.js 16 Frontend (App Router · React 19 · Turbopack)"]
        LP["Landing & 3D Demo\n/  ·  /intro  ·  /fog-test"]
        DR["Driver Cockpit\n/driver (Leaflet + HUD)"]
        CR["Control Room & Dashboard\n/dashboard/*"]
        LG["Role-Aware Auth\n/login (RBAC)"]
    end

    subgraph NextAPI["Next.js Server API Layer (frontend/src/app/api/**)"]
        NAV["Navigation, Search & Safe Stops\n/map/search · /map/route · /safety/stops"]
        WX["Weather Routes\n/weather/route · /weather/[zoneId]"]
        ACC["Accident & Voice API\n/accident · /voice · /phone"]
        SIM["Hazard Engine & SSE\n/demo/runs · /delivery/stream"]
        COR["Corridor & CV API\n/corridors · /cameras/[id]/analyze"]
    end

    subgraph FreeAPIs["Free Zero-Key Geo & Weather APIs"]
        OSM["OSM / Esri Tiles"]
        NOM["Nominatim Geocoder"]
        OSRM["OSRM Driving Router\n(steps + alternatives)"]
        OM["Open-Meteo Forecast\n(live fog + 12h hourly)"]
    end

    subgraph AWS["AWS & External Integrations"]
        LAM["AWS Lambda\nsygnal-detector"]
        DDB["Amazon DynamoDB\nsygnal-alerts (60s TTL)"]
        RDS["Amazon RDS PostgreSQL\n(14+ tables)"]
        S3["Amazon S3\n(clips & evidence)"]
        POL["Amazon Polly\n(EN / HI voice)"]
        N8N["n8n Cloud Webhooks\n→ Telegram Alerts"]
        GROQ["Groq LLM\n(openai/gpt-oss-120b)"]
        OW["OpenWeather API\n(zone observations)"]
        PY["Python FastAPI Worker\nYOLOv8 + OpenCV"]
    end

    DR --> OSM
    DR --> NAV
    DR --> WX
    DR --> SIM
    NAV --> NOM
    NAV --> OSRM
    WX --> OM
    WX --> OW
    WX --> GROQ
    LP --> ACC
    CR --> ACC
    CR --> COR
    CR --> SIM
    ACC --> LAM
    LAM --> DDB
    LAM --> N8N
    ACC --> POL
    ACC --> N8N
    ACC --> RDS
    COR --> PY
    COR --> S3
    COR --> RDS
    COR --> GROQ
    SIM --> RDS
```

---

## 5. End-to-End Detection & Alert Flow

```mermaid
sequenceDiagram
    participant C as Traffic / Demo Scene
    participant API as Next.js /api/ahead/accident
    participant L as AWS Lambda (sygnal-detector)
    participant DB as DynamoDB (sygnal-alerts)
    participant RDS as Amazon RDS PostgreSQL
    participant P as Amazon Polly
    participant N as n8n → Telegram
    participant D as Driver (/driver) & Control Room

    C->>API: Vehicle readings (km, speedKmh, observedAt)
    API->>L: Invoke sygnal-detector
    L->>L: Check >=2 cars dropping 60+ -> <10 km/h within 0.15 km
    L->>DB: Conditional PutItem (60s cooldown per segmentId)
    DB-->>L: Saved (alertId) or Duplicate blocked
    L-->>API: CRITICAL alert (warnFromKm, EN & HI text)
    API->>RDS: Persist incident (simulated or live)
    API->>P: Synthesize EN + HI alert audio
    API-->>D: Push alarm to Control Room & Driver (SSE)
    API->>N: POST driver warning -> authority report -> safe stop
    N-->>D: Real-time Telegram notifications delivered
```

---

## 6. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Web Framework** | Next.js `16.5.2` (App Router, Turbopack, Cache Components), React `19.3.1`, TypeScript `^5` |
| **Styling & Motion** | Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), GSAP `^3.15.1`, Lenis `^1.3.31`, custom scoped CSS themes |
| **3D Graphics** | Three.js `^0.187.0`, `@react-three/fiber` `^9.8.2`, `@react-three/drei` `^10.7.9`, `@react-three/postprocessing` `^3.2.2`, Draco WASM |
| **Maps & Navigation** | Leaflet `^1.9.4`, Esri ArcGIS & OpenStreetMap tiles, Nominatim, OSRM, Mappls Web SDK v3.0 (optional) |
| **Weather & AI** | Open-Meteo (free live + 12h hourly), OpenWeather API, Groq SDK `^1.6.0` (`openai/gpt-oss-120b`) |
| **Computer Vision** | Python 3, FastAPI `0.115.12`, Uvicorn `0.34.2`, OpenCV `4.10.0.84`, Ultralytics YOLOv8 `8.3.50` |
| **Cloud & Storage** | AWS Lambda (`sygnal-detector`), DynamoDB (`sygnal-alerts`), Amazon RDS PostgreSQL (`pg ^8.23.1`), Amazon S3 (`@aws-sdk/client-s3`), Amazon Polly (`@aws-sdk/client-polly`) |
| **Automation & Realtime** | n8n Cloud webhooks → Telegram Bot API, in-process Server-Sent Events (SSE) with polling fallback |
| **Audio** | Amazon Polly MP3s, WebAudio API procedural sound, Browser `speechSynthesis` |

---

## 7. Application Pages & Routes

| Route | Access | Description |
| --- | --- | --- |
| `/` | Public | Editorial hero + scroll-driven 3D fog-crash simulation + cited research |
| `/intro` | Public | Animated title intro screen cross-fading into `/fog-test/setup` |
| `/fog-test` | Public | Full interactive/auto-play fog-crash film (`?live=1` connects AWS + n8n; press `P`) |
| `/fog-test/setup` | Public | Demo configurator (highway, km, direction, place) + readiness checks |
| `/driver` | Public | Keyless real-map Driver Navigation Cockpit (Satellite/OSM/Dark/Streets, OSRM, live weather, safe stops, demo mode) |
| `/login` | Public | Role-aware SYGNAL sign-in & quick-select demo accounts |
| `/dashboard` | Admin | Dark night-highway Control Room live wall & accident alarm overlay |
| `/dashboard/incidents` | Admin / Operator | Incident queue (active, patrol sent, cleared) + video-detected hazards |
| `/dashboard/corridor` | Admin / Operator | 3-camera video upload, YOLOv8/OpenCV analysis, and Groq corridor brief |
| `/dashboard/cameras/[cameraId]` | Scoped | Individual camera playback, detection metrics, and evidence frames |
| `/dashboard/weather` | Admin / Operator | Color-coded OpenWeather gauges, 12h Open-Meteo charts, Groq safety assessment |
| `/dashboard/demo` | Admin / Operator | Coordinated simulation control room synced with `/driver` via SSE |
| `/dashboard/accident` | Admin / Operator | Dedicated accident watch & response timeline screen |
| `/dashboard/map` | Admin / Operator | Mappls highway operations map with custom polygon zone drawing |
| `/dashboard/risk` | Admin / Operator | Corridor risk assessment details |
| `/dashboard/recommendations` | Admin / Operator | Operator-managed action recommendations |
| `/dashboard/history` | Admin / Operator | Audit trail & historical sessions (RDS) |
| `/dashboard/settings` | Admin / Operator | Environment & integration status overview |
| `/dashboard/zones/[zoneId]` | Scoped | Zone-scoped detail view |
| `/responder` | Legacy | Legacy responder route shell |

---

## 8. API Endpoints Reference

| Group | Endpoint | Methods | Purpose |
| --- | --- | --- | --- |
| **Auth** | `/api/auth/login`, `/logout`, `/session` | `POST`, `GET` | Role-aware demo auth & HMAC cookie session |
| **Maps & Routing** | `/api/ahead/map/search` | `GET` | NH-XX waypoints + Mappls / free Nominatim search (`lat`/`lng` bias) |
| | `/api/ahead/map/route` | `GET` | Driving route, `steps[]`, and `alternatives[]` (Mappls / OSRM / NH-XX graph) |
| | `/api/ahead/safety/stops` | `GET` | Nearest safe pull-over stops (Nominatim live or `demo=true` NH-XX bays) |
| **Weather** | `/api/ahead/weather/route` | `GET`, `POST` | Free Open-Meteo live weather & fog alerts across route checkpoints |
| | `/api/ahead/weather/[zoneId]` | `GET` | OpenWeather current + forecast for a highway zone |
| | `/api/ahead/weather/[zoneId]/analyze` | `GET`, `POST` | Groq highway weather safety assessment |
| **Accident & Alerts** | `/api/ahead/accident` | `POST` | Run sudden-stop detector (Lambda or local), save to RDS, trigger alerts |
| | `/api/ahead/accident/latest` | `GET` | Latest active detector accident |
| | `/api/ahead/accident/phone` | `POST` | Send driver / safe-stop webhook alert |
| | `/api/ahead/accident/voice` | `POST`, `GET` | Synthesize EN/HI warning audio (Amazon Polly) |
| | `/api/ahead/driver/accident` | `GET` | Active accident feed for `/driver` |
| | `/api/ahead/driver/warnings` | `GET` | Published RDS driver warnings |
| **Navigation & Sim** | `/api/ahead/navigation/sessions` | `GET`, `POST` | Create/list driver navigation sessions |
| | `/api/ahead/navigation/sessions/[sessionId]` | `GET`, `PATCH` | Read session / update GPS position & re-match hazards |
| | `/api/ahead/navigation/sessions/[sessionId]/end` | `POST` | Close navigation session |
| | `/api/ahead/navigation/warnings` | `GET`, `POST` | Fetch or acknowledge route warnings |
| | `/api/ahead/delivery/stream` | `GET` | Server-Sent Events (SSE) real-time push stream |
| | `/api/ahead/demo/scenarios` | `GET` | List 5 simulation scenarios |
| | `/api/ahead/demo/runs` | `GET`, `POST` | Snapshot or start coordinated simulation run |
| | `/api/ahead/demo/runs/[runId]` | `GET` | Specific run status |
| | `/api/ahead/demo/runs/[runId]/[action]` | `POST` | `pause`, `resume`, `stop`, or `reset` run |
| | `/api/ahead/demo/runs/[runId]/timeline` | `GET` | Chronological trace events |
| | `/api/ahead/hazards` | `GET`, `POST` | List/create hazard candidates |
| | `/api/ahead/hazards/[hazardId]/decision` | `POST` | Operator approve/dismiss/resolve decision |
| **Corridor & CV** | `/api/ahead/cameras/[cameraId]/clip` | `GET`, `POST`, `DELETE` | Upload/fetch/delete camera clips (S3 or local fallback) |
| | `/api/ahead/cameras/[cameraId]/analyze` | `GET`, `POST`, `PATCH` | Run/check YOLOv8 + OpenCV video analysis |
| | `/api/ahead/cameras/[cameraId]/evidence/[jobId]/[filename]` | `GET` | Serve annotated evidence frame |
| | `/api/ahead/corridors` | `GET`, `POST` | List/create 3-camera corridor sessions |
| | `/api/ahead/corridors/[sessionId]` | `GET`, `POST`, `PATCH` | Fetch report, run Groq reasoning, update action status |
| **Zones & Scope** | `/api/ahead/zones/[zoneId]` | `GET` | Zone metadata |
| | `/api/ahead/zones/custom` | `GET`, `POST` | Create/list custom map-drawn zones |
| | `/api/ahead/scope` | `GET` | Current user's RBAC scope |
| | `/api/ahead/responder/tasks` | `GET` | Legacy responder task route |

---

## 9. Repository Structure

```text
SYGNAL/
├── backend/
│   ├── db/
│   │   ├── schema.sql                        # 14 PostgreSQL tables (RDS)
│   │   ├── seed.sql                          # NH-XX corridor, zones & cameras seed
│   │   └── migrations/
│   │       └── 001_navigation_simulation.sql # Navigation sessions & simulation tables
│   ├── lambda/detector/
│   │   ├── index.mjs                         # AWS Lambda sudden-stop detector + DynamoDB
│   │   ├── setup-own-account.sh              # Helper script for provisioning your own AWS account
│   │   └── test.mjs                          # Detector unit tests
│   ├── main.py                               # FastAPI service wrapping video_analyzer.py
│   ├── video_analyzer.py                     # OpenCV + YOLOv8 frame sampling & tracking worker
│   ├── requirements.txt                      # Python dependencies
│   ├── SETUP_AWS_AND_N8N.md                  # Detailed AWS + n8n + Telegram setup guide
│   ├── DEMO_RUNBOOK.md                       # Demo operator runbook
│   └── AHEAD_PLAN.md                         # Architecture & planning notes
├── frontend/
│   ├── public/
│   │   ├── draco/                            # Draco WASM mesh decoders
│   │   ├── models/                           # Third-party 3D assets (GLB)
│   │   └── voice/                            # Pre-generated english.mp3 & hindi.mp3 fallbacks
│   ├── src/
│   │   ├── app/                              # Next.js 16 App Router pages & API routes
│   │   ├── components/                       # Landing 3D components + ahead/ control room & driver HUD
│   │   │   └── ahead/
│   │   │       ├── DriverLiveMap.tsx         # Keyless Leaflet map (Satellite/OSM/Dark/Streets)
│   │   │       ├── DriverNavigationClient.tsx# Full driver cockpit, OSRM nav, weather & safe stops
│   │   │       ├── driver-cockpit.css        # Obsidian & signal-red cockpit stylesheet
│   │   │       ├── WeatherIntelligenceClient.tsx # Gauges, 12h Open-Meteo charts & Groq safety brief
│   │   │       ├── CorridorWorkspace.tsx     # 3-camera upload, CV analysis & operator actions
│   │   │       ├── RoadWall.tsx              # Animated night-highway Control Room canvas
│   │   │       ├── AccidentPopup.tsx         # Full-screen accident alarm & timeline
│   │   │       ├── ControlShell.tsx          # Dark control room shell & nav
│   │   │       ├── LiveDemoControlRoom.tsx   # Synchronized simulation console
│   │   │       ├── CorridorVectorMap.tsx     # Offline SVG schematic corridor map
│   │   │       ├── HighwayMap.tsx            # Mappls SDK operations map
│   │   │       ├── SystemTracePanel.tsx      # Live "How AHEAD Works" event trace
│   │   │       └── AccessDenied.tsx          # Theme-matched 403 RBAC screen
│   │   ├── data/                             # Seed topology & team metadata
│   │   └── lib/ahead/                        # Core engines (route matching, hazard engine, DB, S3, Groq, SSE)
│   ├── .env.example                          # Environment variable template
│   ├── next.config.ts
│   └── package.json
├── AWS_SETUP_OWN_ACCOUNT.md                  # Provisioning Lambda/DynamoDB/Polly on your own AWS account
├── CREDITS.md                                # 3D asset creators & licences
├── DEMO_FLOW.md                              # Detailed demo recording flow & live-mode notes
├── HANDOVER.md                               # Engineering handover notes
├── RECORDING_SETUP.md                        # Recording checklist for another laptop
├── SYGNAL_PROJECT_STATUS.md                  # Integration status & known gaps
├── recording-guide.html                      # Interactive voiceover & recording guide
└── README.md
```

---

## 10. Local Setup & Development

Requires **Node.js 20.9+** (verified on Node `26.13.0`), **npm**, and optionally **Python 3.10+** for video analysis.

```bash
# 1. Install frontend dependencies
cd frontend
npm install

# 2. Create local environment file (never commit .env.local!)
cp .env.example .env.local

# 3. Start development server (use -p 3001 if port 3000 is busy)
npm run dev -- -p 3001
```

Open **http://localhost:3001**.

> **Zero-key quick start:** `/`, `/intro`, `/fog-test`, and `/driver` (real Satellite/OSM maps, Nominatim search, OSRM turn-by-turn routing, Open-Meteo live fog alerts, and safe pull-over stops) work immediately **even without setting any API keys**.

### Optional Python Computer Vision Worker (`backend/`)

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
# Run standalone FastAPI worker if hosting separately:
uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
```

### Demo Accounts (`/login`)
All manual sign-ins use demo password `ahead-demo-login` (or click any quick-select card):
- `admin@ahead.demo` — Highway Control Room Admin (all zones `A, B, C`)
- `zone-a@ahead.demo` — Zone A Operator (Cameras 1–3)
- `zone-b@ahead.demo` — Zone B Operator (Cameras 4–6)
- `driver@ahead.demo` — Driver / Public User

---

## 11. Environment Variables

Configure inside `frontend/.env.local` (gitignored via `.env*`). See [`frontend/.env.example`](frontend/.env.example) for the template.

| Variable | Required? | Purpose |
| --- | --- | --- |
| `AHEAD_SESSION_SECRET` | Prod | HMAC signing secret for HTTP-only session cookies (`>= 16` chars in prod) |
| `NEXT_PUBLIC_AHEAD_DEMO_MODE` | Optional | Set `true` to enable quick-select demo accounts & demo simulation controls |
| `DATABASE_URL` | Optional | Amazon RDS PostgreSQL connection string (falls back to in-memory store when unset) |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET` | Optional | Amazon S3 video/evidence storage & Polly voice calls |
| `AHEAD_DETECTOR_FUNCTION`, `AHEAD_DETECTOR_PROFILE`, `AHEAD_DETECTOR_REGION` | Optional | AWS Lambda detector (`sygnal-detector`); clear function name to run locally in-app |
| `N8N_AUTHORITY_WEBHOOK_URL`, `N8N_DRIVER_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | Optional | n8n Cloud webhooks sending real-time Telegram alerts |
| `OPENWEATHER_API_KEY`, `AHEAD_WEATHER_TTL_SEC` | Optional | Zone weather observations on `/dashboard/weather` & `/dashboard/corridor` |
| `GROQ_API_KEY`, `GROQ_MODEL` | Optional | Groq LLM reasoning (`openai/gpt-oss-120b`) |
| `NEXT_PUBLIC_MAPPLS_API_KEY`, `MAPPLS_REST_API_KEY` | Optional | Mappls Web Maps SDK v3.0 (`/dashboard/map`) and Mappls REST search/routing |
| `NEXT_PUBLIC_OSM_TILE_URL`, `NEXT_PUBLIC_OSM_API_KEY` | Optional | Custom OSM tile URL override |

---

## 12. AWS, Database & Automation Setup

- **PostgreSQL Schema & Seed:**
  ```bash
  psql "$DATABASE_URL" -f backend/db/schema.sql
  psql "$DATABASE_URL" -f backend/db/seed.sql
  psql "$DATABASE_URL" -f backend/db/migrations/001_navigation_simulation.sql
  ```
- **AWS Lambda Detector + DynamoDB + Polly:** Follow [`AWS_SETUP_OWN_ACCOUNT.md`](AWS_SETUP_OWN_ACCOUNT.md) and [`backend/lambda/detector/setup-own-account.sh`](backend/lambda/detector/setup-own-account.sh).
- **n8n + Telegram Workflows:** Follow [`backend/SETUP_AWS_AND_N8N.md`](backend/SETUP_AWS_AND_N8N.md).
- **Video Recording & Live Demo Flow:** See [`DEMO_FLOW.md`](DEMO_FLOW.md), [`RECORDING_SETUP.md`](RECORDING_SETUP.md), and [`recording-guide.html`](recording-guide.html).

---

## 13. Verification & Smoke Tests

Run static verification from `frontend/`:

```bash
cd frontend
npx tsc --noEmit   # TypeScript check
npm run lint       # ESLint check
npm run build      # Production build
```

Run Lambda detector unit tests:

```bash
node backend/lambda/detector/test.mjs
```

### Live Localhost Verification Snapshot (`http://localhost:3001`, branch `main` @ `4c3bcd9`)
- **All 17 app routes returned HTTP `200`:** `/`, `/intro`, `/fog-test`, `/fog-test/setup`, `/driver`, `/login`, `/dashboard`, `/dashboard/incidents`, `/dashboard/corridor`, `/dashboard/weather`, `/dashboard/map`, `/dashboard/demo`, `/dashboard/accident`, `/dashboard/history`, `/dashboard/risk`, `/dashboard/recommendations`, `/dashboard/settings`.
- **Database persistence:** `persistenceMode: "rds_postgresql"` (live RDS connection active).
- **Search API (`/api/ahead/map/search?q=Sakchi`):** `nominatim_osm` → `Sakchi`.
- **Routing API (`/api/ahead/map/route`):**
  - Real street route (Delhi → Noida): `osrm`, `40` turn-by-turn steps, `1` alternate route.
  - Demo corridor (NH-XX): `1` simulated alternate bypass route.
- **Safe Stops API (`/api/ahead/safety/stops`):** `6` real OSM stops (`demo=false`, Sakchi) and `5` NH-XX demo bays (`demo=true`).
- **Live Route Weather API (`/api/ahead/weather/route`):** `Open-Meteo (Live)` (`16°C`, `5620 m` visibility).
- **Simulation Scenarios (`/api/ahead/demo/scenarios`):** `5` scenarios loaded.

---

## 14. Known Limitations & Roadmap

- **Telecom cell-broadcast integration:** Currently simulated visually and delivered via Telegram (`n8n`) for live demos; real cell-tower broadcast requires telecom carrier partnership.
- **Live cluster detection on arbitrary city roads:** Outside the NH-XX simulation corridor and uploaded CCTV clips, live collision/queue detection requires a real-time source (multi-user crowd GPS probes, live traffic/incident API, or RTSP camera feeds).
- **Public geo/weather rate limits:** Public OSRM and Nominatim instances are suitable for demos and light usage; production traffic should use self-hosted instances or dedicated routing/geocoding tiers.
- **S3 IAM permissions & ephemeral local fallback:** When the IAM user lacks `s3:PutObject`, video clips fall back to local `/tmp` storage while metadata persists in RDS.
- **Auth hardening:** `/login` currently validates demo accounts via HMAC-signed cookies rather than a PostgreSQL `users` table or Amazon Cognito / SSO.
- **NH-XX demo coordinates:** Demo cameras/segments are seeded straight-line coordinates (`km 10–46`), not snapped to curved road geometry.
- **3D asset verification:** Confirm the Ferrari 458 Italia Sketchfab licence manually (see [`CREDITS.md`](CREDITS.md)).

---

## 15. Team & Credits

- **Technical Lead:** Dev Chalana
- **Team Members:** Raunak Srivastava, Saima Akhtar, Roushan Kumar
- **3D Assets & Licences:** See [`CREDITS.md`](CREDITS.md).
