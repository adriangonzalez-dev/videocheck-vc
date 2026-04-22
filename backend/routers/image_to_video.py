import uuid
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from services.ffmpeg_service import (
    build_encode_args, bitrate_to_crf, run_ffmpeg_with_progress, run_ffmpeg_sync
)

router = APIRouter()
TEMP = Path("temp")


def _save_upload(file: UploadFile) -> Path:
    suffix = Path(file.filename or "img").suffix or ".jpg"
    path = TEMP / f"{uuid.uuid4()}{suffix}"
    path.write_bytes(file.file.read())
    return path


def _base_video_flags(config: dict) -> list[str]:
    return build_encode_args(config) + ["-an"]


# ── Static image → MP4 ────────────────────────────────────────────────────────

@router.post("/static")
async def static_image_to_video(
    file:     UploadFile = File(...),
    duration: float = Form(5.0),
    width:    int   = Form(1920),
    height:   int   = Form(1080),
    bitrate:  int   = Form(4000),
    fps:      int   = Form(30),
    bufsize:  int   = Form(8192),
    profile:  str   = Form("baseline"),
    level:    str   = Form("4.0"),
):
    img_path    = _save_upload(file)
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    config      = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    args = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(img_path),
        "-vf", f"scale={width}:{height}:flags=fast_bilinear,format=yuv420p",
        "-t", str(duration),
    ] + _base_video_flags(config) + [str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                img_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


# ── Ken Burns effect ──────────────────────────────────────────────────────────

@router.post("/ken-burns")
async def ken_burns(
    file:      UploadFile = File(...),
    duration:  float = Form(8.0),
    width:     int   = Form(1920),
    height:    int   = Form(1080),
    zoom_from: float = Form(1.0),
    zoom_to:   float = Form(1.3),
    pan_x:     float = Form(0.0),
    pan_y:     float = Form(0.0),
    bitrate:   int   = Form(4000),
    fps:       int   = Form(30),
    bufsize:   int   = Form(8192),
    profile:   str   = Form("baseline"),
    level:     str   = Form("4.0"),
):
    img_path    = _save_upload(file)
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    total_frames = int(duration * fps)
    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    zoom_expr  = f"'if(lte(on,1),{zoom_from},{zoom_from}+({zoom_to}-{zoom_from})*on/{total_frames})'"
    x_expr     = f"'(iw-iw/zoom)/2+{pan_x}*iw/2'"
    y_expr     = f"'(ih-ih/zoom)/2+{pan_y}*ih/2'"
    vf = (
        f"scale={width*2}:{height*2}:flags=fast_bilinear,"
        f"zoompan=z={zoom_expr}:x={x_expr}:y={y_expr}:d={total_frames}:s={width}x{height}:fps={fps},"
        f"format=yuv420p"
    )

    args = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(img_path),
        "-vf", vf, "-t", str(duration),
    ] + _base_video_flags(config) + [str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                img_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


# ── Breathing / pulse zoom ────────────────────────────────────────────────────

@router.post("/breathing")
async def breathing(
    file:      UploadFile = File(...),
    duration:  float = Form(6.0),
    width:     int   = Form(1920),
    height:    int   = Form(1080),
    zoom_min:  float = Form(1.0),
    zoom_max:  float = Form(1.08),
    cycles:    float = Form(2.0),
    bitrate:   int   = Form(4000),
    fps:       int   = Form(30),
    bufsize:   int   = Form(8192),
    profile:   str   = Form("baseline"),
    level:     str   = Form("4.0"),
):
    img_path    = _save_upload(file)
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    total_frames = int(duration * fps)
    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    z_mid  = (zoom_min + zoom_max) / 2
    z_amp  = (zoom_max - zoom_min) / 2
    period = total_frames / cycles
    zoom_expr = f"'{z_mid}+{z_amp}*sin(2*3.14159*on/{period})'"
    vf = (
        f"scale={width*2}:{height*2}:flags=fast_bilinear,"
        f"zoompan=z={zoom_expr}:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d={total_frames}:s={width}x{height}:fps={fps},"
        f"format=yuv420p"
    )

    args = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(img_path),
        "-vf", vf, "-t", str(duration),
    ] + _base_video_flags(config) + [str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                img_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


# ── Slideshow ─────────────────────────────────────────────────────────────────

@router.post("/slideshow")
async def slideshow(
    files:          list[UploadFile] = File(...),
    slide_duration: float = Form(3.0),
    transition:     float = Form(0.5),
    width:          int   = Form(1920),
    height:         int   = Form(1080),
    bitrate:        int   = Form(4000),
    fps:            int   = Form(30),
    bufsize:        int   = Form(8192),
    profile:        str   = Form("baseline"),
    level:          str   = Form("4.0"),
):
    paths = [_save_upload(f) for f in files]
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)
    n = len(paths)

    input_args: list[str] = []
    for p in paths:
        input_args += ["-loop", "1", "-t", str(slide_duration + transition), "-i", str(p)]

    filter_parts: list[str] = []
    for i in range(n):
        filter_parts.append(
            f"[{i}:v]scale={width}:{height}:flags=fast_bilinear,format=yuv420p,setsar=1[v{i}];"
        )

    xfade_chain = "[v0]"
    offset = slide_duration
    for i in range(1, n):
        out = f"xf{i}" if i < n - 1 else "vout"
        filter_parts.append(
            f"{xfade_chain}[v{i}]xfade=transition=fade:duration={transition}:offset={offset}[{out}];"
        )
        xfade_chain = f"[{out}]"
        offset += slide_duration

    full_filter = "".join(filter_parts).rstrip(";")

    args = ["ffmpeg", "-y"] + input_args + [
        "-filter_complex", full_filter,
        "-map", "[vout]",
    ] + build_encode_args(config) + ["-an", str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                for p in paths:
                    p.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


# ── Image + audio → video ──────────────────────────────────────────────────────

@router.post("/with-audio")
async def with_audio(
    image:   UploadFile = File(...),
    audio:   UploadFile = File(...),
    width:   int   = Form(1920),
    height:  int   = Form(1080),
    bitrate: int   = Form(4000),
    fps:     int   = Form(30),
    bufsize: int   = Form(8192),
    profile: str   = Form("baseline"),
    level:   str   = Form("4.0"),
):
    img_path    = _save_upload(image)
    audio_path  = _save_upload(audio)
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    args = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(img_path),
        "-i", str(audio_path),
        "-vf", f"scale={width}:{height}:flags=fast_bilinear,format=yuv420p",
        "-shortest",
    ] + build_encode_args(config) + ["-c:a", "aac", "-b:a", "192k", str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                img_path.unlink(missing_ok=True)
                audio_path.unlink(missing_ok=True)
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())


