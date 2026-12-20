# Accident demo run-through (about 90 seconds)

## Flow
Simulated cars -> stop detector (in the app) -> control-room screen
                                              -> n8n -> Telegram: highway authority
                                              -> n8n -> Telegram: drivers

## Set up once
1. In n8n, open the two webhook workflows (SETUP_AWS_AND_N8N.md, section 13.3) and copy each
   **production** URL. Activate both.
   - `fogwarn-danger`: send to the authority Telegram chat.
   - `fogwarn-approved`: change it to send to the drivers' Telegram chat, with the text
     `{{ $json.body.detail.message_en }} {{ $json.body.detail.message_hi }}`
     (the guide's version sends an "approved by" note to the control room).
2. Put both URLs and the `x-fogwarn-secret` value in `frontend/.env.local`. n8n must be reachable
   from the machine running the app.
3. `cd frontend && npm run dev -- -p 4300`, open /login, pick Highway Control Room Admin,
   then **Accident Watch**. Turn the sound on.
4. Two phones: one in the authority chat, one in the drivers' chat.

## Live
| Do | Say |
|---|---|
| Show traffic moving | "Phones report position and speed. All simulated." |
| Press **Trigger accident** | "A crash in fog. Nobody presses anything else." |
| Point at the red cars and warning zone | "Two cars stopping within seconds confirms it." |
| Point at the authority panel, lift phone 1 | "The highway authority knows." |
| Point at the lock screen, lift phone 2 | "Drivers behind are told to slow down, in Hindi and English." |
| Press **Reset** to run again | |

## Say honestly
- Cars are simulated. Thresholds and the 300 m distance are estimates.
- Telegram and the lock-screen card stand in for cell broadcast, which needs a government or telecom partner.
- The detector runs inside the app. Moving it to AWS Lambda is the next step.
- The time on screen comes from the simulated cars, not from a cloud pipeline.

## If it fails
The panel shows each delivery's status. "No n8n webhook set" means `.env.local` is empty;
"could not be reached" means n8n is down or the URL is wrong. The screen demo still works without n8n.
