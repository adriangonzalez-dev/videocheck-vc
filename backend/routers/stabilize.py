import uuid
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from services.ffmpeg_service import build_encode_args, run_ffmpeg_with_progress, run_ffmpeg_sync

router = APIRouter()
TEMP = Path("temp")


@router.post("/process")
async def stabilize_video(
    file:       UploadFile = File(...),
    shakiness:  int   = Form(5),
    smoothing:  int   = Form(10),
    zoom:       float = Form(0),
    bitrate:    int   = Form(4000),
    fps:        int   = Form(30),
    bufsize:    int   = Form(8192),
    profile:    str   = Form("baseline"),
    level:      str   = Form("4.0"),
    keep_audio: bool  = Form(True),
):
    suffix  = Path(file.filename or "input").suffix or ".mp4"
    uid     = uuid.uuid4()
    in_path = TEMP / f"{uid}_in{suffix}"
    trf_path = TEMP / f"{uid}.trf"
    out_path = TEMP / f"{uid}_stable.mp4"
    in_path.write_bytes(file.file.read())

    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    # Pass 1: analysis
    pass1 = [
        "ffmpeg", "-y",
        "-i", str(in_path),
        "-vf", f"vidstabdetect=shakiness={shakiness}:accuracy=15:result={trf_path}",
        "-f", "null", "-",
    ]
    rc, log = run_ffmpeg_sync(pass1)
    if rc != 0:
        in_path.unlink(missing_ok=True)
        return JSONResponse({"error": "Stabilization analysis failed", "log": log}, status_code=500)

    # Pass 2: apply
    vf = (
        f"vidstabtransform=input={trf_path}:smoothing={smoothing}:"
        f"crop=black:zoom={zoom}:interpol=bicubic,"
        f"unsharp=5:5:0.8:3:3:0.4,"
        f"format=yuv420p"
    )
    pass2 = [
        "ffmpeg", "-y",
        "-i", str(in_path),
        "-vf", vf,
    ] + build_encode_args(config)

    if keep_audio:
        pass2 += ["-c:a", "copy"]
    else:
        pass2 += ["-an"]

    pass2.append(str(out_path))

    async def stream():
        async for ev in run_ffmpeg_with_progress(pass2):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                in_path.unlink(missing_ok=True)
                trf_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{out_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())
