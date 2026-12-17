# AHEAD layer: plan to add CCTV and authority integration to the Fog Crash system

Status: planning note, written Thu 17 Dec 2026, for the team member who will build the backend. Submission closes Sun 20 Dec, midnight IST, so Section 8 says what to cut.

## 1. What we are doing in one paragraph

Today our system (the simulator, the stop detector, and the 3D demo) notices that traffic has suddenly stopped in fog and warns the cars behind. The new layer, **AHEAD**, adds highway CCTV cameras and the people who run the highway. Cameras give a second, independent signal (is it foggy here, is traffic stationary here). Authorities (highway control room, patrol, NHAI/concessionaire operators) see the same evidence, approve or edit the driver warning, and get preventive recommendations. We keep our current detector. AHEAD does not replace it; both feed one incident queue.

Product definition (from the team's scope note): AHEAD correlates multiple highway CCTV feeds to identify developing road risks, warn drivers approaching affected segments, and recommend preventive actions to highway administrators.

## 2. What exists today in India (what we plug into)

Findings from public sources. Items marked **(verify)** came from summaries or secondary pages and must be checked against the primary document before we state them in the video or on the site.

**Highway control and ATMS (NHAI).** India has no single control room for every national highway. Responsibility is shared across NHAI and its agencies, concessionaires/operators, highway patrol, state police and emergency services. Stretches with an Advanced Traffic Management System (ATMS) have, per NHAI's specification: video surveillance (CCTV), a Video Incident Detection System (VIDS), variable message signs (VMS), emergency call boxes, meteorological sensors, automatic traffic counters, a communication backbone and a central control room with a call-centre system. VMS are mandated on greenfield expressways and hill roads and are placed at project ends, blackspots and junctions **(verify against the NHAI ATMS spec)**. Coverage varies; many stretches have no continuous CCTV or staffed room.

**Reporting channels.** The 1033 toll-free highway helpline (since 2018) is routed through a central call centre and passed to field agencies (project units, concessionaires, incident management teams). The Rajmargyatra app lets citizens report problems and request assistance. News reports from Sept to Oct 2026 say IHMCL is seeking a new AI-enabled 1033 system with caller location tracking, automated dispatch and proactive alerts to highway users **(verify, may not be live)**.

**Public warning channel.** The national alerting platform SACHET (built by C-DOT, run by NDMA, based on the Common Alerting Protocol, CAP) sends geo-targeted disaster alerts by SMS. Cell broadcast is being added on top of it by DoT and NDMA; 2026 reports describe testing and a launch, but we could not confirm it is fully operational **(verify)**. It is a government disaster channel. We cannot send to it ourselves; it needs authorised access.

**Fog from camera images.** Research and patents exist for estimating visibility from CCTV (deep networks on single images, physics-based methods using Koschmieder's law, landmark edge methods, luminance methods). Reported accuracy figures are from the authors or patent text, not from us. An image-quality or fog indicator is not a measurement of visibility in metres.

**Cloud.** Amazon Rekognition has Mumbai (ap-south-1) endpoints. Kinesis Video Streams availability in Mumbai appeared on translated doc pages but not on the English page we retrieved **(verify on the live page)**. Nothing was confirmed for SageMaker. The earlier open item stands: confirm all services are available in ap-south-1 or ap-south-2 and **measure** real delay.

## 3. What we add (the gap)

| They have | We add |
|---|---|
| CCTV, VIDS, met sensors in ATMS, each shown separately | **Cross-camera correlation**: link cameras to road segments and read them together (fog on camera 9, fast traffic on camera 1 means upstream risk) |
| Operators watch screens and take calls | **A ranked incident queue with evidence**: why this alert, how fresh, how reliable the camera |
| Warnings by signs, patrols, advice to drive slowly | **Segment-specific driver warnings**, drafted automatically, **approved by a person**, published to a driver web app now and to authority channels later |
| Reports arrive in separate channels | **One queue** merging camera alerts, our vehicle-data stop detector, and (roadmap) 1033, patrol and public reports |
| Few suggestions on what to do | **Preventive recommendations** for administrators (decision support only) |

Our unique piece is still the fog-aware stop detector and warning distance. AHEAD gives it a second source and a human in the loop.

## 4. Architecture

```
 prerecorded CCTV clips ─┐                          ┌─> Admin dashboard (review, approve, edit, reject)
 simulator vehicle feed ─┼─> normalise ─> detect ─> correlate on segment graph ─> alert + recommendation
 (later: 1033/patrol)    ┘     events        │                                      │
                                            ▼                                      ▼
                                   state per road segment                  approved warning
                                   (DynamoDB)                                      │
                                                                   ┌───────────────┼───────────────────┐
                                                                   ▼               ▼                   ▼
                                                           Driver web app     VMS message      (roadmap) SACHET/CAP,
                                                           (push + voice)     (simulated)      1033, ATMS control room
```

Design rules:
- **One event shape for every input**: `source`, `segment_id`, `observed_at`, `kind` (stop, slowdown, fog_indicator, camera_down), `value`, `confidence`, `evidence_ref`. The vehicle simulator, the camera analyser and any future telecom or helpline feed all use it.
- **Road segment graph**: nodes are segments (about 100 m, per direction, as in the team's design pack), edges say which segment feeds which. Cameras are mapped to segments. Opposite carriageways and service roads are separate segments; keep map-matching and direction confidence in its own module because positioning error can bleed across them.
- **Freshness is part of the data**: every observation has an age. No fresh data means "unknown", never "all clear".
- **Human approval gate**: nothing reaches drivers until an administrator approves, except in an explicit "demo auto mode" that is clearly labelled.
- **Delivery is pluggable**: web app now; SACHET/CAP, VMS, 1033 and the ATMS control room as adapters on the roadmap.

## 5. Components and how to build each (hackathon version)

1. **Camera ingest (simulated).** Use 3 to 5 prerecorded highway clips with fog and traffic, labelled as simulated, each assigned to a made-up segment. Store clips in S3; a worker samples frames. Real RTSP ingest (Kinesis Video Streams or similar) is roadmap.
2. **Vehicle detection and traffic indicator.** Run an off-the-shelf detector (Rekognition image labels, or a small YOLO model in a container) on sampled frames. Output vehicle count and a relative movement indicator: `fast`, `slowing`, `stationary`. **No km/h unless the camera is calibrated.**
3. **Fog and image-quality indicator.** Classical measures first: contrast, edge density, dark-channel statistic; optionally a small pretrained model. Output a 0 to 1 fog score with a confidence. Never label it in metres. Show "image quality degraded" and let the operator judge.
4. **Camera reliability.** Score each camera by stream freshness, frame blur and stuck-frame checks. Unreliable camera means ask neighbouring cameras.
5. **Correlation engine (core of AHEAD).** Rules over the segment graph: fog high on segment S and fast traffic on its upstream segments means "approaching traffic at risk"; stationary cluster means "incident candidate, request verification". Output an alert with the affected segment, the upstream segments to warn, a risk level (advisory, warning, critical), and the **evidence list**. Combine with our existing vehicle stop detector as an independent confirmation, which raises confidence.
6. **Recommendation table** (decision support, never automatic control):

   | Situation | Suggested action |
   |---|---|
   | Dense fog plus approaching traffic | Warn upstream segments |
   | High traffic plus worsening visibility | Prioritise monitoring that stretch |
   | Repeated sudden slowing | Investigate possible obstruction |
   | Stationary vehicle cluster | Request field verification |
   | Fog across several connected segments | Consider widening warning coverage |
   | Camera unreliable | Seek corroboration from neighbouring cameras |

7. **Admin dashboard.** Camera tiles with latest observation and age, segment map with colours, alert queue sorted by priority with reasons, and approve / edit / reject / acknowledge with an audit trail (who, when, what changed). Review time is part of the delay we report.
8. **Driver delivery.** A driver web app (PWA) shows the approved warning with the segment and "last updated" time; add a Hindi and English voice line. Web push and background location are unreliable on phones, so say that honestly. Warnings expire automatically.
9. **Audit and history.** Append-only log of alerts and decisions (DynamoDB). Powers the "potential high-risk location" flag later.

AWS mapping (the services from the team's design, plus what AHEAD needs): S3 (clips, evidence), Lambda or a small container for frame analysis, DynamoDB (segment state, alerts, audit), EventBridge (alert events), IoT Core and Kinesis for the vehicle feed, Location Service for geofences, Polly for voice, API Gateway for the dashboard. Rekognition is optional. Confirm region availability first.

## 6. How it joins the current system

- Keep the existing stop detector and its simulator input unchanged.
- Put both detectors behind the same event schema and write both to the same segment state table.
- The correlation engine reads that table. A vehicle-data stop and a camera stationary cluster on the same segment give a higher-confidence incident.
- The demo shows one flow: camera clip shows fog and slowing on a segment, our detector sees speeds collapse, the alert appears in the admin queue with evidence, the operator approves, the driver app shows the warning.
- The website demo can later point at this flow; nothing on the website claims real-world results.

## 7. Honest claims (must hold in the video and on the site)

- AHEAD finds potential risks. It does not predict or confirm accidents. A stationary cluster is an incident candidate, not proof.
- Potential high-risk locations are not confirmed blackspots without historical incident data.
- No real-world speed without camera calibration; no visibility in metres from image quality alone.
- Driver warnings go out only after administrator approval.
- Missing, stale or unreliable data shows as uncertainty, never as a false all-clear.
- Everything is simulated: clips, cameras, segments, vehicles. Label each slide as measured (only from our own runs), estimated, or simulated.
- Integration with NHAI/ATMS, 1033, VMS, SACHET or cell broadcast is **roadmap and needs agreements**. We have no partnership with any of them. Do not imply otherwise.
- Do not repeat unverified statistics. Do not use the "14 fog deaths a day" figure.

## 8. Build order and what to cut (Thu 17 to Sun 20 Dec)

Do in this order; stop when time runs out, but keep Steps 1, 4 and 6.

1. Event schema, segment graph and state table (DynamoDB) with the simulator feeding it. Region check and a first measured delay.
2. Camera frame analysis on 3 clips: vehicle count, movement indicator, fog indicator, reliability.
3. Correlation rules and the alert with evidence.
4. Admin dashboard: queue, evidence, approve/edit/reject, audit trail.
5. Driver web app plus voice, with expiry.
6. Measure and record: time from observation to approved warning (split into detection, review, delivery), false alarms per hour over a scripted run, missed stops, warning distance achieved. Then the 3-minute video.
7. If time remains: upstream risk estimate, risk ranking, high-risk location flag.

Cut first: real RTSP streaming, calibration, risk ranking, high-risk flags, any real integration.

## 9. Test scenarios (extend the five from the design pack)

Crash in fog; pothole jolt (no warning); normal stop-and-go (at most advisory); single breakdown (lower confidence); clear traffic (nothing); **growing queue tail with a car arriving at 100 to 120 km/h** (warning zone must extend upstream without missing the fast car); **camera goes offline** (shows unknown, asks neighbours); **fog on camera but no traffic** (no driver warning, monitoring recommendation only).

## 10. Risks

- **Fog indicator is weak.** Mitigation: show it as an indicator, require corroboration, keep the human in the loop.
- **Camera to segment mapping is invented in the demo.** Say so. A real deployment needs surveyed camera positions.
- **Approval delay.** A human gate adds seconds. Report it honestly and keep a pre-approved template for critical cases as a roadmap item to discuss, not to claim.
- **Phones in the background.** A real driver app is limited by the browser; roadmap is a telecom channel or Maps integration.
- **Two products in one story.** Keep the pitch simple: our detector plus a camera layer plus a human approval step, one flow, one number.

## 11. Open questions for the team

1. Which clips can we legally use? Prefer our own recordings or clearly licensed footage, and credit them.
2. Who builds what: ingest and analysis, correlation and API, dashboard, driver app and voice, measurement and video?
3. Region: Mumbai or Hyderabad, and are all chosen services available there?
4. Do we keep our current name or adopt AHEAD for the combined product? The repo is called SYGNAL and the AHEAD scope is called AHEAD.

## Sources

- NHAI ATMS specification, Annexure A: https://nhai.gov.in/nhai/sites/default/files/2020/Annexure-A%20ATMS%20%28%20Part%20of%20Schedule%20D%29%20.pdf
- NHAI Schedule D, part 3: https://nhai.gov.in/nhai/sites/default/files/tender/OtherDocuments/17_Schedule_D_P3.pdf
- IHMCL ATMS training deck: https://ihmcl.co.in/wp-content/uploads/2024/04/ATMS_Training_PDF.pdf
- IRC:SP:85-2010 (variable message signs): https://law.resource.org/pub/in/bis/irc/irc.gov.in.sp.085.2010.pdf
- MoRTH draft RFP for incident management: https://morth.gov.in/sites/default/files/comprehensive_compendium_circular/130.228-03.04.2023%20OM-Draft%20RFP%20for%20IMS.pdf
- NHAI 1033 upgrade reports: https://newsonair.gov.in/nhai-to-upgrade-1033-national-highway-helpline-with-advanced-technology/ and https://www.autocarpro.in/news/nhai-plans-ai-and-location-tracking-upgrade-for-highway-helplines-134702
- Rajmargyatra app: https://apps.apple.com/in/app/rajmargyatra/id6449488412
- SACHET public warning system (GSMA): https://www.gsma.com/solutions-and-impact/connectivity-for-good/mobile-for-development/wp-content/uploads/2025/05/Indias-SACHET-Public-Warning-System.pdf
- C-DOT CAP note: https://cdot.in/cdotweb/assets/docs/products/dms/cap.pdf
- Cell broadcast launch reporting: https://informatics.nic.in/files/websites/april-2026/india-launches-nationwide-cell-broadcast-system-for-disaster-alerts.php
- Highway visibility from images: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10747611/ and https://arxiv.org/abs/2112.04278
- Fog detection feasibility (KNMI): https://cdn.knmi.nl/knmi/pdf/bibliotheek/knmipubIR/IR2015-05.pdf
- Kinesis Video Streams regions: https://docs.aws.amazon.com/kinesisvideostreams/latest/dg/availability.html
- Rekognition endpoints: https://docs.aws.amazon.com/general/latest/gr/rekognition.html
