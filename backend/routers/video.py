import uuid
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from services.ffmpeg_service import (
    build_mp4_args, build_gif_args, run_ffmpeg_sync, run_ffmpeg_with_progress
)

router = APIRouter()
TEMP = Path("temp")


def _save_upload(file: UploadFile) -> Path:
    suffix = Path(file.filename or "input").suffix or ".mp4"
    path = TEMP / f"{uuid.uuid4()}{suffix}"
    path.write_bytes(file.file.read())
    return path


@router.post("/process")
async def process_video(
    file:         UploadFile = File(...),
    trim_start:   float = Form(0),
    trim_end:     float = Form(0),
    width:        int   = Form(1920),
    height:       int   = Form(1080),
    rotation:     int   = Form(0),
    bitrate:      int   = Form(4000),
    fps:          int   = Form(30),
    bufsize:      int   = Form(8192),
    profile:      str   = Form("baseline"),
    level:        str   = Form("4.0"),
    keep_audio:   bool  = Form(True),
    h_parts:      int   = Form(1),
    v_parts:      int   = Form(1),
    part_col:     int   = Form(0),
    part_row:     int   = Form(0),
):
    input_path = _save_upload(file)

    config: dict = {
        "trim_start":    trim_start,
        "trim_duration": (trim_end - trim_start) if trim_end > trim_start else None,
        "width":         width,
        "height":        height,
        "rotation":      rotation,
        "bitrate":       bitrate,
        "fps":           fps,
        "bufsize":       bufsize,
        "profile":       profile,
        "level":         level,
        "keep_audio":    keep_audio,
    }

    if h_parts > 1 or v_parts > 1:
        crop_w = width // h_parts
        crop_h = height // v_parts
        config["crop"] = {
            "w": crop_w,
            "h": crop_h,
            "x": part_col * crop_w,
            "y": part_row * crop_h,
        }

    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    args = build_mp4_args(str(input_path), str(output_path), config)

    async def stream():
        async for event in run_ffmpeg_with_progress(args):
            if event["type"] == "progress":
                yield {"data": f'{event["value"]}'}
            elif event["type"] == "done":
                if event["returncode"] == 0:
                    yield {"data": f'DONE:/files/{output_path.name}'}
                else:
                    yield {"data": f'ERROR:{event["log"]}'}
        input_path.unlink(missing_ok=True)

    return EventSourceResponse(stream())


@router.post("/to-gif")
async def to_gif(
    file:        UploadFile = File(...),
    trim_start:  float = Form(0),
    trim_end:    float = Form(0),
    width:       int   = Form(1920),
    height:      int   = Form(1080),
    rotation:    int   = Form(0),
    fps:         int   = Form(30),
    gif_quality: str   = Form("medium"),
    h_parts:     int   = Form(1),
    v_parts:     int   = Form(1),
    part_col:    int   = Form(0),
    part_row:    int   = Form(0),
):
    input_path = _save_upload(file)
    uid = uuid.uuid4()
    palette_path = TEMP / f"{uid}_palette.png"
    output_path  = TEMP / f"{uid}.gif"

    config: dict = {
        "trim_start":    trim_start,
        "trim_duration": (trim_end - trim_start) if trim_end > trim_start else None,
        "width":  width,
        "height": height,
        "rotation": rotation,
        "fps":      fps,
        "gif_quality": gif_quality,
    }

    if h_parts > 1 or v_parts > 1:
        crop_w = width // h_parts
        crop_h = height // v_parts
        config["crop"] = {
            "w": crop_w, "h": crop_h,
            "x": part_col * crop_w,
            "y": part_row * crop_h,
        }

    pass1, pass2 = build_gif_args(
        str(input_path), str(palette_path), str(output_path), config
    )

    rc1, log1 = run_ffmpeg_sync(pass1)
    if rc1 != 0:
        input_path.unlink(missing_ok=True)
        return JSONResponse({"error": "GIF palette pass failed", "log": log1}, status_code=500)

    rc2, log2 = run_ffmpeg_sync(pass2)
    input_path.unlink(missing_ok=True)
    palette_path.unlink(missing_ok=True)

    if rc2 != 0:
        return JSONResponse({"error": "GIF render pass failed", "log": log2}, status_code=500)

    return {"url": f"/files/{output_path.name}"}
