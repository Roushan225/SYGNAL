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
