# SYGNAL / AHEAD — Architecture, Connections & Implementation Status

**Branch:** `raunak`  
**Last Verified Commit:** `ecef597`  
**Scope:** Weather-Aware, Multi-Camera Highway Risk Intelligence Platform

---

## 1. Current Tech Stack

### Frontend & Server-Side API (Next.js App Router)
- **Framework:** Next.js `16.5.2` (App Router, Turbopack in dev, Webpack production build), React `19.3.1`, TypeScript `^5`
- **Styling & UI:** Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), custom command-centre light theme
- **Landing Page 3D/Animation:** `three` `^0.187.0`, `@react-three/fiber` `^9.8.2`, `@react-three/drei` `^10.7.9`, `@react-three/postprocessing` `^3.2.2`, `gsap` `^3.15.1`, `lenis` `^1.3.31`
- **Mapping:** Mappls Web Maps JavaScript SDK `v3.0` (`NEXT_PUBLIC_MAPPLS_API_KEY`)
- **Database Client:** `pg` `^8.23.1` (`@types/pg`) connecting to Amazon RDS PostgreSQL
- **Object Storage Client:** `@aws-sdk/client-s3` `^3.1193.0`
- **LLM Reasoning SDK:** `groq-sdk` `^1.6.0`

### Computer Vision Worker (Python)
- **Runtime:** Python virtual environment (`backend/.venv`)
- **Libraries:** `opencv-python-headless==4.10.0.84`, `ultralytics==8.3.50`
- **Model:** YOLOv8 nano (`backend/models/yolov8n.pt`)
- **Worker Script:** [backend/video_analyzer.py](file:///Users/raunaksrivastava/SYGNAL/backend/video_analyzer.py)

### Cloud & External APIs
- **Database:** Amazon RDS PostgreSQL (`database-1.civ8q42c6t35.us-east-1.rds.amazonaws.com:5432/postgres`)
- **Weather:** OpenWeather Current + 12h Forecast API (`OPENWEATHER_API_KEY`)
- **AI Reasoning:** Groq API (`GROQ_API_KEY`, model `openai/gpt-oss-120b`)
- **Maps:** Mappls Web Maps SDK `v3.0` (`NEXT_PUBLIC_MAPPLS_API_KEY`)

---

## 2. What Has Been Implemented

### A. Central Three-Camera Corridor Workflow (`/dashboard/corridor`)
1. **Zone Selection:** Operator selects a highway zone (`Zone A`, `Zone B`, `Zone C`, or custom map polygon zone).
2. **Three-Camera Continuous Pipeline:**
   - Displays **Camera 1 (Upstream)**, **Camera 2 (Midstream)**, and **Camera 3 (Downstream)** horizontally with Zone/Camera ID badges (`ZONE A · CAM-1`, etc.) and coordinates.
   - Supports video upload, playback preview, replace video, and individual camera inspection (`/dashboard/cameras/[cameraId]`).
   - Enforces a strict **3/3 readiness gate**: **Run Corridor Analysis** remains disabled until all 3 camera clips have finished YOLO/OpenCV processing.
   - Stale corridor reports are hidden if any camera clip is removed or replaced, while historical reports remain preserved in RDS.
3. **Real Server-Side Computer Vision (`video_analyzer.py`):**
   - Samples frames via OpenCV, runs YOLOv8 object detection and frame-to-frame tracking, estimates relative movement trends (`slowing`, `stationary`, `accelerating`, `steady`, `insufficient_data`), vehicle density (`veh/frame`), spacing/clustering, queue formation, and frame quality/blur limitations.
   - Never fabricates km/h speeds when cameras are uncalibrated (`calibrated_for_speed = false`).

### B. Consolidated Groq Intelligence & Visual Red-Zone Brief
- **Executive Intelligence Brief:** Includes a visual **Corridor Red-Zone & Telemetry Map** (`Upstream → Midstream → Downstream`) color-coding each camera segment as **RED ZONE** (red), **CAUTION** (amber), or **NORMAL** (green) with detections, density, queue status, and movement trend.
- **Groq Structured Analysis ([groq-engine.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/groq-engine.ts)):** Sends OpenWeather data + all 3 cameras' CV metrics + upstream-to-downstream comparisons to Groq and renders structured sections: Executive Intelligence Brief, Key Intelligence Findings (Weather Risk, Traffic Risk, Cross-Camera Analysis, Key Observations), Operator-Managed Actions, and Evidence & Data Reliability.

### C. Operator-Managed Actions Workflow (No Fake Dispatch)
- Removed Approve/Escalate/Reject and all fake first-responder dispatch flows.
- Implemented operator-managed tracking in [CorridorWorkspace.tsx](file:///Users/raunaksrivastava/SYGNAL/frontend/src/components/ahead/CorridorWorkspace.tsx) and [corridors/[sessionId]/route.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/app/api/ahead/corridors/%5BsessionId%5D/route.ts):
  - **Mark as Done (`completed`)** — optional completion note, records operator & IST timestamp.
  - **In Progress (`in_progress`)** — marks active handling, separate from completed.
  - **Dismiss (`dismissed`)** — requires a short dismissal reason, records operator & IST timestamp.
  - **Locking & Filtering:** Finalized (`completed` / `dismissed`) items are locked against contradictory changes; filter pills (`All`, `Pending`, `In Progress`, `Completed`, `Dismissed`) allow quick triage.
  - **Tagged Audit Trail:** Every status change writes `[COMPLETED] Action Marked as Done`, `[IN_PROGRESS] Action Marked In Progress`, or `[DISMISSED] Action Dismissed` into RDS `audit_events`.

### D. Highway Map & Weather Intelligence
- **Mappls Highway Operations Map (`/dashboard/map`):** Interactive Indian road map with zone polygons, color-coded road segments, zone-demarcated camera markers (`A1–A3` blue, `B4–B6` teal, `C7–C9` violet) with health dots, weather overlay, custom polygon zone drawing, search, legend, and fullscreen mode.
- **Weather Intelligence (`/dashboard/weather`):** Fetches real OpenWeather current + forecast metrics for the selected zone's centroid and runs Groq road-safety weather analysis (`/api/ahead/weather/[zoneId]/analyze`).

### E. Persistence, History & Audit Log
- **14 PostgreSQL Tables ([backend/db/schema.sql](file:///Users/raunaksrivastava/SYGNAL/backend/db/schema.sql)):** `organizations`, `highways`, `zones`, `road_segments`, `cameras`, `camera_uploads`, `video_analysis_jobs`, `weather_observations`, `corridor_sessions`, `risk_assessments`, `response_recommendations`, `incidents`, `driver_warnings`, `audit_events`.
- **Comprehensive Audit Logging (`/dashboard/history`):** Logs camera clip uploads/removals, operator clip reviews, corridor session creation, Groq corridor & weather assessments, custom zone creation, and operator action status updates with Zone/Highway context and IST timestamps.
- **Performance:** In-memory TTL caching in [repository.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/repository.ts) (invalidated immediately on writes) reduces dashboard tab-switching latency from multi-second remote RDS round-trips to ~20ms.

---

## 3. Connections Made

| Integration | Status | Details |
|---|---|---|
| **Amazon RDS PostgreSQL** | **Connected (Live)** | `pg.Pool` in [db.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/db.ts) connected to `us-east-1` RDS with SSL. All operational reads/writes flow through [repository.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/repository.ts). |
| **Groq LLM (`openai/gpt-oss-120b`)** | **Connected (Live)** | Server-side `groq-sdk` calls for 3-camera corridor reasoning and zone weather safety analysis. |
| **OpenWeather API** | **Connected (Live)** | Server-side fetch using zone polygon centroids; observations persisted to `weather_observations`. |
| **YOLOv8 + OpenCV Worker** | **Connected (Live)** | Local Python subprocess ([video_analyzer.py](file:///Users/raunaksrivastava/SYGNAL/backend/video_analyzer.py)) processes uploaded `.mp4`/`.webm`/`.mov` clips and persists results to `video_analysis_jobs`. |
| **Mappls Web Maps SDK v3.0** | **Connected (Live)** | Browser map rendering via `NEXT_PUBLIC_MAPPLS_API_KEY` in [HighwayMap.tsx](file:///Users/raunaksrivastava/SYGNAL/frontend/src/components/ahead/HighwayMap.tsx). |
| **Amazon S3 (`@aws-sdk/client-s3`)** | **Configured, Blocked by IAM** | Client wired in [s3.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/s3.ts), but IAM user lacks `s3:PutObject` (see Section 4). |

---

## 4. Remaining Mocks, Simulated Data & Weak Connections

1. **Amazon S3 Video Storage (Weak / IAM Blocked):**
   - `POST /api/ahead/cameras/[cameraId]/clip` attempts `uploadClipToS3()`, which currently fails with `AccessDenied` because `arn:aws:iam::106471789298:user/modelAccess` does not have `s3:PutObject` on `arn:aws:s3:::aws-winter-hack/*`.
   - **Current behavior:** Gracefully falls back to `storageBackend: "local"` (`/tmp/ahead-storage/clips`) while still persisting metadata in RDS `camera_uploads`. Local `/tmp` storage is ephemeral across server restarts/containers until S3 IAM permissions are granted.
2. **Authentication & User Accounts (Mock / Dev-Only):**
   - [auth.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/auth.ts) authenticates against `DEMO_USERS` in [ahead-seed.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/data/ahead-seed.ts) (`admin@ahead.demo`, `zone-a@ahead.demo`, `zone-b@ahead.demo`, `driver@ahead.demo`) using HMAC-signed cookies. There is no PostgreSQL `users` table, password hashing, or SSO/Cognito integration yet.
3. **Highway & Camera Topology (Seeded Development Coordinates):**
   - `NH-XX`, `Zone A/B/C`, `seg-a1..seg-c2`, and `cam-1..cam-9` coordinates in RDS were populated from `backend/db/seed.sql` for development. Cameras are **not** connected to live CCTV/RTSP streams (`source_mode = "uploaded_clip"`) and are **not** calibrated for absolute km/h speed (`calibrated_for_speed = false`).
4. **Mappls REST Search & Routing (`MAPPLS_REST_API_KEY` Optional):**
   - [api/ahead/map/search/route.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/app/api/ahead/map/search/route.ts) tries Mappls Autocomplete if `MAPPLS_REST_API_KEY` is set, and falls back to OpenStreetMap Nominatim (`India`) when unset or unavailable.
5. **Legacy / Empty Operational Tables & Routes:**
   - `incidents` and `driver_warnings` tables in RDS currently start empty (`0` rows) until populated; `/driver` renders only published rows from `driver_warnings`.
   - `/responder` and `/api/ahead/responder/tasks` remain present as legacy route shells returning `[]` (`getScopedResponderTasks`), though responder dispatch UI has been removed from `/login` and the Highway Map.
6. **Single-Process In-Memory Cache ([repository.ts](file:///Users/raunaksrivastava/SYGNAL/frontend/src/lib/ahead/repository.ts)):**
   - `globalThis.__aheadTopologyCache` uses a 5-minute TTL per Node.js process to avoid `us-east-1` RDS round-trip latency on tab switches. In a multi-instance deployment, this should be replaced with shared caching (e.g., Redis/ElastiCache) or regional RDS read replicas.
