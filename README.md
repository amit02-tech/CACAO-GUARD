# Cacao Guard

**Bilingual (English / Malayalam) AI crop disease screening, voice readout, and remedy referral app for Kerala farmers.**

Cacao Guard combines a **2-stage PyTorch MobileNetV2 pipeline** (Crop Gate + crop-specific disease classification), a **FastAPI** backend, and an **Expo (React Native)** mobile app supporting **Banana (വാഴ)**, **Cocoa (കൊക്കോ)**, **Black Pepper (കുരുമുളക്)**, and **Rubber (റബ്ബർ)**.

> **Prototype & Advisory Notice:** AI predictions are screening aids, not a substitute for professional agronomic diagnosis. Always verify product dilution and usage rates against official pack labels or consult your local **Krishi Bhavan** / **Kerala Agricultural University (KAU)** guidance. Checkout, user profiles, and Guard Coins currently run in local sandbox mode (JSON storage) as the project transitions toward verified local agro-dealer WhatsApp referrals and production infrastructure.

---

## Key Features

- **2-Stage Crop Gate Architecture:**
  - **Stage 1 (`crop_gate_model.pt`):** 5-class MobileNetV2 gate (`banana`, `cocoa`, `black_pepper`, `rubber`, `other_or_non_plant`) that runs on CPU before disease inference to block unrelated plants (such as Tulasi, weeds, or ornamental leaves) and non-plant clutter.
  - **Cross-Crop Protection:** Detects mismatches (for example, uploading a Cocoa pod under Banana) and offers a one-tap **Switch & Re-analyze** button.
  - **Stage 2 (`<crop>_model.pt`):** Loads only the selected crop's disease classifier (LRU-cached in memory, up to 2 models at a time) for prediction and top-3 confidence breakdown.
- **Bilingual UI (`EN | മല`):** Instant header toggle switching interface labels, crop names, diagnosis text, advice, and product catalog fields between English and Malayalam.
- **Voice Readout (`expo-speech`):** Reads the detected disease, recommended action, and dosage aloud on the Diagnosis screen. Checks device voices at runtime via `getAvailableVoicesAsync()` and falls back cleanly to English if a Malayalam TTS voice is not installed on the phone.
- **Scan History & Recurring Disease Tracking:** Automatically records successful diagnoses per farmer profile (`user_id`, crop, label, confidence, timestamp), highlights recurring diseases (`×count` chips), supports deleting test records, and links straight to relevant remedies.
- **Remedy Marketplace & Search:** Browse organic-first remedies filtered by crop, organic status, or Guard Coin affordability, with live English/Malayalam search and automatic `/static/products/<product_id>.jpg` image serving (with styled botanical fallbacks when photos are absent).
- **Guard Coins Loyalty Wallet (Sandbox):** Welcome bonus (`50` coins), `10%` earn rate on sandbox-paid orders (`1 coin = ₹1`), `50`-coin redemption threshold, full-coin free checkout, order cancellation refunds, and an activity ledger per profile.
- **Farmer Profiles:** Create/edit profiles with Kerala districts, village, farm acreage, preferred crops, organic-first preference, and phone-number sign-in.

---

## Architecture Overview

```text
Expo Mobile App (SDK 58, XMLHttpRequest upload, expo-speech)
        │
        ▼  POST /predict/  (crop_type, optional user_id, image)
FastAPI Backend (backend/main.py)
        │
        ├── Stage 1: Crop Gate (MobileNetV2, 5 classes, CPU)
        │     ├── other_or_non_plant ≥ 35%  → unsupported_crop (rejected)
        │     ├── different crop ≥ 70%      → wrong_crop (one-tap switch)
        │     └── selected crop < 70%       → uncertain (retry photo)
        │
        └── Stage 2: <crop>_model.pt (MobileNetV2, LRU cache, CPU)
              ├── label == "background"     → non_plant
              ├── confidence < 55%          → uncertain
              └── success                   → diagnosis + EN/ML advice + remedies
                                              + saved to scan_history.json (if signed in)
```

---

## Project Structure

