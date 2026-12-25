import json
import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
CATALOG_PATH = BASE_DIR / "catalog.json"
BACKUP_PATH = BASE_DIR / "catalog.backup.json"
PRODUCT_IMAGES_DIR = BASE_DIR / "static" / "products"

CROP_NAME_ML = {
    "banana": "വാഴ",
    "cocoa": "കൊക്കോ",
    "black_pepper": "കുരുമുളക്",
    "rubber": "റബ്ബർ",
}

DISEASE_RULES_ML = [
    (
        ("healthy",),
        "ആരോഗ്യകരമായ ചെടി",
        "ചെടി ആരോഗ്യകരമായി കാണപ്പെടുന്നു. കീടനാശിനി ആവശ്യമില്ല. കൃത്യമായ ഇടവേളകളിൽ ഇലകൾ നിരീക്ഷിക്കുകയും നല്ല നീർവാർച്ചയും ശുചിത്വവും ഉറപ്പാക്കുകയും ചെയ്യുക.",
    ),
    (
        ("sigatoka",),
        "സിഗടോക്ക ഇലപ്പുള്ളി രോഗം",
        "രോഗം ബാധിച്ച പഴയ ഇലകൾ വെട്ടി നശിപ്പിക്കുകയും തോട്ടത്തിൽ നല്ല വായുസഞ്ചാരവും നീർവാർച്ചയും ഉറപ്പാക്കുകയും ചെയ്യുക. ശുപാർശ ചെയ്യുന്ന മരുന്ന് ഉപയോഗിക്കുന്നതിന് മുമ്പ് ലേബൽ അളവും കൃഷിഭവൻ നിർദ്ദേശവും പരിശോധിക്കുക.",
    ),
    (
        ("panama", "fusarium"),
        "പനാമ രോഗം (വാട്ടരോഗം)",
        "ഇത് മണ്ണിൽ പടരുന്ന പൂപ്പൽ രോഗമായതിനാൽ രാസ ചികിത്സ ഫലപ്രദമല്ല. രോഗം ബാധിച്ച ചെടികൾ പിഴുതു നശിപ്പിക്കുക, ആ ഭാഗത്തെ മണ്ണ് നീക്കുക, ആരോഗ്യമുള്ള നടീൽ വസ്തുക്കളും ട്രൈക്കോഡെർമയും ഉപയോഗിച്ച് പ്രതിരോധിക്കുക.",
    ),
    (
        ("cordana",),
        "കോർഡാന ഇലപ്പുള്ളി രോഗം",
        "ഗുരുതരമായി ബാധിച്ച ഇലഭാഗങ്ങൾ നീക്കം ചെയ്ത് നശിപ്പിക്കുക. നനവ് കൂടാതെ നീർവാർച്ച മെച്ചപ്പെടുത്തുക. മരുന്ന് തളിക്കുന്നതിന് മുമ്പ് ഉൽപ്പന്ന ലേബൽ അല്ലെങ്കിൽ കൃഷിഭവൻ നിർദ്ദേശം പരിശോധിക്കുക.",
    ),
    (
        ("black_pod", "black pod", "phytophthora_pod"),
        "കായ് ചീയൽ (ബ്ലാക്ക് പോഡ്) രോഗം",
        "രോഗം ബാധിച്ച കായ്കൾ ഉടൻ ശേഖരിച്ച് നശിപ്പിക്കുകയും തണൽ ക്രമീകരിച്ച് വായുസഞ്ചാരം വർദ്ധിപ്പിക്കുകയും ചെയ്യുക. മഴക്കാലത്ത് പ്രതിരോധ മരുന്ന് പ്രയോഗിക്കുന്നതിന് മുമ്പ് കൃഷിഭവൻ നിർദ്ദേശം തേടുക.",
    ),
    (
        ("pod_borer", "pod borer", "borer"),
        "കായ് തുരപ്പൻ പുഴു",
        "ബാധിച്ച കായ്കൾ ശേഖരിച്ച് നശിപ്പിക്കുകയും തോട്ടം വൃത്തിയായി സൂക്ഷിക്കുകയും ചെയ്യുക. നിയന്ത്രണ മാർഗ്ഗങ്ങൾ പ്രയോഗിക്കുന്നതിന് മുമ്പ് കൃഷിഭവൻ / ലേബൽ നിർദ്ദേശങ്ങൾ പാലിക്കുക.",
    ),
    (
        ("quick_wilt", "quick wilt", "foot_rot", "blight", "phytophthora"),
        "ദ്രുതവാട്ടം / ഇലചീയൽ രോഗം",
        "തോട്ടത്തിൽ നല്ല നീർവാർച്ച ഉറപ്പാക്കുകയും രോഗം ബാധിച്ച ഇലകളും വള്ളികളും നീക്കം ചെയ്യുകയും ചെയ്യുക. ജൈവ/രാസ പ്രതിരോധ മരുന്നുകൾ ഉപയോഗിക്കുന്നതിന് മുമ്പ് ലേബൽ അളവും കൃഷിഭവൻ നിർദ്ദേശവും പരിശോധിക്കുക.",
    ),
    (
        ("slow_decline", "slow decline", "slow_wilt"),
        "സാവധാന വാട്ടരോഗം",
        "വേര് ഭാഗത്തെ നീർവാർച്ച മെച്ചപ്പെടുത്തുകയും ജൈവവളത്തോടൊപ്പം ട്രൈക്കോഡെർമ പോലുള്ള ജൈവ നിയന്ത്രണ മാർഗ്ഗങ്ങൾ ഉൾപ്പെടുത്തുകയും ചെയ്യുക. കൃത്യമായ അളവിനായി കൃഷിഭവനെ സമീപിക്കുക.",
    ),
    (
        ("virus", "mottle", "mosaic", "bunchy"),
        "വൈറസ് രോഗം",
        "വൈറസ് രോഗത്തിന് നേരിട്ടുള്ള രാസ ചികിത്സയില്ല. രോഗം ബാധിച്ച ചെടികൾ പിഴുത് നശിപ്പിച്ച് മറ്റ് ചെടികളിലേക്ക് പകരുന്നത് തടയുക; കീടവാഹകരെ നിയന്ത്രിക്കുകയും രോഗരഹിത നടീൽ വസ്തുക്കൾ മാത്രം ഉപയോഗിക്കുകയും ചെയ്യുക.",
    ),
    (
        ("powdery", "mildew"),
        "ചൂർണ്ണ പൂപ്പൽ രോഗം",
        "ആർദ്രത കുറയ്ക്കാനും സൂര്യപ്രകാശം ലഭിക്കാനും ശ്രദ്ധിക്കുക. പ്രതിരോധ/നിയന്ത്രണ മരുന്നുകൾ ഉപയോഗിക്കുന്നതിന് മുമ്പ് ലേബലിലെ അളവും കൃഷിഭവൻ നിർദ്ദേശവും പരിശോധിക്കുക.",
    ),
    (
        ("leaf_spot", "leaf spot", "corynespora", "colletotrichum", "spot"),
        "ഇലപ്പുള്ളി രോഗം",
        "രോഗം ബാധിച്ച ഇലകൾ നീക്കം ചെയ്ത് നശിപ്പിക്കുകയും ചെടികൾക്കിടയിൽ വായുസഞ്ചാരം ഉറപ്പാക്കുകയും ചെയ്യുക. മരുന്ന് തളിക്കുന്നതിന് മുമ്പ് ഉൽപ്പന്ന ലേബൽ അല്ലെങ്കിൽ കൃഷിഭവൻ നിർദ്ദേശം പരിശോധിക്കുക.",
    ),
]

