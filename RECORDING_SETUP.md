# Run SYGNAL on the recording laptop

Read `recording-guide.html` (open it in a browser) for the shots and script.

## 1. Get the code
```bash
git clone -b dev https://github.com/sam9334545/SYGNAL.git
```
```bash
cd SYGNAL/frontend && npm install
```
Node 24 is what this was tested on.

## 2. Settings file
Put the file you were sent at `frontend/.env.local`. Never commit it or post it in a chat group.

The laptop has no `sygnal` AWS profile, so the file must also have:
```
AHEAD_DETECTOR_FUNCTION=sygnal-detector
AHEAD_DETECTOR_REGION=ap-south-1
AHEAD_DETECTOR_ACCESS_KEY_ID=...
AHEAD_DETECTOR_SECRET_ACCESS_KEY=...
```
That key should only be able to run `lambda:InvokeFunction` on `sygnal-detector` and `polly:SynthesizeSpeech`.

Using your own AWS account instead? Follow `AWS_SETUP_OWN_ACCOUNT.md` for these four lines.

## 3. Start it
```bash
npm run dev -- -p 4300
```
Open http://localhost:4300/login, pick the Highway Control Room Admin demo account, then open http://localhost:4300/fog-test/setup.

## 4. Check before recording
- The setup page shows a green **Ready to go**.
- Do one practice run (it sends real Telegram messages). The film must say **Found 4 stopped vehicles**. If it says **Not reached. Detected in the app**, the AWS key is missing or wrong.
- The control room and Incidents pages load. If they fail, the database is not reachable from this network.
- Wait 60 seconds between runs.
