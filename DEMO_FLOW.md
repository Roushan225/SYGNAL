# SYGNAL demo flow (as Dev described it)

Demo page: `fog-warning/frontend/src/app/fog-test/` (http://localhost:4300/fog-test)

## The flow the demo must show (these lines can be the voiceover)
1. A car in fog hits a stopped truck. The first driver had no warning. Other cars stop around it.
2. **The cell tower only collects each phone's coordinates.** The telecom partner already knows them.
3. **In a slowdown or an accident, the coordinates barely move or stop completely.**
4. **The coordinates go to our office: SYGNAL on AWS.** The tower does no detection.
5. **AWS Lambda detects the accident.** DynamoDB saves one alert; Polly speaks it in Hindi and English.
6. The warning goes back through the tower.
7. Only phones behind the crash, coming towards it, are warned.
8. The car behind gets the alert, slows and stops in time.

Detector rule in the code: at least 2 vehicles drop from 60+ km/h to under 10 km/h close together.

## Our office in the scene
- Left of the road: a set of 3-4 good-looking buildings named SYGNAL, with its own receiving tower (different from the telecom tower).
- Signals travel there, then our Lambda service does the detection.
- Dev has more steps to add after detection.

## How the scene plays
- "Start the drive": the crash plays as a video from the driver's seat.
- Once the camera leaves the car, scrolling takes over: tower, then the warned car.
- Tower: red and white mast, thin white flat rings spreading from the antennas, red dots from every car going up. Blue dots go on to the SYGNAL office, amber dots come back.

## Next part: two alerts, Telegram, dashboard (PLAN, not built yet)
After detection, two things are triggered together:
- the **driver coming behind** gets a warning;
- the **highway control authority** (their office) gets the accident report.

### How to show it (under 3 minutes)
| Time | On screen | Real or simulated |
|---|---|---|
| 0:00-0:25 | Drive and crash (video) | Simulated |
| 0:25-1:05 | Coordinates to tower, to SYGNAL office, Lambda detects | Scene is simulated; the detector call is real once connected |
| 1:05-1:20 | Screen splits: driver behind, and highway control office | Scene |
| 1:20-1:45 | Real Telegram on a phone: driver message (Hindi and English) and authority message arrive | Real |
| 1:45-2:30 | Ronak's Incident Queue shows the new incident, then his Dashboard | Real app; incident marked simulated |
| 2:30-2:55 | Car behind slows and stops. AWS services named | Scene |

### What has to be built
1. The demo page sends the car readings to our detector at the detection moment, so Telegram arrives only on that trigger. Needs control-room sign-in; Replay must reset the alert (60 s repeat block).
2. Scene shot with two arrows: driver behind and highway control office.
3. A button after the alert that opens the Incident Queue.
4. Fix the authority message in n8n (last seen as only "Accident reported on").

### From DEMO_FEATURES.md, to show
Telegram warnings, Polly voice, Lambda detection, DynamoDB repeat block, incident saved and listed in Incident Queue, Dashboard.
Leave out: Highway Map (page error), camera analysis (not installed here), Responder (empty).

## Say honestly in the video
- Cell broadcast through towers needs a telecom partner. We do not have one yet. Today's working alert goes through Telegram.
- Cars, crash and the coordinates on screen are simulated examples.

## Parked (Dev will plan the fix)
- Trees look flat in the tower shot.
- Road looks flat in the tower shot.

## Explain every step on screen (PLAN, not built)
Each step shows a short line of text saying what is happening, with the logo of each service used in it.

| Step | What the text explains | Logo shown | Status of the real service |
|---|---|---|---|
| Crash | Driver in fog had no warning | none | simulated |
| Coordinates to tower | Telecom partner already knows phone locations | none (telecom partner) | not available, simulated |
| Tower to SYGNAL office | Readings reach our detector | AWS | scene not connected yet |
| Detection | Coordinates stopped, so it is an accident | AWS Lambda | built |
| One alert only | Repeats are blocked for 60 s | Amazon DynamoDB | built |
| Voice | Warning spoken in Hindi and English | Amazon Polly | built |
| Messages | Driver behind and highway authority told | n8n, Telegram | built; authority text needs fixing |
| Dashboard | Incident listed for the control room | Amazon RDS | built (Ronak's) |

## For the next (cloud) session
- Read this file first. Dev reviews in phases: build one part, show it, wait.
- Scene code: `frontend/src/app/fog-test/` (page.tsx, story.ts, sound.ts).
- Order: two alerts plan above, then the text and logos. Ask before building; Dev said not yet.
- Ask before sending any Telegram message.
- `frontend/.env.local` (secrets) and the local AWS profile `sygnal` are not in git, so live Lambda, Telegram and database calls will not work in the cloud as is. Never put secrets in chat or git.
- Parked: trees and road look flat (Dev will plan the fix). Sound and smoothness not checked by ear or hand.

## Direct phone notification (idea to pick up, not built)
Dev wants the warning to arrive as a normal phone notification, free, and the demo should not mention Telegram (this replaces the Telegram lines above).
- **ntfy** (ntfy.sh): least setup. Install the ntfy app on the phone, subscribe to a topic; n8n or the Lambda sends one HTTP request. Anyone who knows the topic name can read it, so use a long random one and keep it out of git.
- **Firebase Cloud Messaging**: free, but needs an app or web page on the phone that registers for notifications. More work.
- Check current free limits before relying on either. Today's working alert is still Telegram.
