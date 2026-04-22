import uuid
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form

from services import image_service

router = APIRouter()
TEMP = Path("temp")


def _save(file: UploadFile) -> Path:
    suffix = Path(file.filename or "img").suffix or ".png"
    p = TEMP / f"{uuid.uuid4()}{suffix}"
    p.write_bytes(file.file.read())
    return p


@router.post("/crop")
async def crop_image(
    file: UploadFile = File(...),
    x:    int = Form(0),
    y:    int = Form(0),
    w:    int = Form(512),
    h:    int = Form(512),
):
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.png"
    image_service.crop_image(str(in_path), str(out_path), x, y, w, h)
    in_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}


@router.post("/add-border")
async def add_border(
    file:      UploadFile = File(...),
    border_px: int = Form(8),
    color:     str = Form("#ffffff"),
):
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.png"
    image_service.add_border(str(in_path), str(out_path), border_px, color)
    in_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}


@router.post("/resize")
async def resize_sticker(
    file: UploadFile = File(...),
    size: int = Form(512),
):
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.png"
    image_service.resize_for_sticker(str(in_path), str(out_path), size)
    in_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}


@router.post("/export-webp")
async def export_webp(
    file: UploadFile = File(...),
    size: int = Form(512),
):
    from PIL import Image
    in_path  = _save(file)
    out_path = TEMP / f"{uuid.uuid4()}.webp"
    img = Image.open(str(in_path)).convert("RGBA")
    img.thumbnail((size, size), Image.LANCZOS)
    canvas_size = (size, size)
    canvas = Image.new("RGBA", canvas_size, (0, 0, 0, 0))
    offset = ((size - img.width) // 2, (size - img.height) // 2)
    canvas.paste(img, offset, img)
    canvas.save(str(out_path), "WEBP", lossless=True)
    in_path.unlink(missing_ok=True)
    return {"url": f"/files/{out_path.name}"}
