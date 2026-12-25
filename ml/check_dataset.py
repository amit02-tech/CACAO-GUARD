import sys
from pathlib import Path
from PIL import Image, UnidentifiedImageError

if len(sys.argv) < 2:
    raise SystemExit("Usage: python ml\\check_dataset.py data\\banana")

crop_dir = Path(sys.argv[1])
if not crop_dir.exists():
    raise SystemExit(f"Folder not found: {crop_dir}")

valid_ext = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
bad_files = []

print(f"Checking: {crop_dir}")
for cls_dir in sorted(p for p in crop_dir.iterdir() if p.is_dir()):
    subdirs = [p.name for p in cls_dir.iterdir() if p.is_dir()]
    if subdirs:
        print(f"  [WARNING] {cls_dir.name} has nested folders: {subdirs[:5]} (move class folders up)")
    imgs = [f for f in cls_dir.iterdir() if f.is_file() and f.suffix.lower() in valid_ext]
    for f in imgs:
        try:
            with Image.open(f) as im:
                im.verify()
        except (UnidentifiedImageError, OSError):
            bad_files.append(f)
    print(f"  {cls_dir.name}: {len(imgs)} images")

if bad_files:
    print(f"\nFound {len(bad_files)} unreadable images (delete or replace them):")
    for f in bad_files[:20]:
        print(f"  - {f}")
else:
    print("\nNo unreadable images found.")