PRODUCT_NAME_MAP_ML = [
    ("trichoderma", "ട്രൈക്കോഡെർമ വിറിഡെ"),
    ("pseudomonas", "സ്യൂഡോമോണാസ് ഫ്ലൂറസെൻസ്"),
    ("neem", "വേപ്പെണ്ണ മിശ്രിതം"),
    ("bordeaux", "ബോർഡോ മിശ്രിതം"),
    ("copper", "കോപ്പർ ഓക്സിക്ലോറൈഡ്"),
    ("propiconazole", "പ്രോപികോണാസോൾ"),
    ("hexaconazole", "ഹെക്സാകോണാസോൾ"),
    ("carbendazim", "കാർബെൻഡാസിം"),
    ("mancozeb", "മാങ്കോസെബ്"),
    ("sulfur", "സൾഫർ"),
    ("potassium", "പൊട്ടാസ്യം സിലിക്കേറ്റ്"),
]

DEFAULT_ADVICE_ML = (
    "രോഗം ബാധിച്ച ഭാഗങ്ങൾ നീക്കം ചെയ്ത് ശുചിത്വവും നീർവാർച്ചയും ഉറപ്പാക്കുക. "
    "കൃത്യമായ രോഗനിർണ്ണയത്തിനും മരുന്നിന്റെ അളവിനുമായി അടുത്തുള്ള കൃഷിഭവനെ സമീപിക്കുക."
)
DEFAULT_DOSAGE_ML = (
    "ഉൽപ്പന്ന ലേബലിലെ അളവ് അല്ലെങ്കിൽ അടുത്തുള്ള കൃഷിഭവൻ / കേരള കാർഷിക സർവ്വകലാശാല നിർദ്ദേശം പരിശോധിക്കുക."
)


