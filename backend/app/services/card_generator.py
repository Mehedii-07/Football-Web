import io
import json
import math
from pathlib import Path
import random
import secrets
from typing import Optional
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from PIL.PngImagePlugin import PngInfo
from reportlab.lib.pagesizes import A5
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.player import Player, PlayerCard
from app.services.media_store import load_media_bytes, save_media_bytes


CATEGORY_TO_TEMPLATE = {
    "CATEGORY_A": "GOLD",
    "CATEGORY_B": "SILVER",
    "CATEGORY_C": "BRONZE",
    "CATEGORY_D": "SPECIAL_DARK",
    "SPECIAL": "LEGENDARY",
}

CARD_DESIGN_TAG = "celestial_v2"

TIER_PALETTES = {
    "GOLD": {
        "sky_top": (8, 12, 38),
        "sky_mid": (20, 28, 82),
        "sky_bot": (34, 24, 92),
        "nebula_a": (109, 40, 217),
        "nebula_b": (56, 189, 248),
        "metal_hi": (254, 243, 199),
        "metal_mid": (212, 165, 68),
        "metal_lo": (118, 76, 20),
        "wing_top": (20, 32, 92),
        "wing_bot": (10, 14, 44),
        "wing_glow": (147, 197, 253),
        "channel": (48, 34, 112),
        "accent": (253, 224, 71),
        "text_main": (255, 252, 240),
        "text_sub": (253, 230, 138),
        "badge_bg": (10, 14, 42),
        "gem_color": (168, 85, 247),
        "label": "CATEGORY A • GOLD ELITE",
    },
    "SILVER": {
        "sky_top": (10, 18, 42),
        "sky_mid": (24, 44, 92),
        "sky_bot": (22, 34, 68),
        "nebula_a": (56, 189, 248),
        "nebula_b": (129, 140, 248),
        "metal_hi": (248, 250, 252),
        "metal_mid": (168, 184, 206),
        "metal_lo": (78, 92, 118),
        "wing_top": (24, 48, 102),
        "wing_bot": (12, 22, 54),
        "wing_glow": (186, 230, 253),
        "channel": (38, 56, 110),
        "accent": (226, 232, 240),
        "text_main": (248, 250, 252),
        "text_sub": (186, 230, 253),
        "badge_bg": (12, 20, 46),
        "gem_color": (56, 189, 248),
        "label": "CATEGORY B • SILVER PRO",
    },
    "BRONZE": {
        "sky_top": (18, 14, 34),
        "sky_mid": (46, 28, 62),
        "sky_bot": (54, 28, 32),
        "nebula_a": (217, 119, 6),
        "nebula_b": (124, 58, 237),
        "metal_hi": (254, 226, 198),
        "metal_mid": (202, 128, 74),
        "metal_lo": (102, 52, 24),
        "wing_top": (48, 28, 68),
        "wing_bot": (20, 14, 36),
        "wing_glow": (253, 186, 116),
        "channel": (68, 36, 62),
        "accent": (253, 186, 116),
        "text_main": (255, 246, 236),
        "text_sub": (254, 215, 170),
        "badge_bg": (24, 15, 34),
        "gem_color": (245, 158, 11),
        "label": "CATEGORY C • BRONZE",
    },
    "SPECIAL_DARK": {
        "sky_top": (6, 12, 28),
        "sky_mid": (14, 34, 62),
        "sky_bot": (10, 24, 48),
        "nebula_a": (16, 185, 129),
        "nebula_b": (59, 130, 246),
        "metal_hi": (224, 242, 254),
        "metal_mid": (186, 154, 86),
        "metal_lo": (68, 56, 36),
        "wing_top": (12, 42, 74),
        "wing_bot": (6, 16, 36),
        "wing_glow": (110, 231, 183),
        "channel": (16, 52, 72),
        "accent": (52, 211, 153),
        "text_main": (240, 253, 244),
        "text_sub": (110, 231, 183),
        "badge_bg": (8, 18, 38),
        "gem_color": (16, 185, 129),
        "label": "CATEGORY D • TACTICAL DARK",
    },
    "LEGENDARY": {
        "sky_top": (10, 10, 38),
        "sky_mid": (32, 22, 86),
        "sky_bot": (52, 20, 98),
        "nebula_a": (192, 38, 211),
        "nebula_b": (99, 102, 241),
        "metal_hi": (255, 248, 214),
        "metal_mid": (226, 174, 72),
        "metal_lo": (122, 74, 22),
        "wing_top": (28, 32, 104),
        "wing_bot": (12, 12, 48),
        "wing_glow": (196, 181, 253),
        "channel": (68, 32, 132),
        "accent": (251, 191, 36),
        "text_main": (255, 252, 242),
        "text_sub": (233, 213, 255),
        "badge_bg": (16, 10, 44),
        "gem_color": (217, 70, 239),
        "label": "SPECIAL • CELESTIAL ICON",
    },
}


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _format_currency(val: float) -> str:
    if val >= 1_000_000:
        return f"${val / 1_000_000:.2f}M"
    if val >= 1_000:
        return f"${val / 1_000:.0f}K"
    return f"${val:,.0f}"


