import argparse
import json
import random
import time
from collections import Counter
from pathlib import Path

import torch
from PIL import Image, ImageOps, UnidentifiedImageError
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from torchvision.models import MobileNet_V2_Weights, mobilenet_v2

VALID_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
DEFAULT_CROPS = ["banana", "cocoa", "black_pepper", "rubber"]
OTHER_LABEL = "other_or_non_plant"
NEGATIVE_SUBFOLDER_NAMES = {"background", "other", "other_or_non_plant", "non_plant"}

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]
RESIZE_SIZE = 232
CROP_SIZE = 224


class GateDataset(Dataset):
    def __init__(self, samples: list[tuple[Path, int]], transform):
        self.samples = samples
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int):
        path, label = self.samples[idx]
        with Image.open(path) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            tensor = self.transform(im)
        return tensor, label


def is_valid_image(path: Path) -> bool:
    if not path.is_file() or path.suffix.lower() not in VALID_EXT:
        return False
    try:
        with Image.open(path) as im:
            im.verify()
        return True
    except (UnidentifiedImageError, OSError, SyntaxError):
        return False


def collect_images(
    data_dir: Path,
    other_dir: Path,
    crops: list[str],
    max_per_crop: int,
    max_per_other: int,
    rng: random.Random,
) -> tuple[dict[str, list[Path]], list[str]]:
    seen_paths: set[str] = set()
    corrupt_count = 0
    buckets: dict[str, list[Path]] = {crop: [] for crop in crops}
    buckets[OTHER_LABEL] = []

    def add_if_valid(path: Path, target_label: str) -> None:
        nonlocal corrupt_count
        key = str(path.resolve()).lower()
        if key in seen_paths or path.suffix.lower() not in VALID_EXT:
            return
        if not is_valid_image(path):
            corrupt_count += 1
            return
        seen_paths.add(key)
        buckets[target_label].append(path)

    for crop in crops:
        crop_dir = data_dir / crop
        if not crop_dir.exists():
            print(f"[WARNING] Crop folder not found: {crop_dir}")
            continue
        for file_path in sorted(crop_dir.rglob("*")):
            if not file_path.is_file() or file_path.suffix.lower() not in VALID_EXT:
                continue
            rel_parts = {p.lower() for p in file_path.relative_to(crop_dir).parts[:-1]}
            target = OTHER_LABEL if (rel_parts & NEGATIVE_SUBFOLDER_NAMES) else crop
            add_if_valid(file_path, target)

    if other_dir.exists():
        for file_path in sorted(other_dir.rglob("*")):
            if file_path.is_file() and file_path.suffix.lower() in VALID_EXT:
                add_if_valid(file_path, OTHER_LABEL)
    else:
        print(f"[WARNING] Negative folder not found yet: {other_dir}")

    if corrupt_count:
        print(f"[INFO] Skipped {corrupt_count} unreadable image(s).")

    active_classes: list[str] = []
    for label in [*crops, OTHER_LABEL]:
        cap = max_per_other if label == OTHER_LABEL else max_per_crop
        paths = buckets[label]
        if len(paths) > cap:
            rng.shuffle(paths)
            buckets[label] = paths[:cap]
        if paths:
            active_classes.append(label)

    return buckets, active_classes


def stratified_split(
    buckets: dict[str, list[Path]],
    class_names: list[str],
    val_ratio: float,
    rng: random.Random,
) -> tuple[list[tuple[Path, int]], list[tuple[Path, int]]]:
    train_samples: list[tuple[Path, int]] = []
    val_samples: list[tuple[Path, int]] = []

    for idx, label in enumerate(class_names):
        paths = list(buckets[label])
        rng.shuffle(paths)
        n_val = max(1, int(round(len(paths) * val_ratio)))
        if n_val >= len(paths):
            n_val = max(1, len(paths) - 1)
        for p in paths[:n_val]:
            val_samples.append((p, idx))
        for p in paths[n_val:]:
            train_samples.append((p, idx))

    rng.shuffle(train_samples)
    rng.shuffle(val_samples)
    return train_samples, val_samples


