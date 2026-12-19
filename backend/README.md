# SYGNAL Backend (AWS Deployment Root)

This directory is reserved for the independent **SYGNAL AWS backend** in the Option A monorepo layout (`frontend/` + `backend/`).

## Intended Scope

When implemented and deployed separately to AWS (`ap-south-1` / `ap-south-2`), this directory will hold:

- Infrastructure-as-Code templates (AWS SAM / AWS CDK / Terraform)
- Telemetry ingestion handlers (**AWS IoT Core** + **Amazon Kinesis**) for normalised events (`{ id, position, speed, direction, timestamp }`)
- Speed-collapse detector & carriageway map-matching (**AWS Lambda** + **Amazon Location Service**) with directional confidence scoring
- Corridor queue state machine (**Amazon DynamoDB** + **Amazon EventBridge**)
- Spoken alert synthesis (**Amazon Polly**) and the pluggable telecom alert adapter

## Current Status

- **Not yet implemented.** All traffic, telemetry, detection board counts, and driver alerts shown in `frontend/` are currently **simulated** in the browser.
- `frontend/` and `backend/` maintain separate dependency manifests and deployment pipelines.

## Video Analysis API

The backend can be run as a FastAPI service for Amplify integration:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
```

Endpoints:

- `GET /health`
- `POST /api/video/analyze`
- `GET /api/video/jobs/{job_id}`
- `GET /api/video/jobs/{job_id}/evidence/{filename}`

Set `VIDEO_API_KEY` on EC2 and the same value as `VIDEO_API_KEY` in Amplify. Set
`VIDEO_ANALYSIS_API_URL` in Amplify to the public API URL, for example
`https://video-api.example.com`.
