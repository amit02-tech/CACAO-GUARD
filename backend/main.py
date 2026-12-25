import io
import json
import re
import threading
import uuid
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path

import torch
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field
from torch import nn
from torchvision import transforms
from torchvision.models import mobilenet_v2

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
CATALOG_PATH = BASE_DIR / "catalog.json"
ORDERS_PATH = BASE_DIR / "orders.json"
USERS_PATH = BASE_DIR / "users.json"
SCANS_PATH = BASE_DIR / "scan_history.json"
STATIC_DIR = BASE_DIR / "static"
PRODUCT_IMAGES_DIR = STATIC_DIR / "products"

STATIC_DIR.mkdir(parents=True, exist_ok=True)
PRODUCT_IMAGES_DIR.mkdir(parents=True, exist_ok=True)

GATE_MODEL_PATH = MODELS_DIR / "crop_gate_model.pt"
GATE_META_PATH = MODELS_DIR / "crop_gate_classes.json"
OTHER_GATE_LABEL = "other_or_non_plant"

MAX_CACHED_MODELS = 2
MAX_SCANS_PER_USER = 100
CONFIDENCE_THRESHOLD = 0.55
GATE_MIN_MATCH_CONF = 0.70       # Selected crop must clear 70% in Stage 1
GATE_WRONG_CROP_CONF = 0.70      # Suggest switching crop when another crop clears 70%
GATE_OTHER_REJECT_CONF = 0.35    # Reject when other_or_non_plant probability reaches 35%
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp")

# Guard Coins economy constants (adjust here for production)
COIN_NAME = "Guard Coins"
WELCOME_BONUS_COINS = 50
EARN_RATE_PERCENT = 10      # 10% back as coins on paid INR amount
COIN_VALUE_INR = 1          # 1 coin = Rs. 1
MIN_REDEEM_COINS = 50       # Minimum coins to unlock redemption

PROFILE_COLORS = ["#1F6E43", "#2D6A4F", "#B45309", "#0F766E", "#4338CA", "#9A3412"]
_data_lock = threading.Lock()
_model_lock = threading.Lock()


