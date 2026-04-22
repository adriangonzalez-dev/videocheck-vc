import uuid
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from services.ffmpeg_service import build_encode_args, run_ffmpeg_with_progress, run_ffmpeg_sync
from services import image_service

router = APIRouter()
TEMP = Path("temp")


def _save(file: UploadFile) -> Path:
    suffix = Path(file.filename or "f").suffix or ".mp4"
    p = TEMP / f"{uuid.uuid4()}{suffix}"
    p.write_bytes(file.file.read())
    return p


@router.post("/video-text")
async def watermark_video_text(
    file:       UploadFile = File(...),
    text:       str   = Form("VideoCheck"),
    position:   str   = Form("bottom-right"),
    opacity:    float = Form(0.7),
    font_size:  int   = Form(36),
    color:      str   = Form("white"),
    bitrate:    int   = Form(4000),
    fps:        int   = Form(30),
    bufsize:    int   = Form(8192),
    profile:    str   = Form("baseline"),
    level:      str   = Form("4.0"),
    keep_audio: bool  = Form(True),
):
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.mp4"
    config   = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    pos_map = {
        "top-left":     f"x=20:y=20",
        "top-right":    f"x=w-tw-20:y=20",
        "bottom-left":  f"x=20:y=h-th-20",
        "bottom-right": f"x=w-tw-20:y=h-th-20",
        "center":       f"x=(w-tw)/2:y=(h-th)/2",
    }
    pos = pos_map.get(position, pos_map["bottom-right"])
    text_safe = text.replace("'", "\\'").replace(":", "\\:")
    # Normalize color to 0xRRGGBB — FFmpeg drawtext needs 0x prefix for hex colors.
    hex_color = color.lstrip("#")
    if len(hex_color) == 6 and all(c in "0123456789abcdefABCDEF" for c in hex_color):
        ffmpeg_color = f"0x{hex_color}"
    else:
        ffmpeg_color = hex_color  # named color (white, black…) — pass as-is
    vf = (
        f"drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:"
        f"text='{text_safe}':fontsize={font_size}:fontcolor={ffmpeg_color}@{opacity:.2f}:"
        f"{pos},format=yuv420p"
    )

    args = ["ffmpeg", "-y", "-i", str(in_path), "-vf", vf] + build_encode_args(config)
    args += ["-c:a", "copy"] if keep_audio else ["-an"]
    args.append(str(out_path))

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                in_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{out_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


@router.post("/video-image")
async def watermark_video_image(
    file:       UploadFile = File(...),
    wm_image:   UploadFile = File(...),
    position:   str   = Form("bottom-right"),
    opacity:    float = Form(0.7),
    scale:      float = Form(0.15),
    bitrate:    int   = Form(4000),
    fps:        int   = Form(30),
    bufsize:    int   = Form(8192),
    profile:    str   = Form("baseline"),
    level:      str   = Form("4.0"),
    keep_audio: bool  = Form(True),
):
    in_path  = _save(file)
    wm_path  = _save(wm_image)
    out_path = TEMP / f"{uuid.uuid4()}.mp4"
    config   = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    pos_expr = {
        "top-left":     "x=20:y=20",
        "top-right":    "x=main_w-overlay_w-20:y=20",
        "bottom-left":  "x=20:y=main_h-overlay_h-20",
        "bottom-right": "x=main_w-overlay_w-20:y=main_h-overlay_h-20",
        "center":       "x=(main_w-overlay_w)/2:y=(main_h-overlay_h)/2",
    }.get(position, "x=main_w-overlay_w-20:y=main_h-overlay_h-20")

    a = int(opacity * 255)
    filter_complex = (
        f"[1:v]format=rgba,colorchannelmixer=aa={opacity}[wm];"
        f"[0:v][wm]overlay={pos_expr},format=yuv420p[out]"
    )

    args = [
        "ffmpeg", "-y",
        "-i", str(in_path),
        "-i", str(wm_path),
        "-filter_complex", filter_complex,
        "-map", "[out]",
    ] + build_encode_args(config)
    args += ["-map", "0:a", "-c:a", "copy"] if keep_audio else ["-an"]
    args.append(str(out_path))

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                in_path.unlink(missing_ok=True)
                wm_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{out_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


@router.post("/image-text")
async def watermark_image_text(
    file:      UploadFile = File(...),
    text:      str   = Form("VideoCheck"),
    position:  str   = Form("bottom-right"),
    opacity:   float = Form(0.7),
    font_size: int   = Form(36),
    color:     str   = Form("#ffffff"),
):
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.jpg"
    image_service.add_text_watermark(
        str(in_path), str(out_path), text, position, opacity, font_size, color
    )
    in_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}


@router.post("/image-logo")
async def watermark_image_logo(
    file:     UploadFile = File(...),
    logo:     UploadFile = File(...),
    position: str   = Form("bottom-right"),
    opacity:  float = Form(0.7),
    scale:    float = Form(0.2),
):
    in_path  = _save(file)
    wm_path  = _save(logo)
    out_path = TEMP / f"{uuid.uuid4()}.jpg"
    image_service.add_image_watermark(
        str(in_path), str(wm_path), str(out_path), position, opacity, scale
    )
    in_path.unlink(missing_ok=True)
    wm_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}
