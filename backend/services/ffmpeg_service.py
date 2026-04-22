"""
FFmpeg service — presets match VideoLab exactly.

CRF table:
  >= 8000 kbps → 18
  >= 4000 kbps → 23
  >= 2000 kbps → 28
  <  2000 kbps → 32

Filter order (VideoLab spec):
  1. crop (grid)
  2. transpose (rotation)
  3. scale=W:H:flags=fast_bilinear
  4. format=yuv420p

Codec: libx264, -preset ultrafast, -tune fastdecode, -threads 0, -pix_fmt yuv420p
"""

import asyncio
import re
import subprocess
from pathlib import Path
from typing import AsyncGenerator, Optional


def bitrate_to_crf(bitrate_kbps: int) -> int:
    if bitrate_kbps >= 8000:
        return 18
    if bitrate_kbps >= 4000:
        return 23
    if bitrate_kbps >= 2000:
        return 28
    return 32


def build_video_filters(config: dict) -> list[str]:
    filters: list[str] = []

    # 1. Crop
    crop = config.get("crop")
    if crop:
        filters.append(f"crop={crop['w']}:{crop['h']}:{crop['x']}:{crop['y']}")

    # 2. Rotation  (VideoLab mapping: 90L=transpose=2, 90R=transpose=1, 180=two transposes)
    rotation = config.get("rotation", 0)
    if rotation == 90:
        filters.append("transpose=2")
    elif rotation == 270 or rotation == -90:
        filters.append("transpose=1")
    elif rotation == 180:
        filters.append("transpose=1,transpose=1")

    # 3. Scale
    w = config.get("width", 1920)
    h = config.get("height", 1080)
    filters.append(f"scale={w}:{h}:flags=fast_bilinear")

    # 4. Format
    filters.append("format=yuv420p")

    return filters


def build_encode_args(config: dict) -> list[str]:
    crf     = bitrate_to_crf(config.get("bitrate", 4000))
    profile = config.get("profile", "baseline")
    level   = config.get("level", "4.0")
    fps     = config.get("fps", 30)
    bufsize = config.get("bufsize", 8192)

    return [
        "-c:v",    "libx264",
        "-preset", "ultrafast",
        "-tune",   "fastdecode",
        "-profile:v", profile,
        "-level",  str(level),
        "-crf",    str(crf),
        "-r",      str(fps),
        "-bufsize", f"{bufsize}k",
        "-threads", "0",
        "-pix_fmt", "yuv420p",
    ]


def build_mp4_args(input_path: str, output_path: str, config: dict) -> list[str]:
    args = ["ffmpeg", "-y"]

    trim_start = config.get("trim_start", 0)
    if trim_start and trim_start > 0:
        args += ["-ss", str(trim_start)]

    args += ["-i", input_path]

    trim_duration = config.get("trim_duration")
    if trim_duration:
        args += ["-t", str(trim_duration)]

    filters = build_video_filters(config)
    args += ["-vf", ",".join(filters)]
    args += build_encode_args(config)

    if config.get("keep_audio", True):
        args += ["-c:a", "copy"]
    else:
        args += ["-an"]

    args.append(output_path)
    return args


def build_gif_args(input_path: str, palette_path: str, output_path: str, config: dict) -> tuple[list[str], list[str]]:
    """Returns (pass1_args, pass2_args) for two-pass GIF (VideoLab spec)."""
    trim_start    = config.get("trim_start", 0)
    trim_duration = config.get("trim_duration")

    quality = config.get("gif_quality", "medium")
    if quality == "high":
        max_colors = 256
        dither     = "bayer:bayer_scale=5"
    elif quality == "low":
        max_colors = 64
        dither     = "none"
    else:
        max_colors = 128
        dither     = "bayer:bayer_scale=3"

    w       = config.get("width", 1920) // 2
    h       = config.get("height", 1080) // 2
    gif_fps = min(15, config.get("fps", 30))

    base_filters: list[str] = []
    crop = config.get("crop")
    if crop:
        base_filters.append(f"crop={crop['w']}:{crop['h']}:{crop['x']}:{crop['y']}")

    rotation = config.get("rotation", 0)
    if rotation == 90:
        base_filters.append("transpose=2")
    elif rotation == 270 or rotation == -90:
        base_filters.append("transpose=1")
    elif rotation == 180:
        base_filters.append("transpose=1,transpose=1")

    base_filters.append(f"scale={w}:{h}:flags=fast_bilinear")
    base_filters.append(f"fps={gif_fps}")
    base = ",".join(base_filters)

    def common_input():
        a = ["ffmpeg", "-y"]
        if trim_start and trim_start > 0:
            a += ["-ss", str(trim_start)]
        a += ["-i", input_path]
        if trim_duration:
            a += ["-t", str(trim_duration)]
        return a

    pass1 = common_input() + [
        "-vf", f"{base},palettegen=max_colors={max_colors}:reserve_transparent=0",
        palette_path,
    ]

    pass2 = common_input() + [
        "-i", palette_path,
        "-lavfi", f"{base}[v];[v][1:v]paletteuse=dither={dither}",
        output_path,
    ]

    return pass1, pass2


def parse_duration(stderr_line: str) -> Optional[float]:
    m = re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", stderr_line)
    if m:
        h, mn, s = int(m.group(1)), int(m.group(2)), float(m.group(3))
        return h * 3600 + mn * 60 + s
    return None


def parse_time(stderr_line: str) -> Optional[float]:
    m = re.search(r"time=\s*(\d+):(\d+):([\d.]+)", stderr_line)
    if m:
        h, mn, s = int(m.group(1)), int(m.group(2)), float(m.group(3))
        return h * 3600 + mn * 60 + s
    return None


async def run_ffmpeg_with_progress(args: list[str]) -> AsyncGenerator[dict, None]:
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.PIPE,
    )

    total: Optional[float] = None
    log_lines: list[str] = []
    buf = ""

    assert proc.stderr is not None

    # FFmpeg writes progress with \r, not \n — read chunks and split on both.
    while True:
        chunk = await proc.stderr.read(4096)
        if not chunk:
            break

        buf += chunk.decode("utf-8", errors="replace")
        parts = re.split(r"[\r\n]+", buf)
        buf = parts[-1]  # keep incomplete fragment

        for line in parts[:-1]:
            line = line.strip()
            if not line:
                continue
            log_lines.append(line)

            if total is None:
                t = parse_duration(line)
                if t:
                    total = t

            current = parse_time(line)
            if current is not None and total and total > 0:
                progress = min(current / total, 1.0)
                yield {"type": "progress", "value": round(progress * 100, 1)}

    await proc.wait()
    yield {
        "type": "done",
        "returncode": proc.returncode,
        "log": "\n".join(log_lines[-50:]),
    }


def run_ffmpeg_sync(args: list[str]) -> tuple[int, str]:
    result = subprocess.run(args, capture_output=True, text=True)
    return result.returncode, result.stderr