# ── Title card ────────────────────────────────────────────────────────────────

@router.post("/title-card")
async def title_card(
    duration:   float = Form(5.0),
    width:      int   = Form(1920),
    height:     int   = Form(1080),
    text:       str   = Form(""),
    font_size:  int   = Form(80),
    font_color: str   = Form("white"),
    bg_color:   str   = Form("black"),
    bitrate:    int   = Form(4000),
    fps:        int   = Form(30),
    bufsize:    int   = Form(8192),
    profile:    str   = Form("baseline"),
    level:      str   = Form("4.0"),
):
    output_path = TEMP / f"{uuid.uuid4()}.mp4"
    config = dict(bitrate=bitrate, fps=fps, bufsize=bufsize, profile=profile, level=level)

    text_safe = text.replace("'", "\\'").replace(":", "\\:")
    vf = (
        f"color=c={bg_color}:s={width}x{height}:r={fps},"
        f"drawtext=text='{text_safe}':fontsize={font_size}:fontcolor={font_color}:"
        f"x=(w-text_w)/2:y=(h-text_h)/2,"
        f"format=yuv420p"
    )

    args = [
        "ffmpeg", "-y",
        "-f", "lavfi",
        "-i", f"color=c={bg_color}:s={width}x{height}:r={fps}",
        "-vf", vf, "-t", str(duration),
    ] + build_encode_args(config) + ["-an", str(output_path)]

    async def stream():
        async for ev in run_ffmpeg_with_progress(args):
            if ev["type"] == "progress":
                yield {"data": str(ev["value"])}
            else:
                if ev["returncode"] == 0:
                    yield {"data": f"DONE:/files/{output_path.name}"}
                else:
                    yield {"data": f"ERROR:{ev['log']}"}

    return EventSourceResponse(stream())