def _calc_earn_coins(amount_inr: int) -> int:
    if amount_inr <= 0:
        return 0
    return max(1, (int(amount_inr) * EARN_RATE_PERCENT) // 100)


def _calc_coin_price(price_inr: int) -> int:
    return max(1, (int(price_inr) + COIN_VALUE_INR - 1) // COIN_VALUE_INR)


def _rewards_config() -> dict:
    return {
        "coin_name": COIN_NAME,
        "welcome_bonus": WELCOME_BONUS_COINS,
        "earn_rate_percent": EARN_RATE_PERCENT,
        "coin_value_inr": COIN_VALUE_INR,
        "min_redeem_coins": MIN_REDEEM_COINS,
    }


def _resolve_product_image_url(prod: dict) -> str:
    explicit = str(prod.get("image_url") or "").strip()
    if explicit.startswith(("http://", "https://")):
        return explicit
    if explicit.startswith("/static/"):
        rel = explicit[len("/static/"):]
        candidate = (STATIC_DIR / rel).resolve()
        if candidate.is_relative_to(STATIC_DIR.resolve()) and candidate.is_file():
            return explicit
    prod_id = str(prod.get("id") or "").strip()
    if prod_id:
        for ext in IMAGE_EXTS:
            path = PRODUCT_IMAGES_DIR / f"{prod_id}{ext}"
            if path.is_file():
                return f"/static/products/{prod_id}{ext}"
    return ""


def _decorate_product_runtime(prod: dict) -> dict:
    price = int(prod["price_inr"])
    return {
        **prod,
        "price_inr": price,
        "coin_price": _calc_coin_price(price),
        "earn_coins": _calc_earn_coins(price),
        "image_url": _resolve_product_image_url(prod),
    }


with CATALOG_PATH.open("r", encoding="utf-8") as f:
    CATALOG = json.load(f)

PRODUCT_INDEX: dict[str, dict] = {}
for _crop_id, _crop_info in CATALOG.items():
    _crop_ml = _crop_info.get("display_name_ml", _crop_info["display_name"])
    for _disease_key, _d_info in _crop_info.get("diseases", {}).items():
        _d_label_ml = _d_info.get("display_label_ml", "")
        for _prod in _d_info.get("products", []):
            _price = int(_prod["price_inr"])
            PRODUCT_INDEX[_prod["id"]] = {
                **_prod,
                "price_inr": _price,
                "coin_price": _calc_coin_price(_price),
                "earn_coins": _calc_earn_coins(_price),
                "crop": _crop_id,
                "crop_name": _crop_info["display_name"],
                "crop_name_ml": _crop_ml,
                "disease_key": _disease_key,
                "disease_name": _disease_key.replace("_", " ").strip(),
                "disease_name_ml": _d_label_ml,
            }

app = FastAPI(title="Cacao Guard Multi-Crop AI Marketplace API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Lock down to your mobile/web domains before production
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

_cache: OrderedDict[str, tuple[nn.Module, dict, transforms.Compose]] = OrderedDict()
_gate_bundle: tuple[nn.Module, dict, transforms.Compose] | None = None
_gate_mtime: tuple[float, float] | None = None


class CartItemIn(BaseModel):
    product_id: str
    qty: int = Field(gt=0, le=100)


class OrderCreateIn(BaseModel):
    items: list[CartItemIn]
    customer_name: str = Field(default="Farmer", max_length=100)
    phone: str = Field(default="", max_length=20)
    crop_type: str = Field(default="", max_length=40)
    user_id: str = Field(default="", max_length=40)
    coins_to_redeem: int = Field(default=0, ge=0, le=1000000)


class ProfileCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(default="", max_length=20)
    district: str = Field(default="", max_length=60)
    village: str = Field(default="", max_length=80)
    farm_acres: float = Field(default=0.0, ge=0, le=10000)
    preferred_crops: list[str] = Field(default_factory=list)
    prefer_organic: bool = True


class ProfileUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    phone: str | None = Field(default=None, max_length=20)
    district: str | None = Field(default=None, max_length=60)
    village: str | None = Field(default=None, max_length=80)
    farm_acres: float | None = Field(default=None, ge=0, le=10000)
    preferred_crops: list[str] | None = None
    prefer_organic: bool | None = None


class PhoneLoginIn(BaseModel):
    phone: str = Field(min_length=4, max_length=20)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _format_label(label: str) -> str:
    if label == OTHER_GATE_LABEL:
        return "Other Plant / Non-Plant"
    if label in CATALOG:
        return CATALOG[label]["display_name"]
    return label.replace("_", " ").strip()


def _format_label_ml(crop: str, label: str) -> str:
    if label == OTHER_GATE_LABEL:
        return "മറ്റ് ചെടി / സസ്യേതര വസ്തു"
    if label in CATALOG:
        return CATALOG[label].get("display_name_ml", CATALOG[label]["display_name"])
    entry = CATALOG.get(crop, {}).get("diseases", {}).get(label, {})
    return entry.get("display_label_ml", "")


def _normalize_phone(phone: str) -> str:
    return re.sub(r"\D+", "", phone or "")


def _phones_match(a: str, b: str) -> bool:
    da, db = _normalize_phone(a), _normalize_phone(b)
    if not da or not db:
        return False
    if len(da) >= 10 and len(db) >= 10:
        return da[-10:] == db[-10:]
    return da == db


def _clean_crops(crop_list: list[str]) -> list[str]:
    seen = []
    for c in crop_list:
        key = str(c).strip().lower()
        if key in CATALOG and key not in seen:
            seen.append(key)
    return seen


def _read_json_dict(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        with path.open("r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def _write_json_dict(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def _append_coin_event(user: dict, event_type: str, amount: int, reason: str, order_id: str = "") -> None:
    history = list(user.get("coin_history") or [])
    history.insert(0, {
        "id": uuid.uuid4().hex[:8].upper(),
        "type": event_type,
        "amount": int(amount),
        "reason": reason,
        "order_id": order_id,
        "balance_after": int(user.get("coin_balance", 0)),
        "created_at": _now_iso(),
    })
    user["coin_history"] = history[:50]


def _decorate_profile(
    user: dict,
    orders: dict[str, dict] | None = None,
    scans_map: dict[str, list] | None = None,
) -> dict:
    balance = int(user.get("coin_balance", 0))
    uid = user["user_id"]
    order_count = sum(1 for o in orders.values() if o.get("user_id") == uid) if orders is not None else 0
    scan_count = len(scans_map.get(uid, [])) if scans_map is not None else 0
    return {
        **user,
        "coin_balance": balance,
        "coin_value_inr": balance * COIN_VALUE_INR,
        "can_redeem": balance >= MIN_REDEEM_COINS,
        "coins_to_unlock": max(0, MIN_REDEEM_COINS - balance),
        "order_count": order_count,
        "scan_count": scan_count,
        "rewards_config": _rewards_config(),
    }


def _summarize_scans(user_scans: list[dict]) -> dict:
    grouped: dict[tuple[str, str], dict] = {}
    for s in user_scans:
        key = (s.get("crop", ""), s.get("label", ""))
        item = grouped.get(key)
        ts = s.get("timestamp", "")
        conf = float(s.get("confidence", 0.0))
        if not item:
            grouped[key] = {
                "crop": s.get("crop", ""),
                "crop_name": s.get("crop_name", s.get("crop", "")),
                "crop_name_ml": s.get("crop_name_ml", ""),
                "label": s.get("label", ""),
                "display_label": s.get("display_label", s.get("label", "").replace("_", " ").strip()),
                "display_label_ml": s.get("display_label_ml", ""),
                "status": s.get("status", "unknown"),
                "count": 1,
                "last_seen": ts,
                "_conf_sum": conf,
            }
        else:
            item["count"] += 1
            item["_conf_sum"] += conf
            if ts > item["last_seen"]:
                item["last_seen"] = ts

    recurring = []
    for item in grouped.values():
        avg_conf = round(item.pop("_conf_sum") / max(1, item["count"]), 4)
        recurring.append({**item, "avg_confidence": avg_conf})

    recurring.sort(key=lambda r: (-r["count"], r["last_seen"] or ""), reverse=False)
    recurring.sort(key=lambda r: r.get("last_seen", ""), reverse=True)
    recurring.sort(key=lambda r: r["count"], reverse=True)

    return {
        "total_scans": len(user_scans),
        "recurring_count": sum(1 for r in recurring if r["count"] >= 2),
        "recurring_diseases": recurring[:8],
    }


def _build_mobilenet_bundle(weights_path: Path, meta_path: Path) -> tuple[nn.Module, dict, transforms.Compose]:
    with meta_path.open("r", encoding="utf-8") as f:
        meta = json.load(f)

    class_names = meta["class_names"]
    model = mobilenet_v2(weights=None)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Sequential(
        nn.Dropout(p=0.3),
        nn.Linear(in_features, len(class_names)),
    )
    model.load_state_dict(torch.load(weights_path, map_location="cpu", weights_only=True))
    model.eval()

    tf = transforms.Compose([
        transforms.Resize(meta.get("resize", 232)),
        transforms.CenterCrop(meta.get("crop_size", 224)),
        transforms.ToTensor(),
        transforms.Normalize(meta["mean"], meta["std"]),
    ])
    return model, meta, tf


def _is_gate_available() -> bool:
    return GATE_MODEL_PATH.exists() and GATE_META_PATH.exists()


def _load_crop_gate_bundle():
    global _gate_bundle, _gate_mtime
    if not _is_gate_available():
        return None
    with _model_lock:
        current_mtime = (GATE_MODEL_PATH.stat().st_mtime, GATE_META_PATH.stat().st_mtime)
        if _gate_bundle is None or _gate_mtime != current_mtime:
            _gate_bundle = _build_mobilenet_bundle(GATE_MODEL_PATH, GATE_META_PATH)
            _gate_mtime = current_mtime
        return _gate_bundle


def _load_crop_bundle(crop: str):
    weights_path = MODELS_DIR / f"{crop}_model.pt"
    meta_path = MODELS_DIR / f"{crop}_classes.json"
    if not weights_path.exists() or not meta_path.exists():
        raise HTTPException(
            status_code=503,
            detail=f"Model weights for '{crop}' are not trained/deployed yet.",
        )

    with _model_lock:
        if crop in _cache:
            _cache.move_to_end(crop)
            return _cache[crop]
        if len(_cache) >= MAX_CACHED_MODELS:
            _cache.popitem(last=False)
        bundle = _build_mobilenet_bundle(weights_path, meta_path)
        _cache[crop] = bundle
        return bundle


@app.get("/health")
def health():
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
    photos_found = sum(1 for p in PRODUCT_IMAGES_DIR.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS)
    return {
        "status": "ok",
        "loaded_models": list(_cache.keys()),
        "crop_gate_active": _is_gate_available(),
        "catalog_products": len(PRODUCT_INDEX),
        "product_images_found": photos_found,
        "profiles_count": len(users),
        "scan_profiles_count": len(scans_map),
        "rewards_config": _rewards_config(),
    }


@app.get("/rewards/config")
def get_rewards_config():
    return _rewards_config()


@app.get("/crops")
def list_crops():
    crops = []
    for key, info in CATALOG.items():
        ready = (MODELS_DIR / f"{key}_model.pt").exists() and (MODELS_DIR / f"{key}_classes.json").exists()
        crops.append({
            "id": key,
            "name": info["display_name"],
            "name_ml": info.get("display_name_ml", info["display_name"]),
            "model_ready": ready,
            "product_count": sum(1 for p in PRODUCT_INDEX.values() if p["crop"] == key),
        })
    return {"crops": crops, "crop_gate_active": _is_gate_available()}


@app.get("/products")
def list_products(
    crop: str | None = Query(default=None),
    product_type: str | None = Query(default=None, alias="type"),
):
    items = [_decorate_product_runtime(p) for p in PRODUCT_INDEX.values()]
    if crop:
        c = crop.strip().lower()
        items = [p for p in items if p["crop"] == c]
    if product_type:
        t = product_type.strip().lower()
        items = [p for p in items if p.get("type", "").lower() == t]
    items.sort(key=lambda p: (0 if p.get("type") == "organic" else 1, p["crop"], p["price_inr"]))
    return {"products": items, "rewards_config": _rewards_config()}


@app.get("/profiles")
def list_profiles():
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
    profiles = [_decorate_profile(u, orders, scans_map) for u in users.values()]
    profiles.sort(key=lambda p: p.get("updated_at", p.get("created_at", "")), reverse=True)
    return {"profiles": profiles}


@app.post("/profiles")
def create_profile(payload: ProfileCreateIn):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name is required.")
    phone_raw = payload.phone.strip()
    if phone_raw and len(_normalize_phone(phone_raw)) < 7:
        raise HTTPException(status_code=400, detail="Enter a valid phone number (at least 7 digits) or leave it blank.")

    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        if phone_raw:
            for existing in users.values():
                if _phones_match(existing.get("phone", ""), phone_raw):
                    raise HTTPException(
                        status_code=409,
                        detail="A profile with this phone number already exists. Use Sign In by Phone instead.",
                    )

        user_id = f"USR-{uuid.uuid4().hex[:8].upper()}"
        now = _now_iso()
        user = {
            "user_id": user_id,
            "name": name,
            "phone": phone_raw,
            "district": payload.district.strip(),
            "village": payload.village.strip(),
            "farm_acres": round(float(payload.farm_acres), 2),
            "preferred_crops": _clean_crops(payload.preferred_crops),
            "prefer_organic": bool(payload.prefer_organic),
            "avatar_color": PROFILE_COLORS[len(users) % len(PROFILE_COLORS)],
            "coin_balance": WELCOME_BONUS_COINS,
            "total_earned_coins": WELCOME_BONUS_COINS,
            "total_redeemed_coins": 0,
            "total_spent_inr": 0,
            "coin_history": [],
            "created_at": now,
            "updated_at": now,
        }
        if WELCOME_BONUS_COINS > 0:
            _append_coin_event(
                user,
                "welcome",
                WELCOME_BONUS_COINS,
                "Welcome bonus for creating your farmer profile",
            )
        users[user_id] = user
        _write_json_dict(USERS_PATH, users)
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        return {"profile": _decorate_profile(user, orders, scans_map)}


@app.post("/profiles/login")
def login_profile(payload: PhoneLoginIn):
    norm = _normalize_phone(payload.phone)
    if len(norm) < 7:
        raise HTTPException(status_code=400, detail="Enter a valid phone number (at least 7 digits).")
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        for user in users.values():
            if _phones_match(user.get("phone", ""), norm):
                return {"profile": _decorate_profile(user, orders, scans_map)}
    raise HTTPException(status_code=404, detail="No profile found with that phone number.")


@app.get("/profiles/{user_id}")
def get_profile(user_id: str):
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        user = users.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="Profile not found.")
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        return {"profile": _decorate_profile(user, orders, scans_map)}


@app.put("/profiles/{user_id}")
def update_profile(user_id: str, payload: ProfileUpdateIn):
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        user = users.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="Profile not found.")

        if payload.name is not None:
            cleaned = payload.name.strip()
            if not cleaned:
                raise HTTPException(status_code=400, detail="Name cannot be empty.")
            user["name"] = cleaned

        if payload.phone is not None:
            phone_raw = payload.phone.strip()
            if phone_raw and len(_normalize_phone(phone_raw)) < 7:
                raise HTTPException(status_code=400, detail="Phone number must have at least 7 digits.")
            if phone_raw:
                for uid, existing in users.items():
                    if uid != user_id and _phones_match(existing.get("phone", ""), phone_raw):
                        raise HTTPException(status_code=409, detail="Phone number already linked to another profile.")
            user["phone"] = phone_raw

        if payload.district is not None:
            user["district"] = payload.district.strip()
        if payload.village is not None:
            user["village"] = payload.village.strip()
        if payload.farm_acres is not None:
            user["farm_acres"] = round(float(payload.farm_acres), 2)
        if payload.preferred_crops is not None:
            user["preferred_crops"] = _clean_crops(payload.preferred_crops)
        if payload.prefer_organic is not None:
            user["prefer_organic"] = bool(payload.prefer_organic)

        user["updated_at"] = _now_iso()
        users[user_id] = user
        _write_json_dict(USERS_PATH, users)
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        return {"profile": _decorate_profile(user, orders, scans_map)}


@app.get("/profiles/{user_id}/scans")
def get_scan_history(user_id: str):
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        if user_id not in users:
            raise HTTPException(status_code=404, detail="Profile not found.")
        scans_map = _read_json_dict(SCANS_PATH)
        user_scans = list(scans_map.get(user_id, []))
    user_scans.sort(key=lambda s: s.get("timestamp", ""), reverse=True)
    return {"scans": user_scans, "summary": _summarize_scans(user_scans)}


@app.delete("/profiles/{user_id}/scans/{scan_id}")
def delete_scan_record(user_id: str, scan_id: str):
    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        if user_id not in users:
            raise HTTPException(status_code=404, detail="Profile not found.")
        scans_map = _read_json_dict(SCANS_PATH)
        existing = list(scans_map.get(user_id, []))
        updated = [s for s in existing if s.get("scan_id") != scan_id]
        if len(updated) == len(existing):
            raise HTTPException(status_code=404, detail="Scan record not found.")
        scans_map[user_id] = updated
        _write_json_dict(SCANS_PATH, scans_map)
    updated.sort(key=lambda s: s.get("timestamp", ""), reverse=True)
    return {"deleted": scan_id, "scans": updated, "summary": _summarize_scans(updated)}


@app.post("/predict/")
async def predict(
    crop_type: str = Form(...),
    user_id: str = Form(default=""),
    file: UploadFile = File(...),
):
    crop = crop_type.strip().lower()
    if crop not in CATALOG:
        raise HTTPException(status_code=400, detail=f"Unsupported crop '{crop}'. Choose from {list(CATALOG.keys())}.")

    crop_display = CATALOG[crop]["display_name"]
    crop_display_ml = CATALOG[crop].get("display_name_ml", crop_display)
    model, meta, tf = _load_crop_bundle(crop)

    image_bytes = await file.read()
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image too large (max 10 MB).")

    try:
        image = Image.open(io.BytesIO(image_bytes))
        image = ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")

    # Stage 1: Crop Gate verification
    gate_bundle = _load_crop_gate_bundle()
    gate_check: dict = {"active": False}
    if gate_bundle is not None:
        gate_model, gate_meta, gate_tf = gate_bundle
        gate_tensor = gate_tf(image).unsqueeze(0)
        with torch.no_grad():
            gate_probs_t = torch.softmax(gate_model(gate_tensor), dim=1)[0]

        gate_classes = gate_meta["class_names"]
        other_label = gate_meta.get("other_label", OTHER_GATE_LABEL)
        gate_prob_map = {cls: float(p) for cls, p in zip(gate_classes, gate_probs_t.tolist())}

        top_k_gate = min(3, gate_probs_t.numel())
        g_probs, g_idxs = torch.topk(gate_probs_t, k=top_k_gate)
        gate_top = [
            {
                "label": gate_classes[idx],
                "display_label": _format_label(gate_classes[idx]),
                "display_label_ml": _format_label_ml(crop, gate_classes[idx]),
                "confidence": round(float(prob), 4),
            }
            for prob, idx in zip(g_probs, g_idxs)
        ]

        best_gate_label = gate_top[0]["label"]
        best_gate_conf = gate_top[0]["confidence"]
        other_prob = gate_prob_map.get(other_label, 0.0)
        selected_prob = gate_prob_map.get(crop, 0.0)

        gate_check = {
            "active": True,
            "selected_crop": crop,
            "selected_crop_prob": round(selected_prob, 4),
            "other_prob": round(other_prob, 4),
            "top_label": best_gate_label,
            "top_label_display": _format_label(best_gate_label),
            "top_confidence": round(best_gate_conf, 4),
            "top_predictions": gate_top,
        }

        if best_gate_label == other_label or other_prob >= GATE_OTHER_REJECT_CONF:
            return {
                "status": "unsupported_crop",
                "crop": crop,
                "crop_name": crop_display,
                "crop_name_ml": crop_display_ml,
                "message": (
                    f"This does not look like a {crop_display} leaf or pod "
                    f"(appears to be another plant or non-plant object). "
                    f"Please take a clear close-up of a {crop_display} plant."
                ),
                "message_ml": (
                    f"ഇത് {crop_display_ml} ഇലയോ കായോ അല്ലെന്ന് തോന്നുന്നു. "
                    f"ദയവായി {crop_display_ml} ചെടിയുടെ വ്യക്തമായ ചിത്രം എടുക്കുക."
                ),
                "gate_check": gate_check,
                "top_predictions": gate_top,
                "scan_saved": False,
            }

        if best_gate_label != crop and best_gate_label in CATALOG and best_gate_conf >= GATE_WRONG_CROP_CONF:
            detected_name = CATALOG[best_gate_label]["display_name"]
            detected_name_ml = CATALOG[best_gate_label].get("display_name_ml", detected_name)
            return {
                "status": "wrong_crop",
                "crop": crop,
                "crop_name": crop_display,
                "crop_name_ml": crop_display_ml,
                "detected_crop": best_gate_label,
                "detected_crop_name": detected_name,
                "detected_crop_name_ml": detected_name_ml,
                "message": (
                    f"This looks like {detected_name} ({best_gate_conf * 100:.1f}%), "
                    f"not {crop_display}. Switch to {detected_name} and analyze again."
                ),
                "message_ml": (
                    f"ഇത് {crop_display_ml} അല്ല, {detected_name_ml} ({best_gate_conf * 100:.1f}%) ആണെന്ന് തോന്നുന്നു. "
                    f"{detected_name_ml} എന്നതിലേക്ക് മാറ്റി വീണ്ടും പരിശോധിക്കുക."
                ),
                "gate_check": gate_check,
                "top_predictions": gate_top,
                "scan_saved": False,
            }

        if selected_prob < GATE_MIN_MATCH_CONF:
            return {
                "status": "uncertain",
                "crop": crop,
                "crop_name": crop_display,
                "crop_name_ml": crop_display_ml,
                "message": (
                    f"Could not confirm this is a {crop_display} leaf or pod "
                    f"(crop match: {selected_prob * 100:.1f}%). Move closer in good daylight "
                    "and avoid other plants in the background."
                ),
                "message_ml": (
                    f"ഇത് {crop_display_ml} ഇലയാണെന്ന് ഉറപ്പിക്കാനായില്ല "
                    f"({selected_prob * 100:.1f}%). നല്ല വെളിച്ചത്തിൽ അടുത്തുനിന്ന് വീണ്ടും ഫോട്ടോ എടുക്കുക."
                ),
                "gate_check": gate_check,
                "top_predictions": gate_top,
                "scan_saved": False,
            }

    # Stage 2: Crop-specific disease classification
    tensor = tf(image).unsqueeze(0)
    with torch.no_grad():
        probs = torch.softmax(model(tensor), dim=1)[0]

    top_k = min(3, probs.numel())
    top_probs, top_idxs = torch.topk(probs, k=top_k)
    class_names = meta["class_names"]

    top_predictions = [
        {
            "label": class_names[idx],
            "display_label": _format_label(class_names[idx]),
            "display_label_ml": _format_label_ml(crop, class_names[idx]),
            "confidence": round(float(prob), 4),
        }
        for prob, idx in zip(top_probs, top_idxs)
    ]
    best = top_predictions[0]

    if best["label"].lower() == "background":
        return {
            "status": "non_plant",
            "crop": crop,
            "crop_name": crop_display,
            "crop_name_ml": crop_display_ml,
            "message": "No clear leaf or pod detected. Move closer to the affected plant in good light and try again.",
            "message_ml": "ഇലയോ കായോ വ്യക്തമായി തിരിച്ചറിയാനായില്ല. നല്ല വെളിച്ചത്തിൽ അടുത്തുനിന്ന് വീണ്ടും ശ്രമിക്കുക.",
            "gate_check": gate_check,
            "top_predictions": top_predictions,
            "scan_saved": False,
        }

    if best["confidence"] < CONFIDENCE_THRESHOLD:
        return {
            "status": "uncertain",
            "crop": crop,
            "crop_name": crop_display,
            "crop_name_ml": crop_display_ml,
            "message": "Confidence is too low to recommend a treatment. Take a clearer close-up photo.",
            "message_ml": "കൃത്യത കുറവായതിനാൽ മരുന്ന് നിർദ്ദേശിക്കാനാകില്ല. വ്യക്തമായ മറ്റൊരു ചിത്രം എടുക്കുക.",
            "gate_check": gate_check,
            "top_predictions": top_predictions,
            "scan_saved": False,
        }

    raw_entry = CATALOG[crop]["diseases"].get(
        best["label"],
        {"status": "unknown", "advice": "Verify locally with an agricultural officer.", "products": []},
    )
    sorted_products = [
        _decorate_product_runtime(p)
        for p in sorted(
            raw_entry.get("products", []),
            key=lambda p: 0 if p.get("type") == "organic" else 1,
        )
    ]

    scan_record = None
    clean_uid = user_id.strip()
    if clean_uid:
        with _data_lock:
            users = _read_json_dict(USERS_PATH)
            if clean_uid in users:
                scans_map = _read_json_dict(SCANS_PATH)
                history = list(scans_map.get(clean_uid, []))
                scan_record = {
                    "scan_id": f"SCN-{uuid.uuid4().hex[:8].upper()}",
                    "user_id": clean_uid,
                    "crop": crop,
                    "crop_name": crop_display,
                    "crop_name_ml": crop_display_ml,
                    "label": best["label"],
                    "display_label": best["display_label"],
                    "display_label_ml": best["display_label_ml"],
                    "status": raw_entry.get("status", "unknown"),
                    "confidence": best["confidence"],
                    "timestamp": _now_iso(),
                }
                history.insert(0, scan_record)
                scans_map[clean_uid] = history[:MAX_SCANS_PER_USER]
                _write_json_dict(SCANS_PATH, scans_map)

    return {
        "status": "success",
        "crop": crop,
        "crop_name": crop_display,
        "crop_name_ml": crop_display_ml,
        "diagnosis": best,
        "gate_check": gate_check,
        "top_predictions": top_predictions,
        "treatment": {
            "status": raw_entry.get("status", "unknown"),
            "advice": raw_entry.get("advice", ""),
            "advice_ml": raw_entry.get("advice_ml", ""),
            "products": sorted_products,
        },
        "scan_saved": scan_record is not None,
        "scan_record": scan_record,
    }


@app.post("/orders/create")
def create_order(payload: OrderCreateIn):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Cart is empty.")

    line_items = []
    total_inr = 0
    for item in payload.items:
        product = PRODUCT_INDEX.get(item.product_id)
        if not product:
            raise HTTPException(status_code=404, detail=f"Unknown product ID: {item.product_id}")
        unit_price = int(product["price_inr"])
        subtotal = unit_price * item.qty
        total_inr += subtotal
        line_items.append({
            "product_id": product["id"],
            "name": product["name"],
            "vendor": product.get("vendor", ""),
            "type": product.get("type", ""),
            "qty": item.qty,
            "unit_price_inr": unit_price,
            "subtotal_inr": subtotal,
        })

    requested_coins = int(payload.coins_to_redeem or 0)
    user_id = payload.user_id.strip()

    with _data_lock:
        users = _read_json_dict(USERS_PATH)
        orders = _read_json_dict(ORDERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)

        user = None
        if user_id:
            user = users.get(user_id)
            if not user:
                raise HTTPException(status_code=404, detail="Farmer profile not found.")

        if requested_coins > 0:
            if not user:
                raise HTTPException(status_code=400, detail="Create or select a farmer profile to redeem Guard Coins.")
            balance = int(user.get("coin_balance", 0))
            max_usable_coins = min(balance, _calc_coin_price(total_inr))
            if requested_coins > balance:
                raise HTTPException(status_code=400, detail=f"Not enough coins (balance: {balance}).")
            if requested_coins > max_usable_coins:
                raise HTTPException(status_code=400, detail=f"Maximum redeemable for this order is {max_usable_coins} coins.")
            if requested_coins < MIN_REDEEM_COINS and requested_coins < _calc_coin_price(total_inr):
                raise HTTPException(
                    status_code=400,
                    detail=f"Collect and redeem at least {MIN_REDEEM_COINS} coins (or cover the full item cost).",
                )

        coin_discount_inr = min(total_inr, requested_coins * COIN_VALUE_INR)
        amount_due_inr = max(0, total_inr - coin_discount_inr)
        now = _now_iso()
        order_id = f"CG-{uuid.uuid4().hex[:8].upper()}"

        paid_fully_with_coins = requested_coins > 0 and amount_due_inr == 0
        coins_to_earn = 0 if paid_fully_with_coins or not user else _calc_earn_coins(amount_due_inr)

        if user and requested_coins > 0:
            user["coin_balance"] = int(user.get("coin_balance", 0)) - requested_coins
            user["total_redeemed_coins"] = int(user.get("total_redeemed_coins", 0)) + requested_coins
            user["updated_at"] = now
            _append_coin_event(
                user,
                "redeem",
                -requested_coins,
                "Paid full order with Guard Coins" if paid_fully_with_coins else f"Applied coin discount on order {order_id}",
                order_id=order_id,
            )
            users[user_id] = user
            _write_json_dict(USERS_PATH, users)

        order = {
            "order_id": order_id,
            "user_id": user_id,
            "customer_name": (user["name"] if user else payload.customer_name.strip()) or "Farmer",
            "phone": (user.get("phone", "") if user else payload.phone.strip()),
            "crop_type": payload.crop_type.strip().lower(),
            "items": line_items,
            "total_inr": total_inr,
            "coins_used": requested_coins,
            "coin_discount_inr": coin_discount_inr,
            "amount_due_inr": amount_due_inr,
            "coins_earned": coins_to_earn,
            "coins_credited": paid_fully_with_coins,
            "payment_mode": "coins" if paid_fully_with_coins else ("sandbox_mixed" if requested_coins > 0 else "sandbox"),
            "payment_status": "PAID_COINS" if paid_fully_with_coins else "PENDING_SANDBOX",
            "created_at": now,
            "paid_at": now if paid_fully_with_coins else None,
            "note": (
                "Order completed using Guard Coins (sandbox)."
                if paid_fully_with_coins
                else "Sandbox demo order. Replace with Razorpay or PhonePe UPI Intent + webhook verification for live sales."
            ),
        }

        orders[order_id] = order
        _write_json_dict(ORDERS_PATH, orders)

        return {
            "order": order,
            "profile": _decorate_profile(user, orders, scans_map) if user else None,
        }


@app.post("/orders/{order_id}/pay-sandbox")
def confirm_sandbox_payment(order_id: str):
    with _data_lock:
        orders = _read_json_dict(ORDERS_PATH)
        users = _read_json_dict(USERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        order = orders.get(order_id)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        if order.get("payment_status") == "CANCELLED":
            raise HTTPException(status_code=400, detail="Cannot pay a cancelled order.")

        user_id = order.get("user_id", "")
        user = users.get(user_id) if user_id else None

        if order.get("payment_status") in ("PAID_SANDBOX", "PAID_COINS"):
            return {
                "order": order,
                "coins_credited_now": 0,
                "profile": _decorate_profile(user, orders, scans_map) if user else None,
            }

        now = _now_iso()
        order["payment_status"] = "PAID_SANDBOX"
        order["paid_at"] = now

        credited_now = 0
        amount_due = int(order.get("amount_due_inr", order.get("total_inr", 0)))
        if user and not order.get("coins_credited", False):
            credited_now = int(order.get("coins_earned", _calc_earn_coins(amount_due)))
            if credited_now > 0:
                user["coin_balance"] = int(user.get("coin_balance", 0)) + credited_now
                user["total_earned_coins"] = int(user.get("total_earned_coins", 0)) + credited_now
                _append_coin_event(
                    user,
                    "earn",
                    credited_now,
                    f"Earned from paid order {order_id}",
                    order_id=order_id,
                )
            user["total_spent_inr"] = int(user.get("total_spent_inr", 0)) + amount_due
            user["updated_at"] = now
            order["coins_earned"] = credited_now
            order["coins_credited"] = True
            users[user_id] = user
            _write_json_dict(USERS_PATH, users)

        orders[order_id] = order
        _write_json_dict(ORDERS_PATH, orders)

        return {
            "order": order,
            "coins_credited_now": credited_now,
            "profile": _decorate_profile(user, orders, scans_map) if user else None,
        }


@app.post("/orders/{order_id}/cancel")
def cancel_order(order_id: str):
    with _data_lock:
        orders = _read_json_dict(ORDERS_PATH)
        users = _read_json_dict(USERS_PATH)
        scans_map = _read_json_dict(SCANS_PATH)
        order = orders.get(order_id)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        if order.get("payment_status") != "PENDING_SANDBOX":
            raise HTTPException(status_code=400, detail="Only pending sandbox orders can be cancelled.")

        now = _now_iso()
        user_id = order.get("user_id", "")
        user = users.get(user_id) if user_id else None
        refunded = int(order.get("coins_used", 0))

        if user and refunded > 0:
            user["coin_balance"] = int(user.get("coin_balance", 0)) + refunded
            user["total_redeemed_coins"] = max(0, int(user.get("total_redeemed_coins", 0)) - refunded)
            user["updated_at"] = now
            _append_coin_event(
                user,
                "refund",
                refunded,
                f"Refunded coins from cancelled order {order_id}",
                order_id=order_id,
            )
            users[user_id] = user
            _write_json_dict(USERS_PATH, users)

        order["payment_status"] = "CANCELLED"
        order["cancelled_at"] = now
        orders[order_id] = order
        _write_json_dict(ORDERS_PATH, orders)

        return {
            "order": order,
            "coins_refunded": refunded,
            "profile": _decorate_profile(user, orders, scans_map) if user else None,
        }


@app.get("/orders")
def list_orders(user_id: str | None = Query(default=None)):
    with _data_lock:
        all_orders = list(_read_json_dict(ORDERS_PATH).values())
    if user_id:
        uid = user_id.strip()
        all_orders = [o for o in all_orders if o.get("user_id") == uid]
    all_orders.sort(key=lambda o: o.get("created_at", ""), reverse=True)
    return {"orders": all_orders}


@app.get("/orders/{order_id}")
def get_order(order_id: str):
    with _data_lock:
        order = _read_json_dict(ORDERS_PATH).get(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return {"order": order}