def match_disease_ml(key: str) -> tuple[str, str]:
    low = key.strip().lower()
    for tokens, label_ml, advice_ml in DISEASE_RULES_ML:
        if any(tok in low for tok in tokens):
            return label_ml, advice_ml
    return key.replace("_", " ").strip(), DEFAULT_ADVICE_ML


def guess_product_name_ml(name: str) -> str:
    low = name.strip().lower()
    for token, ml_name in PRODUCT_NAME_MAP_ML:
        if token in low:
            return ml_name
    return name


def main():
    if not CATALOG_PATH.exists():
        raise SystemExit(f"catalog.json not found at {CATALOG_PATH}")

    if not BACKUP_PATH.exists():
        shutil.copy2(CATALOG_PATH, BACKUP_PATH)
        print(f"Backed up original catalog -> {BACKUP_PATH}")

    PRODUCT_IMAGES_DIR.mkdir(parents=True, exist_ok=True)

    with CATALOG_PATH.open("r", encoding="utf-8") as f:
        catalog = json.load(f)

    unmatched_diseases = []
    expected_photos = []

    for crop_id, crop_info in catalog.items():
        if not crop_info.get("display_name_ml"):
            crop_info["display_name_ml"] = CROP_NAME_ML.get(crop_id, crop_info.get("display_name", crop_id))

        for disease_key, d_info in crop_info.get("diseases", {}).items():
            label_ml, advice_ml = match_disease_ml(disease_key)
            if not d_info.get("display_label_ml"):
                d_info["display_label_ml"] = label_ml
            if not d_info.get("advice_ml"):
                d_info["advice_ml"] = advice_ml
            if advice_ml == DEFAULT_ADVICE_ML:
                unmatched_diseases.append(f"{crop_id} -> {disease_key}")

            for prod in d_info.get("products", []):
                prod_id = prod["id"]
                if not prod.get("name_ml"):
                    prod["name_ml"] = guess_product_name_ml(prod.get("name", ""))
                if not prod.get("dosage_ml"):
                    prod["dosage_ml"] = DEFAULT_DOSAGE_ML
                if not prod.get("image_url"):
                    prod["image_url"] = f"/static/products/{prod_id}.jpg"
                expected_photos.append(f"{prod_id}.jpg  ({prod.get('name', '')})")

    with CATALOG_PATH.open("w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)

    print(f"Updated {CATALOG_PATH} safely with Malayalam fields and image_url paths.")
    print(f"\nDrop real product photos (optional) into:\n  {PRODUCT_IMAGES_DIR}")
    for line in expected_photos:
        print(f"  - {line}")
    if unmatched_diseases:
        print("\nEntries using default Malayalam advice (review manually):")
        for item in unmatched_diseases:
            print(f"  - {item}")


if __name__ == "__main__":
    main()