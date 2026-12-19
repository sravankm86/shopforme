"""Resolve scoped repeat-cap Config. No category is hard-coded as exempt."""
import json

DEFAULT_OVERALL = 5
DEFAULT_SCENARIO_CAP = 3
DEFAULT_TARGET = 15
UNSET_EXEMPT = ["Shoes"]


def parse_exempt_categories(value, key_present):
    """Default ["Shoes"] only when the Config key is unset. [] means nothing is exempt."""
    if not key_present:
        return list(UNSET_EXEMPT)
    if value is None:
        return []
    if isinstance(value, list):
        return [str(x).strip() for x in value if str(x).strip()]
    text = str(value).strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        parsed = [part.strip() for part in text.split(",") if part.strip()]
    if isinstance(parsed, list):
        return [str(x).strip() for x in parsed if str(x).strip()]
    return []


def parse_overall_cap(value, key_present):
    if not key_present or value in (None, ""):
        return DEFAULT_OVERALL
    try:
        n = int(value)
    except (TypeError, ValueError):
        return DEFAULT_OVERALL
    return n if n > 0 else DEFAULT_OVERALL


def resolve_repeat_caps(snapshot):
    """Read snapshot.repeat_caps or Config-like keys. Never invent a shoe exemption."""
    raw = snapshot.get("repeat_caps") or {}
    config = snapshot.get("config") or {}
    overall_present = "overall" in raw or "outfit_repeat_cap_overall" in raw or "outfit_repeat_cap_overall" in config
    exempt_present = (
        "exempt_categories" in raw
        or "outfit_repeat_cap_exempt_categories" in raw
        or "outfit_repeat_cap_exempt_categories" in config
        or raw.get("exempt_key_present") is True
    )
    if raw.get("exempt_key_present") is False:
        exempt_present = False
    overall_value = raw.get("overall", raw.get("outfit_repeat_cap_overall", config.get("outfit_repeat_cap_overall")))
    exempt_value = raw.get(
        "exempt_categories",
        raw.get("outfit_repeat_cap_exempt_categories", config.get("outfit_repeat_cap_exempt_categories")),
    )
    if "repeat_caps" not in snapshot and "config" not in snapshot and not raw:
        overall_present = False
        exempt_present = False
    return {
        "overall": parse_overall_cap(overall_value, overall_present or "overall" in raw),
        "exempt_categories": parse_exempt_categories(exempt_value, exempt_present),
        "overall_is_default": not overall_present,
        "exempt_is_default": not exempt_present,
    }


def category_exempt(piece, exempt_categories):
    names = {str(x).strip().lower() for x in exempt_categories}
    category = str(piece.get("category") or "").strip().lower()
    layer = str(piece.get("layer") or "").strip().lower()
    return bool(category and category in names) or (not category and layer in names)
