from pathlib import Path
import secrets
from typing import Optional
from PIL import Image, ImageDraw, ImageFont, ImageOps
from reportlab.lib.pagesizes import A5
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.player import Player, PlayerCard


CATEGORY_TO_TEMPLATE = {
    "CATEGORY_A": "GOLD",
    "CATEGORY_B": "SILVER",
    "CATEGORY_C": "BRONZE",
    "CATEGORY_D": "SPECIAL_DARK",
    "SPECIAL": "LEGENDARY",
}

TIER_PALETTES = {
    "GOLD": {
        "bg_top": (48, 36, 12),
        "bg_mid": (196, 152, 54),
        "bg_bot": (84, 60, 16),
        "border": (253, 224, 71),
        "accent": (250, 204, 21),
        "text_main": (255, 250, 230),
        "text_sub": (254, 240, 138),
        "badge_bg": (24, 20, 10),
        "label": "CATEGORY A • GOLD ELITE",
    },
    "SILVER": {
        "bg_top": (30, 41, 59),
        "bg_mid": (148, 163, 184),
        "bg_bot": (51, 65, 85),
        "border": (226, 232, 240),
        "accent": (203, 213, 225),
        "text_main": (248, 250, 252),
        "text_sub": (203, 213, 225),
        "badge_bg": (15, 23, 42),
        "label": "CATEGORY B • SILVER PRO",
    },
    "BRONZE": {
        "bg_top": (44, 26, 16),
        "bg_mid": (166, 104, 62),
        "bg_bot": (68, 38, 22),
        "border": (217, 149, 98),
        "accent": (234, 179, 128),
        "text_main": (255, 244, 232),
        "text_sub": (253, 186, 116),
        "badge_bg": (32, 18, 10),
        "label": "CATEGORY C • BRONZE",
    },
    "SPECIAL_DARK": {
        "bg_top": (10, 14, 26),
        "bg_mid": (22, 34, 58),
        "bg_bot": (8, 18, 32),
        "border": (16, 185, 129),
        "accent": (52, 211, 153),
        "text_main": (240, 253, 244),
        "text_sub": (110, 231, 183),
        "badge_bg": (6, 24, 30),
        "label": "CATEGORY D • TACTICAL DARK",
    },
    "LEGENDARY": {
        "bg_top": (22, 10, 44),
        "bg_mid": (79, 38, 130),
        "bg_bot": (15, 23, 42),
        "border": (245, 158, 11),
        "accent": (251, 191, 36),
        "text_main": (255, 251, 235),
        "text_sub": (233, 213, 255),
        "badge_bg": (28, 12, 52),
        "label": "SPECIAL • LEGENDARY ICON",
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


def _draw_shield_card(player: Player, tier: str, out_png: Path) -> None:
    w, h = 750, 1050
    pal = TIER_PALETTES.get(tier, TIER_PALETTES["SPECIAL_DARK"])

    img = Image.new("RGBA", (w, h), (6, 10, 20, 255))
    draw = ImageDraw.Draw(img)

    # Shield polygon coordinates
    shield = [
        (70, 50),
        (w - 70, 50),
        (w - 40, 110),
        (w - 40, 760),
        (w // 2, 1005),
        (40, 760),
        (40, 110),
    ]

    # Gradient fill inside bounding box masked to shield
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).polygon(shield, fill=255)

    grad = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(grad)
    for y in range(h):
        t = y / h
        if t < 0.48:
            k = t / 0.48
            c = tuple(int(pal["bg_top"][i] * (1 - k) + pal["bg_mid"][i] * k) for i in range(3)) + (255,)
        else:
            k = (t - 0.48) / 0.52
            c = tuple(int(pal["bg_mid"][i] * (1 - k) + pal["bg_bot"][i] * k) for i in range(3)) + (255,)
        g_draw.line([(0, y), (w, y)], fill=c)

    # Subtle diagonal stadium light rays
    for offset in range(-200, w + 200, 90):
        g_draw.polygon(
            [(offset, 0), (offset + 35, 0), (offset + 280, h), (offset + 245, h)],
            fill=(255, 255, 255, 16),
        )

    img.paste(grad, (0, 0), mask)
    draw = ImageDraw.Draw(img)

    # Outer and inner metallic shield border
    draw.polygon(shield, outline=pal["border"], width=8)
    inner_shield = [
        (86, 70),
        (w - 86, 70),
        (w - 60, 122),
        (w - 60, 750),
        (w // 2, 982),
        (60, 750),
        (60, 122),
    ]
    draw.polygon(inner_shield, outline=(*pal["accent"], 170), width=2)

    # Header tier pill
    f_pill = _load_font(20, bold=True)
    f_ovr = _load_font(96, bold=True)
    f_pos = _load_font(42, bold=True)
    f_name = _load_font(44, bold=True)
    f_sub = _load_font(24, bold=True)
    f_stat_val = _load_font(36, bold=True)
    f_stat_lbl = _load_font(20, bold=False)
    f_meta = _load_font(22, bold=True)

    # Tier label at top center
    pill_box = (170, 78, w - 170, 114)
    draw.rounded_rectangle(pill_box, radius=18, fill=(*pal["badge_bg"], 220), outline=pal["border"], width=2)
    draw.text((w // 2, 96), pal["label"], font=f_pill, fill=pal["text_sub"], anchor="mm")

    # Rating & Position column (left side)
    draw.text((155, 200), str(player.overall_rating), font=f_ovr, fill=pal["text_main"], anchor="mm")
    draw.text((155, 272), player.position, font=f_pos, fill=pal["accent"], anchor="mm")
    draw.line([(105, 305), (205, 305)], fill=pal["border"], width=2)
    draw.text((155, 336), f"#{player.jersey_number}", font=f_sub, fill=pal["text_main"], anchor="mm")
    draw.text((155, 372), player.nationality[:12].upper(), font=_load_font(19, bold=True), fill=pal["text_sub"], anchor="mm")

    # Player photo / stylized portrait frame
    photo_box = (240, 140, 650, 540)
    photo_loaded = False
    if player.photo_url:
        local_rel = player.photo_url.lstrip("/")
        candidates = [
            settings.STORAGE_DIR.parent / local_rel,
            settings.uploads_dir / Path(player.photo_url).name,
        ]
        for cand in candidates:
            if cand.exists() and cand.is_file():
                try:
                    p_img = Image.open(cand).convert("RGBA")
                    p_img = ImageOps.fit(p_img, (400, 400), method=Image.Resampling.LANCZOS)
                    circle_mask = Image.new("L", (400, 400), 0)
                    ImageDraw.Draw(circle_mask).rounded_rectangle((0, 0, 400, 400), radius=36, fill=255)
                    img.paste(p_img, (245, 140), circle_mask)
                    draw.rounded_rectangle((245, 140, 645, 540), radius=36, outline=pal["border"], width=4)
                    photo_loaded = True
                    break
                except Exception:
                    pass

    if not photo_loaded:
        # Crisp athletic vector avatar silhouette
        draw.rounded_rectangle(photo_box, radius=36, fill=(*pal["badge_bg"], 210), outline=pal["border"], width=3)
        cx, cy = 445, 300
        draw.ellipse((cx - 65, cy - 85, cx + 65, cy + 45), fill=pal["accent"])
        draw.pieslice((cx - 125, cy + 50, cx + 125, cy + 235), start=180, end=360, fill=pal["accent"])
        initials = "".join([part[0] for part in player.full_name.split()[:2]]).upper()
        draw.text((cx, cy - 20), initials, font=_load_font(56, bold=True), fill=pal["badge_bg"], anchor="mm")

    # Nameplate banner
    draw.rectangle((70, 560, w - 70, 634), fill=(*pal["badge_bg"], 235))
    draw.line([(70, 560), (w - 70, 560)], fill=pal["border"], width=3)
    draw.line([(70, 634), (w - 70, 634)], fill=pal["border"], width=3)
    display_name = player.full_name.upper()
    if len(display_name) > 20:
        display_name = display_name[:19] + "…"
    draw.text((w // 2, 597), display_name, font=f_name, fill=pal["text_main"], anchor="mm")

    # 6 Core Attributes Grid (3 left, 3 right)
    stats = [
        ("PAC", player.pace),
        ("SHO", player.shooting),
        ("PAS", player.passing),
        ("DRI", player.dribbling),
        ("DEF", player.defending),
        ("PHY", player.physical),
    ]
    draw.line([(w // 2, 654), (w // 2, 815)], fill=(*pal["border"], 140), width=2)
    for idx, (lbl, val) in enumerate(stats):
        col = 0 if idx < 3 else 1
        row = idx % 3
        x_base = 175 if col == 0 else 445
        y_base = 678 + row * 54
        draw.text((x_base, y_base), str(val), font=f_stat_val, fill=pal["text_main"], anchor="lm")
        draw.text((x_base + 70, y_base + 2), lbl, font=f_stat_lbl, fill=pal["text_sub"], anchor="lm")

    # Footer: Player ID, Base / Sold Price, and Team badge
    draw.line([(120, 836), (w - 120, 836)], fill=pal["border"], width=2)
    price_label = f"SOLD: {_format_currency(float(player.sold_price))}" if player.sold_price else f"BASE: {_format_currency(float(player.base_price))}"
    team_label = player.current_team.name.upper() if player.current_team else "AUCTION POOL"
    draw.text((w // 2, 868), f"{player.player_code}  •  {price_label}", font=f_meta, fill=pal["accent"], anchor="mm")
    draw.text((w // 2, 904), team_label, font=_load_font(20, bold=True), fill=pal["text_main"], anchor="mm")
    draw.text((w // 2, 944), "FOOTBALL ARENA", font=_load_font(15, bold=True), fill=pal["text_sub"], anchor="mm")

    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_png, format="PNG", quality=95)


def _generate_card_pdf(png_path: Path, pdf_path: Path, player: Player, tier: str) -> None:
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    c = pdf_canvas.Canvas(str(pdf_path), pagesize=A5)
    pw, ph = A5
    c.setFillColorRGB(0.03, 0.05, 0.1)
    c.rect(0, 0, pw, ph, fill=1, stroke=0)

    margin = 24
    img_w = pw - 2 * margin
    img_h = img_w * (1050 / 750)
    y_pos = (ph - img_h) / 2
    c.drawImage(ImageReader(str(png_path)), margin, y_pos, width=img_w, height=img_h, mask="auto")
    c.setFillColorRGB(0.85, 0.9, 0.95)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(pw / 2, 14, f"Football Arena Official Player Card • {player.player_code} • {tier}")
    c.save()


def generate_player_card(db: Session, player: Player) -> PlayerCard:
    tier = CATEGORY_TO_TEMPLATE.get(player.category, "SPECIAL_DARK")
    latest = db.query(PlayerCard).filter(PlayerCard.player_id == player.id, PlayerCard.is_latest.is_(True)).first()
    next_version = (latest.card_version + 1) if latest else 1

    if latest:
        db.query(PlayerCard).filter(PlayerCard.player_id == player.id, PlayerCard.is_latest.is_(True)).update({"is_latest": False})

    file_stem = f"{player.player_code}_v{next_version}_{secrets.token_hex(4)}"
    png_path = settings.cards_dir / f"{file_stem}.png"
    pdf_path = settings.cards_dir / f"{file_stem}.pdf"

    _draw_shield_card(player, tier, png_path)
    _generate_card_pdf(png_path, pdf_path, player, tier)

    card = PlayerCard(
        player_id=player.id,
        template_tier=tier,
        png_url=f"/storage/cards/{png_path.name}",
        pdf_url=f"/storage/cards/{pdf_path.name}",
        card_version=next_version,
        share_token=secrets.token_urlsafe(16),
        is_latest=True,
    )
    db.add(card)
    db.flush()
    return card
