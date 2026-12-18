#!/usr/bin/env python3
"""Server-side video validation, OpenCV temporal/quality analysis, and YOLO tracking."""

import argparse
import json
import math
import os
import sys
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

SUPPORTED_CLASSES = {
    0: "person",
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
}

VEHICLE_CLASSES = {"bicycle", "car", "motorcycle", "bus", "truck"}

DOES_NOT_DETECT = [
    "Accidents or confirmed collisions",
    "Dense fog or visibility distance in metres (video contrast is not metres)",
    "Wrong-way driving or lane violations",
    "Exact vehicle speed in km/h without camera calibration",
    "Unmarked road debris or non-COCO hazard classes",
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_job_json(path: str, payload: Dict[str, Any]) -> None:
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    os.replace(tmp_path, path)


def check_container_signature(file_path: str) -> Tuple[bool, str]:
    """Validate basic video container magic bytes rather than trusting filename/MIME."""
    if not os.path.exists(file_path):
        return False, "Uploaded video file was not found on server."
    size = os.path.getsize(file_path)
    if size <= 0:
        return False, "Uploaded video file is empty (0 bytes)."
    if size > 50 * 1024 * 1024:
        return False, "Uploaded video exceeds the 50 MB server limit."

    with open(file_path, "rb") as f:
        header = f.read(32)
    if len(header) < 12:
        return False, "File is too small to be a valid video container."

    if header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide"):
        return True, "mp4/mov"
    if header[:4] == b"\x1a\x45\xdf\xa3":
        return True, "webm/mkv"
    if header[:4] == b"RIFF" and header[8:11] == b"AVI":
        return True, "avi"

    return False, "Unsupported or unrecognized video container signature."


def compute_iou(box_a: List[float], box_b: List[float]) -> float:
    x1 = max(box_a[0], box_b[0])
    y1 = max(box_a[1], box_b[1])
    x2 = min(box_a[2], box_b[2])
    y2 = min(box_a[3], box_b[3])
    inter_w = max(0.0, x2 - x1)
    inter_h = max(0.0, y2 - y1)
    inter_area = inter_w * inter_h
    if inter_area <= 0.0:
        return 0.0
    area_a = max(0.0, box_a[2] - box_a[0]) * max(0.0, box_a[3] - box_a[1])
    area_b = max(0.0, box_b[2] - box_b[0]) * max(0.0, box_b[3] - box_b[1])
    union = area_a + area_b - inter_area
    return inter_area / union if union > 0.0 else 0.0


def box_center(box: List[float]) -> Tuple[float, float]:
    return ((box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0)


def format_mm_ss(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    return f"{total // 60:02d}:{total % 60:02d}"


def count_clusters_and_spacing(
    centers: List[Tuple[float, float]], diag: float
) -> Tuple[int, Optional[float]]:
    """Estimate spatial vehicle clusters and mean nearest-neighbour spacing (normalized)."""
    if len(centers) < 2 or diag <= 0:
        return 0, None

    norm_pts = [(x / diag, y / diag) for (x, y) in centers]
    nn_dists: List[float] = []
    adj: Dict[int, List[int]] = {i: [] for i in range(len(norm_pts))}

    for i in range(len(norm_pts)):
        min_d = float("inf")
        for j in range(len(norm_pts)):
            if i == j:
                continue
            d = math.hypot(
                norm_pts[i][0] - norm_pts[j][0], norm_pts[i][1] - norm_pts[j][1]
            )
            if d < min_d:
                min_d = d
            if d < 0.14:
                adj[i].append(j)
        if min_d < float("inf"):
            nn_dists.append(min_d)

    visited = set()
    cluster_count = 0
    for i in range(len(norm_pts)):
        if i in visited or len(adj[i]) == 0:
            continue
        cluster_count += 1
        stack = [i]
        while stack:
            curr = stack.pop()
            if curr in visited:
                continue
            visited.add(curr)
            stack.extend(adj[curr])

    mean_spacing = round(sum(nn_dists) / len(nn_dists), 4) if nn_dists else None
    return cluster_count, mean_spacing


def analyze_video(args: argparse.Namespace) -> int:
    start_ts = time.time()
    job_data: Dict[str, Any] = {}
    if os.path.exists(args.job_json):
        with open(args.job_json, "r", encoding="utf-8") as f:
            job_data = json.load(f)

    def fail_job(reason: str, technical_error: Optional[str] = None) -> int:
        job_data.update(
            {
                "status": "failed",
                "finishedAt": utc_now_iso(),
                "processingDurationMs": int((time.time() - start_ts) * 1000),
                "error": reason,
                "technicalError": technical_error or reason,
            }
        )
        write_job_json(args.job_json, job_data)
        return 1

    job_data.update(
        {
            "status": "processing",
            "startedAt": utc_now_iso(),
            "progressPct": 5,
            "error": None,
        }
    )
    write_job_json(args.job_json, job_data)

    sig_ok, sig_info = check_container_signature(args.input)
    if not sig_ok:
        return fail_job(sig_info)

    try:
        import cv2
        import numpy as np
    except Exception as exc:
        return fail_job(
            "Video processing library (OpenCV) is unavailable on the server.",
            str(exc),
        )

    cap = cv2.VideoCapture(args.input)
    if not cap.isOpened():
        return fail_job("Video could not be opened or decoded by OpenCV.")

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

    if width <= 0 or height <= 0:
        cap.release()
        return fail_job("Video has invalid or zero frame dimensions.")

    if fps <= 0.0 or fps > 240.0:
        fps = 25.0

    estimated_duration_sec = (frame_count / fps) if frame_count > 0 else 0.0
    if estimated_duration_sec > args.max_duration_sec:
        cap.release()
        return fail_job(
            f"Clip duration ({estimated_duration_sec:.1f}s) exceeds the {args.max_duration_sec}s maximum."
        )

    try:
        from ultralytics import YOLO

        os.makedirs(os.path.dirname(args.model), exist_ok=True)
        model = YOLO(args.model)
    except Exception as exc:
        cap.release()
        return fail_job(
            "Object detection model failed to load on the server.",
            str(exc),
        )

    job_data["progressPct"] = 15
    write_job_json(args.job_json, job_data)

    sample_step_frames = max(1, int(round(fps * args.sample_interval_sec)))
    os.makedirs(args.output_dir, exist_ok=True)
    frame_diag = math.hypot(width, height)
    calibration_mpp: Optional[float] = (
        args.calibration_mpp
        if args.calibration_mpp is not None and args.calibration_mpp > 0
        else None
    )

    sampled_frames: List[Dict[str, Any]] = []
    class_totals: Dict[str, int] = {name: 0 for name in SUPPORTED_CLASSES.values()}
    active_tracks: List[Dict[str, Any]] = []
    next_track_id = 1
    unique_tracks_by_class: Dict[str, int] = {name: 0 for name in SUPPORTED_CLASSES.values()}

    per_frame_vehicle_counts: List[int] = []
    per_frame_speeds_px: List[float] = []
    per_frame_spacings: List[float] = []
    cluster_counts: List[int] = []
    queue_persistence_frames = 0

    dark_frames = 0
    overexposed_frames = 0
    blurry_frames = 0
    low_contrast_frames = 0
    duplicate_frames = 0
    usable_frames = 0
    brightness_vals: List[float] = []
    contrast_vals: List[float] = []
    sharpness_vals: List[float] = []

    prev_small_gray = None
    frame_idx = 0
    sampled_count = 0
    candidate_evidence: List[Tuple[int, float, Any, Dict[str, Any], List[Dict[str, Any]]]] = []

    while True:
        ret, frame = cap.read()
        if not ret or frame is None:
            break

        if frame_idx % sample_step_frames != 0:
            frame_idx += 1
            continue

        if sampled_count >= args.max_sampled_frames:
            break

        pos_msec = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0)
        timestamp_sec = (pos_msec / 1000.0) if pos_msec > 0 else (frame_idx / fps)

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        brightness = float(np.mean(gray))
        contrast = float(np.std(gray))
        lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        brightness_vals.append(brightness)
        contrast_vals.append(contrast)
        sharpness_vals.append(lap_var)

        small_gray = cv2.resize(gray, (64, 36))
        is_duplicate = False
        if prev_small_gray is not None:
            diff = float(np.mean(cv2.absdiff(small_gray, prev_small_gray)))
            if diff < 1.2:
                is_duplicate = True
                duplicate_frames += 1
        prev_small_gray = small_gray

        quality_flags: List[str] = []
        if brightness < 40.0:
            dark_frames += 1
            quality_flags.append("dark")
        elif brightness > 225.0:
            overexposed_frames += 1
            quality_flags.append("overexposed")
        if lap_var < 45.0:
            blurry_frames += 1
            quality_flags.append("blurry")
        if contrast < 22.0:
            low_contrast_frames += 1
            quality_flags.append("low_contrast")

        if not quality_flags:
            usable_frames += 1

        results = model.predict(
            frame,
            conf=0.25,
            classes=list(SUPPORTED_CLASSES.keys()),
            device="cpu",
            verbose=False,
        )

        frame_detections: List[Dict[str, Any]] = []
        frame_counts: Dict[str, int] = {}
        vehicle_centers: List[Tuple[float, float]] = []
        frame_track_speeds_px: List[float] = []

        if results and len(results) > 0 and results[0].boxes is not None:
            boxes = results[0].boxes
            for i in range(len(boxes)):
                cls_id = int(boxes.cls[i].item())
                cls_name = SUPPORTED_CLASSES.get(cls_id)
                if not cls_name:
                    continue
                conf = float(boxes.conf[i].item())
                xyxy = [float(v) for v in boxes.xyxy[i].tolist()]
                cx, cy = box_center(xyxy)

                class_totals[cls_name] = class_totals.get(cls_name, 0) + 1
                frame_counts[cls_name] = frame_counts.get(cls_name, 0) + 1
                if cls_name in VEHICLE_CLASSES:
                    vehicle_centers.append((cx, cy))

                # Match to active track via IoU
                matched_track = None
                best_iou = 0.25
                for tr in active_tracks:
                    if tr["className"] != cls_name:
                        continue
                    if sampled_count - tr["lastSampleIdx"] > 2:
                        continue
                    iou = compute_iou(tr["bbox"], xyxy)
                    if iou > best_iou:
                        best_iou = iou
                        matched_track = tr

                if matched_track is not None:
                    dt = max(0.05, timestamp_sec - matched_track["lastTimestampSec"])
                    prev_cx, prev_cy = matched_track["lastCenter"]
                    disp_px = math.hypot(cx - prev_cx, cy - prev_cy)
                    px_per_sec = disp_px / dt
                    if cls_name in VEHICLE_CLASSES:
                        frame_track_speeds_px.append(px_per_sec)
                    matched_track["speedsPx"].append(px_per_sec)
                    matched_track["bbox"] = xyxy
                    matched_track["lastCenter"] = (cx, cy)
                    matched_track["lastTimestampSec"] = timestamp_sec
                    matched_track["lastSampleIdx"] = sampled_count
                    track_id = matched_track["id"]
                else:
                    track_id = next_track_id
                    active_tracks.append(
                        {
                            "id": track_id,
                            "className": cls_name,
                            "bbox": xyxy,
                            "lastCenter": (cx, cy),
                            "lastTimestampSec": timestamp_sec,
                            "lastSampleIdx": sampled_count,
                            "speedsPx": [],
                        }
                    )
                    unique_tracks_by_class[cls_name] = (
                        unique_tracks_by_class.get(cls_name, 0) + 1
                    )
                    next_track_id += 1

                frame_detections.append(
                    {
                        "trackId": track_id,
                        "className": cls_name,
                        "confidence": round(conf, 3),
                        "bbox": [round(v, 1) for v in xyxy],
                    }
                )

        veh_count = len(vehicle_centers)
        per_frame_vehicle_counts.append(veh_count)

        clusters, mean_spacing = count_clusters_and_spacing(vehicle_centers, frame_diag)
        cluster_counts.append(clusters)
        if mean_spacing is not None:
            per_frame_spacings.append(mean_spacing)

        mean_px_speed = (
            round(sum(frame_track_speeds_px) / len(frame_track_speeds_px), 2)
            if frame_track_speeds_px
            else None
        )
        if mean_px_speed is not None:
            per_frame_speeds_px.append(mean_px_speed)

        if clusters > 0 and (
            mean_px_speed is None or mean_px_speed < frame_diag * 0.015
        ):
            queue_persistence_frames += 1

        frame_record = {
            "sampleIndex": sampled_count,
            "frameIndex": frame_idx,
            "timestampSec": round(timestamp_sec, 2),
            "timestampLabel": format_mm_ss(timestamp_sec),
            "detectionCount": len(frame_detections),
            "vehicleCount": veh_count,
            "clusterCount": clusters,
            "meanNormalizedSpacing": mean_spacing,
            "meanPixelSpeedPerSec": mean_px_speed,
            "countsByClass": frame_counts,
            "qualityFlags": quality_flags,
            "isNearDuplicate": is_duplicate,
            "brightness": round(brightness, 1),
            "sharpness": round(lap_var, 1),
        }
        sampled_frames.append(frame_record)

        score = len(frame_detections) * 10 + (1 if sampled_count == 0 else 0)
        candidate_evidence.append(
            (score, timestamp_sec, frame.copy(), frame_record, frame_detections)
        )

        sampled_count += 1
        frame_idx += 1

        if sampled_count % 3 == 0:
            pct = 15 + min(75, int((sampled_count / max(1, args.max_sampled_frames)) * 75))
            job_data["progressPct"] = pct
            write_job_json(args.job_json, job_data)

    cap.release()

    if sampled_count == 0:
        return fail_job("No readable video frames could be decoded from this file.")

    # Export up to 6 annotated evidence frames
    candidate_evidence.sort(key=lambda item: (-item[0], item[1]))
    selected_evidence = candidate_evidence[:6]
    selected_evidence.sort(key=lambda item: item[1])

    evidence_frames: List[Dict[str, Any]] = []
    for idx, (_score, ts_sec, img, f_rec, dets) in enumerate(selected_evidence):
        annotated = img.copy()
        for det in dets:
            x1, y1, x2, y2 = [int(round(v)) for v in det["bbox"]]
            label = f"#{det['trackId']} {det['className']} {det['confidence']:.2f}"
            cv2.rectangle(annotated, (x1, y1), (x2, y2), (36, 87, 214), 2)
            cv2.putText(
                annotated,
                label,
                (x1, max(18, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.45,
                (255, 255, 255),
                2,
                cv2.LINE_AA,
            )
            cv2.putText(
                annotated,
                label,
                (x1, max(18, y1 - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.45,
                (36, 87, 214),
                1,
                cv2.LINE_AA,
            )

        cv2.putText(
            annotated,
            f"t={format_mm_ss(ts_sec)} | vehicles={f_rec['vehicleCount']} | clusters={f_rec['clusterCount']}",
            (12, 24),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (255, 255, 255),
            2,
            cv2.LINE_AA,
        )

        filename = f"evidence_{idx + 1}.jpg"
        out_path = os.path.join(args.output_dir, filename)
        cv2.imwrite(out_path, annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        evidence_frames.append(
            {
                "filename": filename,
                "timestampSec": f_rec["timestampSec"],
                "timestampLabel": f_rec["timestampLabel"],
                "detectionCount": f_rec["detectionCount"],
                "countsByClass": f_rec["countsByClass"],
                "qualityFlags": f_rec["qualityFlags"],
            }
        )

    # Compute temporal speed & density trends
    all_veh_speeds_px: List[float] = [
        s
        for tr in active_tracks
        if tr["className"] in VEHICLE_CLASSES
        for s in tr["speedsPx"]
    ]
    mean_px_disp = (
        round(sum(all_veh_speeds_px) / len(all_veh_speeds_px), 2)
        if all_veh_speeds_px
        else None
    )

    calibrated_avg_kmh: Optional[float] = None
    calibrated_min_kmh: Optional[float] = None
    calibrated_max_kmh: Optional[float] = None
    if calibration_mpp is not None and all_veh_speeds_px:
        kmh_vals = [s * calibration_mpp * 3.6 for s in all_veh_speeds_px]
        calibrated_avg_kmh = round(sum(kmh_vals) / len(kmh_vals), 1)
        calibrated_min_kmh = round(min(kmh_vals), 1)
        calibrated_max_kmh = round(max(kmh_vals), 1)

    movement_trend = "insufficient_data"
    sudden_slowing = False
    speed_variation = "Insufficient tracked frames"
    if len(per_frame_speeds_px) >= 2:
        mid = len(per_frame_speeds_px) // 2
        first_half = sum(per_frame_speeds_px[:mid]) / max(1, mid)
        second_half = sum(per_frame_speeds_px[mid:]) / max(
            1, len(per_frame_speeds_px) - mid
        )
        std_px = float(np.std(per_frame_speeds_px))
        speed_variation = f"Pixel-displacement std-dev {std_px:.1f} px/s"
        if mean_px_disp is not None and mean_px_disp < frame_diag * 0.008:
            movement_trend = "stationary"
        elif first_half > 0 and second_half < first_half * 0.6:
            movement_trend = "sudden_slowing"
            sudden_slowing = True
        elif first_half > 0 and second_half < first_half * 0.85:
            movement_trend = "slowing"
        elif first_half > 0 and second_half > first_half * 1.2:
            movement_trend = "accelerating"
        else:
            movement_trend = "steady"

    density_trend = "insufficient_data"
    if len(per_frame_vehicle_counts) >= 2:
        mid = len(per_frame_vehicle_counts) // 2
        d1 = sum(per_frame_vehicle_counts[:mid]) / max(1, mid)
        d2 = sum(per_frame_vehicle_counts[mid:]) / max(
            1, len(per_frame_vehicle_counts) - mid
        )
        if d2 > d1 + 0.75:
            density_trend = "increasing"
        elif d2 < d1 - 0.75:
            density_trend = "decreasing"
        else:
            density_trend = "stable"

    spacing_trend = "insufficient_data"
    if len(per_frame_spacings) >= 2:
        mid = len(per_frame_spacings) // 2
        s1 = sum(per_frame_spacings[:mid]) / max(1, mid)
        s2 = sum(per_frame_spacings[mid:]) / max(1, len(per_frame_spacings) - mid)
        if s2 < s1 * 0.85:
            spacing_trend = "compressing"
        elif s2 > s1 * 1.15:
            spacing_trend = "expanding"
        else:
            spacing_trend = "stable"

    warnings: List[str] = []
    if min(width, height) < 360:
        warnings.append(
            f"Low video resolution ({width}x{height}); small or distant objects may be missed."
        )
    if dark_frames > sampled_count * 0.4:
        warnings.append(
            f"{dark_frames} of {sampled_count} sampled frames are dark; detection reliability is reduced."
        )
    if overexposed_frames > sampled_count * 0.4:
        warnings.append(
            f"{overexposed_frames} of {sampled_count} sampled frames are overexposed/glare-heavy."
        )
    if blurry_frames > sampled_count * 0.4:
        warnings.append(
            f"{blurry_frames} of {sampled_count} sampled frames show motion blur or defocus."
        )
    if low_contrast_frames > sampled_count * 0.4:
        warnings.append(
            f"{low_contrast_frames} of {sampled_count} sampled frames have low contrast (possible haze/fog/flat lighting; visibility in metres is not assessed)."
        )
    if duplicate_frames > sampled_count * 0.6 and sampled_count > 2:
        warnings.append(
            f"{duplicate_frames} of {sampled_count} sampled frames are near-identical (frozen or static feed)."
        )
    if usable_frames < 2:
        warnings.append(
            "Too few clear frames to draw a confident operational conclusion; operator review required."
        )

    total_detections = sum(class_totals.values())
    if total_detections == 0 and warnings:
        warnings.append(
            "No supported road users were detected, and video quality is degraded (do not treat as a confirmed empty road)."
        )

    detection_time_ranges: List[str] = []
    in_range = False
    range_start = ""
    last_ts_label = ""
    for f_rec in sampled_frames:
        if f_rec["detectionCount"] > 0:
            if not in_range:
                in_range = True
                range_start = f_rec["timestampLabel"]
            last_ts_label = f_rec["timestampLabel"]
        elif in_range:
            detection_time_ranges.append(
                range_start if range_start == last_ts_label else f"{range_start}–{last_ts_label}"
            )
            in_range = False
    if in_range:
        detection_time_ranges.append(
            range_start if range_start == last_ts_label else f"{range_start}–{last_ts_label}"
        )

    status = "completed_with_warnings" if warnings else "completed"
    duration_sec = round(
        max((sampled_frames[-1]["timestampSec"] if sampled_frames else 0.0), estimated_duration_sec),
        2,
    )
    degraded_vis_frames = len(
        [
            f
            for f in sampled_frames
            if "low_contrast" in f["qualityFlags"] or "dark" in f["qualityFlags"]
        ]
    )

    job_data.update(
        {
            "status": status,
            "finishedAt": utc_now_iso(),
            "progressPct": 100,
            "processingDurationMs": int((time.time() - start_ts) * 1000),
            "reviewStatus": "pending_operator_review",
            "videoMetadata": {
                "container": sig_info,
                "width": width,
                "height": height,
                "fps": round(fps, 2),
                "totalFrames": frame_count,
                "durationSec": duration_sec,
            },
            "analysisParameters": {
                "modelName": "yolov8n.pt",
                "modelFramework": "ultralytics 8.3.50 (COCO-80, CPU)",
                "sampleIntervalSec": args.sample_interval_sec,
                "sampledFrameCount": sampled_count,
                "usableFrameCount": usable_frames,
                "confidenceThreshold": 0.25,
                "trackingMethod": "IoU-linked across sampled frames (approximate)",
                "calibrationMetersPerPixel": calibration_mpp,
            },
            "results": {
                "totalFrameDetections": total_detections,
                "detectionsByClass": {k: v for k, v in class_totals.items() if v > 0},
                "approximateUniqueTracksByClass": {
                    k: v for k, v in unique_tracks_by_class.items() if v > 0
                },
                "totalUniqueTrackedObjects": sum(unique_tracks_by_class.values()),
                "detectionTimeRanges": detection_time_ranges,
                "qualityWarnings": warnings,
                "visibilityAssessment": (
                    "Degraded visual contrast/brightness detected in video; visibility distance in metres not assessed"
                    if degraded_vis_frames > sampled_count * 0.3
                    else "Video contrast acceptable; visibility distance in metres not assessed"
                ),
                "supportedClasses": list(SUPPORTED_CLASSES.values()),
                "doesNotDetect": DOES_NOT_DETECT,
                "evidenceFrames": evidence_frames,
                "sampledFrames": sampled_frames,
                "speedMetrics": {
                    "calibrated": calibration_mpp is not None,
                    "calibrationMetersPerPixel": calibration_mpp,
                    "estimatedAvgSpeedKmh": calibrated_avg_kmh,
                    "estimatedMinSpeedKmh": calibrated_min_kmh,
                    "estimatedMaxSpeedKmh": calibrated_max_kmh,
                    "speedVariation": speed_variation,
                    "relativeMovementTrend": movement_trend,
                    "suddenSlowingDetected": sudden_slowing,
                    "meanPixelDisplacementPerSec": mean_px_disp,
                },
                "densityAndClustering": {
                    "peakVehiclesPerFrame": max(per_frame_vehicle_counts)
                    if per_frame_vehicle_counts
                    else 0,
                    "meanVehiclesPerFrame": round(
                        sum(per_frame_vehicle_counts) / max(1, len(per_frame_vehicle_counts)),
                        2,
                    ),
                    "densityTrend": density_trend,
                    "clusterCountMax": max(cluster_counts) if cluster_counts else 0,
                    "meanNormalizedSpacing": round(
                        sum(per_frame_spacings) / len(per_frame_spacings), 4
                    )
                    if per_frame_spacings
                    else None,
                    "spacingTrend": spacing_trend,
                    "queueFormationDetected": queue_persistence_frames >= 2,
                    "queuePersistenceFrames": queue_persistence_frames,
                },
                "temporalAnalysis": {
                    "degradedVisibilityFrames": degraded_vis_frames,
                    "visibilityDegraded": degraded_vis_frames > sampled_count * 0.3,
                    "meanBrightness": round(
                        sum(brightness_vals) / max(1, len(brightness_vals)), 1
                    ),
                    "meanContrast": round(
                        sum(contrast_vals) / max(1, len(contrast_vals)), 1
                    ),
                    "meanSharpness": round(
                        sum(sharpness_vals) / max(1, len(sharpness_vals)), 1
                    ),
                    "nearDuplicateFrames": duplicate_frames,
                },
            },
        }
    )
    write_job_json(args.job_json, job_data)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="AHEAD Real Video Analysis Worker")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--job-json", required=True)
    parser.add_argument(
        "--model",
        default=os.path.join(os.path.dirname(__file__), "models", "yolov8n.pt"),
    )
    parser.add_argument("--sample-interval-sec", type=float, default=1.0)
    parser.add_argument("--max-duration-sec", type=float, default=300.0)
    parser.add_argument("--max-sampled-frames", type=int, default=60)
    parser.add_argument("--calibration-mpp", type=float, default=None)
    args = parser.parse_args()
    return analyze_video(args)


if __name__ == "__main__":
    sys.exit(main())
