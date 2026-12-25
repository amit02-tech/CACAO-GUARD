from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent / "assets"
OUT_DIR.mkdir(parents=True, exist_ok=True)

DEEP_GREEN = (18, 53, 36, 255)      # #123524
MID_GREEN = (31, 110, 67, 255)      # #1F6E43
LEAF_GREEN = (74, 222, 128, 255)    # #4ADE80
HARVEST_GOLD = (251, 191, 36, 255)  # #FBBF24
CREAM = (240, 253, 244, 255)        # #F0FDF4


def draw_emblem(draw: ImageDraw.ImageDraw, cx: float, cy: float, s: float):
    # Subtle gold outer halo ring
    r = s * 0.43
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=HARVEST_GOLD, width=max(2, int(s * 0.028)))

    # Shield silhouette
    shield = [
        (cx, cy - s * 0.34),
        (cx + s * 0.27, cy - s * 0.23),
        (cx + s * 0.24, cy + s * 0.06),
        (cx, cy + s * 0.33),
        (cx - s * 0.24, cy + s * 0.06),
        (cx - s * 0.27, cy - s * 0.23),
    ]
    draw.polygon(shield, fill=MID_GREEN, outline=HARVEST_GOLD, width=max(2, int(s * 0.018)))

    # Stylized leaf inside shield
    leaf_bbox = (cx - s * 0.14, cy - s * 0.20, cx + s * 0.14, cy + s * 0.18)
    draw.pieslice(leaf_bbox, start=200, end=340, fill=LEAF_GREEN)
    leaf_points = [
        (cx, cy - s * 0.20),
        (cx + s * 0.13, cy - s * 0.06),
        (cx + s * 0.11, cy + s * 0.09),
        (cx, cy + s * 0.19),
        (cx - s * 0.11, cy + s * 0.09),
        (cx - s * 0.13, cy - s * 0.06),
    ]
    draw.polygon(leaf_points, fill=LEAF_GREEN)

    # Leaf midrib vein
    vein_w = max(2, int(s * 0.016))
    draw.line((cx, cy - s * 0.16, cx, cy + s * 0.19), fill=DEEP_GREEN, width=vein_w)
    draw.line((cx, cy - s * 0.04, cx + s * 0.075, cy - s * 0.10), fill=DEEP_GREEN, width=max(1, vein_w - 2))
    draw.line((cx, cy + s * 0.03, cx - s * 0.075, cy - s * 0.03), fill=DEEP_GREEN, width=max(1, vein_w - 2))
    draw.line((cx, cy + s * 0.09, cx + s * 0.065, cy + s * 0.03), fill=DEEP_GREEN, width=max(1, vein_w - 2))

    # Small harvest gold coin badge at bottom-right of shield
    cr = s * 0.075
    ccx, ccy = cx + s * 0.20, cy + s * 0.20
    draw.ellipse((ccx - cr, ccy - cr, ccx + cr, ccy + cr), fill=HARVEST_GOLD, outline=DEEP_GREEN, width=max(2, int(s * 0.015)))
    ir = cr * 0.45
    draw.ellipse((ccx - ir, ccy - ir, ccx + ir, ccy + ir), fill=CREAM)


def make_canvas(size: int, bg_rgba: tuple, emblem_scale: float) -> Image.Image:
    supersample = 2
    hi = size * supersample
    img = Image.new("RGBA", (hi, hi), bg_rgba)
    draw = ImageDraw.Draw(img)
    draw_emblem(draw, hi / 2, hi / 2, hi * emblem_scale)
    return img.resize((size, size), Image.Resampling.LANCZOS)


# App icon (opaque square)
make_canvas(1024, DEEP_GREEN, 0.88).convert("RGB").save(OUT_DIR / "icon.png")
# Android adaptive foreground (safe zone ~66%)
make_canvas(1024, (0, 0, 0, 0), 0.62).save(OUT_DIR / "adaptive-icon.png")
# Splash emblem (transparent background; app.json fills #123524)
make_canvas(1024, (0, 0, 0, 0), 0.56).save(OUT_DIR / "splash-icon.png")
# Web favicon
make_canvas(64, DEEP_GREEN, 0.90).convert("RGB").save(OUT_DIR / "favicon.png")

print(f"Generated Cacao Guard assets in {OUT_DIR}")