```text
cacao_guard/
├── backend/
│   ├── main.py                  # FastAPI API, 2-stage inference, profiles, Guard Coins, scan history
│   ├── catalog.json             # Crop/disease advice and remedy catalog (EN + ML)
│   ├── upgrade_catalog.py       # Helper to backfill Malayalam fields & image_url paths
│   ├── requirements.txt         # Backend Python dependencies
│   ├── models/
│   │   ├── *_classes.json       # Tracked class metadata for Crop Gate & crop models
│   │   └── *.pt                 # Gitignored trained PyTorch weights (add via Releases or locally)
│   └── static/products/         # Optional product images (<product_id>.jpg/.png/.webp)
├── ml/
│   ├── train_crop.py            # Stage 2 per-crop MobileNetV2 trainer
│   └── train_crop_gate.py       # Stage 1 5-class Crop Gate MobileNetV2 trainer (macro-recall checkpointing)
├── frontend/
│   ├── App.js                   # Full Expo app (Home, Scan, Diagnosis, Store, Cart, Orders, Profile)
│   ├── app.json                 # App identity, icons, splash screen, Android/iOS permissions
│   ├── package.json             # Expo SDK 58 dependencies (incl. expo-speech, expo-image-picker)
│   ├── generate_assets.py       # Pillow script to regenerate icon, adaptive icon, splash & favicon
│   ├── assets/                  # App branding PNGs
│   └── src/
│       ├── api.js               # REST + XMLHttpRequest multipart upload client
│       └── config.js            # Backend API_BASE_URL configuration
└── .gitignore                   # Excludes datasets, .venv, node_modules, .pt weights, runtime JSONs
```

---

## Trained Model Weights Note

Trained `.pt` checkpoints (`backend/models/*.pt`) and raw training datasets (`data/`) are intentionally excluded via `.gitignore` to keep the repository lightweight. To run live predictions after cloning, either:

1. Place your trained `.pt` weights (`crop_gate_model.pt`, `banana_model.pt`, `cocoa_model.pt`, `black_pepper_model.pt`, `rubber_model.pt`) inside `backend/models/` alongside the tracked `*_classes.json` files (or download them from **GitHub Releases**, once uploaded), **or**
2. Train them locally using the scripts in `ml/` (instructions below).

---

## Local Setup

### Prerequisites

- **Python 3.10+** (CUDA GPU recommended for training; inference runs on CPU)
- **Node.js 18+ / npm**
- **Expo Go** on an Android or iOS device connected to the same Wi-Fi network as your PC

### 1. Backend (FastAPI)

```powershell
cd cacao_guard
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend\requirements.txt
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Verify the server is running by opening `http://<YOUR-LAN-IP>:8000/health` in your browser. It returns loaded models, `crop_gate_active`, catalog counts, and Guard Coins config.

### 2. Frontend (Expo)

Update `frontend/src/config.js` so `API_BASE_URL` points to your computer's local Wi-Fi IP (for example, `http://192.168.1.X:8000`), then start Expo:

```powershell
cd cacao_guard\frontend
npm install
npx expo start -c
```

Scan the QR code in **Expo Go**.

> **Note on Expo SDK 58 uploads:** `frontend/src/api.js` uses `XMLHttpRequest` for `POST /predict/` to avoid `expo/fetch`'s `Unsupported FormDataPart implementation` rejection when uploading gallery/camera `{ uri, name, type }` objects on SDK 56–58.

---

## Training the Models

Place your datasets under `cacao_guard/data/`:

- `data/banana/`, `data/cocoa/`, `data/black_pepper/`, `data/rubber/` (subfolders per disease class + `healthy`)
- `data/other_or_non_plant/` (diverse non-crop leaves such as Tulasi, hibiscus, mango, weeds, grass, plus hands, soil, walls, and everyday objects; aim for ~200–600+ mixed images)

Train the **Stage 1 Crop Gate** (selects best checkpoint by **macro recall** so `other_or_non_plant` gets equal priority, using clamped inverse-frequency class weights):

```powershell
.\.venv\Scripts\python.exe ml\train_crop_gate.py --data_dir data --other_dir data\other_or_non_plant --out_dir backend\models --epochs 10 --batch_size 16
```

