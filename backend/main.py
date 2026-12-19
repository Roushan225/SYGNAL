import argparse
import os
import shutil
import uuid
from pathlib import Path
from typing import Optional

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import APIKeyHeader
from fastapi.responses import FileResponse

from video_analyzer import analyze_video, utc_now_iso, write_job_json


API_KEY_HEADER = "X-Video-API-Key"
api_key_header = APIKeyHeader(name=API_KEY_HEADER, auto_error=False)
app = FastAPI(title="SYGNAL Video Analysis API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("VIDEO_API_ALLOWED_ORIGINS", "*").split(","),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

STORAGE_DIR = Path(os.getenv("VIDEO_API_STORAGE_DIR", "/var/lib/sygnal/video-analysis"))
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def require_api_key(api_key: Optional[str] = Depends(api_key_header)) -> None:
    configured_key = os.getenv("VIDEO_API_KEY")
    if configured_key and api_key != configured_key:
        raise HTTPException(status_code=401, detail="Invalid video API key.")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/video/analyze", dependencies=[Depends(require_api_key)])
async def start_analysis(
    background_tasks: BackgroundTasks,
    clip: UploadFile = File(...),
    job_id: str = Form(...),
    camera_id: str = Form(...),
    clip_file_name: str = Form(...),
    recording_timestamp: str = Form(...),
    calibration_mpp: Optional[float] = Form(default=None),
) -> dict:
    safe_job_id = "".join(char for char in job_id if char.isalnum() or char in "-_")
    if not safe_job_id:
        safe_job_id = f"job-{uuid.uuid4().hex[:8]}"

    job_dir = STORAGE_DIR / "jobs" / safe_job_id
    evidence_dir = job_dir / "evidence"
    clips_dir = STORAGE_DIR / "clips"
    job_dir.mkdir(parents=True, exist_ok=True)
    clips_dir.mkdir(parents=True, exist_ok=True)
    evidence_dir.mkdir(parents=True, exist_ok=True)

    suffix = Path(clip.filename or clip_file_name).suffix.lower() or ".mp4"
    input_path = clips_dir / f"{safe_job_id}{suffix}"
    with input_path.open("wb") as output:
        shutil.copyfileobj(clip.file, output)

    job_json_path = job_dir / "job.json"
    job = {
        "jobId": safe_job_id,
        "cameraId": camera_id,
        "clipFileName": clip_file_name,
        "recordingTimestamp": recording_timestamp,
        "status": "queued",
        "progressPct": 0,
        "createdAt": utc_now_iso(),
    }
    write_job_json(str(job_json_path), job)

    args = argparse.Namespace(
        input=str(input_path),
        output_dir=str(evidence_dir),
        job_json=str(job_json_path),
        model=os.getenv(
            "VIDEO_YOLO_MODEL",
            str(Path(__file__).resolve().parent / "models" / "yolov8n.pt"),
        ),
        sample_interval_sec=1.0,
        max_duration_sec=300.0,
        max_sampled_frames=60,
        calibration_mpp=calibration_mpp,
    )
    background_tasks.add_task(analyze_video, args)
    return {"job": job}


@app.get("/api/video/jobs/{job_id}", dependencies=[Depends(require_api_key)])
def get_job(job_id: str) -> dict:
    safe_job_id = "".join(char for char in job_id if char.isalnum() or char in "-_")
    job_path = STORAGE_DIR / "jobs" / safe_job_id / "job.json"
    if not job_path.exists():
        raise HTTPException(status_code=404, detail="Analysis job not found.")
    import json

    with job_path.open("r", encoding="utf-8") as source:
        return {"job": json.load(source)}


@app.get(
    "/api/video/jobs/{job_id}/evidence/{filename}",
    dependencies=[Depends(require_api_key)],
)
def get_evidence(job_id: str, filename: str) -> FileResponse:
    safe_job_id = "".join(char for char in job_id if char.isalnum() or char in "-_")
    clean_name = Path(filename).name
    if Path(clean_name).suffix.lower() != ".jpg":
        raise HTTPException(status_code=400, detail="Invalid evidence filename.")
    evidence_path = STORAGE_DIR / "jobs" / safe_job_id / "evidence" / clean_name
    if not evidence_path.exists():
        raise HTTPException(status_code=404, detail="Evidence file not found.")
    return FileResponse(evidence_path, media_type="image/jpeg")
