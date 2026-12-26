import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from typing import Any, Optional
from PIL import Image, ImageStat

VALID_POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"]

CATEGORY_PRESETS: dict[str, dict[str, Any]] = {
    "SPECIAL": {
        "label": "Special • Legendary",
        "short": "Special",
        "default_rating": 92,
        "default_value": 1500000.0,
        "min_rating": 90,
        "max_rating": 99,
    },
    "CATEGORY_A": {
        "label": "Category A • Gold Elite",
        "short": "Category A",
        "default_rating": 88,
        "default_value": 500000.0,
        "min_rating": 85,
        "max_rating": 89,
    },
    "CATEGORY_B": {
        "label": "Category B • Silver Pro",
        "short": "Category B",
        "default_rating": 82,
        "default_value": 250000.0,
        "min_rating": 79,
        "max_rating": 84,
    },
    "CATEGORY_C": {
        "label": "Category C • Bronze",
        "short": "Category C",
        "default_rating": 76,
        "default_value": 120000.0,
        "min_rating": 73,
        "max_rating": 78,
    },
    "CATEGORY_D": {
        "label": "Category D • Tactical Dark",
        "short": "Category D",
        "default_rating": 72,
        "default_value": 75000.0,
        "min_rating": 40,
        "max_rating": 72,
    },
}


def category_from_rating(rating: int) -> str:
    if rating >= 91:
        return "SPECIAL"
    if rating >= 85:
        return "CATEGORY_A"
    if rating >= 79:
        return "CATEGORY_B"
    if rating >= 73:
        return "CATEGORY_C"
    return "CATEGORY_D"


def _find_tesseract_bin() -> Optional[str]:
    found = shutil.which("tesseract")
    if found:
        return found
    for cand in (
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ):
        if Path(cand).exists():
            return cand
    return None


def _try_ocr(image_bytes: bytes) -> str:
    tbin = _find_tesseract_bin()
    if not tbin:
        return ""
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
            tmp_path = tf.name
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        img.save(tmp_path, format="PNG")
        res = subprocess.run(
            [tbin, tmp_path, "stdout", "--psm", "6"],
            capture_output=True,
            text=True,
            timeout=6,
        )
        return res.stdout or ""
    except Exception:
        return ""
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except Exception:
                pass


def _extract_embedded_metadata(img: Image.Image) -> tuple[dict[str, Any], str]:
    parsed: dict[str, Any] = {}
    blobs: list[str] = []

    for k, v in (img.info or {}).items():
        if isinstance(v, bytes):
            try:
                v_str = v.decode("utf-8", errors="ignore")
            except Exception:
                v_str = ""
        else:
            v_str = str(v)
        if v_str:
            blobs.append(f"{k}: {v_str}")
            # Try JSON inside PNG tEXt / EXIF comments
            m = re.search(r"\{.*\}", v_str, re.DOTALL)
            if m:
                try:
                    obj = json.loads(m.group(0))
                    if isinstance(obj, dict):
                        parsed.update(obj)
                except Exception:
                    pass

    try:
        exif = img.getexif()
        for tag_id, val in exif.items():
            if isinstance(val, bytes):
                val_str = val.decode("utf-8", errors="ignore")
            else:
                val_str = str(val)
            if val_str:
                blobs.append(val_str)
    except Exception:
        pass

    return parsed, "\n".join(blobs)


