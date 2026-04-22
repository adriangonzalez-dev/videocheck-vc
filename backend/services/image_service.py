from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import io


def add_border(input_path: str, output_path: str, border_px: int, color: str) -> None:
    img = Image.open(input_path).convert("RGBA")
    w, h = img.size
    bordered = Image.new("RGBA", (w + border_px * 2, h + border_px * 2), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bordered)
    r, g, b = _hex_to_rgb(color)
    draw.rectangle([0, 0, bordered.width - 1, bordered.height - 1], fill=(r, g, b, 255))
    bordered.paste(img, (border_px, border_px), img)
    bordered.save(output_path)


def crop_image(input_path: str, output_path: str, x: int, y: int, w: int, h: int) -> None:
    img = Image.open(input_path).convert("RGBA")
    cropped = img.crop((x, y, x + w, y + h))
    cropped.save(output_path)


def resize_for_sticker(input_path: str, output_path: str, size: int = 512) -> None:
    img = Image.open(input_path).convert("RGBA")
    img.thumbnail((size, size), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    offset = ((size - img.width) // 2, (size - img.height) // 2)
    canvas.paste(img, offset, img)
    canvas.save(output_path, "PNG")


def add_text_watermark(input_path: str, output_path: str, text: str,
                        position: str, opacity: float, font_size: int,
                        color: str) -> None:
    img = Image.open(input_path).convert("RGBA")
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", font_size)
    except Exception:
        font = ImageFont.load_default()

    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x, y = _calc_position(position, img.width, img.height, tw, th, padding=20)

    r, g, b = _hex_to_rgb(color)
    a = int(opacity * 255)
    draw.text((x, y), text, font=font, fill=(r, g, b, a))

    out = Image.alpha_composite(img, overlay)
    out.convert("RGB").save(output_path)


def add_image_watermark(base_path: str, wm_path: str, output_path: str,
                         position: str, opacity: float, scale: float) -> None:
    base = Image.open(base_path).convert("RGBA")
    wm = Image.open(wm_path).convert("RGBA")

    new_w = int(base.width * scale)
    new_h = int(wm.height * (new_w / wm.width))
    wm = wm.resize((new_w, new_h), Image.LANCZOS)

    r, g, b, a = wm.split()
    a = a.point(lambda p: int(p * opacity))
    wm.putalpha(a)

    x, y = _calc_position(position, base.width, base.height, new_w, new_h, padding=20)
    base.paste(wm, (x, y), wm)
    base.convert("RGB").save(output_path)


def _calc_position(position: str, bw: int, bh: int, ow: int, oh: int, padding: int) -> tuple[int, int]:
    positions = {
        "top-left":     (padding, padding),
        "top-right":    (bw - ow - padding, padding),
        "bottom-left":  (padding, bh - oh - padding),
        "bottom-right": (bw - ow - padding, bh - oh - padding),
        "center":       ((bw - ow) // 2, (bh - oh) // 2),
    }
    return positions.get(position, positions["bottom-right"])


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    hex_color = hex_color.lstrip("#")
    if len(hex_color) == 3:
        hex_color = "".join(c * 2 for c in hex_color)
    return int(hex_color[0:2], 16), int(hex_color[2:4], 16), int(hex_color[4:6], 16)