def build_model(num_classes: int) -> nn.Module:
    model = mobilenet_v2(weights=MobileNet_V2_Weights.DEFAULT)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Sequential(
        nn.Dropout(p=0.3),
        nn.Linear(in_features, num_classes),
    )
    return model


def evaluate(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device, num_classes: int):
    model.eval()
    total_loss = 0.0
    total = 0
    correct = 0
    class_total = Counter()
    class_correct = Counter()

    with torch.no_grad():
        for images, labels in loader:
            images = images.to(device, non_blocking=True)
            labels = labels.to(device, non_blocking=True)
            logits = model(images)
            loss = criterion(logits, labels)
            preds = logits.argmax(dim=1)

            bs = labels.size(0)
            total_loss += loss.item() * bs
            total += bs
            correct += (preds == labels).sum().item()

            for y, p in zip(labels.tolist(), preds.tolist()):
                class_total[y] += 1
                if y == p:
                    class_correct[y] += 1

    recalls = [
        (class_correct[i] / class_total[i]) if class_total[i] > 0 else 0.0
        for i in range(num_classes)
    ]
    macro_recall = sum(recalls) / max(1, num_classes)
    return total_loss / max(1, total), correct / max(1, total), macro_recall, recalls


def main():
    parser = argparse.ArgumentParser(description="Train Stage 1 Crop Gate MobileNetV2 for Cacao Guard.")
    parser.add_argument("--data_dir", type=Path, default=Path("data"))
    parser.add_argument("--other_dir", type=Path, default=Path("data/other_or_non_plant"))
    parser.add_argument("--crops", nargs="+", default=DEFAULT_CROPS)
    parser.add_argument("--out_dir", type=Path, default=Path("backend/models"))
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--batch_size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--val_ratio", type=float, default=0.2)
    parser.add_argument("--max_per_crop", type=int, default=1000)
    parser.add_argument("--max_per_other", type=int, default=1000)
    parser.add_argument("--num_workers", type=int, default=0)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
        torch.backends.cudnn.benchmark = True

    crops = [c.strip().lower() for c in args.crops]
    print(f"Scanning crops {crops} under '{args.data_dir}' and negatives under '{args.other_dir}'...")
    buckets, class_names = collect_images(
        args.data_dir, args.other_dir, crops, args.max_per_crop, args.max_per_other, rng
    )

    print("\nCollected image counts (after capping):")
    for label in [*crops, OTHER_LABEL]:
        print(f"  {label:20s}: {len(buckets[label])}")

    if len(buckets[OTHER_LABEL]) < 20:
        raise SystemExit(
            f"\n[ERROR] Need at least 20 images in '{args.other_dir}' (found {len(buckets[OTHER_LABEL])}).\n"
            "Add ~200-400 mixed negative images there (Tulasi, hibiscus, mango, grass, weeds, "
            "hands, soil, walls, floors, green objects), then re-run this script."
        )
    if len(buckets[OTHER_LABEL]) < 100:
        print(
            f"\n[WARNING] Only {len(buckets[OTHER_LABEL])} negative images found. "
            "The gate will train, but adding 200-400 diverse leaves/objects usually improves rejection a lot."
        )

    valid_crops = [c for c in crops if len(buckets[c]) >= 20]
    if len(valid_crops) < 2:
        raise SystemExit("\n[ERROR] Need at least 2 crop folders with >= 20 images each.")

    # Ensure deterministic order: crops first, other_or_non_plant last
    class_names = [c for c in crops if c in valid_crops] + [OTHER_LABEL]
    train_samples, val_samples = stratified_split(buckets, class_names, args.val_ratio, rng)
    print(f"\nSplit: {len(train_samples)} train / {len(val_samples)} val across {class_names}")

    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(CROP_SIZE, scale=(0.65, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomVerticalFlip(p=0.15),
        transforms.RandomRotation(20),
        transforms.ColorJitter(brightness=0.25, contrast=0.25, saturation=0.25, hue=0.05),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    val_tf = transforms.Compose([
        transforms.Resize(RESIZE_SIZE),
        transforms.CenterCrop(CROP_SIZE),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])

    use_cuda = torch.cuda.is_available()
    device = torch.device("cuda" if use_cuda else "cpu")
    print(f"Training device: {device}" + (f" ({torch.cuda.get_device_name(0)})" if use_cuda else ""))

    train_ds = GateDataset(train_samples, train_tf)
    val_ds = GateDataset(val_samples, val_tf)
    train_loader = DataLoader(
        train_ds,
        batch_size=args.batch_size,
        shuffle=True,
        num_workers=args.num_workers,
        pin_memory=use_cuda,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=use_cuda,
    )

    # Clamped inverse-frequency weights so smaller negative folders are not drowned out
    train_counts = Counter(label for _, label in train_samples)
    total_train = sum(train_counts.values())
    num_classes = len(class_names)
    weights = torch.tensor(
        [
            min(4.0, max(0.5, total_train / max(1, num_classes * train_counts[i])))
            for i in range(num_classes)
        ],
        dtype=torch.float32,
        device=device,
    )
    print("Class loss weights:", {c: round(float(w), 2) for c, w in zip(class_names, weights)})

    model = build_model(num_classes).to(device)
    criterion = nn.CrossEntropyLoss(weight=weights, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, args.epochs))
    scaler = torch.amp.GradScaler("cuda", enabled=use_cuda)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    model_path = args.out_dir / "crop_gate_model.pt"
    meta_path = args.out_dir / "crop_gate_classes.json"

    best_score = -1.0
    best_val_acc = 0.0
    best_recalls: list[float] = []
    best_state = None
    start = time.time()

    for epoch in range(1, args.epochs + 1):
        model.train()
        running_loss = 0.0
        running_correct = 0
        running_total = 0

        for images, labels in train_loader:
            images = images.to(device, non_blocking=True)
            labels = labels.to(device, non_blocking=True)

            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast(device_type="cuda", enabled=use_cuda):
                logits = model(images)
                loss = criterion(logits, labels)

            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()

            bs = labels.size(0)
            running_loss += loss.item() * bs
            running_correct += (logits.argmax(dim=1) == labels).sum().item()
            running_total += bs

        scheduler.step()
        train_loss = running_loss / max(1, running_total)
        train_acc = running_correct / max(1, running_total)
        val_loss, val_acc, macro_recall, recalls = evaluate(model, val_loader, criterion, device, num_classes)

        print(
            f"Epoch {epoch:02d}/{args.epochs:02d} | "
            f"train_loss={train_loss:.4f} train_acc={train_acc:.4f} | "
            f"val_loss={val_loss:.4f} val_acc={val_acc:.4f} macro_recall={macro_recall:.4f}"
        )
        recall_str = "  recall: " + ", ".join(f"{c}={r:.3f}" for c, r in zip(class_names, recalls))
        print(recall_str)

        if macro_recall > best_score or (abs(macro_recall - best_score) < 1e-6 and val_acc > best_val_acc):
            best_score = macro_recall
            best_val_acc = val_acc
            best_recalls = recalls
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            torch.save(best_state, model_path)

    if best_state is None:
        raise SystemExit("[ERROR] Training produced no checkpoint.")

    meta = {
        "class_names": class_names,
        "other_label": OTHER_LABEL,
        "mean": IMAGENET_MEAN,
        "std": IMAGENET_STD,
        "resize": RESIZE_SIZE,
        "crop_size": CROP_SIZE,
        "best_val_acc": round(best_val_acc, 4),
        "best_macro_recall": round(best_score, 4),
        "per_class_val_recall": {c: round(r, 4) for c, r in zip(class_names, best_recalls)},
        "image_counts": {c: len(buckets[c]) for c in class_names},
    }
    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    elapsed = time.time() - start
    print(f"\nSaved Crop Gate model -> {model_path} ({elapsed:.1f}s)")
    print(f"Saved metadata        -> {meta_path}")
    print(f"Best val_acc={best_val_acc:.4f} | macro_recall={best_score:.4f}")


if __name__ == "__main__":
    main()