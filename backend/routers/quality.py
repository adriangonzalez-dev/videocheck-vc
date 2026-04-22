import json
import uuid
import re
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse

from services.ffmpeg_service import run_ffmpeg_sync

router = APIRouter()
TEMP = Path("temp")


def _save(file: UploadFile) -> Path:
    suffix = Path(file.filename or "v").suffix or ".mp4"
    p = TEMP / f"{uuid.uuid4()}{suffix}"
    p.write_bytes(file.file.read())
    return p


@router.post("/analyze")
async def analyze_quality(
    reference:  UploadFile = File(...),
    distorted:  UploadFile = File(...),
    run_vmaf:   bool = Form(True),
    run_ssim:   bool = Form(True),
    run_psnr:   bool = Form(True),
):
    ref_path  = _save(reference)
    dist_path = _save(distorted)
    results: dict = {}

    # VMAF
    if run_vmaf:
        vmaf_log = TEMP / f"{uuid.uuid4()}_vmaf.json"
        args = [
            "ffmpeg", "-y",
            "-i", str(dist_path),
            "-i", str(ref_path),
            "-lavfi", f"[0:v][1:v]libvmaf=log_path={vmaf_log}:log_fmt=json:n_threads=4",
            "-f", "null", "-",
        ]
        rc, log = run_ffmpeg_sync(args)
        if rc == 0 and vmaf_log.exists():
            try:
                data = json.loads(vmaf_log.read_text())
                results["vmaf"] = data.get("pooled_metrics", {}).get("vmaf", {}).get("mean", None)
                results["vmaf_min"] = data.get("pooled_metrics", {}).get("vmaf", {}).get("min", None)
                results["vmaf_max"] = data.get("pooled_metrics", {}).get("vmaf", {}).get("max", None)
            except Exception:
                results["vmaf"] = _parse_vmaf_from_log(log)
        else:
            results["vmaf_error"] = log[-300:]
        vmaf_log.unlink(missing_ok=True)

    # SSIM + PSNR
    filters: list[str] = []
    if run_ssim:
        filters.append("[0:v][1:v]ssim=stats_file=-")
    if run_psnr:
        filters.append("[0:v][1:v]psnr=stats_file=-")

    if filters:
        lavfi = ";".join(filters) if len(filters) > 1 else filters[0]
        args = [
            "ffmpeg", "-y",
            "-i", str(dist_path),
            "-i", str(ref_path),
            "-lavfi", lavfi,
            "-f", "null", "-",
        ]
        rc, log = run_ffmpeg_sync(args)

        if run_ssim:
            m = re.search(r"SSIM Mean Y:\s*([\d.]+)", log)
            results["ssim"] = float(m.group(1)) if m else None

        if run_psnr:
            m = re.search(r"average:([\d.]+)", log)
            results["psnr"] = float(m.group(1)) if m else None

    ref_path.unlink(missing_ok=True)
    dist_path.unlink(missing_ok=True)

    return JSONResponse(results)


def _parse_vmaf_from_log(log: str) -> float | None:
    m = re.search(r"VMAF score:\s*([\d.]+)", log)
    return float(m.group(1)) if m else None
