# Set up SYGNAL in your own AWS account

About 15 minutes, once the account is active. A new account needs an email, a phone number and a payment card, and activation can take some hours. **Start early.** If it is not active in time, ask Dev for an access key from Dev's project instead.

## 1. Create the account
Sign up at https://aws.amazon.com and turn on MFA for the sign-in.

## 2. Build everything with one script
1. Sign in to the AWS console. Choose the Region **Asia Pacific (Mumbai)**, `ap-south-1`, at the top right.
2. Open **CloudShell** (the terminal icon in the top bar).
3. Choose **Actions → Upload file** and upload `backend/lambda/detector/index.mjs`, then again for `setup-own-account.sh` from the same folder.
4. Run:
```bash
bash setup-own-account.sh
```
It creates the table `sygnal-alerts`, the Lambda `sygnal-detector` and a user `sygnal-recorder` that may only run the detector and the Polly voice. Run it once. If it stops with an error, send Dev the message.

## 3. Make the key
IAM → Users → `sygnal-recorder` → **Security credentials** → **Create access key** → "Application running outside AWS". Keep that page open for the next step.

## 4. Point the app at your account
In `frontend/.env.local` set these four lines, pasting your own key:
```
AHEAD_DETECTOR_FUNCTION=sygnal-detector
AHEAD_DETECTOR_REGION=ap-south-1
AHEAD_DETECTOR_ACCESS_KEY_ID=...
AHEAD_DETECTOR_SECRET_ACCESS_KEY=...
```
Never commit the key or send it in a chat. Delete it after the submission.

Then follow `RECORDING_SETUP.md`. In the video, film **your** account's live log and table, as `recording-guide.html` describes.

## What stays with Dev
Telegram messages (through n8n) and the database come from the settings file Dev sends. You do not set these up. The messages arrive on Dev's Telegram.