def _infer_category_from_artwork(img: Image.Image) -> Optional[str]:
    """Inspects frame border & card tint colors to infer GOLD/SILVER/BRONZE/SPECIAL/DARK tier."""
    rgb = img.convert("RGB").resize((90, 120))
    w, h = rgb.size
    border_pixels = []
    for y in range(h):
        for x in range(w):
            if x < 14 or x >= w - 14 or y < 14 or y >= h - 14:
                border_pixels.append(rgb.getpixel((x, y)))

    if not border_pixels:
        return None

    r_avg = sum(p[0] for p in border_pixels) / len(border_pixels)
    g_avg = sum(p[1] for p in border_pixels) / len(border_pixels)
    b_avg = sum(p[2] for p in border_pixels) / len(border_pixels)

    # Check vibrant purple / magenta celestial presence across upper half
    upper_stat = ImageStat.Stat(rgb.crop((0, 0, w, h // 2)))
    ur, ug, ub = upper_stat.mean

    # Purple / cosmic celestial glow (high blue + red > green)
    if ub > ug + 18 and ur > ug + 5 and ub > 90:
        if r_avg > g_avg + 10 and r_avg > 110:
            return "SPECIAL"
    # Rich metallic gold frame (warm R & G high, low B)
    if r_avg > 135 and g_avg > 105 and (r_avg - b_avg) > 35 and r_avg >= g_avg:
        return "CATEGORY_A"
    # Warm copper / bronze
    if r_avg > 105 and (r_avg - g_avg) > 22 and (g_avg - b_avg) > 12:
        return "CATEGORY_C"
    # Bright neutral silver / ice blue
    if abs(r_avg - g_avg) < 18 and b_avg >= g_avg - 8 and (r_avg + g_avg + b_avg) / 3 > 125:
        return "CATEGORY_B"
    # Deep emerald / tactical dark
    if ug >= ur and ug >= 60 and (r_avg + g_avg + b_avg) / 3 < 95:
        return "CATEGORY_D"
    return None


def _parse_money(text: str) -> Optional[float]:
    # Matches "$1.5M", "1.25M", "500K", "$750,000", "250000"
    patterns = [
        r"(?:base\s*price|card\s*value|value|price|worth|bid)?\s*[:=\-]?\s*\$?\s*(\d+(?:\.\d+)?)\s*([mk])\b",
        r"\$\s*(\d{1,3}(?:,\d{3})+|\d{4,9})(?:\.\d+)?",
        r"(?:value|price|base)\s*[:=\-]?\s*(\d{4,9})\b",
    ]
    for idx, pat in enumerate(patterns):
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            raw_num = m.group(1).replace(",", "")
            try:
                val = float(raw_num)
            except ValueError:
                continue
            if idx == 0:
                unit = m.group(2).lower()
                val *= 1_000_000.0 if unit == "m" else 1_000.0
            if 1000 <= val <= 500_000_000:
                return round(val, 2)
    return None


def _parse_category_text(text: str) -> Optional[str]:
    norm = text.upper()
    if re.search(r"\b(SPECIAL|LEGENDARY|CELESTIAL|ICON)\b", norm):
        return "SPECIAL"
    if re.search(r"\b(CATEGORY[\s_\-]*A|CAT[\s_\-]*A|GOLD\s*ELITE|GOLD)\b", norm):
        return "CATEGORY_A"
    if re.search(r"\b(CATEGORY[\s_\-]*B|CAT[\s_\-]*B|SILVER\s*PRO|SILVER)\b", norm):
        return "CATEGORY_B"
    if re.search(r"\b(CATEGORY[\s_\-]*C|CAT[\s_\-]*C|BRONZE)\b", norm):
        return "CATEGORY_C"
    if re.search(r"\b(CATEGORY[\s_\-]*D|CAT[\s_\-]*D|TACTICAL\s*DARK|SPECIAL[\s_\-]*DARK|DARK)\b", norm):
        return "CATEGORY_D"
    return None


def _default_stats_for(position: str, ovr: int) -> dict[str, int]:
    pos = position.upper()
    base = max(40, min(99, ovr))
    if pos == "GK":
        return {"pace": max(35, base - 25), "shooting": max(35, base - 30), "passing": max(45, base - 10), "dribbling": max(40, base - 18), "defending": max(45, base - 12), "physical": min(99, base - 2)}
    if pos in {"CB", "LB", "RB", "CDM"}:
        return {"pace": min(99, base - 4), "shooting": max(40, base - 18), "passing": min(99, base - 5), "dribbling": min(99, base - 6), "defending": min(99, base + 2), "physical": min(99, base + 1)}
    if pos in {"ST", "LW", "RW", "CAM"}:
        return {"pace": min(99, base + 2), "shooting": min(99, base + 1), "passing": min(99, base - 3), "dribbling": min(99, base + 2), "defending": max(30, base - 34), "physical": max(45, base - 9)}
    return {"pace": min(99, base - 1), "shooting": min(99, base - 5), "passing": min(99, base + 2), "dribbling": min(99, base + 1), "defending": max(45, base - 12), "physical": max(48, base - 5)}


def extract_player_card_data(image_bytes: bytes, filename: str) -> dict[str, Any]:
    """Extracts player profile, category, attributes & card value from an imported custom card image."""
    img = Image.open(io.BytesIO(image_bytes))
    meta_dict, meta_blob = _extract_embedded_metadata(img)
    ocr_text = _try_ocr(image_bytes)

    stem = Path(filename or "player_card").stem
    clean_stem = re.sub(r"[_\-\.\+]+", " ", stem).strip()

    sources: list[str] = []
    if meta_dict or meta_blob.strip():
        sources.append("metadata")
    if ocr_text.strip():
        sources.append("ocr")
    sources.append("filename")

    combined_text = "\n".join(part for part in (clean_stem, meta_blob, ocr_text) if part)

    # 1. Position
    position = None
    if isinstance(meta_dict.get("position"), str) and meta_dict["position"].upper() in VALID_POSITIONS:
        position = meta_dict["position"].upper()
    if not position:
        for pos in ("CDM", "CAM", "GK", "CB", "LB", "RB", "CM", "LW", "RW", "ST"):
            if re.search(rf"\b{pos}\b", combined_text, re.IGNORECASE):
                position = pos
                break
    position = position or "ST"

    # 2. Category (metadata -> text -> artwork pixel color)
    category = None
    if isinstance(meta_dict.get("category"), str) and meta_dict["category"].upper() in CATEGORY_PRESETS:
        category = meta_dict["category"].upper()
    if not category:
        category = _parse_category_text(combined_text)
    if not category:
        art_cat = _infer_category_from_artwork(img)
        if art_cat:
            category = art_cat
            sources.append("card_artwork_color")

    # 3. Overall Rating
    overall_rating: Optional[int] = None
    if meta_dict.get("overall_rating") is not None:
        try:
            ovr_cand = int(meta_dict["overall_rating"])
            if 40 <= ovr_cand <= 99:
                overall_rating = ovr_cand
        except Exception:
            pass
    if overall_rating is None:
        m_ovr = re.search(r"(?:OVR|RATING)\s*[:=\-]?\s*(\d{2})\b|\b(\d{2})\s*(?:OVR)\b", combined_text, re.IGNORECASE)
        if m_ovr:
            overall_rating = int(m_ovr.group(1) or m_ovr.group(2))
    if overall_rating is None:
        for m_num in re.finditer(r"(?<![#$])\b([5-9]\d)\b(?![kmKM])", clean_stem + " " + ocr_text):
            val = int(m_num.group(1))
            if 55 <= val <= 99:
                overall_rating = val
                break

    # 4. Card Value / Base Price
    base_price: Optional[float] = None
    for key in ("base_price", "card_value", "price", "value"):
        if meta_dict.get(key) is not None:
            try:
                v = float(meta_dict[key])
                if v >= 1000:
                    base_price = v
                    break
            except Exception:
                pass
    if base_price is None:
        base_price = _parse_money(combined_text)

    # Reconcile Category <-> Rating <-> Card Value cleanly
    if not category and overall_rating is not None:
        category = category_from_rating(overall_rating)
    elif not category and base_price is not None:
        if base_price >= 1_000_000:
            category = "SPECIAL"
        elif base_price >= 400_000:
            category = "CATEGORY_A"
        elif base_price >= 200_000:
            category = "CATEGORY_B"
        elif base_price >= 100_000:
            category = "CATEGORY_C"
        else:
            category = "CATEGORY_D"
    category = category or "CATEGORY_A"

    preset = CATEGORY_PRESETS[category]
    if overall_rating is None:
        overall_rating = preset["default_rating"]
    overall_rating = max(40, min(99, int(overall_rating)))

    if base_price is None:
        base_price = preset["default_value"]

    # 5. Jersey Number
    jersey_number = 10
    if meta_dict.get("jersey_number") is not None:
        try:
            jersey_number = max(1, min(99, int(meta_dict["jersey_number"])))
        except Exception:
            pass
    else:
        m_j = re.search(r"(?:#|NO\.?|JERSEY)\s*(\d{1,2})\b", combined_text, re.IGNORECASE)
        if m_j:
            jersey_number = max(1, min(99, int(m_j.group(1))))

    # 6. Attributes
    stats = _default_stats_for(position, overall_rating)
    for attr, abbr in (
        ("pace", "PAC"),
        ("shooting", "SHO"),
        ("passing", "PAS"),
        ("dribbling", "DRI"),
        ("defending", "DEF"),
        ("physical", "PHY"),
    ):
        if meta_dict.get(attr) is not None:
            try:
                stats[attr] = max(20, min(99, int(meta_dict[attr])))
                continue
            except Exception:
                pass
        m_st = re.search(rf"(?:{abbr}\s*[:=\-]?\s*(\d{{2}}))|(?:(\d{{2}})\s*{abbr})\b", combined_text, re.IGNORECASE)
        if m_st:
            v = int(m_st.group(1) or m_st.group(2))
            if 20 <= v <= 99:
                stats[attr] = v

    # 7. Full Name
    full_name = ""
    if isinstance(meta_dict.get("full_name"), str):
        full_name = meta_dict["full_name"].strip()
    if not full_name:
        # Strip known tokens (positions, category words, prices, numbers, 'player card') from filename
        name_work = clean_stem
        name_work = re.sub(r"\b(category\s*[abcd]|cat\s*[abcd]|special|legendary|gold|silver|bronze|dark|player\s*card|card|ovr)\b", " ", name_work, flags=re.IGNORECASE)
        name_work = re.sub(r"\b(GK|CB|LB|RB|CDM|CM|CAM|LW|RW|ST)\b", " ", name_work, flags=re.IGNORECASE)
        name_work = re.sub(r"\$?\b\d+(?:\.\d+)?\s*[mk]\b", " ", name_work, flags=re.IGNORECASE)
        name_work = re.sub(r"[#]?\b\d+\b", " ", name_work)
        name_work = re.sub(r"\s+", " ", name_work).strip()
        if len(name_work) >= 2:
            full_name = name_work.title()
        else:
            full_name = f"Imported {position} #{jersey_number}"

    nationality = str(meta_dict.get("nationality") or "International").strip() or "International"

    return {
        "full_name": full_name[:160],
        "nationality": nationality[:80],
        "position": position,
        "category": category,
        "category_label": preset["label"],
        "overall_rating": overall_rating,
        "base_price": base_price,
        "card_value": base_price,
        "jersey_number": jersey_number,
        "playing_foot": str(meta_dict.get("playing_foot") or "Right"),
        "description": f"Imported custom player card ({preset['label']}) • Value ${base_price:,.0f}.",
        "extraction_sources": list(dict.fromkeys(sources)),
        "category_presets": CATEGORY_PRESETS,
        **stats,
    }