*(If your GPU has 4 GB VRAM and hits out-of-memory, use `--batch_size 8`.)*

When finished, `backend/models/crop_gate_model.pt` and `backend/models/crop_gate_classes.json` are generated and picked up automatically by FastAPI without restarting the server.

### Default Stage 1 & Stage 2 Thresholds (`backend/main.py`)

| Constant | Default | Purpose |
| :--- | :---: | :--- |
| `GATE_OTHER_REJECT_CONF` | `0.35` | Rejects image as `unsupported_crop` when `other_or_non_plant` reaches 35% |
| `GATE_WRONG_CROP_CONF` | `0.70` | Returns `wrong_crop` with one-tap crop switch when another crop clears 70% |
| `GATE_MIN_MATCH_CONF` | `0.70` | Requires selected crop to clear 70% before invoking Stage 2 |
| `CONFIDENCE_THRESHOLD` | `0.55` | Minimum Stage 2 disease confidence to show treatment advice |

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status, loaded models, `crop_gate_active`, product & profile counts |
| `GET` | `/rewards/config` | Active Guard Coins rules |
| `GET` | `/crops` | Supported crops (`EN` + `ML`), model readiness, and remedy counts |
| `GET` | `/products` | Product catalog (`?crop=` and `?type=` filters) with runtime image URLs |
| `POST` | `/predict/` | 2-stage leaf diagnosis (`crop_type`, optional `user_id`, `file`) |
| `GET` / `POST` | `/profiles` | List or create farmer profiles |
| `POST` | `/profiles/login` | Sign in using phone number (prototype lookup) |
| `GET` / `PUT` | `/profiles/{user_id}` | Fetch or update a farmer profile |
| `GET` | `/profiles/{user_id}/scans` | Scan history and recurring disease summary |
| `DELETE` | `/profiles/{user_id}/scans/{scan_id}` | Delete a scan history record |
| `POST` | `/orders/create` | Create sandbox order (supports partial/full Guard Coins redemption) |
| `POST` | `/orders/{order_id}/pay-sandbox` | Confirm sandbox payment and credit earned Guard Coins |
| `POST` | `/orders/{order_id}/cancel` | Cancel pending sandbox order and refund redeemed coins |
| `GET` | `/orders` / `/orders/{order_id}` | List orders (optional `?user_id=`) or inspect a single order |

---

## Catalog Photos & Malayalam Text

- Run `.\.venv\Scripts\python.exe backend\upgrade_catalog.py` to safely backfill Malayalam fields (`display_name_ml`, `display_label_ml`, `advice_ml`, `name_ml`, `dosage_ml`) and create a `catalog.backup.json` backup without altering existing disease keys or product IDs.
- Drop optional product photos named `<product_id>.jpg` (or `.png` / `.webp`) into `backend/static/products/` — the API serves them automatically under `/static/products/...` with zero restarts.
- Regenerate app branding PNGs (`icon.png`, `adaptive-icon.png`, `splash-icon.png`, `favicon.png`) anytime with:

```powershell
.\.venv\Scripts\python.exe frontend\generate_assets.py
```

---

## Roadmap to Production

- [ ] Complete systematic field test matrix across all 4 crops, lighting conditions, and negative plants
- [ ] Verify every `dosage` / `dosage_ml` entry against official product labels and KAU / Krishi Bhavan guidance
- [ ] Replace sandbox checkout with WhatsApp-based reservations & referral codes for licensed local agro-shops
- [ ] Migrate JSON storage (`users.json`, `orders.json`, `scan_history.json`) to PostgreSQL with atomic coin transactions
- [ ] Add OTP/JWT authentication, role-protected admin endpoints, and locked-down CORS
- [ ] Containerize FastAPI with CPU-only PyTorch via Docker and deploy over HTTPS
- [ ] Upload trained `.pt` checkpoints to GitHub Releases and build a standalone Android `.apk`/`.aab` for Google Play

---

## Author

**Amit Ajit Kumar** — B.Tech CSE (AI & ML), St. Thomas College of Engineering and Technology, Chengannur, Kerala  
GitHub: [@amit02-tech](https://github.com/amit02-tech)