def _lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def _draw_sparkle(draw: ImageDraw.ImageDraw, cx: int, cy: int, size: int, color: tuple[int, int, int, int]) -> None:
    pts = [
        (cx, cy - size),
        (cx + max(1, size // 5), cy - max(1, size // 5)),
        (cx + size, cy),
        (cx + max(1, size // 5), cy + max(1, size // 5)),
        (cx, cy + size),
        (cx - max(1, size // 5), cy + max(1, size // 5)),
        (cx - size, cy),
        (cx - max(1, size // 5), cy - max(1, size // 5)),
    ]
    draw.polygon(pts, fill=color)


def _draw_wing_fins(canvas: Image.Image, w: int, h: int, pal: dict) -> None:
    """Draw symmetric stepped celestial wing fins flaring from upper left & right."""
    wing_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(wing_layer)

    def side_wings(mirror: bool) -> None:
        def x(px: int) -> int:
            return w - px if mirror else px

        # Outer wing blade
        outer = [
            (x(34), 210),
            (x(118), 182),
            (x(118), 535),
            (x(62), 510),
            (x(34), 255),
        ]
        # Inner taller wing blade
        inner = [
            (x(54), 140),
            (x(122), 116),
            (x(122), 565),
            (x(72), 540),
            (x(54), 182),
        ]

        # Fill blades with indigo gradient strips
        for poly, x_start, x_end, y_top, y_bot in (
            (outer, min(x(34), x(118)), max(x(34), x(118)), 180, 535),
            (inner, min(x(54), x(122)), max(x(54), x(122)), 115, 565),
        ):
            m = Image.new("L", (w, h), 0)
            ImageDraw.Draw(m).polygon(poly, fill=255)
            grad = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            gd = ImageDraw.Draw(grad)
            for yy in range(y_top, y_bot):
                t = (yy - y_top) / max(1, (y_bot - y_top))
                c = _lerp_color(pal["wing_top"], pal["wing_bot"], t) + (245,)
                gd.line([(x_start, yy), (x_end, yy)], fill=c)
            # Subtle vertical star streaks inside wing
            for sx in (x(46), x(68), x(86)):
                gd.line([(sx, y_top + 28), (sx, y_bot - 45)], fill=(*pal["metal_hi"], 95), width=2)
            wing_layer.paste(grad, (0, 0), m)

        # Glowing outer trim along stepped blades
        draw.line([(x(34), 255), (x(34), 210), (x(60), 202)], fill=(*pal["wing_glow"], 235), width=3)
        draw.line([(x(54), 210), (x(54), 140), (x(118), 118)], fill=(*pal["wing_glow"], 240), width=4)
        draw.line([(x(58), 146), (x(58), 520)], fill=(*pal["metal_mid"], 190), width=2)
        _draw_sparkle(draw, x(46), 275, 7, (*pal["metal_hi"], 220))
        _draw_sparkle(draw, x(69), 205, 8, (*pal["metal_hi"], 230))
        _draw_sparkle(draw, x(72), 340, 6, (*pal["wing_glow"], 200))

    side_wings(False)
    side_wings(True)
    canvas.alpha_composite(wing_layer)


def _draw_laurel_wreaths(canvas: Image.Image, w: int, h: int, pal: dict) -> None:
    """Draw twin 3D embossed metallic laurel wreaths sweeping up from bottom hex gem."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    def draw_leaf(cx: float, cy: float, angle_deg: float, length: float, width: float) -> None:
        rad = math.radians(angle_deg)
        ca, sa = math.cos(rad), math.sin(rad)

        def rot(lx: float, ly: float) -> tuple[float, float]:
            return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca)

        tip = rot(length, 0)
        base = rot(0, 0)
        top_edge = [base, rot(length * 0.35, -width * 0.55), rot(length * 0.72, -width * 0.38), tip]
        bot_edge = [base, rot(length * 0.35, width * 0.55), rot(length * 0.72, width * 0.38), tip]

        draw.polygon(top_edge + [base], fill=(*pal["metal_hi"], 250))
        draw.polygon(bot_edge + [base], fill=(*pal["metal_mid"], 250))
        draw.polygon(
            [base, rot(length * 0.35, -width * 0.55), rot(length * 0.72, -width * 0.38), tip, rot(length * 0.72, width * 0.38), rot(length * 0.35, width * 0.55)],
            outline=(*pal["metal_lo"], 235),
            width=2,
        )
        draw.line([base, tip], fill=(*pal["metal_lo"], 180), width=1)

    steps = 12
    for side in (-1, 1):
        stem_pts = []
        for i in range(steps + 1):
            t = i / steps
            # Cubic bezier sweeping from bottom center outwards & up the side
            p0 = (w / 2 + side * 44, 962)
            p1 = (w / 2 + side * 235, 964)
            p2 = (w / 2 + side * 316, 860)
            p3 = (w / 2 + side * 312, 575)
            bx = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t ** 2 * p2[0] + t ** 3 * p3[0]
            by = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t ** 2 * p2[1] + t ** 3 * p3[1]
            stem_pts.append((bx, by))

        draw.line(stem_pts, fill=(*pal["metal_lo"], 235), width=6)
        draw.line(stem_pts, fill=(*pal["metal_mid"], 245), width=3)

        for i in range(1, steps + 1):
            x0, y0 = stem_pts[i - 1]
            x1, y1 = stem_pts[i]
            tangent = math.degrees(math.atan2(y1 - y0, x1 - x0))
            leaf_len = 46 if 2 <= i <= 10 else 36
            leaf_w = 18 if 2 <= i <= 10 else 14
            # Paired leaves alternating inward & outward along the stem
            draw_leaf(x1, y1, tangent - 34, leaf_len, leaf_w)
            draw_leaf(x1, y1, tangent + 34, leaf_len, leaf_w)

    canvas.alpha_composite(layer)


def _draw_hex_medallion(canvas: Image.Image, cx: int, cy: int, radius: int, pal: dict, jersey_no: int) -> None:
    """Draw the signature bottom-center faceted hexagonal crest gem."""
    layer = Image.new("RGBA", (canvas.width, canvas.height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    def hex_pts(r: float) -> list[tuple[float, float]]:
        return [
            (cx + r * math.cos(math.radians(90 + k * 60)), cy - r * math.sin(math.radians(90 + k * 60)))
            for k in range(6)
        ]

    outer = hex_pts(radius)
    mid = hex_pts(radius - 6)
    inner = hex_pts(radius - 13)

    # Metallic outer bezel
    draw.polygon(outer, fill=(*pal["metal_lo"], 255), outline=(*pal["metal_hi"], 255), width=3)
    draw.polygon(mid, fill=(*pal["metal_mid"], 255), outline=(*pal["metal_lo"], 255), width=2)
    draw.polygon(inner, fill=(28, 32, 42, 255), outline=(*pal["metal_hi"], 210), width=2)

    # Crystal facet triangles inside hexagon (mimicking the faceted gem at bottom center)
    top_l, top_r = inner[5], inner[1]
    apex_top = inner[0]
    bot_l, bot_r = inner[4], inner[2]
    apex_bot = inner[3]
    draw.polygon([apex_top, top_l, top_r], fill=(64, 70, 86, 255))
    draw.polygon([top_l, top_r, apex_bot], fill=(42, 46, 58, 255))
    draw.polygon([top_l, bot_l, apex_bot], fill=(24, 28, 36, 255))
    draw.polygon([top_r, bot_r, apex_bot], fill=(32, 36, 48, 255))
    draw.line([top_l, top_r, apex_bot, top_l], fill=(*pal["metal_mid"], 165), width=2)

    # Crisp jersey number seal inside the gem
    draw.text((cx, cy - 2), f"#{jersey_no}", font=_load_font(22, bold=True), fill=(*pal["metal_hi"], 245), anchor="mm")
    canvas.alpha_composite(layer)


def _draw_top_crest_glyph(draw: ImageDraw.ImageDraw, cx: int, cy: int, pal: dict) -> None:
    """Draw a glowing celestial star-crown glyph centered in the top arch."""
    _draw_sparkle(draw, cx, cy, 18, (*pal["gem_color"], 245))
    _draw_sparkle(draw, cx, cy, 11, (255, 255, 255, 245))
    draw.arc((cx - 22, cy - 16, cx + 22, cy + 16), start=200, end=340, fill=(*pal["wing_glow"], 230), width=2)


def _draw_celestial_card(player: Player, tier: str, out_png: Path, db: Optional[Session] = None) -> None:
    w, h = 750, 1050
    pal = TIER_PALETTES.get(tier, TIER_PALETTES["GOLD"])
    cx = w // 2

    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    # 1. Outer stepped side wings behind frame
    _draw_wing_fins(canvas, w, h, pal)

    # 2. Main arched crest shield polygons (top shoulder bevel + subtle crest apex)
    outer_frame = [
        (88, 78),
        (118, 48),
        (256, 48),
        (cx, 24),
        (w - 256, 48),
        (w - 118, 48),
        (w - 88, 78),
        (w - 88, 862),
        (w - 144, 932),
        (cx, 968),
        (144, 932),
        (88, 862),
    ]
    channel_frame = [
        (100, 88),
        (126, 62),
        (260, 62),
        (cx, 38),
        (w - 260, 62),
        (w - 126, 62),
        (w - 100, 88),
        (w - 100, 854),
        (w - 150, 918),
        (cx, 952),
        (150, 918),
        (100, 854),
    ]
    inner_canvas_poly = [
        (114, 100),
        (136, 80),
        (268, 80),
        (cx, 56),
        (w - 268, 80),
        (w - 136, 80),
        (w - 114, 100),
        (w - 114, 844),
        (w - 160, 902),
        (cx, 932),
        (160, 902),
        (114, 844),
    ]

    # Outer metallic bevel + recessed royal channel
    frame_draw = ImageDraw.Draw(canvas)
    frame_draw.polygon(outer_frame, fill=(*pal["metal_mid"], 255), outline=(*pal["metal_hi"], 255), width=4)
    frame_draw.polygon(channel_frame, fill=(*pal["channel"], 255), outline=(*pal["metal_lo"], 255), width=3)

    # 3. Starry Nebula + Constellation + Flowing White Marble Drape clipped to inner canvas
    inner_mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(inner_mask).polygon(inner_canvas_poly, fill=255)

    interior = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    idraw = ImageDraw.Draw(interior)
    for y in range(54, 936):
        t = (y - 54) / 882.0
        if t < 0.52:
            c = _lerp_color(pal["sky_top"], pal["sky_mid"], t / 0.52)
        else:
            c = _lerp_color(pal["sky_mid"], pal["sky_bot"], (t - 0.52) / 0.48)
        idraw.line([(114, y), (w - 114, y)], fill=c + (255,))

    # Multi-layered nebula clouds + Milky Way diagonal glow
    nebula = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    nd = ImageDraw.Draw(nebula)
    nd.ellipse((120, 90, 580, 480), fill=(*pal["nebula_a"], 90))
    nd.ellipse((240, 190, 680, 590), fill=(*pal["nebula_b"], 80))
    nd.ellipse((110, 350, 540, 720), fill=(*pal["nebula_a"], 70))
    nd.polygon([(114, 580), (636, 160), (636, 360), (114, 710)], fill=(*pal["wing_glow"], 34))
    nebula = nebula.filter(ImageFilter.GaussianBlur(radius=46))
    interior.alpha_composite(nebula)

    # Constellation lines & twinkling stars (deterministic seed per player)
    idraw = ImageDraw.Draw(interior)
    rng = random.Random(player.player_code or player.full_name)
    constellation_pts = [
        (162, 230), (222, 198), (288, 230), (345, 185), (425, 228),
        (515, 178), (572, 248), (495, 315), (382, 348), (268, 318),
    ]
    for i in range(len(constellation_pts) - 1):
        idraw.line([constellation_pts[i], constellation_pts[i + 1]], fill=(*pal["wing_glow"], 95), width=2)
    for px, py in constellation_pts:
        idraw.ellipse((px - 3, py - 3, px + 3, py + 3), fill=(255, 255, 255, 215))

    for _ in range(95):
        sx = rng.randint(120, w - 120)
        sy = rng.randint(76, 660)
        sr = rng.choice([1, 1, 2, 2, 3])
        alpha = rng.randint(130, 250)
        idraw.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=(255, 255, 255, alpha))
    for sx, sy, sz in [(165, 145, 9), (595, 165, 10), (555, 405, 8), (195, 455, 7), (465, 125, 7), (260, 495, 6)]:
        _draw_sparkle(idraw, sx, sy, sz, (*pal["metal_hi"], 230))

    # Diagonal golden light sweep across sky
    sweep = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sweep)
    sd.line([(120, 610), (632, 310)], fill=(*pal["metal_hi"], 95), width=5)
    sd.line([(120, 655), (636, 425)], fill=(*pal["metal_mid"], 110), width=3)
    sweep = sweep.filter(ImageFilter.GaussianBlur(radius=2))
    interior.alpha_composite(sweep)

    # Flowing white-gold veined marble silk drape sweeping across lower third
    drape_poly = [
        (114, 615),
        (215, 668),
        (345, 686),
        (465, 618),
        (560, 528),
        (638, 488),
        (638, 936),
        (114, 936),
    ]
    drape_mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(drape_mask).polygon(drape_poly, fill=255)
    drape = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dd = ImageDraw.Draw(drape)
    for y in range(488, 936):
        t = (y - 488) / 448.0
        base_c = _lerp_color((248, 249, 253), (186, 198, 220), t)
        dd.line([(114, y), (w - 114, y)], fill=base_c + (252,))
    # Silk fabric diagonal fold shading & golden marble veins
    dd.polygon([(114, 650), (345, 745), (638, 565), (638, 622), (345, 798), (114, 698)], fill=(154, 168, 196, 130))
    dd.polygon([(160, 770), (435, 860), (638, 705), (638, 755), (435, 902), (160, 815)], fill=(144, 158, 188, 120))
    dd.line([(116, 617), (225, 671), (350, 687), (475, 616), (636, 490)], fill=(*pal["metal_hi"], 235), width=4)
    dd.line([(116, 621), (225, 675), (350, 691), (475, 620), (636, 494)], fill=(*pal["metal_mid"], 210), width=2)
    dd.line([(125, 725), (330, 795), (545, 675), (632, 605)], fill=(*pal["metal_mid"], 130), width=2)
    interior.paste(drape, (0, 0), drape_mask)

    canvas.paste(interior, (0, 0), inner_mask)

    # 3. Crisp double gold-and-white inner border around sky+marble canvas
    d = ImageDraw.Draw(canvas)
    d.polygon(inner_canvas_poly, outline=(*pal["metal_hi"], 245), width=3)
    _draw_top_crest_glyph(d, cx, 92, pal)
    d.text((cx, 120), pal["label"], font=_load_font(14, bold=True), fill=(*pal["text_sub"], 240), anchor="mm")

    # 4. Alpha-composited translucent glass panels (let stars & nebula glow through!)
    glass = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glass)

    # Left OVR / POS translucent cosmic glass badge
    gd.rounded_rectangle((134, 148, 246, 378), radius=24, fill=(*pal["badge_bg"], 150), outline=(*pal["metal_hi"], 210), width=2)

    # Center-Right Portrait Frame (circular celestial medallion or rounded portrait window)
    photo_box = (278, 142, 602, 466)
    pw_box = photo_box[2] - photo_box[0]
    ph_box = photo_box[3] - photo_box[1]
    photo_loaded = False
    if player.photo_url:
        loaded_img = None
        if db is not None:
            media_loaded = load_media_bytes(db, player.photo_url)
            if media_loaded:
                try:
                    loaded_img = Image.open(io.BytesIO(media_loaded[0])).convert("RGBA")
                except Exception:
                    loaded_img = None
        if loaded_img is None:
            local_rel = player.photo_url.lstrip("/")
            for cand in (settings.STORAGE_DIR.parent / local_rel, settings.uploads_dir / Path(player.photo_url).name):
                if cand.exists() and cand.is_file():
                    try:
                        loaded_img = Image.open(cand).convert("RGBA")
                        break
                    except Exception:
                        pass
        if loaded_img is not None:
            try:
                p_img = ImageOps.fit(loaded_img, (pw_box, ph_box), method=Image.Resampling.LANCZOS)
                p_mask = Image.new("L", (pw_box, ph_box), 0)
                ImageDraw.Draw(p_mask).rounded_rectangle((0, 0, pw_box, ph_box), radius=42, fill=255)
                canvas.paste(p_img, (photo_box[0], photo_box[1]), p_mask)
                gd.rounded_rectangle(photo_box, radius=42, outline=(*pal["metal_hi"], 250), width=5)
                gd.rounded_rectangle((photo_box[0] + 6, photo_box[1] + 6, photo_box[2] - 6, photo_box[3] - 6), radius=37, outline=(*pal["wing_glow"], 175), width=2)
                photo_loaded = True
            except Exception:
                pass

    if not photo_loaded:
        # Open celestial monogram crest directly over the starry constellation sky (no opaque box!)
        pcx, pcy = (photo_box[0] + photo_box[2]) // 2, (photo_box[1] + photo_box[3]) // 2
        gd.ellipse((pcx - 126, pcy - 126, pcx + 126, pcy + 126), fill=(*pal["badge_bg"], 95), outline=(*pal["metal_hi"], 235), width=4)
        gd.ellipse((pcx - 114, pcy - 114, pcx + 114, pcy + 114), outline=(*pal["wing_glow"], 180), width=2)
        gd.ellipse((pcx - 94, pcy - 94, pcx + 94, pcy + 94), fill=(*pal["channel"], 120), outline=(*pal["metal_mid"], 210), width=2)

    # Ornate Royal Nameplate Banner
    banner = [(134, 488), (w - 134, 488), (w - 122, 520), (w - 134, 552), (134, 552), (122, 520)]
    gd.polygon(banner, fill=(*pal["badge_bg"], 225), outline=(*pal["metal_hi"], 250), width=3)

    # Compact 6-Attribute Frosted Royal Bar (leaves sweeping marble drape prominently visible below!)
    gd.rounded_rectangle((150, 566, w - 150, 688), radius=18, fill=(*pal["badge_bg"], 208), outline=(*pal["metal_mid"], 225), width=2)
    gd.line([(cx, 580), (cx, 674)], fill=(*pal["metal_mid"], 155), width=2)

    # Compact Price & Team Pill
    gd.rounded_rectangle((182, 702, w - 182, 780), radius=16, fill=(*pal["badge_bg"], 214), outline=(*pal["metal_hi"], 205), width=2)

    canvas.alpha_composite(glass)

    # 5. Crisp Foreground Typography
    d = ImageDraw.Draw(canvas)
    f_ovr = _load_font(82, bold=True)
    f_pos = _load_font(33, bold=True)
    f_sub = _load_font(19, bold=True)

    d.text((190, 198), str(player.overall_rating), font=f_ovr, fill=(*pal["text_main"], 255), anchor="mm")
    d.text((190, 260), player.position, font=f_pos, fill=(*pal["accent"], 255), anchor="mm")
    d.line([(152, 286), (228, 286)], fill=(*pal["metal_mid"], 220), width=2)
    d.text((190, 314), f"#{player.jersey_number}", font=f_sub, fill=(*pal["text_main"], 250), anchor="mm")
    d.text((190, 344), (player.nationality or "INTL")[:10].upper(), font=_load_font(14, bold=True), fill=(*pal["text_sub"], 240), anchor="mm")

    if not photo_loaded:
        pcx, pcy = (photo_box[0] + photo_box[2]) // 2, (photo_box[1] + photo_box[3]) // 2
        initials = "".join([part[0] for part in player.full_name.split()[:2]]).upper() or "FA"
        d.text((pcx + 3, pcy + 3), initials, font=_load_font(88, bold=True), fill=(*pal["metal_lo"], 240), anchor="mm")
        d.text((pcx, pcy), initials, font=_load_font(88, bold=True), fill=(*pal["metal_hi"], 255), anchor="mm")
        d.text((pcx, pcy + 144), "BD UNITED ARENA", font=_load_font(15, bold=True), fill=(*pal["text_sub"], 230), anchor="mm")

    display_name = player.full_name.upper()
    if len(display_name) > 20:
        display_name = display_name[:19] + "…"
    d.text((cx, 520), display_name, font=_load_font(35, bold=True), fill=(*pal["text_main"], 255), anchor="mm")

    stats = [
        ("PAC", player.pace),
        ("SHO", player.shooting),
        ("PAS", player.passing),
        ("DRI", player.dribbling),
        ("DEF", player.defending),
        ("PHY", player.physical),
    ]
    f_stat_val = _load_font(27, bold=True)
    f_stat_lbl = _load_font(16, bold=True)
    for idx, (lbl, val) in enumerate(stats):
        col = 0 if idx < 3 else 1
        row = idx % 3
        x_base = 196 if col == 0 else 425
        y_base = 590 + row * 37
        d.text((x_base, y_base), str(val), font=f_stat_val, fill=(*pal["text_main"], 255), anchor="lm")
        d.text((x_base + 52, y_base + 1), lbl, font=f_stat_lbl, fill=(*pal["accent"], 255), anchor="lm")

    price_label = f"SOLD: {_format_currency(float(player.sold_price))}" if player.sold_price else f"BASE: {_format_currency(float(player.base_price))}"
    team_label = player.current_team.name.upper() if player.current_team else "AUCTION POOL"
    d.text((cx, 725), f"{player.player_code}  •  {price_label}", font=_load_font(18, bold=True), fill=(*pal["accent"], 255), anchor="mm")
    d.text((cx, 756), team_label[:26], font=_load_font(17, bold=True), fill=(*pal["text_main"], 255), anchor="mm")

    # 6. Sweeping 3D Golden Laurel Wreaths + Bottom Hexagonal Crystal Medallion
    _draw_laurel_wreaths(canvas, w, h, pal)
    _draw_hex_medallion(canvas, cx, 944, 58, pal, player.jersey_number)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    png_meta = PngInfo()
    png_meta.add_text(
        "bd_united_card",
        json.dumps(
            {
                "full_name": player.full_name,
                "position": player.position,
                "category": player.category,
                "overall_rating": int(player.overall_rating),
                "base_price": float(player.base_price),
                "jersey_number": int(player.jersey_number),
                "nationality": player.nationality,
                "pace": int(player.pace),
                "shooting": int(player.shooting),
                "passing": int(player.passing),
                "dribbling": int(player.dribbling),
                "defending": int(player.defending),
                "physical": int(player.physical),
            }
        ),
    )
    canvas.save(out_png, format="PNG", pnginfo=png_meta)


def _generate_card_pdf(png_path: Path, pdf_path: Path, player: Player, tier: str) -> None:
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    c = pdf_canvas.Canvas(str(pdf_path), pagesize=A5)
    pw, ph = A5
    c.setFillColorRGB(0.03, 0.05, 0.12)
    c.rect(0, 0, pw, ph, fill=1, stroke=0)

    margin = 24
    img_w = pw - 2 * margin
    with Image.open(png_path) as im:
        iw, ih = im.size
    aspect = (ih / max(1, iw))
    img_h = min(ph - 60, img_w * aspect)
    img_w_fit = img_h / max(0.2, aspect)
    x_pos = (pw - img_w_fit) / 2
    y_pos = (ph - img_h) / 2
    c.drawImage(ImageReader(str(png_path)), x_pos, y_pos, width=img_w_fit, height=img_h, mask="auto")
    c.setFillColorRGB(0.88, 0.92, 0.98)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(pw / 2, 14, f"BD United Arena Official Player Card • {player.player_code} • {tier}")
    c.save()


def generate_player_card(db: Session, player: Player) -> PlayerCard:
    tier = CATEGORY_TO_TEMPLATE.get(player.category, "GOLD")
    latest = db.query(PlayerCard).filter(PlayerCard.player_id == player.id, PlayerCard.is_latest.is_(True)).first()
    next_version = (latest.card_version + 1) if latest else 1

    if latest:
        db.query(PlayerCard).filter(PlayerCard.player_id == player.id, PlayerCard.is_latest.is_(True)).update({"is_latest": False})

    file_stem = f"{player.player_code}_v{next_version}_{CARD_DESIGN_TAG}_{secrets.token_hex(4)}"
    png_path = settings.cards_dir / f"{file_stem}.png"
    pdf_path = settings.cards_dir / f"{file_stem}.pdf"

    custom_saved = False
    if getattr(player, "custom_card_url", None):
        loaded = load_media_bytes(db, player.custom_card_url)
        if loaded:
            try:
                custom_img = Image.open(io.BytesIO(loaded[0])).convert("RGBA")
                png_path.parent.mkdir(parents=True, exist_ok=True)
                custom_img.save(png_path, format="PNG")
                custom_saved = True
            except Exception:
                custom_saved = False

    if not custom_saved:
        _draw_celestial_card(player, tier, png_path, db=db)

    _generate_card_pdf(png_path, pdf_path, player, tier)

    png_url = save_media_bytes(db, f"cards/{png_path.name}", png_path.read_bytes(), "image/png")
    pdf_url = save_media_bytes(db, f"cards/{pdf_path.name}", pdf_path.read_bytes(), "application/pdf")

    card = PlayerCard(
        player_id=player.id,
        template_tier=tier,
        png_url=png_url,
        pdf_url=pdf_url,
        card_version=next_version,
        share_token=secrets.token_urlsafe(16),
        is_latest=True,
    )
    db.add(card)
    db.flush()
    return card
